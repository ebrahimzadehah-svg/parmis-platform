/* Database-level isolation and privilege checks on STAGING (PHASE3_PLAN 3.1, TENANCY_MODEL section 6, ST-15).
   There is no database on the developer machine, so these run where MariaDB is: the deploy script calls
   `node dist/selftest.js` after a deploy. Synthetic data only; everything it creates is removed.
     1. composite foreign key: a row of tenant B cannot reference a row of tenant A (layer 3)
     2. tenant scope: B cannot read, update or delete A's rows through the scoped handle (layer 2)
     3. the app user has no DDL on the main database
     4. the app user may INSERT and SELECT the audit database but not UPDATE or DELETE it
     5. platform: a sandbox tenant through provisioning, subscription, entitlement snapshot, override and quota
     6. identity, end to end over HTTP (in-process app on the staging database): sign-in, uniform errors, throttling,
        TOTP enrolment and replay, recovery code, password reset that does not bypass MFA, session revocation
   Exit code 0 only if every check passes. */
import { resolve } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { createTenantTable, tenantForeignKey, toBin, uuidv7, withStd } from '@pax/db';
import { anonymousContext } from '@pax/shared';
import { aiEnabled } from '@pax/shared';
import { createDb, Database, type DbCredentials } from './kernel/db';
import { PlatformService, QuotaExceededError } from './modules/platform/public-api';
import { envHome, loadEnv, readEnvFile } from './kernel/env';
import { createApp } from './app';
import { csrfTokenFor, randomToken } from './kernel/crypto';
import { MemoryMailer } from './kernel/mailer';
import { MODULES } from './modules';
import { hotp, stepAt } from './modules/identity/application/totp';
import { normalizeEmail } from './modules/identity/public-api';

const home = envHome();
const appEnv = readEnvFile(resolve(home, '.env'));
const migEnv = { ...appEnv, ...readEnvFile(resolve(home, '.env.migrate')) };

if (appEnv.PAX_ENV !== 'staging') { console.error('selftest runs only where PAX_ENV=staging'); process.exit(2); }
/* The app's own settings (field keys); never the migrate credentials */
loadEnv(resolve(home, '.env'));
if (!migEnv.DB_USER || migEnv.DB_USER === appEnv.DB_USER) { console.error('selftest needs a separate migrate user in .env.migrate'); process.exit(2); }

const creds = (e: Record<string, string>): DbCredentials => ({ host: e.DB_HOST!, database: e.DB_NAME!, user: e.DB_USER!, password: e.DB_PASSWORD! });
const AUDIT = appEnv.AUDIT_DB_NAME;
const P = 'sys_selftest_parents';
const C = 'sys_selftest_children';

type Result = { check: string; ok: boolean; detail?: string };
const results: Result[] = [];
const record = (check: string, ok: boolean, detail?: string) => results.push({ check, ok, detail });
const errCode = (e: unknown) => (e as { code?: string })?.code ?? ((e as Error)?.name && (e as Error).name !== 'Error' ? (e as Error).name : (e as Error)?.message?.slice(0, 120));
async function expectFailure(check: string, fn: () => Promise<unknown>, codes: string[]) {
  try { await fn(); record(check, false, 'unexpectedly succeeded'); }
  catch (e) { const code = errCode(e); record(check, codes.includes(String(code)), String(code)); }
}

(async () => {
  const mig: Kysely<any> = createDb(creds(migEnv));
  const app = new Database(() => createDb(creds(appEnv)), AUDIT);
  const A = uuidv7(); const B = uuidv7();
  const ctxA = { ...anonymousContext('selftest'), tenantId: A };
  const ctxB = { ...anonymousContext('selftest'), tenantId: B };
  let auditRow: Buffer | undefined;
  let platformTenant: string | undefined;
  const selftestEmails: string[] = [];
  try {
    await sql`DROP TABLE IF EXISTS ${sql.id(C)}`.execute(mig);
    await sql`DROP TABLE IF EXISTS ${sql.id(P)}`.execute(mig);
    await withStd(createTenantTable(mig, P).addColumn('name', 'varchar(100)', (c) => c.notNull())).execute();
    await tenantForeignKey(withStd(createTenantTable(mig, C).addColumn('parent_id', sql`binary(16)`, (c) => c.notNull())), 'parent_id', P).execute();

    const pA = uuidv7();
    await app.tenant(ctxA).insertInto(P).values({ id: toBin(pA), name: 'parent of A' }).execute();

    await expectFailure('composite FK rejects a child of B pointing at a parent of A',
      () => app.tenant(ctxB).insertInto(C).values({ id: toBin(uuidv7()), parent_id: toBin(pA) }).execute(), ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW']);
    await app.tenant(ctxA).insertInto(C).values({ id: toBin(uuidv7()), parent_id: toBin(pA) }).execute();
    record('composite FK accepts a child of A pointing at a parent of A', true);

    const seenByA = await app.tenant(ctxA).selectFrom(P).select('name').execute();
    const seenByB = await app.tenant(ctxB).selectFrom(P).select('name').execute();
    record('tenant scope: A reads its row', seenByA.length === 1);
    record('tenant scope: B reads nothing of A', seenByB.length === 0, `${seenByB.length} rows`);
    const upd = await app.tenant(ctxB).updateTable(P).set({ name: 'hijacked' }).executeTakeFirst();
    record('tenant scope: B updates nothing of A', Number(upd.numUpdatedRows) === 0);
    const del = await app.tenant(ctxB).deleteFrom(C).executeTakeFirst();
    record('tenant scope: B deletes nothing of A', Number(del.numDeletedRows) === 0);
    const joined = await app.tenant(ctxB).selectFrom(`${C} as c`).innerJoin(`${P} as p`, 'p.id', 'c.parent_id').select('p.name').execute();
    record('tenant scope: join from B finds nothing of A', joined.length === 0);

    await expectFailure('app user cannot CREATE TABLE', () => sql`CREATE TABLE sys_selftest_ddl (x int)`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
    await expectFailure('app user cannot DROP TABLE', () => sql`DROP TABLE ${sql.id(C)}`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
    await expectFailure('app user cannot ALTER TABLE', () => sql`ALTER TABLE ${sql.id(P)} ADD COLUMN x int`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);

    if (!AUDIT) record('audit database configured (AUDIT_DB_NAME)', false);
    else {
      auditRow = toBin(uuidv7());
      await app.tenant(ctxA).withSchema(AUDIT).insertInto('aud_events').values({
        id: auditRow, seq: 1, occurred_at: new Date().toISOString().slice(0, 23).replace('T', ' '), actor_kind: 'system', channel: 'system',
        action: 'audit.selftest.ran', object_module: 'audit', object_type: 'selftest', outcome: 'success', request_id: 'selftest',
      }).execute();
      record('app user can INSERT into the audit database', true);
      const read = await app.tenant(ctxA).withSchema(AUDIT).selectFrom('aud_events').select('action').where('id', '=', auditRow).execute();
      record('app user can SELECT the audit database (scoped)', read.length === 1);
      await expectFailure('app user cannot UPDATE the audit database',
        () => sql`UPDATE ${sql.id(AUDIT, 'aud_events')} SET action = 'x' WHERE id = ${auditRow}`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
      await expectFailure('app user cannot DELETE from the audit database',
        () => sql`DELETE FROM ${sql.id(AUDIT, 'aud_events')} WHERE id = ${auditRow}`.execute(app.db), ['ER_TABLEACCESS_DENIED_ERROR']);
    }

    /* 5. Platform lifecycle with a synthetic sandbox tenant */
    const platform = new PlatformService(app, new Map());
    platformTenant = await platform.createTenant({
      slug: `selftest-${Date.now()}`, displayName: 'Selftest sandbox', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test',
    });
    const s0 = await platform.recompute(platformTenant);
    record('platform: a provisioning tenant has access mode none', s0.accessMode === 'none', s0.accessMode);
    await platform.subscribe(platformTenant, [{ code: 'internal-all' }], 'active', 'selftest');
    const s1 = await platform.activateTenant(platformTenant, 'selftest');
    record('platform: active tenant with a subscription has full access', s1.accessMode === 'full', s1.accessMode);
    record('platform: core and shared services are always entitled (S-1)', s1.modules['company-core']?.state === 'enabled' && s1.modules.workflow?.state === 'enabled');
    record('platform: coming-soon business modules are not entitled, even in Full Suite', s1.modules.finance === undefined);
    record('platform: PAX Intelligence is off (not entitled, kill switch off)', !aiEnabled(s1) && !s1.flags.includes('ai.enabled'));
    const s2 = await platform.addOverride(platformTenant, { kind: 'set_limit', key: 'users_full', value: 1, expiresAt: null, reason: 'selftest' });
    record('platform: snapshot versions increase', s2.version === s1.version + 1, `${s1.version} -> ${s2.version}`);
    record('platform: first reservation within the limit', (await platform.reserve(platformTenant, 'users_full')) === 1);
    try { await platform.reserve(platformTenant, 'users_full'); record('platform: reservation over the limit is refused', false, 'accepted'); }
    catch (e) { record('platform: reservation over the limit is refused', e instanceof QuotaExceededError); }
    /* The internal plan defines every limit as null (unlimited); "missing = 0" is covered by the limitOf unit test */
    record('platform: an unlimited limit accepts reservations', (await platform.reserve(platformTenant, 'legal_entities', 5)) === 5);
    platform.invalidate(platformTenant);
    const fresh = await platform.snapshot(platformTenant);
    record('platform: stored snapshot reads back as the current version', fresh?.version === s2.version);
    await expectFailure('platform: the tenant database cannot reach platform tables',
      () => app.tenant(ctxA).selectFrom('plat_tenants').selectAll().execute(), ['TenantScopeError']);

    /* 6. Identity end to end */
    await identitySelftest(app, selftestEmails);
  } catch (e) {
    record('selftest ran to completion', false, String(errCode(e)));
  } finally {
    try {
      await sql`DROP TABLE IF EXISTS ${sql.id(C)}`.execute(mig);
      await sql`DROP TABLE IF EXISTS ${sql.id(P)}`.execute(mig);
      if (AUDIT && auditRow) await sql`DELETE FROM ${sql.id(AUDIT, 'aud_events')} WHERE id = ${auditRow}`.execute(mig);
      for (const email of selftestEmails) {
        const u = await sql<{ id: Buffer }>`SELECT id FROM idn_users WHERE email_normalized = ${normalizeEmail(email)}`.execute(mig);
        const id = u.rows[0]?.id;
        await sql`DELETE FROM idn_login_attempts WHERE email_normalized = ${normalizeEmail(email)}`.execute(mig);
        if (!id) continue;
        for (const table of ['idn_login_attempts', 'idn_sessions', 'idn_recovery_codes', 'idn_mfa_methods', 'idn_one_time_tokens']) {
          await sql`DELETE FROM ${sql.id(table)} WHERE user_id = ${id}`.execute(mig);
        }
        await sql`DELETE FROM idn_users WHERE id = ${id}`.execute(mig);
      }
      if (platformTenant) {
        const t = toBin(platformTenant);
        for (const table of ['plat_usage_counters', 'plat_entitlement_snapshots', 'plat_entitlement_overrides', 'plat_subscription_items', 'plat_feature_flag_rules', 'plat_tenant_status_history']) {
          await sql`DELETE FROM ${sql.id(table)} WHERE tenant_id = ${t}`.execute(mig);
        }
        await sql`DELETE h FROM plat_subscription_status_history h JOIN plat_subscriptions s ON s.id = h.subscription_id WHERE s.tenant_id = ${t}`.execute(mig);
        await sql`DELETE FROM plat_subscriptions WHERE tenant_id = ${t}`.execute(mig);
        await sql`DELETE FROM plat_tenants WHERE id = ${t}`.execute(mig);
      }
    } catch (e) { record('cleanup', false, String(errCode(e))); }
    await app.close(); await mig.destroy();
  }
  for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.check}${r.detail ? `  (${r.detail})` : ''}`);
  const failed = results.filter((r) => !r.ok).length;
  console.log(failed ? `selftest: ${failed} of ${results.length} FAILED` : `selftest: all ${results.length} passed`);
  process.exit(failed ? 1 : 0);
})();

/* ---------- 6. identity over HTTP ---------- */
async function identitySelftest(database: Database, emails: string[]) {
  const mailer = new MemoryMailer();
  const { app } = await createApp({ modules: MODULES, database, mailer, logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const http = app.getHttpAdapter().getInstance();
  await http.ready();
  const HOST = 'staging.pax-parmis.fr';
  type Res = Awaited<ReturnType<typeof http.inject>>;
  const call = (method: string, url: string, o: { token?: string; body?: unknown } = {}): Promise<Res> => http.inject({
    method: method as never, url, payload: o.body as never,
    headers: { host: HOST, origin: `https://${HOST}`, ...(o.token ? { cookie: `__Host-pax_sid=${o.token}`, 'x-csrf-token': csrfTokenFor(o.token) } : {}) },
  });
  const tokenOf = (r: Res) => /__Host-pax_sid=([A-Za-z0-9_-]{43})/.exec(String(r.headers['set-cookie'] ?? ''))?.[1];
  const typeOf = (r: Res) => { try { return String(r.json().type ?? '').split('/').pop(); } catch { return ''; } };

  try {
    /* Argon2id benchmark on this host (SECURITY_ARCHITECTURE 3-2: budget 50 to 150 ms per hash) */
    const { hashPassword: h } = await import('./modules/identity/application/passwords');
    const times: number[] = [];
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); await h(`benchmark password ${i} long`); times.push(performance.now() - t0); }
    const median = [...times].sort((a, b) => a - b)[2]!;
    record('identity: Argon2id (m=19 MiB, t=2, p=1) within 150 ms on this host', median <= 150, `median ${median.toFixed(0)} ms`);

    const email = `selftest+${Date.now()}@example.invalid`; emails.push(email);
    const password = `${randomToken(18)} long enough`;
    const identity = app.get((await import('./modules/identity/public-api')).IdentityService);
    await identity.createUser(email, 'Selftest User', password);

    const wrong = await call('POST', '/v1/identity/sessions', { body: { email, password: 'not the password at all' } });
    const nobody = `nobody+${Date.now()}@example.invalid`; emails.push(nobody);
    const unknown = await call('POST', '/v1/identity/sessions', { body: { email: nobody, password: 'not the password at all' } });
    record('identity: wrong password and unknown account give the same answer', wrong.statusCode === 401 && unknown.statusCode === 401 && wrong.body.replace(/"requestId":"[^"]+"/, '') === unknown.body.replace(/"requestId":"[^"]+"/, ''));

    const signIn = await call('POST', '/v1/identity/sessions', { body: { email, password } });
    let token = tokenOf(signIn)!;
    record('identity: sign-in sets a __Host- session cookie (HttpOnly, Secure, SameSite=Lax)', signIn.statusCode === 201 && /HttpOnly; Secure; SameSite=Lax/.test(String(signIn.headers['set-cookie'])) && Boolean(token));
    const me = await call('GET', '/v1/identity/sessions/current', { token });
    record('identity: current session returns the user and a CSRF token', me.statusCode === 200 && me.json().user.email === email && me.json().csrfToken === csrfTokenFor(token));
    const noCsrf = await http.inject({ method: 'DELETE', url: '/v1/identity/sessions/current', headers: { host: HOST, origin: `https://${HOST}`, cookie: `__Host-pax_sid=${token}` } });
    record('identity: a state change without the CSRF token is refused', noCsrf.statusCode === 403);

    /* TOTP enrolment (fresh sign-in counts as recent authentication) */
    const start = await call('POST', '/v1/identity/mfa/totp', { token });
    const secret = Buffer.from(decodeBase32(start.json().secret));
    const code = hotp(secret, stepAt(Date.now()));
    const confirm = await call('POST', '/v1/identity/mfa/totp/confirm', { token, body: { code } });
    const recovery: string[] = confirm.json().recoveryCodes ?? [];
    const rotated = tokenOf(confirm)!;
    record('identity: TOTP enrolment returns 10 recovery codes and rotates the session', confirm.statusCode === 201 && recovery.length === 10 && rotated !== token);
    record('identity: the old session token stops working after rotation', (await call('GET', '/v1/identity/sessions/current', { token })).statusCode === 401);
    token = rotated;
    const rows = await sql<{ secret_enc: Buffer }>`SELECT m.secret_enc FROM idn_mfa_methods m JOIN idn_users u ON u.id = m.user_id WHERE u.email_normalized = ${normalizeEmail(email)}`.execute(database.db);
    record('identity: the TOTP secret is stored encrypted', rows.rows.length === 1 && !rows.rows[0]!.secret_enc.includes(secret));

    /* Second sign-in: second factor required */
    await call('DELETE', '/v1/identity/sessions/current', { token });
    const again = await call('POST', '/v1/identity/sessions', { body: { email, password } });
    const half = tokenOf(again)!;
    record('identity: sign-in with MFA enabled asks for the second factor', again.json().mfaRequired === true);
    record('identity: a half-signed-in session reaches nothing else', typeOf(await call('GET', '/v1/identity/sessions', { token: half })) === 'mfa-required');
    record('identity: a TOTP code cannot be replayed', typeOf(await call('POST', '/v1/identity/sessions/current/mfa', { token: half, body: { code } })) === 'invalid-code');
    const viaRecovery = await call('POST', '/v1/identity/sessions/current/mfa', { token: half, body: { recoveryCode: recovery[0] } });
    const full = tokenOf(viaRecovery)!;
    record('identity: a recovery code completes the second factor once', viaRecovery.statusCode === 201 && (await call('GET', '/v1/identity/sessions', { token: full })).statusCode === 200);
    const second = await call('POST', '/v1/identity/sessions', { body: { email, password } });
    record('identity: a used recovery code is refused', typeOf(await call('POST', '/v1/identity/sessions/current/mfa', { token: tokenOf(second)!, body: { recoveryCode: recovery[0] } })) === 'invalid-code');

    /* Password reset: same answer for unknown accounts; MFA not bypassed; all sessions end */
    const r1 = await call('POST', '/v1/identity/password-resets', { body: { email } });
    const nobody2 = `nobody2+${Date.now()}@example.invalid`; emails.push(nobody2);
    const r2 = await call('POST', '/v1/identity/password-resets', { body: { email: nobody2 } });
    record('identity: password reset answers the same for unknown accounts', r1.statusCode === 202 && r2.statusCode === 202 && r1.body === r2.body);
    const resetToken = /#token=([A-Za-z0-9_-]{43})/.exec(mailer.sent.find((m) => m.kind === 'password-reset')?.text ?? '')?.[1];
    const newPassword = `${randomToken(18)} also long enough`;
    const noFactor = await call('POST', '/v1/identity/password-resets/redeem', { body: { token: resetToken, newPassword } });
    record('identity: a reset does not bypass the second factor', typeOf(noFactor) === 'mfa-required');
    const redeemed = await call('POST', '/v1/identity/password-resets/redeem', { body: { token: resetToken, newPassword, recoveryCode: recovery[1] } });
    record('identity: reset with the second factor succeeds', redeemed.statusCode === 204);
    record('identity: a reset link works only once', typeOf(await call('POST', '/v1/identity/password-resets/redeem', { body: { token: resetToken, newPassword, recoveryCode: recovery[2] } })) === 'invalid-or-expired-token');
    record('identity: a reset signs out every session', (await call('GET', '/v1/identity/sessions/current', { token: full })).statusCode === 401);
    record('identity: the old password no longer works', (await call('POST', '/v1/identity/sessions', { body: { email, password } })).statusCode === 401);

    /* Throttling: 5 failures in 15 minutes -> 429 with Retry-After */
    for (let i = 0; i < 4; i++) await call('POST', '/v1/identity/sessions', { body: { email, password: `wrong attempt number ${i}` } });
    const limited = await call('POST', '/v1/identity/sessions', { body: { email, password: newPassword } });
    record('identity: five failures in 15 minutes throttle the account (429, Retry-After)', limited.statusCode === 429 && Number(limited.headers['retry-after']) > 0);
    record('identity: notification mails went to the log mailer only', mailer.sent.some((m) => m.kind === 'mfa-enabled') && mailer.sent.some((m) => m.kind === 'password-changed'));
  } finally {
    await app.close();
  }
}

function decodeBase32(s: string): number[] {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, value = 0; const out: number[] = [];
  for (const ch of s) { value = (value << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return out;
}
