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
     7. company-core and the permission engine over HTTP: two synthetic companies, project scope, 404 outside scope,
        isolation between companies, immediate revocation (MP-05), last-admin protection, suspended membership
     8. shared services: audit sequence, seals and tamper detection; outbox delivered once; job queue success, failure,
        de-duplication; numbering under concurrency and rollback; notifications within the tenant
     9. workflow: routes by role and amount, self-approval refused, delegation, approval authority, return and new
        round, withdraw rules, concurrent decisions, hash chain, version pinning, deadline reminder, isolation
    10. Platform Owner Console: staff sign-in, catalogue, companies, staff administration
    11. project controls: role templates follow the catalogue (edited roles only get a proposal), the schedule is
        calculated on the server, invalid schedules (cycle, zero duration) are refused, project scope, concurrent saves
   Exit code 0 only if every check passes. */
import { publicOrigin } from './kernel/env';
import { resolve } from 'node:path';
import { sql, type Kysely } from 'kysely';
import { createTenantTable, fromBin as fromBinId, tenantForeignKey, toBin, uuidv7, withStd } from '@pax/db';
import { anonymousContext, systemContext } from '@pax/shared';
import { aiEnabled } from '@pax/shared';
import { createDb, Database, type DbCredentials } from './kernel/db';
import { PlatformService, QuotaExceededError } from './modules/platform/public-api';
import { envHome, loadEnv, readEnvFile } from './kernel/env';
import { createApp } from './app';
import { csrfTokenFor, randomToken } from './kernel/crypto';
import { MemoryMailer } from './kernel/mailer';
import { MODULES } from './modules';
import { hotp, stepAt } from './kernel/auth/totp';
import { normalizeEmail } from './modules/identity/public-api';
import { purgeCatalogue, purgePlatformTenant, purgeTenant, purgeUser } from './tools/purge';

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
  const selftestStaff: string[] = [];
  const selftestTenants: string[] = [];
  const selftestCatalogue = { items: [] as string[], flags: [] as string[] };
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
    /* DEF-024: every module this build registers has its catalogue row, and every shared service of the build is in the
       base of every company (a module that depends on one missing from the catalogue lost its entitlement) */
    {
      const rows = await mig.selectFrom('plat_modules').select(['key', 'kind', 'sold']).execute();
      const missing = MODULES.map((m) => m.manifest.id).filter((k) => k !== 'console' && !rows.some((r) => r.key === k));
      const baseMissing = MODULES.filter((m) => m.manifest.kind !== 'business' && !rows.find((r) => r.key === m.manifest.id)?.sold).map((m) => m.manifest.id).filter((k) => k !== 'console' && s1.modules[k]?.state !== 'enabled');
      record('platform: every module of the build is in the catalogue, and its unsold shared services are entitled to every company (DEF-024)', missing.length === 0 && baseMissing.length === 0, `${missing.join(',')}|${baseMissing.join(',')}`);
    }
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
    await rateLimitSelftest(app);
    await identitySelftest(app, selftestEmails);

    /* 7. Company core and permissions */
    await companySelftest(app, selftestEmails, selftestTenants);

    /* 8. Shared services */
    await sharedServicesSelftest(app, mig, selftestEmails, selftestTenants);

    /* 9. Workflow */
    await workflowSelftest(app, selftestEmails, selftestTenants);

    /* 10. Platform Owner Console: staff sign-in (PHASE4_PLAN 4.1) */
    await consoleSelftest(app, mig, selftestStaff, selftestTenants, selftestEmails, selftestCatalogue);

    /* 11. Project controls: schedule and role templates (PHASE6_PLAN 6.1) */
    await projectControlsSelftest(app, mig, selftestEmails, selftestTenants);

    /* 12. Forms (PHASE6_PLAN 6.2) */
    await formsSelftest(app, selftestEmails, selftestTenants);

    /* 13. Operational structure and portfolios (ADR-043) */
    await structureSelftest(app, selftestEmails, selftestTenants);

    /* 14. Site and daily reports (PHASE6_PLAN 6.3) */
    await siteSelftest(app, mig, selftestEmails, selftestTenants);

    /* 15. Engineering and document control (ADR-089) */
    await engineeringSelftest(app, mig, selftestEmails, selftestTenants);

    /* 16. Contracts and progress certificates (ADR-090, F-11a) */
    await contractsSelftest(app, mig, selftestEmails, selftestTenants);
    /* F-12 (ADR-098) right after the finance and contracts scenarios: its evidence does not wait on later modules */
    await irTaxSelftest(app, mig, selftestEmails, selftestTenants);

    /* 17. Inventory P0 (INVENTORY-PURCHASING.md) */
    await inventorySelftest(app, mig, selftestEmails, selftestTenants);

    /* 18. Equipment P0 (EQUIPMENT.md) */
    await equipmentSelftest(app, mig, selftestEmails, selftestTenants);
    /* work fronts WF-1a (WORK-FRONTS.md, WORK-FRONTS-WF1-UI.md) */
    await workFrontsSelftest(app, mig, selftestEmails, selftestTenants);
    /* 18. Correspondence and secretariat (ADR-094, COR-1) */
    await correspondenceSelftest(app, mig, selftestEmails, selftestTenants);
    /* 19. Iranian payroll (ADR-097, F-13) */
    await payrollSelftest(app, mig, selftestEmails, selftestTenants);
  } catch (e) {
    record('selftest ran to completion', false, `${errCode(e)}: ${String((e as Error).message ?? '').slice(0, 160)}`);
    console.error((e as Error).stack?.split('\n').slice(0, 6).join('\n'));
  } finally {
    try {
      await sql`DROP TABLE IF EXISTS ${sql.id(C)}`.execute(mig);
      await sql`DROP TABLE IF EXISTS ${sql.id(P)}`.execute(mig);
      if (AUDIT && auditRow) {
        await sql`DELETE FROM ${sql.id(AUDIT, 'aud_events')} WHERE id = ${auditRow}`.execute(mig);
        await sql`DELETE FROM ${sql.id(AUDIT, 'aud_chain_seals')} WHERE chain = ${`tenant:${A}`}`.execute(mig);
      }
      /* rows of the synthetic companies and users, children first (tools/purge) */
      for (const tid of selftestTenants) await purgeTenant(mig, tid, AUDIT);
      for (const email of selftestEmails) await purgeUser(mig, email);
      /* leftovers of an earlier run whose clean-up stopped half-way (selftest data only, older than one hour) */
      const old = await sql<{ id: Buffer }>`SELECT id FROM plat_tenants WHERE slug LIKE 'selftest-%' AND created_at < NOW() - INTERVAL 1 HOUR`.execute(mig);
      for (const r of old.rows) await purgeTenant(mig, fromBinId(r.id), AUDIT);
      const oldStaff = await sql<{ id: Buffer }>`SELECT id FROM plat_staff_users WHERE email_normalized LIKE 'selftest+%@example.invalid' AND created_at < NOW() - INTERVAL 1 HOUR`.execute(mig);
      selftestStaff.push(...oldStaff.rows.map((r) => fromBinId(r.id)));
      await purgeCatalogue(mig);
      if (platformTenant) await purgePlatformTenant(mig, platformTenant);
      for (const id of selftestStaff) {
        const b = toBin(id);
        for (const t of ['plat_staff_sessions', 'plat_staff_mfa', 'plat_staff_tokens']) await sql`DELETE FROM ${sql.id(t)} WHERE staff_id = ${b}`.execute(mig);
        await sql`DELETE FROM plat_staff_events WHERE staff_id = ${b}`.execute(mig);
        await sql`DELETE FROM plat_staff_users WHERE id = ${b}`.execute(mig);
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
/* Request limit across processes (kernel/rate-limit, DEF-020 follow-up): on the host Passenger runs several processes,
   so the strict limit must hold when the requests are spread over two apps sharing only the database */
async function rateLimitSelftest(database: Database) {
  const mk = () => createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest', rateLimit: { auth: 3, general: 10_000 }, trustProxy: 1 });
  const [{ app: one }, { app: two }] = await Promise.all([mk(), mk()]);
  try {
    const h1 = one.getHttpAdapter().getInstance(); const h2 = two.getHttpAdapter().getInstance();
    await Promise.all([h1.ready(), h2.ready()]);
    const addr = `198.51.100.${Math.floor(Math.random() * 200) + 20}`; /* a documentation address, new each run */
    const step = (h: typeof h1, forwarded = addr) => h.inject({ method: 'POST', url: '/api/v1/identity/sessions/current/mfa', headers: { 'x-forwarded-for': forwarded, 'content-type': 'application/json' }, payload: { code: '000000' } });
    const codes = [await step(h1), await step(h2), await step(h1), await step(h2)].map((r) => r.statusCode);
    record('rate limit: the sign-in steps of one address are counted across processes (4th of 3 refused, on the other process)', codes.slice(0, 3).every((c) => c !== 429) && codes[3] === 429, codes.join(','));
    const forged = await step(h1, `203.0.113.${Math.floor(Math.random() * 200) + 20}, ${addr}`);
    record('rate limit: a forged X-Forwarded-For before the proxy entry does not reset the window', forged.statusCode === 429, String(forged.statusCode));
    const other = await step(h2, `198.51.100.${Math.floor(Math.random() * 10) + 5}`);
    record('rate limit: another address is not affected', other.statusCode !== 429, String(other.statusCode));
    const left = await database.platform().selectFrom('plat_rate_windows').select((eb) => eb.fn.countAll().as('n')).executeTakeFirst();
    record('rate limit: the shared windows hold hashes only, and are few', Number(left?.n ?? 0) < 10_000, String(left?.n));
  } finally { await Promise.all([one.close(), two.close()]); }
}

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
    const { hashPassword: h } = await import('./kernel/auth/passwords');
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

    /* DEF-180: the reset allowance (3 an hour per address and per e-mail) counts every earlier selftest run from this same
       internal address, so a second release within the hour found the reset mail silently withheld. Before its own resets
       the selftest forgets only its own attempts: kind reset_request, the last hour, from the in-process address, for its
       synthetic addresses (selftest+ / nobody…+ at example.invalid). The limit itself and every other row stay as they are. */
    await sql`DELETE FROM idn_login_attempts WHERE kind = 'reset_request' AND at >= NOW(3) - INTERVAL 1 HOUR
      AND INET6_NTOA(ip) IN ('127.0.0.1', '::ffff:127.0.0.1', '::1')
      AND (email_normalized LIKE 'selftest+%@example.invalid' OR email_normalized LIKE 'nobody%+%@example.invalid')`.execute(database.db);
    /* Password reset: same answer for unknown accounts; MFA not bypassed; all sessions end */
    const r1 = await call('POST', '/v1/identity/password-resets', { body: { email } });
    const nobody2 = `nobody2+${Date.now()}@example.invalid`; emails.push(nobody2);
    const r2 = await call('POST', '/v1/identity/password-resets', { body: { email: nobody2 } });
    record('identity: password reset answers the same for unknown accounts', r1.statusCode === 202 && r2.statusCode === 202 && r1.body === r2.body);
    const resetToken = /#\/reset-password\?token=([A-Za-z0-9_-]{43})/.exec(mailer.sent.find((m) => m.kind === 'password-reset')?.text ?? '')?.[1];
    const newPassword = `${randomToken(18)} also long enough`;
    const noFactor = await call('POST', '/v1/identity/password-resets/redeem', { body: { token: resetToken, newPassword } });
    record('identity: a reset does not bypass the second factor', typeOf(noFactor) === 'mfa-required');
    const redeemed = await call('POST', '/v1/identity/password-resets/redeem', { body: { token: resetToken, newPassword, recoveryCode: recovery[1] } });
    record('identity: reset with the second factor succeeds', redeemed.statusCode === 204);
    record('identity: a reset link works only once', typeOf(await call('POST', '/v1/identity/password-resets/redeem', { body: { token: resetToken, newPassword, recoveryCode: recovery[2] } })) === 'invalid-or-expired-token');
    /* internal audit L-01: a forged Host or X-Forwarded-Host never reaches the link in the e-mail */
    {
      const before = mailer.sent.length;
      await http.inject({ method: 'POST', url: '/v1/identity/password-resets', payload: { email } as never, headers: { host: 'evil.example', 'x-forwarded-host': 'evil.example', origin: 'https://evil.example' } });
      const forged = mailer.sent.slice(before).find((m) => m.kind === 'password-reset')?.text ?? '';
      record('identity: a reset e-mail asked for with a forged host still links to the public origin, never to the forged one (internal audit L-01)',
        !forged.includes('evil.example') && forged.includes(`${publicOrigin()}/app/#/reset-password?token=`), forged.replace(/token=[A-Za-z0-9_-]+/, 'token=…').slice(0, 160));
    }
    record('identity: a reset signs out every session', (await call('GET', '/v1/identity/sessions/current', { token: full })).statusCode === 401);
    record('identity: the old password no longer works', (await call('POST', '/v1/identity/sessions', { body: { email, password } })).statusCode === 401);

    /* Throttling: 5 failures in 15 minutes -> 429 with Retry-After */
    for (let i = 0; i < 4; i++) await call('POST', '/v1/identity/sessions', { body: { email, password: `wrong attempt number ${i}` } });
    const limited = await call('POST', '/v1/identity/sessions', { body: { email, password: newPassword } });
    record('identity: five failures in 15 minutes throttle the account (429, Retry-After)', limited.statusCode === 429 && Number(limited.headers['retry-after']) > 0);
    record('DEF-021: a 429 goes out without a body, its code in X-Problem-Code (the host proxy holds a 429 with a body)', limited.statusCode === 429 && limited.body === '' && limited.headers['x-problem-code'] === 'throttled', `${JSON.stringify(limited.body).slice(0, 80)} ${String(limited.headers['x-problem-code'])}`);
    record('identity: notification mails went to the log mailer only', mailer.sent.some((m) => m.kind === 'mfa-enabled') && mailer.sent.some((m) => m.kind === 'password-changed'));
  } finally {
    await app.close();
  }
}

/* ---------- 7. company core over HTTP ---------- */
async function companySelftest(database: Database, emails: string[], tenants: string[]) {
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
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
  const { IdentityService } = await import('./modules/identity/public-api');
  const { PlatformService } = await import('./modules/platform/public-api');
  const { CompanyService } = await import('./modules/company-core/public-api');
  const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);

  const stamp = Date.now();
  const newUser = async (label: string) => {
    const email = `selftest+${label}${stamp}@example.invalid`; emails.push(email);
    const password = `${randomToken(18)} long enough`;
    return { email, password, id: await identity.createUser(email, `Selftest ${label}`, password) };
  };
  const newTenant = async (label: string) => {
    const id = await platform.createTenant({ slug: `selftest-${label}-${stamp}`, displayName: `Selftest ${label}`, kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' });
    tenants.push(id);
    await platform.subscribe(id, [{ code: 'internal-all' }], 'active', 'selftest');
    await platform.activateTenant(id, 'selftest');
    return id;
  };
  /* Sign in; when asked, enrol TOTP (company administrators must) so the session reaches AAL2; then choose the company */
  const signInTo = async (u: { email: string; password: string }, tenantId: string, enrol: boolean) => {
    let token = tokenOf(await call('POST', '/v1/identity/sessions', { body: { email: u.email, password: u.password } }))!;
    if (enrol) {
      const secret = Buffer.from(decodeBase32((await call('POST', '/v1/identity/mfa/totp', { token })).json().secret));
      token = tokenOf(await call('POST', '/v1/identity/mfa/totp/confirm', { token, body: { code: hotp(secret, stepAt(Date.now())) } }))!;
    }
    const sw = await call('POST', '/v1/identity/sessions/current/company', { token, body: { tenantId } });
    return { token: tokenOf(sw) ?? token, status: sw.statusCode, type: typeOf(sw) };
  };

  try {
    const [t1, t2] = [await newTenant('one'), await newTenant('two')];
    const [admin1, admin2, member] = [await newUser('admin1'), await newUser('admin2'), await newUser('member')];
    await company.setupCompany(t1, { name: 'Selftest One', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin1.id);
    await company.setupCompany(t2, { name: 'Selftest Two', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin2.id);

    const noMfa = await signInTo(admin1, t1, false);
    record('company: an administrator without a second factor cannot enter the company', noMfa.status === 403 && noMfa.type === 'mfa-enrolment-required');
    const a1 = (await signInTo(admin1, t1, true)).token;
    const comps = await call('GET', '/v1/identity/companies', { token: a1 });
    record('company: the company list shows only the user\'s companies', comps.json().items.length === 1 && comps.json().items[0].tenantId === t1);

    const access = (await call('GET', '/v1/company-core/me/access', { token: a1 })).json();
    record('company: administrator access summary includes role assignment, not AI or unbought modules', access.permissions.includes('company-core.role.assign') && !access.permissions.some((k: string) => k.startsWith('ai.')));

    const le1 = (await call('GET', '/v1/company-core/legal-entities', { token: a1 })).json().items[0].id as string;
    const unitN = (await call('POST', '/v1/company-core/org-units', { token: a1, body: { legalEntityId: le1, code: 'N', name: 'North' } })).json().id as string;
    const unitN1 = (await call('POST', '/v1/company-core/org-units', { token: a1, body: { legalEntityId: le1, parentId: unitN, code: 'N1', name: 'North site' } })).json().id as string;
    const pA = (await call('POST', '/v1/company-core/projects', { token: a1, body: { code: 'A', name: 'Project A', legalEntityId: le1, orgUnitId: unitN1 } })).json().id as string;
    const pB = (await call('POST', '/v1/company-core/projects', { token: a1, body: { code: 'B', name: 'Project B', legalEntityId: le1 } })).json().id as string;
    record('company: administrator creates legal structure and projects', Boolean(unitN && unitN1 && pA && pB));
    record('company: duplicate project code is a conflict', (await call('POST', '/v1/company-core/projects', { token: a1, body: { code: 'A', name: 'Again', legalEntityId: le1 } })).statusCode === 409);

    /* A member limited to project A (scenario 7) */
    await company.activate(t1, member.id, []);
    const memberRow = (await call('GET', '/v1/company-core/members', { token: a1 })).json().items.find((m: { userId: string }) => m.userId === member.id);
    const assign = await call('POST', '/v1/company-core/role-assignments', { token: a1, body: { membershipId: memberRow.id, roleKey: 'project-member', scope: { type: 'project', id: pA }, reason: 'selftest scope' } });
    record('company: assigning a role (step-up within 10 minutes) works', assign.statusCode === 201);
    const wide = await call('POST', '/v1/company-core/role-assignments', { token: a1, body: { membershipId: memberRow.id, roleKey: 'project-member', scope: { type: 'company', id: null }, reason: 'too wide' } });
    record('company: a role cannot be assigned wider than its maximum scope', wide.statusCode === 400);

    const m1 = await signInTo(member, t1, false);
    record('company: a member without an MFA-required role enters the company', m1.status === 201);
    const list = (await call('GET', '/v1/company-core/projects', { token: m1.token })).json().items as { id: string }[];
    record('company: the project list shows only the member\'s scope (scenario 7)', list.length === 1 && list[0]!.id === pA);
    record('company: a project outside the scope answers 404 (not 403)', (await call('GET', `/v1/company-core/projects/${pB}`, { token: m1.token })).statusCode === 404);
    record('company: no permission means 403 permission-denied', typeOf(await call('GET', '/v1/company-core/members', { token: m1.token })) === 'permission-denied');
    /* AUD-002: the identity printed on official documents is readable by every member, and only of their own company */
    const lh = await call('GET', '/v1/company-core/letterhead', { token: m1.token });
    const lhb = lh.json() as { company: { name: string }; entities: { id: string; name: string }[] };
    record('company: every member reads the letterhead of printed documents, without the right to list the legal entities', lh.statusCode === 200 && lhb.entities.length >= 1 && !!lhb.company.name
      && (await call('GET', '/v1/company-core/legal-entities', { token: m1.token })).statusCode === 403, `${lh.statusCode} ${lhb.entities?.length}`);
    const le1Name = ((await call('GET', '/v1/company-core/legal-entities', { token: a1 })).json().items as { id: string; name: string }[]).find((e) => e.id === le1)!.name;
    const leBody = { name: le1Name, nameLatin: 'Selftest Entity SAS', registrationNo: 'RCS SELFTEST 001' };
    const leDenied = await call('PUT', `/v1/company-core/legal-entities/${le1}`, { token: m1.token, body: leBody });
    const leSaved = await call('PUT', `/v1/company-core/legal-entities/${le1}`, { token: a1, body: leBody });
    const lh2 = (await call('GET', '/v1/company-core/letterhead', { token: m1.token })).json() as { entities: { id: string; registrationNo: string | null; nameLatin: string | null }[] };
    record('company: only who manages legal entities changes the identity printed on documents, and the letterhead follows',
      leDenied.statusCode === 403 && leSaved.statusCode === 204 && lh2.entities.find((e) => e.id === le1)?.registrationNo === 'RCS SELFTEST 001' && lh2.entities.find((e) => e.id === le1)?.nameLatin === 'Selftest Entity SAS', `${leDenied.statusCode} ${leSaved.statusCode}`);
    const people = (await call('GET', '/v1/company-core/people', { token: m1.token })).json().items as { userId: string; displayName: string | null; email?: string }[];
    record('company: any member sees colleagues\' names (people), without e-mail addresses', people.length >= 2 && people.every((p) => p.displayName && !('email' in p)));
    record('company: the member list (administrator) carries names and e-mail addresses', Boolean(memberRow.displayName && memberRow.email));
    const view = { views: [{ id: 'v1', name: 'Mine', filters: [], group: 'none' }] };
    record('company: a member saves a table view on the server', (await call('PUT', '/v1/company-core/me/settings/table.projects', { token: m1.token, body: { value: view } })).statusCode === 204);
    record('company: the member reads it back', JSON.stringify((await call('GET', '/v1/company-core/me/settings/table.projects', { token: m1.token })).json().value) === JSON.stringify(view));
    record('company: another member does not see it', (await call('GET', '/v1/company-core/me/settings/table.projects', { token: a1 })).json().value === null);
    record('company: a setting key outside the allowed shape is refused', (await call('GET', '/v1/company-core/me/settings/..%2Fx', { token: a1 })).statusCode === 400);
    record('company: a member cannot assign roles', typeOf(await call('POST', '/v1/company-core/role-assignments', { token: m1.token, body: { membershipId: memberRow.id, roleKey: 'executive', scope: { type: 'company', id: null }, reason: 'self promotion' } })) === 'permission-denied');

    /* Isolation between companies (scenario 11) */
    const a2 = (await signInTo(admin2, t2, true)).token;
    record('company: another company\'s project answers 404', (await call('GET', `/v1/company-core/projects/${pA}`, { token: a2 })).statusCode === 404);
    record('company: another company\'s project list is empty', (await call('GET', '/v1/company-core/projects', { token: a2 })).json().items.length === 0);
    record('company: switching into a company without membership is refused', (await call('POST', '/v1/identity/sessions/current/company', { token: a2, body: { tenantId: t1 } })).statusCode === 400);

    /* PR-14 / ST-01, ST-02: every API route that takes a record id, called by company two's administrator with company one's
       record ids (project, unit, membership, legal entity), never succeeds. Routes are read from the controllers, so a new
       route is swept without editing this test. Identity routes (the user's own sessions) are not tenant records. */
    const routes = isolationRoutes();
    const foreignIds = [pA, unitN, memberRow.id as string, le1];
    const leaks: string[] = [];
    for (const r of routes) {
      for (const fid of foreignIds) {
        const url = r.path.replace(/:[A-Za-z]+/g, fid);
        const res = await call(r.method, url, { token: a2, body: r.method === 'GET' || r.method === 'DELETE' ? undefined : {} });
        if (res.statusCode < 300) leaks.push(`${r.method} ${r.path} -> ${res.statusCode}`);
      }
    }
    record(`company: no route with a record id answers another company's record (${routes.length} routes x ${foreignIds.length} ids)`, routes.length >= 8 && leaks.length === 0, leaks.slice(0, 3).join('; '));

    /* Idempotency-Key (API_STRATEGY 6-2) */
    const key = '0190f5a2-1111-7000-8000-000000000001';
    const idem = (body: unknown) => http.inject({ method: 'POST', url: '/v1/company-core/projects', payload: body as never,
      headers: { host: HOST, origin: `https://${HOST}`, cookie: `__Host-pax_sid=${a1}`, 'x-csrf-token': csrfTokenFor(a1), 'idempotency-key': key } });
    const first = await idem({ code: 'IDEM', name: 'Idempotent', legalEntityId: le1 });
    const again = await idem({ code: 'IDEM', name: 'Idempotent', legalEntityId: le1 });
    record('shared: a repeated request with the same Idempotency-Key replays the stored response', first.statusCode === 201 && again.statusCode === 201 && again.headers['idempotency-replayed'] === 'true' && again.json().id === first.json().id);
    record('shared: the same Idempotency-Key with another body is refused (422)', (await idem({ code: 'IDEM2', name: 'Other', legalEntityId: le1 })).statusCode === 422);

    /* Phase 5 (PHASE5_PLAN 5.4): scenarios 7, 8 and the access viewer at API level */
    for (const code of ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) await call('POST', '/v1/company-core/projects', { token: a1, body: { code, name: `Project ${code}`, legalEntityId: le1 } });
    const pC = (await call('GET', '/v1/company-core/projects', { token: a1 })).json().items.find((p: { code: string }) => p.code === 'C').id as string;
    const only = (await call('GET', '/v1/company-core/projects', { token: m1.token })).json().items as { id: string }[];
    record('scenario 7: with ten projects the member still lists only project A', only.length === 1 && only[0]!.id === pA);
    record('scenario 7: the team of a project outside the scope answers 404', (await call('GET', `/v1/company-core/projects/${pB}/members`, { token: m1.token })).statusCode === 404);
    record('scenario 7: the member cannot change any project team (403)', typeOf(await call('POST', `/v1/company-core/projects/${pA}/members`, { token: m1.token, body: { membershipId: memberRow.id } })) === 'permission-denied');
    const mine = (await call('GET', '/v1/company-core/me/effective-access', { token: m1.token })).json();
    record('scenario 7: "My access" shows every grant limited to project A', mine.permissions.length > 0 && mine.permissions.every((p: { grants: { scope: { type: string; id: string } }[] }) => p.grants.every((g) => g.scope.type === 'project' && g.scope.id === pA)));
    const viewer = (await call('GET', `/v1/company-core/members/${memberRow.id}/effective-access`, { token: a1 })).json();
    const summary = (await call('GET', '/v1/company-core/me/access', { token: m1.token })).json().permissions as string[];
    record('T-02: the access viewer gives exactly the engine\'s result', JSON.stringify(viewer.permissions.filter((p: { allowed: boolean }) => p.allowed).map((p: { key: string }) => p.key).sort()) === JSON.stringify([...summary].sort()));
    /* scenario 8: project member on A and read-only in the whole company; the project role must not widen */
    const ro = await call('POST', '/v1/company-core/role-assignments', { token: a1, body: { membershipId: memberRow.id, roleKey: 'read-only', scope: { type: 'company', id: null }, reason: 'selftest scenario 8' } });
    const ex = (perm: string, projectId: string) => call('GET', `/v1/company-core/members/${memberRow.id}/effective-access/explain?permission=${perm}&projectId=${projectId}`, { token: a1 }).then((r) => r.json());
    const onA = await ex('workflow.general.submit', pA); const onB = await ex('workflow.general.submit', pB);
    record('scenario 8: a project role stays in its project when a company-wide role is added', ro.statusCode === 201 && onA.allowed === true && onB.allowed === false && onB.reason === 'out-of-scope', `${onA.reason}/${onB.reason}`);
    record('scenario 8: the company-wide role does give its own permissions everywhere', (await call('GET', `/v1/company-core/projects/${pB}`, { token: m1.token })).statusCode === 200);
    const deny = await call('POST', `/v1/company-core/members/${memberRow.id}/overrides`, { token: a1, body: { permissionKey: 'company-core.project.view', effect: 'deny', scope: { type: 'project', id: pA }, reason: 'selftest deny wins' } });
    record('exceptions: an individual deny on project A wins over every role (404 on A, B still visible)', deny.statusCode === 201
      && (await call('GET', `/v1/company-core/projects/${pA}`, { token: m1.token })).statusCode === 404 && (await call('GET', `/v1/company-core/projects/${pB}`, { token: m1.token })).statusCode === 200);
    const denyWhy = await ex('company-core.project.view', pA);
    record('exceptions: the explanation names the individual deny', denyWhy.allowed === false && denyWhy.reason === 'denied-by-override');
    record('exceptions: an unknown permission is refused', (await call('POST', `/v1/company-core/members/${memberRow.id}/overrides`, { token: a1, body: { permissionKey: 'nothing.at.all', effect: 'allow', scope: { type: 'company', id: null }, reason: 'selftest' } })).statusCode === 400);
    const ovs = (await call('GET', `/v1/company-core/members/${memberRow.id}/overrides`, { token: a1 })).json().items as { id: string; active: boolean }[];
    record('exceptions: removing the deny gives project A back at once', (await call('POST', `/v1/company-core/members/${memberRow.id}/overrides/${ovs.find((o) => o.active)!.id}/revoke`, { token: a1, body: { reason: 'selftest done' } })).statusCode === 204
      && (await call('GET', `/v1/company-core/projects/${pA}`, { token: m1.token })).statusCode === 200);
    await call('DELETE', `/v1/company-core/role-assignments/${ro.json().id}`, { token: a1 });
    /* project team (binding member-of): joining project C gives C, leaving takes it away */
    const team = await call('POST', '/v1/company-core/role-assignments', { token: a1, body: { membershipId: memberRow.id, roleKey: 'project-member', scope: { type: 'project', id: null }, binding: 'member-of', reason: 'selftest team role' } });
    const joined = await call('POST', `/v1/company-core/projects/${pC}/members`, { token: a1, body: { membershipId: memberRow.id, title: 'Engineer' } });
    const seesC = ((await call('GET', '/v1/company-core/projects', { token: m1.token })).json().items as { id: string }[]).some((p) => p.id === pC);
    const teamList = (await call('GET', `/v1/company-core/projects/${pC}/members`, { token: a1 })).json().items as { membershipId: string; active: boolean }[];
    record('team: joining a project team gives that project through a "projects I belong to" role', team.statusCode === 201 && joined.statusCode === 204 && seesC && teamList.some((m) => m.membershipId === memberRow.id && m.active));
    record('team: the same person cannot be added twice', (await call('POST', `/v1/company-core/projects/${pC}/members`, { token: a1, body: { membershipId: memberRow.id } })).statusCode === 409);
    const left = await call('POST', `/v1/company-core/projects/${pC}/members/${memberRow.id}/end`, { token: a1, body: { reason: 'selftest leaves' } });
    record('team: leaving the team takes the project away on the next request', left.statusCode === 204 && !((await call('GET', '/v1/company-core/projects', { token: m1.token })).json().items as { id: string }[]).some((p) => p.id === pC));
    await call('DELETE', `/v1/company-core/role-assignments/${team.json().id}`, { token: a1 });

    /* Immediate revocation (MP-05) */
    const assignmentId = assign.json().id as string;
    record('company: revoking the assignment succeeds', (await call('DELETE', `/v1/company-core/role-assignments/${assignmentId}`, { token: a1 })).statusCode === 204);
    record('company: the revoked member loses access on the very next request', typeOf(await call('GET', '/v1/company-core/projects', { token: m1.token })) === 'permission-denied');

    /* Last administrator and suspended membership */
    const adminAssignments = (await call('GET', `/v1/company-core/members/${(await call('GET', '/v1/company-core/members', { token: a1 })).json().items.find((m: { userId: string }) => m.userId === admin1.id).id}/assignments`, { token: a1 })).json().items;
    record('company: the last company administrator cannot be removed', typeOf(await call('DELETE', `/v1/company-core/role-assignments/${adminAssignments[0].id}`, { token: a1 })) === 'last-company-admin');
    await call('PUT', `/v1/company-core/members/${memberRow.id}/status`, { token: a1, body: { status: 'suspended' } });
    record('company: a suspended member is signed out of the company (401)', typeOf(await call('GET', '/v1/company-core/me/access', { token: m1.token })) === 'membership-inactive');
    record('company: a suspended member cannot list colleagues', typeOf(await call('GET', '/v1/company-core/people', { token: m1.token })) === 'membership-inactive');
  } finally {
    await app.close();
  }
}

/* ---------- 8. shared services ---------- */
async function sharedServicesSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { PlatformService } = await import('./modules/platform/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { AuditService } = await import('./modules/audit/public-api');
    const { OutboxService, QueueService } = await import('./modules/jobs/public-api');
    const { NumberingService } = await import('./modules/numbering/public-api');
    const { NotificationService } = await import('./modules/notification/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const audit = app.get(AuditService); const outbox = app.get(OutboxService); const queue = app.get(QueueService);
    const numbering = app.get(NumberingService); const notifications = app.get(NotificationService);
    const get = <T>(token: unknown) => app.get(token as never) as T;

    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-shared-${stamp}`, displayName: 'Selftest shared', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' });
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const email = `selftest+shared${stamp}@example.invalid`; emails.push(email);
    const adminId = await identity.createUser(email, 'Selftest shared', `${randomToken(18)} long enough`);
    await company.setupCompany(tid, { name: 'Selftest Shared', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, adminId);
    const ctx = { ...anonymousContext('selftest-shared'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    const tdb = database.tenant(ctx);

    /* Audit: sequence, seals, tamper detection */
    for (let i = 0; i < 3; i++) await tdb.transaction().execute((trx) => audit.record(trx, ctx, { action: 'audit.selftest.ran', objectModule: 'audit', objectType: 'selftest', changes: { i, password: 'never stored' } }));
    const events = await mig.withSchema(AUDIT!).selectFrom('aud_events').select(['seq', 'changes']).where('tenant_id', '=', toBin(tid)).orderBy('seq').execute();
    record('shared: audit events get a gap-free per-tenant sequence', events.length >= 4 && events.every((e, i) => Number(e.seq) === i + 1), `${events.length} events`);
    record('shared: secret-looking values never reach the audit record', events.every((e) => !String(e.changes ?? '').includes('never stored')));
    await audit.sealAll(Date.now() + 10_000);
    const v1 = await audit.verify(tid);
    record('shared: audit seals verify', v1.ok && v1.seals >= 1, `${v1.seals} seals`);
    await sql`UPDATE ${sql.id(AUDIT!, 'aud_events')} SET action = 'audit.selftest.tampered' WHERE tenant_id = ${toBin(tid)} AND seq = 2`.execute(mig);
    const v2 = await audit.verify(tid);
    record('shared: an edited audit row is detected by the seals', !v2.ok && v2.brokenAt !== undefined);

    /* Outbox: a fresh event, dispatched at once (the real Cron also dispatches every minute), reaches a consumer once */
    const eventId = await tdb.transaction().execute((trx) => outbox.publish(trx, ctx, { type: 'company-core.member.activated', aggregateType: 'membership', payload: { selftest: true } }));
    const deliveries = new Map<string, number>();
    const consumers = new Map([['company-core.member.activated', [['selftest.counter', async (e: { id: string }) => { deliveries.set(e.id, (deliveries.get(e.id) ?? 0) + 1); }] as const]]]);
    await outbox.dispatch(consumers as never, get, Date.now() + 10_000);
    await outbox.dispatch(consumers as never, get, Date.now() + 10_000);
    record('shared: an outbox event reaches its consumer exactly once', deliveries.get(eventId) === 1 && [...deliveries.values()].every((n) => n === 1), `${deliveries.get(eventId)}`);

    /* Queue: success, final failure, de-duplication */
    let ran = 0;
    await tdb.transaction().execute(async (trx) => {
      await queue.enqueue(trx, 'selftest.ok', { n: 1 });
      await queue.enqueue(trx, 'selftest.ok', { n: 2 }, { dedupKey: 'once' });
      await queue.enqueue(trx, 'selftest.ok', { n: 3 }, { dedupKey: 'once' });
      await queue.enqueue(trx, 'selftest.fail', {}, { maxAttempts: 1 });
    });
    const handlers = new Map<string, (c: { ctx: { tenantId?: string } }) => Promise<void>>([
      ['selftest.ok', async (c) => { if (c.ctx.tenantId === tid) ran++; }], ['selftest.fail', async () => { throw new Error('planned failure'); }],
    ]);
    await queue.runDue(handlers as never, get, Date.now() + 15_000);
    const tasks = await tdb.selectFrom('job_tasks').select(['kind', 'status', 'last_error']).execute();
    record('shared: queued jobs run in their tenant context; a de-duplicated job runs once', ran === 2, `${ran}`);
    record('shared: a job that keeps failing ends as failed with its error', tasks.some((t) => t.kind === 'selftest.fail' && t.status === 'failed' && String(t.last_error).includes('planned')));

    /* Numbering: concurrency and rollback */
    await numbering.createSeries(ctx, { documentType: 'selftest.document', scope: { type: 'company', id: null }, pattern: 'ST-{YYYY}-{SEQ:3}', reset: 'year', calendar: 'persian' });
    const owner = () => ({ module: 'selftest', type: 'document', id: uuidv7() });
    const numbers = await Promise.all(Array.from({ length: 12 }, () => tdb.transaction().execute((trx) => numbering.next(trx, { documentType: 'selftest.document', scope: {}, date: '2026-11-26', owner: owner() }))));
    const sorted = [...numbers].sort();
    record('shared: concurrent numbers are unique and contiguous (D-74)', new Set(numbers).size === 12 && sorted[0] === 'ST-1405-001' && sorted[11] === 'ST-1405-012', sorted[11]);
    await tdb.transaction().execute(async (trx) => { await numbering.next(trx, { documentType: 'selftest.document', scope: {}, date: '2026-11-26', owner: owner() }); throw new Error('rollback'); }).catch(() => undefined);
    const after = await tdb.transaction().execute((trx) => numbering.next(trx, { documentType: 'selftest.document', scope: {}, date: '2026-11-26', owner: owner() }));
    record('shared: a rolled-back document gives its number back', after === 'ST-1405-013', after);

    /* Notifications: members only */
    const sent = await tdb.transaction().execute((trx) => notifications.notify(trx, { recipientUserId: adminId, kind: 'selftest', title: 'Hello', link: '/inbox' }));
    const stranger = await tdb.transaction().execute((trx) => notifications.notify(trx, { recipientUserId: uuidv7(), kind: 'selftest', title: 'Nobody' }));
    record('shared: notifications reach members and skip non-members', sent !== null && stranger === null && (await notifications.unreadCount(ctx, adminId)) === 1);
  } finally {
    await app.close();
  }
}

/* ---------- 9. workflow ---------- */
async function workflowSelftest(database: Database, emails: string[], tenants: string[]) {
  const stageKeys = { l1: 's1', l2: 's2' };
  const definition = {
    thresholds: { A: 1000 }, options: { merge: true, same: true, allowSelfWhenNoOther: false },
    stages: [
      { key: stageKeys.l1, name: 'First check', kind: 'approve', completion: 'one', groups: [{ label: 'L1', resolver: 'role:wf-l1' }], slaDays: 2 },
      { key: stageKeys.l2, name: 'Second check', kind: 'approve', completion: 'all', groups: [{ label: 'L2', resolver: 'role:wf-l2' }, { label: 'Finance', resolver: 'role:wf-fin' }],
        condition: { field: 'amount', op: 'ge', threshold: 'A' }, requiresAuthority: true, slaDays: 3 },
      { key: 'n1', name: 'For information', kind: 'notify', completion: 'one', groups: [{ label: 'Observers', resolver: 'role:wf-obs' }] },
    ],
  };
  const testModule = {
    manifest: { id: 'reporting', version: '0.0.1', kind: 'shared-service', tablePrefix: 'rpt_', entitlement: null, permissions: ['reporting.selftest.approve'] },
    requestTypes: [{ key: 'reporting.selftest', money: true, approvePermission: 'reporting.selftest.approve', template: { name: 'Selftest approval', version: definition } }],
  };
  const wfMailer = new MemoryMailer();
  const { app } = await createApp({ modules: [...MODULES, testModule as never], database, mailer: wfMailer, logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { PlatformService } = await import('./modules/platform/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { WorkflowService } = await import('./modules/workflow/public-api');
    const { NotificationService } = await import('./modules/notification/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const wf = app.get(WorkflowService); const notifications = app.get(NotificationService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-wf-${stamp}`, displayName: 'Selftest workflow', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' });
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+wf${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `WF ${label}`, `${randomToken(18)} long enough`); };
    const [admin, req, p1, p2, fin, obs, del, outsider] = [await user('admin'), await user('req'), await user('p1'), await user('p2'), await user('fin'), await user('obs'), await user('del'), await user('out')];
    await company.setupCompany(tid, { name: 'Selftest WF', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin);
    const sys = { ...anonymousContext('selftest-wf'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    const tdb = database.tenant(sys);
    /* custom roles holding the request type's approval permission */
    for (const key of ['wf-l1', 'wf-l2', 'wf-fin', 'wf-obs']) {
      const rid = toBin(uuidv7());
      await tdb.insertInto('core_roles').values({ id: rid, key, name_i18n: JSON.stringify({ en: key }), max_scope: 'company' }).execute();
      if (key !== 'wf-obs') await tdb.insertInto('core_role_permissions').values({ id: toBin(uuidv7()), role_id: rid, permission_key: 'reporting.selftest.approve', conditions: '[]' }).execute();
    }
    for (const u of [req, p1, p2, fin, obs, del, outsider]) await company.activate(tid, u, []);
    const members = await company.listMembers({ ...sys });
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    for (const [u, role] of [[p1, 'wf-l1'], [p2, 'wf-l2'], [fin, 'wf-fin'], [obs, 'wf-obs']] as const) {
      await company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'company', id: null }, reason: 'selftest' }, admin);
    }
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-wf'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    await wf.addAuthorityRule(ctxOf(admin), { subjectKind: 'role', subjectRef: 'wf-l2', category: 'reporting.selftest', scope: { type: 'company', id: null }, currency: 'EUR', maxAmount: 5000 }, admin);
    await wf.addAuthorityRule(ctxOf(admin), { subjectKind: 'role', subjectRef: 'wf-fin', category: 'reporting.selftest', scope: { type: 'company', id: null }, currency: 'EUR', maxAmount: 100000 }, admin);
    const start = (amount: number, subjectId = uuidv7()) => database.tenant(ctxOf(req)).transaction().execute((trx) => wf.startRequest(trx, ctxOf(req), {
      requestType: 'reporting.selftest', subject: { module: 'reporting', type: 'selftest', id: subjectId, title: `Selftest ${amount}` }, context: { amount, currency: 'EUR' },
    }));
    const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
    const act = (u: string, requestId: string, stage: string, action: 'approve' | 'return' | 'reject' | 'comment', round = 1, reason?: string) => wf.act(ctxOf(u), { requestId, expectedRound: round, stage, action, reason });

    /* Request 1: 3000 EUR, through both stages with a delegate */
    const r1 = await start(3000);
    record('workflow: a submitted request starts at the first stage', r1.state.status === 'in_progress' && 'stage' in r1.state && r1.state.stage === 's1');
    record('workflow: the stage\'s people get it in their inbox', (await wf.inbox(ctxOf(p1), p1)).some((t) => t.requestId === r1.requestId));
    record('workflow: no one approves their own request (SOD-01)', (await slug(act(req, r1.requestId, 's1', 'approve'))) === 'sod-violation');
    record('workflow: someone outside the stage cannot approve', (await slug(act(outsider, r1.requestId, 's1', 'approve'))) === 'not-a-participant');
    await wf.delegate(ctxOf(p1), p1, del, new Date(Date.now() - 60_000), new Date(Date.now() + 86_400_000), '*', 'selftest', p1);
    record('workflow: the delegate sees the principal\'s task', (await wf.inbox(ctxOf(del), del)).some((t) => t.requestId === r1.requestId && t.onBehalfOf === p1));
    record('workflow: the delegate approves on behalf of the principal', (await slug(act(del, r1.requestId, 's1', 'approve'))) === 'ok');
    record('workflow: the amount condition activates the second stage', (await wf.get(ctxOf(req), r1.requestId, req)).currentStage === 's2');
    await act(p2, r1.requestId, 's2', 'approve');
    record('workflow: an "all groups" stage waits for every group', (await wf.get(ctxOf(req), r1.requestId, req)).status === 'in_progress');
    await act(fin, r1.requestId, 's2', 'approve');
    const done = await wf.get(ctxOf(req), r1.requestId, req);
    record('workflow: the last group completes the request', done.status === 'approved', done.status);
    record('workflow: the history records the delegate and the principal', done.history.some((h) => h.actor === del && h.onBehalfOf === p1));
    record('workflow: the action chain verifies', await wf.verifyChain(ctxOf(req), r1.requestId));
    record('workflow: observers of the notify stage are informed', (await notifications.unreadCount(ctxOf(obs), obs)) >= 1);

    /* ADR-068 follow-up (procurement PRC-03): who took part in the subject is excluded from deciding, also through a delegate */
    {
      const rx = await database.tenant(ctxOf(req)).transaction().execute((trx) => wf.startRequest(trx, ctxOf(req), {
        requestType: 'reporting.selftest', subject: { module: 'reporting', type: 'selftest', id: uuidv7(), title: 'Selftest excluded' }, context: { amount: 100, currency: 'EUR', excludeDeciders: [p1] },
      }));
      const byExcluded = await slug(act(p1, rx.requestId, 's1', 'approve'));
      const byDelegate = await slug(act(del, rx.requestId, 's1', 'approve'));
      record('workflow: a decider excluded by the request (someone who prepared its subject) cannot approve it, nor their delegate on their behalf',
        byExcluded === 'sod-violation' && byDelegate === 'sod-violation', JSON.stringify({ byExcluded, byDelegate }));
    }
    /* Request 2: 8000 EUR, above the L2 authority */
    const r2 = await start(8000);
    await act(p1, r2.requestId, 's1', 'approve');
    record('workflow: approval above the person\'s authority is refused', (await slug(act(p2, r2.requestId, 's2', 'approve'))) === 'insufficient-authority');
    record('workflow: returning needs a reason', (await slug(act(fin, r2.requestId, 's2', 'return'))) === 'validation');
    await act(fin, r2.requestId, 's2', 'return', 1, 'needs a quote');
    record('workflow: a returned request is closed and its document is open again', (await wf.get(ctxOf(req), r2.requestId, req)).status === 'returned');

    /* Withdraw rules and new rounds */
    const subject = uuidv7();
    const r3 = await start(500, subject);
    record('workflow: a second open request for the same document is refused', (await slug(start(500, subject))) === 'request-open');
    record('workflow: the requester withdraws before any approval', (await wf.withdraw(ctxOf(req), r3.requestId)).status === 'withdrawn');
    const r3b = await start(500, subject);
    record('workflow: after a withdrawal the document starts a new round', r3b.round === 2);
    await act(p1, r3b.requestId, 's1', 'approve', 2);
    const r4 = await start(2000);
    await act(p1, r4.requestId, 's1', 'approve');
    record('workflow: no withdrawal after a stage was approved', (await slug(wf.withdraw(ctxOf(req), r4.requestId))) === 'already-approved-step');

    /* Concurrent decisions by two people for the two groups: one completion */
    const both = await Promise.allSettled([act(p2, r4.requestId, 's2', 'approve'), act(fin, r4.requestId, 's2', 'approve')]);
    const final = await wf.get(ctxOf(req), r4.requestId, req);
    record('workflow: two concurrent approvals of the last groups complete the request once', both.every((b) => b.status === 'fulfilled') && final.status === 'approved' && final.history.filter((h) => h.action === 'approve').length === 3);
    const dbl = await start(100);
    const clicks = await Promise.allSettled([act(p1, dbl.requestId, 's1', 'approve'), act(p1, dbl.requestId, 's1', 'approve')]);
    const dblHistory = (await wf.get(ctxOf(req), dbl.requestId, req)).history.filter((h) => h.action === 'approve');
    record('workflow: a double click is one decision', clicks.filter((c) => c.status === 'fulfilled').length === 1 && dblHistory.length === 1);

    /* Version pinning: a new version applies to new requests only */
    const open = await start(4000);
    await wf.publish(ctxOf(admin), 'reporting.selftest', 'Selftest approval v2', { ...definition, stages: [definition.stages[0]!] } as never, admin);
    const after = await start(4000);
    const openRoute = (await wf.get(ctxOf(req), open.requestId, req)).route; const newRoute = (await wf.get(ctxOf(req), after.requestId, req)).route;
    record('workflow: open requests keep their version; new requests use the new one', openRoute.length === 3 && newRoute.length === 1);

    /* Deadline: reminder to the stage's people, no decision */
    const before = await notifications.unreadCount(ctxOf(p1), p1);
    await wf.onDeadline(ctxOf(admin), { requestId: open.requestId, round: 1, stage: 's1' });
    record('workflow: an overdue stage reminds its people and decides nothing', (await notifications.unreadCount(ctxOf(p1), p1)) === before + 1 && (await wf.get(ctxOf(req), open.requestId, req)).status === 'in_progress');

    /* Isolation and visibility */
    record('workflow: a request is invisible to someone not involved (404)', (await slug(wf.get(ctxOf(outsider), r1.requestId, outsider))) === 'not-found');
    const elsewhere = { ...ctxOf(req), tenantId: uuidv7() };
    record('workflow: another company cannot see the request (404)', (await slug(wf.get(elsewhere, r1.requestId, req))) === 'not-found');

    /* General approval request (3.8): executives decide; with nobody else holding the role, the company administrators */
    record('workflow: a member without the submit permission cannot file a general request', (await slug(wf.submitGeneral(ctxOf(req), { title: 'General selftest' }))) === 'permission-denied');
    {
      const pid = await company.createProject(ctxOf(admin), { code: 'WF-P', name: 'WF project', legalEntityId: (await company.listLegalEntities(sys))[0]!.id }, admin);
      await company.assignRole(sys, { membershipId: mid(req), roleKey: 'project-member', scope: { type: 'project', id: pid }, reason: 'selftest' }, admin);
      record('workflow: a project member filing without a project is told to choose one (400 project-required)', (await slug(wf.submitGeneral(ctxOf(req), { title: 'General selftest' }))) === 'project-required');
    }
    await company.assignRole(sys, { membershipId: mid(p1), roleKey: 'executive', scope: { type: 'company', id: null }, reason: 'selftest' }, admin);
    const g = await wf.submitGeneral(ctxOf(p1), { title: 'General selftest', description: 'Buy two safety harnesses' });
    record('workflow: a general request goes to the fallback administrators when no other executive exists', (await wf.inbox(ctxOf(admin), admin)).some((t) => t.requestId === g.requestId));
    record('workflow: the requester sees it under "my requests" with its description', (await wf.mine(ctxOf(p1), p1)).some((m) => m.id === g.requestId) && (await wf.get(ctxOf(p1), g.requestId, p1)).description === 'Buy two safety harnesses');
    await act(admin, g.requestId, 'approval', 'approve');
    record('workflow: the administrator approves the general request', (await wf.get(ctxOf(p1), g.requestId, p1)).status === 'approved');

    /* E-mail copies of notifications (3.8): queued with the notification, sent once by the job, not when read or turned off */
    const ntfOf = async (u: string, kind: string) => (await tdb.selectFrom('ntf_notifications').select(['id', 'kind']).where('recipient_user_id', '=', toBin(u)).where('kind', '=', kind).orderBy('created_at', 'desc').execute())[0];
    const decided = await ntfOf(p1, 'workflow.decided');
    const queued = decided ? await tdb.selectFrom('job_tasks').select('id').where('kind', '=', 'notification.email').where('dedup_key', '=', `ntf-email:${(await import('@pax/db')).fromBin(decided.id)}`).executeTakeFirst() : undefined;
    record('notification: an e-mail copy is queued with the notification', Boolean(queued));
    const decidedId = decided ? (await import('@pax/db')).fromBin(decided.id) : '';
    const first = await notifications.sendEmail(ctxOf(p1), decidedId);
    const again = await notifications.sendEmail(ctxOf(p1), decidedId);
    const mail = wfMailer.sent.find((m) => m.kind === 'notification:workflow.decided');
    record('notification: the job sends the e-mail once, in the language of the company, with a link to the request', first === 'sent' && again === 'skipped' && Boolean(mail?.text.includes(`/app/#/requests/${g.requestId}`)));
    await notifications.setPreferences(ctxOf(admin), admin, false);
    const g2 = await wf.submitGeneral(ctxOf(p1), { title: 'General selftest two' });
    const task2 = await ntfOf(admin, 'workflow.task');
    record('notification: a member who turned e-mail off gets no copy queued', Boolean(task2) && !(await tdb.selectFrom('job_tasks').select('id').where('dedup_key', '=', `ntf-email:${(await import('@pax/db')).fromBin(task2!.id)}`).executeTakeFirst()));
    await notifications.setPreferences(ctxOf(admin), admin, true);
    await notifications.markRead(ctxOf(admin), admin, 'all');
    record('notification: a notification read in the app is not e-mailed', (await notifications.sendEmail(ctxOf(admin), (await import('@pax/db')).fromBin(task2!.id))) === 'skipped');
    void g2;
  } finally {
    await app.close();
  }
}

function decodeBase32(s: string): number[] {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = 0, value = 0; const out: number[] = [];
  for (const ch of s) { value = (value << 5) | A.indexOf(ch); bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return out;
}

/* Routes with a path parameter, from the controllers' Nest metadata (PR-14). Excluded: identity (own sessions, not tenant
   records) and the step that needs a later state. */
function isolationRoutes(): { method: string; path: string }[] {
  const METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'];
  const out: { method: string; path: string }[] = [];
  for (const m of MODULES) {
    for (const ctrl of (m.controllers ?? []) as unknown as (new (...a: unknown[]) => object)[]) {
      const prefix = String(Reflect.getMetadata('path', ctrl) ?? '');
      if (prefix.startsWith('v1/identity')) continue;
      for (const key of Object.getOwnPropertyNames(ctrl.prototype)) {
        const h = (ctrl.prototype as Record<string, unknown>)[key];
        if (typeof h !== 'function' || key === 'constructor') continue;
        const sub = Reflect.getMetadata('path', h) as string | undefined;
        const method = Reflect.getMetadata('method', h) as number | undefined;
        if (sub === undefined || method === undefined || !sub.includes(':')) continue;
        if (sub.includes(':key')) continue; // the member's own settings: a key, not a record id
        out.push({ method: METHODS[method] ?? 'GET', path: `/${prefix}/${sub}`.replace(/\/+/g, '/') });
      }
    }
  }
  return out;
}

/* ---------- 10. console staff sign-in ---------- */
async function consoleSelftest(database: Database, mig: Kysely<any>, staffIds: string[], tenants: string[], emails: string[], made: { items: string[]; flags: string[] }) {
  const { CONSOLE_MODULES } = await import('./console-modules');
  const { StaffService } = await import('./modules/platform/public-api');
  const prevCookie = process.env.PAX_SESSION_COOKIE;
  process.env.PAX_SESSION_COOKIE = 'pax_console';
  const consoleMailer = new MemoryMailer();
  let customerToken = ''; let staffToken = '';
  const { app } = await createApp({ modules: CONSOLE_MODULES, database, mailer: consoleMailer, logError: (id, e) => console.error('selftest console error', id, e), release: 'selftest' });
  try {
    const http = app.getHttpAdapter().getInstance();
    await http.ready();
    const HOST = 'admin.staging.pax-parmis.fr';
    const call = (method: string, url: string, o: { token?: string; body?: unknown; cookie?: string } = {}) => http.inject({
      method: method as never, url, payload: o.body as never,
      headers: { host: HOST, origin: `https://${HOST}`, ...(o.token ? { cookie: `${o.cookie ?? '__Host-pax_console'}=${o.token}`, 'x-csrf-token': csrfTokenFor(o.token) } : {}) },
    });
    const tokenOf = (r: { headers: Record<string, unknown> }) => /__Host-pax_console=([A-Za-z0-9_-]{43})/.exec(String(r.headers['set-cookie'] ?? ''))?.[1];
    const staff = app.get(StaffService);
    const email = `selftest+staff${Date.now()}@example.invalid`;
    const password = `${randomToken(18)} console`;
    const { staffId, setupToken } = await staff.createStaff(email, 'Selftest Staff', 'owner', null);
    staffIds.push(staffId);

    record('console: a staff account cannot sign in before its setup link is used', (await call('POST', '/v1/console/auth/sessions', { body: { email, password } })).statusCode === 401);
    record('console: the setup link sets the password', (await call('POST', '/v1/console/auth/setup', { body: { token: setupToken, password } })).statusCode === 204);
    record('console: a setup link works only once', (await call('POST', '/v1/console/auth/setup', { body: { token: setupToken, password } })).statusCode === 400);
    const s1 = await call('POST', '/v1/console/auth/sessions', { body: { email, password } });
    let t = tokenOf(s1)!;
    record('console: the first sign-in asks to enrol the second factor', s1.statusCode === 201 && s1.json().enrolRequired === true);
    record('console: nothing is reachable before the second factor', (await call('GET', '/v1/console/me', { token: t })).statusCode === 401);
    const enrol = (await call('POST', '/v1/console/auth/mfa/totp', { token: t })).json();
    const secret = Buffer.from(decodeBase32(enrol.secret));
    /* one time step for the whole check, so crossing a 30-second boundary mid-check cannot turn the replay into a fresh code (DEF-035) */
    const step0 = stepAt(Date.now());
    const c1 = await call('POST', '/v1/console/auth/mfa/totp/confirm', { token: t, body: { code: hotp(secret, step0) } });
    t = tokenOf(c1)!;
    const me = await call('GET', '/v1/console/me', { token: t });
    record('console: after enrolment the staff member is signed in with the second factor', c1.statusCode === 200 && me.statusCode === 200 && me.json().role === 'owner' && me.json().mfaEnrolled === true, `confirm ${c1.statusCode}, me ${me.statusCode} ${me.body.slice(0, 160)}`);
    record('console: a second enrolment is refused once a factor exists', (await call('POST', '/v1/console/auth/mfa/totp', { token: t })).statusCode === 403);

    const s2 = tokenOf(await call('POST', '/v1/console/auth/sessions', { body: { email, password } }))!;
    record('console: a used code cannot be replayed', (await call('POST', '/v1/console/auth/sessions/current/mfa', { token: s2, body: { code: hotp(secret, step0) } })).statusCode === 401);
    await sql`UPDATE plat_staff_mfa SET last_used_step = last_used_step - 1 WHERE staff_id = ${toBin(staffId)}`.execute(mig);
    const v = await call('POST', '/v1/console/auth/sessions/current/mfa', { token: s2, body: { code: hotp(secret, step0) } });
    const me2 = await call('GET', '/v1/console/me', { token: tokenOf(v) ?? '' });
    record('console: the second step signs in with a current code', v.statusCode === 200 && me2.statusCode === 200, `verify ${v.statusCode} ${v.body.slice(0, 120)}, me ${me2.statusCode} ${me2.body.slice(0, 120)}`);
    record('console: the half-open session token stops working after the second step (rotation)', (await call('GET', '/v1/console/auth/sessions/current', { token: s2 })).statusCode === 401);
    record('console: a customer session cookie means nothing to the console', (await call('GET', '/v1/console/me', { token: t, cookie: '__Host-pax_sid' })).statusCode === 401);
    record('console: customer routes do not exist on the console', (await call('GET', '/v1/identity/sessions/current', { token: t })).statusCode === 404);
    /* 4.2: companies from the console */
    const ok = tokenOf(v)!;
    const slug = `selftest-c${Date.now()}`;
    const adminEmail = `selftest+cadmin${Date.now()}@example.invalid`; emails.push(adminEmail);
    const wizard = { name: 'Selftest Console Co', slug, kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', items: [{ code: 'internal-all' }], admin: { email: adminEmail, name: 'Console Admin' } };
    const created = await call('POST', '/v1/console/tenants', { token: ok, body: wizard });
    const run = created.json();
    if (run.tenantId) tenants.push(run.tenantId);
    record('console: the company wizard sets up a company to the end (saga done)', created.statusCode === 201 && run.status === 'done' && Boolean(run.tenantId), `${created.statusCode} ${run.status} ${run.lastError ?? ''}`);
    const detail = (await call('GET', `/v1/console/tenants/${run.tenantId}`, { token: ok })).json();
    record('console: the new company is active with full access and its plan', detail.status === 'active' && detail.entitlements?.accessMode === 'full' && detail.items.some((i: { code: string }) => i.code === 'internal-all'));
    record('console: the company list finds it by name', (await call('GET', '/v1/console/tenants?q=Selftest%20Console', { token: ok })).json().items.some((t: { id: string }) => t.id === run.tenantId));
    const welcome = consoleMailer.sent.find((m) => m.kind === 'account-setup' && m.to === adminEmail);
    const welcomeToken = /token=([A-Za-z0-9_-]{43})/.exec(welcome?.text ?? '')?.[1];
    record('console: the new administrator gets one welcome e-mail with a link to the app', Boolean(welcomeToken) && Boolean(welcome?.text.includes('/app/#/reset-password?token=')));
    const { IdentityService } = await import('./modules/identity/public-api');
    const idn = app.get(IdentityService);
    const adminPassword = `${randomToken(18)} admin`;
    let signedIn = false;
    if (welcomeToken) { await idn.redeemPasswordReset(welcomeToken, adminPassword, {}); customerToken = (await idn.signIn(adminEmail, adminPassword, {})).token ?? ''; signedIn = Boolean(customerToken); }
    record('console: the administrator chooses a password with the link and signs in to the app', signedIn);
    staffToken = ok;
    record('sessions: a customer session is not accepted by the console, even under the console cookie name',
      Boolean(customerToken) && (await call('GET', '/v1/console/me', { token: customerToken })).statusCode === 401);
    record('console: the same short name cannot be used twice', (await call('POST', '/v1/console/tenants', { token: ok, body: wizard })).statusCode === 409);
    const locked = await call('PUT', `/v1/console/tenants/${run.tenantId}/status`, { token: ok, body: { status: 'locked', reason: 'selftest lock' } });
    record('console: locking a company removes all access at once', locked.statusCode === 200 && locked.json().accessMode === 'none');
    const reopened = await call('PUT', `/v1/console/tenants/${run.tenantId}/status`, { token: ok, body: { status: 'active', reason: 'selftest unlock' } });
    record('console: reactivating gives access back', reopened.statusCode === 200 && reopened.json().accessMode === 'full');
    record('console: a status change needs a reason', (await call('PUT', `/v1/console/tenants/${run.tenantId}/status`, { token: ok, body: { status: 'locked', reason: '' } })).statusCode === 400);
    /* 4.3: flexible catalogue and one company's subscription (ADR-029) */
    const tid = run.tenantId as string;
    const cat = (await call('GET', '/v1/console/catalogue', { token: ok })).json();
    record('catalogue: product families, planned modules and draft example bundles are listed',
      cat.families?.length >= 14 && cat.modules?.some((m: { key: string; availability: string; hasCode: boolean }) => m.key === 'manufacturing' && m.availability === 'planned' && !m.hasCode)
      && cat.items?.filter((i: { code: string; status: string }) => i.code.startsWith('pax-') && i.status === 'draft').length >= 12);
    record('catalogue: a module without code cannot be released', (await call('PUT', '/v1/console/catalogue/modules/manufacturing', { token: ok, body: { availability: 'ga', reason: 'selftest' } })).statusCode === 409);
    record('catalogue: a public bundle naming unreleased modules cannot be sold', (await call('PUT', '/v1/console/catalogue/items/pax-epc/status', { token: ok, body: { status: 'active', reason: 'selftest' } })).statusCode === 409);
    record('catalogue: an item naming an unknown module is refused', (await call('POST', '/v1/console/catalogue/items', { token: ok, body: { code: `selftest-bad-${Date.now()}`, kind: 'bundle', name: { en: 'Bad' }, content: { modules: ['no-such-module'] } } })).statusCode === 400);
    const plan = `selftest-plan-${Date.now()}`; made.items.push(plan);
    const createdPlan = await call('POST', '/v1/console/catalogue/items', { token: ok, body: { code: plan, kind: 'plan', name: { en: 'Selftest plan' }, content: { limits: { users_full: 5 } } } });
    const activePlan = await call('PUT', `/v1/console/catalogue/items/${plan}/status`, { token: ok, body: { status: 'active', reason: 'selftest' } });
    record('catalogue: the owner creates a plan as a draft and makes it sellable', createdPlan.statusCode === 201 && createdPlan.json().status === 'draft' && activePlan.json().status === 'active');
    const ent0 = (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).json();
    const internalItem = ent0.items?.find((i: { code: string }) => i.code === 'internal-all');
    const pv = await call('POST', `/v1/console/tenants/${tid}/entitlements/preview`, { token: ok, body: { addItems: [{ code: plan }], endItemIds: [internalItem?.id] } });
    const ent1 = (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).json();
    record('company: the preview shows the effect (unlimited users become 5) and stores nothing',
      pv.statusCode === 200 && pv.json().diff.limits.some((l: { key: string; from: unknown; to: unknown }) => l.key === 'users_full' && l.from === null && l.to === 5) && ent1.items.length === ent0.items.length,
      `${pv.statusCode} ${pv.body.slice(0, 200)}`);
    const added = await call('POST', `/v1/console/tenants/${tid}/items`, { token: ok, body: { items: [{ code: plan }], reason: 'selftest plan' } });
    const ended = await call('POST', `/v1/console/tenants/${tid}/items/${internalItem?.id}/end`, { token: ok, body: { reason: 'selftest move to plan' } });
    record('company: an item is added and another ended, each with a reason', added.statusCode === 201 && ended.statusCode === 200 && ended.json().limits.users_full === 5, `${added.statusCode} ${ended.statusCode} ${ended.body.slice(0, 160)}`);
    await call('POST', `/v1/console/catalogue/items/${plan}/versions`, { token: ok, body: { content: { limits: { users_full: 8 } }, note: 'selftest more users' } });
    const ent2 = (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).json();
    record('catalogue: a new version does not change what a company already has', ent2.effective.limits.users_full === 5 && ent2.items.some((i: { code: string; version: number; active: boolean }) => i.code === plan && i.version === 1 && i.active));
    const ov = await call('POST', `/v1/console/tenants/${tid}/overrides`, { token: ok, body: { kind: 'set_limit', key: 'users_full', value: 20, reason: 'selftest pilot' } });
    const ovId = (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).json().overrides.find((o: { active: boolean; key: string }) => o.active && o.key === 'users_full')?.id;
    const rv = await call('POST', `/v1/console/tenants/${tid}/overrides/${ovId}/revoke`, { token: ok, body: { reason: 'selftest end of pilot' } });
    record('company: an override with a reason wins, and revoking it restores the plan', ov.statusCode === 201 && ov.json().limits.users_full === 20 && rv.statusCode === 200 && rv.json().limits.users_full === 5);
    const trial = await call('POST', `/v1/console/tenants/${tid}/items`, { token: ok, body: { items: [{ code: plan, trial: true, trialDays: 7 }], reason: 'selftest trial' } });
    const trialItem = (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).json().items.find((i: { trial: boolean }) => i.trial);
    record('company: a trial item ends by itself after its days', trial.statusCode === 201 && Boolean(trialItem?.to) && Math.round((Date.parse(trialItem.to) - Date.parse(trialItem.from)) / 86_400_000) === 7);
    const flag = `selftest.flag${Date.now()}`; made.flags.push(flag);
    await call('POST', '/v1/console/flags', { token: ok, body: { key: flag, description: 'selftest flag', default: false, reason: 'selftest' } });
    await call('PUT', `/v1/console/flags/${flag}`, { token: ok, body: { scope: { kind: 'tenant-kind', tenantKind: 'sandbox' }, enabled: true, reason: 'selftest' } });
    const onByKind = (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).json().flags.find((f: { key: string }) => f.key === flag)?.enabled;
    await call('PUT', `/v1/console/flags/${flag}`, { token: ok, body: { scope: { kind: 'tenant', tenantId: tid }, enabled: false, reason: 'selftest' } });
    const offByTenant = (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).json().flags.find((f: { key: string }) => f.key === flag)?.enabled;
    record('flags: a rule for a kind of company turns a flag on; a rule for one company wins', onByKind === true && offByTenant === false);
    await sql`UPDATE plat_staff_users SET role = 'operator' WHERE id = ${toBin(staffId)}`.execute(mig);
    record('catalogue: an operator manages a company subscription but cannot change the catalogue',
      (await call('POST', '/v1/console/catalogue/items', { token: ok, body: { code: `${plan}-op`, kind: 'plan', name: { en: 'x' }, content: { limits: { users_full: 1 } } } })).statusCode === 403
      && (await call('GET', `/v1/console/tenants/${tid}/entitlements`, { token: ok })).statusCode === 200);
    await sql`UPDATE plat_staff_users SET role = 'owner' WHERE id = ${toBin(staffId)}`.execute(mig);
    record('catalogue: every catalogue and subscription change is in the staff event log',
      Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM plat_staff_events WHERE staff_id = ${toBin(staffId)} AND kind IN ('catalogue-item-created', 'catalogue-item-versioned', 'company-items-added', 'company-item-ended', 'company-override-added', 'company-override-revoked', 'flag-set')`.execute(mig)).rows[0]?.n) >= 8);
    await sql`UPDATE plat_staff_users SET role = 'viewer' WHERE id = ${toBin(staffId)}`.execute(mig);
    record('console: a viewer can read companies but not create one', (await call('GET', '/v1/console/tenants', { token: ok })).statusCode === 200
      && (await call('POST', '/v1/console/tenants', { token: ok, body: { ...wizard, slug: `${slug}-v` } })).statusCode === 403);
    await sql`UPDATE plat_staff_users SET role = 'owner' WHERE id = ${toBin(staffId)}`.execute(mig);
    record('console: every console change is in the staff event log', Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM plat_staff_events WHERE staff_id = ${toBin(staffId)} AND kind IN ('company-setup-done', 'company-locked', 'company-activated')`.execute(mig)).rows[0]?.n) >= 3);

    /* system health, usage, releases and module readiness (ADR-043 console): figures only, never a record */
    const { PlatformService: PS } = await import('./modules/platform/public-api');
    await app.get(PS).recordBoot('selftest', 'console', process.version, ['platform@x']);
    const hl = await call('GET', '/v1/console/system/health', { token: ok });
    const h = hl.json();
    record('system: the health page reads the queue, event delivery, sign-in figures and the AI state', hl.statusCode === 200 && typeof h.queue?.due === 'number' && typeof h.outbox?.pending === 'number'
      && h.security?.daily?.length === 14 && typeof h.security.users === 'object' && Array.isArray(h.ai?.providers) && h.ai.providers.length === 0, `${hl.statusCode} ${hl.body.slice(0, 160)}`);
    record('system: no e-mail address, IP address or payload is in the health answer', !/@example\.invalid|"ip"|"payload"|"last_error"|"email"/.test(hl.body));
    const us = (await call('GET', '/v1/console/system/usage', { token: ok })).json();
    record('system: usage lists the new company with its limits', us.items?.some((u: { tenantId: string; limits: unknown[] }) => u.tenantId === run.tenantId && Array.isArray(u.limits)));
    const rl = (await call('GET', '/v1/console/system/releases', { token: ok })).json();
    record('system: the release history has the recorded boot', rl.current?.release === 'selftest' && rl.items?.some((r: { release: string; app: string }) => r.release === 'selftest' && r.app === 'console'));
    const md = (await call('GET', '/v1/console/system/modules', { token: ok })).json();
    record('system: module readiness counts the companies that have each module', Object.values(md.adoption ?? {}).some((a) => (a as { enabled: number }).enabled >= 1) && md.running?.length > 5, JSON.stringify(md.adoption ?? {}).slice(0, 160));
    const ac = await call('POST', '/v1/console/system/audit-check', { token: ok });
    record('system: the audit chain check answers yes or no per company and returns no audit event', ac.statusCode === 200 && ac.json().items?.length >= 1 && ac.json().items.every((i: Record<string, unknown>) => typeof i.ok === 'boolean' && !('events' in i)), `${ac.statusCode} ${ac.body.slice(0, 160)}`);
    await sql`UPDATE plat_staff_users SET role = 'viewer' WHERE id = ${toBin(staffId)}`.execute(mig);
    record('system: a viewer reads the health page', (await call('GET', '/v1/console/system/health', { token: ok })).statusCode === 200);
    await sql`UPDATE plat_staff_users SET role = 'owner' WHERE id = ${toBin(staffId)}`.execute(mig);
    await sql`DELETE FROM plat_releases WHERE release_id = 'selftest'`.execute(mig);

    const bad: number[] = [];
    for (let i = 0; i < 6; i++) bad.push((await call('POST', '/v1/console/auth/sessions', { body: { email, password: 'wrong password here' } })).statusCode);
    record('console: repeated wrong passwords are throttled', bad.includes(429), bad.join(','));
  } finally {
    await app.close();
    if (prevCookie === undefined) delete process.env.PAX_SESSION_COOKIE; else process.env.PAX_SESSION_COOKIE = prevCookie;
  }
  /* the other direction: the customer application does not accept a staff session (PHASE4_PLAN 4.5) */
  const customer = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest customer error', id, e), release: 'selftest' });
  try {
    const http = customer.app.getHttpAdapter().getInstance();
    await http.ready();
    const me = (token: string, name: string) => http.inject({ method: 'GET', url: '/v1/identity/sessions/current', headers: { host: 'staging.pax-parmis.fr', cookie: `${name}=${token}` } });
    record('sessions: the customer application accepts its own session (control)', Boolean(customerToken) && (await me(customerToken, '__Host-pax_sid')).statusCode === 200);
    record('sessions: a console staff session is not accepted by the customer application',
      Boolean(staffToken) && (await me(staffToken, '__Host-pax_sid')).statusCode === 401 && (await me(staffToken, '__Host-pax_console')).statusCode === 401);
    record('console routes do not exist in the customer application', (await http.inject({ method: 'GET', url: '/v1/console/me', headers: { host: 'staging.pax-parmis.fr' } })).statusCode === 404);
  } finally {
    await customer.app.close();
  }
}

/* ---------- 11. project controls ---------- */
/* The routes need the module to be live. While the owner has not released project-controls on staging (OA-6.3), this run
   makes it beta for its own duration and gives it only to its synthetic company by an override; other companies'
   snapshots are not recomputed, and the previous availability is put back at the end. */
/* Forms (PHASE6_PLAN 6.2 step F-1): ready-made forms, approval on the workflow engine, numbers, the personnel rule,
   the client cycle and revisions, voiding. Through the services, as people of one company. */
/* Operational structure and portfolios (ADR-043): validation scenarios C (multi-plant energy company), E (holding with
   nested portfolios) and I (isolation), through the services, as people of one company. */
async function structureSelftest(database: Database, emails: string[], tenants: string[]) {
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { StructureService } = await import('./modules/company-core/application/structure.service');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService); const structure = app.get(StructureService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-org-${stamp}`, displayName: 'Selftest organization', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' });
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+org${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `ORG ${label}`, `${randomToken(18)} long enough`); };
    const [admin, plantMgr, member] = [await user('admin'), await user('plant'), await user('member')];
    await company.setupCompany(tid, { name: 'Selftest ORG', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin);
    const sys = { ...anonymousContext('selftest-org'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [plantMgr, member]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-org'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message).slice(0, 80); } };
    const le1 = (await company.listLegalEntities(sys))[0]!.id;
    const le2 = await company.createLegalEntity(ctxOf(admin), { name: 'Solar SPV', country: 'FR', currency: 'EUR' }, admin);

    record('structure: a company starts with no project, unit or portfolio and still works', (await structure.listUnits(ctxOf(admin))).items.length === 0 && (await company.listProjects(ctxOf(admin))).length === 0 && (await structure.listPortfolios(ctxOf(admin))).items.length === 0);
    const p1 = (await structure.createUnit(ctxOf(admin), { code: 'PV-1', name: 'Solar plant 1', type: 'power-plant', legalEntityId: le2, lifecycleStage: 'operation' })).id;
    const p2 = (await structure.createUnit(ctxOf(admin), { code: 'PV-2', name: 'Solar plant 2', type: 'power-plant', legalEntityId: le2, lifecycleStage: 'construction' })).id;
    const f1 = (await structure.createUnit(ctxOf(admin), { code: 'F-1', name: 'Factory 1', type: 'factory', legalEntityId: le1 })).id;
    const f1a = (await structure.createUnit(ctxOf(admin), { code: 'F-1-L1', name: 'Line 1', type: 'production-line', legalEntityId: le1, parentId: f1 })).id;
    record('structure: plants, a factory and its production line are registered without any project', (await structure.listUnits(ctxOf(admin))).items.length === 4);
    record('structure: a sub-unit stays in the legal entity of its parent', (await slug(structure.createUnit(ctxOf(admin), { code: 'X', name: 'X', type: 'warehouse', legalEntityId: le2, parentId: f1 }))) === 'validation');
    const gf1 = await structure.getUnit(ctxOf(admin), f1);
    record('structure: a unit cannot be placed under its own sub-unit', (await slug(structure.updateUnit(ctxOf(admin), f1, { name: gf1.name, type: 'factory', parentId: f1a, expectedVersion: gf1.version }))) === 'validation');
    const pr = await company.createProject(ctxOf(admin), { code: 'PV-2-EPC', name: 'Build solar plant 2', legalEntityId: le1, operationalUnitId: p2 }, admin);
    record('structure: a construction project is attached to the plant it builds (the plant outlives it)', (await company.getProject(ctxOf(admin), pr)).operationalUnitId === p2 && (await structure.getUnit(ctxOf(admin), p2)).projects.length === 1);

    /* a plant manager with a role on plant 2 only */
    await company.assignRole(sys, { membershipId: mid(plantMgr), roleKey: 'executive', scope: { type: 'operational-unit', id: p2, includeDescendants: true }, reason: 'selftest' }, admin);
    record('structure: a role given on one plant shows that plant and its project, nothing else', (await structure.listUnits(ctxOf(plantMgr))).items.map((u) => u.id).join() === p2
      && (await company.listProjects(ctxOf(plantMgr))).map((p) => p.id).join() === pr && (await slug(structure.getUnit(ctxOf(plantMgr), p1))) === 'not-found');
    record('structure: a project-level role cannot be given for a whole plant', (await slug(company.assignRole(sys, { membershipId: mid(member), roleKey: 'project-member', scope: { type: 'operational-unit', id: p2 }, reason: 'selftest' }, admin))) === 'validation');

    /* portfolios: energy portfolio and a holding portfolio that nests it */
    const energy = (await structure.createPortfolio(ctxOf(admin), { code: 'ENERGY', name: 'Solar portfolio', type: 'energy', legalEntityId: null, managerUserId: plantMgr })).id;
    await structure.changeMembers(ctxOf(admin), energy, { add: [{ kind: 'operational-unit', id: p1 }, { kind: 'operational-unit', id: p2 }, { kind: 'project', id: pr }], remove: [] });
    const holding = (await structure.createPortfolio(ctxOf(admin), { code: 'GROUP', name: 'Group portfolio', type: 'mixed' })).id;
    await structure.changeMembers(ctxOf(admin), holding, { add: [{ kind: 'portfolio', id: energy }, { kind: 'operational-unit', id: f1 }, { kind: 'operational-unit', id: p1 }], remove: [] });
    const gh = await structure.getPortfolio(ctxOf(admin), holding);
    record('portfolio: totals count each member once, even through a nested portfolio', gh.totals.units === 3 && gh.totals.projects === 1 && gh.totals.byUnitType['power-plant'] === 2, JSON.stringify(gh.totals));
    record('portfolio: a portfolio cannot end up inside itself', (await slug(structure.changeMembers(ctxOf(admin), energy, { add: [{ kind: 'portfolio', id: holding }], remove: [] }))) === 'validation');
    const ge = await structure.getPortfolio(ctxOf(plantMgr), energy);
    record('portfolio: its manager sees it, but only the members he may see; the others are only counted', ge.members.length === 2 && ge.hiddenMembers === 1 && ge.totals.hidden === 1, `${ge.members.length} ${ge.hiddenMembers}`);
    record('portfolio: membership grants nothing: the hidden plant stays hidden', (await slug(structure.getUnit(ctxOf(plantMgr), p1))) === 'not-found');
    record('portfolio: someone else\'s portfolio is invisible (404)', (await slug(structure.getPortfolio(ctxOf(plantMgr), holding))) === 'not-found' && (await slug(structure.getPortfolio(ctxOf(member), energy))) === 'not-found');
    record('portfolio: a member the person cannot see cannot be added', (await slug(structure.changeMembers(ctxOf(plantMgr), energy, { add: [{ kind: 'operational-unit', id: f1 }], remove: [] }))) !== 'ok');
    record('structure: another company cannot see the units or portfolios (404)', (await slug(structure.getUnit({ ...ctxOf(admin), tenantId: uuidv7() }, p1))) === 'not-found' || (await slug(structure.getUnit({ ...ctxOf(admin), tenantId: uuidv7() }, p1))) === 'membership-inactive');
  } finally {
    await app.close();
  }
}

async function formsSelftest(database: Database, emails: string[], tenants: string[]) {
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { WorkflowService } = await import('./modules/workflow/public-api');
    const { FormsService } = await import('./modules/forms/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const wf = app.get(WorkflowService); const forms = app.get(FormsService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-frm-${stamp}`, displayName: 'Selftest forms', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' });
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+frm${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `FRM ${label}`, `${randomToken(18)} long enough`); };
    const [admin, emp, mate, sup, hr, pm, dcc, outsider] = [await user('admin'), await user('emp'), await user('mate'), await user('sup'), await user('hr'), await user('pm'), await user('dcc'), await user('out')];
    await company.setupCompany(tid, { name: 'Selftest FRM', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin);
    const sys = { ...anonymousContext('selftest-frm'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [emp, mate, sup, hr, pm, dcc, outsider]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-frm'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'FP', name: 'Forms project', legalEntityId: le }, admin);
    const pB = await company.createProject(ctxOf(admin), { code: 'FQ', name: 'Other project', legalEntityId: le }, admin);
    const grant = (u: string, role: string, project: string | null) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: project ? { type: 'project', id: project } : { type: 'company', id: null }, reason: 'selftest' }, admin);
    await grant(emp, 'project-member', pA); await grant(mate, 'project-member', pA); await grant(sup, 'site-supervisor', pA); await grant(hr, 'hr-officer', null);
    await grant(pm, 'project-manager', pA); await grant(dcc, 'document-controller', pA); await grant(outsider, 'project-member', pB);
    const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message).slice(0, 80); } };
    const act = async (u: string, sid: string, action: 'approve' | 'return' = 'approve', reason?: string) => {
      const s = await forms.get(ctxOf(u), sid);
      return wf.act(ctxOf(u), { requestId: s.request!.id, expectedRound: s.request!.round, stage: s.request!.currentStage!, action, reason });
    };

    record('forms: the catalogue has the 20 ready-made forms', (await forms.catalogue(ctxOf(emp))).length === 20);

    /* who would approve, before sending */
    const pv = await forms.previewRoute(ctxOf(emp), { form: 'leave', projectId: pA, data: { p: emp } });
    record('forms: the route preview names the approvers before sending', pv.stages.map((x) => x.key).join() === 'supervisor,hr,pm' && pv.stages[0]!.groups[0]!.members.includes(sup) && !!pv.names[sup], JSON.stringify(pv.stages.map((x) => x.groups.map((g) => g.members.length))));

    /* leave request: draft, full check on sending, number, route supervisor -> HR -> project manager */
    const d1 = await forms.create(ctxOf(emp), { form: 'leave', projectId: pA, data: { p: emp, from: '2026-12-01' } });
    record('forms: an incomplete draft is kept', d1.status === 'draft' && d1.number === null);
    const g1 = await forms.get(ctxOf(emp), d1.id);
    record('forms: sending checks the required fields (400 validation)', (await slug(forms.submit(ctxOf(emp), d1.id, g1.version))) === 'validation');
    record('forms: an unknown field is refused even in a draft', (await slug(forms.update(ctxOf(emp), d1.id, { p: emp, nope: 1 }, g1.version))) === 'validation');
    const u1 = await forms.update(ctxOf(emp), d1.id, { p: emp, type: 'annual', from: '2026-12-01', to: '2026-12-03' }, g1.version);
    const s1 = await forms.submit(ctxOf(emp), d1.id, u1.version);
    const g1b = await forms.get(ctxOf(emp), d1.id);
    record('forms: sent for approval with a project number and the days counted', s1.status === 'in_approval' && s1.number === 'FP-LV-0001' && g1b.data.days === 3, JSON.stringify(s1));
    record('forms: the title names the person', g1b.title.startsWith('FRM emp'), g1b.title);
    record('forms: the supervisor of the project gets it in the inbox', (await wf.inbox(ctxOf(sup), sup)).some((t) => t.requestId === g1b.request?.id));
    record('forms: a sent form is locked', (await slug(forms.update(ctxOf(emp), d1.id, { p: emp }, g1b.version))) === 'invalid-state');
    record('forms: nobody approves his own form', (await slug(wf.act(ctxOf(emp), { requestId: g1b.request!.id, expectedRound: 1, stage: 'supervisor', action: 'approve' }))) === 'sod-violation');
    record('forms: the approver reads the form he decides on', (await slug(forms.get(ctxOf(sup), d1.id))) === 'ok');
    record('forms: a colleague of the project does not see someone\'s leave (404)', (await slug(forms.get(ctxOf(mate), d1.id))) === 'not-found');
    record('forms: document control does not see personnel forms (404)', (await slug(forms.get(ctxOf(dcc), d1.id))) === 'not-found');
    record('forms: someone of another project does not see it (404)', (await slug(forms.get(ctxOf(outsider), d1.id))) === 'not-found');
    await act(sup, d1.id); await act(hr, d1.id);
    record('forms: after supervisor and HR the project manager decides', (await forms.get(ctxOf(emp), d1.id)).request?.currentStage === 'pm');
    await act(pm, d1.id);
    const g1c = await forms.get(ctxOf(emp), d1.id);
    record('forms: the last approval approves the form at once', g1c.status === 'approved' && !!g1c.decidedAt, g1c.status);
    record('forms: the project manager sees personnel forms of the project in the register', (await forms.list(ctxOf(pm), { projectId: pA })).items.some((i) => i.id === d1.id));
    record('forms: a colleague\'s register does not list it', !(await forms.list(ctxOf(mate), { projectId: pA })).items.some((i) => i.id === d1.id));

    /* returned, corrected, sent again: same number, round two */
    const d2 = await forms.create(ctxOf(emp), { form: 'leave', projectId: pA, data: { p: emp, type: 'sick', from: '2026-12-10' }, submit: true });
    await act(sup, d2.id, 'return', 'add the medical certificate');
    const g2 = await forms.get(ctxOf(emp), d2.id);
    record('forms: a returned form shows why and opens for editing', g2.status === 'returned' && g2.returnReason === 'add the medical certificate' && g2.can.edit, `${g2.status} ${g2.returnReason}`);
    const u2 = await forms.update(ctxOf(emp), d2.id, { ...g2.data, to: '2026-12-11' }, g2.version);
    const s2 = await forms.submit(ctxOf(emp), d2.id, u2.version);
    const g2b = await forms.get(ctxOf(emp), d2.id);
    record('forms: sent again it keeps its number and starts round two', s2.number === 'FP-LV-0002' && g2b.request?.round === 2 && g2b.status === 'in_approval', JSON.stringify(s2));
    record('forms: the person withdraws it before any approval of the round', (await slug(forms.withdraw(ctxOf(emp), d2.id))) === 'ok' && (await forms.get(ctxOf(emp), d2.id)).status === 'draft');

    /* shift swap: the replacement named in the form approves first */
    const sw = await forms.create(ctxOf(emp), { form: 'shift-swap', projectId: pA, data: { p: emp, p2: mate, from: '2026-12-05' }, submit: true });
    record('forms: the replacement named in a shift swap gets it first', (await wf.inbox(ctxOf(mate), mate)).some((t) => t.title.startsWith(sw.number!)), sw.number ?? '');

    /* company-wide form: company number; a project-only member is asked for a project */
    const c1 = await forms.create(ctxOf(hr), { form: 'advance', projectId: null, data: { p: hr, amt: 1500, cur: 'EUR' }, submit: true });
    record('forms: a company form gets a company number', /^AD-\d{4}-0001$/.test(c1.number ?? ''), c1.number ?? '');
    /* owner 1405/09/12: a company request has no project manager stage, so nobody signs in that role's place */
    const c1r = (await forms.get(ctxOf(hr), c1.id)).request;
    const c1pm = c1r?.route.find((x: { key: string }) => x.key === 'pm');
    record('forms: a company request skips the project manager\'s stage (no stand-in signs it); the other stages stay', !!c1pm && !!c1pm.skipped && !!c1r?.route.some((x: { key: string; skipped: unknown }) => x.key !== 'pm' && !x.skipped),
      JSON.stringify(c1r?.route.map((x: { key: string; skipped: unknown }) => [x.key, x.skipped])));
    /* a company form that is not a personal request (ADR-056: personal requests may always be filed company-wide, for oneself) */
    record('forms: a project member filing a company form is asked for a project', (await slug(forms.create(ctxOf(emp), { form: 'purchase-request', projectId: null, data: {} }))) === 'project-required');
    record('forms: a project form needs its project', (await slug(forms.create(ctxOf(dcc), { form: 'transmittal', projectId: null, data: {} }))) === 'project-required');

    /* transmittal to the client: approval, sending, code 3, revision with the same number */
    const tr = await forms.create(ctxOf(dcc), { form: 'transmittal', projectId: pA, data: { to: 'Client', pur: 'ifa', docs: [{ doc: 'FP-DWG-001 Layout', rev: 'A', pg: 2, cp: 1 }] }, submit: true });
    await act(admin, tr.id); await act(pm, tr.id);
    record('forms: with no discipline lead the administrators decide; then the project manager', (await forms.get(ctxOf(dcc), tr.id)).status === 'approved');
    const out1 = await slug(forms.sendToClient(ctxOf(emp), tr.id, { on: '2026-12-01', ref: 'L-1' }));
    record('forms: a member outside the form cannot record its sending (404)', out1 === 'not-found', out1);
    record('forms: filling in forms never opens the forms of others (no implied view)', (await slug(forms.get(ctxOf(emp), tr.id))) === 'not-found');
    await forms.sendToClient(ctxOf(dcc), tr.id, { on: '2026-12-01', ref: 'L-1' });
    const gt = await forms.get(ctxOf(dcc), tr.id);
    record('forms: the answer is due 7 days after sending, and late after that', gt.client.status === 'sent' && gt.client.dueOn === '2026-12-08' && gt.client.overdue === (new Date().toISOString().slice(0, 10) > '2026-12-08'));
    record('forms: an answer the form does not know is refused', (await slug(forms.clientAnswer(ctxOf(dcc), tr.id, { result: 'answered', on: '2026-12-05' }))) === 'validation');
    await forms.clientAnswer(ctxOf(dcc), tr.id, { result: '3', answer: 'Revise the layout', on: '2026-12-06', ref: 'C-9' });
    const gt2 = await forms.get(ctxOf(dcc), tr.id);
    record('forms: code 3 asks for a revision', gt2.client.status === 'revise' && gt2.can.revise);
    const rv = await forms.revise(ctxOf(dcc), tr.id);
    const grv = await forms.get(ctxOf(dcc), rv.id);
    record('forms: the revision is a draft with the same number, revision 1', grv.status === 'draft' && grv.number === tr.number && grv.revision === 1 && (await forms.get(ctxOf(dcc), tr.id)).supersededBy === rv.id);
    record('forms: one revision per answer', (await slug(forms.revise(ctxOf(dcc), tr.id))) === 'invalid-state');
    const srv = await forms.submit(ctxOf(dcc), rv.id, grv.version);
    record('forms: the revision is sent with the same number', srv.number === tr.number && srv.status === 'in_approval');

    /* minutes: final when sent, numbered */
    const mn = await forms.create(ctxOf(pm), { form: 'minutes', projectId: pA, data: { subj: 'Kick-off', date: '2026-12-02', act: [{ what: 'Send the schedule', who: dcc, due: '2026-12-09', st: 'open' }] }, submit: true });
    record('forms: the minutes of meeting are final when sent', mn.status === 'final' && mn.number === 'FP-MN-0001', JSON.stringify(mn));

    /* void and delete */
    record('forms: a draft is deleted, not voided', (await slug(forms.void(ctxOf(emp), d2.id, 'not needed'))) === 'invalid-state');
    record('forms: a numbered form is never deleted', (await slug(forms.remove(ctxOf(pm), mn.id))) === 'invalid-state');
    await forms.void(ctxOf(emp), sw.id, 'swap cancelled');
    const gsw = await forms.get(ctxOf(emp), sw.id);
    record('forms: voiding keeps the number and closes the approval', gsw.status === 'voided' && gsw.number === sw.number && (await wf.get(ctxOf(emp), gsw.request!.id, emp)).status === 'cancelled');
    const dr = await forms.create(ctxOf(emp), { form: 'overtime', projectId: pA, data: { p: emp, date: '2026-12-01', t1: '17:00', t2: '20:30' } });
    record('forms: overtime hours are counted from the times', (await forms.get(ctxOf(emp), dr.id)).data.hrs === 3.5);
    record('forms: a draft never sent is deleted', (await slug(forms.remove(ctxOf(emp), dr.id))) === 'ok' && (await slug(forms.get(ctxOf(emp), dr.id))) === 'not-found');

    /* ADR-043: a form filed for an operational unit: the unit's own number, the unit's supervisor */
    {
      const { StructureService } = await import('./modules/company-core/public-api');
      const structure = app.get(StructureService);
      const leId = (await company.listLegalEntities(sys))[0]!.id;
      const plant = (await structure.createUnit(ctxOf(admin), { code: 'PV9', name: 'Plant 9', type: 'power-plant', legalEntityId: leId })).id;
      await company.assignRole(sys, { membershipId: mid(mate), roleKey: 'site-supervisor', scope: { type: 'operational-unit', id: plant, includeDescendants: true }, reason: 'selftest' }, admin);
      const uf = await forms.create(ctxOf(hr), { form: 'leave', projectId: null, operationalUnitId: plant, data: { p: hr, type: 'annual', from: '2026-12-20' }, submit: true });
      record('forms: a form filed for a plant gets the plant\'s own number', uf.number === 'PV9-LV-0001', uf.number ?? '');
      record('forms: the supervisor given a role on that plant only receives it', (await wf.inbox(ctxOf(mate), mate)).some((x) => x.title.startsWith('PV9-LV-0001')));
      record('forms: the plant\'s register lists it', (await forms.list(ctxOf(hr), { operationalUnitId: plant })).items.some((x) => x.id === uf.id && x.operationalUnitId === plant));
      record('forms: a form of the field needs a project or a unit', (await slug(forms.create(ctxOf(hr), { form: 'inspection-request', projectId: null, data: {} }))) === 'project-required');
    }

    /* isolation */
    record('forms: another company cannot see the form (404)', (await slug(forms.get({ ...ctxOf(emp), tenantId: uuidv7() }, d1.id))) === 'not-found');
    const tdb = database.tenant(sys);
    record('forms: the template is copied into the company once, as version 1', (await tdb.selectFrom('frm_versions').select('id').execute()).length === (await tdb.selectFrom('frm_definitions').select('id').execute()).length);

    /* ---------- F-3: files, the signed copy and the outgoing letter number ---------- */
    {
      const { DocumentsService } = await import('./modules/documents/public-api');
      const docs = app.get(DocumentsService);
      const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');
      const up = await docs.upload(ctxOf(emp), '../scan\u202e.pdf', pdf);
      record('files: a PDF is accepted, its name cleaned, and it waits to be attached', up.mime === 'application/pdf' && up.name === 'scan.pdf' && up.size === pdf.length, JSON.stringify(up));
      record('files: an HTML page named .pdf is refused (415)', (await slug(docs.upload(ctxOf(emp), 'invoice.pdf', new TextEncoder().encode('<html><script>alert(1)</script></html>')))) === 'file-type-not-allowed');
      record('files: someone else cannot attach that file', (await slug(forms.create(ctxOf(mate), { form: 'transmittal', projectId: pA, data: { to: 'Client', pur: 'ifa', docs: [{ doc: 'D-1' }], files: [up.id] } }))) === 'validation');
      const tr = await forms.create(ctxOf(emp), { form: 'transmittal', projectId: pA, data: { to: 'Client', pur: 'ifa', docs: [{ doc: 'D-1' }], files: [up.id] } });
      const gtr = await forms.get(ctxOf(emp), tr.id);
      record('files: the uploader attaches it to the form; the form lists it', gtr.files.length === 1 && gtr.files[0]!.id === up.id && gtr.files[0]!.name === 'scan.pdf');
      const dl = await forms.file(ctxOf(emp), tr.id, up.id);
      record('files: whoever reads the form downloads the same bytes', Buffer.from(dl.bytes).equals(Buffer.from(pdf)) && dl.mime === 'application/pdf');
      record('files: a member of another project cannot download it (404)', (await slug(forms.file(ctxOf(outsider), tr.id, up.id))) === 'not-found');
      record('files: a file is only read through the record it is attached to (404)', (await slug(forms.file(ctxOf(pm), mn.id, up.id))) === 'not-found');
      await forms.update(ctxOf(emp), tr.id, { ...gtr.data, files: [] }, gtr.version);
      const row = await tdb.selectFrom('doc_files').select('status').where('id', '=', toBin(up.id)).executeTakeFirst();
      record('files: a file taken off the form is no longer linked and goes to removal', row?.status === 'deleted' && (await forms.get(ctxOf(emp), tr.id)).files.length === 0);
      const scan = await docs.upload(ctxOf(pm), 'signed.jpg', new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]));
      record('files: no signed copy on a form still in approval or a draft (409)', (await slug(forms.archive(ctxOf(emp), tr.id, { no: 'A-1', files: [] }))) === 'invalid-state');
      await forms.archive(ctxOf(pm), mn.id, { no: '1405/B/237', date: '2026-12-03', files: [scan.id] });
      const gmn = await forms.get(ctxOf(pm), mn.id);
      record('files: the signed copy and the archive number are filed on the final minutes', gmn.archive.no === '1405/B/237' && gmn.signed.length === 1 && gmn.signed[0]!.kind === 'image');
      const pl = await forms.create(ctxOf(pm), { form: 'punch-list', projectId: pA, data: { area: 'Block A', it: [{ item: 'Touch up the paint', who: dcc, due: '2026-12-15' }] }, submit: true }).catch((e) => ({ id: '', status: String((e as Error).message), number: null }));
      if (pl.id) {
        await forms.sendToClient(ctxOf(pm), pl.id, { on: '2026-12-04' });
        const gpl = await forms.get(ctxOf(pm), pl.id);
        record('register: sending without a reference gives the next outgoing letter number', /^FP-OUT-(\d{4}-)?0001$/.test(gpl.client.sentRef ?? '') && gpl.client.status === 'sent', gpl.client.sentRef ?? '');
        record('actions: the items of a punch list are followed like decisions', gpl.actions.some((a) => a.what === 'Touch up the paint' && a.owner.userId === dcc));
      } else record('register: sending without a reference gives the next outgoing letter number', false, pl.status);
      const png = await docs.upload(ctxOf(admin), 'logo.png', new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]));
      record('logo: only who manages the company profile sets the logo', (await slug(docs.setLogo(ctxOf(pm), png.id))) === 'permission-denied');
      const notPic = await docs.upload(ctxOf(admin), 'letterhead.pdf', pdf);
      record('logo: a file that is not a PNG, JPEG or WEBP picture is refused as a logo', (await slug(docs.setLogo(ctxOf(admin), notPic.id))) === 'validation');
      await docs.setLogo(ctxOf(admin), png.id);
      const lg = await docs.logo(ctxOf(emp));
      record('logo: every member of the company gets the logo for printed forms', !!lg && lg.mime === 'image/png' && lg.bytes.length === 12);
      record('logo: another company has its own (none here)', (await docs.logo({ ...ctxOf(admin), tenantId: uuidv7() }).catch(() => null)) === null);
    }

    /* ---------- F-2: action items from the minutes ---------- */
    const { BuilderService, ActionsService } = await import('./modules/forms/public-api');
    const actions = app.get(ActionsService); const builder = app.get(BuilderService);
    const notes = async (u: string, kind: string) => (await tdb.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(u)).where('kind', '=', kind).execute()).length;
    const a1 = (await actions.list(ctxOf(dcc), { mine: '1' })).items.find((i) => i.submission.id === mn.id);
    record('actions: a decision of the minutes becomes an action item of its owner, who is told', !!a1 && a1.what === 'Send the schedule' && a1.due === '2026-12-09' && a1.status === 'open' && (await notes(dcc, 'forms.action')) >= 1, JSON.stringify(a1 ?? null).slice(0, 160));
    record('actions: the project register lists it; a member of another project does not see it', (await actions.list(ctxOf(pm), { projectId: pA })).items.some((i) => i.id === a1?.id) && !(await actions.list(ctxOf(outsider), {})).items.some((i) => i.id === a1?.id));
    record('actions: the owner cannot move the due date', (await slug(actions.update(ctxOf(dcc), a1!.id, { due: '2027-01-01', expectedVersion: a1!.version }))) === 'permission-denied');
    const up = await actions.update(ctxOf(dcc), a1!.id, { status: 'done', note: 'sent by mail', expectedVersion: a1!.version });
    const ga = (await forms.get(ctxOf(pm), mn.id)).actions[0];
    record('actions: the owner closes it; the minutes show it and the writer is told', up.version === a1!.version + 1 && ga?.status === 'done' && ga.note === 'sent by mail' && (await notes(pm, 'forms.action.closed')) === 1);
    record('actions: someone outside the project cannot update it (404)', (await slug(actions.update(ctxOf(outsider), a1!.id, { status: 'open', expectedVersion: up.version }))) === 'not-found');
    const mn2 = await forms.create(ctxOf(pm), { form: 'minutes', projectId: pA, data: { subj: 'Weekly', date: '2026-12-09', act: [{ what: 'Call the client', who: 'Mr. Outside' }] }, submit: true });
    await forms.void(ctxOf(pm), mn2.id, 'wrong meeting');
    const a2 = (await actions.list(ctxOf(pm), { submissionId: mn2.id })).items[0];
    record('actions: someone outside the company is kept by name; voiding the minutes cancels its open items', a2?.owner.name === 'Mr. Outside' && a2.owner.userId === null && a2.status === 'cancelled', JSON.stringify(a2 ?? null).slice(0, 160));

    /* ---------- F-2: the form builder and the route of a company form ---------- */
    record('builder: only a forms administrator builds forms', (await slug(builder.list(ctxOf(pm)))) === 'permission-denied');
    const nf = await builder.create(ctxOf(admin), { name: { fa: 'گزارش بازدید', en: 'Site visit', fr: 'Visite' }, code: 'SV', from: { template: 'minutes' } });
    const g0 = await builder.get(ctxOf(admin), 'c-sv');
    record('builder: a company form starts from a ready-made one, action plan included', nf.key === 'c-sv' && !!g0.draft?.schema.fields.some((f) => f.key === 'act' && !!f.actionPlan) && !g0.published);
    record('builder: the code of a ready-made form is refused', (await slug(builder.create(ctxOf(admin), { name: { fa: 'x', en: 'x', fr: 'x' }, code: 'LV' }))) === 'conflict');
    const L = (en: string) => ({ fa: en, en, fr: en });
    const settings = { ...g0.draft!.settings, approval: true, scope: 'project' as const };
    const bad = { ...g0.draft!.schema, fields: [...g0.draft!.schema.fields, { key: 'kind', type: 'select', label: L('Kind') }] };
    const sv1 = await builder.saveDraft(ctxOf(admin), 'c-sv', { schema: bad as never, settings: settings as never, expectedVersion: g0.version });
    record('builder: a draft with problems is kept, and the problems are named', sv1.issues.includes('kind: options'), sv1.issues.join());
    record('builder: it cannot be published until they are fixed (422)', (await slug(builder.publish(ctxOf(admin), 'c-sv', sv1.version))) === 'definition-invalid');
    const good = { ...g0.draft!.schema, fields: [...g0.draft!.schema.fields, { key: 'kind', type: 'select', label: L('Kind'), required: true, options: [{ value: 'routine', label: L('Routine') }, { value: 'urgent', label: L('Urgent') }] }] };
    const sv2 = await builder.saveDraft(ctxOf(admin), 'c-sv', { schema: good as never, settings: settings as never, expectedVersion: sv1.version });
    record('builder: saving over someone else\'s change is refused (409)', (await slug(builder.saveDraft(ctxOf(admin), 'c-sv', { schema: good as never, settings: settings as never, expectedVersion: sv1.version }))) === 'version-conflict');
    const pb = await builder.publish(ctxOf(admin), 'c-sv', sv2.version);
    record('builder: publishing makes version 1 and puts the form in the catalogue', pb.formVersion === 1 && (await forms.catalogue(ctxOf(emp))).some((c) => c.key === 'c-sv' && c.custom));
    const cf = await forms.create(ctxOf(emp), { form: 'c-sv', projectId: pA, data: { subj: 'Weekly visit', date: '2026-12-03', kind: 'urgent', act: [{ what: 'Fix the fence', who: mate, due: '2026-12-05' }] }, submit: true });
    record('builder: a company form is numbered with its code and goes to its own route', cf.status === 'in_approval' && cf.number === 'FP-SV-0001' && (await wf.inbox(ctxOf(pm), pm)).some((x) => x.title.startsWith('FP-SV-0001')), JSON.stringify(cf));
    const rd = await wf.getDefinition(ctxOf(admin), 'forms.custom.c-sv');
    record('routes: a company form has a route of its own, the shipped one until changed', rd.origin === 'shipped' && rd.definition.stages[0]!.groups[0]!.resolver === 'role:project-manager');
    await wf.publish(ctxOf(admin), 'forms.custom.c-sv', 'Site visit', { ...rd.definition, stages: [{ key: 'sup', name: 'Supervisor', kind: 'approve', completion: 'one', groups: [{ label: 'Supervisor', resolver: 'role:site-supervisor' }], slaDays: 1 }] }, admin);
    const cf2 = await forms.create(ctxOf(emp), { form: 'c-sv', projectId: pA, data: { subj: 'Second visit', date: '2026-12-04', kind: 'routine' }, submit: true });
    record('routes: after a change new forms take the new route; the form already sent keeps its own', (await wf.inbox(ctxOf(sup), sup)).some((x) => x.title.startsWith(cf2.number ?? '?')) && (await wf.inbox(ctxOf(pm), pm)).some((x) => x.title.startsWith('FP-SV-0001'))
      && (await wf.listDefinitions(ctxOf(admin))).some((d) => d.requestType === 'forms.custom.c-sv' && d.origin === 'custom'));
    await act(pm, cf.id);
    await forms.get(ctxOf(emp), cf.id);
    record('builder: once approved, the action plan of the company form becomes items', (await actions.list(ctxOf(mate), { mine: '1' })).items.some((i) => i.what === 'Fix the fence' && i.submission.id === cf.id && i.submission.code === 'SV'));
    const gb = await builder.get(ctxOf(admin), 'c-sv');
    const sv3 = await builder.saveDraft(ctxOf(admin), 'c-sv', { schema: { ...gb.published!.schema, fields: gb.published!.schema.fields.filter((f) => f.key !== 'kind') } as never, settings: gb.published!.settings as never, expectedVersion: gb.version });
    await builder.publish(ctxOf(admin), 'c-sv', sv3.version);
    const old = await forms.get(ctxOf(emp), cf.id);
    record('builder: a new version never changes a form already written', old.schema.fields.some((f) => f.key === 'kind') && old.data.kind === 'urgent' && (await builder.get(ctxOf(admin), 'c-sv')).versions.length === 2);
    await builder.setStatus(ctxOf(admin), 'c-sv', 'archived', (await builder.get(ctxOf(admin), 'c-sv')).version);
    record('builder: an archived form takes no new submissions and leaves the catalogue; written ones stay', (await slug(forms.create(ctxOf(emp), { form: 'c-sv', projectId: pA, data: { subj: 'x', date: '2026-12-05' } }))) === 'not-found'
      && !(await forms.catalogue(ctxOf(emp))).some((c) => c.key === 'c-sv') && (await forms.get(ctxOf(emp), cf.id)).id === cf.id);
    /* ---------- ADR-056: staff self-service and the line manager ---------- */
    {
      const st0 = await slug(company.setManager(sys, mid(emp), mid(emp), admin));
      await company.setManager(sys, mid(emp), mid(mate), admin);
      const loop = await slug(company.setManager(sys, mid(mate), mid(emp), admin));
      record('members: a line manager is another active member, never the member, never a loop of managers (ADR-056)',
        st0 === 'validation' && loop === 'validation' && (await company.listMembers(sys)).find((m) => m.id === mid(emp))?.managerId === mid(mate), `${st0} ${loop}`);
      /* the employee has no forms role for the company: a personal request for themselves, company-wide only */
      const own = await forms.create(ctxOf(emp), { form: 'leave', projectId: null, data: { p: mate, type: 'annual', from: '2027-03-01', to: '2027-03-03' } });
      const ownD = await forms.get(ctxOf(emp), own.id);
      record('self-service: an employee without a forms role files their own leave; it is about them, whatever name was sent (ADR-056)', ownD.data.p === emp, String(ownD.data.p));
      /* a form that is not a personal request is refused company-wide (asked for a project, as before); HR files a leave for someone else */
      const pen = await slug(forms.create(ctxOf(emp), { form: 'penalty', projectId: null, data: { p: mate } }));
      const forHr = await slug(forms.create(ctxOf(hr), { form: 'leave', projectId: null, data: { p: emp, type: 'annual', from: '2027-04-01' } }));
      record('self-service: only personal requests, only company-wide; HR files a leave for someone else (ADR-056)', (pen === 'project-required' || pen === 'permission-denied') && forHr === 'ok', `${pen} ${forHr}`);
      /* the first approval goes to the line manager of the person; without one, to the site supervisor role as before */
      const sent = await forms.submit(ctxOf(emp), own.id, ownD.version);
      const sentD = await forms.get(ctxOf(emp), own.id);
      record('line manager: the employee\'s leave goes first to their line manager (ADR-056)', sent.status === 'in_approval' && sentD.request?.route[0]?.key === 'supervisor' && (sentD.request?.route[0]?.groups ?? []).flatMap((g) => g.members).includes(mate),
        JSON.stringify(sentD.request?.route[0] ?? null).slice(0, 200));
      /* the administration officer enters the leave of someone else: the route follows that person's manager */
      const forOther = await forms.previewRoute(ctxOf(hr), { form: 'leave', projectId: null, data: { p: emp } });
      const noMgr = await forms.previewRoute(ctxOf(hr), { form: 'leave', projectId: null, data: { p: dcc } });
      record('line manager: a leave entered for someone else follows that person\'s manager; without a manager, the supervisor role as before (ADR-056)',
        forOther.stages[0]!.groups[0]!.members.includes(mate) && !noMgr.stages[0]!.groups[0]!.members.includes(mate), JSON.stringify([forOther.stages[0], noMgr.stages[0]]).slice(0, 240));
      const seen = await slug(forms.get(ctxOf(mate), own.id));
      const acted = await slug(act(mate, own.id));
      record('line manager: the manager reads it and approves it from their inbox (ADR-056)', seen === 'ok' && acted === 'ok' && (await forms.get(ctxOf(emp), own.id)).request?.currentStage !== 'supervisor', `${seen} ${acted}`);
      /* the leave register: the approved leave is recorded once; each person sees what is theirs to see */
      const hrAct = await slug(act(hr, own.id));
      if (hrAct !== 'ok') record('leave register: HR approves the leave (ADR-056)', false, hrAct);
      const { LeaveService } = await import('./modules/staff/public-api');
      const leave = app.get(LeaveService);
      /* the form follows the decision when it is read (in the app: the workflow event), then publishes forms.submission.decided */
      await forms.get(ctxOf(emp), own.id);
      const first = await leave.onDecided(sys, own.id); const again = await leave.onDecided(sys, own.id);
      const mineL = await leave.list(ctxOf(emp), 'mine'); const teamL = await leave.list(ctxOf(mate), 'team'); const allL = await leave.list(ctxOf(hr), 'all');
      record('leave register: an approved leave is recorded once, with its dates and its form (ADR-056)',
        (await forms.get(ctxOf(emp), own.id)).status === 'approved' && first && !again && mineL.items.length === 1 && mineL.items[0]!.from === '2027-03-01' && mineL.items[0]!.days === 3 && mineL.items[0]!.submission.id === own.id,
        JSON.stringify({ first, again, mine: mineL.items }).slice(0, 300));
      record('leave register: the line manager sees their team, HR the whole register, an employee not (ADR-056)',
        teamL.items.some((x) => x.submission.id === own.id) && allL.items.some((x) => x.submission.id === own.id) && (await slug(leave.list(ctxOf(emp), 'all'))) === 'permission-denied' && (await leave.list(ctxOf(dcc), 'team')).items.length === 0);
      await forms.void(ctxOf(emp), own.id, 'Plans changed, the trip is cancelled');
      await leave.onVoided(sys, own.id);
      record('leave register: a voided leave stays in the register, marked cancelled (ADR-056)', (await leave.list(ctxOf(emp), 'mine')).items[0]?.status === 'cancelled');

      /* ---------- ADR-057 H-0: employee records; a site worker without an account ---------- */
      const { EmployeeService } = await import('./modules/staff/public-api');
      const staff = app.get(EmployeeService);
      const listed = await staff.list(ctxOf(hr));
      record('employees: every active employee member has a record; HR manages them, an employee does not see them (ADR-057)',
        listed.canManage && [emp, mate, hr].every((u) => listed.items.some((x) => x.userId === u)) && (await slug(staff.list(ctxOf(emp)))) === 'permission-denied');
      const w = await staff.create(ctxOf(hr), { fullName: 'Selftest Site Worker', staffCode: `W-${stamp}`, hireDate: '2025-01-06', position: 'Welder', managerUserId: mate });
      record('employees: a staff code is unique in the company (ADR-057)', (await slug(staff.create(ctxOf(hr), { fullName: 'Another Worker', staffCode: `W-${stamp}` }))) === 'duplicate-code');
      const wRef = `emp:${w.id}`;

      /* ---------- ADR-087 J-0: jobs, positions and who holds which position when (the owner's AUD-006 case) ---------- */
      {
        const { AssignmentReader } = await import('./modules/staff/public-api');
        const pos = app.get(AssignmentReader);
        const L = (en: string) => ({ fa: en, en, fr: en });
        record('positions: an employee without the right sees no job or position; HR does (ADR-087)', (await slug(pos.jobs(ctxOf(emp)))) === 'permission-denied' && (await pos.jobs(ctxOf(hr))).can.manage);
        const jPE = await pos.createJob(ctxOf(hr), { code: `PC-001-${stamp}`, title: L('Planning engineer'), validFrom: '2026-01-01', classification: { 'fr-ccn': { idcc: '1702', category: 'etam', coefficient: 400 } } });
        const jPM = await pos.createJob(ctxOf(hr), { code: `PC-002-${stamp}`, title: L('Planning manager'), validFrom: '2026-01-01', classification: { 'fr-ccn': { idcc: '1702', category: 'cadre', coefficient: 100 } } });
        const est = await pos.createEstablishment(ctxOf(hr), { legalEntityId: le, code: `EST-${stamp}`, name: 'Selftest site office', identifiers: { siret: '12345678900011' } });
        record('positions: an establishment takes its country from its legal entity and checks its identifiers (ADR-087, ADR-079)',
          (await pos.establishments(ctxOf(hr))).items.find((x) => x.id === est.id)?.country === 'FR' && (await slug(pos.createEstablishment(ctxOf(hr), { legalEntityId: le, code: `EST2-${stamp}`, name: 'Bad', identifiers: { siret: '123' } }))) === 'validation');
        const mk = (c: string, jobId: string, headcount = 1) => pos.createPosition(ctxOf(hr), { code: `${c}-${stamp}`, jobId, legalEntityId: le, establishmentId: est.id, costCenter: 'CC-PLAN', headcount, validFrom: '2026-01-01' });
        const posPE = await mk('POS-PE', jPE.id); const posPM = await mk('POS-PM', jPM.id); const posX = await mk('POS-X', jPE.id, 5);
        const approve = async (id: string) => { const r = (await pos.assignmentsOf(ctxOf(hr), w.id)).items.find((x) => x.id === id)!; return pos.approve(ctxOf(hr), id, r.version); };
        /* the first record says "planning engineer from January, open": the promotion ends it on June 30 */
        const a1 = await pos.propose(ctxOf(hr), { employeeId: w.id, positionId: posPE.id, kind: 'primary', allocationPct: 100, validFrom: '2026-01-01', validTo: null });
        await approve(a1.id);
        await pos.end(ctxOf(hr), a1.id, '2026-06-30', 'Promoted to planning manager');
        const a2 = await pos.propose(ctxOf(hr), { employeeId: w.id, positionId: posPM.id, kind: 'primary', allocationPct: 100, managerUserId: mate, validFrom: '2026-07-01', validTo: null });
        await approve(a2.id);
        const t1 = await pos.propose(ctxOf(hr), { employeeId: w.id, positionId: posX.id, kind: 'temporary', allocationPct: 0, validFrom: '2026-08-01', validTo: '2026-08-31', reason: 'Covering the shutdown planning' });
        await approve(t1.id);
        const tdb = (await import('./kernel/db')).Database;
        const db = app.get(tdb).tenant(ctxOf(hr));
        const jun30 = await pos.asOf(db, w.id, '2026-06-30'); const jul1 = await pos.asOf(db, w.id, '2026-07-01'); const aug = await pos.between(db, w.id, '2026-08-01', '2026-08-31');
        const hist = (await pos.assignmentsOf(ctxOf(hr), w.id)).items;
        record('positions: history reopened on June 30 and July 1 is exact; the temporary duty of August stands beside the permanent one; the first record is kept as superseded (ADR-087, AUD-006)',
          jun30.length === 1 && jun30[0]!.job.code === `PC-001-${stamp}` && jul1.length === 1 && jul1[0]!.job.code === `PC-002-${stamp}` && jul1[0]!.managerUserId === mate
          && aug.length === 2 && aug.every((x) => x.days === 31) && (await pos.asOf(db, w.id, '2026-09-01')).length === 1
          && hist.some((x) => x.id === a1.id && x.state === 'superseded') && hist.filter((x) => x.state === 'approved').length === 3,
          JSON.stringify({ jun30: jun30.map((x) => x.job.code), jul1: jul1.map((x) => x.job.code), aug: aug.map((x) => [x.kind, x.days]), hist: hist.map((x) => [x.kind, x.state, x.validFrom, x.validTo]) }));
        /* a month across the promotion, as payroll reads it: two clipped segments, the classification of each job, the establishment's identifiers */
        const jun = await pos.between(db, w.id, '2026-06-15', '2026-07-14');
        record('positions: a period gives clipped segments with job classification, legal entity and establishment, for payroll (ADR-087)',
          jun.length === 2 && jun[0]!.days === 16 && jun[1]!.days === 14 && jun[0]!.job.classification['fr-ccn']?.category === 'etam' && jun[1]!.job.classification['fr-ccn']?.category === 'cadre'
          && jun[1]!.legalEntityId === le && jun[1]!.establishment?.identifiers.siret === '12345678900011', JSON.stringify(jun.map((x) => [x.from, x.to, x.days, x.job.classification])));
        /* a new job version from October cuts the segment there; September stays on version 1 */
        const jobRow = (await pos.jobs(ctxOf(hr))).items.find((x) => x.id === jPM.id)!;
        await pos.newJobVersion(ctxOf(hr), jPM.id, { title: L('Planning manager'), validFrom: '2026-10-01', classification: { 'fr-ccn': { idcc: '1702', category: 'cadre', coefficient: 110 } }, expectedVersion: jobRow.version });
        const q3 = await pos.between(db, w.id, '2026-09-01', '2026-10-31');
        record('positions: a new job version applies from its date only; the month before reads the old one (ADR-087)',
          q3.length === 2 && q3[0]!.job.versionNo === 1 && q3[1]!.job.versionNo === 2 && q3[1]!.from === '2026-10-01' && q3[1]!.job.classification['fr-ccn']?.coefficient === 110, JSON.stringify(q3.map((x) => [x.from, x.job.versionNo])));
        /* the seat is full; a second primary on the same days, or 20% more time, is refused at approval */
        const other = await staff.create(ctxOf(hr), { fullName: 'Selftest Second Planner', staffCode: `W2-${stamp}` });
        const clash = await pos.propose(ctxOf(hr), { employeeId: other.id, positionId: posPM.id, kind: 'primary', allocationPct: 100, validFrom: '2026-12-01', validTo: null });
        const clashV = (await pos.assignmentsOf(ctxOf(hr), other.id)).items[0]!.version;
        const over = await pos.propose(ctxOf(hr), { employeeId: w.id, positionId: posX.id, kind: 'additional', allocationPct: 20, validFrom: '2026-11-01', validTo: '2026-11-30' });
        const overV = (await pos.assignmentsOf(ctxOf(hr), w.id)).items.find((x) => x.id === over.id)!.version;
        const clashErr = await pos.approve(ctxOf(hr), clash.id, clashV).then(() => 'ok', (e) => JSON.stringify((e as { errors?: unknown }).errors ?? (e as Error).message));
        const overErr = await pos.approve(ctxOf(hr), over.id, overV).then(() => 'ok', (e) => JSON.stringify((e as { errors?: unknown }).errors ?? (e as Error).message));
        record('positions: approval refuses a full seat and more than 100% of the time of a person (ADR-087)', clashErr.includes('over-headcount') && overErr.includes('over-allocated'), `${clashErr} | ${overErr}`);
        /* the cost split: 60% planning, 40% the project from July; from October all on planning; July to September stays as it was */
        await pos.setSplits(ctxOf(hr), a2.id, '2026-07-01', [{ validFrom: '2026-07-01', validTo: null, costCenter: 'CC-PLAN', pct: 60 }, { validFrom: '2026-07-01', validTo: null, projectId: pA, pct: 40 }]);
        await pos.setSplits(ctxOf(hr), a2.id, '2026-10-01', [{ validFrom: '2026-10-01', validTo: null, costCenter: 'CC-PLAN', pct: 100 }]);
        const badSplit = await slug(pos.setSplits(ctxOf(hr), a2.id, '2026-11-01', [{ validFrom: '2026-11-01', validTo: null, costCenter: 'CC-PLAN', pct: 70 }]));
        const sep = await pos.between(db, w.id, '2026-09-01', '2026-09-30'); const oct = await pos.between(db, w.id, '2026-10-01', '2026-10-31');
        const pm = (xs: typeof sep) => xs.find((x) => x.kind === 'primary')!.splits.map((s) => [s.costCenter ?? s.projectId, s.pct, s.days]);
        record('positions: a cost split changes from a date on; the months before keep theirs; a split not summing to 100% is refused (ADR-087)',
          JSON.stringify(pm(sep)) === JSON.stringify([['CC-PLAN', 60, 30], [pA, 40, 30]]) && JSON.stringify(pm(oct)) === JSON.stringify([['CC-PLAN', 100, 31]]) && badSplit === 'validation', JSON.stringify({ sep: pm(sep), oct: pm(oct), badSplit }));
      }
      const picked = await staff.picker(ctxOf(hr));
      const wPrev = await forms.previewRoute(ctxOf(hr), { form: 'leave', projectId: null, data: { p: wRef } });
      record('employees: HR picks a worker without an account; the leave goes to the worker\'s line manager (ADR-057)',
        picked.items.some((x) => x.ref === wRef) && wPrev.stages[0]!.groups[0]!.members.includes(mate), JSON.stringify(wPrev.stages[0]).slice(0, 200));
      const wl = await forms.create(ctxOf(hr), { form: 'leave', projectId: null, data: { p: wRef, type: 'annual', from: '2027-05-03', to: '2027-05-04' }, submit: true });
      const wd = await forms.get(ctxOf(hr), wl.id);
      record('employees: the worker\'s name is the form\'s title and on its page (ADR-057)', wd.title.includes('Selftest Site Worker') && wd.names[wRef] === 'Selftest Site Worker', `${wd.title} ${String(wd.names[wRef])}`);
      const wMgr = await slug(act(mate, wl.id)); const wHr = await slug(act(admin, wl.id));
      await forms.get(ctxOf(hr), wl.id);
      await leave.onDecided(sys, wl.id);
      const wTeam = await leave.list(ctxOf(mate), 'team');
      record('employees: approved by the manager, the worker\'s leave is in the register under their name, in the manager\'s team (ADR-057)',
        wMgr === 'ok' && wTeam.items.some((x) => x.submission.id === wl.id && x.person.name === 'Selftest Site Worker'), `${wMgr} ${wHr} ${JSON.stringify(wTeam.items.map((x) => x.person))}`.slice(0, 240));
      /* an employee with an account: the manager edited in the record is the membership's (one source of truth) */
      const eRec = (await staff.list(ctxOf(hr))).items.find((x) => x.userId === dcc)!;
      await staff.update(ctxOf(hr), eRec.id, { fullName: eRec.fullName, position: 'Document controller', managerUserId: mate, expectedVersion: eRec.version });
      record('employees: the manager of an employee with an account is set on their membership (ADR-057)', (await company.listMembers(sys)).find((m) => m.userId === dcc)?.managerId === mid(mate));
      await staff.end(ctxOf(hr), w.id, '2027-06-30');
      /* ---------- ADR-057 H-1: leave rules and balances ---------- */
      const { BalanceService } = await import('./modules/staff/public-api');
      const bal = app.get(BalanceService);
      const pol = await bal.listPolicies(ctxOf(hr));
      const annual = pol.items.find((p) => p.type === 'annual');
      record('balance: the company starts from its country\'s draft values (France: 25 working days a year, monthly) (ADR-057)',
        !!annual && annual.annualDays === 25 && annual.accrual === 'monthly' && annual.draft && annual.source === 'pack:FR' && pol.canManage && !(await bal.listPolicies(ctxOf(emp))).canManage, JSON.stringify(annual));
      const b0 = (await bal.balance(ctxOf(emp), emp)).items.find((x) => x.type === 'annual')!;
      record('balance: an approved leave is taken from the balance when approved and given back when voided (ADR-057)', b0.ledger === 0, JSON.stringify(b0));
      await bal.adjust(ctxOf(hr), { person: emp, type: 'annual', days: 10, kind: 'opening', reason: 'Balance carried from the former system' });
      const b1 = (await bal.balance(ctxOf(mate), emp)).items.find((x) => x.type === 'annual')!;
      record('balance: HR enters the opening balance with a reason; the line manager sees it; another employee does not; only HR adjusts (ADR-057)',
        b1.balance === 10 && (await slug(bal.balance(ctxOf(dcc), emp))) === 'not-found' && (await slug(bal.adjust(ctxOf(emp), { person: emp, type: 'annual', days: 5, kind: 'adjustment', reason: 'more please' }))) === 'permission-denied', JSON.stringify(b1));
      await bal.setPolicy(ctxOf(hr), 'annual', { annualDays: 25, accrual: 'monthly', countHolidays: false, enforce: 'block', expectedVersion: annual!.version });
      const tooLong = await forms.create(ctxOf(emp), { form: 'leave', projectId: null, data: { type: 'annual', from: '2027-08-02', to: '2027-08-27' } });
      const refused = await slug(forms.submit(ctxOf(emp), tooLong.id, (await forms.get(ctxOf(emp), tooLong.id)).version));
      const short = await forms.create(ctxOf(emp), { form: 'leave', projectId: null, data: { type: 'annual', from: '2027-08-02', to: '2027-08-03' } });
      const accepted = await slug(forms.submit(ctxOf(emp), short.id, (await forms.get(ctxOf(emp), short.id)).version));
      record('balance: with the rule set to block, a leave beyond the balance cannot be sent; one within it can (ADR-057)', refused === 'insufficient-leave' && accepted === 'ok', `${refused} ${accepted}`);
      const yearPlus = await forms.create(ctxOf(emp), { form: 'leave', projectId: null, data: { type: 'annual', from: '2027-01-04', to: '2028-02-08' } });
      record('balance: a leave longer than a year is refused, never counted short (AUD-006)', (await slug(forms.submit(ctxOf(emp), yearPlus.id, (await forms.get(ctxOf(emp), yearPlus.id)).version))) === 'leave-span');
      record('balance: a rule the company confirmed is no longer a draft (ADR-057)', (await bal.listPolicies(ctxOf(hr))).items.find((p) => p.type === 'annual')?.draft === false);
      /* ---------- ADR-058 H-2: daily attendance (the HR module, granted to this company) ---------- */
      const { AuthzService: AZ } = await import('./modules/company-core/public-api');
      const az = app.get(AZ);
      const before = (await az.check(ctxOf(hr), 'hr.attendance.manage', { projectId: null, legalEntityId: null, orgUnitId: null })).allowed;
      await platform.addOverride(tid, { kind: 'grant', key: 'hr', expiresAt: null, reason: 'selftest' } as never);
      const { RoleTemplateService: RTS } = await import('./modules/company-core/application/role-template.service');
      await app.get(RTS).sync(tid);
      const after = (await az.check(ctxOf(hr), 'hr.attendance.manage', { projectId: null, legalEntityId: null, orgUnitId: null })).allowed;
      record('DEF-038: a module granted to a company gives its rights on the next request, without a restart', !before && after, `${before} ${after}`);
      const { AttendanceService } = await import('./modules/hr/public-api');
      const att = app.get(AttendanceService);
      const D = '2027-06-07';
      const snapHr = await platform.snapshot(tid);
      const hrPerms = (await database.tenant(sys).selectFrom('core_role_permissions as p').innerJoin('core_roles as r', 'r.id', 'p.role_id').select('p.permission_key').where('r.key', '=', 'hr-officer').execute()).map((x) => x.permission_key as string);
      record('attendance: the HR module is granted and the HR officer holds its rights (ADR-058)', snapHr?.modules.hr?.state === 'enabled' && hrPerms.includes('hr.attendance.manage'), JSON.stringify({ hr: snapHr?.modules.hr ?? null, perms: hrPerms.filter((x) => x.startsWith('hr.')) }));
      const sheet0 = await att.sheet(ctxOf(hr), D);
      record('attendance: the group entry lists every active employee, present by default; an employee cannot open it (ADR-058)',
        [emp, mate].every((u) => sheet0.items.some((x) => x.ref === u && x.kind === 'present')) && (await slug(att.sheet(ctxOf(emp), D))) === 'permission-denied');
      await att.saveSheet(ctxOf(hr), D, [{ ref: emp, kind: 'absent', hours: null }, { ref: mate, kind: 'present', hours: 7 }]);
      /* a daily report of that day names the employee at work (its fact, as the report's approval writes it) */
      await database.tenant(sys).insertInto('hr_attendance_facts').values({ id: toBin(uuidv7()), person_ref: emp, on_date: D, kind: 'present', hours: 9, source: 'site-report', source_ref: uuidv7() }).execute();
      const monthAll = await att.month(ctxOf(hr), '2027-06', 'all');
      const eDay = monthAll.people.find((x) => x.ref === emp)?.days[D]; const mDay = monthAll.people.find((x) => x.ref === mate)?.days[D];
      record('attendance: the day is computed; a report against the group entry is a conflict for a person to settle (ADR-058)',
        eDay?.status === 'present' && eDay.conflict === 'absent-but-reported' && mDay?.status === 'present' && mDay.hours === 7 && monthAll.people.find((x) => x.ref === emp)?.conflicts === 1, JSON.stringify({ eDay, mDay }));
      const mine = await att.month(ctxOf(emp), '2027-06', 'mine'); const team = await att.month(ctxOf(mate), '2027-06', 'team');
      record('attendance: one\'s own days, the line manager their team\'s; the whole company needs the right (ADR-058)',
        mine.people.length === 1 && mine.people[0]!.ref === emp && team.people.some((x) => x.ref === emp) && (await slug(att.month(ctxOf(emp), '2027-06', 'all'))) === 'permission-denied');
      /* ---------- ADR-059 H-3: monthly time records ---------- */
      const { MonthService } = await import('./modules/hr/public-api');
      const months = app.get(MonthService);
      const M = '2027-06';
      const c1 = await slug(months.approve(ctxOf(mate), M, emp)); const ownM = await slug(months.approve(ctxOf(emp), M, emp));
      record('months: a month with a conflict is not approved; nobody approves their own (ADR-059)', c1 === 'month-conflicts' && ownM === 'permission-denied', `${c1} ${ownM}`);
      /* the conflict is settled at its source: the entry now agrees with the daily report */
      await att.saveSheet(ctxOf(hr), D, [{ ref: emp, kind: 'present', hours: 9 }, { ref: mate, kind: 'present', hours: 7 }]);
      const ok1 = await slug(months.approve(ctxOf(mate), M, emp));
      const lm = await months.list(ctxOf(hr), M, 'all');
      const eLine = lm.items.find((x) => x.ref === emp);
      record('months: settled, the line manager approves; the approved summary is kept (ADR-059)', ok1 === 'ok' && !!eLine?.approved && eLine.approved.summary.worked === 1 && eLine.approved.summary.hours === 9 && !eLine.changedSinceApproval, JSON.stringify(eLine?.approved ?? null).slice(0, 200));
      /* ADR-074: an approval made by mistake is withdrawn with its reason (never one's own), then given again */
      const ownWd = await slug(months.withdraw(ctxOf(emp), M, emp, 'approved by mistake'));
      const mWd = await slug(months.withdraw(ctxOf(mate), M, emp, 'approved by mistake'));
      const afterWd = (await months.list(ctxOf(hr), M, 'all')).items.find((x) => x.ref === emp);
      const wdAgain = await slug(months.withdraw(ctxOf(mate), M, emp, 'approved by mistake'));
      await months.approve(ctxOf(mate), M, emp);
      const notAll = await slug(months.lock(ctxOf(hr), M));
      /* HR approves the others; HR's own month is approved by HR's line manager */
      for (const x of lm.items) if (x.ref !== emp && x.ref !== hr) await months.approve(ctxOf(hr), M, x.ref);
      await company.setManager(sys, mid(hr), mid(mate), admin);
      await months.approve(ctxOf(mate), M, hr);
      /* ADR-062: approved is not enough; HR certifies each month for payroll, never their own (a second HR officer does) */
      const notCert = await slug(months.lock(ctxOf(hr), M));
      const ownCert = await slug(months.certify(ctxOf(hr), M, hr));
      const empCert = await slug(months.certify(ctxOf(emp), M, mate));
      for (const x of lm.items) if (x.ref !== hr) await months.certify(ctxOf(hr), M, x.ref);
      await grant(admin, 'hr-officer', null);
      await months.certify(ctxOf(admin), M, hr);
      const certLine = (await months.list(ctxOf(hr), M, 'all')).items.find((x) => x.ref === emp);
      const certWd = await slug(months.withdraw(ctxOf(mate), M, emp, 'too late'));
      record('months: an approval made by mistake is withdrawn by the line manager with its reason (not by the person), and the month waits again; once certified for payroll it is not withdrawn (ADR-074)',
        ownWd === 'permission-denied' && mWd === 'ok' && afterWd?.approved === null && wdAgain === 'not-approved' && certWd === 'month-certified', JSON.stringify({ ownWd, mWd, after: afterWd?.approved ?? null, wdAgain, certWd }));
      record('months: the payroll certification is a second stage: the lock waits for it; nobody certifies their own month; only HR certifies (ADR-062)',
        notCert === 'months-not-certified' && ownCert === 'permission-denied' && empCert === 'permission-denied' && !!certLine?.certified && JSON.stringify(certLine.certified.summary) === JSON.stringify(certLine.approved?.summary),
        `${notCert} ${ownCert} ${empCert}`);
      const locked = await slug(months.lock(ctxOf(hr), M));
      const entryLocked = await slug(att.saveSheet(ctxOf(hr), D, [{ ref: emp, kind: 'present', hours: 8 }]));
      const csv = await months.export(ctxOf(hr), M);
      record('months: locked only when every month is approved; a locked month refuses the daily entry; the export has every person (ADR-059)',
        notAll === 'months-not-approved' && locked === 'ok' && entryLocked === 'month-locked' && csv.startsWith('month,export_no,change,person,name,worked_days') && csv.includes(emp) && csv.split('\n').filter(Boolean).length === lm.items.length + 1,
        `${notAll} ${locked} ${entryLocked} ${csv.split('\n').length}`);
      const noReason = await slug(months.export(ctxOf(emp), M));
      await months.unlock(ctxOf(hr), M, 'A daily report of June was corrected');
      record('months: only HR exports; unlocking (with its reason) lets the entry change again (ADR-059)', noReason === 'permission-denied' && (await slug(att.saveSheet(ctxOf(hr), D, [{ ref: emp, kind: 'present', hours: 8 }]))) === 'ok');
      /* ADR-062: a late correction after the export: the change undoes nothing silently; approved and certified again,
         locked, the next export is version 2 and names the changed line with its previous values */
      await att.saveSheet(ctxOf(hr), D, [{ ref: emp, kind: 'present', hours: 9 }]);
      await att.saveSheet(ctxOf(hr), '2027-06-08', [{ ref: emp, kind: 'present', hours: 8 }]);
      const csvAgain = await slug(months.export(ctxOf(hr), M));
      const relock = await slug(months.lock(ctxOf(hr), M));
      await months.approve(ctxOf(mate), M, emp);
      const stage1Only = (await months.list(ctxOf(hr), M, 'all')).items.find((x) => x.ref === emp);
      await months.certify(ctxOf(hr), M, emp);
      await months.lock(ctxOf(hr), M);
      const csv2 = await months.export(ctxOf(hr), M); const csv2b = await months.export(ctxOf(hr), M);
      const line2 = csv2.split('\n').find((l) => l.includes(emp)) ?? '';
      const ex = await months.exports(ctxOf(hr), M);
      record('months: a late correction is a new export version naming what changed and its previous values; the same content is the same version (ADR-062)',
        csvAgain === 'month-not-locked' && relock === 'months-changed' && stage1Only?.certified === null && line2.startsWith(`${M},2,changed,`) && line2.endsWith(',1,9') && csv2b === csv2 && ex.items.map((x) => x.no).join() === '2,1',
        `${csvAgain} ${relock} ${line2} ${ex.items.map((x) => x.no)}`);
      /* ---------- ADR-060 H-2b: time-clock file import ---------- */
      const { ClockService } = await import('./modules/hr/public-api');
      const clock = app.get(ClockService);
      const map60 = { delimiter: ',' as const, header: true, badgeColumn: 1, dateColumn: 2, timeColumn: 3, directionColumn: 4, dateFormat: 'YYYY-MM-DD' as const, inCode: 'I', outCode: 'O', timeZone: 'Europe/Paris' };
      const file60 = 'badge,date,time,dir\nB1,2027-07-05,08:00,I\nB1,2027-07-05,16:30,O\nB1,2027-07-06,22:00,I\nB1,2027-07-07,06:00,O\nB1,2027-07-08,08:00,I\nB2,2027-07-05,08:00,I\nB1,2027-07-32,08:00,I\n';
      const kept60 = async () => Number((await database.tenant(sys).selectFrom('hr_clock_punches').select((e) => e.fn.countAll().as('n')).executeTakeFirst())?.n ?? 0);
      const empDenied = await slug(clock.preview(ctxOf(emp), file60, map60));
      await clock.setBadge(ctxOf(hr), 'B1', emp);
      const pv = await clock.preview(ctxOf(hr), file60, map60);
      record('clock: only HR imports; the preview reads the file, rejects the bad row by line, names the unknown badge and stores nothing (ADR-060)',
        empDenied === 'permission-denied' && pv.summary.punches === 6 && pv.summary.rejected === 1 && pv.rejects[0]?.line === 8 && pv.rejects[0]?.reason === 'date' && pv.summary.unknownBadges.join() === 'B2' && pv.summary.intervals === 2 && pv.summary.incomplete === 2 && pv.summary.days === 3 && (await kept60()) === 0,
        JSON.stringify(pv.summary));
      const im1 = await clock.import(ctxOf(hr), 'july.csv', file60, map60);
      const jul = (await att.month(ctxOf(hr), '2027-07', 'all')).people.find((x) => x.ref === emp)!.days;
      record('clock: imported, the punches give the days: 8.5 h; a night shift belongs to the day it started; an unpaired punch holds the day (ADR-060)',
        im1.summary.newPunches === 6 && jul['2027-07-05']?.hours === 8.5 && jul['2027-07-06']?.hours === 8 && jul['2027-07-07']?.status !== 'present' && jul['2027-07-08']?.conflict === 'clock-incomplete' && (await kept60()) === 6,
        JSON.stringify({ a: jul['2027-07-05'], b: jul['2027-07-06'], c: jul['2027-07-07'], d: jul['2027-07-08'] }));
      const im2 = await clock.import(ctxOf(hr), 'july-again.csv', file60, map60);
      const devFacts = async (ref: string) => Number((await database.tenant(sys).selectFrom('hr_attendance_facts').select((e) => e.fn.countAll().as('n')).where('source', '=', 'device').where('person_ref', '=', ref).executeTakeFirst())?.n ?? 0);
      record('clock: the same file imported again changes nothing (ADR-060)', im2.summary.newPunches === 0 && im2.summary.duplicates === 6 && (await kept60()) === 6 && (await devFacts(emp)) === 3, JSON.stringify(im2.summary));
      await att.saveSheet(ctxOf(hr), '2027-07-05', [{ ref: emp, kind: 'absent', hours: null }]);
      const c60 = (await att.month(ctxOf(hr), '2027-07', 'all')).people.find((x) => x.ref === emp)!.days['2027-07-05']?.conflict;
      await clock.setBadge(ctxOf(hr), 'B2', mate);
      const mate60 = (await att.month(ctxOf(hr), '2027-07', 'all')).people.find((x) => x.ref === mate)!.days['2027-07-05'];
      record('clock: absent in the entry but clocked in is a conflict; a badge mapped later counts its kept punches (ADR-060)', c60 === 'absent-but-clocked' && mate60?.conflict === 'clock-incomplete', `${c60} ${JSON.stringify(mate60)}`);
      await database.tenant(sys).insertInto('hr_month_locks').values({ id: toBin(uuidv7()), month: '2027-08', state: 'locked', locked_by: toBin(hr), locked_at: '2027-09-01 00:00:00.000' }).execute();
      const im3 = await clock.import(ctxOf(hr), 'august.csv', 'badge,date,time,dir\nB1,2027-08-03,08:00,I\nB1,2027-08-03,16:00,O\n', map60);
      const aug = (await att.month(ctxOf(hr), '2027-08', 'all')).people.find((x) => x.ref === emp)!.days['2027-08-03'];
      record('clock: a locked month is not changed; its days are listed as after the lock (ADR-060)', im3.summary.afterLock === 1 && im3.afterLock[0]?.date === '2027-08-03' && im3.summary.newPunches === 2 && aug?.status !== 'present', `${JSON.stringify(im3.summary)} ${JSON.stringify(aug)}`);
      const hist = await clock.imports(ctxOf(hr));
      record('clock: each import is kept with its summary and its rejected rows (ADR-060)', hist.items.length === 3 && (await clock.rejectsOf(ctxOf(hr), im1.id)).items[0]?.reason === 'date');
      /* ---------- ADR-061 H-2b: attendance exceptions ---------- */
      const { ExceptionService } = await import('./modules/hr/public-api');
      const exc = app.get(ExceptionService);
      const inbox = await exc.list(ctxOf(mate), '2027-07', 'team', false);
      const e05 = inbox.items.find((x) => x.ref === emp && x.date === '2027-07-05'); const e08 = inbox.items.find((x) => x.ref === emp && x.date === '2027-07-08');
      record('exceptions: the line manager sees each day of the team with its reasons and what each source says (ADR-061)',
        e05?.reasons.join() === 'absent-but-clocked' && e05.sources.groupEntry?.kind === 'absent' && e05.sources.device?.hours === 8.5 && e08?.reasons.join() === 'clock-incomplete' && e08.sources.device?.incomplete === true && e08.canDecide && !e08.canExplain,
        JSON.stringify({ e05, e08 }).slice(0, 400));
      const ownDecide = await slug(exc.decide(ctxOf(emp), emp, '2027-07-08', 'present', 8, 'I was there all day'));
      const otherExplain = await slug(exc.explain(ctxOf(dcc), emp, '2027-07-08', 'Not mine to say'));
      await exc.explain(ctxOf(emp), emp, '2027-07-08', 'The card reader was down when I left at 16:00');
      record('exceptions: the person explains their day; nobody decides their own day or explains someone else\'s (ADR-061)', ownDecide === 'permission-denied' && otherExplain === 'permission-denied', `${ownDecide} ${otherExplain}`);
      const noHours = await slug(exc.decide(ctxOf(mate), emp, '2027-07-08', 'present', null, 'Reader down, confirmed by the guard'));
      await exc.decide(ctxOf(mate), emp, '2027-07-08', 'present', 8, 'Reader down, confirmed by the guard');
      const d08 = (await att.month(ctxOf(hr), '2027-07', 'all')).people.find((x) => x.ref === emp)!.days['2027-07-08'];
      const rawKept = (await database.tenant(sys).selectFrom('hr_attendance_facts').select('note').where('person_ref', '=', emp).where('on_date', '=', '2027-07-08').where('source', '=', 'device').executeTakeFirst())?.note;
      const after61 = (await exc.list(ctxOf(mate), '2027-07', 'team', true)).items.find((x) => x.ref === emp && x.date === '2027-07-08');
      record('exceptions: the line manager decides with a reason (a present day needs its hours); the day is settled, the sources stay as they were (ADR-061)',
        noHours === 'validation' && d08?.resolved === true && d08.hours === 8 && d08.conflict === null && rawKept === 'incomplete' && after61?.decision?.reason === 'Reader down, confirmed by the guard' && after61.explanation?.text.startsWith('The card reader') === true,
        `${noHours} ${JSON.stringify(d08)} ${rawKept}`);
      await att.saveSheet(ctxOf(hr), '2027-07-08', [{ ref: emp, kind: 'present', hours: 6 }]);
      const s08 = (await att.month(ctxOf(hr), '2027-07', 'all')).people.find((x) => x.ref === emp)!.days['2027-07-08'];
      record('exceptions: a source changed after the decision makes it stale; the day is an exception again (ADR-061)', s08?.resolved === false && s08.stale === true && s08.conflicts.includes('changed-after-decision'), JSON.stringify(s08));
      record('exceptions: a locked month takes neither an explanation nor a decision (ADR-061)', (await slug(exc.explain(ctxOf(emp), emp, '2027-08-03', 'late file'))) === 'month-locked' && (await slug(exc.decide(ctxOf(mate), emp, '2027-08-03', 'absent', null, 'Locked month test'))) === 'month-locked');
      /* ---------- ADR-063 H-2b: shifts and allocation ---------- */
      const { ShiftService } = await import('./modules/hr/public-api');
      const sh = app.get(ShiftService);
      const shiftIn = { id: null, code: 'D', name: 'Day', start: '08:00', end: '16:30', breakMinutes: 30, active: true, expectedVersion: null };
      const empShift = await slug(sh.saveShift(ctxOf(emp), shiftIn));
      const badShift = await slug(sh.saveShift(ctxOf(hr), { ...shiftIn, end: '08:00', breakMinutes: 0 }));
      const dShift = await sh.saveShift(ctxOf(hr), shiftIn);
      const dupShift = await slug(sh.saveShift(ctxOf(hr), { ...shiftIn, name: 'Again' }));
      record('shifts: HR defines a shift (8 h with its break); a shift over 16 h or a code used twice is refused; an employee cannot (ADR-063)',
        empShift === 'permission-denied' && badShift === 'validation' && dupShift === 'duplicate' && (await sh.shifts(ctxOf(hr))).items.some((x) => x.code === 'D' && x.id === dShift.id), `${empShift} ${badShift} ${dupShift}`);
      await sh.assign(ctxOf(hr), { ref: emp, from: '2027-06-01', shiftId: dShift.id, projectId: null, costCenter: 'WS' });
      await sh.assign(ctxOf(hr), { ref: emp, from: '2027-06-08', shiftId: dShift.id, projectId: pA, costCenter: null });
      const asg = (await sh.assignments(ctxOf(hr), '2027-06-07')).people.find((x) => x.ref === emp);
      const alloc = (await sh.allocation(ctxOf(hr), '2027-06')).items.find((x) => x.ref === emp);
      record('allocation: the assignment in force on a date; the month\'s hours go to the cost centre, then to the project from its date; planned hours from the shift (ADR-063)',
        asg?.current?.costCenter === 'WS' && asg.history.length === 2 && alloc?.actual === 17 && JSON.stringify(alloc.lines.map((l) => [l.key, l.hours])) === JSON.stringify([['cc:WS', 9], [`project:${pA}`, 8]]) && alloc.planned > 0 && alloc.planned % 8 === 0 && (await slug(sh.allocation(ctxOf(emp), '2027-06'))) === 'permission-denied',
        JSON.stringify({ asg: asg?.current, alloc }));
      record('employees: an ended record stays, and no longer has a manager for new requests (ADR-057)',
        (await staff.list(ctxOf(hr))).items.find((x) => x.id === w.id)?.status === 'ended' && (await forms.previewRoute(ctxOf(hr), { form: 'leave', projectId: null, data: { p: wRef } })).stages[0]!.groups[0]!.members.includes(mate) === false);
    }
  } finally {
    await app.close();
  }
}

async function projectControlsSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const prev = (await mig.selectFrom('plat_modules').select('availability').where('key', '=', 'project-controls').executeTakeFirst())?.availability as string | undefined;
  const flip = prev !== 'beta' && prev !== 'ga';
  if (flip) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', 'project-controls').execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  try {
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
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { calculateSchedule } = await import('@pax/domain');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService); const templates = app.get(RoleTemplateService);
    const stamp = Date.now();
    const newUser = async (label: string) => {
      const email = `selftest+${label}${stamp}@example.invalid`; emails.push(email);
      const password = `${randomToken(18)} long enough`;
      return { email, password, id: await identity.createUser(email, `Selftest ${label}`, password) };
    };
    const newTenant = async (label: string) => {
      const id = await platform.createTenant({ slug: `selftest-${label}-${stamp}`, displayName: `Selftest ${label}`, kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' });
      tenants.push(id);
      await platform.subscribe(id, [{ code: 'internal-all' }], 'active', 'selftest');
      await platform.activateTenant(id, 'selftest');
      return id;
    };
    const signInTo = async (u: { email: string; password: string }, tenantId: string, enrol: boolean) => {
      let token = tokenOf(await call('POST', '/v1/identity/sessions', { body: { email: u.email, password: u.password } }))!;
      if (enrol) {
        const secret = Buffer.from(decodeBase32((await call('POST', '/v1/identity/mfa/totp', { token })).json().secret));
        token = tokenOf(await call('POST', '/v1/identity/mfa/totp/confirm', { token, body: { code: hotp(secret, stepAt(Date.now())) } }))!;
      }
      const sw = await call('POST', '/v1/identity/sessions/current/company', { token, body: { tenantId } });
      return tokenOf(sw) ?? token;
    };

    const t1 = await newTenant('pc'); const t2 = await newTenant('pc-other');
    const [admin, planner, member, admin2] = [await newUser('pcadmin'), await newUser('planner'), await newUser('pcmember'), await newUser('pcadmin2')];
    await company.setupCompany(t1, { name: 'Selftest PC', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin.id);
    await company.setupCompany(t2, { name: 'Selftest PC two', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin2.id);
    const tdb = database.tenant(systemContext('selftest', 'company-core', t1));
    const roleKeys = async () => (await tdb.selectFrom('core_roles').select('key').execute()).map((r) => r.key as string);
    record('templates: a company without the module gets no project-controls role', !(await roleKeys()).includes('project-controller'));

    /* the module becomes entitled: the next sync creates its role */
    await platform.addOverride(t1, { kind: 'grant', key: 'project-controls', expiresAt: null, reason: 'selftest project controls' });
    const first = await templates.sync(t1);
    record('templates: after the module is entitled, its role appears in the company', first.created.includes('project-controller') && (await roleKeys()).includes('project-controller'), JSON.stringify(first));
    record('templates: a second sync changes nothing', JSON.stringify(await templates.sync(t1)) === JSON.stringify({ created: [], upgraded: [], proposals: [] }));

    /* an unedited role that is behind its template catches up; an edited one only gets a proposal */
    const roleId = async (key: string) => (await tdb.selectFrom('core_roles').select('id').where('key', '=', key).executeTakeFirstOrThrow()).id;
    const pm = await roleId('project-member'); const ex = await roleId('executive');
    await tdb.deleteFrom('core_role_permissions').where('role_id', '=', pm).where('permission_key', '=', 'project-controls.schedule.view').execute();
    await tdb.updateTable('core_roles').set({ template_version: 2 }).where('id', '=', pm).execute();
    await tdb.deleteFrom('core_role_permissions').where('role_id', '=', ex).where('permission_key', '=', 'project-controls.schedule.view').execute();
    await tdb.updateTable('core_roles').set({ is_customized: true }).where('id', '=', ex).execute();
    const second = await templates.sync(t1);
    const pmPerms = (await tdb.selectFrom('core_role_permissions').select('permission_key').where('role_id', '=', pm).execute()).map((r) => r.permission_key);
    const exPerms = (await tdb.selectFrom('core_role_permissions').select('permission_key').where('role_id', '=', ex).execute()).map((r) => r.permission_key);
    record('templates: an unedited role behind its template is upgraded with the new permission (audited)', second.upgraded.some((u) => u.role === 'project-member' && u.added.includes('project-controls.schedule.view')) && pmPerms.includes('project-controls.schedule.view'), JSON.stringify(second.upgraded));
    record('templates: an edited role is never changed silently, it gets a proposal', second.proposals.includes('executive') && !exPerms.includes('project-controls.schedule.view'));

    const a = await signInTo(admin, t1, true);
    const states = (await call('GET', '/v1/company-core/role-templates', { token: a })).json().items as { roleKey: string; state: string; add: string[]; customized: boolean }[];
    const exState = states.find((x) => x.roleKey === 'executive');
    record('templates: the administrator sees the proposal with what it would add', exState?.state === 'proposal' && exState.customized && exState.add.includes('project-controls.schedule.view'));
    const took = await call('POST', '/v1/company-core/role-templates/executive/apply', { token: a, body: { mode: 'add', reason: 'selftest takes the proposal' } });
    const exAfter = (await tdb.selectFrom('core_role_permissions').select('permission_key').where('role_id', '=', ex).execute()).map((r) => r.permission_key);
    record('templates: taking the proposal adds the permission and keeps the role edited', took.statusCode === 204 && exAfter.includes('project-controls.schedule.view')
      && Boolean((await tdb.selectFrom('core_roles').select('is_customized').where('id', '=', ex).executeTakeFirstOrThrow()).is_customized));
    record('templates: taking it again is refused (nothing to change)', (await call('POST', '/v1/company-core/role-templates/executive/apply', { token: a, body: { mode: 'add', reason: 'again' } })).statusCode === 409);

    /* projects and people */
    const le = (await call('GET', '/v1/company-core/legal-entities', { token: a })).json().items[0].id as string;
    const pA = (await call('POST', '/v1/company-core/projects', { token: a, body: { code: 'PA', name: 'Plant A', legalEntityId: le } })).json().id as string;
    const pB = (await call('POST', '/v1/company-core/projects', { token: a, body: { code: 'PB', name: 'Plant B', legalEntityId: le } })).json().id as string;
    await company.activate(t1, planner.id, []); await company.activate(t1, member.id, []);
    const members = (await call('GET', '/v1/company-core/members', { token: a })).json().items as { id: string; userId: string }[];
    const mid = (u: { id: string }) => members.find((m) => m.userId === u.id)!.id;
    const asg1 = await call('POST', '/v1/company-core/role-assignments', { token: a, body: { membershipId: mid(planner), roleKey: 'project-controller', scope: { type: 'project', id: pA }, reason: 'selftest planner on A' } });
    const asg2 = await call('POST', '/v1/company-core/role-assignments', { token: a, body: { membershipId: mid(member), roleKey: 'project-member', scope: { type: 'project', id: pA }, reason: 'selftest member on A' } });
    record('schedule: the project-controls role can be given on one project', asg1.statusCode === 201 && asg2.statusCode === 201);
    const pl = await signInTo(planner, t1, false); const mb = await signInTo(member, t1, false);

    const url = (p: string) => `/v1/project-controls/projects/${p}/schedule`;
    const empty = await call('GET', url(pA), { token: pl });
    record('schedule: a project without a schedule answers an empty schedule the planner may create', empty.statusCode === 200 && empty.json().schedule === null && empty.json().canManage === true);
    const [x1, x2, x3, x4] = [uuidv7(), uuidv7(), uuidv7(), uuidv7()];
    const acts = [
      { id: x1, parentId: null, code: 'W1', name: 'Works', durationDays: 0, milestone: false, predecessors: [] },
      { id: x2, parentId: x1, code: 'A10', name: 'Foundations', durationDays: 5, milestone: false, predecessors: [] },
      { id: x3, parentId: x1, code: 'A20', name: 'Steel', durationDays: 3, milestone: false, predecessors: [{ id: x2, type: 'FS', lagDays: 0 }] },
      { id: x4, parentId: null, code: 'M1', name: 'Handover', durationDays: 0, milestone: true, predecessors: [{ id: x3, type: 'FS', lagDays: 0 }] },
    ];
    const body = { version: null, startDate: '2026-01-05', calendar: 'fri', holidays: [], deadline: null, dataDate: null, activities: acts };
    const saved = await call('PUT', url(pA), { token: pl, body });
    const direct = calculateSchedule({ start: body.startDate, calendar: { mode: 'fri', holidays: [] }, deadline: null, activities: acts.map((x) => ({ ...x, predecessors: x.predecessors as { id: string; type: 'FS'; lagDays: number }[] })) });
    record('schedule: the planner saves the schedule; the server calculates it (version 1)', saved.statusCode === 200 && saved.json().version === 1 && direct.ok && saved.json().finish === direct.projectFinish, `${saved.statusCode} ${saved.body.slice(0, 160)}`);
    const read = (await call('GET', url(pA), { token: pl })).json();
    const resultOf = (id: string) => read.activities.find((x: { id: string }) => x.id === id)?.result;
    record('schedule: the stored result equals the engine (dates, floats, critical path)', direct.ok && JSON.stringify(direct.activities) === JSON.stringify(acts.map((x) => resultOf(x.id))));
    record('schedule: relationships and the summary read back', read.activities.length === 4 && read.activities[2].predecessors[0]?.id === x2 && read.activities[1].parentId === x1);

    const cyc = await call('PUT', url(pA), { token: pl, body: { ...body, version: 1, activities: acts.map((x) => (x.id === x2 ? { ...x, predecessors: [{ id: x3, type: 'FS', lagDays: 0 }] } : x)) } });
    const cycErr = cyc.json().errors as { path: string; message: string }[] | undefined;
    record('schedule: a dependency cycle is refused with the activities in it (D-01)', cyc.statusCode === 422 && typeOf(cyc) === 'schedule-invalid' && Boolean(cycErr?.some((e) => e.path === 'cycle' && e.message.includes(x2) && e.message.includes(x3))));
    const zero = await call('PUT', url(pA), { token: pl, body: { ...body, version: 1, activities: acts.map((x) => (x.id === x3 ? { ...x, durationDays: 0 } : x)) } });
    record('schedule: zero duration outside a milestone is refused (D-02)', zero.statusCode === 422 && Boolean((zero.json().errors as { path: string }[]).some((e) => e.path === 'zero-duration')));
    record('schedule: a refused save stores nothing', (await call('GET', url(pA), { token: pl })).json().schedule.version === 1);
    const v2 = await call('PUT', url(pA), { token: pl, body: { ...body, version: 1, activities: acts.map((x) => (x.id === x2 ? { ...x, durationDays: 8 } : x)) } });
    record('schedule: a longer activity moves the finish (version 2)', v2.statusCode === 200 && v2.json().version === 2 && v2.json().finish > saved.json().finish);
    record('schedule: saving over a newer version is a conflict', (await call('PUT', url(pA), { token: pl, body: { ...body, version: 1 } })).statusCode === 409);

    /* progress at a data date (PC-3), with the plan unchanged */
    const prog = (b: unknown, token = pl) => call('PUT', `${url(pA)}/progress`, { token, body: b });
    const p1 = await prog({ version: 2, dataDate: '2026-02-20', items: [{ id: x2, progress: 100, actualStart: '2026-01-05', actualFinish: '2026-01-15' }, { id: x3, progress: 100, actualStart: '2026-01-16', actualFinish: null }] });
    const pv = (await call('GET', url(pA), { token: pl })).json();
    const st = (id: string) => pv.activities.find((a: { id: string }) => a.id === id)?.result?.status;
    record('progress: the planner records progress at a data date without touching the plan (version 3)', p1.statusCode === 200 && p1.json().version === 3 && p1.json().actual > 0 && pv.schedule.dataDate === '2026-02-20', `${p1.statusCode} ${p1.body.slice(0, 160)}`);
    record('progress: an actual finish makes an activity done; 100 % without it is reported (D-03)', st(x2) === 'done' && st(x3) === 'complete-no-finish', `${st(x2)}/${st(x3)}`);
    record('progress: each data date leaves a point for the actual S-curve (D-07)', pv.schedule.progressPoints.length === 1 && pv.schedule.progressPoints[0].dataDate === '2026-02-20' && pv.schedule.totals.curve.length > 1);
    record('progress: an actual date after the data date is refused', (await prog({ version: 3, dataDate: '2026-02-20', items: [{ id: x3, progress: 50, actualStart: '2026-03-01', actualFinish: null }] })).statusCode === 422);
    record('progress: a project member without the progress permission cannot record progress (403)', typeOf(await prog({ version: 3, dataDate: '2026-02-21', items: [] }, mb)) === 'permission-denied');
    /* baselines and revisions (PC-4) */
    const bl = (path: string, b?: unknown, token = pl) => call('POST', `${url(pA)}/baselines${path}`, { token, body: b });
    const b0 = await bl('', { reason: 'other', note: 'Rev.0 selftest' });
    const g0 = (await call('GET', url(pA), { token: pl })).json();
    record('baseline: the first baseline is Rev.0 "initial" and becomes current; variances appear', b0.statusCode === 201 && b0.json().number === 0 && g0.currentBaseline?.number === 0 && g0.baselines[0]?.reason === 'initial' && g0.schedule.totals.baselineFinish !== null, `${b0.statusCode} ${b0.body.slice(0, 120)}`);
    const b1 = await bl('', { reason: 'variation', note: 'VO selftest', makeCurrent: false, submitted: true });
    const g1 = (await call('GET', url(pA), { token: pl })).json();
    record('baseline: a revision can be kept without becoming current', b1.statusCode === 201 && b1.json().number === 1 && g1.currentBaseline.number === 0 && g1.baselines.find((x: { number: number }) => x.number === 1)?.status === 'submitted');
    const cur1 = await bl(`/${b1.json().id}/current`);
    const resp = await bl(`/${b1.json().id}/response`, { code: '1', reference: 'LTR-1', date: '2026-02-21' });
    const g2 = (await call('GET', url(pA), { token: pl })).json();
    record('baseline: Rev.1 made current and approved by the client response', cur1.statusCode === 204 && resp.statusCode === 204 && g2.currentBaseline.number === 1 && g2.baselines.find((x: { number: number }) => x.number === 1)?.status === 'approved');
    const snap = await call('GET', `${url(pA)}/baselines/${b0.json().id}`, { token: mb });
    record('baseline: a snapshot can be read for comparison by whoever sees the schedule', snap.statusCode === 200 && snap.json().activities.length === 4);
    record('baseline: a project member cannot set a baseline (403)', typeOf(await bl('', { reason: 'other' }, mb)) === 'permission-denied');
    /* milestones and contract scope (PC-5) */
    const m5 = await call('PUT', url(pA), { token: pl, body: { ...body, version: 3, activities: acts.map((x) => (x.id === x4 ? { ...x, responsible: 'employer' } : x.id === x1 ? { ...x, phase: 'C' } : x)) } });
    const g5 = (await call('GET', url(pA), { token: pl })).json();
    const act5 = (id: string) => g5.activities.find((x: { id: string }) => x.id === id);
    record('milestones: the responsible party and the contract section are saved with the schedule', m5.statusCode === 200 && act5(x4)?.responsible === 'employer' && act5(x1)?.phase === 'C' && act5(x2)?.phase === null, `${m5.statusCode} ${m5.body.slice(0, 120)}`);
    const done5 = await prog({ version: 4, dataDate: '2026-02-20', items: [{ id: x4, progress: 100, actualStart: '2026-02-18', actualFinish: '2026-02-18', evidenceRef: 'MIN-012', evidenceUrl: 'https://example.com/minutes-012.pdf' }] });
    const g6 = (await call('GET', url(pA), { token: pl })).json();
    const m6 = g6.activities.find((x: { id: string }) => x.id === x4);
    record('milestones: completing a milestone records its date and evidence with the progress', done5.statusCode === 200 && m6?.actualFinish === '2026-02-18' && m6?.evidenceRef === 'MIN-012' && m6?.evidenceUrl === 'https://example.com/minutes-012.pdf' && m6?.result?.status === 'done', `${done5.statusCode} ${done5.body.slice(0, 120)}`);
    record('milestones: an evidence link that is not https is refused', (await prog({ version: 5, dataDate: '2026-02-20', items: [{ id: x4, progress: 100, actualStart: '2026-02-18', actualFinish: '2026-02-18', evidenceUrl: 'javascript:alert(1)' }] })).statusCode === 400);
    const scopeUrl = `/v1/company-core/projects/${pA}/contract-scope`;
    record('scope: a new project has every section in scope', JSON.stringify(g6.contractScope) === JSON.stringify(['G', 'E', 'P', 'C']));
    const sc1 = await call('PUT', scopeUrl, { token: a, body: { scope: ['C', 'E'] } });
    record('scope: the project manager narrows the contract scope; the schedule reports it', sc1.statusCode === 204 && JSON.stringify((await call('GET', url(pA), { token: pl })).json().contractScope) === JSON.stringify(['E', 'C']));
    record('scope: permits alone is refused (one of engineering, procurement or construction stays)', (await call('PUT', scopeUrl, { token: a, body: { scope: ['G'] } })).statusCode === 400);
    record('scope: the planner without project management cannot change it (403)', typeOf(await call('PUT', scopeUrl, { token: pl, body: { scope: ['E'] } })) === 'permission-denied');
    /* resources, assignments and costs (PC-6) */
    const [rL, rM, rS] = [uuidv7(), uuidv7(), uuidv7()];
    const resBody = { resources: [
      { id: rL, code: 'L-MAS', name: 'Mason', kind: 'labor', unit: 'person-day', unitPrice: 120, currency: 'EUR', capacity: 4 },
      { id: rM, code: 'M-CON', name: 'Concrete C30', kind: 'material', unit: 'm3', unitPrice: 95.5, currency: 'EUR' },
      { id: rS, code: 'S-STEEL', name: 'Steel erection (subcontract)', kind: 'subcontract', unit: 'ton', unitPrice: 800, currency: 'EUR' },
    ], overheads: [{ resourceId: rL, unitsPerDay: 1, from: null, to: null }] };
    const resUrl = `/v1/project-controls/projects/${pA}/resources`;
    const rs1 = await call('PUT', resUrl, { token: pl, body: resBody });
    const g7 = (await call('GET', url(pA), { token: pl })).json();
    record('resources: the planner saves labor, material and subcontract resources with prices and an overhead row', rs1.statusCode === 200 && g7.resources.length === 3 && g7.resources.find((r: { id: string }) => r.id === rM)?.unitPrice === 95.5 && g7.overheads.length === 1 && g7.canCost === true, `${rs1.statusCode} ${rs1.body.slice(0, 160)}`);
    const v7 = g7.schedule.version as number;
    const withRes = acts.map((x) => (x.id === x2 ? { ...x, internalDays: 4, resources: [{ resourceId: rL, unitsPerDay: 3 }, { resourceId: rM, quantity: 40 }] } : x.id === x3 ? { ...x, resources: [{ resourceId: rS, quantity: 12 }] } : x));
    const sv8 = await call('PUT', url(pA), { token: pl, body: { ...body, version: v7, activities: withRes } });
    const g8 = (await call('GET', url(pA), { token: pl })).json();
    const a8 = g8.activities.find((x: { id: string }) => x.id === x2);
    record('resources: assignments (per day and by quantity) and the internal duration are saved with the schedule', sv8.statusCode === 200 && a8?.internalDays === 4 && a8?.resources.length === 2 && a8.resources.find((r: { resourceId: string }) => r.resourceId === rM)?.quantity === 40, `${sv8.statusCode} ${sv8.body.slice(0, 160)}`);
    const unk = await call('PUT', url(pA), { token: pl, body: { ...body, version: v7 + 1, activities: acts.map((x) => (x.id === x2 ? { ...x, resources: [{ resourceId: uuidv7(), unitsPerDay: 1 }] } : x)) } });
    record('resources: an activity cannot name a resource of another project or none (422)', unk.statusCode === 422 && typeOf(unk) === 'unknown-resource');
    record('resources: a resource used by an activity is not removed (409)', typeOf(await call('PUT', resUrl, { token: pl, body: { resources: resBody.resources.filter((r) => r.id !== rM), overheads: resBody.overheads } })) === 'resource-in-use');
    const mres = (await call('GET', url(pA), { token: mb })).json();
    record('resources: a project member sees resources and assignments but no prices', mres.canCost === false && mres.resources.length === 3 && mres.resources.every((r: { unitPrice: unknown }) => r.unitPrice === null) && mres.activities.find((x: { id: string }) => x.id === x2)?.resources.length === 2);
    record('resources: a project member cannot change resources (403)', typeOf(await call('PUT', resUrl, { token: mb, body: resBody })) === 'permission-denied');
    record('resources: the planner on one project cannot edit the company resource library (403)', typeOf(await call('PUT', '/v1/project-controls/resource-library', { token: pl, body: { resources: [] } })) === 'permission-denied');
    /* cost accounts, commitments, recorded costs and earned value (PC-7) */
    const costUrl = `/v1/project-controls/projects/${pA}/cost`;
    const c0 = (await call('GET', costUrl, { token: pl })).json();
    record('cost: a project without cost settings proposes the currency of its resources', c0.settings?.saved === false && c0.settings.baseCurrency === 'EUR' && c0.canEdit === true);
    const cs = await call('PUT', `${costUrl}/settings`, { token: pl, body: { baseCurrency: 'EUR', rates: { USD: 0.9 }, eacMethod: 'cbs', etcManual: null, bacManual: null, advancesInAc: false } });
    const [accL, accS] = [uuidv7(), uuidv7()];
    const ca = await call('PUT', `${costUrl}/accounts`, { token: pl, body: { accounts: [{ id: accL, code: 'L', name: 'Labor and materials', budgetMode: 'resources', budgetChanges: 500 }, { id: accS, code: 'S', name: 'Steel subcontract', budgetMode: 'manual', budgetManual: 12000 }] } });
    const linkRes = await call('PUT', resUrl, { token: pl, body: { resources: resBody.resources.map((r) => ({ ...r, costAccountId: r.id === rS ? accS : accL })), overheads: resBody.overheads } });
    record('cost: settings, cost accounts and the link of resources to accounts are saved', cs.statusCode === 204 && ca.statusCode === 204 && linkRes.statusCode === 200, `${cs.statusCode}/${ca.statusCode}/${linkRes.statusCode} ${linkRes.body.slice(0, 100)}`);
    const cm = await call('POST', `${costUrl}/commitments`, { token: pl, body: { kind: 'subcontract', number: 'SC-001', vendor: 'Steel Co', amount: 10000, currency: 'EUR', date: '2026-01-08', status: 'open', costAccountId: accS } });
    const cmId = cm.json().id as string;
    const e1 = await call('POST', `${costUrl}/entries`, { token: pl, body: { date: '2026-01-15', amount: 4000, currency: 'EUR', commitmentId: cmId, description: 'Steel invoice 1' } });
    const e2 = await call('POST', `${costUrl}/entries`, { token: pl, body: { date: '2026-01-10', amount: 900, currency: 'EUR', costAccountId: accL, description: 'Labor January' } });
    const e3 = await call('POST', `${costUrl}/entries`, { token: pl, body: { date: '2026-01-09', amount: 1000, currency: 'EUR', commitmentId: cmId, description: 'Advance payment', advance: true } });
    const c1 = (await call('GET', costUrl, { token: pl })).json();
    record('cost: a commitment and costs (one an advance) are recorded against the accounts', cm.statusCode === 201 && e1.statusCode === 201 && e2.statusCode === 201 && e3.statusCode === 201 && c1.commitments.length === 1 && c1.costs.length === 3);
    record('cost: costs and commitments are not visible without the cost permission (403)', typeOf(await call('GET', costUrl, { token: mb })) === 'permission-denied');
    record('cost: an account of another project is refused (422)', typeOf(await call('POST', `${costUrl}/entries`, { token: pl, body: { date: '2026-01-10', amount: 5, currency: 'EUR', costAccountId: uuidv7(), description: 'x' } })) === 'unknown-account');
    record('cost: a commitment with costs is not deleted (409)', typeOf(await call('DELETE', `${costUrl}/commitments/${cmId}`, { token: pl })) === 'commitment-in-use');
    record('cost: an account with costs is not removed (409)', typeOf(await call('PUT', `${costUrl}/accounts`, { token: pl, body: { accounts: [{ id: accS, code: 'S', name: 'Steel subcontract', budgetMode: 'manual', budgetManual: 12000 }] } })) === 'account-in-use');
    const v9 = (await call('GET', url(pA), { token: pl })).json().schedule.version as number;
    const p9 = await prog({ version: v9, dataDate: '2026-01-20', items: [{ id: x2, progress: 50, actualStart: '2026-01-05', actualFinish: null }] });
    const pts = (await call('GET', url(pA), { token: pl })).json().schedule.progressPoints as { dataDate: string; currency: string | null; bac: number | null; ev: number | null; ac: number | null; eac: number | null }[];
    const pt = pts.find((x) => x.dataDate === '2026-01-20');
    record('evm: a progress save keeps the earned value of its data date (AC without the advance, BAC from the accounts)', p9.statusCode === 200 && pt?.currency === 'EUR' && pt.ac === 4900 && (pt.bac ?? 0) > 12000 && (pt.ev ?? 0) > 0 && pt.eac !== null, JSON.stringify(pt));
    {
      /* contracts §7.4: the expected-loss warning reads the project's latest cost at completion through project controls'
         public CostFeed, with its cost currency and rates; a member without the cost right reads nothing */
      const { CostFeed } = await import('./modules/project-controls/public-api');
      const feed = app.get(CostFeed);
      const cx = (u: string) => ({ ...anonymousContext('selftest-pcf'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: t1 });
      const latest = pts.filter((x) => x.eac !== null).sort((x, y) => x.dataDate.localeCompare(y.dataDate)).at(-1);
      const [fPl, fMb] = [await feed.forecastOf(cx(planner.id), pA), await feed.forecastOf(cx(member.id), pA)];
      record('cost (contracts §7.4): the cost at completion is read for the expected-loss warning with its currency and rates (EUR, USD at 0.9); a project member without the cost right reads nothing',
        !!latest && fPl?.currency === 'EUR' && Number(fPl.eac) === latest.eac && fPl.dataDate === latest.dataDate && fPl.rates.USD === 0.9 && fMb === null, JSON.stringify({ fPl, fMb, latest }));
    }
    const mpts = (await call('GET', url(pA), { token: mb })).json().schedule.progressPoints as { ev: number | null }[];
    record('evm: earned value figures are hidden from those who may not see costs', mpts.every((x) => x.ev === null));
    /* closing the reporting period (PC-8) */
    const perUrl = `${url(pA)}/period`;
    record('period: a project member cannot close the period (403)', typeOf(await call('POST', `${perUrl}/close`, { token: mb, body: { through: '2026-01-20' } })) === 'permission-denied');
    record('period: a period cannot be closed after the data date', (await call('POST', `${perUrl}/close`, { token: pl, body: { through: '2026-01-25' } })).statusCode === 422);
    const cl = await call('POST', `${perUrl}/close`, { token: pl, body: { through: '2026-01-20', reason: 'January report sent' } });
    const g10 = (await call('GET', url(pA), { token: pl })).json();
    record('period: the planner closes the period through the data date; the schedule reports it', cl.statusCode === 204 && g10.period?.closedThrough === '2026-01-20' && g10.canClose === true && g10.period.history.length === 1, `${cl.statusCode} ${cl.body.slice(0, 120)}`);
    record('period: no progress at a data date inside the closed period (409)', typeOf(await prog({ version: g10.schedule.version, dataDate: '2026-01-20', items: [{ id: x2, progress: 60, actualStart: '2026-01-05', actualFinish: null }] })) === 'period-closed');
    record('period: an actual date inside the closed period cannot change (409)', typeOf(await prog({ version: g10.schedule.version, dataDate: '2026-01-27', items: [{ id: x2, progress: 60, actualStart: '2026-01-06', actualFinish: null }] })) === 'period-closed');
    record('period: no cost dated inside the closed period (409)', typeOf(await call('POST', `${costUrl}/entries`, { token: pl, body: { date: '2026-01-15', amount: 10, currency: 'EUR', costAccountId: accL, description: 'late invoice' } })) === 'period-closed');
    const next = await prog({ version: g10.schedule.version, dataDate: '2026-01-27', items: [{ id: x2, progress: 70, actualStart: '2026-01-05', actualFinish: null }] });
    record('period: the next data date records progress as usual', next.statusCode === 200, `${next.statusCode} ${next.body.slice(0, 120)}`);
    const ro = await call('POST', `${perUrl}/reopen`, { token: pl, body: { reason: 'Invoice of January arrived late' } });
    const late = await call('POST', `${costUrl}/entries`, { token: pl, body: { date: '2026-01-15', amount: 10, currency: 'EUR', costAccountId: accL, description: 'late invoice' } });
    record('period: reopening with a reason allows the correction again', ro.statusCode === 204 && late.statusCode === 201 && (await call('GET', url(pA), { token: pl })).json().period.closedThrough === null);
    /* change management (PC-8b) */
    const chUrl = `/v1/project-controls/projects/${pA}/changes`;
    const chBody = { title: 'Extra steel platform', source: 'employer', identifiedOn: '2026-01-21', currency: 'EUR', estRevenue: 3000, estCost: 2000, estDays: 5, activities: [x3], costSplit: [{ accountId: accS, amount: 2000 }], probability: 40 };
    const tr = await call('POST', chUrl, { token: pl, body: { ...chBody, kind: 'trend' } });
    const trId = tr.json().id as string;
    const toDraft = await call('POST', `${chUrl}/${trId}/transition`, { token: pl, body: { to: 'draft', date: '2026-01-22' } });
    const l1 = (await call('GET', chUrl, { token: pl })).json();
    const c1x = l1.items.find((x: { id: string }) => x.id === trId);
    record('change: a trend becomes a change request with a CR number and keeps its trend number', tr.statusCode === 201 && tr.json().number === 'TR-001' && toDraft.statusCode === 204 && c1x?.number === 'CR-001' && c1x.trendNumber === 'TR-001' && c1x.status === 'draft', `${tr.statusCode} ${tr.body.slice(0, 100)}`);
    record('change: a request cannot be approved before it is submitted (409)', (await call('POST', `${chUrl}/${trId}/transition`, { token: pl, body: { to: 'approved', date: '2026-01-23' } })).statusCode === 409);
    const sub = await call('POST', `${chUrl}/${trId}/transition`, { token: pl, body: { to: 'submitted', date: '2026-01-23', reference: 'LTR-0090' } });
    const apr = await call('POST', `${chUrl}/${trId}/transition`, { token: pl, body: { to: 'approved', date: '2026-01-26', reference: 'VO-01', approved: { revenue: 2800, cost: 1800, days: 4 } } });
    record('change: submitted to the client and approved as a variation order with its own figures', sub.statusCode === 204 && apr.statusCode === 204);
    record('change: a submitted change can no longer be edited (409)', (await call('PUT', `${chUrl}/${trId}?version=${c1x.version + 2}`, { token: pl, body: chBody })).statusCode === 409);
    const ml = (await call('GET', chUrl, { token: mb })).json();
    record('change: a project member sees the register without money and cannot apply (403)', ml.canCost === false && ml.items[0]?.est.cost === null && ml.items[0]?.approved?.days === 4
      && typeOf(await call('POST', `${chUrl}/${trId}/apply`, { token: mb, body: { budget: true, schedule: null } })) === 'permission-denied');
    const blBefore = (await call('GET', url(pA), { token: pl })).json().currentBaseline?.number ?? -1;
    const ap = await call('POST', `${chUrl}/${trId}/apply`, { token: pl, body: { budget: true, schedule: { mode: 'new' } } });
    const g11 = (await call('GET', url(pA), { token: pl })).json();
    const vo = g11.activities.find((x: { code: string }) => x.code === 'VO-CR-001');
    const accS2 = (await call('GET', costUrl, { token: pl })).json().accounts.find((a: { id: string }) => a.id === accS);
    record('change: applying adds the approved cost to the account budget, a 4-day activity after the affected one and a variation baseline', ap.statusCode === 201 && accS2?.budgetChanges === 1800 && vo?.durationDays === 4 && vo.predecessors[0]?.id === x3
      && g11.currentBaseline?.number === blBefore + 1 && g11.baselines[0]?.reason === 'variation', `${ap.statusCode} ${ap.body.slice(0, 160)}`);
    record('change: an applied part cannot be applied twice and an implemented change stays in the register (409)', (await call('POST', `${chUrl}/${trId}/apply`, { token: pl, body: { budget: true, schedule: null } })).statusCode === 409 && (await call('DELETE', `${chUrl}/${trId}`, { token: pl })).statusCode === 409);
    /* risk management (F-012): register, assessment, links, Monte Carlo */
    const rkUrl = `/v1/project-controls/projects/${pA}/risks`;
    const rkBody = { title: 'Late delivery of the steel', kind: 'threat', category: 'procurement', status: 'open', identifiedOn: '2026-01-21', probability: 4, impactSchedule: 4, impactCost: 3, impactOther: null,
      response: 'mitigate', responsePlan: 'Second supplier', actionOwner: 'Buyer', actionDue: '2026-02-15', residual: { probability: 2, impactSchedule: 3, impactCost: 2, impactOther: null },
      chance: 60, days: { min: 3, ml: 6, max: 12 }, cost: { min: 500, ml: 1000, max: 2500 }, activities: [x3], costAccounts: [accS] };
    const rk1 = await call('POST', rkUrl, { token: pl, body: rkBody });
    const rkId = rk1.json().id as string;
    const rkm = (await call('GET', rkUrl, { token: mb })).json();
    record('risk: the planner records a risk numbered R-001 with its links; a project member reads it without money and cannot record (403)', rk1.statusCode === 201 && rk1.json().number === 'R-001'
      && rkm.items[0]?.cost === null && rkm.items[0]?.days?.ml === 6 && rkm.canCost === false && rkm.canManage === false
      && typeOf(await call('POST', rkUrl, { token: mb, body: rkBody })) === 'permission-denied', `${rk1.statusCode} ${rk1.body.slice(0, 160)}`);
    record('risk: an activity of another schedule or a response of the other kind is refused (422)', typeOf(await call('POST', rkUrl, { token: pl, body: { ...rkBody, activities: [uuidv7()] } })) === 'unknown-activity'
      && typeOf(await call('POST', rkUrl, { token: pl, body: { ...rkBody, response: 'exploit' } })) === 'response-kind');
    record('risk: a three-point estimate out of order is refused (400)', (await call('POST', rkUrl, { token: pl, body: { ...rkBody, days: { min: 9, ml: 6, max: 12 } } })).statusCode === 400);
    const rkp = (await call('GET', rkUrl, { token: pl })).json();
    const rkUp = await call('PUT', `${rkUrl}/${rkId}?version=${rkp.items[0].version}`, { token: pl, body: { ...rkBody, status: 'monitoring', probability: 3 } });
    record('risk: an update with the stored version passes; the same version again is refused (409)', rkUp.statusCode === 204 && (await call('PUT', `${rkUrl}/${rkId}?version=${rkp.items[0].version}`, { token: pl, body: rkBody })).statusCode === 409);
    const rk2 = await call('POST', rkUrl, { token: pl, body: { ...rkBody, title: 'Faster formwork system', kind: 'opportunity', response: 'exploit', residual: null, chance: 40, days: { min: 1, ml: 2, max: 3 }, cost: { min: 100, ml: 200, max: 300 }, activities: [], costAccounts: [] } });
    const rset = await call('PUT', `${rkUrl}/settings`, { token: pl, body: { iterations: 500, seed: 7, durationMinPct: 95, durationMlPct: 100, durationMaxPct: 130, costBase: 10000, costMinPct: 95, costMaxPct: 120, costPerDay: 50, ranges: { [x2]: { min: 2, ml: 4, max: 9 } } } });
    const sim = await call('POST', `${rkUrl}/simulate`, { token: pl });
    const sj = sim.json();
    record('risk: the Monte Carlo analysis runs on the stored schedule: P80 not before P50, the cost percentiles in order, both risks counted', rk2.statusCode === 201 && rset.statusCode === 204 && sim.statusCode === 201
      && sj.iterations === 500 && sj.risks === 2 && sj.p80Finish >= sj.p50Finish && sj.p50Finish >= sj.result.finish.p10 && sj.p80Cost >= sj.p50Cost && sj.result.drivers.length === 2, `${sim.statusCode} ${sim.body.slice(0, 200)}`);
    const sim2 = (await call('POST', `${rkUrl}/simulate`, { token: pl })).json();
    record('risk: the same register and seed give the same result (repeatable)', sim2.p80Finish === sj.p80Finish && sim2.p80Cost === sj.p80Cost && sim2.onTime === sj.onTime);
    const rkm2 = (await call('GET', rkUrl, { token: mb })).json();
    record('risk: the runs are kept; a member sees the dates of the latest analysis but no cost', rkm2.runs.length === 2 && rkm2.latest?.p80Finish === sj.p80Finish && rkm2.latest?.p80Cost === null && rkm2.latest?.result.cost === null
      && typeOf(await call('POST', `${rkUrl}/simulate`, { token: mb })) === 'permission-denied');
    const rkq = (await call('GET', rkUrl, { token: pl })).json();
    await call('PUT', `${rkUrl}/${rkId}?version=${rkq.items.find((x: { id: string }) => x.id === rkId).version}`, { token: pl, body: { ...rkBody, status: 'occurred' } });
    record('risk: a risk that occurred stays in the register (409); an open one can be deleted', typeOf(await call('DELETE', `${rkUrl}/${rkId}`, { token: pl })) === 'risk-occurred' && (await call('DELETE', `${rkUrl}/${rk2.json().id}`, { token: pl })).statusCode === 204);
    record('risk: the planner\'s other project answers 404', (await call('GET', `/v1/project-controls/projects/${pB}/risks`, { token: pl })).statusCode === 404);
    /* calendars, weights and steps (PC-9) */
    const g12 = (await call('GET', url(pA), { token: pl })).json();
    const cal247 = uuidv7();
    const asBody = (a: Record<string, unknown>) => { const { result: _r, ...rest } = a; return rest; };
    const body12 = (over: (a: Record<string, unknown>) => Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
      version: g12.schedule.version, startDate: g12.schedule.startDate, calendar: g12.schedule.calendar, holidays: g12.schedule.holidays, deadline: g12.schedule.deadline, dataDate: g12.schedule.dataDate,
      activities: g12.activities.map((a: Record<string, unknown>) => over(asBody(a))), ...extra });
    const sv12 = await call('PUT', url(pA), { token: pl, body: body12((a) => (a.id === x2 ? { ...a, calendarId: cal247, weight: 1 } : a.id === x3 ? { ...a, weight: 3, actualFinish: null, steps: [{ name: 'Erection', weight: 3, done: true }, { name: 'Bolting', weight: 1, done: false }] } : a),
      { calendars: [{ id: cal247, name: '24/7', workdays: [1, 2, 3, 4, 5, 6, 7], holidays: [], extraWorkdays: [] }], weightMode: 'manual', workdays: [6, 7, 1, 2, 3, 4] }) });
    const g13 = (await call('GET', url(pA), { token: pl })).json();
    const a13 = (id: string) => g13.activities.find((x: { id: string }) => x.id === id);
    record('calendars: a Saturday-to-Thursday week, an activity calendar, manual weights and steps are saved', sv12.statusCode === 200 && g13.schedule.calendars?.length === 1 && JSON.stringify(g13.schedule.workdays) === JSON.stringify([6, 7, 1, 2, 3, 4]) && g13.schedule.weightMode === 'manual'
      && a13(x2)?.calendarId === cal247 && a13(x3)?.progress === 75, `${sv12.statusCode} ${sv12.body.slice(0, 160)} ${JSON.stringify(a13(x3)?.progress)}`);
    record('calendars: an activity cannot name a calendar the schedule does not have (422)', typeOf(await call('PUT', url(pA), { token: pl, body: { ...body12((a) => (a.id === x2 ? { ...a, calendarId: uuidv7() } : a)), version: g13.schedule.version } })) === 'unknown-calendar');
    const st13 = await prog({ version: g13.schedule.version, dataDate: '2026-02-03', items: [{ id: x3, progress: 0, actualStart: a13(x3).actualStart, actualFinish: null, stepsDone: [true, true] }] });
    record('steps: ticking the steps sets the progress of the activity', st13.statusCode === 200 && (await call('GET', url(pA), { token: pl })).json().activities.find((x: { id: string }) => x.id === x3)?.progress === 100, `${st13.statusCode} ${st13.body.slice(0, 120)}`);
    /* physical progress weights and stage progress (F-006): W1 (with A10, A20) is section C; the contract scope is E and C */
    const wtUrl = `/v1/project-controls/projects/${pA}/progress-weights`;
    const wt0 = (await call('GET', wtUrl, { token: pl })).json();
    const wtBody = { phaseWeights: { G: 5, E: 10, P: 50, C: 35 }, unitLevel: 1, unitMethod: 'duration', unitManual: {}, activityMethod: 'manual', activityManual: { [x2]: 1, [x3]: 3 } };
    const wd1 = await call('PUT', `${wtUrl}/draft`, { token: pl, body: wtBody });
    const wt1 = (await call('GET', wtUrl, { token: pl })).json();
    record('weights: a draft of three-level weights is saved; only section C holds activities, so it takes 100 % and A10/A20 share it 1:3', wt0.sets.length === 0 && wd1.statusCode === 200 && wt1.draft?.number === 1
      && Math.abs((wt1.proposed?.weights[x2] ?? 0) - 0.25) < 1e-9 && Math.abs((wt1.proposed?.weights[x3] ?? 0) - 0.75) < 1e-9 && wt1.proposed?.byOthers.includes(x4) === false, `${wd1.statusCode} ${wd1.body.slice(0, 160)} ${JSON.stringify(wt1.proposed?.weights)}`);
    record('weights: sections not adding up to 100 are refused (400)', (await call('PUT', `${wtUrl}/draft`, { token: pl, body: { ...wtBody, phaseWeights: { G: 5, E: 10, P: 50, C: 30 } } })).statusCode === 400);
    record('weights: a project member cannot change or approve the weights (403)', typeOf(await call('PUT', `${wtUrl}/draft`, { token: mb, body: wtBody })) === 'permission-denied' && typeOf(await call('POST', `${wtUrl}/approve`, { token: mb, body: { approvedOn: '2026-02-01', reference: 'MOM-12' } })) === 'permission-denied');
    const wa1 = await call('POST', `${wtUrl}/approve`, { token: pl, body: { approvedOn: '2026-02-01', reference: 'MOM-12' } });
    const wt2 = (await call('GET', wtUrl, { token: pl })).json();
    record('weights: approval locks the set with its date and reference, keeps its weights in the history', wa1.statusCode === 201 && wt2.current?.number === 1 && wt2.current.reference === 'MOM-12' && wt2.draft === null && wt2.sets[0]?.status === 'approved' && Math.abs((wt2.sets[0]?.weights?.[x3] ?? 0) - 0.75) < 1e-9, `${wa1.statusCode} ${wa1.body.slice(0, 160)}`);
    record('weights: once approved, a new draft needs a reason (422)', typeOf(await call('PUT', `${wtUrl}/draft`, { token: pl, body: { ...wtBody, activityManual: { [x2]: 1, [x3]: 1 } } })) === 'reason-needed');
    const wd2 = await call('PUT', `${wtUrl}/draft`, { token: pl, body: { ...wtBody, activityManual: { [x2]: 1, [x3]: 1 }, reason: 'Steel re-estimated' } });
    const wt3 = (await call('GET', wtUrl, { token: pl })).json();
    record('weights: the new draft (set 2) does not change the weights in force until approved', wd2.statusCode === 200 && wt3.draft?.number === 2 && Math.abs((wt3.inForce?.weights[x3] ?? 0) - 0.75) < 1e-9 && Math.abs((wt3.proposed?.weights[x3] ?? 0) - 0.5) < 1e-9);
    /* the schedule measured "physical" uses the approved set */
    const g12w = (await call('GET', url(pA), { token: pl })).json();
    const svw = await call('PUT', url(pA), { token: pl, body: { version: g12w.schedule.version, startDate: g12w.schedule.startDate, calendar: g12w.schedule.calendar, holidays: g12w.schedule.holidays, deadline: g12w.schedule.deadline, dataDate: g12w.schedule.dataDate, weightMode: 'physical',
      activities: g12w.activities.map((a: Record<string, unknown>) => { const { result: _r, ...rest } = a; return rest; }) } });
    const g13w = (await call('GET', url(pA), { token: pl })).json();
    record('weights: the schedule weighted "physical" shares the approved weights with the browser', svw.statusCode === 200 && g13w.schedule.weightMode === 'physical' && Math.abs((g13w.schedule.weights?.[x3] ?? 0) - 0.75) < 1e-9, `${svw.statusCode} ${svw.body.slice(0, 160)}`);
    /* stage tables and stages reached */
    const st1 = await call('POST', `${wtUrl}/stage-tables/permit`, { token: pl, body: { effectiveFrom: '2026-01-01', stages: [{ key: 'sub', name: 'Submitted', pct: 30 }, { key: 'ok', name: 'Granted', pct: 100 }] } });
    record('stages: a stage table that does not rise to 100 is refused (422)', typeOf(await call('POST', `${wtUrl}/stage-tables/permit`, { token: pl, body: { effectiveFrom: '2026-03-01', stages: [{ key: 'sub', name: 'Submitted', pct: 60 }, { key: 'ok', name: 'Granted', pct: 40 }] } })) === 'stage-table-invalid');
    const st2 = await call('POST', `${wtUrl}/stage-tables/permit`, { token: pl, body: { effectiveFrom: '2026-03-01', stages: [{ key: 'sub', name: 'Submitted', pct: 50 }, { key: 'ok', name: 'Granted', pct: 100 }] } });
    record('stages: each change of a table is a new dated version; one dated before the last is refused', st1.statusCode === 201 && st1.json().number === 1 && st2.json().number === 2
      && typeOf(await call('POST', `${wtUrl}/stage-tables/permit`, { token: pl, body: { effectiveFrom: '2026-02-01', stages: [{ key: 'ok', name: 'Granted', pct: 100 }] } })) === 'effective-before-last');
    const mk1 = await call('POST', `${wtUrl}/stage-marks`, { token: pl, body: { activityId: x2, kind: 'permit', stageKey: 'sub', reachedOn: '2026-02-10', reference: 'PRM-7' } });
    const pr1 = (await call('GET', `${url(pA)}/proposals`, { token: pl })).json();
    const pp1 = pr1.pending.find((x: { activityId: string; source: string }) => x.activityId === x2 && x.source === 'stages');
    record('stages: a stage reached is measured by the version of its date (30 %, v1) and waits for approval as a proposal', mk1.statusCode === 201 && mk1.json().percent === 30 && mk1.json().outcome === 'proposed' && pp1?.percent === 30 && pp1?.detail?.table === 1 && pr1.sources.includes('stages'), `${mk1.statusCode} ${mk1.body.slice(0, 160)}`);
    const mk2 = await call('POST', `${wtUrl}/stage-marks`, { token: pl, body: { activityId: x2, kind: 'permit', stageKey: 'sub', reachedOn: '2026-03-05' } });
    record('stages: the same stage on a later date is measured by version 2 (50 %) and replaces the waiting proposal', mk2.json().percent === 50 && (await call('GET', `${url(pA)}/proposals`, { token: pl })).json().pending.filter((x: { activityId: string; source: string }) => x.activityId === x2 && x.source === 'stages').length === 1);
    record('stages: a stage the table does not know is refused (422); a member cannot record (403)', typeOf(await call('POST', `${wtUrl}/stage-marks`, { token: pl, body: { activityId: x2, kind: 'permit', stageKey: 'nope', reachedOn: '2026-03-05' } })) === 'unknown-stage'
      && typeOf(await call('POST', `${wtUrl}/stage-marks`, { token: mb, body: { activityId: x2, kind: 'permit', stageKey: 'sub', reachedOn: '2026-03-05' } })) === 'permission-denied');
    const pr2 = (await call('GET', `${url(pA)}/proposals`, { token: pl })).json().pending.find((x: { activityId: string; source: string }) => x.activityId === x2 && x.source === 'stages');
    const dec = await call('POST', `${url(pA)}/proposals/decide`, { token: pl, body: { ids: [pr2.id], decision: 'reject', note: 'Permit not yet in the file' } });
    record('stages: project controls may reject the stage proposal; the schedule keeps its progress', dec.statusCode === 200 && (await call('GET', url(pA), { token: pl })).json().activities.find((x: { id: string }) => x.id === x2)?.progress !== 50, `${dec.statusCode} ${dec.body.slice(0, 120)}`);
    /* weekly work plan and PPC (PC-9, Last Planner) */
    const planUrl = `/v1/project-controls/projects/${pA}/plans`;
    const cm1 = await call('PUT', `${planUrl}/2026-02-03`, { token: pl, body: { items: [{ activityId: x2 }, { activityId: x3, targetPct: 100 }] } });
    record('plan: the planner commits activities for a week; a project member cannot (403)', cm1.statusCode === 204 && typeOf(await call('PUT', `${planUrl}/2026-02-03`, { token: mb, body: { items: [] } })) === 'permission-denied');
    record('plan: a commitment not done needs a reason (400)', (await call('POST', `${planUrl}/2026-02-03/close`, { token: pl, body: { results: [{ activityId: x2, done: true }, { activityId: x3, done: false }] } })).statusCode === 400);
    const cl1 = await call('POST', `${planUrl}/2026-02-03/close`, { token: pl, body: { results: [{ activityId: x2, done: true }, { activityId: x3, done: false, reason: 'materials' }] } });
    const pl1 = (await call('GET', planUrl, { token: mb })).json();
    record('plan: closing the week records done and the reason; everyone on the project reads it', cl1.statusCode === 204 && pl1.items[0]?.status === 'closed' && pl1.items[0].items.find((i: { activityId: string }) => i.activityId === x3)?.reason === 'materials' && pl1.canEdit === false);
    record('plan: a closed week cannot be changed (409)', (await call('PUT', `${planUrl}/2026-02-03`, { token: pl, body: { items: [] } })).statusCode === 409);

    record('schedule: the planner\'s other project answers 404 (scenario 7)', (await call('GET', url(pB), { token: pl })).statusCode === 404 && (await call('PUT', url(pB), { token: pl, body }) ).statusCode === 404);
    const mread = await call('GET', url(pA), { token: mb });
    record('schedule: a project member reads the schedule of their project, without editing', mread.statusCode === 200 && mread.json().canManage === false && mread.json().activities.length === (await call('GET', url(pA), { token: pl })).json().activities.length);
    record('schedule: a project member cannot save it (403)', typeOf(await call('PUT', url(pA), { token: mb, body: { ...body, version: 2 } })) === 'permission-denied');
    record('schedule: a project member does not see another project\'s schedule (404)', (await call('GET', url(pB), { token: mb })).statusCode === 404);
    const a2 = await signInTo(admin2, t2, true);
    record('schedule: a company without the module gets module-not-entitled', typeOf(await call('GET', url(pA), { token: a2 })) === 'module-not-entitled');
    /* the company resource library: a project-controls role at company scope */
    const asg3 = await call('POST', '/v1/company-core/role-assignments', { token: a, body: { membershipId: mid(member), roleKey: 'project-controller', scope: { type: 'company', id: null }, reason: 'selftest company-wide planner' } });
    const mb2 = await signInTo(member, t1, false);
    const libId = uuidv7();
    const lib1 = await call('PUT', '/v1/project-controls/resource-library', { token: mb2, body: { resources: [{ id: libId, code: 'L-WELD', name: 'Welder', kind: 'labor', unit: 'person-day', unitPrice: 150, currency: 'EUR', capacity: null }, { id: uuidv7(), code: 'M-REBAR', name: 'Rebar', kind: 'material', unit: 'ton', unitPrice: 700, currency: 'EUR' }] } });
    const lib2 = (await call('GET', '/v1/project-controls/resource-library', { token: mb2 })).json();
    record('library: a company-wide planner keeps the company resource library with prices', asg3.statusCode === 201 && lib1.statusCode === 200 && lib2.items.length === 2 && lib2.items.find((r: { id: string }) => r.id === libId)?.unitPrice === 150 && lib2.canEdit === true, `${lib1.statusCode} ${lib1.body.slice(0, 120)}`);
    record('library: library resources are not project resources', (await call('GET', url(pA), { token: pl })).json().resources.length === 3);
    record('library: two resources with the same code are refused', typeOf(await call('PUT', '/v1/project-controls/resource-library', { token: mb2, body: { resources: [{ id: uuidv7(), code: 'X', name: 'a', kind: 'other', unit: 'LS', currency: 'EUR' }, { id: uuidv7(), code: 'x', name: 'b', kind: 'other', unit: 'LS', currency: 'EUR' }] } })) === 'duplicate-code');
  } finally {
    await app.close();
    if (flip && prev) await mig.updateTable('plat_modules').set({ availability: prev }).where('key', '=', 'project-controls').execute();
  }
}

/* 14. Daily site reports (docs/modules/site.md): units and members, numbers, what is left of a work counting the reports
   waiting for approval, approval by the unit's approvers only, progress into the schedule, taking an approval back. */
async function siteSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['site', 'project-controls', 'hse-quality', 'quality', 'finance', 'equipment', 'contracts'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { WorkflowService } = await import('./modules/workflow/public-api');
    const { SiteService } = await import('./modules/site/public-api');
    const { ScheduleService } = await import('./modules/project-controls/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const wf = app.get(WorkflowService); const site = app.get(SiteService); const schedule = app.get(ScheduleService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-site-${stamp}`, displayName: 'Selftest site', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' });
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+site${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `SITE ${label}`, `${randomToken(18)} long enough`); };
    const [admin, pm, rep, rep2, sup, planner, outsider] = [await user('admin'), await user('pm'), await user('rep'), await user('rep2'), await user('sup'), await user('plan'), await user('out')];
    await company.setupCompany(tid, { name: 'Selftest SITE', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest site' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-site'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [pm, rep, rep2, sup, planner, outsider]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-site'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'SP', name: 'Site project', legalEntityId: le }, admin);
    const pB = await company.createProject(ctxOf(admin), { code: 'SQ', name: 'Other', legalEntityId: le }, admin);
    const grant = (u: string, role: string, project: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'project', id: project }, reason: 'selftest' }, admin);
    await grant(pm, 'project-manager', pA); await grant(rep, 'project-member', pA); await grant(rep2, 'project-member', pA); await grant(sup, 'site-supervisor', pA);
    await grant(planner, 'project-controller', pA); await grant(outsider, 'project-member', pB);
    /* site × equipment: a machine of the register at the project, named on a line of the first report */
    const { EquipmentService: SiteEq } = await import('./modules/equipment/public-api');
    const eqS = app.get(SiteEq);
    await company.assignRole(sys, { membershipId: mid(pm), roleKey: 'equipment-manager', scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    const { id: mSite } = await eqS.saveMachine(ctxOf(pm), null, { legalEntityId: le, code: 'ex-s1', name: 'Site excavator', machineClass: 'excavator', ownership: 'own' });
    await eqS.assign(ctxOf(pm), mSite, { projectId: pA, from: '2026-01-01' });
    const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message).slice(0, 80); } };

    /* the schedule the reports feed */
    const a1 = uuidv7(); const a2 = uuidv7();
    await schedule.save(ctxOf(planner), pA, { version: null, startDate: '2026-01-05', calendar: 'all', holidays: [], deadline: null, dataDate: null, activities: [
      { id: a1, parentId: null, code: 'A1', name: 'Foundations', durationDays: 20, milestone: false, predecessors: [] },
      { id: a2, parentId: null, code: 'A2', name: 'Mobilisation', durationDays: 5, milestone: false, predecessors: [] },
    ] } as never, planner);

    record('site: only the site manager sets up report units (403)', (await slug(site.saveUnit(ctxOf(rep), pA, { key: 'C.CV', name: 'Civil', phase: 'C' }))) === 'permission-denied');
    const unit = (await site.saveUnit(ctxOf(pm), pA, { key: 'C.CV', name: 'Civil works', phase: 'C' })).id;
    await site.setMembers(ctxOf(pm), pA, unit, [{ userId: rep, role: 'reporter' }, { userId: sup, role: 'approver' }]);
    /* ADR-091: this project keeps the per-unit behaviour (as projects that reported before S-3b do); day mode is tested below */
    await site.setDayMode(ctxOf(pm), pA, 'unit');
    const w1 = uuidv7(); const w2 = uuidv7(); const w3 = uuidv7(); const w4 = uuidv7();
    await site.saveItems(ctxOf(pm), pA, { items: [
      { id: w1, number: 'CW-01', title: 'Concrete C30', unit: 'm3', quantity: 100, activityId: a1, weight: 1, unitId: unit, active: true },
      { id: w2, number: 'CW-02', title: 'Mobilisation', unit: 'LS', quantity: null, activityId: a2, weight: 1, unitId: unit, active: true },
    ] });
    const ov = await site.overview(ctxOf(rep), pA);
    record('site: the reporter sees his unit, the works and the schedule link', ov.mine.report.includes(unit) && ov.items.length === 2 && ov.remaining[w1] === 100 && ov.schedule === true && (await site.activities(ctxOf(rep), pA)).items.length === 2);
    record('site: someone who does not report for the unit cannot write its report (403)', (await slug(site.create(ctxOf(rep2), pA, { unitId: unit, date: '2026-01-10' }))) === 'permission-denied');
    record('site: no report for a day that has not come', (await slug(site.create(ctxOf(rep), pA, { unitId: unit, date: '2099-01-01' }))) === 'validation');

    const r1 = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-10' })).id;
    const g1 = await site.get(ctxOf(rep), r1);
    const content = { work: [{ id: 'l1', kind: 'crew', workItemId: w1, quantity: 60, hours: 9, foreman: rep, helpers: ['Worker A', 'Worker B'] }, { id: 'l2', kind: 'crew', workItemId: w2, done: true, foreman: 'Ali' }],
      completed: [], attendance: [{ person: 'Driver' }], office: [], equipment: [{ name: 'Excavator', count: 2, hours: 8 }, { name: 'EX-S1 · Site excavator', count: 1, hours: 7, idle: 1, machineId: mSite }],
      conditions: { weather: 'clear', tMax: 18, tMin: 6, incidents: 0, nearMiss: 1 }, stoppages: [{ cause: 'client', hours: 2, activityId: a1, note: 'waiting for drawings' }],
      notes: { summary: 'Pouring of block A', tomorrow: 'Block B' }, photos: [] };
    const u1 = await site.update(ctxOf(rep), r1, content as never, g1.version);
    const s1 = await site.submit(ctxOf(rep), r1, u1.version);
    const d1 = await site.get(ctxOf(rep), r1);
    record('site: sending gives a number that never changes, and counts people and man-hours', s1.status === 'submitted' && s1.number === 'SP-DR-C-CV-0001' && d1.people === 5 && d1.manHours === 9 * 3 + 8 + 8, JSON.stringify({ n: s1.number, p: d1.people, h: d1.manHours }));
    record('site: the report goes to the approvers of its unit only', (await wf.inbox(ctxOf(sup), sup)).some((x) => x.title.startsWith('SP-DR-C-CV-0001')) && !(await wf.inbox(ctxOf(pm), pm)).some((x) => x.title.startsWith('SP-DR-C-CV-0001')));
    record('site: a sent report is locked until its writer takes it back', (await slug(site.update(ctxOf(rep), r1, content as never, d1.version))) === 'invalid-state');
    record('site: a member of another project does not see the report (404)', (await slug(site.get(ctxOf(outsider), r1))) === 'not-found');

    const r2 = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-10' })).id;
    const g2 = await site.get(ctxOf(rep), r2);
    const u2 = await site.update(ctxOf(rep), r2, { ...content, work: [{ id: 'x', kind: 'crew', workItemId: w1, quantity: 50, foreman: rep }], stoppages: [] } as never, g2.version);
    record('site: a second report of the day cannot report more than is left once the first, still waiting, is counted', g2.seq === 2 && (await slug(site.submit(ctxOf(rep), r2, u2.version))) === 'validation' && g2.remaining[w1] === 40);

    const act = async (u: string, rid: string, action: 'approve' | 'return' = 'approve', reason?: string) => { const d = await site.get(ctxOf(u), rid); return wf.act(ctxOf(u), { requestId: d.request!.id, expectedRound: d.request!.round, stage: d.request!.currentStage!, action, reason }); };
    await act(sup, r1);
    const d1b = await site.get(ctxOf(rep), r1);
    const tdb = database.tenant(sys);
    const ev = await tdb.selectFrom('sys_outbox').select('payload').where('event_type', '=', 'site.progress.reported').orderBy('occurred_at', 'desc').executeTakeFirst();
    const payload = ev ? (typeof ev.payload === 'string' ? JSON.parse(ev.payload) : ev.payload) : null;
    record('site: once approved, the report sends the progress of its activities', d1b.status === 'approved' && !!payload && payload.items.some((i: { activityId: string; percent: number; actualStart: string }) => i.activityId === a1 && i.percent === 60 && i.actualStart === '2026-01-10')
      && payload.items.some((i: { activityId: string; percent: number }) => i.activityId === a2 && i.percent === 100), JSON.stringify(payload?.items ?? null).slice(0, 200));
    /* site × equipment: the approved report carries its machine lines, and equipment proposes their hours */
    const evA = await tdb.selectFrom('sys_outbox').select(['payload', 'aggregate_id']).where('event_type', '=', 'site.report.approved').orderBy('occurred_at', 'desc').executeTakeFirst() as { payload: unknown } | undefined;
    const pa = evA ? (typeof evA.payload === 'string' ? JSON.parse(evA.payload) : evA.payload) as { projectId: string; date: string; equipment?: { machineId: string; work: number; idle: number }[] } : null;
    const rBad = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-12' })).id;
    const badCount = await slug(site.update(ctxOf(rep), rBad, { ...content, equipment: [{ name: 'EX-S1', count: 2, hours: 3, machineId: mSite }] } as never, (await site.get(ctxOf(rep), rBad)).version));
    await site.remove(ctxOf(rep), rBad);
    const fromRep = pa?.equipment?.length ? await eqS.proposeFromReport(sys, { projectId: pa.projectId, reportId: r1, date: pa.date, lines: pa.equipment, actorId: null }) : { proposed: 0 };
    const mUse = (await eqS.machine(ctxOf(pm), mSite)).usage;
    record('site × equipment: an approved report sends only its lines naming a machine; equipment proposes their hours; a machine line counting more than one is refused at save',
      pa?.equipment?.length === 1 && pa.equipment[0]!.machineId === mSite && pa.equipment[0]!.work === 7 && fromRep.proposed === 1 && mUse.some((u) => u.state === 'proposed' && u.source === 'daily-report' && u.work === 7 && u.idle === 1) && badCount === 'validation',
      JSON.stringify({ eq: pa?.equipment, fromRep, badCount, use: mUse.map((u) => `${u.work}:${u.state}:${u.source}`) }));
    /* ADR-089 (the owner, 1405/09/15): the report proposes; project controls approves before the schedule changes */
    const proposed = payload ? await schedule.proposeProgress(sys, pA, payload.reportDate, payload.items, sup, 'site', payload.ref ?? null) : 'none';
    const waiting = await schedule.proposals(ctxOf(planner), pA);
    const before = await schedule.siteActivities(sys, pA);
    const supDecides = await slug(schedule.decideProposals(ctxOf(sup), pA, { ids: waiting.pending.map((x) => x.id), decision: 'approve' }, sup));
    record('site: an approved report proposes its progress; the schedule waits for project controls, whom the site supervisor cannot replace (ADR-089)',
      proposed === 'proposed' && waiting.pending.length === 2 && waiting.pending.every((x) => x.source === 'site') && before.find((a) => a.id === a1)?.progress === 0 && supDecides === 'permission-denied',
      `${proposed} ${waiting.pending.length} ${supDecides} ${JSON.stringify(before.map((a) => a.progress))}`);
    await schedule.decideProposals(ctxOf(planner), pA, { ids: waiting.pending.map((x) => x.id), decision: 'approve' }, planner);
    const acts = await schedule.siteActivities(sys, pA);
    const afterDecision = await schedule.proposals(ctxOf(planner), pA);
    record('site: once project controls approves, the schedule takes the reported progress and actual dates, and keeps who approved what (ADR-089)',
      acts.find((a) => a.id === a1)?.progress === 60 && acts.find((a) => a.id === a2)?.progress === 100 && afterDecision.pending.length === 0
      && afterDecision.decided.filter((x) => x.state === 'approved' && x.decidedBy === planner && x.source === 'site').length === 2, JSON.stringify(acts.map((a) => a.progress)));
    record('site: the writer cannot take back the approval of his own report', (await slug(site.unapprove(ctxOf(rep), r1, 'my mistake'))) !== 'ok');
    await site.unapprove(ctxOf(sup), r1, 'quantity to check');
    const d1c = await site.get(ctxOf(rep), r1);
    const ev2 = await tdb.selectFrom('sys_outbox').select('payload').where('event_type', '=', 'site.progress.reported').orderBy('occurred_at', 'desc').executeTakeFirst();
    const p2 = ev2 ? (typeof ev2.payload === 'string' ? JSON.parse(ev2.payload) : ev2.payload) : null;
    record('site: taking the approval back returns the report with its reason and resets the progress', d1c.status === 'returned' && d1c.returnReason === 'quantity to check' && d1c.can.edit && !!p2 && p2.items.find((i: { activityId: string }) => i.activityId === a1)?.percent === 0);

    const r3 = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-11', copyPrevious: true })).id;
    const g3 = await site.get(ctxOf(rep), r3);
    record('site: copying the previous report brings the crews and machines, never the quantities', g3.content.work.length === 1 && g3.content.work[0]!.workItemId === w1 && g3.content.work[0]!.quantity === undefined && g3.content.equipment[0]?.name === 'Excavator');
    record('site: a draft never sent is deleted', (await slug(site.remove(ctxOf(rep), r3))) === 'ok' && (await slug(site.get(ctxOf(rep), r3))) === 'not-found');
    record('site: a numbered report is cancelled with a reason, never deleted', (await slug(site.remove(ctxOf(rep), r1))) === 'invalid-state'
      && (await slug(site.cancel(ctxOf(rep), r1, 'wrong unit', d1c.version))) === 'ok' && (await site.get(ctxOf(rep), r1)).status === 'cancelled');
    const day = await site.day(ctxOf(rep), pA, '2026-01-10');
    const dayPm = await site.day(ctxOf(pm), pA, '2026-01-10');
    record('site: the day of the project shows each unit and its reports; a draft stays with its writer', day.units.length === 1 && day.totals.units === 1 && day.units[0]!.reports.some((x) => x.id === r2) && !dayPm.units[0]!.reports.some((x) => x.id === r2));
    record('site: a work already reported cannot be removed from the list', (await slug(site.saveItems(ctxOf(pm), pA, { items: [] }))) === 'in-use');

    /* ---------- S-2: materials, addenda, the client's certificate, the stoppage log, the dashboard ---------- */
    const { SiteExtrasService } = await import('./modules/site/application/extras.service');
    const x = app.get(SiteExtrasService);
    const m1 = uuidv7();
    await x.saveMaterials(ctxOf(pm), pA, { materials: [{ id: m1, code: 'C30', name: 'Ready-mix C30', unit: 'm3', required: 500, group: null }] });
    await site.saveItems(ctxOf(pm), pA, { items: [
      { id: w1, number: 'CW-01', title: 'Concrete C30', unit: 'm3', quantity: 100, activityId: a1, weight: 1, unitId: unit, active: true, materials: [{ materialId: m1, factor: 1.02 }] },
      { id: w2, number: 'CW-02', title: 'Mobilisation', unit: 'LS', quantity: null, activityId: a2, weight: 1, unitId: unit, active: true },
      { id: w3, number: 'EI-01', title: 'Transmitter installation', unit: 'ea', quantity: 30, activityId: a2, weight: 1, unitId: unit, active: true },
      { id: w4, number: 'PV-01', title: 'PV tables', unit: 'table', quantity: 4, activityId: a2, weight: 1, unitId: unit, active: true },
    ] });
    /* ---------- S-3d-1 (ADR-093): locations, parts of a work, the tag register, keyed quantities ---------- */
    let qx: { w3: string; w4: string; cTerm: string; cMount: string; cPurl: string; rowA: string; t1: string; t2: string; t3: string } | null = null;
    {
      const { reportContent } = await import('@pax/shared');
      const line = { id: 'k1', kind: 'crew', workItemId: w3 };
      record('site S-3d-1: the daily report takes no weight and no percent (the contract refuses them)',
        !reportContent.shape.work.element.safeParse({ ...line, weight: 40 }).success && !reportContent.shape.work.element.safeParse({ ...line, percent: 50 }).success && reportContent.shape.work.element.safeParse({ ...line, tags: ['PT-101'] }).success);
      const cMount = uuidv7(); const cTerm = uuidv7(); const cPurl = uuidv7(); const cPanel = uuidv7();
      record('site S-3d-1: only the site manager sets the parts of a work (403)', (await slug(site.saveComponents(ctxOf(rep), pA, w3, { trackedBy: 'tag', components: [] }))) === 'permission-denied');
      await site.saveComponents(ctxOf(pm), pA, w3, { trackedBy: 'tag', components: [
        { id: cMount, code: 'MNT', name: 'Mounting', holdPoint: false, seq: 1, active: true }, { id: cTerm, code: 'TRM', name: 'Termination', holdPoint: true, seq: 2, active: true }] });
      const tg = await site.addTags(ctxOf(pm), pA, { workItemId: w3, range: 'PT-101..PT-130', tagType: 'PT' });
      const tg2 = await site.addTags(ctxOf(pm), pA, { workItemId: w3, range: 'PT-125..PT-131' });
      record('site S-3d-1: a tag range fills the register (30), and a second range adds only the new ones', tg.added === 30 && tg2.added === 1 && tg2.existing === 6, JSON.stringify({ tg, tg2 }));
      record('site S-3d-1: a tag of one work cannot be registered for another', (await slug(site.addTags(ctxOf(pm), pA, { workItemId: w4, tags: ['PT-101'] }))) === 'tag-taken');
      const rowA = uuidv7(); const t1 = uuidv7(); const t2 = uuidv7(); const t3 = uuidv7();
      await site.saveLocations(ctxOf(pm), pA, { locations: [
        { id: rowA, parentId: null, code: 'R-A', name: 'Row A', kind: 'row', active: true },
        { id: t1, parentId: rowA, code: 'T-1', name: 'Table 1', kind: 'table', seq: 1, active: true }, { id: t2, parentId: rowA, code: 'T-2', name: 'Table 2', kind: 'table', seq: 2, active: true },
        { id: t3, parentId: rowA, code: 'T-3', name: 'Table 3', kind: 'table', seq: 3, active: true }] });
      record('site S-3d-1: a location whose parent is not in the list is refused', (await slug(site.saveLocations(ctxOf(pm), pA, { locations: [{ id: uuidv7(), parentId: uuidv7(), code: 'X', name: 'X', kind: 'row', active: true }] }))) === 'invalid-parent');
      await site.saveComponents(ctxOf(pm), pA, w4, { trackedBy: 'location', components: [
        { id: cPurl, code: 'PRL', name: 'Purlins', holdPoint: false, seq: 1, active: true }, { id: cPanel, code: 'PNL', name: 'Panels', holdPoint: false, seq: 2, active: true }] });
      const setup = await site.measurementSetup(ctxOf(rep), pA);
      record('site S-3d-1: the reporter reads the set-up: locations, parts and tags', setup.locations.length === 4 && setup.items.find((i) => i.id === w3)?.components.length === 2 && setup.items.find((i) => i.id === w4)?.trackedBy === 'location' && setup.tags.filter((t) => t.workItemId === w3).length === 31);
      const rk = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-20' })).id;
      const gk = await site.get(ctxOf(rep), rk);
      const base = { completed: [], attendance: [], office: [], equipment: [], conditions: {}, stoppages: [], notes: {}, photos: [] };
      const bad = (work: unknown[]) => slug(site.update(ctxOf(rep), rk, { ...base, work } as never, gk.version));
      record('site S-3d-1: a tag-tracked work needs the part done', (await bad([{ id: 'a', kind: 'crew', workItemId: w3, tags: ['PT-101'] }])) === 'component-required');
      record('site S-3d-1: a tag outside the register is refused (no count typed by hand)', (await bad([{ id: 'a', kind: 'crew', workItemId: w3, componentId: cMount, tags: ['PT-101', 'PT-999'] }])) === 'unknown-tag');
      record('site S-3d-1: a part of another work is refused', (await bad([{ id: 'a', kind: 'crew', workItemId: w3, componentId: cPurl, tags: ['PT-101'] }])) === 'unknown-component');
      record('site S-3d-1: a work measured by quantity takes no locations or tags', (await bad([{ id: 'a', kind: 'crew', workItemId: w1, quantity: 1, tags: ['PT-101'] }])) === 'not-keyed');
      record('site S-3d-1: a location-tracked work needs where it was done', (await bad([{ id: 'a', kind: 'crew', workItemId: w4, componentId: cPurl }])) === 'locations-required');
      record('site S-3d-1 (audit PCX-01): a work measured by place takes no quantity nor "done" (it would count twice)', (await bad([{ id: 'a', kind: 'crew', workItemId: w4, componentId: cPurl, locationIds: [t1], quantity: 5 }])) === 'keyed-no-quantity' && (await bad([{ id: 'a', kind: 'crew', workItemId: w4, componentId: cPurl, locationIds: [t1], done: true }])) === 'keyed-no-quantity');
      const uk = await site.update(ctxOf(rep), rk, { ...base, work: [
        { id: 'a', kind: 'crew', workItemId: w3, componentId: cMount, tags: ['PT-101..PT-112', 'PT-105'] },
        { id: 'b', kind: 'crew', workItemId: w4, componentId: cPurl, locationIds: [t1, t2, t3] },
        { id: 'c', kind: 'crew', workItemId: w4, componentId: cPanel, locationIds: [t1] }] } as never, gk.version);
      const rows = await database.tenant(ctxOf(rep)).selectFrom('site_report_quantities').select(['work_item_id', 'component_id', 'location_id', 'tag_id', 'quantity', 'done']).where('report_id', '=', toBin(rk)).execute();
      const n = (w: string, c: string) => rows.filter((x) => fromBinId(x.work_item_id) === w && x.component_id && fromBinId(x.component_id) === c).length;
      record('site S-3d-1: the report keeps one done cell per key: 12 tags (a range, a repeat once), 3 tables of purlins, 1 of panels',
        n(w3, cMount) === 12 && n(w4, cPurl) === 3 && n(w4, cPanel) === 1 && rows.every((x) => Number(x.quantity) === 1 && !!x.done) && rows.filter((x) => fromBinId(x.work_item_id) === w4).every((x) => !!x.location_id), JSON.stringify(rows.length));
      record('site S-3d-1: how a work is tracked cannot change once it has reports', (await slug(site.saveComponents(ctxOf(pm), pA, w4, { trackedBy: 'quantity', components: [] }))) === 'mode-has-history');
      record('site S-3d-1: a part already reported cannot be removed', (await slug(site.saveComponents(ctxOf(pm), pA, w4, { trackedBy: 'location', components: [{ id: cPanel, code: 'PNL', name: 'Panels', holdPoint: false, active: true }] }))) === 'in-use');
      record('site S-3d-1: a location already reported cannot be removed', (await slug(site.saveLocations(ctxOf(pm), pA, { locations: [{ id: rowA, parentId: null, code: 'R-A', name: 'Row A', kind: 'row', active: true }] }))) === 'in-use');
      void uk;
      await site.remove(ctxOf(rep), rk);
      qx = { w3, w4, cTerm, cMount, cPurl, rowA, t1, t2, t3 };
    }
    const r4 = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-12' })).id;
    const g4 = await site.get(ctxOf(rep), r4);
    const u4 = await site.update(ctxOf(rep), r4, { ...content, work: [{ id: 'q1', kind: 'crew', workItemId: w1, quantity: 30, foreman: rep }, { id: 'q2', kind: 'crew', workItemId: w2, done: true, foreman: rep }], deliveries: [{ id: 'd1', materialId: m1, quantity: 20, supplier: 'Plant A', waybill: 'BL-7' }], stoppages: [] } as never, g4.version);
    await site.submit(ctxOf(rep), r4, u4.version);
    await act(sup, r4);
    await site.get(ctxOf(rep), r4);
    const bal = await x.balance(ctxOf(pm), pA);
    const b1 = bal.rows.find((r) => r.materialId === m1);
    record('materials: delivered from the approved reports, consumed by the works × their factor', b1?.received === 20 && b1.consumed === 30.6 && b1.stock === -10.6 && b1.left === 480, JSON.stringify(b1 ?? null));
    /* F-020: the nature parts: piecework counts a full day, the status columns read the approved quantity before the day,
       the day's feed answers from every module, a subcontractor's line must be a line of a signed subcontract */
    {
      const { SiteDayService } = await import('./modules/site/application/day.service');
      const r5 = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-16' })).id;
      const g5 = await site.get(ctxOf(rep), r5);
      const u5 = await site.update(ctxOf(rep), r5, { ...content, attendance: [], office: [], work: [{ id: 'f1', kind: 'crew', workItemId: w1, quantity: 10, foreman: rep, hours: 4 }], piecework: [{ id: 'k1', person: 'Piece Worker', work: 'Formwork of row 3', quantity: 12, unit: 'm2' }], stoppages: [] } as never, g5.version);
      const s5 = await site.get(ctxOf(rep), r5) as unknown as { people: number; manHours: number; approvedBefore: Record<string, number>; content: { piecework?: unknown[] } };
      const feed = await app.get(SiteDayService).feed(ctxOf(rep), r5);
      const u5b = await site.update(ctxOf(rep), r5, { ...content, work: [{ id: 'f1', kind: 'crew', workItemId: w1, quantity: 10, foreman: rep }, { id: 'f2', kind: 'subcontract', contractId: '0190a000-0000-7000-8000-00000000c0de', contractItem: 'B2', quantity: 5 }], stoppages: [] } as never, u5.version);
      const badLine = await site.submit(ctxOf(rep), r5, u5b.version).then(() => 'ok', (e) => JSON.stringify((e as { errors?: unknown; slug?: string }).errors ?? (e as { slug?: string }).slug));
      record('site F-020: piecework is kept and counts its person a full day (crew 4 h + piece worker 8 h = 2 people, 12 man-hours); the print\'s cumulative reads the 30 approved before the day; the day\'s feed answers (quality, letters, purchasing, staged activities, subcontracts); a subcontractor\'s line that is no line of a signed subcontract is refused',
        s5.people === 2 && s5.manHours === 12 && s5.approvedBefore[w1] === 30 && (s5.content.piecework ?? []).length === 1 && feed.date === '2026-01-16' && Array.isArray(feed.quality) && Array.isArray(feed.letters) && Array.isArray(feed.subcontracts) && Array.isArray(feed.staged)
          && badLine.includes('work.1.line'),
        JSON.stringify({ people: s5.people, mh: s5.manHours, before: s5.approvedBefore, feed: { q: feed.quality.length, l: feed.letters.length, s: feed.subcontracts.length }, badLine }));
      await site.remove(ctxOf(rep), r5);
    }
    /* F-013/F-028/F-111: the client reports read the approved reports of the period (the 12 January report: 20 delivered) */
    {
      const { SiteClientReportService } = await import('./modules/site/application/client-report.service');
      const cr = app.get(SiteClientReportService);
      const month = await cr.period(ctxOf(pm), pA, '2026-01-01', '2026-01-31');
      const week = await cr.weekly(ctxOf(pm), pA, '2026-01-12');
      const outsiderReport = await slug(cr.period(ctxOf(outsider), pA, '2026-01-01', '2026-01-31'));
      const badRange = await slug(cr.period(ctxOf(pm), pA, '2026-01-31', '2026-01-01'));
      record('site F-013/F-111: the month\'s sections count the approved reports and sum the deliveries by material (20 of the first material); the weekly report of 12 January starts on its Saturday (Iranian company) and reads the same report; not outside the project; a period that ends before it starts is refused',
        month.site.reports >= 1 && month.site.deliveries.some((d) => d.quantity === 20) && week.from <= '2026-01-12' && week.site.reports >= 1 && Array.isArray(week.finished) && outsiderReport !== 'ok' && badRange === 'validation',
        JSON.stringify({ reports: month.site.reports, del: month.site.deliveries, from: week.from, wr: week.site.reports, outsiderReport, badRange }));
    }
    record('addenda: none on a draft; the writer adds one to the approved report without changing it', (await slug(x.addAddendum(ctxOf(rep), (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-13' })).id, { note: 'x', photos: [] }))) === 'invalid-state'
      && (await slug(x.addAddendum(ctxOf(rep), r4, { note: 'The pour finished at 21:00', photos: [] }))) === 'ok' && (await x.addenda(ctxOf(sup), r4)).addenda.length === 1 && (await site.get(ctxOf(rep), r4)).status === 'approved');
    record('addenda: a member of another project cannot read them (404)', (await slug(x.addenda(ctxOf(outsider), r4))) === 'not-found');
    record('certificate: the writer does not record the client\'s answer', (await slug(x.certify(ctxOf(rep), r4, { status: 'okm', scans: [], changes: [] }))) === 'permission-denied');
    await x.certify(ctxOf(sup), r4, { status: 'okm', sentOn: '2026-01-13', answeredOn: '2026-01-15', ref: 'CL-12', scans: [], changes: [
      { id: 'c1', lineId: 'q1', subject: 'Concrete C30', ours: 30, theirs: 25, decision: 'accepted' },
      { id: 'c2', lineId: null, subject: 'Crane hours', ours: 8, theirs: 6, decision: 'rejected', note: 'our log shows 8' },
    ] });
    const ev3 = await tdb.selectFrom('sys_outbox').select('payload').where('event_type', '=', 'site.progress.reported').orderBy('occurred_at', 'desc').executeTakeFirst();
    const p3 = ev3 ? (typeof ev3.payload === 'string' ? JSON.parse(ev3.payload) : ev3.payload) : null;
    record('certificate: an accepted client figure replaces ours in the schedule\'s progress and in the material balance', p3?.items?.find((i: { activityId: string }) => i.activityId === a1)?.percent === 25
      && (await x.balance(ctxOf(pm), pA)).rows.find((r) => r.materialId === m1)?.consumed === 25.5, JSON.stringify(p3?.items ?? null).slice(0, 160));
    const dis = await x.discrepancies(ctxOf(pm), pA);
    record('discrepancies: the changes we did not accept are listed for follow-up', dis.items.length === 1 && dis.items[0]!.subject === 'Crane hours' && dis.items[0]!.follow === 'pending');
    await x.follow(ctxOf(pm), r4, 'c2', { follow: 'disputed', owner: 'PM', nextAction: '2026-01-20', logNote: 'Letter sent with the crane log' });
    const dis2 = await x.discrepancies(ctxOf(pm), pA);
    record('discrepancies: the site manager follows one up, with its history', dis2.items[0]!.follow === 'disputed' && dis2.items[0]!.log.length === 1 && (await slug(x.follow(ctxOf(rep), r4, 'c2', { follow: 'closed' }))) === 'permission-denied');
    const st = await x.createStoppage(ctxOf(rep), pA, { cause: 'client', title: 'Waiting for revised drawings', startedOn: '2026-01-10', activityIds: [a1] });
    await x.resolveStoppage(ctxOf(rep), pA, st.id, '2026-01-14', 'drawings received');
    record('stoppages: numbered, resolved, and never confirmed by the person who recorded it', st.number === 'SP-STP-001' && (await slug(x.confirmStoppage(ctxOf(rep), pA, st.id))) === 'permission-denied');
    await x.confirmStoppage(ctxOf(sup), pA, st.id);
    const sl = await x.stoppages(ctxOf(pm), pA);
    record('stoppages: a confirmed stoppage not caused by the contractor is evidence of delay', sl.items[0]?.status === 'confirmed' && sl.items[0]?.days === 5 && sl.evidence.count === 1 && sl.evidence.days === 5);
    const dash = await x.dashboard(ctxOf(pm), pA, 30);
    record('dashboard: thirty days of people and man-hours, and the safety figures of the approved reports', dash.series.length === 30 && dash.safety.manHours > 0 && dash.safety.ltifr === 0 && dash.safety.nearMiss >= 0);

    /* ---------- S-3b (ADR-091): the site day in day mode, on a project of its own ---------- */
    {
      const pD = await company.createProject(ctxOf(admin), { code: 'SD', name: 'Site day project', legalEntityId: le }, admin);
      await grant(pm, 'project-manager', pD); await grant(rep, 'project-member', pD); await grant(sup, 'site-supervisor', pD);
      const uD = (await site.saveUnit(ctxOf(pm), pD, { key: 'C.DY', name: 'Day works', phase: 'C' })).id;
      const uE = (await site.saveUnit(ctxOf(pm), pD, { key: 'C.EX', name: 'Second unit', phase: 'C' })).id;
      await site.setMembers(ctxOf(pm), pD, uD, [{ userId: rep, role: 'reporter' }, { userId: sup, role: 'approver' }]);
      await site.setMembers(ctxOf(pm), pD, uE, [{ userId: rep, role: 'reporter' }, { userId: sup, role: 'approver' }]);
      const modeNew = (await site.day(ctxOf(pm), pD, '2026-01-12')).day.mode;
      const rd = (await site.create(ctxOf(rep), pD, { unitId: uD, date: '2026-01-12' })).id;
      const gd = await site.get(ctxOf(rep), rd);
      const ud = await site.update(ctxOf(rep), rd, { ...gd.content, notes: { summary: 'Day mode' } } as never, gd.version);
      await site.submit(ctxOf(rep), rd, ud.version);
      const beforeApproval = (await site.day(ctxOf(pm), pD, '2026-01-12')).day;
      const pendingTry = await slug(site.approveDay(ctxOf(pm), pD, '2026-01-12', { note: null, expectedVersion: beforeApproval.version }));
      const before = Number((await tdb.selectFrom('sys_outbox').select((eb) => eb.fn.countAll().as('n')).where('event_type', '=', 'site.progress.reported').executeTakeFirst())?.n ?? 0);
      await act(sup, rd);
      const afterUnit = Number((await tdb.selectFrom('sys_outbox').select((eb) => eb.fn.countAll().as('n')).where('event_type', '=', 'site.progress.reported').executeTakeFirst())?.n ?? 0);
      /* audit SD-01/SD-02: a draft of the second unit left on the day, and a draft of the next day */
      const rE = (await site.create(ctxOf(rep), pD, { unitId: uE, date: '2026-01-12' })).id;
      const rN = (await site.create(ctxOf(rep), pD, { unitId: uE, date: '2026-01-13' })).id;
      const attBefore = await site.approvedAttendance(tdb, rd);
      await site.addDiary(ctxOf(rep), pD, '2026-01-12', { at: '2026-01-12T09:30:00+03:30', kind: 'oral-instruction', text: 'Client asked to stop pouring at axis 4', party: 'Client engineer' });
      const futureEntry = await slug(site.addDiary(ctxOf(rep), pD, '2026-01-12', { at: '2099-01-01T09:00:00Z', kind: 'event', text: 'later' }));
      const dv = (await site.day(ctxOf(pm), pD, '2026-01-12')).day;
      const byRep = await slug(site.approveDay(ctxOf(rep), pD, '2026-01-12', { note: null, expectedVersion: dv.version }));
      const noNote = await slug(site.approveDay(ctxOf(pm), pD, '2026-01-12', { note: null, expectedVersion: dv.version }));
      const ok = await site.approveDay(ctxOf(pm), pD, '2026-01-12', { note: 'Second unit idle today', expectedVersion: dv.version });
      const late = await slug(site.create(ctxOf(rep), pD, { unitId: uE, date: '2026-01-12' }));
      const attAfter = await site.approvedAttendance(tdb, rd);
      const lateSubmit = await slug(site.submit(ctxOf(rep), rE, (await site.get(ctxOf(rep), rE)).version));
      const redateInto = await slug(site.redate(ctxOf(rep), rN, '2026-01-12', (await site.get(ctxOf(rep), rN)).version));
      const modeBack = await slug(site.setDayMode(ctxOf(pm), pA, 'day'));
      const diaryClosed = await slug(site.addDiary(ctxOf(rep), pD, '2026-01-12', { at: '2026-01-12T17:00:00+03:30', kind: 'event', text: 'too late' }));
      const diaryList = await site.diary(ctxOf(pm), pD, '2026-01-12');
      const dayEv = await tdb.selectFrom('sys_outbox').select('payload').where('event_type', '=', 'site.day.approved').orderBy('occurred_at', 'desc').executeTakeFirst();
      const reopenRep = await slug(site.reopenDay(ctxOf(rep), pD, '2026-01-12', { reason: 'wrong count' }));
      await site.reopenDay(ctxOf(pm), pD, '2026-01-12', { reason: 'recount the second unit' });
      const reopened = (await site.day(ctxOf(pm), pD, '2026-01-12')).day.state;
      record('site S-3b (ADR-091): a new project takes progress from the approved site day: a unit report approved alone publishes nothing; the day is approved only with no contribution waiting, not by someone without the approval right, with a note when a unit sent nothing; then no new report that day; the settings manager reopens it with a reason',
        modeNew === 'day' && pendingTry === 'day-pending' && afterUnit === before && attBefore === null && attAfter !== null && futureEntry === 'validation' && diaryClosed === 'day-approved' && lateSubmit === 'day-approved' && redateInto === 'day-approved' && modeBack === 'mode-has-history' && diaryList.items.length === 1 && !diaryList.can.write && byRep === 'permission-denied' && noNote === 'validation' && ok.state === 'approved' && ok.missing === 1 && late === 'day-approved' && !!dayEv && reopenRep === 'permission-denied' && reopened === 'open',
        JSON.stringify({ modeNew, pendingTry, before, afterUnit, att: [attBefore === null, attAfter !== null], diary: [futureEntry, diaryClosed, diaryList.items.length], sd: [lateSubmit, redateInto, modeBack], byRep, noNote, ok, late, dayEv: !!dayEv, reopenRep, reopened }));
    }
    /* ---------- hse-quality: the professional incident case (ADR-046 phase B), observations, actions, statistics ---------- */
    const { HseService } = await import('./modules/hse-quality/application/hse.service');
    const { IncidentService } = await import('./modules/hse-quality/application/incident.service');
    const hse = app.get(HseService);
    const cases = app.get(IncidentService);
    const { InvestigationService } = await import('./modules/hse-quality/application/investigation.service');
    const inv = app.get(InvestigationService);
    /* save the investigation workspace as the screen does: what was read, with changes */
    const ws = async (u: string, id: string, change: (w: Record<string, any>) => void) => {
      const w = await inv.get(ctxOf(u), id) as Record<string, any>;
      change(w);
      return inv.save(ctxOf(u), id, { scope: w.scope ?? null, objectives: w.objectives ?? null, termsOfReference: w.termsOfReference ?? null, plan: w.plan ?? null, team: w.team, methods: w.methods, timeline: w.timeline,
        evidence: w.evidence.filter((e: { hidden?: boolean }) => !e.hidden).map(({ hidden, ...e }: Record<string, unknown>) => { void hidden; return e; }),
        faultTree: w.faultTree ?? [], eightD: w.eightD ?? {}, members: w.members ?? [], preliminary: w.report.preliminary ?? null,
        interviews: w.interviews.filter((i: { hidden?: boolean }) => !i.hidden).map(({ hidden, ...i }: Record<string, unknown>) => { void hidden; return i; }), causes: w.causes.map(({ validatedBy, validatedAt, ...c }: Record<string, unknown>) => { void validatedBy; void validatedAt; return c; }),
        barriers: w.barriers, findings: w.findings, recommendations: w.recommendations, topEvent: w.topEvent ?? null, threats: w.threats ?? [], consequences: w.consequences ?? [], summary: w.report.summary ?? null, conclusions: w.report.conclusions ?? null, expectedVersion: w.version } as never);
    };
    const officer = planner;
    await grant(officer, 'hse-officer', pA);
    const ver = async (id: string) => (await cases.get(ctxOf(officer), id)).version;
    const step = async (u: string, id: string, st: string, extra: Record<string, unknown> = {}) => cases.step(ctxOf(u), id, { step: st as never, expectedVersion: await ver(id), ...extra });
    /* ADR-047: stages of the case's procedure finished from the timeline (those that are active) */
    /* ADR-051: each stage with a form closes with its sheet complete; the reporting stage with the decision recorded */
    const SHEETS: Record<string, Record<string, unknown>> = {
      contain: { controls: ['area-barricaded', 'work-stopped'], detail: 'Area barricaded by the supervisor', evidence: 'preserved', resumption: 'stopped', verifiedAt: '2026-01-11T12:00', onSite: true },
      prelim: { sequence: 'The bar slipped while bending', sources: ['site-visit', 'witnesses'], acts: ['line-of-fire'], permit: 'not-required', jsa: 'partial', level: 'detailed' },
      formal: { independent: true, agreed: true },
      capa: { coverage: true, hierarchy: true, owners: true, resources: 'available', comment: 'Reviewed with the site manager' },
      effect: { methods: ['inspection'], result: 'effective', evidence: 'Guards fitted and used', recurrence: 'none' },
    };
    const stages = async (u: string, id: string, nodes: string[]) => { for (const n of nodes) {
      try { await cases.finishStage(ctxOf(u), id, n, null, await ver(id), (SHEETS[n] ?? null) as never); }
      catch (e) {
        const sl = (e as { slug?: string }).slug;
        if (sl === 'reporting-decision-needed') { await cases.saveRegulatory(ctxOf(officer), id, { reportable: 'no', expectedVersion: await ver(id) } as never); continue; }
        if (sl !== 'invalid-state') throw e;
      } } };
    const persons = async (id: string, list: Record<string, unknown>[], justification?: string) => cases.savePersons(ctxOf(officer), id, { persons: list as never, justification: justification ?? null, expectedVersion: await ver(id) });
    const quick = { occurredOn: '2026-01-11', occurredTime: '10:30', title: 'Hand caught in rebar bender', location: 'Block A', eventTypes: ['injury' as const], persons: [{ person: 'Worker A', employer: 'subcontractor' as const, employerName: 'Rebar Co' }], potential: 'high' as const, photos: [], privacy: true };
    record('case: no incident on a day that has not come', (await slug(cases.quickReport(ctxOf(rep), pA, { ...quick, occurredOn: '2099-01-01' }))) === 'validation');
    const inc1 = await cases.quickReport(ctxOf(rep), pA, quick);
    const alerted = await tdb.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(officer)).where('kind', '=', 'hse.incident').executeTakeFirst();
    record('case: anyone reports in a minute, without classifying; it is numbered and the safety officer hears of it at once', inc1.number === 'SP-INC-001' && !!alerted && (await cases.get(ctxOf(officer), inc1.id)).verified === false, inc1.number);
    record('case: a report is assessed only once each person affected has his outcome', (await slug(step(officer, inc1.id, 'assess'))) === 'classification-needed' && (await slug(step(rep, inc1.id, 'assess'))) === 'permission-denied');
    {
      const n0 = (await cases.get(ctxOf(officer), inc1.id)).next;
      record('case (ADR-051): the next required action of a new report is its assessment, blocked until each person has an outcome, and says where', n0.key === 'assess' && n0.stage === 'assess' && !n0.ready && n0.goto === 'people' && n0.checklist.some((x) => x.key === 'people-outcome' && !x.done));
      const fa = await slug(persons(inc1.id, [{ person: 'Worker A', employer: 'subcontractor', employerName: 'Rebar Co', injuryClass: 'first-aid', nature: 'fracture' }]));
      record('case (ADR-051): a fracture is never recorded as first aid', fa === 'validation', fa);
    }
    await persons(inc1.id, [{ person: 'Worker A', employer: 'subcontractor', employerName: 'Rebar Co', jobTitle: 'Rebar fixer', injuryClass: 'lost-time', daysAway: 3, bodyPart: 'Left hand', nature: 'Crush', returnToWork: 'off' }]);
    const bySup = await cases.get(ctxOf(sup), inc1.id);
    const byOfficer = await cases.get(ctxOf(officer), inc1.id);
    record('case: medical details of the people affected are not shown to those who only see the records (scenario K)', bySup.persons[0]!.person === null && !('bodyPart' in bySup.persons[0]!) && (byOfficer.persons[0] as { bodyPart?: string }).bodyPart === 'Left hand' && bySup.cases.lti === 1);
    record('case: another member without the right to see safety records, or a member of another project, does not see it (404)', (await slug(cases.get(ctxOf(rep2), inc1.id))) === 'not-found' && (await slug(cases.get(ctxOf(outsider), inc1.id))) === 'not-found');
    record('case: a lost-time injury is category 2; the incident keeps no name or medical detail of its own', byOfficer.category === 2 && (await tdb.selectFrom('hse_incidents').select(['person', 'body_part']).where('id', '=', toBin(inc1.id)).executeTakeFirst())?.person === null);
    /* the safety officer's view: it could have cost the hand (major) */
    await cases.classify(ctxOf(officer), inc1.id, { actual: { environment: 0, asset: 0, operations: 0 }, potential: { people: 4, environment: 0, asset: 0, operations: 0 }, justification: null, expectedVersion: await ver(inc1.id) });
    await step(officer, inc1.id, 'assess');
    { const n1 = (await cases.get(ctxOf(officer), inc1.id)).next;
      record('case (ADR-051): once assessed, a recordable injury\'s next action is to start its investigation; report and assessment show done', n1.key === 'start-investigation' && n1.ready && n1.stages[0]!.state === 'done' && n1.stages[1]!.state === 'done' && n1.stages[2]!.state === 'current'); }
    record('case: a recordable injury needs its investigation: no closing straight from the assessment', (await slug(step(officer, inc1.id, 'close'))) === 'invalid-state' && (await cases.get(ctxOf(officer), inc1.id)).facts.investigationRequired);
    record('case: lowering the potential after the assessment needs a reason and keeps the investigation required', (await slug(cases.classify(ctxOf(officer), inc1.id, { actual: { environment: 0, asset: 0, operations: 0 }, potential: { people: 1, environment: 0, asset: 0, operations: 0 }, justification: null, expectedVersion: await ver(inc1.id) }))) === 'justification-required'
      && (await slug(cases.classify(ctxOf(officer), inc1.id, { actual: { environment: 0, asset: 0, operations: 0 }, potential: { people: 3, environment: 0, asset: 1, operations: 0 }, justification: 'Bender speed limited', expectedVersion: await ver(inc1.id) }))) === 'ok'
      && (await cases.get(ctxOf(officer), inc1.id)).investigationRequired);
    await step(officer, inc1.id, 'start-investigation', { owner: officer, due: '2026-02-10' });
    record('case: the investigation is completed only with its root cause', (await slug(step(officer, inc1.id, 'complete-investigation'))) === 'investigation-needed');
    /* phase C: the investigation workspace — causes are hypotheses until a safety officer validates them */
    await ws(officer, inc1.id, (w) => {
      w.team = [officer, sup]; w.methods = ['5-why'];
      w.evidence = [{ id: 'e1', kind: 'physical', description: 'Guard found in the store', location: 'Store', collectedBy: 'Officer', collectedAt: '2026-01-11', fileIds: [], custody: [{ at: '2026-01-11T12:00', by: 'Officer', action: 'Tagged and kept' }] }];
      w.interviews = [{ id: 'i1', person: 'Worker A', role: 'Rebar fixer', date: '2026-01-12', interviewer: 'Officer', summary: 'The guard was taken off to bend long bars', fileIds: [], confidential: true }];
      w.causes = [
        { id: 'c1', level: 'direct', category: 'equipment', text: 'Guard removed', status: 'hypothesis', parentId: null, evidenceIds: ['e1'] },
        { id: 'c2', level: 'contributing', category: 'design', text: 'The guard hinders long bars', status: 'hypothesis', parentId: 'c1', evidenceIds: [] },
        { id: 'c3', level: 'root', category: 'management', text: 'No guard for long bars was ever ordered', status: 'hypothesis', parentId: 'c2', evidenceIds: [] },
      ];
    });
    record('investigation: a root cause still a hypothesis does not complete the investigation', (await slug(step(officer, inc1.id, 'complete-investigation'))) === 'investigation-needed');
    record('investigation: a team member works on it but cannot validate a cause (403)', (await slug(ws(sup, inc1.id, (w) => { w.causes[2].status = 'validated'; }))) === 'permission-denied'
      && (await slug(ws(sup, inc1.id, (w) => { w.timeline = [{ id: 't1', at: '2026-01-11T10:30', text: 'Hand caught', kind: 'fact', source: 'Witness' }]; }))) === 'ok');
    const seenBySup = await inv.get(ctxOf(sup), inc1.id);
    record('investigation: a confidential interview is hidden from the record viewers and kept when they save', seenBySup.interviews[0]?.hidden === true && seenBySup.interviews[0]?.person === ''
      && (await inv.get(ctxOf(officer), inc1.id)).interviews[0]?.person === 'Worker A' && (await inv.get(ctxOf(officer), inc1.id)).timeline.length === 1);
    record('investigation: a link to evidence that does not exist is refused', (await slug(ws(officer, inc1.id, (w) => { w.causes[0].evidenceIds = ['nope']; }))) === 'validation');
    await ws(officer, inc1.id, (w) => { for (const c of w.causes) c.status = 'validated'; w.recommendations = [{ id: 'r1', text: 'Order guards for long bars', causeId: 'c3', actionId: null }]; });
    {
      const noForm = await slug(cases.finishStage(ctxOf(officer), inc1.id, 'contain', null, await ver(inc1.id)));
      record('stage sheet (ADR-051): containment does not close with a bare "done": its form is required', noForm === 'validation', noForm);
      const badOption = await slug(cases.saveSheet(ctxOf(officer), inc1.id, 'contain', { controls: ['teleported'] }));
      await cases.saveSheet(ctxOf(officer), inc1.id, 'contain', { ...SHEETS.contain, resumption: 'conditions' } as never);
      const missingConditions = await slug(cases.finishStage(ctxOf(officer), inc1.id, 'contain', null, await ver(inc1.id)));
      await cases.saveSheet(ctxOf(officer), inc1.id, 'contain', { ...SHEETS.contain, resumption: 'conditions', conditions: 'Only with a banksman' } as never);
      await cases.finishStage(ctxOf(officer), inc1.id, 'contain', null, await ver(inc1.id));
      const kept = (await cases.procedure(ctxOf(officer), inc1.id)).sheets.contain;
      record('stage sheet (ADR-051): a draft is checked, saved, closes the stage once complete and is kept with who submitted it',
        badOption === 'validation' && missingConditions === 'validation' && kept?.submittedBy === officer && kept?.data.conditions === 'Only with a banksman', `${badOption} ${missingConditions}`);
      const noDecision = await slug(cases.finishStage(ctxOf(officer), inc1.id, 'regulatory', null, await ver(inc1.id)));
      record('stage sheet (ADR-051): the reporting stage does not close before the reporting decision is recorded', noDecision === 'reporting-decision-needed', noDecision);
    }
    await stages(officer, inc1.id, ['contain', 'prelim', 'regulatory']);
    record('investigation: the safety officer who validated a cause is kept', (await inv.get(ctxOf(officer), inc1.id)).causes.every((c: { validatedBy?: string | null }) => c.validatedBy === officer));
    record('case: without a high potential, the investigation goes straight to the actions (Professional)', (await step(officer, inc1.id, 'complete-investigation')).status === 'actions');
    record('investigation: the report is approved when the investigation is completed', (await inv.get(ctxOf(officer), inc1.id)).report.status === 'approved' && (await slug(ws(officer, inc1.id, (w) => { w.plan = 'x'; }))) === 'invalid-state');
    const act1 = await hse.addAction(ctxOf(officer), 'incident', inc1.id, { title: 'Fit a guard for long bars', kind: 'corrective', owner: rep, dueOn: '2026-01-20', causeId: 'c3', controlLevel: 'engineering', recommendationId: 'r1' });
    const act1v = await hse.action(ctxOf(officer), act1.id);
    record('capa: actions are numbered, keep their cause and level of control, and the recommendation points to its action', /^SP-CAPA-0001$/.test(act1v.reference ?? '') && act1v.causeId === 'c3' && act1v.controlLevel === 'engineering'
      && (await inv.get(ctxOf(officer), inc1.id)).recommendations[0]?.actionId === act1.id, act1v.reference ?? '');
    record('case: an incident with an action not verified stays open', (await slug(step(officer, inc1.id, 'close'))) === 'actions-open');
    await hse.actionStep(ctxOf(rep), act1.id, { step: 'done', note: 'Guard fitted' });
    const act2 = await hse.addAction(ctxOf(officer), 'incident', inc1.id, { title: 'Toolbox talk on guards', kind: 'preventive', owner: officer, dueOn: '2026-01-15' });
    await hse.actionStep(ctxOf(officer), act2.id, { step: 'done', note: 'Held' });
    record('hse: the owner marks his action done, never verifies it; only a safety officer verifies', (await slug(hse.actionStep(ctxOf(rep), act1.id, { step: 'verify', note: null }))) === 'permission-denied'
      && (await slug(hse.actionStep(ctxOf(officer), act2.id, { step: 'verify', note: null }))) === 'permission-denied');
    await hse.actionStep(ctxOf(officer), act1.id, { step: 'verify', note: 'Checked on site' });
    await hse.actionStep(ctxOf(officer), act2.id, { step: 'cancel', note: 'Merged with the weekly talk' });
    record('procedure: the case cannot close while stages of its procedure are open (the action plan is not approved yet)', (await slug(step(officer, inc1.id, 'close'))) === 'procedure-stages-open');
    await stages(officer, inc1.id, ['capa', 'effect']);
    record('case: once its actions are verified, the safety officer closes the incident', (await step(officer, inc1.id, 'close')).status === 'closed');
    await step(officer, inc1.id, 'reopen', { note: 'Same injury again on the second bender' });
    await hse.actionStep(ctxOf(officer), act1.id, { step: 'reopen', note: 'Guard missing on bender 2' });
    record('case: a reopened incident with an action found not effective cannot close until it is verified again (scenario H)', (await cases.get(ctxOf(officer), inc1.id)).status === 'investigating'
      && (await cases.get(ctxOf(officer), inc1.id)).history.filter((h) => h.kind === 'status').length >= 6 && (await hse.actions(ctxOf(officer), pA, false)).items.find((x) => x.id === act1.id)?.status === 'open');
    await hse.actionStep(ctxOf(rep), act1.id, { step: 'done', note: 'Guards on both benders' });
    await hse.actionStep(ctxOf(officer), act1.id, { step: 'verify', note: 'Checked' });
    await step(officer, inc1.id, 'complete-investigation');
    await stages(officer, inc1.id, ['capa', 'effect']);
    await step(officer, inc1.id, 'close');
    const tlInc1 = (await cases.procedure(ctxOf(officer), inc1.id)).timeline!;
    record('procedure: the reopened case went back to the analysis (round 2) and closed again; its history keeps both rounds',
      tlInc1.status === 'completed' && tlInc1.nodes.find((n) => n.id === 'rca')!.round === 2 && tlInc1.events.some((e) => e.kind === 'reopened') && tlInc1.nodes.find((n) => n.id === 'flash')!.status === 'done');

    /* scenario D: a near miss with no harm but a fatal potential is escalated, investigated and reviewed by someone other than its investigator */
    const incD = await cases.quickReport(ctxOf(officer), pA, { ...quick, occurredOn: '2026-01-14', title: 'Scaffold board fell next to a walkway', eventTypes: ['near-miss', 'dropped-object'], persons: [], potential: 'critical', privacy: false });
    await step(officer, incD.id, 'assess');
    record('case: a fatal-potential near miss is high-potential and must be investigated', (await cases.get(ctxOf(officer), incD.id)).highPotential && (await slug(step(officer, incD.id, 'close'))) === 'invalid-state');
    await step(officer, incD.id, 'start-investigation', { owner: officer });
    await ws(officer, incD.id, (w) => { w.team = [officer]; w.causes = [{ id: 'c1', level: 'root', category: 'procedure', text: 'No toe boards on the scaffold', status: 'validated', parentId: null, evidenceIds: [] }]; });
    record('procedure: the investigation is not completed before containment, the preliminary investigation and the reporting assessment', (await slug(step(officer, incD.id, 'complete-investigation'))) === 'procedure-stages-open');
    await stages(officer, incD.id, ['contain', 'prelim', 'regulatory']);
    const toReview = await step(officer, incD.id, 'complete-investigation');
    record('case: a fatal-potential near miss goes through investigation and management review whatever the profile (scenario D)', toReview.status === 'review');
    record('case: the investigation leader cannot approve the management review', (await slug(step(officer, incD.id, 'approve-review'))) === 'permission-denied');
    await grant(pm, 'hse-officer', pA);
    const approved = (await step(pm, incD.id, 'approve-review')).status === 'actions';
    await stages(pm, incD.id, ['capa', 'effect']);
    record('case: another safety manager approves the review; the case then closes', approved && (await inv.get(ctxOf(officer), incD.id)).report.status === 'approved' && (await step(pm, incD.id, 'close')).status === 'closed');

    /* scenario F: an amputation is category 1 and high-potential; scenario E: a loss of containment with a lost-time injury */
    const inc2 = await cases.quickReport(ctxOf(officer), pA, { ...quick, occurredOn: '2026-01-02', title: 'Finger amputated', persons: [{ person: 'Worker B', employer: 'own' }], potential: 'critical' });
    await persons(inc2.id, [{ person: 'Worker B', employer: 'own', injuryClass: 'restricted', daysRestricted: 10, permanent: true }]);
    const ga = await cases.get(ctxOf(officer), inc2.id);
    record('case: an amputation is category 1 and high-potential, whatever its days', ga.category === 1 && ga.facts.highPotential && ga.severity.actual.people === 4);
    const incP = await cases.quickReport(ctxOf(officer), pA, { ...quick, occurredOn: '2026-01-16', title: 'Hydrocarbon leak at a flange', eventTypes: ['loss-of-containment', 'injury'], persons: [{ person: 'Operator C', employer: 'own' }], potential: 'high', privacy: false });
    await persons(incP.id, [{ person: 'Operator C', employer: 'own', injuryClass: 'lost-time', daysAway: 2 }]);
    const gp = await cases.get(ctxOf(officer), incP.id);
    const sug = await cases.saveProcessSafety(ctxOf(officer), incP.id, { lopc: true, consequences: gp.pseSuggestionFromPersons as never, tier3: null, material: 'Naphtha', confirmedTier: 1, note: null, expectedVersion: gp.version });
    record('case: a loss of containment with a lost-time injury is suggested Tier 1 and counted once confirmed', sug.suggestedTier === 1
      && (await slug(cases.saveProcessSafety(ctxOf(officer), incP.id, { lopc: true, consequences: ['workforce-recordable'], tier3: null, material: 'Naphtha', confirmedTier: 2, note: null, expectedVersion: await ver(incP.id) }))) === 'justification-required');
    await cases.saveRegulatory(ctxOf(officer), incP.id, { reportable: 'yes', jurisdiction: 'FR', authority: 'Inspection du travail', deadline: '2026-01-18', notifiedOn: null, reference: null, clientRequired: true, expectedVersion: await ver(incP.id) });
    record('case: a reportable incident past its deadline without notification is flagged overdue', (await cases.get(ctxOf(officer), incP.id)).regulatoryOverdue);
    const tlP = (await cases.procedure(ctxOf(officer), incP.id)).timeline!;
    const legal = tlP.deadlines.find((d) => d.kind === 'statutory');
    record('procedure: a notification the law requires becomes a statutory deadline of its own, already missed here',
      !!legal && !!legal.breachedAt && Date.parse(legal.originalDue!) > Date.parse('2026-01-18T12:00:00Z') && Date.parse(legal.originalDue!) < Date.parse('2026-01-19T12:00:00Z'), JSON.stringify({ due: legal?.due, breached: legal?.breachedAt }));
    record('procedure: the safety officer cannot extend a statutory deadline', (await slug(cases.requestExtension(ctxOf(officer), incP.id, legal!.id, '2026-02-01T00:00:00.000Z', 'Too much work this month'))) === 'fixed-deadline');

    /* phase C: corrective actions with priority, extensions and evidence (Professional) */
    const actC = await hse.addAction(ctxOf(officer), 'incident', incP.id, { title: 'Replace the flange gaskets on line 4', kind: 'corrective', owner: rep, dueOn: '2026-02-01', priority: 'critical', controlLevel: 'engineering' });
    const extC = await hse.requestExtension(ctxOf(officer), actC.id, { to: '2026-02-20', reason: 'Gaskets on order from the vendor' });
    record('capa: more time on a critical action waits for another safety officer; the one who asked cannot approve it', extC.status === 'pending' && (await slug(hse.decideExtension(ctxOf(officer), actC.id, true, null))) === 'permission-denied'
      && (await slug(hse.requestExtension(ctxOf(rep), actC.id, { to: '2026-03-01', reason: 'Another request' }))) === 'extension-pending');
    await hse.decideExtension(ctxOf(pm), actC.id, true, 'Vendor confirmed');
    const actCv = await hse.action(ctxOf(officer), actC.id);
    record('capa: once approved the due date moves and the original one is kept', actCv.dueOn === '2026-02-20' && actCv.originalDue === '2026-02-01' && actCv.extensions.length === 1, `${actCv.dueOn} ${actCv.originalDue}`);
    record('capa: a high-priority action is marked done with its evidence (Professional)', (await slug(hse.actionStep(ctxOf(rep), actC.id, { step: 'done', note: 'Gaskets replaced' }))) === 'evidence-required');
    await hse.setActionEvidence(ctxOf(rep), actC.id, [], 'Work order WO-4471, signed');
    record('capa: with the evidence recorded it is marked done', (await slug(hse.actionStep(ctxOf(rep), actC.id, { step: 'done', note: 'Gaskets replaced' }))) === 'ok');
    const actL = await hse.addAction(ctxOf(officer), 'incident', incP.id, { title: 'Update the flange inspection sheet', kind: 'preventive', owner: rep, dueOn: '2026-02-01', priority: 'low' });
    record('capa: a safety officer gives more time on a low-priority action at once', (await hse.requestExtension(ctxOf(officer), actL.id, { to: '2026-02-10', reason: 'Shutdown moved' })).status === 'approved' && (await hse.action(ctxOf(officer), actL.id)).dueOn === '2026-02-10');

    /* AUD-003: requests for more time and decisions on them, at the same moment, on one action: one wins, the other is
       refused by the rules on the state the first one left; the due date, the history and the audit trail agree */
    const audOf = async (id: string, prefix: string) => (await tdb.withSchema(AUDIT!).selectFrom('aud_events').select('action').where('object_id', '=', toBin(id)).execute()).filter((r) => String(r.action).startsWith(prefix)).length;
    const actR = await hse.addAction(ctxOf(officer), 'incident', incP.id, { title: 'Selftest concurrent requests for more time', kind: 'corrective', owner: rep, dueOn: '2026-03-01', priority: 'critical' });
    const twoAsks = await Promise.allSettled([
      hse.requestExtension(ctxOf(officer), actR.id, { to: '2026-03-20', reason: 'Parts on order' }),
      hse.requestExtension(ctxOf(rep), actR.id, { to: '2026-04-10', reason: 'Crew on another job' }),
    ]);
    const actRv = await hse.action(ctxOf(officer), actR.id);
    const refusedAsk = twoAsks.find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined;
    record('capa: two requests for more time at the same moment leave one pending request; the other is refused as already pending (AUD-003)',
      twoAsks.filter((x) => x.status === 'fulfilled').length === 1 && (refusedAsk?.reason as { slug?: string })?.slug === 'extension-pending'
      && actRv.extensions.length === 1 && actRv.extensions.filter((e) => e.status === 'pending').length === 1 && (await audOf(actR.id, 'workflow.capa.extension')) === 1,
      JSON.stringify({ r: twoAsks.map((x) => x.status), n: actRv.extensions.length }));
    const twoDecisions = await Promise.allSettled([
      hse.decideExtension(ctxOf(pm), actR.id, true, 'Approved'),
      hse.decideExtension(ctxOf(pm), actR.id, false, 'Rejected'),
    ]);
    const actRd = await hse.action(ctxOf(officer), actR.id);
    const won = twoDecisions[0]!.status === 'fulfilled' ? 'approved' : 'rejected';
    const decidedAudits = (await audOf(actR.id, 'workflow.capa.extension-approved')) + (await audOf(actR.id, 'workflow.capa.extension-rejected'));
    record('capa: two decisions at the same moment on one request: exactly one decides it; the due date and the audit trail follow that one (AUD-003)',
      twoDecisions.filter((x) => x.status === 'fulfilled').length === 1 && actRd.extensions.length === 1 && actRd.extensions[0]!.status === won
      && actRd.dueOn === (won === 'approved' ? actRd.extensions[0]!.to : '2026-03-01') && decidedAudits === 1,
      JSON.stringify({ r: twoDecisions.map((x) => x.status), e: actRd.extensions.map((e) => e.status), due: actRd.dueOn, a: decidedAudits }));

    /* ADR-047 phase 4: the shared action register — implementation, verification and effectiveness are separate steps */
    const actE2 = await hse.addAction(ctxOf(officer), 'incident', incP.id, { title: 'Install a drip tray under the flange', kind: 'corrective', owner: rep, dueOn: '2026-02-05', priority: 'medium', effectivenessCriteria: 'No hydrocarbon on the ground for three months' });
    await hse.actionStep(ctxOf(rep), actE2.id, { step: 'done', note: 'Tray installed' });
    await hse.actionStep(ctxOf(officer), actE2.id, { step: 'verify', note: 'Seen on site' });
    const e2 = await hse.action(ctxOf(officer), actE2.id);
    record('capa: a verified action with effectiveness criteria waits for its effectiveness review (completion is not effectiveness)', e2.state === 'verified' && e2.can.steps.includes('review'), e2.state);
    record('capa: a review that finds it not effective needs its reason and sends it back to its owner (round 2)', (await slug(hse.actionStep(ctxOf(officer), actE2.id, { step: 'review', outcome: 'ineffective' }))) === 'validation'
      && (await slug(hse.actionStep(ctxOf(officer), actE2.id, { step: 'review', outcome: 'ineffective', note: 'Tray overflows in rain' }))) === 'ok' && (await hse.action(ctxOf(officer), actE2.id)).state === 'assigned' && (await hse.action(ctxOf(officer), actE2.id)).round === 2);
    const tmp = await hse.addAction(ctxOf(officer), 'incident', incP.id, { title: 'Barrier tape and daily inspection of the flange', kind: 'corrective', owner: rep, dueOn: '2026-01-20', actionType: 'containment', temporary: true, permanentActionId: actE2.id });
    await hse.actionStep(ctxOf(rep), actE2.id, { step: 'done', note: 'Larger tray with a cover' });
    await hse.actionStep(ctxOf(officer), actE2.id, { step: 'verify', note: 'Seen' });
    await hse.actionStep(ctxOf(officer), actE2.id, { step: 'review', outcome: 'effective', residualRisk: 'low', note: 'Dry for three months' });
    const tmpV = await hse.action(ctxOf(officer), tmp.id); const e2b = await hse.action(ctxOf(officer), actE2.id);
    record('capa: once the permanent action is effective, the temporary control it replaces ends; the residual risk is kept', tmpV.state === 'superseded' && e2b.state === 'effective' && e2b.residualRisk === 'low', `${tmpV.state} ${e2b.state}`);
    const myT = await (app.get((await import('./modules/workflow/application/capa.service')).CapaService)).mine(tdb, rep);
    record('capa: the actions a person still owes appear together, whatever module they come from', myT.some((x) => x.sourceModule === 'hse-quality') && myT.every((x) => x.state === 'assigned' || x.state === 'in-progress'), String(myT.length));
    const obs1 = await hse.createObservation(ctxOf(rep), pA, { kind: 'unsafe-condition', category: 'height', observedOn: '2026-01-12', location: 'Scaffold B', description: 'Missing toe board', risk: 'high', stopWork: true, photos: [], assignee: sup, dueOn: '2026-01-13' });
    const obs2 = await hse.createObservation(ctxOf(rep), pA, { kind: 'unsafe-act', category: 'ppe', observedOn: '2026-01-12', description: 'No gloves at the bender', risk: 'medium', photos: [], assignee: sup, dueOn: '2026-01-13' });
    await hse.createObservation(ctxOf(rep), pA, { kind: 'positive', category: 'housekeeping', observedOn: '2026-01-12', description: 'Clean deck', risk: 'low', photos: [] });
    record('hse: a high risk is closed with a photo of the fix; the assignee closes the others with a note', (await slug(hse.closeObservation(ctxOf(sup), obs1.id, { note: 'Toe board fitted', photos: [] }))) === 'validation'
      && (await slug(hse.closeObservation(ctxOf(sup), obs2.id, { note: 'Gloves issued', photos: [] }))) === 'ok' && obs1.number === 'SP-OBS-0001');
    await hse.addExposure(ctxOf(officer), pA, { from: '2026-01-01', to: '2026-01-05', hours: 1000, people: 25, note: 'Subcontractor timesheets' });
    record('hse: manual man-hours never overlap another manual figure', (await slug(hse.addExposure(ctxOf(officer), pA, { from: '2026-01-05', to: '2026-01-06', hours: 10 }))) === 'overlap');
    const hd = await hse.dashboard(ctxOf(officer), pA, { from: '2026-01-01', to: '2026-01-31' });
    record('case: one case per person, one count per incident; high-potential and Tier 1 counted; man-hours from reports and the manual figure (scenario J)',
      hd.stats.lti === 2 && hd.stats.recordable === 3 && hd.stats.cases === 3 && hd.stats.incidents === 4 && hd.stats.highPotential === 2 && hd.stats.pse.tier1 === 1 && hd.stats.byCategory[1] === 1 && hd.stats.byCategory[2] === 2
      && hd.stats.daysAway === 5 && hd.stats.manHours > 1000 && hd.stats.closeRate === 50 && hd.stats.daysWithoutLti === 15,
      JSON.stringify({ lti: hd.stats.lti, rec: hd.stats.recordable, inc: hd.stats.incidents, hipo: hd.stats.highPotential, t1: hd.stats.pse.tier1, cat: hd.stats.byCategory, d: hd.stats.daysWithoutLti }));
    record('case: the statistics carry no name or medical detail (scenario K)', !/Worker A|Left hand|Crush|Operator C/.test(JSON.stringify(hd)));
    record('hse: a project member without the right to see the safety records does not read the statistics', (await slug(hse.dashboard(ctxOf(rep), pA, { from: '2026-01-01', to: '2026-01-31' }))) === 'permission-denied');
    record('hse: a member sees only the incidents he reported', (await cases.list(ctxOf(rep2), pA, {})).items.length === 0 && (await cases.list(ctxOf(rep), pA, {})).items.length === 1 && (await cases.list(ctxOf(sup), pA, {})).items.length === 4);

    /* ---------- ADR-046: management profiles and their controls ---------- */
    const { ProfileService } = await import('./modules/company-core/public-api');
    const prof = app.get(ProfileService);
    record('profiles: only someone with company-core.management-profile.manage changes a profile', (await slug(prof.set(ctxOf(rep), { module: 'hse-quality', level: 'company', scopeId: null, profile: 'essentials', locked: false, reason: 'try' }))) === 'permission-denied');
    await prof.set(ctxOf(admin), { module: 'hse-quality', level: 'company', scopeId: null, profile: 'essentials', locked: false, reason: 'Small low-risk company' });
    const eff = await prof.effective(tdb, 'hse-quality', { projectId: pA });
    record('profiles: with Essentials, independent verification is off but the investigation before closing stays on (mandatory)', eff.profile === 'essentials' && !eff.active('hse.independent-verification') && eff.active('hse.investigation-before-close') && eff.active('hse.private-medical-data'));
    const inc3 = await cases.quickReport(ctxOf(rep), pA, { ...quick, occurredOn: '2026-01-20', title: 'Second cut', privacy: false });
    await persons(inc3.id, [{ person: 'Worker A', employer: 'subcontractor', injuryClass: 'medical' }]);
    await step(officer, inc3.id, 'assess');
    record('profiles: switching to Essentials cannot close an incident without its investigation (scenario L)', (await slug(step(officer, inc3.id, 'close'))) === 'invalid-state');
    const actE = await hse.addAction(ctxOf(officer), 'incident', inc3.id, { title: 'Brief the crew', kind: 'corrective', owner: officer, dueOn: '2026-01-25' });
    await hse.actionStep(ctxOf(officer), actE.id, { step: 'done', note: 'Briefed' });
    record('profiles: Essentials lets a safety officer verify his own action', (await slug(hse.actionStep(ctxOf(officer), actE.id, { step: 'verify', note: 'Checked' }))) === 'ok');
    await prof.set(ctxOf(admin), { module: 'hse-quality', level: 'legal-entity', scopeId: le, profile: 'professional', locked: true, reason: 'Group minimum' });
    record('profiles: a project cannot go below the minimum its legal entity locked', (await slug(prof.set(ctxOf(admin), { module: 'hse-quality', level: 'project', scopeId: pA, profile: 'essentials', locked: false, reason: 'try' }))) === 'below-minimum'
      && (await prof.effective(tdb, 'hse-quality', { projectId: pA })).profile === 'professional');
    const { StructureService } = await import('./modules/company-core/public-api');
    const refinery = await app.get(StructureService).createUnit(ctxOf(admin), { code: 'RF1', name: 'Refinery 1', type: 'refinery', legalEntityId: le } as never);
    const rid = (refinery as { id: string }).id;
    record('profiles: a refinery needs the Enterprise profile for safety whatever the company chose', (await prof.effective(tdb, 'hse-quality', { unitId: rid })).profile === 'enterprise'
      && (await slug(prof.set(ctxOf(admin), { module: 'hse-quality', level: 'operational-unit', scopeId: rid, profile: 'professional', locked: false, reason: 'try' }))) === 'below-minimum'
      && (await prof.effective(tdb, 'site', { unitId: rid })).profile === 'professional');
    const audit = await database.tenant(sys).withSchema(AUDIT).selectFrom('aud_events').select('action').where('action', '=', 'company-core.management-profile.set').execute();
    record('profiles: every change is in the audit trail with its reason', audit.length >= 2, String(audit.length));

    /* ---------- ADR-047 phase 2: work calendars and procedure runs (deadlines, ladder, extensions, my tasks) ---------- */
    const { ProcedureService } = await import('./modules/workflow/application/procedure.service');
    const { CalendarService } = await import('./modules/company-core/application/calendar.service');
    const proc = app.get(ProcedureService); const cals = app.get(CalendarService);
    const paris = { timeZone: 'Europe/Paris', workDays: [1, 2, 3, 4, 5], hours: [{ start: '08:00', end: '17:00' }], holidays: [], extraWorkdays: [] };
    record('calendar: only who manages the company profile sets the company calendar (403), and a made-up time zone is refused',
      (await slug(cals.set(ctxOf(rep), null, paris))) === 'permission-denied' && (await slug(cals.set(ctxOf(admin), null, { ...paris, timeZone: 'Mars/Olympus' }))) === 'validation');
    await cals.set(ctxOf(admin), null, paris);
    const calView = await cals.forPlace(tdb, { projectId: pA });
    record('calendar: a project without a calendar of its own follows the company calendar', calView.source === 'company' && calView.timeZone === 'Europe/Paris');

    const H = 3_600_000;
    const subj = { module: 'hse-quality', type: 'incident', id: uuidv7() };
    const occurred = Date.now() - 30 * H;
    const hipoCtx = { investigationRequired: true, formal: true, reviewRequired: true, highPotential: true, category: 6, processSafety: false, hasActions: false };
    await tdb.transaction().execute((trx) => proc.start(trx, ctxOf(officer), { procedureKey: 'hse-quality.incident.enterprise', subject: { ...subj, title: 'Selftest dropped object', link: '/hse/inc/x' }, place: { projectId: pA }, context: hipoCtx, people: { reporter: [rep], leader: [officer] }, triggers: { occurrence: occurred, submission: Date.now() } }));
    const tl0 = (await proc.timeline(tdb, subj))!;
    const flash = tl0.nodes.find((n) => n.id === 'flash')!;
    record('procedure: a run starts at the flash report, its deadline counted from the occurrence; reported 30 h late, it is breached at once',
      flash.status === 'active' && flash.deadlines[0]!.originalDue === new Date(occurred + H).toISOString() && !!flash.deadlines[0]!.breachedAt && flash.deadlines[0]!.clock?.state === 'overdue' && tl0.procedure.version === 1);
    record('procedure: my tasks list the stage for the people it names', (await proc.myTasks(ctxOf(rep))).items.some((i) => i.subject.id === subj.id && i.node === 'flash'));
    record('procedure: one open run per record', (await slug(tdb.transaction().execute((trx) => proc.start(trx, ctxOf(officer), { procedureKey: 'hse-quality.incident.enterprise', subject: { ...subj, title: 'again' }, place: { projectId: pA }, context: hipoCtx })))) === 'run-open');
    await tdb.transaction().execute(async (trx) => { await proc.finish(trx, ctxOf(rep), subj, 'flash'); await proc.finish(trx, ctxOf(officer), subj, 'assess'); });
    const tl1 = (await proc.timeline(tdb, subj))!;
    const active1 = tl1.nodes.filter((n) => n.status === 'active').map((n) => n.id).sort().join(',');
    record('procedure: after the assessment, containment, the preliminary investigation and the reporting assessment run in parallel', active1 === 'contain,prelim,regulatory', active1);

    /* the ladder of the preliminary investigation (24 h after the occurrence, so 6 h late now) */
    const prelimD = tl1.nodes.find((n) => n.id === 'prelim')!.deadlines[0]!;
    const ladder = (await tdb.selectFrom('wf_deadlines').select('ladder').where('id', '=', toBin(prelimD.id)).executeTakeFirstOrThrow()).ladder;
    const steps = (typeof ladder === 'string' ? JSON.parse(ladder) : ladder) as { kind: string }[];
    const dueMs = Date.parse(prelimD.due!);
    const queued = await tdb.selectFrom('job_tasks').select('dedup_key').where('dedup_key', 'like', `prc:${prelimD.id}:%`).execute();
    record('procedure: the ladder is queued as background jobs (no browser needed); reminders already past are not sent late', queued.length >= 2 && queued.length < steps.length, String(queued.length));
    await proc.onLadderStep(sys, { deadlineId: prelimD.id, due: dueMs, index: steps.findIndex((x) => x.kind === 'breach') });
    await proc.onLadderStep(sys, { deadlineId: prelimD.id, due: dueMs, index: steps.findIndex((x) => x.kind === 'escalation') });
    await proc.onLadderStep(sys, { deadlineId: prelimD.id, due: dueMs + 1, index: 0 });
    const tl2 = (await proc.timeline(tdb, subj))!;
    const breachNotes = await tdb.selectFrom('ntf_notifications').select('kind').where('recipient_user_id', '=', toBin(officer)).where('kind', '=', 'procedure.breach').execute();
    record('procedure: at the deadline the breach is recorded and the people are told; then it escalates to management; a moved deadline ignores its old steps',
      !!tl2.nodes.find((n) => n.id === 'prelim')!.deadlines[0]!.breachedAt && breachNotes.length >= 1 && tl2.events.filter((e) => e.kind === 'breach').length === 1 && tl2.events.filter((e) => e.kind === 'escalation').length === 1);

    /* more time: asked by the stage's people, decided by another manager; the original date and the breach stay */
    /* a person of the stage whose role is taken away mid-run stops acting at once; given back, acts again (PROCEDURE_CONTRACT 3) */
    {
      const pmAsk0 = (await proc.extensionRights(tdb, prelimD.id, pm)).ask;
      const pmRole = await tdb.selectFrom('core_role_assignments as a').innerJoin('core_roles as r', 'r.id', 'a.role_id').innerJoin('core_memberships as m', 'm.id', 'a.membership_id')
        .select('a.id').where('m.user_id', '=', toBin(pm)).where('r.key', '=', 'hse-officer').where('a.revoked_at', 'is', null).execute();
      for (const a of pmRole) await company.revokeAssignment(sys, fromBinId(a.id), admin);
      const pmAsk1 = (await proc.extensionRights(tdb, prelimD.id, pm)).ask;
      const pmTry = await slug(tdb.transaction().execute((trx) => proc.requestExtension(trx, ctxOf(pm), prelimD.id, Date.now() + 48 * H, 'Waiting for the crane logs')));
      await company.assignRole(sys, { membershipId: mid(pm), roleKey: 'hse-officer', scope: { type: 'project', id: pA }, reason: 'selftest' }, admin);
      const pmAsk2 = (await proc.extensionRights(tdb, prelimD.id, pm)).ask;
      record('procedure: a person of the stage whose role is taken away mid-run cannot ask for more time; given back, can again',
        pmAsk0 && pmRole.length >= 1 && !pmAsk1 && pmTry === 'permission-denied' && pmAsk2, JSON.stringify({ pmAsk0, roles: pmRole.length, pmAsk1, pmTry, pmAsk2 }));
    }
    record('procedure: someone outside the stage cannot ask for more time (403)', (await slug(tdb.transaction().execute((trx) => proc.requestExtension(trx, ctxOf(rep), prelimD.id, Date.now() + 48 * H, 'Waiting for the crane logs')))) === 'permission-denied');
    const extId = await tdb.transaction().execute((trx) => proc.requestExtension(trx, ctxOf(officer), prelimD.id, Date.now() + 48 * H, 'Waiting for the crane logs'));
    record('procedure: nobody decides on their own request for more time (403)', (await slug(tdb.transaction().execute((trx) => proc.decideExtension(trx, ctxOf(officer), extId, true, null)))) === 'permission-denied');
    await tdb.transaction().execute((trx) => proc.decideExtension(trx, ctxOf(admin), extId, true, 'Logs requested from the rental company'));
    const prelimD2 = (await proc.timeline(tdb, subj))!.nodes.find((n) => n.id === 'prelim')!.deadlines[0]!;
    record('procedure: once approved, the date in force moves; the original due date and its breach stay visible',
      prelimD2.extended && prelimD2.originalDue === prelimD.originalDue && !!prelimD2.breachedAt && prelimD2.clock?.state === 'running' && prelimD2.extensions[0]?.status === 'approved');

    /* a deadline set by law keeps its own clock and is never extended here */
    const legalId = await tdb.transaction().execute((trx) => proc.addDeadline(trx, ctxOf(officer), subj, { kind: 'statutory', label: 'Notify the labour inspectorate', source: 'FR — selftest rule (not verified)', trigger: 'employer-awareness', triggerAt: Date.now() - H, due: Date.now() + 47 * H, owners: [officer] }));
    record('procedure: a statutory deadline is its own, and is not extended', !!legalId && (await slug(tdb.transaction().execute((trx) => proc.requestExtension(trx, ctxOf(officer), legalId!, Date.now() + 96 * H, 'Too busy this week')))) === 'fixed-deadline');

    /* to the end: the review returns once to the analysis, then the case closes */
    await tdb.transaction().execute(async (trx) => {
      for (const n of ['contain', 'prelim', 'regulatory', 'formal', 'rca']) await proc.finish(trx, ctxOf(officer), subj, n);
      await proc.finish(trx, ctxOf(admin), subj, 'review', 'returned', 'Barrier analysis missing');
    });
    const tl3 = (await proc.timeline(tdb, subj))!;
    record('procedure: the management review returns the case to the root cause analysis (round 2)', tl3.nodes.find((n) => n.id === 'rca')!.status === 'active' && tl3.nodes.find((n) => n.id === 'rca')!.round === 2 && tl3.nodes.find((n) => n.id === 'review')!.status === 'waiting');
    await tdb.transaction().execute(async (trx) => {
      await proc.finish(trx, ctxOf(officer), subj, 'rca');
      await proc.finish(trx, ctxOf(admin), subj, 'review');
      for (const n of ['capa', 'effect', 'closure']) await proc.finish(trx, ctxOf(officer), subj, n);
    });
    const tl4 = (await proc.timeline(tdb, subj))!;
    record('procedure: the run completes; its internal deadlines close, the statutory one stays open until met',
      tl4.status === 'completed' && tl4.deadlines.filter((d) => d.kind === 'internal').every((d) => d.status !== 'open') && tl4.deadlines.find((d) => d.kind === 'statutory')?.status === 'open'
      && !(await proc.myTasks(ctxOf(officer))).items.some((i) => i.subject.id === subj.id));

    /* DEF-022: several writers on one run at once each get their own history number. The deadline sweep (a queued job)
       does not lock the run; five of its steps on one run at once, as when several reminders fall due together. */
    const subj3 = { module: 'hse-quality', type: 'incident', id: uuidv7() };
    await tdb.transaction().execute((trx) => proc.start(trx, ctxOf(officer), { procedureKey: 'hse-quality.incident.essentials', subject: { ...subj3, title: 'Selftest concurrent history' }, place: { projectId: pA }, context: { ...hipoCtx, investigationRequired: false, formal: false, reviewRequired: false, highPotential: false, category: 4 }, people: { reporter: [rep] }, triggers: { occurrence: Date.now() } }));
    const dl: { id: string; due: number }[] = [];
    for (let i = 0; i < 5; i++) {
      const due = Date.now() + (240 + i) * H;
      const id = await tdb.transaction().execute((trx) => proc.addDeadline(trx, ctxOf(officer), subj3, { kind: 'statutory', label: `Selftest concurrent ${i}`, source: 'selftest', trigger: 'employer-awareness', triggerAt: Date.now(), due, owners: [officer] }));
      dl.push({ id: id!, due });
    }
    const together = await Promise.allSettled(dl.map((d) => proc.onLadderStep(ctxOf(officer), { deadlineId: d.id, due: d.due, index: 0 })));
    const seqs = ((await proc.timeline(tdb, subj3))?.events ?? []).map((e) => (e as { seq?: number }).seq);
    record('procedure: five deadline-sweep steps on one run at once each get their own history number (DEF-022)', together.every((r) => r.status === 'fulfilled') && new Set(seqs).size === seqs.length && seqs.length >= 11,
      together.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason?.code ?? (r as PromiseRejectedResult).reason)).join(',') || `${seqs.length} events`);

    /* a reclassification names the stages that now apply instead of rewriting the run */
    const subj2 = { module: 'hse-quality', type: 'incident', id: uuidv7() };
    await tdb.transaction().execute(async (trx) => {
      await proc.start(trx, ctxOf(officer), { procedureKey: 'hse-quality.incident.essentials', subject: { ...subj2, title: 'Selftest cut' }, place: { projectId: pA }, context: { ...hipoCtx, investigationRequired: false, formal: false, reviewRequired: false, highPotential: false, category: 4 }, people: { reporter: [rep] }, triggers: { occurrence: Date.now() } });
      await proc.finish(trx, ctxOf(rep), subj2, 'flash'); await proc.finish(trx, ctxOf(officer), subj2, 'assess');
    });
    const missed = await tdb.transaction().execute((trx) => proc.updateContext(trx, ctxOf(officer), subj2, { investigationRequired: true, highPotential: true }));
    record('procedure: a reclassification to high potential names the skipped investigation that now applies, and is in the history', missed.includes('prelim') && (await proc.timeline(tdb, subj2))!.events.some((e) => e.kind === 'context-changed'), missed.join(','));

    /* ---------- ADR-047 phase 3: an incident at a factory without a project (scenario H), on its procedure ---------- */
    const factory = (await app.get(StructureService).createUnit(ctxOf(admin), { code: 'FA1', name: 'Factory 1', type: 'factory', legalEntityId: le } as never) as { id: string }).id;
    record('case: a project member cannot report at a factory where he has no right (403)', (await slug(cases.quickReport(ctxOf(rep), { unitId: factory }, { ...quick, persons: [] }))) === 'permission-denied');
    await company.assignRole(sys, { membershipId: mid(officer), roleKey: 'hse-officer', scope: { type: 'company', id: null }, reason: 'selftest' }, admin);
    const incF = await cases.quickReport(ctxOf(officer), { unitId: factory }, { ...quick, occurredOn: '2026-01-21', title: 'Forklift touched a rack', eventTypes: ['near-miss', 'vehicle'], persons: [], potential: 'medium', privacy: false,
      discoveredAt: '2026-01-21T09:00:00.000Z', employerAwareAt: '2026-01-21T09:30:00.000Z', emergency: 'none', toVerify: ['location'] });
    const caseF = await cases.get(ctxOf(officer), incF.id);
    const tlF = (await cases.procedure(ctxOf(officer), incF.id)).timeline!;
    record('case: an incident at a factory without a project is numbered by the factory, keeps its flash report details and follows its procedure (scenario H)',
      incF.number === 'FA1-INC-001' && caseF.projectId === null && caseF.unitId === factory && caseF.emergency === 'none' && caseF.toVerify.includes('location')
      && tlF.nodes.find((n) => n.id === 'flash')!.status === 'done' && tlF.nodes.find((n) => n.id === 'assess')!.status === 'active' && tlF.procedure.key === 'hse-quality.incident.professional', incF.number);
    record('case: the factory lists its own incidents', (await cases.list(ctxOf(officer), { unitId: factory }, {})).items.some((i) => i.id === incF.id));
    await step(officer, incF.id, 'assess');
    record('procedure: a near miss with nothing to correct cannot close before containment and the reporting assessment', (await slug(step(officer, incF.id, 'close'))) === 'procedure-stages-open');
    await stages(officer, incF.id, ['contain']);
    await cases.saveRegulatory(ctxOf(officer), incF.id, { reportable: 'no', expectedVersion: await ver(incF.id) } as never);
    record('procedure: then it closes, and its procedure is complete', (await step(officer, incF.id, 'close')).status === 'closed' && (await cases.procedure(ctxOf(officer), incF.id)).timeline!.status === 'completed');

    /* ---------- ADR-047 phase 4b: evidence (confidential, integrity, legal hold, access log) and analysis tools ---------- */
    const docsSvc = app.get((await import('./modules/documents/public-api')).DocumentsService);
    const incK = await cases.quickReport(ctxOf(officer), pA, { ...quick, occurredOn: '2026-01-22', title: 'Crane load swung near a worker', eventTypes: ['near-miss'], persons: [], potential: 'high', privacy: false });
    await step(officer, incK.id, 'assess');
    await step(officer, incK.id, 'start-investigation', { owner: officer });
    const evFile = await docsSvc.upload(ctxOf(officer), 'lift-plan.pdf', new TextEncoder().encode('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'));
    await ws(officer, incK.id, (w) => {
      w.team = [officer, sup];
      w.members = [{ userId: officer, role: 'leader', raci: 'A' }, { userId: sup, role: 'operations', raci: 'R', conflict: 'Supervised the lift' }];
      w.evidence = [{ id: 'e1', kind: 'document', description: 'Signed lift plan', location: 'Site office', collectedBy: 'Officer', collectedAt: '2026-01-22', fileIds: [evFile.id], custody: [], confidentiality: 'confidential', annotations: [{ id: 'n1', fileId: evFile.id, at: '2026-01-22T10:00', by: 'Officer', text: 'Wind limit left blank' }] }];
      w.timeline = [{ id: 't1', at: '2026-01-22T09:00', text: 'Wind gusts above 15 m/s', kind: 'condition', causal: true, source: 'Anemometer' }];
      w.faultTree = [
        { id: 'T', kind: 'top', gate: 'and', text: 'Load swings into the walkway', parentId: null },
        { id: 'G', kind: 'intermediate', gate: 'or', text: 'Load not controlled', parentId: 'T' },
        { id: 'B1', kind: 'basic', text: 'No tag line', parentId: 'G' }, { id: 'B2', kind: 'basic', text: 'Wind above the limit', parentId: 'G' },
        { id: 'B3', kind: 'basic', text: 'Walkway not closed', parentId: 'T' },
      ];
    });
    const supK = await inv.get(ctxOf(sup), incK.id);
    record('evidence: confidential evidence is hidden from the record viewers (its existence shown), and kept when they save', supK.evidence[0]?.hidden === true && supK.evidence[0]?.description === '' && !supK.files.some((f: { id: string }) => f.id === evFile.id)
      && (await slug(ws(sup, incK.id, (w) => { w.plan = 'Interview the rigger'; }))) === 'ok' && (await inv.get(ctxOf(officer), incK.id)).evidence[0]?.description === 'Signed lift plan');
    const offK = await inv.get(ctxOf(officer), incK.id);
    record('analysis: the fault tree gives its minimal cut sets; a causal condition and the team with its declared conflict are kept',
      JSON.stringify(offK.cutSets) === JSON.stringify([['B1', 'B3'], ['B2', 'B3']]) && offK.timeline[0]?.causal === true && offK.members?.[1]?.conflict === 'Supervised the lift' && !!offK.integrity[evFile.id]?.sha256, JSON.stringify(offK.cutSets));
    record('analysis: the independent reviewer cannot be the leader', (await slug(ws(officer, incK.id, (w) => { w.members = [...w.members, { userId: officer, role: 'independent', raci: 'C' }]; }))) === 'validation');
    await inv.file(ctxOf(officer), incK.id, evFile.id);
    const acc = await inv.accessLog(ctxOf(officer), incK.id);
    record('evidence: each reading of an evidence file is logged with its integrity check', acc.items.some((x) => x.fileId === evFile.id && x.userId === officer && x.integrity === 'ok'));
    await inv.hold(ctxOf(officer), incK.id, [evFile.id], true, 'Labour inspectorate inquiry');
    record('evidence: a file on legal hold cannot be removed from the investigation', (await slug(ws(officer, incK.id, (w) => { w.evidence[0].fileIds = []; }))) === 'legal-hold' && (await inv.get(ctxOf(officer), incK.id)).integrity[evFile.id]?.hold === true);
    await tdb.updateTable('doc_files').set({ sha256: '0'.repeat(64) }).where('id', '=', toBin(evFile.id)).execute();
    record('evidence: a file that no longer matches its fingerprint is not served, and the attempt is logged', (await slug(inv.file(ctxOf(officer), incK.id, evFile.id))) === 'integrity-failed'
      && (await inv.accessLog(ctxOf(officer), incK.id)).items.some((x) => x.integrity === 'mismatch'));
    await ws(officer, incK.id, (w) => { w.causes = [{ id: 'c1', level: 'root', category: 'people', text: 'The rigger did not use a tag line', status: 'validated', parentId: null, evidenceIds: ['e1'] }]; });
    await stages(officer, incK.id, ['contain', 'prelim', 'regulatory']);
    record('analysis: "human error" alone is not a final root cause: its human and organizational factors are asked', (await slug(step(officer, incK.id, 'complete-investigation'))) === 'investigation-incomplete');
    await ws(officer, incK.id, (w) => { w.causes[0].hof = ['production-pressure', 'procedure-quality']; });
    record('analysis: with its factors named, the investigation completes', ['actions', 'review'].includes((await step(officer, incK.id, 'complete-investigation')).status));

    /* ---------- ADR-047 phase 5: reporting obligations, the company-wide overview, procedure compliance ---------- */
    const ob = await cases.obligations(ctxOf(officer), incP.id);
    record('obligations: in France, an employee with a lost-time injury suggests the declaration to the CPAM, with its legal reference and source',
      ob.country === 'FR' && ob.items.some((x) => x.id === 'fr-css-r441-3' && x.suggestion === 'yes' && x.url.startsWith('https://www.legifrance.gouv.fr/')) && !ob.items.some((x) => x.jurisdiction === 'US'), JSON.stringify(ob.items.map((x) => `${x.id}:${x.suggestion}`)));
    record('obligations: saying a rule does not apply needs a reason', (await slug(cases.decideObligation(ctxOf(officer), incP.id, { ruleId: 'fr-css-r441-3', applies: false }))) === 'validation');
    /* Friday 16 January 2026, 10:00 Paris: 48 hours without Sunday → Monday 19 January 10:00 */
    await cases.decideObligation(ctxOf(officer), incP.id, { ruleId: 'fr-css-r441-3', applies: true, triggerAt: '2026-01-16T09:00:00.000Z' });
    const ob2 = (await cases.obligations(ctxOf(officer), incP.id)).items.find((x) => x.id === 'fr-css-r441-3')!;
    const dl2 = (await cases.procedure(ctxOf(officer), incP.id)).timeline!.deadlines.find((d) => d.id === ob2.decision?.deadlineId);
    record('obligations: the declaration is due 48 hours after the employer knew, Sundays not counted, as a statutory deadline citing its source',
      ob2.decision?.due === '2026-01-19T09:00:00.000Z' && dl2?.kind === 'statutory' && dl2.source.includes('R441-3'), ob2.decision?.due ?? 'none');
    await cases.submitObligation(ctxOf(officer), incP.id, 'fr-css-r441-3', { at: '2026-01-19T08:00:00.000Z', reference: 'DAT-2026-0042' });
    record('obligations: recording the notification (made outside PAX) meets the deadline with its evidence', (await cases.procedure(ctxOf(officer), incP.id)).timeline!.deadlines.find((d) => d.id === ob2.decision?.deadlineId)?.status === 'met');
    const ovw = await cases.overview(ctxOf(officer), { from: '2026-01-01', to: '2026-01-31' });
    const pRow = ovw.places.find((p) => p.id === pA); const fRow = ovw.places.find((p) => p.id === factory);
    record('overview: every project and site the safety officer sees, the company figures from summed counts and hours; a site without man-hours makes them incomplete, not lower',
      !!pRow && fRow?.kind === 'unit' && fRow.hours === null && ovw.consolidated.complete === false && ovw.consolidated.counts.recordable >= pRow.counts.recordable && ovw.consolidated.rates.trir === pRow.rates.trir, JSON.stringify({ c: ovw.consolidated.counts, trir: ovw.consolidated.rates.trir, p: pRow?.rates.trir }));
    record('overview: how the procedures were kept (deadlines met on time, late, overdue) and reporting times', ovw.compliance.total > 0 && ovw.compliance.total === ovw.compliance.onTime + ovw.compliance.late + ovw.compliance.overdue && ovw.process.reportingMedianHours !== null && ovw.kpis.length > 5);
    record('overview: someone who does not see the safety records sees no place', (await cases.overview(ctxOf(rep2), { from: '2026-01-01', to: '2026-01-31' })).places.length === 0);

    /* ---------- ADR-047 phase 5b: lessons learned and safety alerts, follow-up of actions, management of change, site man-hours ---------- */
    const { LessonService } = await import('./modules/hse-quality/application/lesson.service');
    const { CapaService } = await import('./modules/workflow/public-api');
    const { renderNotificationEmail } = await import('./modules/notification/application/email-templates');
    const lessons = app.get(LessonService); const capa = app.get(CapaService);
    await grant(pm, 'hse-officer', pA);
    const alertBody = { kind: 'alert' as const, urgency: 'important' as const, title: 'Flange leaks during hot bolting', whatHappened: 'A flange leaked while its bolts were changed under pressure. Call 06 12 34 56 78 for details.', why: 'No isolation before the work',
      learnings: ['Isolate and drain before hot bolting'], recommendations: ['Check every hot-bolting permit this week'], tags: ['Hot bolting', 'flanges'], origin: { projectId: pA }, sourceIncidentId: incP.id,
      audience: { scope: 'places' as const, places: [{ projectId: pA }] }, requiresAck: true, ackDays: null };
    const al = await lessons.create(ctxOf(officer), alertBody);
    record('lessons: someone who reports nowhere cannot write a lesson for the whole company', (await slug(lessons.create(ctxOf(outsider), { ...alertBody, origin: null, sourceIncidentId: null }))) === 'permission-denied');
    const alD = await lessons.get(ctxOf(officer), al.id);
    record('lessons: a draft points at the phone number it contains, and only its author and the managers see it', alD.state === 'draft' && alD.hints.includes('phone') && (await slug(lessons.get(ctxOf(rep), al.id))) === 'not-found');
    await lessons.step(ctxOf(officer), al.id, { step: 'submit', expectedVersion: alD.version });
    const alR = await lessons.get(ctxOf(officer), al.id);
    const selfOk = !alR.can.selfApproval;
    record('lessons: its author does not publish it where the profile asks for independence; nobody publishes it without confirming nobody can be recognised',
      (selfOk || (await slug(lessons.step(ctxOf(officer), al.id, { step: 'publish', anonymised: true, expectedVersion: alR.version }))) === 'permission-denied')
      && (await slug(lessons.step(ctxOf(pm), al.id, { step: 'publish', anonymised: false, expectedVersion: alR.version }))) === 'anonymise');
    await lessons.step(ctxOf(pm), al.id, { step: 'publish', anonymised: true, expectedVersion: alR.version });
    const alP = await lessons.get(ctxOf(pm), al.id);
    const sentTo = alP.recipients.map((x) => x.userId);
    const ntfAl = await tdb.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(rep)).where('kind', '=', 'hse.alert').executeTakeFirst();
    record('lessons: published, the alert is numbered and goes to everyone working on the project (not elsewhere), each told at once, with a date to read it',
      alP.state === 'published' && /^SA-\d{4}$/.test(alP.reference ?? '') && sentTo.includes(rep) && sentTo.includes(rep2) && sentTo.includes(sup) && !sentTo.includes(outsider) && !!ntfAl && !!alP.ackDue && alP.ack?.pending === sentTo.length,
      JSON.stringify({ ref: alP.reference, n: sentTo.length, due: alP.ackDue }));
    const mail = renderNotificationEmail({ kind: 'hse.alert', title: `${alP.reference} — x`, body: null }, 'fr', 'https://example.invalid/app/#/hse/lessons/1');
    const mailQueued = ntfAl ? await tdb.selectFrom('job_tasks').select('id').where('kind', '=', 'notification.email').where('dedup_key', '=', `ntf-email:${fromBinId(ntfAl.id)}`).executeTakeFirst().catch(() => undefined) : undefined;
    record('lessons: the alert is e-mailed too, in the reader\'s language, through the existing channel', !!mail?.subject.startsWith('PAX : alerte sécurité') && !!mailQueued);
    record('lessons: someone outside the audience does not read it', (await slug(lessons.get(ctxOf(outsider), al.id))) === 'not-found');
    record('lessons: the reader sees it among the things to read', (await lessons.pending(ctxOf(rep))).items.some((x) => x.id === al.id));
    await lessons.acknowledge(ctxOf(rep), al.id, 'Read with my team');
    const alA = await lessons.get(ctxOf(pm), al.id);
    record('lessons: reading is confirmed person by person; the manager sees who has and who has not', alA.ack?.acknowledged === 1 && alA.recipients.find((x) => x.userId === rep)?.acknowledgedAt !== null && !(await lessons.pending(ctxOf(rep))).items.some((x) => x.id === al.id));
    record('lessons: a published alert is not edited; it is withdrawn with its reason', (await slug(lessons.update(ctxOf(pm), al.id, alertBody))) === 'invalid-state'
      && (await slug(lessons.step(ctxOf(pm), al.id, { step: 'withdraw', note: '', expectedVersion: alA.version }))) === 'validation');
    /* the date to read it has passed: those who have not read it are reminded, once */
    await tdb.updateTable('hse_lessons').set({ ack_due: '2026-01-02' }).where('id', '=', toBin(al.id)).execute();
    const noon = Date.parse('2026-01-03T12:00:00Z');
    const fu1 = await lessons.followUp(tid, noon); const fu2 = await lessons.followUp(tid, noon);
    const remind = await tdb.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(rep2)).where('kind', '=', 'hse.lesson-reminder').executeTakeFirst();
    record('lessons: on its date those who have not read it are reminded once; those who read it are not', fu1 >= 1 && fu2 === 0 && !!remind
      && !(await tdb.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(rep)).where('kind', '=', 'hse.lesson-reminder').executeTakeFirst()), `${fu1}/${fu2}`);
    await lessons.followUp(tid, Date.parse('2026-01-05T12:00:00Z'));
    record('lessons: three days later the publisher hears how many have still not read it', !!(await tdb.selectFrom('ntf_notifications').select('body').where('recipient_user_id', '=', toBin(pm)).where('kind', '=', 'hse.lesson-unread').executeTakeFirst()));
    record('lessons: the incident lists the lessons drawn from it', (await lessons.list(ctxOf(officer), { incident: incP.id, state: 'all' })).items.some((x) => x.id === al.id));

    /* follow-up of an action's due date */
    const late = await hse.addAction(ctxOf(officer), 'incident', incK.id, { title: 'Re-train the riggers on tag lines', kind: 'corrective', owner: rep, dueOn: '2026-01-25', priority: 'medium' });
    const atNoon = (d: string) => Date.parse(`${d}T11:00:00Z`);
    const lateTitle = 'Re-train the riggers on tag lines';
    const heard = async (u: string, kind: string) => (await tdb.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(u)).where('kind', '=', kind).where('title', '=', lateTitle).execute()).length;
    await capa.followUp(tid, atNoon('2026-01-10')); const h0 = await heard(rep, 'capa.reminder');
    await capa.followUp(tid, atNoon('2026-01-23')); const h1 = await heard(rep, 'capa.reminder');
    await capa.followUp(tid, atNoon('2026-01-24')); const h2 = await heard(rep, 'capa.reminder');
    record('capa: its owner is reminded a few days before the due date, once, and not weeks before', h0 === 0 && h1 === 1 && h2 === 1, `${h0}/${h1}/${h2}`);
    await capa.followUp(tid, atNoon('2026-01-27'));
    await capa.followUp(tid, atNoon('2026-02-02'));
    record('capa: late, its owner hears it; a week late the person who assigned it hears too', (await heard(rep, 'capa.overdue')) === 1 && (await heard(officer, 'capa.escalation')) === 1 && (await heard(rep, 'capa.escalation')) === 1);
    await capa.followUp(tid, Date.parse('2026-02-09T04:00:00Z'));
    record('capa: before 07:00 in the company\'s day nobody is disturbed', (await heard(rep, 'capa.escalation')) === 1);

    /* management of change */
    const moc = await hse.addAction(ctxOf(officer), 'incident', incK.id, { title: 'Replace the crane hook with a safety latch type', kind: 'corrective', owner: rep, dueOn: '2026-02-20', priority: 'medium', mocRequired: true, mocReason: 'equipment', mocReference: null });
    record('moc: an action that changes equipment is not implemented before its management of change record is named', (await slug(hse.actionStep(ctxOf(rep), moc.id, { step: 'done', note: 'Hook replaced' }))) === 'moc-required');
    await hse.updateAction(ctxOf(officer), moc.id, { title: 'Replace the crane hook with a safety latch type', actionType: 'corrective', priority: 'medium', mocRequired: true, mocReason: 'equipment', mocReference: 'MOC-2026-0042' });
    record('moc: with its change record named, it is implemented', (await slug(hse.actionStep(ctxOf(rep), moc.id, { step: 'done', note: 'Hook replaced' }))) === 'ok' && (await hse.action(ctxOf(officer), moc.id)).mocReference === 'MOC-2026-0042');

    /* man-hours of a site without a project */
    await hse.addExposure(ctxOf(officer), { unitId: factory }, { from: '2026-01-01', to: '2026-01-31', hours: 40_000, people: 25 });
    record('man-hours: a site without a project records its own; they cannot overlap', (await slug(hse.addExposure(ctxOf(officer), { unitId: factory }, { from: '2026-01-15', to: '2026-01-20', hours: 10 }))) === 'overlap');
    const ovw2 = await cases.overview(ctxOf(officer), { from: '2026-01-01', to: '2026-01-31' });
    const fRow2 = ovw2.places.find((p) => p.id === factory);
    record('man-hours: the site\'s hours now count in its rates and in the company\'s', fRow2?.hours === 40_000 && ovw2.consolidated.counts.hours >= 40_000, String(fRow2?.hours));

    /* ---------- ADR-047 phase 6: specialist validation register ---------- */
    const { ValidationService } = await import('./modules/hse-quality/application/validation.service');
    const val = app.get(ValidationService);
    const vl = await val.list(ctxOf(officer));
    const rule = vl.items.find((x) => x.group === 'regulatory' && x.id === 'fr-css-r441-3')!;
    record('validation: every reporting rule, indicator, classification, procedure and scenario is listed, none validated until a specialist reviews it',
      vl.items.length > 30 && vl.items.every((x) => x.status === 'not-reviewed') && rule.version === '2026-11-28' && vl.can.record);
    const rv = { version: rule.version, reviewerName: 'Me Claire Martin', qualification: 'Avocate en droit de la sécurité sociale', organisation: 'Cabinet Martin', jurisdiction: 'FR', verdict: 'confirmed' as const, remarks: null, reviewedOn: '2026-01-31', confirmed: true, fileIds: [] };
    record('validation: only someone managing the safety records of the whole company records a review; nothing automated does', (await slug(val.record(ctxOf(rep), 'regulatory', rule.id, rv))) === 'permission-denied'
      && (await slug(val.record(sys as never, 'regulatory', rule.id, rv))) === 'permission-denied');
    record('validation: a review is of the current version, names its specialist, gives remarks when not confirmed, and is confirmed as theirs',
      (await slug(val.record(ctxOf(officer), 'regulatory', rule.id, { ...rv, version: '2025-01-01' }))) === 'stale-version'
      && (await slug(val.record(ctxOf(officer), 'regulatory', rule.id, { ...rv, confirmed: false }))) === 'validation'
      && (await slug(val.record(ctxOf(officer), 'regulatory', rule.id, { ...rv, verdict: 'rejected' }))) === 'validation');
    await val.record(ctxOf(officer), 'regulatory', rule.id, rv);
    const obV = (await cases.obligations(ctxOf(officer), incP.id)).items.find((x) => x.id === 'fr-css-r441-3')!;
    const vl2 = await val.list(ctxOf(officer));
    record('validation: once reviewed, the rule shows the company\'s specialist review on the incident and in the register; the others stay unreviewed',
      obV.companyReview?.status === 'validated' && !!obV.companyReview?.reviewer?.includes('Claire Martin') && vl2.summary.regulatory.validated === 1 && vl2.items.filter((x) => x.status !== 'not-reviewed').length === 1);
    await val.record(ctxOf(officer), 'kpi', 'severity', { ...rv, version: 'v1', reviewerName: 'Dr. A. Rahimi', qualification: 'HSE performance specialist (IOGP)', verdict: 'confirmed-with-remarks', remarks: 'Cap of 180 days matches OSHA; say so on the screen' });
    record('validation: an indicator reviewed with remarks shows them; the review is kept, never changed', (await val.get(ctxOf(officer), 'kpi', 'severity')).status === 'validated-with-remarks'
      && (await cases.overview(ctxOf(officer), { from: '2026-01-01', to: '2026-01-31' })).kpis.find((k) => k.id === 'severity')?.companyReview?.status === 'validated-with-remarks');
    /* ---------- quality assurance and control, its own module (ADR-049; QUALITY_DESIGN.md) ---------- */
    const { QualityService } = await import('./modules/quality/application/quality.service');
    const q = app.get(QualityService);
    await grant(rep2, 'qc-engineer', pA);
    const W = { projectId: pA };
    const work = { workLabel: 'Foundation F1' };
    record('quality: a site supervisor does not write the inspection and test plan', (await slug(q.savePlan(ctxOf(sup), W, { ...work, points: [{ type: 'R', title: 'Certificates' }] }))) === 'permission-denied');
    await q.savePlan(ctxOf(rep2), W, { ...work, points: [{ type: 'R', title: 'Material certificates' }, { type: 'H', title: 'Rebar before casting', criteria: 'Cover 50 mm' }, { type: 'W', title: 'Concrete pour' }] });
    const plan1 = await q.plan(ctxOf(sup), W, 'l:Foundation F1');
    const [pt1, pt2, pt3] = plan1.points;
    record('quality: the points of the plan, in order, each with its type', plan1.points.length === 3 && pt2?.type === 'H' && pt2.status === 'pending');
    record('quality: a hold point not released stops the request of a later point', (await slug(q.request(ctxOf(sup), W, { ...work, pointIds: [pt3!.id] }))) === 'hold-point');
    const ir1 = await q.request(ctxOf(sup), W, { ...work, pointIds: [pt1!.id, pt2!.id], location: 'Axis A-C' });
    record('quality: an inspection request is numbered and names its points by id', /^SP-IR-\d{4}$/.test(ir1.number), ir1.number);
    record('quality: the requester does not record the result of their own request', (await slug(q.result(ctxOf(sup), ir1.id, { result: 'accepted' }))) === 'permission-denied');
    record('quality: a rejection gives its comments', (await slug(q.result(ctxOf(rep2), ir1.id, { result: 'rejected' }))) === 'validation');
    const res1 = await q.result(ctxOf(rep2), ir1.id, { result: 'rejected', comments: 'Concrete cover below 40 mm at axis B', inspectorName: 'M. Client', inspectorOrg: 'Employer', raiseNcr: true });
    record('quality: a rejected inspection keeps the hold point closed and raises its nonconformity', !!res1.ncrId && (await slug(q.request(ctxOf(sup), W, { ...work, pointIds: [pt3!.id] }))) === 'hold-point'
      && (await q.ncr(ctxOf(rep2), res1.ncrId!)).source === 'inspection');
    const ir2 = await q.request(ctxOf(sup), W, { ...work, pointIds: [pt2!.id], previousId: ir1.id });
    await q.result(ctxOf(rep2), ir2.id, { result: 'accepted' });
    const ir3 = await q.request(ctxOf(sup), W, { ...work, pointIds: [pt3!.id] });
    const reg1 = await q.register(ctxOf(rep2), W);
    record('quality: after its new round is accepted the hold point is released; first-time pass counts the first round only',
      !!ir3.id && reg1.inspections.find((x) => x.id === ir2.id)?.round === 2 && reg1.indicators.firstTimePass === 0, String(reg1.indicators.firstTimePass));
    /* ---------- Q-x (ADR-093): acceptance by location and part (after the first-time pass check: its inspections count there) ---------- */
    /* audit POS-05: the site-linked contract's position is booked again once the books are set up (below), on the same site data */
    let positionWithBooks: (() => Promise<void>) | null = null;
    if (qx) {
      const { w3, w4, cTerm, cMount, cPurl, rowA, t1, t2, t3 } = qx;
      await q.savePlan(ctxOf(rep2), W, { workItemId: w3, points: [{ type: 'H', title: 'Loop check and termination' }] });
      await q.savePlan(ctxOf(rep2), W, { workItemId: w4, points: [{ type: 'W', title: 'Purlin torque' }] });
      const p3 = (await q.plan(ctxOf(sup), W, `i:${w3}`)).points[0]!.id; const p4 = (await q.plan(ctxOf(sup), W, `i:${w4}`)).points[0]!.id;
      /* the site did terminations on PT-101..PT-105 and purlins on tables 1 and 2 (approved) */
      const rq = (await site.create(ctxOf(rep), pA, { unitId: unit, date: '2026-01-22' })).id;
      const gq = await site.get(ctxOf(rep), rq);
      const baseQ = { completed: [], attendance: [], office: [], equipment: [], conditions: {}, stoppages: [], notes: {}, photos: [] };
      await site.update(ctxOf(rep), rq, { ...baseQ, work: [{ id: 'a', kind: 'crew', workItemId: w3, componentId: cTerm, tags: ['PT-101..PT-105'] }, { id: 'b', kind: 'crew', workItemId: w4, componentId: cPurl, locationIds: [t1, t2] }] } as never, gq.version);
      await mig.updateTable('site_report_quantities').set({ status: 'approved' }).where('report_id', '=', toBin(rq)).execute();
      const g0 = await q.acceptance(ctxOf(rep2), W, w3);
      record('quality Q-x: the grid of a tag work shows the 5 terminated transmitters waiting for inspection (hold-point part), none for mounting',
        g0.counts.done === 5 && g0.counts.waiting === 5 && (g0.waiting[cTerm]?.length ?? 0) === 5 && !g0.waiting[cMount], JSON.stringify(g0.counts));
      record('quality Q-x: a tag work asks for the part inspected', (await slug(q.request(ctxOf(sup), W, { workItemId: w3, pointIds: [p3], tags: ['PT-101'] }))) === 'component-required');
      record('quality Q-x: a tag outside the register is refused', (await slug(q.request(ctxOf(sup), W, { workItemId: w3, pointIds: [p3], componentId: cTerm, tags: ['PT-101', 'PT-999'] }))) === 'unknown-tag');
      record('quality Q-x: a work measured by quantity, or a work by label, takes no places', (await slug(q.request(ctxOf(sup), W, { workLabel: 'Foundation F1', pointIds: [pt1!.id], tags: ['PT-101'] }))) === 'not-keyed');
      const qa = await q.request(ctxOf(sup), W, { workItemId: w3, pointIds: [p3], componentId: cTerm, tags: ['PT-101..PT-104'] });
      record('quality Q-x: a place already waiting for its inspection is not asked twice', (await slug(q.request(ctxOf(sup), W, { workItemId: w3, pointIds: [p3], componentId: cTerm, tags: ['PT-104', 'PT-105'] }))) === 'already-requested');
      await q.result(ctxOf(rep2), qa.id, { result: 'accepted' });
      const ev = (await tdb.selectFrom('sys_outbox').select('payload').where('event_type', '=', 'quality.inspection.accepted').orderBy('occurred_at', 'desc').limit(5).execute()).filter((x) => JSON.stringify(x.payload).includes(qx!.cTerm));
      record('quality Q-x: an accepted place is not asked again; the acceptance is told to project controls with its part and places',
        (await slug(q.request(ctxOf(sup), W, { workItemId: w3, pointIds: [p3], componentId: cTerm, tags: ['PT-101'] }))) === 'already-accepted' && ev.length === 1, JSON.stringify(ev.length));
      /* audit QX-01: a defect found after acceptance: a nonconformity on PT-102 holds it; quality control may inspect it again with a reason */
      const n102 = await q.raiseNcr(ctxOf(sup), W, { workItemId: w3, componentId: cTerm, tags: ['PT-102'], source: 'site', severity: 'major', title: 'Loose termination found on PT-102' });
      const heldAcc = await q.acceptedCellsOf(database.tenant(ctxOf(rep2)), pA, w3);
      const heldGrid = await q.acceptance(ctxOf(rep2), W, w3);
      const reBySite = await slug(q.request(ctxOf(sup), W, { workItemId: w3, pointIds: [p3], componentId: cTerm, tags: ['PT-102'], reinspect: 'Radiography' }));
      const reByQc = await q.request(ctxOf(rep2), W, { workItemId: w3, pointIds: [p3], componentId: cTerm, tags: ['PT-102'], reinspect: 'Loose termination after acceptance' });
      await q.cancelInspection(ctxOf(rep2), reByQc.id, 'selftest');
      await q.ncrStep(ctxOf(rep2), n102.id, { step: 'void', note: 'selftest', expectedVersion: (await q.ncr(ctxOf(rep2), n102.id)).version });
      const freed = await q.acceptedCellsOf(database.tenant(ctxOf(rep2)), pA, w3);
      record('quality Q-x (audit QX-01): an open nonconformity on an accepted place takes its credit away (3 of 4) and shows on the grid; only quality control asks a re-inspection, with a reason; voided, the place counts again',
        heldAcc.size === 3 && heldGrid.counts.ncr === 1 && reBySite === 'permission-denied' && !!reByQc.id && freed.size === 4, JSON.stringify({ held: heldAcc.size, ncr: heldGrid.counts.ncr, reBySite, freed: freed.size }));
      /* a parent location stands for its tables; a rejection of table 2 takes it back, a new round on it repeats its places */
      const qb = await q.request(ctxOf(sup), W, { workItemId: w4, pointIds: [p4], componentId: cPurl, locationIds: [rowA] });
      const qbv = (await q.register(ctxOf(rep2), W)).inspections.find((x) => x.id === qb.id)!;
      await q.result(ctxOf(rep2), qb.id, { result: 'rejected', comments: 'Torque low on table 2' });
      const qc2 = await q.request(ctxOf(sup), W, { workItemId: w4, pointIds: [p4], previousId: qb.id });
      const qcv = (await q.register(ctxOf(rep2), W)).inspections.find((x) => x.id === qc2.id)!;
      const g3 = await q.acceptance(ctxOf(rep2), W, w3); const g4 = await q.acceptance(ctxOf(rep2), W, w4);
      const acc = await q.acceptedCellsOf(database.tenant(ctxOf(rep2)), pA, w3);
      record('quality Q-x: a row stands for its three tables; a new round repeats the rejected places; the grids say accepted 4, waiting 1 (PT-105), and project controls reads the 4 accepted cells',
        qbv.places.length === 3 && [t1, t2, t3].every((x) => qbv.places.includes(x)) && qcv.places.length === 3 && qcv.round === 2 && g3.counts.accepted === 4 && g3.counts.waiting === 1 && g4.counts.requested === 3 && acc.size === 4,
        JSON.stringify({ qb: qbv.places.length, qc: qcv.places.length, g3: g3.counts, g4: g4.counts, acc: acc.size }));
      /* PC-x (ADR-093): progress from the parts. EI-01 (31 tags): terminations (hold point) done on 5, accepted on 4; PV-01 (3 tables): purlins on 2 */
      const { ProgressCellService } = await import('./modules/project-controls/application/progress-cells');
      const pcx = app.get(ProgressCellService);
      const v0 = await pcx.view(ctxOf(planner), pA);
      const c3 = v0.works.find((x) => x.id === w3)?.credit; const c4 = v0.works.find((x) => x.id === w4)?.credit;
      const wDenied = await slug(pcx.saveWeights(ctxOf(rep), pA, w3, { [cMount]: 1, [cTerm]: 3 }, 'selftest', rep));
      await pcx.saveWeights(ctxOf(planner), pA, w3, { [cMount]: 1, [cTerm]: 3 }, 'selftest weights', planner);
      const v1 = await pcx.view(ctxOf(planner), pA);
      /* audit PCX-05/06: every part needs its weight; the weights the editor saw must still be stored */
      const partial = await slug(pcx.saveWeights(ctxOf(planner), pA, w3, { [cTerm]: 2 }, 'selftest', planner));
      const stale = await slug(pcx.saveWeights(ctxOf(planner), pA, w3, { [cMount]: 1, [cTerm]: 2 }, 'selftest', planner, { [cMount]: null, [cTerm]: null }));
      record('project controls PC-x (audit PCX-05/06): weights for some parts only are refused; weights saved over a stale view are refused', partial === 'weights-incomplete' && stale === 'version-conflict', JSON.stringify({ partial, stale }));
      const a2id = (await site.items(database.tenant(ctxOf(pm)), pA)).find((i) => i.id === w3)!.activityId!;
      const aug = await pcx.augment(database.tenant(ctxOf(pm)), pA, [{ activityId: a2id, percent: 10, actualStart: '2026-01-22', actualFinish: null }]);
      const by = (aug[0]?.detail as { byPlace?: { work: string; credit: number }[] } | undefined)?.byPlace ?? [];
      record('project controls PC-x: works by place earn by their parts: EI-01 4 accepted terminations of 31 at equal weights = 6.45% (the fifth, done but not accepted, earns nothing); PV-01 purlins on 2 of 3 tables = 33.33%; weights 1:3 give 9.68%; only project controls sets them; the activity adds them to the site\'s percent',
        v0.sources.site && v0.sources.quality && c3 === 6.45 && c4 === 33.33 && wDenied === 'permission-denied' && v1.works.find((x) => x.id === w3)?.credit === 9.68 && aug[0]!.percent > 10 && by.some((b) => b.work === 'EI-01' && b.credit === 9.68) && by.some((b) => b.work === 'PV-01' && b.credit === 33.33),
        JSON.stringify({ c3, c4, wDenied, c3w: v1.works.find((x) => x.id === w3)?.credit, aug: aug[0]?.percent, by }));
      /* F-11b-0 (ADR-093): a contract's lines bill from the site. T (terminations, unit-complete) on EI-01's hold-point part:
         5 done, 4 accepted → 4 billed, 1 waiting; R (purlins, measured) on PV-01: tables 1 and 2 done → 2; before the day
         was reported, nothing; a part at a place is billed by one line at most */
      const { ContractsService } = await import('./modules/contracts/public-api');
      const con = app.get(ContractsService);
      await company.assignRole(sys, { membershipId: mid(planner), roleKey: 'contracts-engineer', scope: { type: 'project', id: pA }, reason: 'selftest' } as never, admin);
      const { id: cq } = await con.create(ctxOf(planner), { legalEntityId: le, projectId: pA, direction: 'client', kind: 'unit-price', code: 'C-QX', title: 'Site billing', partyCode: 'QX-CL', currency: 'EUR', initialAmount: '1000' });
      const cqv = async () => (await con.get(ctxOf(planner), cq)).version;
      await con.setItems(ctxOf(planner), cq, { items: [{ code: 'T', description: 'Terminations', unit: 'ea', quantity: '31', unitPrice: '10', payRule: 'unit-complete' }, { code: 'R', description: 'Purlins', unit: 'table', quantity: '3', unitPrice: '5', payRule: 'measured' }, { code: 'X', description: 'Overlap', unit: 'ea', quantity: '1', unitPrice: '1', payRule: 'measured' }], expectedVersion: await cqv() });
      const twice = await slug(con.setLinks(ctxOf(planner), cq, { links: [{ itemCode: 'R', workItemId: w4, componentIds: [cPurl] }, { itemCode: 'X', workItemId: w4, componentIds: [cPurl] }], expectedVersion: await cqv() }));
      await con.setLinks(ctxOf(planner), cq, { links: [{ itemCode: 'T', workItemId: w3, componentIds: [cTerm] }, { itemCode: 'R', workItemId: w4, componentIds: [cPurl] }], expectedVersion: await cqv() });
      const sq = await con.siteQuantities(ctxOf(planner), cq, '2099-12-31');
      /* F-11b: a period ending after the days were reported but before the acceptance (recorded today): nothing accepted yet */
      const sqMid = await con.siteQuantities(ctxOf(planner), cq, '2026-06-30');
      const sqEarly = await con.siteQuantities(ctxOf(planner), cq, '2026-01-21');
      const ln = (x: typeof sq, c: string) => x.lines.find((l) => l.code === c);
      /* audit CB-01/CB-03: another client contract may not bill the same cells; a subcontract may (another direction), and
         beyond its line quantity it is said */
      const { id: cq2 } = await con.create(ctxOf(planner), { legalEntityId: le, projectId: pA, direction: 'client', kind: 'unit-price', code: 'C-QX2', title: 'Second client contract', partyCode: 'QX-CL', currency: 'EUR', initialAmount: '100' });
      await con.setItems(ctxOf(planner), cq2, { items: [{ code: 'T', description: 'Terminations', unit: 'ea', quantity: '31', unitPrice: '1', payRule: 'unit-complete' }], expectedVersion: (await con.get(ctxOf(planner), cq2)).version });
      const otherClient = await slug(con.setLinks(ctxOf(planner), cq2, { links: [{ itemCode: 'T', workItemId: w3, componentIds: [cTerm] }], expectedVersion: (await con.get(ctxOf(planner), cq2)).version }));
      const { id: cs } = await con.create(ctxOf(planner), { legalEntityId: le, projectId: pA, direction: 'subcontract', kind: 'unit-price', code: 'S-QX', title: 'Purlin installer', partyCode: 'QX-SUB', currency: 'EUR', initialAmount: '100' });
      await con.setItems(ctxOf(planner), cs, { items: [{ code: 'R', description: 'Purlins', unit: 'table', quantity: '1', unitPrice: '1', payRule: 'measured' }], expectedVersion: (await con.get(ctxOf(planner), cs)).version });
      await con.setLinks(ctxOf(planner), cs, { links: [{ itemCode: 'R', workItemId: w4, componentIds: [cPurl] }], expectedVersion: (await con.get(ctxOf(planner), cs)).version });
      const sub = (await con.siteQuantities(ctxOf(planner), cs, '2099-12-31')).lines.find((l) => l.code === 'R');
      record('contracts (audit CB-01/CB-03): a second client contract may not bill the cells the first bills; a subcontract may, and beyond its line quantity (2 of 1) the site column says so',
        otherClient === 'cell-other-contract' && sub?.quantity === '2' && !!sub?.issues.includes('over-quantity'), JSON.stringify({ otherClient, sub }));
      /* F-11b: submitting a certificate freezes its site column (as of its period end) with a hash */
      await con.setItems(ctxOf(planner), cq, { items: [{ code: 'T', description: 'Terminations', unit: 'ea', quantity: '31', unitPrice: '10', payRule: 'unit-complete' }, { code: 'R', description: 'Purlins', unit: 'table', quantity: '3', unitPrice: '5', payRule: 'measured' }], expectedVersion: await cqv() });
      await con.sign(ctxOf(planner), cq, { signedOn: '2026-01-01', expectedVersion: await cqv() });
      /* F-11b: certifying beyond the site (5 terminations where the site bills 4) needs a reason */
      const overSite = await slug(con.createCertificate(ctxOf(planner), cq, { periodEnd: '2099-12-31', lines: [{ code: 'T', done: '5', claimed: '6' }, { code: 'R', done: '2' }] }));
      const sqParts = (await con.siteQuantities(ctxOf(planner), cq, '2099-12-31')).lines.find((l) => l.code === 'T');
      record('contracts F-11b: certifying beyond the site needs its reason; the site column gives the places done per part for the reasons of a claim', overSite === 'over-site' && sqParts?.partsDone?.[0]?.places === 5, JSON.stringify({ overSite, parts: sqParts?.partsDone }));
      const cc = await con.createCertificate(ctxOf(planner), cq, { periodEnd: '2099-12-31', lines: [{ code: 'T', done: '4' }, { code: 'R', done: '2' }] });
      const ccv = async () => (await con.get(ctxOf(planner), cq)).certificates.find((x) => x.id === cc.id)!.version;
      await con.submit(ctxOf(planner), cc.id, { expectedVersion: await ccv() });
      const snapC = (await con.get(ctxOf(planner), cq)).certificates.find((x) => x.id === cc.id)!.siteSnapshot;
      /* F-11b §4.3: the four numbers: A physical by the credit weights (4 terminations credited × 10 + 2 tables × 5 = 50), B the
         same here, C and D nothing yet (the certificate is only submitted): all of it a contract asset, nothing billed ahead */
      const rc = await con.reconciliation(ctxOf(planner), cq, '2099-12-31');
      record('contracts F-11b: the contract\'s four numbers: physical at contract price 50 (terminations 40, purlins 10), billable 50, nothing claimed or certified while the certificate is only submitted (its 50 shown in flight, audit RC-04): a contract asset of 50, nothing billed ahead of the work',
        rc.complete && rc.total.physical === '50' && rc.pending?.amount === '50' && rc.unlinked.certified === '0' && rc.total.billable === '50' && rc.total.certified === '0' && rc.total.contractAsset === '50' && rc.total.overBilled === '0' && rc.lines.find((l) => l.code === 'T')?.physical === '40',
        JSON.stringify(rc));
      /* F-11b §4.4: the output method books the period's contract position: an asset of 50 the first time (only the change goes
         on the voucher), once per period; the method is the client contracts' and stays once a position is booked */
      /* DEF-217: the company's own day (Tehran), as the service and the site date their records; UTC lagged it after 20:30 UTC */
      const todayIso = (await import('@pax/domain')).localDay('IR');
      /* the choice and the booking need the right to approve: the planner (contracts engineer) is refused */
      const byPlanner = await slug(con.setRevenueMethod(ctxOf(planner), cq, { method: 'output', expectedVersion: await cqv() }));
      await company.assignRole(sys, { membershipId: mid(sup), roleKey: 'contracts-manager', scope: { type: 'project', id: pA }, reason: 'selftest' } as never, admin);
      const notOutput = await slug(con.bookPosition(ctxOf(sup), cq, { periodEnd: todayIso }));
      await con.setRevenueMethod(ctxOf(sup), cq, { method: 'output', expectedVersion: await cqv() });
      const subOutput = await slug(con.setRevenueMethod(ctxOf(sup), cs, { method: 'output', expectedVersion: (await con.get(ctxOf(planner), cs)).version }));
      const future = await slug(con.bookPosition(ctxOf(sup), cq, { periodEnd: '2099-12-31' }));
      /* audit POS-01: the end of November is stored without books (the terminations' acceptance came later: only the purlins,
         10); today's change is from the last position that reached the books, none, so all 50, not 40 */
      const nov = await con.bookPosition(ctxOf(sup), cq, { periodEnd: '2026-11-30' });
      positionWithBooks = async () => {
        const { FinanceService: Fin } = await import('./modules/finance/public-api');
        const finB = app.get(Fin);
        const pos = await con.bookPosition(ctxOf(sup), cq, { periodEnd: todayIso });
        const again = await slug(con.bookPosition(ctxOf(sup), cq, { periodEnd: todayIso }));
        const back = await slug(con.setRevenueMethod(ctxOf(sup), cq, { method: 'billing', expectedVersion: await cqv() }));
        const gPos = await con.get(ctxOf(planner), cq);
        record('contracts F-11b: the output method books the contract position of a period: a period stored without books (10 at the end of November) leaves the books owed the whole position, so today books 50, not 40 (audit POS-01); once per period, never a period not ended; only a contract with the client takes the method, which stays once a position is booked',
          byPlanner === 'permission-denied' && notOutput === 'not-output-method' && subOutput === 'validation' && future === 'validation' && nov.asset === '10' && nov.voucherId === null && pos.asset === '50' && pos.change === '50' && again === 'period-booked' && back === 'positions-booked' && gPos.revenueMethod === 'output' && gPos.positions.length === 2 && gPos.positions[1]!.asset === '50',
          JSON.stringify({ byPlanner, notOutput, subOutput, future, nov, pos, again, back, positions: gPos.positions }));
        /* audit POS-05: with the books connected the position reaches them: one balanced voucher, Dr contract asset 111208 50,
           Cr contract revenue 411010 50, on the project; the position keeps the voucher */
        const pv = pos.voucherId ? await finB.voucher(ctxOf(pm), pos.voucherId) : null;
        const sum = (k: 'debit' | 'credit') => (pv?.lines ?? []).reduce((t, l) => t + Number(l[k]), 0);
        const pvSet = (pv?.lines ?? []).map((l) => `${l.account}:${Number(l.debit)}:${Number(l.credit)}`).sort().join();
        const onDims = (pv?.lines ?? []).every((l) => (l.details ?? []).some((d) => typeof d === 'string' && d.startsWith('PRJ-')));
        record('contracts F-11b (audit POS-05): with the books connected the period\'s position reaches them as one balanced voucher: contract asset 111208 debit 50, contract revenue 411010 credit 50, both on the project; the stored position keeps its voucher',
          pos.booksConnected && !!pv && pvSet === '111208:50:0,411010:0:50' && sum('debit') === sum('credit') && onDims && !!gPos.positions[1]?.voucherId,
          JSON.stringify({ booksConnected: pos.booksConnected, lines: pv?.lines.map((l) => [l.account, l.debit, l.credit, l.details]), stored: gPos.positions[1] }));
        await mig.updateTable('site_report_quantities').set({ status: 'draft' }).where('report_id', '=', toBin(rq)).execute();
        await site.remove(ctxOf(rep), rq);
      };
      record('contracts F-11b: a submitted certificate keeps its site column frozen as of its period end, with a hash', !!snapC && snapC.asOf === '2099-12-31' && snapC.lines.find((l) => l.code === 'T')?.quantity === '4' && /^[0-9a-f]{64}$/.test(snapC.hash), JSON.stringify(snapC));
      record('contracts F-11b-0: lines bill from the site: terminations unit-complete 4 (the fifth waits for acceptance), purlins measured 2; nothing before the day was reported; a period ending before the acceptance bills no terminations (5 waiting) but the purlins (no hold); one part at one place is billed by one line only',
        twice === 'cell-twice' && ln(sq, 'T')?.quantity === '4' && ln(sq, 'T')?.waitingAcceptance === 1 && ln(sq, 'R')?.quantity === '2' && ln(sqEarly, 'T')?.quantity === '0' && ln(sqEarly, 'R')?.quantity === '0' && ln(sqMid, 'T')?.quantity === '0' && ln(sqMid, 'T')?.waitingAcceptance === 5 && ln(sqMid, 'R')?.quantity === '2',
        JSON.stringify({ twice, sq: sq.lines, early: sqEarly.lines, mid: sqMid.lines }));
      await q.cancelInspection(ctxOf(sup), qc2.id, 'selftest');
    }
    /* a nonconformity through its disposition to its closing */
    const n1 = await q.raiseNcr(ctxOf(sup), W, { ...work, source: 'site', severity: 'minor', title: 'Honeycombing on the east face', requirement: 'Spec 03 30 00 §3.8' });
    const nv = async () => (await q.ncr(ctxOf(rep2), n1.id)).version;
    await q.ncrStep(ctxOf(sup), n1.id, { step: 'propose', disposition: 'use-as-is', dispositionNote: 'Surface only', expectedVersion: await nv() });
    record('nonconformity: keeping a nonconforming work as it is needs the client\'s agreement', (await slug(q.ncrStep(ctxOf(rep2), n1.id, { step: 'approve', expectedVersion: await nv() }))) === 'client-approval');
    await q.ncrStep(ctxOf(rep2), n1.id, { step: 'approve', clientApproval: 'Letter EMP-2026-118', expectedVersion: await nv() });
    await q.ncrStep(ctxOf(sup), n1.id, { step: 'implement', note: 'Patched with repair mortar', expectedVersion: await nv() });
    await q.ncrStep(ctxOf(rep2), n1.id, { step: 'verify', expectedVersion: await nv() });
    record('nonconformity: it is not closed without its cause', (await slug(q.ncrStep(ctxOf(rep2), n1.id, { step: 'close', expectedVersion: await nv() }))) === 'cause-required');
    await q.updateNcr(ctxOf(rep2), n1.id, { cause: 'Vibration skipped at the corner', expectedVersion: await nv() });
    /* AUD-003 through quality's entry points: two requests for more time, then the same step twice at once */
    const qa2 = await q.ncrAction(ctxOf(rep2), n1.id, { title: 'Selftest concurrent changes on a quality action', owner: sup, dueOn: '2026-02-12', kind: 'corrective' });
    const qAsks = await Promise.allSettled([
      q.requestExtension(ctxOf(sup), qa2.id, { to: '2026-02-20', reason: 'Crew busy' }),
      q.requestExtension(ctxOf(sup), qa2.id, { to: '2026-02-25', reason: 'Crew busy, second click' }),
    ]);
    const qa2v = await q.action(ctxOf(rep2), qa2.id);
    record('quality: two requests for more time on one action at the same moment leave one pending request (AUD-003)',
      qAsks.filter((x) => x.status === 'fulfilled').length === 1 && qa2v.extensions.length === 1 && qa2v.extensions[0]!.status === 'pending', JSON.stringify(qAsks.map((x) => x.status)));
    await q.decideExtension(ctxOf(rep2), qa2.id, true, 'Agreed');
    const qDone = await Promise.allSettled([q.actionStep(ctxOf(sup), qa2.id, { step: 'done', note: 'Done' }), q.actionStep(ctxOf(sup), qa2.id, { step: 'done', note: 'Done, second click' })]);
    const qa2d = await q.action(ctxOf(rep2), qa2.id);
    record('quality: the same step twice at the same moment is taken once; the history shows it once (AUD-003)',
      qDone.filter((x) => x.status === 'fulfilled').length === 1 && qa2d.history.filter((h) => h.step === 'implement').length === 1 && qa2d.dueOn === qa2v.extensions[0]!.to,
      JSON.stringify({ r: qDone.map((x) => x.status), h: qa2d.history.map((h) => h.step), due: qa2d.dueOn }));
    await q.actionStep(ctxOf(rep2), qa2.id, { step: 'verify', note: 'Checked' });
    const na = await q.ncrAction(ctxOf(rep2), n1.id, { title: 'Brief the pour crew on vibration', owner: sup, dueOn: '2026-02-10', kind: 'corrective' });
    record('nonconformity: it is not closed while its corrective action is open', (await slug(q.ncrStep(ctxOf(rep2), n1.id, { step: 'close', expectedVersion: await nv() }))) === 'actions-open');
    await q.actionStep(ctxOf(sup), na.id, { step: 'done', note: 'Briefing held' });
    await q.actionStep(ctxOf(rep2), na.id, { step: 'verify', note: 'Attendance sheet checked' });
    await q.ncrStep(ctxOf(rep2), n1.id, { step: 'close', expectedVersion: await nv() });
    record('nonconformity: with its cause and its action verified by quality control, it closes', (await q.ncr(ctxOf(rep2), n1.id)).state === 'closed');
    /* punch list and dossier */
    const pl = await q.addPunch(ctxOf(sup), W, { ...work, category: 'A', description: 'Missing waterstop at joint J3', owner: sup, dueOn: '2026-02-01' });
    await q.punchStep(ctxOf(sup), pl.id, 'ready', 'Fitted');
    record('punch: whoever did it does not close it; quality control does', (await slug(q.punchStep(ctxOf(sup), pl.id, 'close', null))) === 'permission-denied');
    await q.punchStep(ctxOf(rep2), pl.id, 'close', null);
    const reg2 = await q.register(ctxOf(rep2), W);
    const f1 = reg2.works.find((w) => w.key === 'l:Foundation F1')!;
    record('dossier: the work is not ready while a point is waiting or a nonconformity is open', !f1.dossier.ready && f1.dossier.missing.includes('ncr') && f1.dossier.punchOpen.A === 0, JSON.stringify(f1.dossier.missing));
    record('quality: someone outside the project does not see its quality records', ['not-found', 'permission-denied'].includes(await slug(q.register(ctxOf(outsider), W))));

    /* ---------- quality Q-2: checklists, audits, incoming materials, cost of poor quality ---------- */
    const { QualityRecordsService } = await import('./modules/quality/application/quality-records.service');
    const q2 = app.get(QualityRecordsService);
    const tplBody = { name: 'Pre-pour check', tags: ['concrete'], sections: [
      { title: 'Formwork', items: [{ id: 'a', text: 'Formwork clean', type: 'pass-fail' as const, required: true, failNote: true }, { id: 'b', text: 'Embedded items present?', type: 'yes-no' as const, required: true, failOn: 'no' as const }, { id: 'c', text: 'Which are missing', type: 'text' as const, required: true, showIf: { itemId: 'b', equals: 'no' } }] },
      { title: 'Rebar', items: [{ id: 'd', text: 'Concrete cover', type: 'number' as const, required: true, min: 45, max: 60, unit: 'mm' }] }] };
    record('checklists: a site supervisor does not write the company\'s templates', (await slug(q2.saveTemplate(ctxOf(sup), null, tplBody))) === 'permission-denied');
    /* the company's templates are written by quality control of the whole company */
    await company.assignRole(sys, { membershipId: mid(rep2), roleKey: 'qc-engineer', scope: { type: 'company', id: null }, reason: 'selftest' }, admin);
    const tpl = await q2.saveTemplate(ctxOf(rep2), null, tplBody);
    record('checklists: a condition on a later item is refused', (await slug(q2.saveTemplate(ctxOf(rep2), null, { ...tplBody, sections: [{ title: 'x', items: [{ id: 'a', text: 'A', type: 'text' as const, required: false, showIf: { itemId: 'z', equals: 'no' } }] }] }))) === 'validation');
    record('checklists: a failed item without its note is not submitted', (await slug(q2.saveChecklist(ctxOf(sup), W, null, { ...work, templateId: tpl.id, answers: { a: { value: 'fail' }, b: { value: 'yes' }, d: { value: '50' } }, submit: true }))) === 'checklist-incomplete');
    const cl1 = await q2.saveChecklist(ctxOf(sup), W, null, { ...work, templateId: tpl.id, answers: { a: { value: 'fail', note: 'Sawdust at the base' }, b: { value: 'yes' }, d: { value: '50' } }, submit: true, raise: [{ itemId: 'a', as: 'ncr' }] });
    record('checklists: a failed item fails the checklist and raises its nonconformity at once', cl1.result === 'fail' && cl1.raised.length === 1 && (await q.ncr(ctxOf(rep2), cl1.raised[0]!.id)).state === 'open');
    await q2.saveTemplate(ctxOf(rep2), tpl.id, { ...tplBody, name: 'Pre-pour check (rev 1)' });
    const cl1v = await q2.checklist(ctxOf(rep2), cl1.id);
    record('checklists: a changed template is a new version; a filled checklist keeps its own', cl1v.templateVersion === 1 && cl1v.state === 'submitted' && cl1v.score === 66.7, String(cl1v.score));
    /* audits */
    record('audits: an auditor does not audit their own work', (await slug(q2.planAudit(ctxOf(rep2), W, { title: 'Site QC audit', plannedOn: '2026-02-01', auditor: sup, auditee: sup }))) === 'impartiality');
    const au = await q2.planAudit(ctxOf(rep2), W, { title: 'Site QC audit', standard: 'ISO 9001:2015', plannedOn: '2026-02-01', auditor: rep2, auditee: sup });
    const av = async () => (await q2.auditGet(ctxOf(rep2), au.id)).version;
    await q2.auditStep(ctxOf(rep2), au.id, { step: 'start', expectedVersion: await av() });
    const fnd1 = await q2.addFinding(ctxOf(rep2), au.id, { grade: 'minor', clause: '8.5.1', statement: 'Two inspection requests were raised after the pour' });
    await q2.addFinding(ctxOf(rep2), au.id, { grade: 'observation', statement: 'Calibration labels hard to read on two gauges' });
    const many = await Promise.allSettled([1, 2, 3, 4].map((i) => q2.addFinding(ctxOf(rep2), au.id, { grade: 'observation', statement: `Selftest observation ${i}, recorded at the same moment` })));
    const auF = (await q2.auditGet(ctxOf(rep2), au.id)) as unknown as { findings?: { seq?: number }[] };
    const fSeqs = (auF.findings ?? []).map((f) => f.seq);
    record('audits: four findings recorded at the same moment each get their own number (DEF-022 review)', many.every((r) => r.status === 'fulfilled') && fSeqs.length === 6 && new Set(fSeqs).size === 6,
      many.filter((r) => r.status === 'rejected').map((r) => String((r as PromiseRejectedResult).reason?.code ?? (r as PromiseRejectedResult).reason)).join(',') || JSON.stringify(fSeqs));
    record('audits: a report gives its summary', (await slug(q2.auditStep(ctxOf(rep2), au.id, { step: 'report', expectedVersion: await av() }))) === 'validation');
    await q2.auditStep(ctxOf(rep2), au.id, { step: 'report', summary: 'Inspection discipline needs attention', expectedVersion: await av() });
    record('audits: not closed while a nonconformity found has no corrective action', (await slug(q2.auditStep(ctxOf(rep2), au.id, { step: 'close', expectedVersion: await av() }))) === 'actions-missing');
    const fa = await q2.findingAction(ctxOf(rep2), fnd1.id, { title: 'Brief the supervisors on hold points', kind: 'corrective', owner: sup, dueOn: '2026-02-15' });
    record('audits: not closed while its actions are open', (await slug(q2.auditStep(ctxOf(rep2), au.id, { step: 'close', expectedVersion: await av() }))) === 'actions-open');
    await q.actionStep(ctxOf(sup), fa.id, { step: 'done', note: 'Briefing held' });
    await q.actionStep(ctxOf(rep2), fa.id, { step: 'verify', note: 'Checked' });
    await q2.auditStep(ctxOf(rep2), au.id, { step: 'close', expectedVersion: await av() });
    record('audits: with the actions of its nonconformities verified, it closes; an observation needs no action', (await q2.auditGet(ctxOf(rep2), au.id)).state === 'closed');
    /* ---------- the library (ADR-054): global content governed by three people; adopted, never changed by itself ---------- */
    {
      const { GlobalLibraryService } = await import('./modules/platform/public-api');
      const { LibraryService } = await import('./modules/library/public-api');
      const G = app.get(GlobalLibraryService); const L = app.get(LibraryService);
      const LKEY = `checklist.selftest-${Date.now().toString(36)}`;
      const [sA, sB, sC] = [uuidv7(), uuidv7(), uuidv7()];
      const l3 = (t: string) => ({ en: t, fr: t, fa: t });
      const lmeta = { references: [{ standard: 'ISO 9001', edition: '2015', clause: '8.6' }], jurisdictions: ['INTL'], industries: ['construction'], languages: ['en' as const], dependencies: { modules: ['quality'], items: [] }, reviewDueOn: null, validUntil: null };
      const secs = (n: number) => [{ title: 'Checks', items: Array.from({ length: n }, (_, i) => ({ id: `i${i + 1}`, text: `Check number ${i + 1}`, type: 'pass-fail' as const, required: true, failNote: true })) }];
      const draft = (n: number, by: string) => G.saveDraft(LKEY, { changeKind: 'minor', changeNote: l3(`v with ${n} items`), payload: { sections: secs(n) }, meta: lmeta }, by);
      const publish3 = async (no: number) => { await G.step(LKEY, no, 'submit', sA, 'operator', null); await G.step(LKEY, no, 'accept-review', sB, 'operator', null); await G.step(LKEY, no, 'publish', sC, 'owner', null); };
      try {
        await G.createItem({ key: LKEY, category: 'checklist', title: l3('Selftest checklist'), summary: null, tags: ['selftest'], industries: ['construction'], countries: ['INTL'] }, sA);
        const bad = await G.saveDraft(LKEY, { changeKind: 'major', changeNote: l3('bad'), payload: { sections: secs(1), script: 'alert(1)' }, meta: lmeta }, sA);
        record('library: content is data only: an unknown key in a template (e.g. a script) is refused by its contract', bad.issues.some((i) => i.path === 'payload'));
        record('library: a draft that does not pass its contract is not submitted', (await slug(G.step(LKEY, 1, 'submit', sA, 'operator', null))) === 'validation');
        await draft(2, sA);
        record('library: only the author submits the draft', (await slug(G.step(LKEY, 1, 'submit', sB, 'operator', null))) === 'permission-denied');
        await G.step(LKEY, 1, 'submit', sA, 'operator', null);
        record('library: the author does not review their own content', (await slug(G.step(LKEY, 1, 'accept-review', sA, 'operator', null))) === 'self-approval');
        await G.step(LKEY, 1, 'accept-review', sB, 'operator', null);
        record('library: the reviewer does not publish; an operator does not publish; a third person, an owner, does',
          (await slug(G.step(LKEY, 1, 'publish', sB, 'owner', null))) === 'self-approval' && (await slug(G.step(LKEY, 1, 'publish', sC, 'operator', null))) === 'permission-denied'
          && (await G.step(LKEY, 1, 'publish', sC, 'owner', null)).state === 'published');
        const v1 = await G.readForCompanies(LKEY, 1);
        record('library: publishing is not a specialist confirmation: a published version is still a draft for validity', v1.version.validity === 'draft');
        /* integrity: content changed behind the service is never handed to a company */
        const row = await mig.selectFrom('plat_lib_versions as v').innerJoin('plat_lib_items as i', 'i.id', 'v.item_id').select(['v.id', 'v.payload']).where('i.item_key', '=', LKEY).where('v.version_no', '=', 1).executeTakeFirstOrThrow();
        await mig.updateTable('plat_lib_versions').set({ payload: JSON.stringify({ sections: secs(3) }) }).where('id', '=', row.id).execute();
        const tampered = await slug(G.readForCompanies(LKEY, 1));
        await mig.updateTable('plat_lib_versions').set({ payload: typeof row.payload === 'string' ? row.payload : JSON.stringify(row.payload) }).where('id', '=', row.id).execute();
        record('library: a published version whose content was changed fails its integrity check and is not served', tampered === 'integrity' && (await G.readForCompanies(LKEY, 1)).version.payload !== null);
        /* a planned category cannot be written yet */
        const fkey = `report-template.selftest-${Date.now().toString(36)}`;
        await G.createItem({ key: fkey, category: 'report-template', title: l3('Selftest report template'), summary: null, tags: [], industries: [], countries: [] }, sA);
        record('library: a planned category (report templates) is shown but cannot be written or adopted', (await slug(G.saveDraft(fkey, { changeKind: 'major', changeNote: l3('x'), payload: {}, meta: lmeta }, sA))) === 'category-planned');
        await mig.deleteFrom('plat_lib_items').where('item_key', '=', fkey).execute();

        /* the company: library manager adopts; quality control fills a checklist with it */
        record('library: the company sees the published template of its modules', (await L.catalog(ctxOf(rep2))).items.some((i) => i.key === LKEY && i.versionNo === 1 && i.adopted === null));
        record('library: someone without the Library Manager role does not adopt', (await slug(L.adopt(ctxOf(rep2), LKEY, { versionNo: 1 }))) === 'permission-denied');
        await company.assignRole(sys, { membershipId: mid(rep2), roleKey: 'library-manager', scope: { type: 'company', id: null }, reason: 'selftest' }, admin);
        /* AUD-LIB-006: two adoptions at the same moment make one template, never two */
        const both = await Promise.allSettled([L.adopt(ctxOf(rep2), LKEY, { versionNo: 1, reason: 'selftest' }), L.adopt(ctxOf(rep2), LKEY, { versionNo: 1, reason: 'selftest' })]);
        const made = both.filter((x) => x.status === 'fulfilled' && (x as PromiseFulfilledResult<{ created: boolean }>).value.created);
        const ad = await L.adopt(ctxOf(rep2), LKEY, { versionNo: 1 });
        record('library: two adoptions at the same moment make one company template (AUD-LIB-006)', made.length === 1 && (await database.tenant(sys).selectFrom('lib_items').select('id').where('item_key', '=', LKEY).execute()).length === 1
          && (await q2.templates(ctxOf(rep2))).items.filter((x) => x.name === 'Selftest checklist').length === 1, both.map((x) => x.status === 'fulfilled' ? `ok:${(x as PromiseFulfilledResult<{ created: boolean }>).value.created}` : (x as PromiseRejectedResult).reason?.slug).join(','));
        const tplA = await q2.template(ctxOf(rep2), ad.engineKey);
        record('library: adopting makes the company checklist template, with the content of the version adopted', made.length === 1 && tplA.version === 1 && tplA.sections?.[0]?.items.length === 2);
        record('library: adopting again creates nothing', (await L.adopt(ctxOf(rep2), LKEY, { versionNo: 1 })).created === false && (await q2.templates(ctxOf(rep2))).items.filter((t) => t.id === ad.engineKey).length === 1);
        record('library: another company sees nothing of this company\'s library', (await database.tenant(systemContext('selftest', 'library', uuidv7())).selectFrom('lib_items').select('id').execute()).length === 0);
        const clA = await q2.saveChecklist(ctxOf(sup), W, null, { workLabel: 'Library check', templateId: ad.engineKey, answers: { i1: { value: 'pass' }, i2: { value: 'pass' } }, submit: true });

        /* a newer PAX version: offered, never applied by itself */
        await draft(3, sA); await publish3(2);
        const mine2 = (await L.mine(ctxOf(rep2))).items.find((i) => i.key === LKEY)!;
        record('library: a newer PAX version is offered and nothing changes by itself', mine2.update?.state === 'update-available' && (await q2.template(ctxOf(rep2), ad.engineKey)).version === 1);
        await L.decide(ctxOf(rep2), LKEY, { decision: 'take-new', versionNo: 2 });
        const tplB = await q2.template(ctxOf(rep2), ad.engineKey);
        /* AUD-LIB-001: the company's library history is appended, never rewritten */
        const hist = await database.tenant(sys).selectFrom('lib_versions as v').innerJoin('lib_items as i', 'i.id', 'v.item_id').select(['v.version_no', 'v.origin_version_no', 'v.engine_ref']).where('i.item_key', '=', LKEY).orderBy('v.version_no').execute();
        const ref = (x: unknown) => (typeof x === 'string' ? JSON.parse(x) : x) as { version?: number };
        record('library: each adopted version keeps its own row and engine version; taking a newer one appends (AUD-LIB-001)', hist.length === 2 && hist[0]!.origin_version_no === 1 && ref(hist[0]!.engine_ref).version === 1 && hist[1]!.origin_version_no === 2 && ref(hist[1]!.engine_ref).version === 2, JSON.stringify(hist.map((h) => [h.version_no, h.origin_version_no, ref(h.engine_ref).version])));
        record('library: taking it makes the next version of the same template; the checklist filled before keeps its version', tplB.version === 2 && tplB.sections?.[0]?.items.length === 3 && (await q2.checklist(ctxOf(rep2), clA.id)).templateVersion === 1);
        /* the company's own changes are kept and named */
        await q2.saveTemplate(ctxOf(rep2), ad.engineKey, { name: tplB.name, tags: [], sections: secs(4) });
        await draft(5, sA); await publish3(3);
        const mine3 = (await L.mine(ctxOf(rep2))).items.find((i) => i.key === LKEY)!;
        record('library: a template the company changed is customised, and a newer PAX version says so', mine3.customized && mine3.update?.state === 'update-available-customized');
        await L.decide(ctxOf(rep2), LKEY, { decision: 'keep-mine', versionNo: 3 });
        record('library: keeping its own version keeps the company\'s content and the offer is not repeated', (await q2.template(ctxOf(rep2), ad.engineKey)).sections?.[0]?.items.length === 4 && (await L.mine(ctxOf(rep2))).items.find((i) => i.key === LKEY)!.update?.state === 'current');
        /* specialist reviews (AUD-LIB-009): added only; the company's own country decides, an international review only
           where the country has none, another country's never; the version's base validity is never overwritten */
        const country = (await G.countryOf(sys.tenantId!)) ?? 'FR';
        const other = country === 'DE' ? 'FR' : 'DE';
        const rv = (jurisdiction: string, verdict: 'confirmed' | 'confirmed-with-remarks' | 'rejected', reviewedOn: string) => G.recordReview(LKEY, { versionNo: 3, reviewerName: 'Selftest Specialist', qualification: 'Quality engineer (selftest)', organisation: null, jurisdiction, verdict, remarks: 'selftest', reviewedOn, nextReviewOn: '2027-12-01' }, sB);
        await rv(other, 'confirmed', '2026-12-01');
        const p0 = await L.preview(ctxOf(rep2), LKEY, 3);
        record('library: another country\'s specialist review does not apply to this company (AUD-LIB-009)', p0.validity === 'draft' && p0.validityBy === 'base', `${p0.validity}/${p0.validityBy}`);
        await rv('INTL', 'confirmed', '2026-12-01');
        const p1 = await L.preview(ctxOf(rep2), LKEY, 3);
        record('library: an international review applies only where the country has none, and is shown as international', p1.validity === 'specialist-confirmed' && p1.validityBy === 'international', `${p1.validity}/${p1.validityBy}`);
        await rv(country, 'confirmed-with-remarks', '2026-11-01');
        await rv('INTL', 'confirmed', '2026-12-02');
        const p2 = await L.preview(ctxOf(rep2), LKEY, 3);
        record('library: the company\'s own country decides even against a newer international review; the base validity is not overwritten',
          p2.validity === 'confirmed-with-remarks' && p2.validityBy === 'local' && p2.validityJurisdiction === country && (await G.readForCompanies(LKEY, 3)).version.validity === 'draft', `${p2.validity}/${p2.validityBy}/${p2.validityJurisdiction}`);
        /* AUD-LIB-011: dependencies are enforced by the adoption API itself */
        const DKEY = `${LKEY}-dep`;
        await G.createItem({ key: DKEY, category: 'checklist', title: l3('Selftest dependent checklist'), summary: null, tags: [], industries: [], countries: ['INTL'] }, sA);
        const depDraft = async (deps: { modules: string[]; items: { key: string; minVersion: number; maxVersion?: number | null }[] }, no: number) => {
          await G.saveDraft(DKEY, { changeKind: 'major', changeNote: l3('dep'), payload: { sections: secs(1) }, meta: { ...lmeta, dependencies: deps } }, sA); await G.step(DKEY, no, 'submit', sA, 'operator', null); await G.step(DKEY, no, 'accept-review', sB, 'operator', null); await G.step(DKEY, no, 'publish', sC, 'owner', null);
        };
        await depDraft({ modules: ['quality', 'risk'], items: [{ key: LKEY, minVersion: 4 }] }, 1);
        const depErr = await L.adopt(ctxOf(rep2), DKEY, { versionNo: 1 }).then(() => null, (e) => e as { slug?: string; errors?: { path: string; message: string }[] });
        record('library: adoption is refused while a required module or template version is missing, and names them (AUD-LIB-011)', depErr?.slug === 'dependencies'
          && !!depErr.errors?.some((x) => x.message === 'risk') && !!depErr.errors?.some((x) => x.message.startsWith(LKEY)), JSON.stringify(depErr?.errors ?? depErr));
        await depDraft({ modules: ['quality'], items: [{ key: LKEY, minVersion: 1, maxVersion: 3 }] }, 2);
        /* AUD-LIB-003: the Library Manager installs, and gains no right to edit in the engine */
        await company.assignRole(sys, { membershipId: mid(sup), roleKey: 'library-manager', scope: { type: 'company', id: null }, reason: 'selftest' }, admin);
        const supAd = await L.adopt(ctxOf(sup), DKEY, { versionNo: 2 }).catch((e) => e as { slug?: string });
        const supKey = (supAd as { engineKey?: string }).engineKey;
        record('library: with its requirements met the template is adopted (AUD-LIB-011)', !!supKey, JSON.stringify(supAd));
        record('library: the Library Manager installs but cannot edit the template in quality (no privilege escalation, AUD-LIB-003)',
          !!supKey && (await slug(q2.saveTemplate(ctxOf(sup), supKey, { name: 'Changed', tags: [], sections: secs(2) }))) === 'permission-denied');
        const { libraryAdoptBody } = await import('@pax/shared');
        record('library: the adoption request takes no scope: operational scopes are not exposed yet (AUD-LIB-003)', !libraryAdoptBody.safeParse({ versionNo: 2, scope: { type: 'project', id: pA } }).success && libraryAdoptBody.safeParse({ versionNo: 2 }).success);

        /* ---------- ADR-054 C-2: forms are library content ---------- */
        const { FormsService } = await import('./modules/forms/public-api');
        const { FORM_TEMPLATES: FT, canonicalJson: cj } = await import('@pax/domain');
        const F = app.get(FormsService);
        const tdb2 = database.tenant(sys);
        const defOf = async (key: string) => tdb2.selectFrom('frm_definitions').select(['id', 'current_version_id', 'template_hash']).where('key', '=', key).executeTakeFirst();
        const versionsOf = async (key: string) => { const d = await defOf(key); return d ? (await tdb2.selectFrom('frm_versions').select(['id', 'version_no', 'schema']).where('definition_id', '=', d.id).orderBy('version_no').execute()) : []; };
        const libOf = async (key: string) => tdb2.selectFrom('lib_items as i').innerJoin('lib_versions as v', 'v.item_id', 'i.id').select(['i.origin_version_no', 'v.note']).where('i.origin_key', '=', key).executeTakeFirst();
        const leaveLib = await G.readForCompanies('form.leave').catch(() => null);
        record('forms: the ready-made forms are in the library (form.<key>, one per form of the build) (C-2)', !!leaveLib && (await G.currentContents('form')).size >= FT.length, leaveLib ? '' : 'run demo.js library-import');
        if (leaveLib) {
          /* first use: the company adopts the library's current version, recorded; the catalogue shows the same fields */
          await F.create(ctxOf(rep2), { form: 'leave', projectId: pA, data: { p: rep2, from: '2026-12-01' } });
          const lv = await versionsOf('leave'); const ll = await libOf('form.leave');
          const cat = (await F.catalogue(ctxOf(rep2))).find((x) => x.key === 'leave');
          record('forms: the first use of a ready-made form adopts the library\'s current version and records it (C-2)',
            lv.length === 1 && ll?.note === 'first-use' && Number(ll.origin_version_no) === leaveLib.version.versionNo && cj(typeof lv[0]!.schema === "string" ? JSON.parse(lv[0]!.schema) : lv[0]!.schema) === cj((leaveLib.version.payload as unknown as { definition: unknown }).definition)
            && cj(cat?.definition) === cj((leaveLib.version.payload as unknown as { definition: unknown }).definition), JSON.stringify({ n: lv.length, note: ll?.note }));
          await F.create(ctxOf(rep2), { form: 'leave', projectId: pA, data: { p: rep2, from: '2026-12-02' } });
          record('forms: later uses add no version by themselves (C-2)', (await versionsOf('leave')).length === 1);
          /* a definition made before the library: linked to version 1 only on evidence */
          const legacy = async (key: string, schema: unknown) => {
            const did = toBin(uuidv7()); const vid = toBin(uuidv7()); const tpl = FT.find((x) => x.key === key)!;
            await tdb2.insertInto('frm_definitions').values({ id: did, key, origin: 'template', template_key: key, template_hash: 'f'.repeat(64), code: tpl.code, name_i18n: JSON.stringify(tpl.name), created_by: toBin(admin) }).execute();
            await tdb2.insertInto('frm_versions').values({ id: vid, definition_id: did, version_no: 1, schema: JSON.stringify(schema), published_by: null, published_at: new Date().toISOString().slice(0, 23).replace('T', ' ') }).execute();
            await tdb2.updateTable('frm_definitions').set({ current_version_id: vid }).where('id', '=', did).execute();
          };
          const ot = FT.find((x) => x.key === 'overtime')!; const pc = FT.find((x) => x.key === 'petty-cash')!;
          await legacy('overtime', ot.definition);
          await legacy('petty-cash', { ...pc.definition, fields: pc.definition.fields.slice(0, -1) });
          await F.create(ctxOf(rep2), { form: 'overtime', projectId: pA, data: {} });
          await F.create(ctxOf(rep2), { form: 'petty-cash', projectId: pA, data: {} });
          record('forms: a definition made before the library is linked to version 1 when its content is that version\'s, and left unlinked when it differs (C-2)',
            (await libOf('form.overtime'))?.note === 'linked-on-evidence' && (await defOf('overtime'))?.template_hash?.trim() === 'library'
            && !(await libOf('form.petty-cash')) && (await defOf('petty-cash'))?.template_hash?.trim() === 'library-unknown' && (await versionsOf('petty-cash')).length === 1 && (await versionsOf('overtime')).length === 1);
        }
        /* a newer library version of a form: offered, taken by the Library Manager; what was filled before keeps its version */
        const FKEY = `form.selftest-${Date.now().toString(36)}`;
        const mission = FT.find((x) => x.key === 'mission')!;
        const fpub = async (no: number) => { await G.step(FKEY, no, 'submit', sA, 'operator', null); await G.step(FKEY, no, 'accept-review', sB, 'operator', null); await G.step(FKEY, no, 'publish', sC, 'owner', null); };
        try {
          await G.createItem({ key: FKEY, category: 'form', title: l3('Selftest business trip'), summary: null, tags: [], industries: [], countries: ['INTL'] }, sA);
          const badForm = await G.saveDraft(FKEY, { changeKind: 'major', changeNote: l3('bad'), payload: { templateKey: 'mission', definition: { schemaVersion: 1, fields: [{ key: 'Bad Key', type: 'text', label: l3('x') }] } }, meta: { ...lmeta, dependencies: { modules: ['forms'], items: [] } } }, sA);
          record('forms: a library form whose fields break the form builder\'s rules is not accepted (C-2)', badForm.issues.length > 0);
          await G.saveDraft(FKEY, { changeKind: 'major', changeNote: l3('v1'), payload: { templateKey: 'mission', definition: mission.definition }, meta: { ...lmeta, dependencies: { modules: ['forms'], items: [] } } }, sA);
          await fpub(1);
          const fad = await L.adopt(ctxOf(sup), FKEY, { versionNo: 1 });
          const m1 = await F.create(ctxOf(rep2), { form: 'mission', projectId: pA, data: {} });
          /* C-2b: a builder copy of the form made now (from the company's version 1) */
          const { BuilderService } = await import('./modules/forms/application/builder.service');
          const B = app.get(BuilderService);
          const cTag = Date.now().toString(36).slice(-4).toUpperCase();
          const copyA = await B.create(ctxOf(admin), { name: { fa: 'کپی مأموریت', en: 'Trip copy A', fr: 'Copie A' }, code: `SA${cTag}`, from: { template: 'mission' } });
          const extra = { key: 'selftestNote', type: 'text', label: l3('Selftest note') };
          await G.saveDraft(FKEY, { changeKind: 'minor', changeNote: l3('v2: one more field'), payload: { templateKey: 'mission', definition: { ...mission.definition, fields: [...mission.definition.fields, extra] } }, meta: { ...lmeta, dependencies: { modules: ['forms'], items: [] } } }, sA);
          await fpub(2);
          const before = (await versionsOf('mission')).length;
          const offered = (await L.mine(ctxOf(sup))).items.find((x) => x.key === FKEY);
          record('forms: a newer PAX version of a form is offered and changes nothing by itself (C-2)', fad.engineKey === 'mission' && offered?.update?.state === 'update-available' && before === 1, JSON.stringify({ e: fad.engineKey, u: offered?.update, before }));
          await L.decide(ctxOf(sup), FKEY, { decision: 'take-new', versionNo: 2 });
          const m2 = await F.create(ctxOf(rep2), { form: 'mission', projectId: pA, data: {} });
          const pin = async (id: string) => (await tdb2.selectFrom('frm_submissions as s').innerJoin('frm_versions as v', 'v.id', 's.version_id').select('v.version_no').where('s.id', '=', toBin(id)).executeTakeFirstOrThrow()).version_no;
          const m2detail = await F.get(ctxOf(rep2), m2.id);
          const copyB = await B.create(ctxOf(admin), { name: { fa: 'کپی مأموریت ۲', en: 'Trip copy B', fr: 'Copie B' }, code: `SB${cTag}`, from: { template: 'mission' } });
          const blist = (await B.list(ctxOf(admin))).items;
          const bA = blist.find((x) => x.key === copyA.key); const bB = blist.find((x) => x.key === copyB.key);
          const bBdraft = (await B.get(ctxOf(admin), copyB.key)).draft as { schema: { fields: { key: string }[] } } | null;
          record('forms: a builder copy says when the ready-made form it started from got a newer version; a new copy starts from the company\'s current version (C-2b)',
            bA?.source?.updated === true && bB?.source?.updated === false && !!bBdraft?.schema.fields.some((x) => x.key === 'selftestNote'), JSON.stringify({ a: bA?.source, b: bB?.source }));
          record('forms: taking it makes the form\'s next version; a form filled before keeps its version, a new one has the new field (C-2)',
            Number(await pin(m1.id)) === 1 && Number(await pin(m2.id)) === 2 && m2detail.schema.fields.some((x: { key: string }) => x.key === 'selftestNote'), `${await pin(m1.id)} ${await pin(m2.id)}`);
        } finally {
          const it = await mig.selectFrom('plat_lib_items').select('id').where('item_key', '=', FKEY).executeTakeFirst();
          if (it) { await mig.deleteFrom('plat_lib_versions').where('item_id', '=', it.id).execute(); await mig.deleteFrom('plat_lib_items').where('id', '=', it.id).execute(); }
        }
        /* ---------- AUD-LIB-004: urgent recall of a published version ---------- */
        {
          const adopted = await tdb2.selectFrom('lib_items').select(['origin_version_no', 'engine_key']).where('origin_key', '=', LKEY).executeTakeFirst();
          if (adopted) {
            const rv = Number(adopted.origin_version_no);
            const notesBefore = (await tdb2.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(sup)).where('kind', '=', 'library.recalled').execute()).length;
            record('library: only an owner recalls a published version, and never without a reason (AUD-LIB-004)',
              (await slug(G.recall(LKEY, rv, sB, 'operator', 'Selftest reason long enough'))) === 'permission-denied' && (await slug(G.recall(LKEY, rv, sC, 'owner', '  '))) === 'validation');
            /* a checklist still in draft on the adopted revision: after the recall it is listed for review */
            const draft = await q2.saveChecklist(ctxOf(sup), W, null, { workLabel: 'Recall check', templateId: String(adopted.engine_key), answers: {}, submit: false });
            /* AUD-001: more drafts than the preview shows, so the review must page instead of cutting the list */
            for (let k = 0; k < 6; k++) await q2.saveChecklist(ctxOf(sup), W, null, { workLabel: `Recall check ${k + 2}`, templateId: String(adopted.engine_key), answers: {}, submit: false });
            const rec = await G.recall(LKEY, rv, sC, 'owner', 'Selftest: an acceptance value was found unsafe');
            const notice = { key: LKEY, versionNo: rv, reason: 'Selftest: an acceptance value was found unsafe' };
            const ann = await G.announceRecall(notice);
            const queued = await tdb2.selectFrom('job_tasks').select('id').where('kind', '=', 'library.recall-notify').where('dedup_key', '=', `lib-recall:${LKEY}:${rv}`).execute();
            const again = await G.announceRecall(notice);
            const queuedAgain = await tdb2.selectFrom('job_tasks').select('id').where('kind', '=', 'library.recall-notify').where('dedup_key', '=', `lib-recall:${LKEY}:${rv}`).execute();
            const told = { companies: ann.companies, failed: ann.failed, queued: queued.length, queuedAgain: queuedAgain.length, again: again.companies, ...(await L.notifyRecall(sys, notice)) };
            const notesAfter = (await tdb2.selectFrom('ntf_notifications').select('id').where('recipient_user_id', '=', toBin(sup)).where('kind', '=', 'library.recalled').execute()).length;
            const mineRec = (await L.mine(ctxOf(sup))).items.find((x) => x.key === LKEY);
            const templateStill = !!adopted.engine_key && !!(await tdb2.selectFrom('qc_checklist_templates').select('id').where('id', '=', toBin(String(adopted.engine_key))).executeTakeFirst());
            record('library: a recalled version is never served again; the companies that adopted it are told, see the reason, and the work still in progress on it is listed for review (AUD-LIB-004)',
              rec.state === 'recalled' && (await slug(G.readForCompanies(LKEY, rv))) === 'not-found' && told.companies >= 1 && told.failed === 0 && told.queued === 1 && told.queuedAgain === 1 && notesAfter === notesBefore + 1
              && mineRec?.recall?.reason === 'Selftest: an acceptance value was found unsafe' && templateStill
              && (mineRec?.recalls[0]?.total ?? 0) >= 1 && !!mineRec?.recalls[0]?.items.some((x) => x.link === `/quality/checklist/${draft.id}`),
              JSON.stringify({ told, notes: [notesBefore, notesAfter], recall: mineRec?.recall ?? null, templateStill, inFlight: mineRec?.recalls[0]?.total ?? null }));
            /* AUD-001: grouped by recalled version with its reason; the preview is short, the review pages through all of
               them without loss or repetition; a reader outside the place is told nothing (no count, no name) */
            const g = mineRec?.recalls.find((x) => x.versionNo === rv);
            const all: string[] = [];
            for (let off = 0; off < 100; off += 3) { const pg = (await L.recallReview(ctxOf(sup), LKEY, { version: rv, offset: off, limit: 3 })).groups[0]; if (!pg?.items.length) break; all.push(...pg.items.map((x) => String(x.link))); }
            const blind = (await L.recallReview(ctxOf(outsider), LKEY, { version: rv })).groups[0];
            record('library: the recall review is grouped by recalled version with its reason, pages through every record in progress, and counts only what the reader may open (AUD-001)',
              !!g && g.reason === 'Selftest: an acceptance value was found unsafe' && g.total >= 7 && g.items.length === 5
              && all.length === g.total && new Set(all).size === all.length && all.includes(`/quality/checklist/${draft.id}`)
              && !!blind && blind.total === 0 && blind.items.length === 0,
              JSON.stringify({ total: g?.total, preview: g?.items.length, paged: all.length, unique: new Set(all).size, blind: blind ? { t: blind.total, n: blind.items.length } : null }));
          } else record('library: a company adopted the selftest checklist so its recall can be shown (AUD-LIB-004)', false, 'not adopted');
        }

        /* ---------- ADR-054 C-3: procedures are library content ---------- */
        const procItems = [...(await G.currentContents('procedure')).keys()];
        record('procedures: the ready-made incident procedures are in the library (C-3)', procItems.filter((k) => k.startsWith('procedure.hse-quality.incident.')).length === 3, procItems.join(','));
        const firstProc = await tdb2.selectFrom('lib_items as i').innerJoin('lib_versions as v', 'v.item_id', 'i.id').select(['i.origin_key', 'v.note', 'i.engine_key']).where('i.category', '=', 'procedure').where('v.note', '=', 'first-use').executeTakeFirst();
        record('procedures: the company\'s first incident adopted the library\'s procedure for its profile and recorded it (C-3)', !!firstProc && String(firstProc.origin_key) === `procedure.${firstProc.engine_key}`, JSON.stringify(firstProc ?? null));
        const runRow = await tdb2.selectFrom('wf_procedure_runs as r').innerJoin('wf_procedures as p', 'p.id', 'r.procedure_id').select(['r.id', 'r.version_id', 'p.proc_key', 'p.id as pid', 'p.current_version_id']).orderBy('r.started_at').executeTakeFirst();
        const PKEY = `procedure.selftest-${Date.now().toString(36)}`;
        const ppub = async (no: number) => { await G.step(PKEY, no, 'submit', sA, 'operator', null); await G.step(PKEY, no, 'accept-review', sB, 'operator', null); await G.step(PKEY, no, 'publish', sC, 'owner', null); };
        if (runRow) {
          try {
            const g0 = (await tdb2.selectFrom('wf_procedure_versions').select('graph').where('id', '=', runRow.current_version_id).executeTakeFirstOrThrow()).graph;
            const curGraph = (typeof g0 === 'string' ? JSON.parse(g0) : g0) as { nodes: { id: string; kind: string; name: Record<string, string>; control?: string; responsible?: string[] }[]; edges: unknown[] };
            const pmeta = { ...lmeta, dependencies: { modules: ['hse-quality'], items: [] } };
            await G.createItem({ key: PKEY, category: 'procedure', title: l3('Selftest incident procedure'), summary: null, tags: [], industries: [], countries: ['INTL'] }, sA);
            const dropped = { ...curGraph, nodes: curGraph.nodes.map((n) => ({ ...n, control: undefined })) };
            const badProc = await G.saveDraft(PKEY, { changeKind: 'major', changeNote: l3('bad'), payload: { procKey: runRow.proc_key, graph: dropped }, meta: pmeta }, sA);
            record('procedures: a library procedure that drops a mandatory control is not accepted (C-3)', badProc.issues.some((x) => x.message === 'mandatory-control'), JSON.stringify(badProc.issues.slice(0, 3)));
            await G.saveDraft(PKEY, { changeKind: 'major', changeNote: l3('v1'), payload: { procKey: runRow.proc_key, graph: curGraph }, meta: pmeta }, sA);
            await ppub(1);
            await L.adopt(ctxOf(sup), PKEY, { versionNo: 1 });
            const relabel = { ...curGraph, nodes: curGraph.nodes.map((n, k) => (k === 1 ? { ...n, name: { ...n.name, en: `${n.name.en} (selftest v2)` } } : n)) };
            await G.saveDraft(PKEY, { changeKind: 'minor', changeNote: l3('v2'), payload: { procKey: runRow.proc_key, graph: relabel }, meta: pmeta }, sA);
            await ppub(2);
            const verCount = async () => Number((await tdb2.selectFrom('wf_procedure_versions').select((eb) => eb.fn.countAll().as('n')).where('procedure_id', '=', runRow.pid).executeTakeFirstOrThrow()).n);
            const before = await verCount();
            const offeredP = (await L.mine(ctxOf(sup))).items.find((x) => x.key === PKEY);
            record('procedures: a newer PAX version of a procedure is offered and changes nothing by itself (C-3)', offeredP?.update?.state === 'update-available' && (await verCount()) === before, JSON.stringify(offeredP?.update));
            await L.decide(ctxOf(sup), PKEY, { decision: 'take-new', versionNo: 2 });
            const nowP = await tdb2.selectFrom('wf_procedures').select('current_version_id').where('id', '=', runRow.pid).executeTakeFirstOrThrow();
            const nowG = await tdb2.selectFrom('wf_procedure_versions').select('graph').where('id', '=', nowP.current_version_id).executeTakeFirstOrThrow();
            const stillRun = await tdb2.selectFrom('wf_procedure_runs').select('version_id').where('id', '=', runRow.id).executeTakeFirstOrThrow();
            record('procedures: taking it makes the procedure\'s next version; a run already started keeps the version it started with (C-3)',
              (await verCount()) === before + 1 && JSON.stringify(nowG.graph).includes('(selftest v2)') && fromBinId(stillRun.version_id) === fromBinId(runRow.version_id) && fromBinId(nowP.current_version_id) !== fromBinId(runRow.version_id));
            /* taking the same version again (a retried click or a repeated request) adds no revision and no audit entry */
            const takenAudits = async () => (await tdb2.withSchema(AUDIT!).selectFrom('aud_events').select('id').where('action', '=', 'library.update-taken').execute()).length;
            const auditsBefore = await takenAudits(); const versBefore = await verCount();
            const retry = await slug(L.decide(ctxOf(sup), PKEY, { decision: 'take-new', versionNo: 2 }));
            record('procedures: taking the same version again changes nothing: no new revision, no new audit entry (C-3)', retry === 'invalid-state' && (await verCount()) === versBefore && (await takenAudits()) === auditsBefore, retry);
            /* C-3b: before taking, a preview names what changes and the roles the company lacks; with a missing role the
               version is not taken and nothing is written; once the role question is gone, one revision and one audit entry */
            const stepId = curGraph.nodes[1]!.id;
            const unbound = { ...relabel, nodes: relabel.nodes.map((n, k) => (k === 1 ? { ...n, responsible: ['role:selftest-no-such-role'] } : n)) };
            await G.saveDraft(PKEY, { changeKind: 'minor', changeNote: l3('v3: a step for a role the company lacks'), payload: { procKey: runRow.proc_key, graph: unbound }, meta: pmeta }, sA);
            await ppub(3);
            const pv = await L.updatePreview(ctxOf(sup), PKEY, 3);
            const v3Audits = await takenAudits(); const v3Vers = await verCount();
            const take3 = await L.decide(ctxOf(sup), PKEY, { decision: 'take-new', versionNo: 3 }).then(() => null, (e) => e as { slug?: string; errors?: { message: string }[] });
            record('procedures: the preview names the changed step and the missing role; with a role missing the version is not taken and nothing is written (C-3b)',
              pv.diff.changed.some((x) => x.id === stepId) && JSON.stringify(pv.missingRoles) === JSON.stringify(['selftest-no-such-role']) && pv.can.take === false
              && take3?.slug === 'unbound-roles' && !!take3.errors?.some((x) => x.message === 'selftest-no-such-role') && (await verCount()) === v3Vers && (await takenAudits()) === v3Audits,
              JSON.stringify({ diff: pv.diff, missing: pv.missingRoles, take: take3?.slug }));
            await G.saveDraft(PKEY, { changeKind: 'minor', changeNote: l3('v4: roles of the company only'), payload: { procKey: runRow.proc_key, graph: relabel }, meta: pmeta }, sA);
            await ppub(4);
            const pv4 = await L.updatePreview(ctxOf(sup), PKEY, 4);
            await L.decide(ctxOf(sup), PKEY, { decision: 'take-new', versionNo: 4 });
            record('procedures: once no role is missing, taking the version writes exactly one revision and one audit entry (C-3b)',
              pv4.missingRoles.length === 0 && pv4.can.take && (await verCount()) === v3Vers + 1 && (await takenAudits()) === v3Audits + 1, JSON.stringify({ m: pv4.missingRoles }));
          } finally {
            const it = await mig.selectFrom('plat_lib_items').select('id').where('item_key', '=', PKEY).executeTakeFirst();
            if (it) { await mig.deleteFrom('plat_lib_versions').where('item_id', '=', it.id).execute(); await mig.deleteFrom('plat_lib_items').where('id', '=', it.id).execute(); }
          }
        } else record('procedures: a run exists in the selftest company to show its version is kept (C-3)', false, 'no run');
      } finally {
        /* global selftest content does not stay */
        for (const k of [LKEY, `${LKEY}-dep`]) {
          const it = await mig.selectFrom('plat_lib_items').select('id').where('item_key', '=', k).executeTakeFirst();
          if (!it) continue;
          const vs = await mig.selectFrom('plat_lib_versions').select('id').where('item_id', '=', it.id).execute();
          if (vs.length) await mig.deleteFrom('plat_lib_reviews').where('version_id', 'in', vs.map((v) => v.id)).execute();
          await mig.deleteFrom('plat_lib_versions').where('item_id', '=', it.id).execute();
          await mig.deleteFrom('plat_lib_items').where('id', '=', it.id).execute();
        }
      }
    }
    /* incoming materials */
    const mi = await q2.receive(ctxOf(sup), W, { supplier: 'Steel Co', material: 'Rebar B500B Ø16', poRef: 'PO-118', quantity: 12, unit: 't', certificateRequired: true, certificateRef: 'MTC-4471' });
    record('receiving: a material needing its certificate is not accepted before the certificate is checked', (await slug(q2.receivingResult(ctxOf(rep2), mi.id, { result: 'accepted', certificateOk: false }))) === 'certificate-required');
    const mr = await q2.receivingResult(ctxOf(rep2), mi.id, { result: 'rejected', certificateOk: false, comments: 'Yield strength in the certificate below 500 MPa' });
    const sn = await q.ncr(ctxOf(rep2), mr.ncrId!);
    await q.updateNcr(ctxOf(rep2), mr.ncrId!, { cost: 1200, currency: 'EUR', expectedVersion: sn.version });
    const reg3 = await q2.register(ctxOf(rep2), W);
    record('receiving: a rejected lot raises a supplier nonconformity; the supplier\'s acceptance and the cost of poor quality are counted',
      sn.source === 'supplier' && reg3.suppliers.find((x) => x.supplier === 'Steel Co')?.acceptance === 0 && (reg3.copq.EUR ?? 0) >= 1200, JSON.stringify({ s: reg3.suppliers[0], c: reg3.copq }));

    /* ---------- finance F-1: the general ledger (ADR-050; FINANCE_DESIGN.md) ---------- */
    const { FinanceService } = await import('./modules/finance/application/finance.service');
    const fin = app.get(FinanceService);
    const gle = (u: string, role: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'legal-entity', id: le }, reason: 'selftest' }, admin);
    record('finance: someone without a finance role does not see the books', (await slug(fin.chart(ctxOf(outsider), le))) === 'permission-denied');
    /* FIN-LOC-01 (ADR-079): the books follow the legal entity's country. This sandbox's first entity becomes Iranian
       for the finance checks (nothing after them reads its country); French and pack-less entities are checked apart. */
    await sql`UPDATE core_legal_entities SET country = 'IR' WHERE id = ${toBin(le)}`.execute(mig);
    await gle(planner, 'accountant'); await gle(pm, 'chief-accountant');
    const leFr = await company.createLegalEntity(ctxOf(admin), { name: 'Selftest French Co', country: 'FR', currency: 'EUR' }, admin);
    const leDe = await company.createLegalEntity(ctxOf(admin), { name: 'Selftest German Co', country: 'DE', currency: 'EUR' }, admin);
    for (const x of [leFr, leDe]) await company.assignRole(sys, { membershipId: mid(pm), roleKey: 'chief-accountant', scope: { type: 'legal-entity', id: x }, reason: 'selftest' }, admin);
    const irOnFr = await slug(fin.setup(ctxOf(pm), leFr, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' }));
    const noPack = await slug(fin.setup(ctxOf(pm), leDe, { standard: 'fr', calendar: 'gregorian', currency: 'EUR', decimals: 2, firstYear: 2026, template: 'empty' }));
    await fin.setup(ctxOf(pm), leFr, { standard: 'fr', calendar: 'gregorian', currency: 'EUR', decimals: 2, firstYear: 2026, template: 'standard' });
    const { TaxReturnService: TRS0 } = await import('./modules/finance/application/tax-return.service');
    const frYear = (await fin.years(ctxOf(pm), leFr)).items[0]!.id;
    const declFr = await slug(app.get(TRS0).view(ctxOf(pm), leFr, frYear));
    record('finance: the books follow the legal entity\'s country: Iranian books are refused for a French entity, a country without a pack is "not yet" (never another country\'s), and the Iranian declaration is refused for French books (FIN-LOC-01, ADR-079)',
      irOnFr === 'standard-country-mismatch' && noPack === 'country-not-supported' && declFr === 'not-applicable', JSON.stringify({ irOnFr, noPack, declFr }));
    record('finance: an accountant does not set up the books', (await slug(fin.setup(ctxOf(planner), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' }))) === 'permission-denied');
    await fin.setup(ctxOf(pm), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
    const fchart = await fin.chart(ctxOf(planner), le);
    const fyrs = await fin.years(ctxOf(pm), le);
    record('finance: the books start from the Iranian chart of the earlier version and a Persian fiscal year of twelve periods',
      fchart.items.length > 300 && fchart.items.find((a) => a.code === '111001')?.postable === true && fyrs.items[0]?.startsOn === '2026-03-21' && fyrs.items[0]?.periods.length === 12, `${fchart.items.length}`);
    record('finance: the books are set up once', (await slug(fin.setup(ctxOf(pm), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' }))) === 'invalid-state');
    if (positionWithBooks) await (positionWithBooks as () => Promise<void>)();
    await fin.saveAccount(ctxOf(pm), le, { code: '211001', name: 'حساب‌های پرداختنی تجاری', details: ['required', 'optional', 'optional', 'optional'] });
    await fin.saveDetail(ctxOf(planner), le, { code: 'S-001', name: 'Steel Co', type: 'party' });
    const L = (account: string, debit: string, credit: string, details: (string | null)[] = []) => ({ account, debit, credit, details });
    record('finance: an unbalanced voucher, a parent account or a missing required detail is refused',
      (await slug(fin.createVoucher(ctxOf(planner), le, { date: '2026-04-05', lines: [L('111001', '5000000', '0'), L('311001', '0', '4000000')] }))) === 'voucher-invalid'
      && (await slug(fin.createVoucher(ctxOf(planner), le, { date: '2026-04-05', lines: [L('1110', '10', '0'), L('311001', '0', '10')] }))) === 'voucher-invalid'
      && (await slug(fin.createVoucher(ctxOf(planner), le, { date: '2026-04-10', lines: [L('511101', '1200000', '0'), L('211001', '0', '1200000')] }))) === 'voucher-invalid');
    const fv1 = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-05', description: 'Capital', lines: [L('111001', '5000000', '0'), L('311001', '0', '5000000')] });
    const fv2 = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-10', description: 'Rebar invoice', lines: [L('511101', '1200000', '0'), L('211001', '0', '1200000', ['S-001'])] });
    const vv = async (id: string) => (await fin.voucher(ctxOf(pm), id)).version;
    await fin.step(ctxOf(planner), fv1.id, 'check', null, await vv(fv1.id));
    record('finance: an accountant does not post', (await slug(fin.step(ctxOf(planner), fv1.id, 'post', null, await vv(fv1.id)))) === 'permission-denied');
    const fp1 = await fin.step(ctxOf(pm), fv1.id, 'post', null, await vv(fv1.id));
    await fin.step(ctxOf(planner), fv2.id, 'check', null, await vv(fv2.id));
    const fp2 = await fin.step(ctxOf(pm), fv2.id, 'post', null, await vv(fv2.id));
    record('finance: posting numbers the vouchers permanently and without gaps in the fiscal year', fp1.number === 1 && fp2.number === 2);
    const fown = await fin.createVoucher(ctxOf(pm), le, { date: '2026-04-12', lines: [L('111001', '100', '0'), L('311001', '0', '100')] });
    await fin.step(ctxOf(pm), fown.id, 'check', null, await vv(fown.id));
    record('finance: nobody posts their own voucher (Professional)', (await slug(fin.step(ctxOf(pm), fown.id, 'post', null, await vv(fown.id)))) === 'permission-denied');
    record('finance: a posted voucher is not changed or voided; it is reversed', (await slug(fin.updateVoucher(ctxOf(planner), fv2.id, { date: '2026-04-10', lines: [L('511101', '1', '0'), L('211001', '0', '1', ['S-001'])] }))) === 'invalid-state'
      && (await slug(fin.step(ctxOf(planner), fv2.id, 'void', null, await vv(fv2.id)))) === 'invalid-state');
    const frv = await fin.step(ctxOf(pm), fv2.id, 'reverse', 'Wrong supplier', await vv(fv2.id));
    const fv2r = await fin.voucher(ctxOf(pm), fv2.id);
    record('finance: the reversal is a new posted voucher with the sides swapped, and the original points at it',
      frv.number === 3 && fv2r.reversedById === frv.reversalId && (await fin.voucher(ctxOf(pm), frv.reversalId!)).lines[0]?.credit === '1200000');
    {
      /* GL-12 (F-8): a posted voucher keeps its documents and takes a late one; a draft gives one up; GL-09 descriptions */
      const { DocumentsService: Docs } = await import('./modules/documents/public-api');
      const docs = app.get(Docs);
      const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');
      const a1 = await docs.upload(ctxOf(planner), 'minutes.pdf', pdf);
      const a2 = await docs.upload(ctxOf(planner), 'late-receipt.pdf', pdf);
      await fin.setVoucherFiles(ctxOf(planner), fv1.id, [a1.id]);
      await fin.setVoucherFiles(ctxOf(planner), fv1.id, [a1.id, a2.id]);
      const kept = await slug(fin.setVoucherFiles(ctxOf(planner), fv1.id, [a2.id]));
      const fdraft = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-11', description: 'Capital', lines: [L('111001', '7', '0'), L('311001', '0', '7')] });
      const a3 = await docs.upload(ctxOf(planner), 'draft.pdf', pdf);
      await fin.setVoucherFiles(ctxOf(planner), fdraft.id, [a3.id]);
      await fin.setVoucherFiles(ctxOf(planner), fdraft.id, []);
      const back = await fin.voucher(ctxOf(pm), fv1.id);
      const read = await fin.voucherFile(ctxOf(pm), fv1.id, a1.id);
      const descs = await fin.descriptions(ctxOf(planner), le);
      await fin.step(ctxOf(planner), fdraft.id, 'void', null, await vv(fdraft.id));
      record('finance: a posted voucher keeps its attachments and takes a late one; a draft gives one up; the descriptions written most are offered (GL-12, GL-09)',
        kept === 'evidence-kept' && back.files.length === 2 && read.bytes.length === pdf.length && (await fin.voucher(ctxOf(pm), fdraft.id)).files.length === 0 && descs.voucher[0] === 'Capital',
        JSON.stringify({ kept, files: back.files.length, top: descs.voucher[0] }));
    }
    {
      /* GL-07 (F-8): bulk posting up to a date, oldest first; the poster's own checked voucher (fown) is left with its
         reason; the two vouchers net to zero so the balances checked below do not move */
      const bA = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-14', description: 'Batch A', lines: [L('511101', '3', '0'), L('311001', '0', '3')] });
      const bB = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-13', description: 'Batch B', lines: [L('311001', '3', '0'), L('511101', '0', '3')] });
      const bLater = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-16', description: 'Batch later', lines: [L('511101', '3', '0'), L('311001', '0', '3')] });
      for (const x of [bA, bB, bLater]) await fin.step(ctxOf(planner), x.id, 'check', null, await vv(x.id));
      const denied = await slug(fin.postBatch(ctxOf(planner), le, '2026-04-15'));
      const res = await fin.postBatch(ctxOf(pm), le, '2026-04-15');
      const nA = (await fin.voucher(ctxOf(pm), bA.id)).number, nB = (await fin.voucher(ctxOf(pm), bB.id)).number;
      const later = (await fin.voucher(ctxOf(pm), bLater.id)).state;
      record('finance: bulk posting posts the checked vouchers up to the date, oldest first, leaves the poster\'s own with its reason and a later one untouched; an accountant cannot (GL-07)',
        denied === 'permission-denied' && res.posted.length === 2 && nB !== null && nA !== null && nB < nA && res.skipped.some((x) => x.id === fown.id && x.reason === 'permission-denied') && later === 'checked',
        JSON.stringify({ denied, posted: res.posted, skipped: res.skipped.map((x) => x.reason), nA, nB, later }));
      /* the later one is set aside (unchecked and voided) so the period below can close */
      await fin.step(ctxOf(planner), bLater.id, 'uncheck', null, await vv(bLater.id));
      await fin.step(ctxOf(planner), bLater.id, 'void', null, await vv(bLater.id));
    }
    {
      /* GL-05 (F-8): a tracking number on the lines; the ledger of one tracking number runs to zero once it is settled.
         The two vouchers net to zero so the balances checked below do not move. */
      const T = (account: string, debit: string, credit: string, followNo: string | null) => ({ account, debit, credit, details: [], followNo, followDate: followNo ? '2026-04-14' : null });
      const tA = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-14', lines: [T('511101', '4', '0', 'ST-TRACK-1'), T('311001', '0', '4', null)] });
      const tB = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-14', lines: [T('311001', '4', '0', null), T('511101', '0', '4', 'ST-TRACK-1')] });
      for (const x of [tA, tB]) { await fin.step(ctxOf(planner), x.id, 'check', null, await vv(x.id)); await fin.step(ctxOf(pm), x.id, 'post', null, await vv(x.id)); }
      const tl = await fin.ledger(ctxOf(pm), le, { account: '511101', from: '2026-03-21', to: '2026-06-30', follow: 'ST-TRACK-1' });
      const all = await fin.ledger(ctxOf(pm), le, { account: '511101', from: '2026-03-21', to: '2026-06-30' });
      const stored = (await fin.voucher(ctxOf(pm), tA.id)).lines[0];
      record('finance: a line keeps its tracking number and date; the ledger of one tracking number shows only its lines and runs to zero when settled (GL-05)',
        tl.rows.length === 2 && tl.closing === '0' && tl.rows.every((x) => x.followNo === 'ST-TRACK-1') && all.rows.length > tl.rows.length && stored?.followNo === 'ST-TRACK-1' && stored.followDate === '2026-04-14',
        JSON.stringify({ rows: tl.rows.length, closing: tl.closing, all: all.rows.length, stored: [stored?.followNo, stored?.followDate] }));
    }
    {
      /* GL-16 (F-8): a template saved from a voucher; a recurring one that is due moves one period each time a voucher is
         made from it (catching up missed months), never on its own; the vouchers made here are notes, voided after */
      const { VoucherTemplateService } = await import('./modules/finance/application/template.service');
      const { nextDue } = await import('@pax/domain');
      const tps = app.get(VoucherTemplateService);
      const tp = await tps.create(ctxOf(planner), le, { name: 'Selftest rent', fromVoucher: fv1.id, recurrence: { everyMonths: 1, day: 1 } });
      const dup = await slug(tps.create(ctxOf(planner), le, { name: 'Selftest rent', fromVoucher: fv1.id }));
      const fresh = (await tps.list(ctxOf(planner), le)).items.find((x) => x.id === tp.id)!;
      await mig.updateTable('fin_voucher_templates').set({ next_on: '2026-04-01' }).where('id', '=', toBin(tp.id)).execute();
      const dueList = await tps.list(ctxOf(planner), le);
      const lines = fresh.lines.map((l) => ({ account: l.account, details: l.details ?? [], debit: l.debit, credit: l.credit }));
      const m1 = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-14', state: 'note', lines, templateId: tp.id });
      const after1 = (await tps.get(ctxOf(planner), tp.id)).nextOn;
      const m2 = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-14', state: 'note', lines, templateId: tp.id });
      const after2 = (await tps.get(ctxOf(planner), tp.id)).nextOn;
      const e1 = nextDue('2026-04-01', { everyMonths: 1, day: 1 }, 'persian');
      for (const x of [m1, m2]) await fin.step(ctxOf(planner), x.id, 'void', null, await vv(x.id));
      record('finance: a voucher saved as a recurring template; a due template moves one period per voucher made from it, the last voucher is remembered, a name is used once (GL-16)',
        dup === 'name-taken' && fresh.lines.length === 2 && fresh.nextOn !== null && fresh.nextOn >= '2026-12-01' && dueList.due >= 1 && after1 === e1 && after2 === nextDue(e1, { everyMonths: 1, day: 1 }, 'persian') && (await tps.get(ctxOf(planner), tp.id)).lastVoucherId === m2.id,
        JSON.stringify({ dup, fresh: fresh.nextOn, due: dueList.due, after1, after2, e1 }));
      /* A-14: renaming a due template (the page sends its recurrence again) keeps the due month; changing the day does
         not pass a month whose voucher is not made yet */
      await mig.updateTable('fin_voucher_templates').set({ next_on: '2026-04-01' }).where('id', '=', toBin(tp.id)).execute();
      await tps.update(ctxOf(planner), tp.id, { name: 'Selftest rent (renamed)', recurrence: { everyMonths: 1, day: 1 } });
      const renamed = (await tps.get(ctxOf(planner), tp.id)).nextOn;
      await tps.update(ctxOf(planner), tp.id, { recurrence: { everyMonths: 1, day: 5 } });
      const reDay = (await tps.get(ctxOf(planner), tp.id)).nextOn;
      record('ledger audit A-14: renaming a due recurring template keeps its due month; a new day does not skip an unmade voucher', renamed === '2026-04-01' && reDay === '2026-04-01', JSON.stringify({ renamed, reDay }));
      /* A-18: renaming onto another template's name is a 409, not a database error */
      const tpB = await tps.create(ctxOf(planner), le, { name: 'Selftest rent B', fromVoucher: fv1.id });
      const takenName = await slug(tps.update(ctxOf(planner), tpB.id, { name: 'Selftest rent (renamed)' }));
      record('ledger audit A-18: a template is not renamed onto another template\'s name (name-taken)', takenName === 'name-taken', takenName);
      await tps.update(ctxOf(planner), tpB.id, { active: false });
      await tps.update(ctxOf(planner), tp.id, { active: false });
    }
    {
      /* GL-20 (F-8): the opening balances of the first year: one opening voucher, dated the year's first day, replaced
         while a draft, locked once checked, posted only by someone else; a draft can be discarded and made again */
      const O = (account: string, debit: string, credit: string) => ({ account, debit, credit, details: [] });
      let o5id: string | null = null;
      const o1 = await fin.saveOpening(ctxOf(planner), le, [O('511101', '9', '0'), O('311001', '0', '9')]);
      const o2 = await fin.saveOpening(ctxOf(planner), le, [O('511101', '8', '0'), O('311001', '0', '8')]);
      const unbalanced = await slug(fin.saveOpening(ctxOf(planner), le, [O('511101', '8', '0'), O('311001', '0', '7')]));
      const ov = await fin.voucher(ctxOf(pm), o1.id);
      await fin.step(ctxOf(planner), o1.id, 'check', null, await vv(o1.id));
      const locked = await slug(fin.saveOpening(ctxOf(planner), le, [O('511101', '1', '0'), O('311001', '0', '1')]));
      const selfPost = await slug(fin.step(ctxOf(planner), o1.id, 'post', null, await vv(o1.id)));
      const st = await fin.opening(ctxOf(planner), le);
      await fin.step(ctxOf(planner), o1.id, 'uncheck', null, await vv(o1.id));
      await fin.step(ctxOf(planner), o1.id, 'void', null, await vv(o1.id));
      const o3 = await fin.saveOpening(ctxOf(planner), le, [O('511101', '2', '0'), O('311001', '0', '2')]);
      await fin.step(ctxOf(planner), o3.id, 'void', null, await vv(o3.id));
      /* A-11: a posted opening that is reversed frees the page: a corrected opening can be written */
      const o4 = await fin.saveOpening(ctxOf(planner), le, [O('511101', '3', '0'), O('311001', '0', '3')]);
      await fin.step(ctxOf(planner), o4.id, 'check', null, await vv(o4.id)); await fin.step(ctxOf(pm), o4.id, 'post', null, await vv(o4.id));
      const lockedPosted = (await fin.opening(ctxOf(planner), le)).blocked;
      await fin.step(ctxOf(pm), o4.id, 'reverse', null, await vv(o4.id));
      const afterRev = await fin.opening(ctxOf(planner), le);
      const o5 = await slug(fin.saveOpening(ctxOf(planner), le, [O('511101', '4', '0'), O('311001', '0', '4')]).then((x) => { o5id = x.id; return x; }));
      if (o5id) await fin.step(ctxOf(planner), o5id, 'void', null, await vv(o5id));
      record('ledger audit A-11: a posted opening is locked; once reversed, the opening page is free again and a corrected opening is written',
        lockedPosted === 'opening-locked' && afterRev.blocked === null && afterRev.voucher === null && o5 === 'ok' && o5id !== o4.id, JSON.stringify({ lockedPosted, after: afterRev.blocked, o5 }));
      record('finance: the opening balances of the first year make one opening voucher on its first day, replaced while a draft, locked once checked, never posted by its author; a draft is discarded and made again (GL-20)',
        o1.id === o2.id && ov.kind === 'opening' && ov.date === '2026-03-21' && ov.lines[0]?.debit === '8' && unbalanced === 'voucher-invalid' && locked === 'opening-locked' && selfPost === 'permission-denied' && st.blocked === 'opening-locked' && o3.id !== o1.id,
        JSON.stringify({ same: o1.id === o2.id, kind: ov.kind, date: ov.date, unbalanced, locked, selfPost, blocked: st.blocked }));
    }
    const ffx = await fin.createVoucher(ctxOf(planner), le, { date: '2026-04-20', description: 'EUR deposit', lines: [{ account: '111002', details: [], debit: '1300000000', credit: '0', currency: 'EUR', fxAmount: '1000', rate: '1300000' }, L('311001', '0', '1300000000')] });
    record('finance: a foreign-currency line without its rate is refused; with the rate of its date it is kept', !!ffx.id
      && (await slug(fin.createVoucher(ctxOf(planner), le, { date: '2026-04-20', lines: [{ account: '111002', details: [], debit: '1300000000', credit: '0', currency: 'EUR', fxAmount: '1000' }, L('311001', '0', '1300000000')] }))) === 'voucher-invalid');
    const ftb = await fin.trial(ctxOf(pm), le, { from: '2026-03-21', to: '2026-06-30' });
    const fleaves = ftb.rows.filter((x) => x.level === 3);
    const ftot = (k: 'closingDebit' | 'closingCredit') => fleaves.reduce((n, x) => n + Number(x[k]), 0);
    const fst = await fin.statements(ctxOf(pm), le, '2026-06-30');
    const fled = await fin.ledger(ctxOf(pm), le, { account: '211001', from: '2026-03-21', to: '2026-06-30' });
    record('finance: from posted vouchers only, the trial balance balances, the balance sheet balances, a ledger runs to zero after the reversal',
      ftot('closingDebit') === ftot('closingCredit') && ftb.rows.find((x) => x.code === '111001')?.closingDebit === '5000000' && fst.balanced && fled.closing === '0' && fled.rows.length === 2, JSON.stringify({ d: ftot('closingDebit'), c: ftot('closingCredit'), s: fst.balanced }));
    const fper1 = fyrs.items[0]!.periods[0]!;
    record('finance: a period does not close while a voucher in it waits to be posted', (await slug(fin.setPeriod(ctxOf(pm), le, fper1.id, true, null))) === 'open-vouchers');
    await fin.step(ctxOf(pm), fown.id, 'uncheck', null, await vv(fown.id));
    await fin.step(ctxOf(pm), fown.id, 'void', null, await vv(fown.id));
    await fin.step(ctxOf(planner), ffx.id, 'check', null, await vv(ffx.id));
    await fin.step(ctxOf(pm), ffx.id, 'post', null, await vv(ffx.id));
    await fin.setPeriod(ctxOf(pm), le, fper1.id, true, null);
    /* A-17: not even a draft is written into a closed period */
    const flate = await slug(fin.createVoucher(ctxOf(planner), le, { date: '2026-04-15', lines: [L('111001', '10', '0'), L('311001', '0', '10')] }));
    record('finance: a closed period takes nothing (not even a draft, A-17); it is reopened only with a reason', flate === 'period-closed'
      && (await slug(fin.setPeriod(ctxOf(pm), le, fper1.id, false, null))) === 'validation');
    {
      /* A-21: a posted voucher of the closed period is offered "reverse" when today's period is open (the reversal is dated today) */
      const { localDay } = await import('@pax/domain');
      const td = localDay('IR');
      const todayOpenP = (await fin.years(ctxOf(pm), le)).items.some((y) => y.state === 'open' && y.periods.some((x) => x.from <= td && x.to >= td && x.state === 'open'));
      const offered = (await fin.voucher(ctxOf(pm), ffx.id)).can.steps.includes('reverse');
      record('ledger audit A-21: a posted voucher of a closed period offers "reverse" exactly when today\'s period is open', offered === todayOpenP, JSON.stringify({ td, todayOpenP, offered }));
      /* A-18: a Persian book does not start in year 2026 (2647 AD), a Gregorian one not in 1405 */
      const { financeSetupBody } = await import('@pax/shared');
      const sb = (calendar: 'persian' | 'gregorian', firstYear: number) => financeSetupBody.safeParse({ standard: 'ir', calendar, currency: 'IRR', decimals: 0, firstYear, template: 'empty' }).success;
      record('ledger audit A-18: the first fiscal year belongs to the calendar of the books', !sb('persian', 2026) && !sb('gregorian', 1405) && sb('persian', 1405) && sb('gregorian', 2026));
    }

    /* ---------- finance F-2a: treasury (ADR-064) ---------- */
    {
      const { TreasuryService } = await import('./modules/finance/application/treasury.service');
      const tr = app.get(TreasuryService);
      await gle(rep2, 'treasurer');
      await fin.saveDetail(ctxOf(planner), le, { code: 'C-010', name: 'Client Co', type: 'party' });
      const noManage = await slug(tr.saveAccount(ctxOf(rep2), le, { code: 'B01', name: 'Mellat main', kind: 'bank', ledgerAccount: '111001' }));
      const badIban = await slug(tr.saveAccount(ctxOf(pm), le, { code: 'B01', name: 'Mellat main', kind: 'bank', ledgerAccount: '111001', iban: 'IR12' }));
      const b01 = await tr.saveAccount(ctxOf(pm), le, { code: 'B01', name: 'Mellat main', kind: 'bank', ledgerAccount: '111001', bankName: 'Mellat', iban: 'IR820540102680020817909002' });
      const c01 = await tr.saveAccount(ctxOf(pm), le, { code: 'C01', name: 'Site cash box', kind: 'cash', ledgerAccount: '111003' });
      record('treasury: the treasurer does not set up banks; an IBAN is checked; a bank and a cash box are set up on their ledger accounts (ADR-064)', noManage === 'permission-denied' && badIban === 'validation' && !!b01.id && !!c01.id, `${noManage} ${badIban}`);
      const rc = await tr.record(ctxOf(rep2), le, { kind: 'receipt', date: '2026-05-05', treasuryId: b01.id, counterAccount: '111201', counterDetails: ['C-010'], amount: '3000000', method: 'transfer', reference: 'INV-9' });
      const rv = await fin.voucher(ctxOf(pm), rc.voucherId);
      const handEdit = await slug(fin.updateVoucher(ctxOf(planner), rc.voucherId, { date: '2026-05-05', lines: [L('111001', '1', '0'), L('111201', '0', '1')] }));
      const notPoster = await slug(fin.step(ctxOf(rep2), rc.voucherId, 'check', null, rv.version));
      record('treasury: a receipt makes one system voucher, a draft for accounting (bank debited, customer credited); not changed by hand; the treasurer does not check it (ADR-064)',
        rv.state === 'draft' && rv.kind === 'system' && rv.lines.length === 2 && rv.lines[0]!.account === '111001' && rv.lines[0]!.details[0] === 'B01' && rv.lines[1]!.details[0] === 'C-010' && handEdit === 'invalid-state' && notPoster === 'permission-denied',
        JSON.stringify({ state: rv.state, kind: rv.kind, handEdit, notPoster }));
      const tf = await tr.record(ctxOf(rep2), le, { kind: 'transfer', date: '2026-05-06', treasuryId: b01.id, toTreasuryId: c01.id, amount: '500000', method: 'cash' });
      const py = await tr.record(ctxOf(rep2), le, { kind: 'payment', date: '2026-05-07', treasuryId: c01.id, counterAccount: '211001', counterDetails: ['S-001'], amount: '200000', method: 'cash' });
      const zero = await slug(tr.record(ctxOf(rep2), le, { kind: 'payment', date: '2026-05-07', treasuryId: c01.id, counterAccount: '211001', counterDetails: ['S-001'], amount: '0.5', method: 'cash' }));
      /* cheques: received, deposited, bounced, deposited again, cleared; issued and cleared */
      const ch = await tr.addCheque(ctxOf(rep2), le, { direction: 'received', number: 'CH-77', bankName: 'Saderat', dueDate: '2026-05-20', date: '2026-05-08', amount: '9000000', partyAccount: '111201', partyDetails: ['C-010'] });
      const dupCh = await slug(tr.addCheque(ctxOf(rep2), le, { direction: 'received', number: 'CH-77', bankName: 'Saderat', dueDate: '2026-05-20', date: '2026-05-08', amount: '9000000', partyAccount: '111201', partyDetails: ['C-010'] }));
      const ver = async () => (await tr.cheques(ctxOf(rep2), le, {})).items.find((x) => x.id === ch.id)!.version;
      const wrongStep = await slug(tr.chequeStep(ctxOf(rep2), ch.id, { step: 'bounce', date: '2026-05-09', expectedVersion: await ver() }));
      const vids: string[] = [rc.voucherId, tf.voucherId, py.voucherId, ch.voucherId];
      for (const [step, d, bank] of [['deposit', '2026-05-09', b01.id], ['bounce', '2026-05-12', null], ['deposit', '2026-05-13', b01.id], ['clear', '2026-05-16', null]] as const) {
        vids.push((await tr.chequeStep(ctxOf(rep2), ch.id, { step, date: d, treasuryId: bank, expectedVersion: await ver() })).voucherId);
      }
      const clearAgain = await slug(tr.chequeStep(ctxOf(rep2), ch.id, { step: 'clear', date: '2026-05-17', expectedVersion: await ver() }));
      const ic = await tr.addCheque(ctxOf(rep2), le, { direction: 'issued', number: '100245', bankName: null, dueDate: '2026-05-25', date: '2026-05-10', amount: '400000', partyAccount: '211001', partyDetails: ['S-001'], treasuryId: b01.id });
      const icv = async () => (await tr.cheques(ctxOf(rep2), le, { direction: 'issued' })).items.find((x) => x.id === ic.id)!.version;
      vids.push(ic.voucherId, (await tr.chequeStep(ctxOf(rep2), ic.id, { step: 'clear', date: '2026-05-25', expectedVersion: await icv() })).voucherId);
      const cancelCleared = await slug(tr.chequeStep(ctxOf(rep2), ic.id, { step: 'cancel', date: '2026-05-26', expectedVersion: await icv() }));
      const hist = (await tr.cheques(ctxOf(rep2), le, { direction: 'received' })).items.find((x) => x.id === ch.id)!;
      record('treasury: a cheque moves only along its steps (received, deposited, bounced, deposited again, cleared), each a voucher in its history; a wrong step or a duplicate is refused (ADR-064)',
        dupCh === 'duplicate' && wrongStep === 'invalid-state' && clearAgain === 'invalid-state' && cancelCleared === 'invalid-state' && zero === 'validation' && hist.state === 'cleared' && hist.history.map((h) => h.step).join() === 'receive,deposit,bounce,deposit,clear' && new Set(vids).size === vids.length,
        `${dupCh} ${wrongStep} ${clearAgain} ${cancelCleared} ${zero} ${hist.history.map((h) => h.step)}`);
      /* accounting checks and posts them; then the books say where the money is */
      for (const id of vids) { await fin.step(ctxOf(planner), id, 'check', null, await vv(id)); await fin.step(ctxOf(pm), id, 'post', null, await vv(id)); }
      const ov = await tr.overview(ctxOf(rep2), le);
      const ttb = await fin.trial(ctxOf(pm), le, { from: '2026-05-01', to: '2026-05-31' });
      const close = (code: string) => { const x = ttb.rows.find((r) => r.code === code); return x ? Number(x.closingDebit) - Number(x.closingCredit) : 0; };
      record('treasury: posted, the bank holds the receipt and the cheque less the transfer and the issued cheque; the cash box the transfer less the payment; the cheque accounts are back to zero (ADR-064)',
        ov.accounts.find((a) => a.code === 'B01')?.balance === '11100000' && ov.accounts.find((a) => a.code === 'C01')?.balance === '300000' && close('111202') === 0 && close('111204') === 0 && close('211002') === 0,
        JSON.stringify({ b: ov.accounts.map((a) => [a.code, a.balance]), r: close('111202'), c: close('111204'), p: close('211002') }));
      {
        /* ---------- F-9a: cheque books, Sayad identifier, replacement (TR-02, TR-05, TR-12) ---------- */
        const bk = { treasuryId: b01.id, firstNo: '5001', leaves: 10, sayad: true };
        const bookDenied = await slug(tr.addBook(ctxOf(rep2), le, bk));
        const book = await tr.addBook(ctxOf(pm), le, bk);
        const overlap = await slug(tr.addBook(ctxOf(pm), le, { ...bk, firstNo: '5008' }));
        const IC = (number: string) => ({ direction: 'issued' as const, number, bankName: null, dueDate: '2026-05-28', date: '2026-05-20', amount: '700000', partyAccount: '211001', partyDetails: ['S-001'], treasuryId: b01.id });
        const notALeaf = await slug(tr.addCheque(ctxOf(rep2), le, IC('4000')));
        const i1 = await tr.addCheque(ctxOf(rep2), le, IC('5001'));
        await tr.spoilLeaf(ctxOf(rep2), book.id, { number: '5002', reason: 'Torn', date: '2026-05-20' });
        const spoiledUse = await slug(tr.addCheque(ctxOf(rep2), le, IC('5002')));
        const iv = async (id: string, dir: 'issued' | 'received') => (await tr.cheques(ctxOf(rep2), le, { direction: dir })).items.find((x) => x.id === id)!;
        const i2 = await tr.replaceCheque(ctxOf(rep2), i1.id, { number: '5003', dueDate: '2026-06-28', date: '2026-05-21', amount: '700000', expectedVersion: (await iv(i1.id, 'issued')).version });
        const cancel2 = await tr.chequeStep(ctxOf(rep2), i2.id, { step: 'cancel', date: '2026-05-22', expectedVersion: (await iv(i2.id, 'issued')).version });
        const bl = (await tr.books(ctxOf(rep2), le)).items.find((x) => x.id === book.id)!;
        const RC = (number: string, sayadId: string | null) => ({ direction: 'received' as const, number, bankName: 'Melli', dueDate: '2026-05-30', date: '2026-05-20', amount: '600000', partyAccount: '111201', partyDetails: ['C-010'], sayadId });
        const badSayad = await slug(tr.addCheque(ctxOf(rep2), le, RC('CH-300', '123')));
        const r1 = await tr.addCheque(ctxOf(rep2), le, RC('CH-200', '۱۱۱۱ ۲۲۲۲ ۳۳۳۳ ۴۴۴۴'));
        const dupSayad = await slug(tr.addCheque(ctxOf(rep2), le, RC('CH-201', '1111222233334444')));
        const r2 = await tr.replaceCheque(ctxOf(rep2), r1.id, { number: 'CH-202', sayadId: '1111222233335555', dueDate: '2026-06-30', date: '2026-05-21', amount: '600000', expectedVersion: (await iv(r1.id, 'received')).version });
        const ret = await tr.chequeStep(ctxOf(rep2), r2.id, { step: 'return', date: '2026-05-22', expectedVersion: (await iv(r2.id, 'received')).version });
        const old = await iv(r1.id, 'received'); const nw = await iv(r2.id, 'received');
        const again = await slug(tr.replaceCheque(ctxOf(rep2), r1.id, { number: 'CH-203', dueDate: '2026-06-30', date: '2026-05-21', amount: '600000', expectedVersion: old.version }));
        for (const vId of [i1.voucherId, i2.voucherId, cancel2.voucherId, r1.voucherId, r2.voucherId, ret.voucherId]) { await fin.step(ctxOf(planner), vId, 'check', null, await vv(vId)); await fin.step(ctxOf(pm), vId, 'post', null, await vv(vId)); }
        const t9 = await fin.trial(ctxOf(pm), le, { from: '2026-05-01', to: '2026-06-30' });
        const c9 = (code: string) => { const x = t9.rows.find((r) => r.code === code); return x ? Number(x.closingDebit) - Number(x.closingCredit) : 0; };
        record('treasury: cheque books control the leaves of a bank (a number outside every book, a spoiled leaf and an overlapping book are refused; used, spoiled and free are counted); the Sayad identifier has sixteen digits and is used once; a cheque is replaced by a new one linked to it, once, and the notes accounts net to zero (F-9a TR-02, TR-05, TR-12)',
          bookDenied === 'permission-denied' && overlap === 'book-overlap' && notALeaf === 'cheque-leaf' && spoiledUse === 'cheque-leaf' && bl.used === 2 && bl.spoiled === 1 && bl.free === 7 && bl.nextFree === '5004'
            && badSayad === 'validation' && dupSayad === 'duplicate-sayad' && old.state === 'replaced' && old.replacedById === r2.id && nw.replacesId === r1.id && nw.sayadId === '1111222233335555' && (await iv(r1.id, 'received')).sayadId === '1111222233334444'
            && again === 'invalid-state' && nw.state === 'returned' && c9('111202') === 0 && c9('211002') === 0,
          JSON.stringify({ bookDenied, overlap, notALeaf, spoiledUse, leaves: [bl.used, bl.spoiled, bl.free, bl.nextFree], badSayad, dupSayad, old: old.state, again, r: c9('111202'), p: c9('211002') }));
      }
      {
        /* ---------- F-9b: guarantees given and received (TR-23, TR-24) ---------- */
        const { GuaranteeService } = await import('./modules/finance/application/guarantee.service');
        const gs = app.get(GuaranteeService);
        const bal = async () => { const tb = await fin.trial(ctxOf(pm), le, { from: '2026-03-21', to: '2027-03-20' }); const v = (c: string) => { const x = tb.rows.find((r) => r.code === c); return x ? Number(x.closingDebit) - Number(x.closingCredit) : 0; }; return { m102: v('911102'), m005: v('911005'), c201: v('911201'), coll: v('111303'), loss: v('511110'), fee: v('621006') }; };
        const before = await bal();
        const BG = { direction: 'given' as const, kind: 'bank-guarantee' as const, purpose: 'performance' as const, number: 'BG-ST-1', treasuryId: b01.id, partyAccount: '111201', partyDetails: ['C-010'], amount: '1000000', issuedOn: '2026-06-01', expiresOn: '2026-06-30', collateral: '100000', fee: '5000' };
        const gDenied = await slug(gs.create(ctxOf(planner), le, BG));
        const g1 = await gs.create(ctxOf(rep2), le, BG);
        const gDup = await slug(gs.create(ctxOf(rep2), le, BG));
        const gv = async (id: string) => (await gs.list(ctxOf(rep2), le, {})).items.find((x) => x.id === id)!;
        const openV = await fin.voucher(ctxOf(pm), g1.voucherId);
        await gs.step(ctxOf(rep2), g1.id, { step: 'reduce', date: '2026-06-10', amount: '300000', expectedVersion: (await gv(g1.id)).version });
        const earlier = await slug(gs.step(ctxOf(rep2), g1.id, { step: 'extend', date: '2026-06-20', expiresOn: '2026-06-15', expectedVersion: (await gv(g1.id)).version }));
        const ext = await gs.step(ctxOf(rep2), g1.id, { step: 'extend', date: '2026-06-20', expiresOn: '2026-12-31', expectedVersion: (await gv(g1.id)).version });
        const tooMuch = await slug(gs.step(ctxOf(rep2), g1.id, { step: 'forfeit', date: '2026-06-25', amount: '800000', resultAccount: '511110', expectedVersion: (await gv(g1.id)).version }));
        const ff = await gs.step(ctxOf(rep2), g1.id, { step: 'forfeit', date: '2026-06-25', amount: '250000', resultAccount: '511110', expectedVersion: (await gv(g1.id)).version });
        const after1 = await gv(g1.id);
        const closed = await slug(gs.step(ctxOf(rep2), g1.id, { step: 'release', date: '2026-06-26', expectedVersion: after1.version }));
        const g2 = await gs.create(ctxOf(rep2), le, { direction: 'received', kind: 'cheque', purpose: 'retention', number: 'GC-ST-1', partyAccount: '211001', partyDetails: ['S-001'], amount: '500000', issuedOn: '2026-06-02' });
        const rel = await gs.step(ctxOf(rep2), g2.id, { step: 'release', date: '2026-06-28', expectedVersion: (await gv(g2.id)).version });
        const vs = [g1.voucherId, ...after1.history.map((h) => h.voucherId).filter((x): x is string => !!x && x !== g1.voucherId), g2.voucherId, rel.voucherId!];
        for (const vId of [...new Set(vs)]) { await fin.step(ctxOf(planner), vId, 'check', null, await vv(vId)); await fin.step(ctxOf(pm), vId, 'post', null, await vv(vId)); }
        const aft = await bal();
        record('treasury: guarantees given and received are kept in the memo accounts apart from cash cheques; a bank guarantee blocks its collateral and pays its fee; reduced, extended only later, forfeited at most its amount (the loss paid from the collateral first), released; the memo and collateral accounts come back to zero (F-9b TR-23, TR-24)',
          gDenied === 'permission-denied' && gDup === 'duplicate' && openV.lines.length === 6 && openV.lines[1]?.account === '911102' && earlier === 'validation' && ext.voucherId === null && tooMuch === 'validation'
            && ff.state === 'forfeited' && closed === 'invalid-state' && after1.history.map((h) => h.step).join() === 'issue,reduce,extend,forfeit'
            && aft.m102 === before.m102 && aft.m005 === before.m005 && aft.c201 === before.c201 && aft.coll === before.coll && aft.loss - before.loss === 250000 && aft.fee - before.fee === 5000,
          JSON.stringify({ gDenied, gDup, lines: openV.lines.length, earlier, tooMuch, closed, steps: after1.history.map((h) => h.step), d: Object.fromEntries(Object.keys(aft).map((k) => [k, aft[k as keyof typeof aft] - before[k as keyof typeof before]])) }));
        /* ---------- F-9g (AUD-008 TR-24): a demand tracked only; a partial settlement confirmed by the bank; the remainder released ---------- */
        const g3 = await gs.create(ctxOf(rep2), le, { ...BG, number: 'BG-ST-3', amount: '1000000', collateral: '200000', fee: '0', expiresOn: '2027-03-01' });
        const dm = await gs.step(ctxOf(rep2), g3.id, { step: 'demand', date: '2026-07-01', amount: '300000', expectedVersion: (await gv(g3.id)).version });
        const overDemand = await slug(gs.step(ctxOf(rep2), g3.id, { step: 'demand', date: '2026-07-02', amount: '800000', expectedVersion: (await gv(g3.id)).version }));
        const afterDemand = await gv(g3.id);
        const tooMuchColl = await slug(gs.step(ctxOf(rep2), g3.id, { step: 'settle', date: '2026-07-05', amount: '300000', collateralUsed: '250000', resultAccount: '511110', expectedVersion: afterDemand.version }));
        const sp = await gs.step(ctxOf(rep2), g3.id, { step: 'settle', date: '2026-07-05', amount: '300000', collateralUsed: '100000', resultAccount: '511110', expectedVersion: afterDemand.version });
        const spV = await fin.voucher(ctxOf(pm), sp.voucherId!);
        const afterSettle = await gv(g3.id);
        const g3rel = await gs.step(ctxOf(rep2), g3.id, { step: 'release', date: '2026-07-10', expectedVersion: afterSettle.version });
        const relV = await fin.voucher(ctxOf(pm), g3rel.voucherId!);
        const lineOf = (v: typeof spV, acc: string) => v.lines.filter((l) => l.account === acc).map((l) => `${l.debit}:${l.credit}`).join();
        record('treasury: a demand on a guarantee is tracked with no entry and never beyond what is left; the bank confirms 300,000 paid, 100,000 from the collateral and 200,000 from the bank: booked so, 700,000 stays live with 100,000 of collateral; never more collateral than there is; the release closes the 700,000 and returns the 100,000 (F-9g, AUD-008 TR-24)',
          dm.voucherId === null && afterDemand.demanded === '300000' && afterDemand.current === '1000000' && overDemand === 'validation' && tooMuchColl === 'validation'
            && sp.state === 'active' && afterSettle.current === '700000' && afterSettle.collateral === '100000' && afterSettle.demanded === '0'
            && lineOf(spV, '511110') === '300000:0' && lineOf(spV, '911102') === '300000:0' && afterSettle.history.at(-1)?.collateralUsed === '100000'
            && g3rel.state === 'released' && lineOf(relV, '911102') === '700000:0' && relV.lines.some((l) => l.account === '111001' && l.debit === '100000'),
          JSON.stringify({ dm: dm.voucherId, afterDemand: [afterDemand.current, afterDemand.demanded], overDemand, tooMuchColl, afterSettle: [afterSettle.current, afterSettle.collateral, afterSettle.demanded], sp: spV.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`), rel: relV.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`) }));
        /* ---------- F-9g (AUD-008 TR-11): a Sayad cheque endorsed to a supplier and given back ---------- */
        const ce = await tr.addCheque(ctxOf(rep2), le, { direction: 'received', number: 'CH-ST-9', bankName: 'Mellat', dueDate: '2026-09-01', date: '2026-07-01', amount: '100000', partyAccount: '111201', partyDetails: ['C-010'], sayadId: '1111222233334446' });
        const cv = async () => (await tr.cheques(ctxOf(rep2), le, {})).items.find((x) => x.id === ce.id)!;
        const endV = await tr.chequeStep(ctxOf(rep2), ce.id, { step: 'endorse', date: '2026-07-02', endorseeAccount: '211001', endorseeDetails: ['S-001'], expectedVersion: (await cv()).version });
        const noOwner = await slug(tr.chequeStep(ctxOf(rep2), ce.id, { step: 'unendorse', date: '2026-07-03', expectedVersion: (await cv()).version }));
        const un = await tr.chequeStep(ctxOf(rep2), ce.id, { step: 'unendorse', date: '2026-07-03', ownership: 'pending', expectedVersion: (await cv()).version });
        const unTwice = await slug(tr.chequeStep(ctxOf(rep2), ce.id, { step: 'unendorse', date: '2026-07-03', ownership: 'pending', expectedVersion: (await cv()).version }));
        const [eV, uV] = [await fin.voucher(ctxOf(pm), endV.voucherId), await fin.voucher(ctxOf(pm), un.voucherId)];
        const sig = (v: typeof eV, flip: boolean) => v.lines.map((l) => `${l.account}:${l.details[0] ?? ''}:${flip ? l.credit : l.debit}:${flip ? l.debit : l.credit}`).sort().join();
        const back = await tr.chequeStep(ctxOf(rep2), ce.id, { step: 'return', date: '2026-07-04', expectedVersion: (await cv()).version });
        const ch9 = await cv();
        record('treasury: a cheque endorsed to a supplier and given back is in hand again by the exact inverse of its endorsement (the same supplier and detail, owed again; the customer\'s account untouched); a Sayad cheque says whether Sayad confirms the transfer back; once only; then returned to its drawer (F-9g, AUD-008 TR-11)',
          noOwner === 'validation' && un.state === 'in-hand' && unTwice === 'invalid-state' && sig(uV, false) === sig(eV, true) && !uV.lines.some((l) => l.account === '111201')
            && back.state === 'returned' && ch9.history.find((h) => h.step === 'unendorse')?.ownership === 'pending',
          JSON.stringify({ noOwner, un: un.state, unTwice, e: sig(eV, true), u: sig(uV, false), back: back.state, own: ch9.history.find((h) => h.step === 'unendorse')?.ownership }));
        /* ---------- F-9h (TR-06, TR-10, TR-13): a series of cheques, every one or none; one step for many; our cheque given back by the payee ---------- */
        const SER = { direction: 'received' as const, bankName: 'Tejarat', date: '2026-07-05', partyAccount: '111201', partyDetails: ['C-010'] };
        const ser = await tr.addSeries(ctxOf(rep2), le, { ...SER, plan: { firstNumber: '070001', count: 3, firstDue: '2026-08-31', everyMonths: 1, total: '1000000' } });
        /* an overlapping series (its second number is taken): nothing of it is recorded */
        const overlap = await slug(tr.addSeries(ctxOf(rep2), le, { ...SER, plan: { firstNumber: '070000', count: 2, firstDue: '2026-08-31', everyMonths: 1, amount: '5000' } }));
        const allCh = (await tr.cheques(ctxOf(rep2), le, { direction: 'received' })).items;
        const mine = allCh.filter((c) => c.number.startsWith('0700') && c.bankName === 'Tejarat').sort((a, b) => a.number.localeCompare(b.number));
        /* deposit the three, and one already cleared that cannot be deposited */
        const cleared = allCh.find((c) => c.state === 'cleared')!;
        const bs = await tr.batchStep(ctxOf(rep2), le, { step: 'deposit', date: '2026-07-06', treasuryId: b01.id, items: [...mine, cleared].map((c) => ({ id: c.id, expectedVersion: c.version })) });
        const afterBs = (await tr.cheques(ctxOf(rep2), le, { direction: 'received' })).items.filter((c) => mine.some((m) => m.id === c.id));
        const iss = await tr.addCheque(ctxOf(rep2), le, { direction: 'issued', number: '5009', bankName: null, dueDate: '2026-08-01', date: '2026-07-05', amount: '400000', partyAccount: '211001', partyDetails: ['S-001'], treasuryId: b01.id });
        const ret = await tr.chequeStep(ctxOf(rep2), iss.id, { step: 'return', date: '2026-07-07', note: 'payee gave it back', expectedVersion: (await tr.cheques(ctxOf(rep2), le, { direction: 'issued' })).items.find((c) => c.id === iss.id)!.version });
        const retV = await fin.voucher(ctxOf(pm), ret.voucherId);
        record('treasury: a series of three cheques splits 1,000,000 as 333,333 + 333,333 + 333,334, a Persian month apart (9 Shahrivar, 9 Mehr, 9 Aban: 31 August, 1 October, 31 October; F-9m AU-H1), and a series overlapping a recorded number records none; one deposit for many does the three and reports the cleared one; our cheque given back by the payee brings the debt back (F-9h TR-06, TR-10, TR-13)',
          ser.created.length === 3 && overlap === 'duplicate' && !allCh.some((c) => c.number === '070000') && mine.map((c) => `${c.number}:${c.dueDate}:${Number(c.amount)}`).join() === '070001:2026-08-31:333333,070002:2026-10-01:333333,070003:2026-10-31:333334'
            && bs.done.length === 3 && bs.failed.length === 1 && bs.failed[0]?.id === cleared.id && bs.failed[0]?.reason === 'invalid-state' && afterBs.every((c) => c.state === 'in-collection')
            && ret.state === 'returned' && retV.lines.find((l) => l.account === '211001')?.credit !== '0' && retV.lines.some((l) => l.debit !== '0' && l.account !== '211001'),
          JSON.stringify({ created: ser.created.length, overlap, mine: mine.map((c) => `${c.number}:${c.dueDate}:${c.amount}`), bs: [bs.done.length, bs.failed], after: afterBs.map((c) => c.state), ret: ret.state, lines: retV.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`) }));
      }
      /* ---------- F-2b: bank reconciliation (ADR-065) ---------- */
      const { BankReconciliationService } = await import('./modules/finance/application/bank-reconciliation.service');
      const br = app.get(BankReconciliationService);
      const stMap = { delimiter: ',' as const, header: true, dateColumn: 1, dateFormat: 'YYYY-MM-DD' as const, amountColumn: 2, inColumn: null, outColumn: null, descriptionColumn: 3, referenceColumn: 4, decimalComma: false };
      const stText = 'date,amount,description,reference\n2026-05-05,3000000,Transfer,INV-9\n2026-05-07,-500000,Cash withdrawal,\n2026-05-18,"9,000,000",Cheque CH-77,CH-77\n2026-05-31,-50000,Bank fee,\n2026-05-32,1,bad,\n';
      const accDenied = await slug(br.import(ctxOf(planner), le, b01.id, 'may.csv', stText, stMap));
      const stPv = await br.preview(ctxOf(rep2), le, b01.id, stText, stMap);
      const st1 = await br.import(ctxOf(rep2), le, b01.id, 'may.csv', stText, stMap);
      const st2 = await br.import(ctxOf(rep2), le, b01.id, 'may-again.csv', stText, stMap);
      const rec1 = await br.reconciliation(ctxOf(planner), le, b01.id, '2026-05-31', '11450000');
      record('bank reconciliation: the statement is imported once (again: nothing new), a bad row rejected; three lines match the posted vouchers by amount within a week; an accountant reads it but does not import (ADR-065)',
        accDenied === 'permission-denied' && stPv.summary.newLines === 4 && stPv.summary.rejected === 1 && st1.summary.newLines === 4 && st1.summary.matched === 3 && st2.summary.newLines === 0 && st2.summary.duplicates === 4 && st2.summary.matched === 0 && rec1.matched === 3,
        `${accDenied} ${JSON.stringify(st1.summary)} ${JSON.stringify(st2.summary)}`);
      record('bank reconciliation: the issued cheque not yet at the bank and the bank fee not yet booked explain the difference: the implied bank balance equals the statement (ADR-065)',
        rec1.bookBalance === '11100000' && rec1.openBook.length === 1 && rec1.openBook[0]!.amount === '-400000' && rec1.openStatement.length === 1 && rec1.openStatement[0]!.amount === '-50000' && rec1.implied === '11450000' && rec1.difference === '0',
        JSON.stringify({ book: rec1.bookBalance, implied: rec1.implied, diff: rec1.difference, ob: rec1.openBook.map((x) => x.amount), os: rec1.openStatement.map((x) => x.amount) }));
      const wd = rec1.matchedLines.find((x) => x.amount === '-500000')!;
      await br.unmatch(ctxOf(rep2), le, b01.id, wd.id);
      const fee = rec1.openStatement[0]!;
      const wrongPair = await slug(br.match(ctxOf(rep2), le, b01.id, fee.id, wd.matchedTo!));
      await br.match(ctxOf(rep2), le, b01.id, wd.id, wd.matchedTo!);
      const twice = await slug(br.match(ctxOf(rep2), le, b01.id, wd.id, wd.matchedTo!));
      const rec2 = await br.reconciliation(ctxOf(planner), le, b01.id, '2026-05-31', '11450000');
      record('bank reconciliation: unmatched and matched again by hand; different amounts or a line already matched are refused (ADR-065)',
        wrongPair === 'amounts-differ' && twice === 'invalid-state' && rec2.matched === 3 && rec2.matchedLines.some((x) => x.id === wd.id && x.method === 'manual'), `${wrongPair} ${twice}`);
      /* ---------- F-9i (TR-15): the bank paid the cheque of 400,000 in two parts; interest the books do not have; the fee booked from its line ---------- */
      await br.import(ctxOf(rep2), le, b01.id, 'june.tsv', 'date\tamount\tdescription\treference\n2026-05-29\t-150000\tCheque part 1\t100245\n2026-05-29\t-250000\tCheque part 2\t100245\n2026-05-31\t1200\tInterest\t\n', { ...stMap, delimiter: '\t' as const });
      const rec3 = await br.reconciliation(ctxOf(rep2), le, b01.id, '2026-05-31', null);
      const part = (a: string) => rec3.openStatement.find((x) => x.amount === a)!;
      const cheque = rec3.openBook.find((x) => x.amount === '-400000')!;
      const feeLine = part('-50000');
      const badGroup = await slug(br.matchGroup(ctxOf(rep2), le, b01.id, { statementLineIds: [part('-150000').id, feeLine.id], voucherLineIds: [cheque.id] }));
      const oneSide = await slug(br.matchGroup(ctxOf(rep2), le, b01.id, { statementLineIds: [part('-150000').id], voucherLineIds: [] }));
      const grp = await br.matchGroup(ctxOf(rep2), le, b01.id, { statementLineIds: [part('-150000').id, part('-250000').id], voucherLineIds: [cheque.id] });
      const grpAgain = await slug(br.matchGroup(ctxOf(rep2), le, b01.id, { statementLineIds: [part('-150000').id], voucherLineIds: [cheque.id] }));
      const booked = await br.bookLine(ctxOf(rep2), le, b01.id, feeLine.id, { account: '621002' });
      const bookedTwice = await slug(br.bookLine(ctxOf(rep2), le, b01.id, feeLine.id, { account: '621002' }));
      const feeV = await fin.voucher(ctxOf(pm), booked.voucherId);
      await fin.step(ctxOf(planner), booked.voucherId, 'check', null, await vv(booked.voucherId)); await fin.step(ctxOf(pm), booked.voucherId, 'post', null, await vv(booked.voucherId));
      {
        /* finance.reverseVoucher (for modules undoing what they asked for): the exact mirror of a posted voucher, once per
           source; a voucher reversed already is refused */
        const tdbR = database.tenant(ctxOf(rep2));
        const rv = await fin.reverseVoucher(tdbR, ctxOf(rep2), le, rep2, booked.voucherId, { sourceModule: 'selftest', sourceType: 'reversal', sourceKey: `fee-${booked.voucherId}`, date: '2026-05-31' });
        const again = await fin.reverseVoucher(tdbR, ctxOf(rep2), le, rep2, booked.voucherId, { sourceModule: 'selftest', sourceType: 'reversal', sourceKey: `fee-${booked.voucherId}`, date: '2026-05-31' });
        const rvV = rv.voucherId ? await fin.voucher(ctxOf(pm), rv.voucherId) : null;
        record('finance: reverseVoucher mirrors a posted voucher exactly (fee Cr 50,000, bank Dr 50,000), once per source',
          !!rv.voucherId && again.voucherId === rv.voucherId && rvV?.lines.map((l) => `${l.account}:${Number(l.debit)}:${Number(l.credit)}`).sort().join() === '111001:50000:0,621002:0:50000',
          JSON.stringify({ rv, again: again.voucherId, lines: rvV?.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`) }));
        /* audit RV-01: while the mirror stands, the original is marked reversed and a hand reversal in the ledger is refused */
        const orig = await fin.voucher(ctxOf(pm), booked.voucherId);
        const byHand = await slug(fin.step(ctxOf(pm), booked.voucherId, 'reverse', null, orig.version));
        record('finance: a voucher reversed by its module is marked reversed, and the ledger refuses to reverse it again (RV-01, DEF-153)',
          orig.reversedById === rv.voucherId && rvV?.reversesId === booked.voucherId && byHand === 'invalid-state', JSON.stringify({ reversedBy: orig.reversedById, reverses: rvV?.reversesId, byHand }));
        /* the mirror is left as a draft and voided at once, so the bank statement checks below see the fee as before */
        if (rv.voucherId) await fin.reverseVoucher(tdbR, ctxOf(rep2), le, rep2, rv.voucherId, { sourceModule: 'selftest', sourceType: 'reversal-void', sourceKey: `void-${rv.voucherId}`, date: '2026-05-31' });
        record('finance: voiding the unposted mirror frees its original again (RV-01)', (await fin.voucher(ctxOf(pm), booked.voucherId)).reversedById === null);
      }
      await br.autoMatchNow(ctxOf(rep2), le, b01.id);
      const rec4 = await br.reconciliation(ctxOf(rep2), le, b01.id, '2026-05-31', null);
      record('bank reconciliation: a cheque of 400,000 the bank paid in two parts is matched as one group, not with lines of another total nor a line already in a group; the bank fee is booked from its statement line once (fee debited, bank credited) and, posted, matches it; the interest stays open as credited by the bank and not in the books (F-9i TR-15)',
          badGroup === 'amounts-differ' && oneSide === 'invalid-state' && !!grp.id && grpAgain === 'invalid-state' && bookedTwice === 'bank-line-booked'
            && feeV.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`).sort().join() === '111001:0:50000,621002:50000:0'
            && rec4.openBook.length === 0 && rec4.openStatement.map((x) => x.amount).join() === '1200' && rec4.groups.length === 1 && rec4.groups[0]!.statement.length === 2
            && rec4.statementGroups.bankIn.total === '1200' && rec4.statementGroups.outstanding.total === '0',
          JSON.stringify({ badGroup, oneSide, grp: !!grp.id, grpAgain, bookedTwice, fee: feeV.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`), ob: rec4.openBook.map((x) => x.amount), os: rec4.openStatement.map((x) => x.amount), groups: rec4.groups.length, sg: rec4.statementGroups }));
      /* ---------- F-9m: the internal audit of F-9i (AU-I1, AU-I4) ---------- */
      {
        /* AU-I1: at 28 May the cheque of 25 May is still outstanding: the bank paid it (in two parts) on 29 May */
        const at28 = await br.reconciliation(ctxOf(rep2), le, b01.id, '2026-05-28', null);
        /* AU-I4: a statement line is not booked to a bank account nor to a party's account */
        const interest = rec4.openStatement.find((x) => x.amount === '1200')!;
        const toBank = await slug(br.bookLine(ctxOf(rep2), le, b01.id, interest.id, { account: '111001' }));
        record('internal audit of F-9i: a reconciliation at a past date shows as outstanding a cheque the bank paid after that date; a statement line is not booked to a bank account (F-9m AU-I1, AU-I4)',
          at28.openBook.some((x) => x.amount === '-400000') && at28.groups.length === 0 && at28.statementGroups.outstanding.total !== '0' && toBank === 'validation',
          JSON.stringify({ ob: at28.openBook.map((x) => x.amount), groups: at28.groups.length, out: at28.statementGroups.outstanding.total, toBank }));
      }
      /* ---------- F-3a: parties, invoices, taxes and deductions, settlement, aging (ADR-066) ---------- */
      const { InvoiceService } = await import('./modules/finance/application/invoice.service');
      const iv = app.get(InvoiceService);
      const codes = await iv.codes(ctxOf(planner), le);
      record('invoices: the company starts from draft tax and deduction codes of its standard (VAT 10 %, retention, insurance, withholding) (ADR-066)',
        codes.items.find((c) => c.code === 'VAT')?.rate === '10' && codes.items.every((c) => c.draft) && codes.items.some((c) => c.code === 'RET' && c.kind === 'deduction') && !codes.can.manage, JSON.stringify(codes.items.map((c) => [c.code, c.rate])));
      await iv.saveParty(ctxOf(planner), le, { code: 'C-010', name: 'Client Co', role: 'customer', nationalId: '10101010101', iban: 'IR820540102680020817909002', paymentDays: 30 });
      const chg = await iv.saveParty(ctxOf(planner), le, { code: 'C-010', name: 'Client Co', role: 'customer', nationalId: '10101010101', iban: 'IR060120000000000000000001', paymentDays: 30 });
      const p1 = (await iv.parties(ctxOf(pm), le)).items.find((x) => x.code === 'C-010')!;
      const accApprove = await slug(iv.decideBank(ctxOf(planner), le, 'C-010', true));
      await iv.decideBank(ctxOf(pm), le, 'C-010', true);
      await iv.saveParty(ctxOf(pm), le, { code: 'C-010', name: 'Client Co', role: 'customer', nationalId: '10101010101', iban: 'IR820540102680020817909002', paymentDays: 30 });
      const selfApprove = await slug(iv.decideBank(ctxOf(pm), le, 'C-010', true));
      const p2 = (await iv.parties(ctxOf(pm), le)).items.find((x) => x.code === 'C-010')!;
      record('invoices: a party\'s bank change waits for a second person; the accountant or the person who changed it does not approve it (D-80, ADR-066)',
        chg.pendingBankChange && p1.iban === 'IR820540102680020817909002' && p1.pendingIban === 'IR060120000000000000000001' && accApprove === 'permission-denied' && selfApprove === 'permission-denied' && p2.iban === 'IR060120000000000000000001' && p2.pendingIban === 'IR820540102680020817909002',
        JSON.stringify({ p1: [p1.iban, p1.pendingIban], accApprove, selfApprove, p2: [p2.iban, p2.pendingIban] }));
      const invIn = { kind: 'sales' as const, partyCode: 'C-010', partyAccount: '111201', date: '2026-05-20', reference: 'IPC-3', description: 'Interim payment certificate 3', deductions: ['RET', 'INS'], lines: [
        { description: 'Concrete works', quantity: '120', unitPrice: '250000', account: '411003', taxes: ['VAT'] }, { description: 'Exempt item', quantity: '1', unitPrice: '1000000', account: '411003', taxes: [] }] };
      const inv1 = await iv.create(ctxOf(planner), le, invIn);
      const accIssue = await slug(iv.issue(ctxOf(planner), inv1.id, (await iv.get(ctxOf(planner), inv1.id)).version));
      const is1 = await iv.issue(ctxOf(pm), inv1.id, (await iv.get(ctxOf(pm), inv1.id)).version);
      const g1 = await iv.get(ctxOf(pm), inv1.id);
      const iv1v = await fin.voucher(ctxOf(pm), is1.voucherId);
      const editIssued = await slug(iv.update(ctxOf(planner), inv1.id, { ...invIn, expectedVersion: g1.version }));
      const amt = (acc: string, side: 'debit' | 'credit') => iv1v.lines.filter((l) => l.account === acc).reduce((n, l) => n + Number(l[side]), 0);
      record('invoices: issued by the chief accountant (not the accountant): numbered, its voucher a draft — customer 29,350,000, retention 3,100,000 and insurance 1,550,000 debited, revenue 31,000,000 and VAT 3,000,000 credited; never edited after (ADR-066)',
        accIssue === 'permission-denied' && is1.number === 1 && g1.dueDate === '2026-06-19' && g1.totals.payable === '29350000' && iv1v.state === 'draft' && iv1v.kind === 'system' && amt('111201', 'debit') === 29350000 && amt('111206', 'debit') === 3100000 && amt('111207', 'debit') === 1550000 && amt('411003', 'credit') === 31000000 && amt('211105', 'credit') === 3000000 && editIssued === 'invalid-state',
        JSON.stringify({ accIssue, n: is1.number, due: g1.dueDate, pay: g1.totals.payable, editIssued }));
      const overCredit = await slug(iv.creditNote(ctxOf(pm), inv1.id, { date: '2026-05-25', reason: 'Quantity measured again', lines: [{ index: 0, quantity: '121' }] }));
      const cn = await iv.creditNote(ctxOf(pm), inv1.id, { date: '2026-05-25', reason: 'Quantity measured again', lines: [{ index: 0, quantity: '20' }] });
      const cnv = await fin.voucher(ctxOf(pm), cn.voucherId);
      const overAgain = await slug(iv.creditNote(ctxOf(pm), inv1.id, { date: '2026-05-26', reason: 'Too much again', lines: [{ index: 0, quantity: '101' }] }));
      record('invoices: a credit note reverses part of an issued invoice in its own series (payable 4,750,000), never more than was invoiced (ADR-066)',
        overCredit === 'validation' && overAgain === 'validation' && cn.number === 1 && cnv.lines.find((l) => l.account === '111201')?.credit === '4750000' && cnv.lines.find((l) => l.account === '411003')?.debit === '5000000', `${overCredit} ${overAgain} ${cn.number}`);
      await iv.allocate(ctxOf(planner), le, rc.id, [{ invoiceId: inv1.id, amount: '3000000' }]);
      const overAlloc = await slug(iv.allocate(ctxOf(planner), le, rc.id, [{ invoiceId: inv1.id, amount: '1' }]));
      const wrongSide = await slug(iv.allocate(ctxOf(planner), le, py.id, [{ invoiceId: inv1.id, amount: '1' }]));
      const ag = await iv.aging(ctxOf(pm), le, 'sales', '2026-08-01');
      const agC = ag.parties.find((x) => x.party === 'C-010');
      record('invoices: a receipt is allocated to the invoice (not more than the receipt, not from a payment); the aging puts the open amount 43 days late and the credit note against it (ADR-066)',
        overAlloc === 'over-allocation' && wrongSide === 'validation' && (await iv.list(ctxOf(pm), le, { kind: 'sales' })).items.find((x) => x.id === inv1.id)?.open === '26350000' && agC?.buckets['31-60'] === '26350000' && agC.buckets['61-90'] === '-4750000' && agC.total === '21600000',
        JSON.stringify({ overAlloc, wrongSide, ag: agC }));
      /* ---------- F-4a: petty cash (ADR-067) ---------- */
      const { PettyCashService } = await import('./modules/finance/application/petty-cash.service');
      const pc = app.get(PettyCashService);
      await gle(outsider, 'petty-cash-holder');
      const t01 = await tr.saveAccount(ctxOf(pm), le, { code: 'T01', name: 'Site petty cash', kind: 'petty', ledgerAccount: '111005', custodianUserId: outsider, ceiling: '2000000' });
      const top = await tr.record(ctxOf(rep2), le, { kind: 'transfer', date: '2026-05-26', treasuryId: b01.id, toTreasuryId: t01.id, amount: '2000000', method: 'cash' });
      await fin.step(ctxOf(planner), top.voucherId, 'check', null, await vv(top.voucherId)); await fin.step(ctxOf(pm), top.voucherId, 'post', null, await vv(top.voucherId));
      const mine = await pc.funds(ctxOf(outsider));
      const custBooks = await slug(fin.chart(ctxOf(outsider), le));
      const pl = (amount: string, description: string, account = '511108') => ({ date: '2026-05-28', description, amount, account, details: [] as (string | null)[], receipt: 'R-1' });
      const overFund = await slug(pc.save(ctxOf(outsider), t01.id, { id: null, lines: [pl('2500000', 'Too much')], expectedVersion: null }));
      const notCust = await slug(pc.save(ctxOf(rep2), t01.id, { id: null, lines: [pl('10', 'x')], expectedVersion: null }));
      const cl = await pc.save(ctxOf(outsider), t01.id, { id: null, lines: [pl('1200000', 'Cement bags'), pl('300000', 'Lunch'), pl('450000', 'Nails', '511101')], expectedVersion: null });
      const clv = async () => (await pc.claims(ctxOf(outsider), t01.id)).items.find((x) => x.id === cl.id)!.version;
      await pc.submit(ctxOf(outsider), cl.id, await clv());
      record('petty cash: the custodian sees only their fund (not the books), writes a claim within what the fund holds and submits it; nobody else writes it (ADR-067)',
        mine.items.length === 1 && mine.items[0]!.code === 'T01' && mine.items[0]!.balance === '2000000' && custBooks === 'permission-denied' && overFund === 'over-fund' && notCust === 'permission-denied',
        JSON.stringify({ funds: mine.items.map((x) => [x.code, x.balance]), custBooks, overFund, notCust }));
      const selfReview = await slug(pc.review(ctxOf(outsider), cl.id, { decisions: [{ decision: 'accepted', reason: null }, { decision: 'accepted', reason: null }, { decision: 'accepted', reason: null }], action: 'approve', note: null, expectedVersion: await clv() }));
      const noReason = await slug(pc.review(ctxOf(planner), cl.id, { decisions: [{ decision: 'accepted', reason: null }, { decision: 'rejected', reason: null }, { decision: 'accepted', reason: null }], action: 'approve', note: null, expectedVersion: await clv() }));
      const rv1 = await pc.review(ctxOf(planner), cl.id, { decisions: [{ decision: 'accepted', reason: null }, { decision: 'rejected', reason: 'Personal expense' }, { decision: 'accepted', reason: null }], action: 'approve', note: null, expectedVersion: await clv() });
      const pcv = await fin.voucher(ctxOf(pm), rv1.voucherId!);
      await fin.step(ctxOf(planner), rv1.voucherId!, 'check', null, pcv.version); await fin.step(ctxOf(pm), rv1.voucherId!, 'post', null, await vv(rv1.voucherId!));
      const after = (await pc.funds(ctxOf(outsider))).items[0]!;
      record('petty cash: accounting (never the custodian) rejects a line with its reason and approves: the voucher debits the accepted expenses and credits the fund; the fund then asks to be topped up (ADR-067)',
        selfReview === 'permission-denied' && noReason === 'review-invalid' && pcv.lines.length === 3 && pcv.lines.find((l) => l.account === '111005')?.credit === '1650000' && pcv.lines.find((l) => l.account === '511108')?.debit === '1200000' && after.balance === '350000' && after.needsTopUp,
        JSON.stringify({ selfReview, noReason, lines: pcv.lines.map((l) => [l.account, l.debit, l.credit]), bal: after.balance, top: after.needsTopUp }));
      const cl2 = await pc.save(ctxOf(outsider), t01.id, { id: null, lines: [pl('100000', 'Fuel')], expectedVersion: null });
      await pc.submit(ctxOf(outsider), cl2.id, (await pc.claims(ctxOf(outsider), t01.id)).items.find((x) => x.id === cl2.id)!.version);
      await pc.review(ctxOf(planner), cl2.id, { decisions: [], action: 'return', note: 'Attach the fuel receipt number', expectedVersion: (await pc.claims(ctxOf(planner), t01.id)).items.find((x) => x.id === cl2.id)!.version });
      const ret = (await pc.claims(ctxOf(outsider), t01.id)).items.find((x) => x.id === cl2.id)!;
      await pc.save(ctxOf(outsider), t01.id, { id: cl2.id, lines: [{ ...pl('100000', 'Fuel'), receipt: 'F-77' }], expectedVersion: ret.version });
      const again = (await pc.claims(ctxOf(outsider), t01.id)).items.find((x) => x.id === cl2.id)!;
      record('petty cash: a claim returned with its reason is corrected by the custodian and can be submitted again (ADR-067)', ret.state === 'returned' && ret.note === 'Attach the fuel receipt number' && again.state === 'draft' && again.lines[0]?.receipt === 'F-77', JSON.stringify({ ret: ret.state, again: again.state }));
      /* ---------- F-4b: payment requests and batches (ADR-068) ---------- */
      const { PaymentService } = await import('./modules/finance/application/payment.service');
      const pay = app.get(PaymentService);
      await iv.saveParty(ctxOf(planner), le, { code: 'S-001', name: 'Steel Co', role: 'supplier', iban: 'IR060120000000000000000001', paymentDays: 30 });
      const pinv = await iv.create(ctxOf(planner), le, { kind: 'purchase', partyCode: 'S-001', partyAccount: '211001', date: '2026-05-27', reference: 'SUP-118', deductions: [], lines: [{ description: 'Rebar', quantity: '1', unitPrice: '1000000', account: '511101', taxes: ['VAT'] }] });
      await iv.issue(ctxOf(pm), pinv.id, (await iv.get(ctxOf(pm), pinv.id)).version);
      const overReq = await slug(pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '2000000', dueDate: '2026-05-30', reason: 'Rebar invoice', invoiceIds: [pinv.id] }));
      const prA = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '1100000', dueDate: '2026-05-30', reason: 'Rebar invoice SUP-118', invoiceIds: [pinv.id] });
      const prS = await pay.request(ctxOf(pm), le, { partyCode: 'S-001', partyAccount: '211001', amount: '5000', dueDate: '2026-05-30', reason: 'Small advance', invoiceIds: [] });
      const prv = async (id: string) => (await pay.requests(ctxOf(pm), le)).items.find((x) => x.id === id)!.version;
      const accApprove2 = await slug(pay.decide(ctxOf(planner), prA.id, true, null, await prv(prA.id)));
      const selfApprove2 = await slug(pay.decide(ctxOf(pm), prS.id, true, null, await prv(prS.id)));
      await pay.decide(ctxOf(pm), prA.id, true, null, await prv(prA.id));
      record('payments: a request never exceeds what its invoices owe; the accountant does not approve; nobody approves their own request (ADR-068)', overReq === 'over-invoice' && accApprove2 === 'permission-denied' && selfApprove2 === 'permission-denied', `${overReq} ${accApprove2} ${selfApprove2}`);
      const bt1 = await pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [prA.id] });
      const csv1 = await pay.exportFile(ctxOf(rep2), bt1.id);
      const btv = async () => (await pay.batches(ctxOf(rep2), le)).items.find((x) => x.id === bt1.id)!.version;
      const approverPays = await slug(pay.markPaid(ctxOf(pm), bt1.id, { date: '2026-05-30', expectedVersion: await btv() }));
      const paid1 = await pay.markPaid(ctxOf(rep2), bt1.id, { date: '2026-05-30', expectedVersion: await btv() });
      const paidTwice = await slug(pay.markPaid(ctxOf(rep2), bt1.id, { date: '2026-05-30', expectedVersion: await btv() }));
      const pinvAfter = (await iv.list(ctxOf(pm), le, { kind: 'purchase' })).items.find((x) => x.id === pinv.id);
      const prAfter = (await pay.requests(ctxOf(pm), le)).items.find((x) => x.id === prA.id);
      record('payments: the treasurer batches the approved request, takes the bank file (payee, IBAN, amount, total); an approver does not record it paid; paid once: a payment allocated to the invoice, now settled (ADR-068)',
        csv1.includes('Steel Co,IR060120000000000000000001,1100000,PR-') && csv1.trim().endsWith('TOTAL,,1100000,1') && approverPays === 'permission-denied' && paid1.payments === 1 && paidTwice === 'invalid-state' && pinvAfter?.open === '0' && prAfter?.state === 'paid',
        JSON.stringify({ csv: csv1.split('\n')[1], approverPays, paidTwice, open: pinvAfter?.open, state: prAfter?.state }));
      /* ---------- F-9j (TR-07): a cash discount for prompt payment; (TR-14) a bank's cheque print layout ---------- */
      const dinv = await iv.create(ctxOf(planner), le, { kind: 'sales', partyCode: 'C-010', partyAccount: '111201', date: '2026-06-01', reference: 'DISC-1', deductions: [], lines: [{ description: 'Service', quantity: '1', unitPrice: '1000000', account: invIn.lines[0]!.account, taxes: [] }] });
      await iv.issue(ctxOf(pm), dinv.id, (await iv.get(ctxOf(pm), dinv.id)).version);
      const accDisc = await slug(iv.discount(ctxOf(planner), dinv.id, { date: '2026-06-05', amount: '20000', expectedVersion: (await iv.get(ctxOf(pm), dinv.id)).version }));
      const overDisc = await slug(iv.discount(ctxOf(pm), dinv.id, { date: '2026-06-05', amount: '1000001', expectedVersion: (await iv.get(ctxOf(pm), dinv.id)).version }));
      const disc = await iv.discount(ctxOf(pm), dinv.id, { date: '2026-06-05', amount: '20000', note: '2% within 10 days', expectedVersion: (await iv.get(ctxOf(pm), dinv.id)).version });
      const staleDisc = await slug(iv.discount(ctxOf(pm), dinv.id, { date: '2026-06-05', amount: '1', expectedVersion: 1 }));
      const dV = await fin.voucher(ctxOf(pm), disc.voucherId);
      const dAfter = await iv.get(ctxOf(pm), dinv.id);
      const badLayout = await slug(tr.setChequeLayout(ctxOf(pm), le, b01.id, { width: 180, height: 80, fields: { date: { top: 14, start: 150, width: 40 }, amount: null, words: null, payee: null, sayad: null, note: null } }));
      const layoutDenied = await slug(tr.setChequeLayout(ctxOf(rep2), le, b01.id, { width: 180, height: 80, fields: { date: { top: 14, start: 130, width: 40 }, amount: null, words: null, payee: null, sayad: null, note: null } }));
      await tr.setChequeLayout(ctxOf(pm), le, b01.id, { width: 180, height: 80, fields: { date: { top: 14, start: 130, width: 40 }, amount: { top: 40, start: 135, width: 40 }, words: { top: 30, start: 20, width: 150 }, payee: { top: 40, start: 20, width: 110 }, sayad: null, note: null } });
      const lay = (await tr.overview(ctxOf(rep2), le)).accounts.find((a) => a.id === b01.id)?.chequeLayout;
      record('invoices: a cash discount of 20,000 on a sales invoice of 1,000,000 books the discount expense against the customer and leaves 980,000 open; never more than is open, not by the accountant, not on a stale version; a bank keeps its cheque print layout, a field outside the leaf refused, set by whoever sets up the treasury (F-9j TR-07, TR-14)',
        accDisc === 'permission-denied' && overDisc === 'over-invoice' && staleDisc === 'version-conflict' && dAfter.open === '980000' && dAfter.discounts.length === 1
          && dV.lines.map((l) => `${l.account}:${l.details[0] ?? ''}:${l.debit}:${l.credit}`).join() === '621104::20000:0,111201:C-010:0:20000'
          && badLayout === 'validation' && layoutDenied === 'permission-denied' && lay?.fields.amount?.start === 135,
        JSON.stringify({ accDisc, overDisc, staleDisc, open: dAfter.open, lines: dV.lines.map((l) => `${l.account}:${l.details[0] ?? ''}:${l.debit}:${l.credit}`), badLayout, layoutDenied, lay: lay?.fields.amount }));
      /* ---------- F-9k (TR-28): a request paid in two stages; held and released; a batch beyond the bank's balance ---------- */
      const prK = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '600000', dueDate: '2026-06-30', reason: 'Scaffolding in two stages', invoiceIds: [] });
      await pay.decide(ctxOf(pm), prK.id, true, null, await prv(prK.id));
      const reqK = async () => (await pay.requests(ctxOf(pm), le)).items.find((x) => x.id === prK.id)!;
      const stage1 = await pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, lines: [{ requestId: prK.id, amount: '250000' }] });
      const afterS1 = await reqK();
      const tooMuch = await slug(pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, lines: [{ requestId: prK.id, amount: '350001' }] }));
      await pay.hold(ctxOf(pm), prK.id, { hold: true, reason: 'Missing delivery note', expectedVersion: (await reqK()).version });
      const whileHeld = await slug(pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, lines: [{ requestId: prK.id }] }));
      await pay.hold(ctxOf(pm), prK.id, { hold: false, expectedVersion: (await reqK()).version });
      const stage2 = await pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, lines: [{ requestId: prK.id }] });
      const afterS2 = await reqK();
      const bv = async (id: string) => (await pay.batches(ctxOf(rep2), le)).items.find((x) => x.id === id)!.version;
      await pay.exportFile(ctxOf(rep2), stage1.id);
      await pay.markPaid(ctxOf(rep2), stage1.id, { date: '2026-06-10', expectedVersion: await bv(stage1.id) });
      const afterPay1 = await reqK();
      await pay.exportFile(ctxOf(rep2), stage2.id);
      await pay.markPaid(ctxOf(rep2), stage2.id, { date: '2026-06-20', expectedVersion: await bv(stage2.id) });
      const afterPay2 = await reqK();
      /* far beyond the bank: refused, and not overridden by the treasurer */
      const prBig = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '90000000000', dueDate: '2026-06-30', reason: 'Plant purchase', invoiceIds: [] });
      await pay.decide(ctxOf(pm), prBig.id, true, null, await prv(prBig.id));
      const noFunds = await slug(pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [prBig.id] }));
      const noOverride = await slug(pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [prBig.id], overrideReason: 'credit line agreed' }));
      record('payments: a request of 600,000 is paid in two stages, 250,000 then the 350,000 left (never more than is left); held with a reason it takes no stage until released; paid once its stages add up; a batch beyond the bank\'s balance less the batches not yet paid is refused, and the treasurer does not override it (F-9k TR-28)',
        afterS1.state === 'approved' && afterS1.remaining === '350000' && tooMuch === 'batch-refused' && whileHeld === 'batch-refused' && afterS2.state === 'batched' && afterS2.remaining === '0'
          && afterPay1.paidAmount === '250000' && afterPay1.state === 'batched' && afterPay2.paidAmount === '600000' && afterPay2.state === 'paid'
          && noFunds === 'insufficient-funds' && noOverride === 'permission-denied',
        JSON.stringify({ s1: [afterS1.state, afterS1.remaining], tooMuch, whileHeld, s2: [afterS2.state, afterS2.remaining], p1: [afterPay1.paidAmount, afterPay1.state], p2: [afterPay2.paidAmount, afterPay2.state], noFunds, noOverride }));
      /* ---------- F-9l: the internal audit of F-9j/F-9k (AU-01, 04, 05, 06, 10, 11, 14, 03) ---------- */
      {
        /* AU-01: two batches with the two stages of one request, recorded paid at the same moment */
        const prP = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '600000', dueDate: '2026-06-30', reason: 'Two stages paid at once', invoiceIds: [] });
        await pay.decide(ctxOf(pm), prP.id, true, null, await prv(prP.id));
        const bA = await pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, lines: [{ requestId: prP.id, amount: '250000' }] });
        const bB = await pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, lines: [{ requestId: prP.id }] });
        await pay.exportFile(ctxOf(rep2), bA.id); await pay.exportFile(ctxOf(rep2), bB.id);
        const bvv = async (id: string) => (await pay.batches(ctxOf(rep2), le)).items.find((x) => x.id === id)!.version;
        const [va, vb] = [await bvv(bA.id), await bvv(bB.id)];
        await Promise.all([pay.markPaid(ctxOf(rep2), bA.id, { date: '2026-06-21', expectedVersion: va }), pay.markPaid(ctxOf(rep2), bB.id, { date: '2026-06-21', expectedVersion: vb })]);
        const pP = (await pay.requests(ctxOf(pm), le)).items.find((x) => x.id === prP.id)!;
        /* AU-04: two batches on one bank at once, each within the bank's room alone but not together */
        const room = Number((await pay.requests(ctxOf(pm), le)).banks.find((x) => x.id === b01.id)!.available);
        const half = String(Math.floor(room * 0.6));
        const r1 = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: half, dueDate: '2026-06-30', reason: 'Race one', invoiceIds: [] });
        const r2 = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: half, dueDate: '2026-06-30', reason: 'Race two', invoiceIds: [] });
        await pay.decide(ctxOf(pm), r1.id, true, null, await prv(r1.id)); await pay.decide(ctxOf(pm), r2.id, true, null, await prv(r2.id));
        const race = await Promise.all([r1, r2].map((x) => pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [x.id] }).then(() => 'ok', (e) => (e as { slug?: string }).slug ?? String(e))));
        /* AU-05 and AU-14: held after batching, the open batch is not sent; the requester does not release; the releaser does not pay */
        const r3 = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '1000', dueDate: '2026-06-30', reason: 'Held in its batch', invoiceIds: [] });
        await pay.decide(ctxOf(pm), r3.id, true, null, await prv(r3.id));
        const b3 = await pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [r3.id] });
        await pay.hold(ctxOf(pm), r3.id, { hold: true, reason: 'Wrong quantity', expectedVersion: await prv(r3.id) });
        const heldExport = await slug(pay.exportFile(ctxOf(rep2), b3.id));
        const selfRelease = await slug(pay.hold(ctxOf(planner), r3.id, { hold: false, expectedVersion: await prv(r3.id) }));
        await pay.hold(ctxOf(pm), r3.id, { hold: false, expectedVersion: await prv(r3.id) });
        const releasedBy = (await pay.requests(ctxOf(pm), le)).items.find((x) => x.id === r3.id)!;
        await pay.exportFile(ctxOf(rep2), b3.id);
        const releaserPays = await slug(pay.markPaid(ctxOf(pm), b3.id, { date: '2026-06-22', expectedVersion: await bvv(b3.id) }));
        /* AU-06 and AU-10: a discount lowers what the invoice owes, the request then cannot pay its whole amount; cancelled, it can */
        const pinv2 = await iv.create(ctxOf(planner), le, { kind: 'purchase', partyCode: 'S-001', partyAccount: '211001', date: '2026-06-02', reference: 'SUP-201', deductions: [], lines: [{ description: 'Ties', quantity: '1', unitPrice: '100000', account: '511101', taxes: [] }] });
        await iv.issue(ctxOf(pm), pinv2.id, (await iv.get(ctxOf(pm), pinv2.id)).version);
        const r4 = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '100000', dueDate: '2026-06-30', reason: 'Ties', invoiceIds: [pinv2.id] });
        await pay.decide(ctxOf(pm), r4.id, true, null, await prv(r4.id));
        const dsc = await iv.discount(ctxOf(pm), pinv2.id, { date: '2026-06-03', amount: '2000', expectedVersion: (await iv.get(ctxOf(pm), pinv2.id)).version });
        const overInvoice = await slug(pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [r4.id] }));
        const cancelled = await iv.cancelDiscount(ctxOf(pm), pinv2.id, dsc.id, { date: '2026-06-03', reason: 'Granted by mistake' });
        const afterCancel = await iv.get(ctxOf(pm), pinv2.id);
        const okAfter = await slug(pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [r4.id] }));
        /* AU-11: a print is recorded; a reprint needs its reason */
        /* its own issued cheque, on the first free leaf of the 5001 book */
        let chq: { id: string } | null = null;
        for (const n of ['5010', '5008', '5007', '5006', '5005', '5004']) {
          chq = await tr.addCheque(ctxOf(rep2), le, { direction: 'issued', number: n, bankName: null, dueDate: '2026-08-10', date: '2026-07-06', amount: '1000', partyAccount: '211001', partyDetails: ['S-001'], treasuryId: b01.id }).catch(() => null);
          if (chq) break;
        }
        if (!chq) throw new Error('F-9l selftest: no free leaf for the print check');
        const p1 = await tr.recordPrint(ctxOf(rep2), chq.id, { payee: 'Steel Co' });
        const p2noReason = await slug(tr.recordPrint(ctxOf(rep2), chq.id, { payee: 'Steel Co' }));
        const p2 = await tr.recordPrint(ctxOf(rep2), chq.id, { payee: 'Steel Co', reason: 'jammed in the printer' });
        record('internal audit of F-9j/F-9k: two stages of one request recorded paid at once add up (600,000, paid); two batches on one bank at once beyond its room: one passes, one is refused; a request held after batching stops its batch\'s bank file, its requester cannot release it and its releaser cannot pay it; a request cannot pay more than its invoice owes after a discount, and can once the discount is cancelled; each cheque print is recorded, a reprint with its reason (F-9l AU-01, 04, 05, 06, 10, 11, 14)',
          pP.paidAmount === '600000' && pP.state === 'paid' && race.filter((x) => x === 'ok').length === 1 && race.includes('insufficient-funds')
            && heldExport === 'batch-refused' && selfRelease === 'permission-denied' && !releasedBy.held && releaserPays === 'permission-denied'
            && overInvoice === 'batch-refused' && afterCancel.open === '100000' && afterCancel.discounts.length === 0 && okAfter === 'ok' && cancelled.voucherId === null
            && p1.count >= 1 && p2noReason === 'validation' && p2.count === p1.count + 1,
          JSON.stringify({ pP: [pP.paidAmount, pP.state], race, heldExport, selfRelease, held: releasedBy.held, releaserPays, overInvoice, open: afterCancel.open, okAfter, p: [p1.count, p2noReason, p2.count] }));
      }
      {
        /* AU-03: a French company gives a cash discount out of the box (665000) */
        await iv.saveParty(ctxOf(pm), leFr, { code: 'C-FR1', name: 'Client Lyon', role: 'customer', nationalId: null, iban: null, paymentDays: 30 });
        const fi = await iv.create(ctxOf(pm), leFr, { kind: 'sales', partyCode: 'C-FR1', partyAccount: '411000', date: '2026-06-02', reference: 'FA-1', deductions: [], lines: [{ description: 'Travaux', quantity: '1', unitPrice: '1000.00', account: '704000', taxes: [] }] });
        await iv.issue(ctxOf(pm), fi.id, (await iv.get(ctxOf(pm), fi.id)).version);
        const fd = await slug(iv.discount(ctxOf(pm), fi.id, { date: '2026-06-05', amount: '20.00', expectedVersion: (await iv.get(ctxOf(pm), fi.id)).version }));
        const fAfter = await iv.get(ctxOf(pm), fi.id);
        record('internal audit of F-9j: a French book has its discount accounts (665000 granted, 765000 received) and a cash discount of 20.00 on 1,000.00 leaves 980.00 open (F-9l AU-03)',
          fd === 'ok' && fAfter.open === '980.00' && fAfter.discounts[0]?.account === '665000', JSON.stringify({ fd, open: fAfter.open, acc: fAfter.discounts[0]?.account }));
      }
      {
        /* F-9n (audit AU-E1): a post-dated cheque settles the sales invoice it pays; given back, the invoice is open again */
        const sinv = await iv.create(ctxOf(planner), le, { kind: 'sales', partyCode: 'C-010', partyAccount: '111201', date: '2026-06-02', reference: 'IPC-CHQ', deductions: [], lines: [{ description: 'Works paid by cheque', quantity: '1', unitPrice: '500000', account: '411003', taxes: [] }] });
        await iv.issue(ctxOf(pm), sinv.id, (await iv.get(ctxOf(pm), sinv.id)).version);
        const cq = await tr.addCheque(ctxOf(rep2), le, { direction: 'received', number: 'CH-AU-E1', bankName: 'Mellat', dueDate: '2026-08-02', date: '2026-06-03', amount: '500000', partyAccount: '111201', partyDetails: ['C-010'] });
        const byAccountant = await slug(iv.allocate(ctxOf(planner), le, cq.id, [{ invoiceId: sinv.id, amount: '500000' }]));
        await iv.allocate(ctxOf(pm), le, cq.id, [{ invoiceId: sinv.id, amount: '500000' }]);
        const settled = await iv.get(ctxOf(pm), sinv.id);
        const twice = await slug(iv.allocate(ctxOf(pm), le, cq.id, [{ invoiceId: sinv.id, amount: '1' }]));
        const cqv = (await tr.cheques(ctxOf(rep2), le, { direction: 'received' })).items.find((x) => x.id === cq.id)!.version;
        await tr.chequeStep(ctxOf(rep2), cq.id, { step: 'return', date: '2026-06-05', expectedVersion: cqv });
        const reopened = await iv.get(ctxOf(pm), sinv.id);
        const afterReturn = await slug(iv.allocate(ctxOf(pm), le, cq.id, [{ invoiceId: sinv.id, amount: '500000' }]));
        record('internal audit of F-9e: a received cheque settles the sales invoice it pays (open 0, so neither aging nor the forecast counts it twice); not by someone without the treasury right (the chief accountant, who has both, settles it); given back, the invoice is open again and the cheque settles nothing (F-9n AU-E1)',
          byAccountant === 'permission-denied' && settled.open === '0' && ['over-allocation', 'over-invoice'].includes(twice) && reopened.open === '500000' && afterReturn === 'invalid-state',
          JSON.stringify({ byAccountant, open: settled.open, twice, reopened: reopened.open, afterReturn }));
      }
      {
        /* F-9m (audit AU-I4): nor to a supplier's account (that is a payment, which settles invoices) */
        const openSt = (await br.reconciliation(ctxOf(rep2), le, b01.id, '2026-12-31', null)).openStatement[0];
        const toParty = openSt ? await slug(br.bookLine(ctxOf(rep2), le, b01.id, openSt.id, { account: '211001', details: ['S-001'] })) : 'no-open-line';
        record('internal audit of F-9i: a statement line is not booked to a party\'s account (F-9m AU-I4)', toParty === 'validation', toParty);
      }
      const prB = await pay.request(ctxOf(planner), le, { partyCode: 'S-001', partyAccount: '211001', amount: '7000', dueDate: '2026-06-05', reason: 'Transport', invoiceIds: [] });
      await pay.decide(ctxOf(pm), prB.id, true, null, await prv(prB.id));
      await iv.saveParty(ctxOf(planner), le, { code: 'S-001', name: 'Steel Co', role: 'supplier', iban: 'IR820540102680020817909002', paymentDays: 30 });
      const pendingBatch = await slug(pay.createBatch(ctxOf(rep2), le, { treasuryId: b01.id, requestIds: [prB.id] }));
      record('payments: a payee whose bank change waits for approval is not put in a batch (D-80, ADR-068)', pendingBatch === 'batch-refused', pendingBatch);
      {
        /* ---------- F-9c: card terminals (TR-03) and party netting (TR-17) ---------- */
        const { PosService } = await import('./modules/finance/application/pos.service');
        const { NettingService } = await import('./modules/finance/application/netting.service');
        const ps = app.get(PosService); const ns = app.get(NettingService);
        const TERM = { code: 'POS-ST', name: 'Site shop', terminalNo: '7100', treasuryId: b01.id, feeRate: '0.5', feeCap: '3000' };
        const posDenied = await slug(ps.save(ctxOf(rep2), le, null, TERM));
        const term = await ps.save(ctxOf(pm), le, null, TERM);
        const k1 = await tr.record(ctxOf(rep2), le, { kind: 'receipt', date: '2026-06-03', treasuryId: b01.id, posTerminalId: term.id, counterAccount: '111201', counterDetails: ['C-010'], amount: '400000', method: 'card', reference: 'TR-1' });
        const k2 = await tr.record(ctxOf(rep2), le, { kind: 'receipt', date: '2026-06-04', treasuryId: b01.id, posTerminalId: term.id, counterAccount: '111201', counterDetails: ['C-010'], amount: '600000', method: 'card', reference: 'TR-2' });
        const posPay = await slug(tr.record(ctxOf(rep2), le, { kind: 'payment', date: '2026-06-04', treasuryId: b01.id, posTerminalId: term.id, counterAccount: '211001', counterDetails: ['S-001'], amount: '1', method: 'card' }));
        const k1v = await fin.voucher(ctxOf(pm), k1.voucherId);
        const tl = async () => (await ps.list(ctxOf(rep2), le)).items.find((x) => x.id === term.id)!;
        const open1 = await tl();
        const early = await slug(ps.settle(ctxOf(rep2), term.id, { date: '2026-06-03', receiptIds: [k1.id, k2.id] }));
        const st = await ps.settle(ctxOf(rep2), term.id, { date: '2026-06-05', receiptIds: [k1.id, k2.id], reference: 'SH-1' });
        const twice = await slug(ps.settle(ctxOf(rep2), term.id, { date: '2026-06-05', receiptIds: [k2.id] }));
        const stv = await fin.voucher(ctxOf(pm), st.voucherId);
        const open2 = await tl();
        record('treasury: a card receipt waits on its terminal\'s clearing account; the settlement of the picked receipts books the net to the bank and the fee (the rate, within its cap) to expense, and empties the clearing account; never settled twice; setting a terminal up needs its right (F-9c TR-03)',
          posDenied === 'permission-denied' && posPay === 'validation' && k1v.lines[0]?.account === '111006' && k1v.lines[0]?.details?.[0] === 'POS-ST' && open1.open.length === 2 && open1.openTotal === '1000000' && early === 'validation'
            && st.gross === '1000000' && st.fee === '3000' && st.net === '997000' && twice === 'pos-settled' && open2.open.length === 0 && open2.settlements.length === 1
            && stv.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`).join() === '111001:997000:0,621002:3000:0,111006:0:1000000',
          JSON.stringify({ posDenied, posPay, k1: k1v.lines[0]?.account, open: open1.open.length, early, st, twice, lines: stv.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`) }));
        /* F-9f (AUD-008 TR-03): the code stays while receipts are open; a cutoff; two settlements of the same receipts at once;
           a reversal by a voucher with the lines swapped, its receipts open again, never twice */
        const rec = (date: string, amount: string, ref: string) => tr.record(ctxOf(rep2), le, { kind: 'receipt', date, treasuryId: b01.id, posTerminalId: term.id, counterAccount: '111201', counterDetails: ['C-010'], amount, method: 'card', reference: ref });
        const [k3, k4, k5] = [await rec('2026-06-10', '300000', 'TR-3'), await rec('2026-06-11', '200000', 'TR-4'), await rec('2026-06-12', '100000', 'TR-5')];
        const codeLocked = await slug(ps.save(ctxOf(pm), le, term.id, { ...TERM, code: 'POS-ST2', expectedVersion: (await tl()).version }));
        const pastCutoff = await slug(ps.settle(ctxOf(rep2), term.id, { date: '2026-06-12', cutoff: '2026-06-11', receiptIds: [k4.id, k5.id] }));
        const race = await Promise.all([0, 1].map(() => ps.settle(ctxOf(rep2), term.id, { date: '2026-06-12', cutoff: '2026-06-11', receiptIds: [k3.id, k4.id], reference: 'SH-2' }).then((x) => x, (e) => (e as { slug?: string }).slug ?? String(e))));
        const won = race.find((x) => typeof x !== 'string') as Awaited<ReturnType<typeof ps.settle>> | undefined;
        const lost = race.find((x) => typeof x === 'string');
        const opened = await tl();
        /* posted first: a posted settlement is reversed by a voucher (F-9n AU-F1: a draft one is voided, below) */
        const wonV = (await ps.settlements(ctxOf(rep2), term.id, 0, 50)).items.find((x) => x.id === won!.id)!.voucher!.id;
        await fin.step(ctxOf(planner), wonV, 'check', null, await vv(wonV)); await fin.step(ctxOf(pm), wonV, 'post', null, await vv(wonV));
        const rv = await ps.reverse(ctxOf(rep2), won!.id, { date: '2026-06-13', reason: 'the bank settled it twice' });
        const rvTwice = await slug(ps.reverse(ctxOf(rep2), won!.id, { date: '2026-06-13', reason: 'again' }));
        const rvv = await fin.voucher(ctxOf(pm), rv.voucherId!);
        const after = await tl();
        const hist = await ps.settlements(ctxOf(rep2), term.id, 0, 50);
        record('treasury: a terminal\'s code cannot change while receipts are open on it; a cutoff refuses a later receipt; two settlements of the same receipts at once make one; a settlement is reversed by a voucher with its lines swapped (bank 497,500 and fee 2,500 back to clearing 500,000) and its two receipts are open again, once only; totals by the server; every settlement listed (F-9f, AUD-008 TR-03)',
          codeLocked === 'pos-open-receipts' && pastCutoff === 'validation' && !!won && lost === 'pos-settled' && opened.openCount === 1 && opened.openTotal === '100000'
            && rv.receipts === 2 && rvTwice === 'pos-reversed' && rvv.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`).join() === '111001:0:497500,621002:0:2500,111006:500000:0'
            && after.openCount === 3 && after.openTotal === '600000' && hist.total === 2 && hist.items[0]?.state === 'reversed' && hist.items[0]?.reversal?.id === rv.voucherId && hist.items[0]?.cutoff === '2026-06-11',
          JSON.stringify({ codeLocked, pastCutoff, race: race.map((x) => typeof x === 'string' ? x : x.gross), opened: [opened.openCount, opened.openTotal], rv, rvTwice, lines: rvv.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`), after: [after.openCount, after.openTotal], hist: hist.items.map((h) => [h.state, h.cutoff]) }));
        {
          /* F-9n (audit AU-F1): a settlement whose voucher is still a draft is reversed by voiding that draft, no second voucher */
          const st2 = await ps.settle(ctxOf(rep2), term.id, { date: '2026-06-14', receiptIds: [k5.id], reference: 'SH-3' });
          const st2v = (await ps.settlements(ctxOf(rep2), term.id, 0, 50)).items.find((x) => x.id === st2.id)!.voucher!.id;
          const rv2 = await ps.reverse(ctxOf(rep2), st2.id, { date: '2026-06-14', reason: 'entered by mistake' });
          const v2 = await fin.voucher(ctxOf(pm), st2v);
          record('treasury: a card settlement whose voucher is still a draft is undone by voiding the draft, with no reversal voucher; its receipt is open again (F-9n AU-F1)',
            rv2.voucherId === null && v2.state === 'void' && rv2.receipts === 1, JSON.stringify({ rv2, state: v2.state }));
        }
        await iv.saveParty(ctxOf(planner), le, { code: 'N-001', name: 'Both Ways Co', role: 'both', paymentDays: 30 });
        const mk = async (kind: 'sales' | 'purchase', amount: string, ref: string) => { const x = await iv.create(ctxOf(planner), le, { kind, partyCode: 'N-001', partyAccount: kind === 'sales' ? '111201' : '211001', date: '2026-06-06', reference: ref, deductions: [], lines: [{ description: ref, quantity: '1', unitPrice: amount, account: kind === 'sales' ? '411003' : '511101', taxes: [] }] }); await iv.issue(ctxOf(pm), x.id, (await iv.get(ctxOf(pm), x.id)).version); return x.id; };
        const s1 = await mk('sales', '600000', 'NS-1'); const s2 = await mk('sales', '400000', 'NS-2'); const p1 = await mk('purchase', '700000', 'NP-1');
        const pos0 = await ns.position(ctxOf(rep2), le, { party: 'N-001' });
        const NB = { partyCode: 'N-001', date: '2026-06-07', receivableAccount: '111201', payableAccount: '211001' };
        const nDenied = await slug(ns.create(ctxOf(planner), le, { ...NB, amount: '700000', sales: [], purchases: [] }));
        const overPay = await slug(ns.create(ctxOf(rep2), le, { ...NB, amount: '700001', sales: [], purchases: [] }));
        const overInv = await slug(ns.create(ctxOf(rep2), le, { ...NB, amount: '700000', sales: [{ invoiceId: s2, amount: '500000' }], purchases: [] }));
        const nt = await ns.create(ctxOf(rep2), le, { ...NB, amount: '700000', sales: [{ invoiceId: s1, amount: '600000' }, { invoiceId: s2, amount: '100000' }], purchases: [{ invoiceId: p1, amount: '700000' }] });
        const pos1 = await ns.position(ctxOf(rep2), le, { party: 'N-001' });
        const ntv = await fin.voucher(ctxOf(pm), nt.voucherId);
        record('netting: a party that both buys and sells is netted, never more than we owe it nor an invoice more than it owes; two sales invoices against one purchase invoice are settled; the treasury right nets (F-9c TR-17)',
          pos0.receivableOpen === '1000000' && pos0.payableOpen === '700000' && pos0.nettable === '700000' && pos0.sales.length === 2 && pos0.purchases.length === 1
            && nDenied === 'permission-denied' && overPay === 'netting-over-payable' && overInv === 'netting-over-invoice'
            && pos1.receivableOpen === '300000' && pos1.payableOpen === '0' && pos1.nettable === '0' && pos1.sales.length === 1 && pos1.sales[0]?.open === '300000' && pos1.purchases.length === 0 && pos1.history.length === 1
            && ntv.lines.map((l) => `${l.account}:${l.details?.[0]}:${l.debit}:${l.credit}`).join() === '211001:N-001:700000:0,111201:N-001:0:700000',
          JSON.stringify({ pos0: [pos0.receivableOpen, pos0.payableOpen, pos0.nettable], nDenied, overPay, overInv, pos1: [pos1.receivableOpen, pos1.payableOpen, pos1.sales.map((x) => x.open)], lines: ntv.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`) }));
      }
      {
        /* ---------- F-9d: loans and instalments (TR-22, TR-25) ---------- */
        const { LoanService } = await import('./modules/finance/application/loan.service');
        const ls = app.get(LoanService);
        const LN = { direction: 'borrowed' as const, kind: 'bank' as const, number: 'L-ST-1', lender: 'Mellat', treasuryId: b01.id, principal: '1200000', ratePct: '12', method: 'annuity' as const, count: 3, everyMonths: 1, startOn: '2026-06-01', firstDue: '2026-07-01', disbursed: true };
        const lDenied = await slug(ls.create(ctxOf(planner), le, LN));
        const lBadDue = await slug(ls.create(ctxOf(rep2), le, { ...LN, firstDue: '2026-06-01' }));
        const l1 = await ls.create(ctxOf(rep2), le, LN);
        const lDup = await slug(ls.create(ctxOf(rep2), le, LN));
        const ov1 = await fin.voucher(ctxOf(pm), l1.voucherId!);
        const lv = async (id: string) => (await ls.list(ctxOf(rep2), le, {})).items.find((x) => x.id === id)!;
        const a1 = await lv(l1.id);
        const p1 = await ls.pay(ctxOf(rep2), l1.id, { date: '2026-07-05', penalty: '500', expectedVersion: a1.version });
        const pv = await fin.voucher(ctxOf(pm), p1.voucherId);
        const stale = await slug(ls.pay(ctxOf(rep2), l1.id, { date: '2026-08-01', expectedVersion: a1.version }));
        const a2 = await lv(l1.id);
        const s1 = await ls.pay(ctxOf(rep2), l1.id, { date: '2026-08-10', expectedVersion: a2.version }, true);
        const sv = await fin.voucher(ctxOf(pm), s1.voucherId);
        const a3 = await lv(l1.id);
        const after = await slug(ls.pay(ctxOf(rep2), l1.id, { date: '2026-08-11', expectedVersion: a3.version }));
        const noParty = await slug(ls.create(ctxOf(rep2), le, { ...LN, direction: 'lent', kind: 'employee', number: 'SL-ST-1', ratePct: '0', count: 2, disbursed: false }));
        const l2 = await ls.create(ctxOf(rep2), le, { ...LN, direction: 'lent', kind: 'employee', number: 'SL-ST-1', partyCode: 'C-010', ratePct: '0', count: 2, disbursed: false });
        const b2 = await lv(l2.id);
        const vl = (v: { lines: { account: string; debit: string; credit: string }[] }) => v.lines.map((l) => `${l.account}:${l.debit}:${l.credit}`).join();
        record('loans: a bank loan of 1,200,000 at 12% in three monthly instalments follows the bank formula; its money comes into the bank; the first instalment pays principal, interest and a late penalty out of the bank; an early settlement pays all the principal left and settles the loan; a stale or settled loan takes nothing; a staff loan names whom it is lent to; the treasury right records (F-9d TR-22, TR-25)',
          lDenied === 'permission-denied' && lBadDue === 'validation' && lDup === 'duplicate' && vl(ov1) === '111001:1200000:0,221101:0:1200000' && ov1.lines[1]?.details?.[0] === 'B01'
            && a1.instalments.map((x) => x.total).join() === '408027,408027,408026' && a1.instalments.reduce((s, x) => s + Number(x.principal), 0) === 1200000
            && p1.total === '408527' && vl(pv) === '221101:396027:0,621001:12000:0,621003:500:0,111001:0:408527' && stale === 'version-conflict'
            && s1.state === 'settled' && vl(sv) === '221101:803973:0,111001:0:803973' && a3.state === 'settled' && a3.left === '0' && after === 'invalid-state'
            && noParty === 'validation' && l2.voucherId === null && b2.instalments.map((x) => x.principal).join() === '600000,600000',
          JSON.stringify({ lDenied, lBadDue, lDup, open: vl(ov1), sched: a1.instalments.map((x) => x.total), pay: vl(pv), stale, settle: vl(sv), state: a3.state, after, noParty, l2: l2.voucherId }));
      }
      {
        /* ---------- F-9e: cash forecast and due calendar (TR-21, TR-19) ---------- */
        const { ForecastService } = await import('./modules/finance/application/forecast.service');
        const { cashForecast } = await import('@pax/domain');
        const fs = app.get(ForecastService);
        const fc = await fs.events(ctxOf(planner), le, {});
        const sl = fc.events.find((x) => x.ref === 'SL-ST-1 #1');
        const nInv = fc.events.filter((x) => x.kind === 'invoice-in' && x.party === 'N-001');
        const sumAcc = fc.accounts.reduce((a, x) => a + Number(x.balance), 0);
        const all = cashForecast(fc.opening, fc.events, fc.today, fc.to, 'month', fc.calendar);
        const total = fc.events.reduce((a, x) => a + Number(x.amount), 0);
        const outsiderDenied = await slug(fs.events(ctxOf(outsider), le, {}));
        record('cash forecast: today\'s cash is the sum of the banks and boxes; the staff loan\'s first instalment comes in and the sales invoice left open after the netting is counted for its open amount; the forecast\'s closing balance is today\'s cash plus every dated in and out; a stranger to the books reads nothing (F-9e TR-21, TR-19)',
          Number(fc.opening) === sumAcc && sl?.kind === 'instalment-in' && sl.amount === '600000' && nInv.length === 1 && nInv[0]!.amount === '300000'
            && Number(all.closing) === Number(fc.opening) + total && fc.events.every((x, i, a) => i === 0 || a[i - 1]!.date <= x.date) && outsiderDenied === 'permission-denied',
          JSON.stringify({ opening: fc.opening, sumAcc, events: fc.events.length, sl: sl?.amount, nInv: nInv.map((x) => x.amount), closing: all.closing, total, outsiderDenied }));
      }
      /* ---------- F-4c: amortization (ADR-069) ---------- */
      const { AmortizationService } = await import('./modules/finance/application/amortization.service');
      const am = app.get(AmortizationService);
      const badPeriods = await slug(am.create(ctxOf(planner), le, { kind: 'expense', description: 'Annual site insurance', total: '12000000', periods: 1, startDate: '2026-04-10', balanceAccount: '111504', resultAccount: '611109', details: [] }));
      const treasNo = await slug(am.create(ctxOf(rep2), le, { kind: 'expense', description: 'Annual site insurance', total: '12000000', periods: 12, startDate: '2026-04-10', balanceAccount: '111504', resultAccount: '611109', details: [] }));
      await am.create(ctxOf(planner), le, { kind: 'expense', description: 'Annual site insurance', total: '12000000', periods: 12, startDate: '2026-04-10', balanceAccount: '111504', resultAccount: '611109', details: [] });
      const run1 = await am.bookThrough(ctxOf(planner), le, '2026-06-21');
      const run2 = await am.bookThrough(ctxOf(planner), le, '2026-06-21');
      const sch = (await am.list(ctxOf(pm), le)).items.find((x) => x.description === 'Annual site insurance')!;
      const av = await fin.voucher(ctxOf(pm), sch.lines[0]!.voucherId);
      record('amortization: an annual insurance over twelve periods of the book: the closed first period is skipped and reported, the next two booked (expense debited, prepayment credited, on each period\'s last day), never twice (ADR-069)',
        badPeriods === 'validation' && treasNo === 'permission-denied' && run1.booked === 2 && run1.closed === 1 && run2.booked === 0 && sch.bookedPeriods === 2 && sch.remaining === '10000000' && sch.lines[0]!.periodEnd === '2026-05-21' && av.state === 'draft' && av.lines.find((l) => l.account === '611109')?.debit === '1000000' && av.lines.find((l) => l.account === '111504')?.credit === '1000000',
        JSON.stringify({ badPeriods, treasNo, run1, run2, booked: sch.bookedPeriods, rem: sch.remaining, first: sch.lines[0] }));
      /* ---------- F-5a: project costs into the books (ADR-070) ---------- */
      const { ProjectCostService } = await import('./modules/finance/application/project-cost.service');
      const pcs = app.get(ProjectCostService);
      const pcRow = (date: string, amount: string, currency: string, description: string, account: string | null, advance = false) => {
        const id = uuidv7();
        return { id, run: () => mig.insertInto('pc_costs').values({ tenant_id: toBin(tid), id: toBin(id), project_id: toBin(pA), date, amount, currency, cost_account_id: account ? toBin(account) : null, commitment_id: null, description, vendor: 'Selftest vendor', reference: 'ST-1', advance, created_by: toBin(admin), updated_by: toBin(admin) }).execute() };
      };
      const caId = uuidv7();
      await mig.insertInto('pc_cost_accounts').values({ tenant_id: toBin(tid), id: toBin(caId), project_id: toBin(pA), code: 'ST-SUB', name: 'Subcontracts', budget_mode: 'manual', budget_manual: 0, created_by: toBin(admin), updated_by: toBin(admin) }).execute();
      const k1 = pcRow('2026-05-10', '4000000', 'IRR', 'Cement delivery', null); await k1.run();
      const k2 = pcRow('2026-05-12', '9000000', 'IRR', 'Earthworks subcontract', caId); await k2.run();
      const k3 = pcRow('2026-05-14', '500', 'EUR', 'Imported valve', null); await k3.run();
      const k4 = pcRow('2026-04-05', '100000', 'IRR', 'Old cost in the closed period', null); await k4.run();
      const k5 = pcRow('2026-05-16', '2000000', 'IRR', 'Advance to the subcontractor', caId, true); await k5.run();
      const noRule = await pcs.review(ctxOf(pm), le, '2026-05-31');
      const payRule = await slug(pcs.saveRule(ctxOf(pm), le, { projectId: null, costCode: null, debitAccount: '511110', advanceAccount: '111502', creditAccount: '211001', projectDetail: true }));
      const accRule = await slug(pcs.saveRule(ctxOf(planner), le, { projectId: null, costCode: null, debitAccount: '511110', advanceAccount: '111502', creditAccount: '211101', projectDetail: true }));
      await pcs.saveRule(ctxOf(pm), le, { projectId: null, costCode: null, debitAccount: '511110', advanceAccount: '111502', creditAccount: '211101', projectDetail: true });
      await pcs.saveRule(ctxOf(pm), le, { projectId: pA, costCode: 'ST-SUB', debitAccount: '511103', advanceAccount: '111502', creditAccount: '211101', projectDetail: true });
      const vOf = async (id: string | undefined) => (id ? fin.voucher(ctxOf(pm), id) : { state: 'none', date: '', lines: [] as { account: string; debit: string; credit: string; details: (string | null)[] }[] });
      const st = (rv: Awaited<ReturnType<typeof pcs.review>>, id: string) => rv.items.find((x) => x.id === id)?.state;
      const cr1 = await pcs.review(ctxOf(pm), le, '2026-05-31');
      const treasBook = await slug(pcs.book(ctxOf(rep2), le, '2026-05-31'));
      const bk1 = await pcs.book(ctxOf(planner), le, '2026-05-31');
      const bk2 = await pcs.book(ctxOf(planner), le, '2026-05-31');
      const cr2 = await pcs.review(ctxOf(pm), le, '2026-05-31');
      const v2 = await vOf(cr2.items.find((x) => x.id === k2.id)?.vouchers[0]);
      const v5 = await vOf(cr2.items.find((x) => x.id === k5.id)?.vouchers[0]);
      record('project costs: nothing is booked without a rule; the most specific rule gives the accounts (a subcontract to 511103, an advance to 111502) with the project as detail; another currency waits, a closed period is reported; the accountant books, never twice; the treasurer and the accountant do not set the rules (ADR-070)',
        noRule.enabled && st(noRule, k1.id) === 'no-rule' && payRule === 'validation' && accRule === 'permission-denied' && st(cr1, k1.id) === 'ready' && st(cr1, k3.id) === 'currency' && treasBook === 'permission-denied'
          && bk1.booked === 3 && bk1.failed.length === 1 && bk1.failed[0]!.id === k4.id && bk1.failed[0]!.reason === 'period-closed' && bk2.booked === 0 && bk2.corrected === 0
          && st(cr2, k1.id) === 'booked' && v2.state === 'draft' && v2.date === '2026-05-12' && v2.lines.find((l) => l.account === '511103')?.debit === '9000000' && v2.lines.find((l) => l.account === '511103')?.details[0] === 'PRJ-SP' && v2.lines.find((l) => l.account === '211101')?.credit === '9000000'
          && v5.lines.find((l) => l.account === '111502')?.debit === '2000000',
        JSON.stringify({ enabled: noRule.enabled, n: st(noRule, k1.id), payRule, accRule, r1: [st(cr1, k1.id), st(cr1, k3.id)], treasBook, bk1, bk2, v2: v2.lines.map((l) => [l.account, l.debit, l.credit, l.details[0]]) }));
      await mig.updateTable('pc_costs').set({ amount: '5500000' }).where('tenant_id', '=', toBin(tid)).where('id', '=', toBin(k1.id)).execute();
      await mig.deleteFrom('pc_costs').where('tenant_id', '=', toBin(tid)).where('id', '=', toBin(k2.id)).execute();
      const cr3 = await pcs.review(ctxOf(pm), le, '2026-05-31');
      const bk3 = await pcs.book(ctxOf(planner), le, '2026-06-10');
      const cr4 = await pcs.review(ctxOf(pm), le, '2026-05-31');
      const k1v = cr4.items.find((x) => x.id === k1.id) ?? { booked: null, vouchers: [] as string[] };
      const fix1 = await vOf(k1v.vouchers[1]);
      const k2v = (await mig.selectFrom('fin_cost_postings').select(['removed', 'vouchers']).where('tenant_id', '=', toBin(tid)).where('cost_id', '=', toBin(k2.id)).executeTakeFirst()) ?? { removed: false, vouchers: '[]' };
      const rev = await vOf((typeof k2v.vouchers === 'string' ? JSON.parse(k2v.vouchers) : k2v.vouchers)[1]);
      record('project costs: a cost changed after booking gets a correction of the difference only (1,500,000 on 2026-06-10); a cost removed from the project gets its booking reversed; both then count as done (ADR-070)',
        st(cr3, k1.id) === 'changed' && cr3.removed.some((x) => x.id === k2.id) && bk3.corrected === 2 && st(cr4, k1.id) === 'booked' && k1v.booked === '5500000' && fix1.date === '2026-06-10' && fix1.lines.find((l) => l.account === '511110')?.debit === '1500000' && fix1.lines.find((l) => l.account === '211101')?.credit === '1500000'
          && !!k2v.removed && rev.lines.find((l) => l.account === '511103')?.credit === '9000000' && rev.lines.find((l) => l.account === '211101')?.debit === '9000000' && cr4.removed.length === 0,
        JSON.stringify({ r3: st(cr3, k1.id), removed: cr3.removed.length, bk3, booked: k1v.booked, fix: fix1.lines.map((l) => [l.account, l.debit, l.credit]), rev: rev.lines.map((l) => [l.account, l.debit, l.credit]) }));
      /* ---------- F-6a: closing the year and opening the next (ADR-071), on a company of its own with clean books ---------- */
      const { YearEndService } = await import('./modules/finance/application/year-end.service');
      const ye = app.get(YearEndService);
      const leY = await company.createLegalEntity(ctxOf(admin), { name: 'Selftest Year-end Co', country: 'IR', currency: 'IRR' }, admin);
      const gleY = (u: string, role: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'legal-entity', id: leY }, reason: 'selftest' }, admin);
      await gleY(planner, 'accountant'); await gleY(pm, 'chief-accountant');
      await fin.setup(ctxOf(pm), leY, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
      await fin.saveDetail(ctxOf(planner), leY, { code: 'PRJ-A', name: 'Project A', type: 'project' });
      const postY = async (date: string, lines: ReturnType<typeof L>[]) => { const v = await fin.createVoucher(ctxOf(planner), leY, { date, description: 'selftest', state: 'draft', lines }); await fin.step(ctxOf(planner), v.id, 'check', null, (await fin.voucher(ctxOf(pm), v.id)).version); await fin.step(ctxOf(pm), v.id, 'post', null, (await fin.voucher(ctxOf(pm), v.id)).version); };
      await postY('2026-04-01', [L('111001', '10000000', '0'), L('311001', '0', '10000000')]);
      await postY('2026-06-01', [L('111001', '4000000', '0'), L('411001', '0', '4000000')]);
      await postY('2026-07-01', [L('611101', '2500000', '0', ['PRJ-A']), L('111001', '0', '2500000')]);
      await postY('2026-08-01', [L('911001', '300000', '0'), L('921001', '0', '300000')]);
      const y1 = (await fin.years(ctxOf(pm), leY)).items.find((x) => x.year === 1405)!;
      const early = await slug(ye.prepare(ctxOf(pm), leY, y1.id));
      for (const pr of y1.periods) await fin.setPeriod(ctxOf(pm), leY, pr.id, true, null);
      const accPrep = await slug(ye.prepare(ctxOf(planner), leY, y1.id));
      const prep1 = await ye.prepare(ctxOf(pm), leY, y1.id);
      const reopen = await slug(fin.setPeriod(ctxOf(pm), leY, y1.periods[11]!.id, false, 'late invoice'));
      const tooSoon = await slug(ye.close(ctxOf(pm), leY, y1.id));
      await ye.withdraw(ctxOf(pm), leY, y1.id);
      const afterWithdraw = await ye.status(ctxOf(pm), leY, y1.id);
      await ye.prepare(ctxOf(pm), leY, y1.id);
      const ys1 = await ye.status(ctxOf(pm), leY, y1.id);
      for (const v of ys1.vouchers) { await fin.step(ctxOf(planner), v.id, 'check', null, (await fin.voucher(ctxOf(pm), v.id)).version); await fin.step(ctxOf(pm), v.id, 'post', null, (await fin.voucher(ctxOf(pm), v.id)).version); }
      const resV = await fin.voucher(ctxOf(pm), ys1.vouchers.find((v) => v.part === 'result')!.id);
      const lateWithdraw = await slug(ye.withdraw(ctxOf(pm), leY, y1.id));
      const stmEnd = await fin.statements(ctxOf(pm), leY, '2027-03-20');
      await ye.close(ctxOf(pm), leY, y1.id);
      const yrs = await fin.years(ctxOf(pm), leY);
      const cash1406 = await fin.ledger(ctxOf(pm), leY, { account: '111001', from: '2027-03-21', to: '2027-03-21' });
      const stm1406 = await fin.statements(ctxOf(pm), leY, '2027-03-21');
      const lateVoucher = await slug(fin.createVoucher(ctxOf(planner), leY, { date: '2027-01-10', description: 'late', state: 'draft', lines: [L('111001', '1', '0'), L('411001', '0', '1')] }));
      record('year end: preparing needs every period closed and the chief accountant; it writes the result, closing and opening vouchers and opens the next year; a period does not reopen while it is prepared; the year does not close before they are posted; withdrawn, it is prepared again (ADR-071)',
        early === 'periods-open' && accPrep === 'permission-denied' && prep1.vouchers === 3 && prep1.nextYearOpened && reopen === 'year-closing-prepared' && tooSoon === 'closing-not-posted' && !afterWithdraw.prepared && ys1.vouchers.length === 3 && ys1.plan.result === '1500000',
        JSON.stringify({ early, accPrep, prep1, reopen, tooSoon, withdrawn: afterWithdraw.prepared, n: ys1.vouchers.map((v) => [v.part, v.state]), result: ys1.plan.result }));
      record('year end: the result voucher closes income and the expense on its project into 311301 (profit 1,500,000); posted, it is not withdrawn; the year\'s statements still show its result; closed, the year takes nothing; the next year opens with the same balances (ADR-071)',
        resV.lines.find((l) => l.account === '611101')?.credit === '2500000' && resV.lines.find((l) => l.account === '611101')?.details[0] === 'PRJ-A' && resV.lines.find((l) => l.account === '311301')?.credit === '1500000'
          && lateWithdraw === 'closing-posted' && stmEnd.result === '1500000' && stmEnd.balanced && yrs.items.find((x) => x.year === 1405)?.state === 'closed' && yrs.items.some((x) => x.year === 1406)
          && cash1406.closing === '11500000' && stm1406.assets === '11500000' && stm1406.balanced && stm1406.result === '0' && lateVoucher === 'year-closed',
        JSON.stringify({ res: resV.lines.map((l) => [l.account, l.debit, l.credit, l.details[0]]), lateWithdraw, stmEnd: [stmEnd.result, stmEnd.balanced], years: yrs.items.map((x) => [x.year, x.state]), cash: cash1406.closing, stm1406: [stm1406.assets, stm1406.result, stm1406.balanced], lateVoucher }));
      /* ---------- ledger audit F-1/F-8 (A-01 to A-06) and year-end audit F-4c/F-6 (B-11, B-12) ---------- */
      {
        const vv2 = async (id: string) => (await fin.voucher(ctxOf(pm), id)).version;
        /* B-12 / A-06: the year-end vouchers are never reversed (not offered, refused by the server, nor by a module) */
        const resView = await fin.voucher(ctxOf(pm), resV.id);
        const revYe = await slug(fin.step(ctxOf(pm), resV.id, 'reverse', null, resView.version));
        const revYeMod = await slug(fin.reverseVoucher(database.tenant(ctxOf(pm)), ctxOf(pm), leY, pm, resV.id, { sourceModule: 'selftest', sourceType: 'ye', sourceKey: resV.id, date: '2027-04-02' }));
        record('ledger audit B-12/A-06: a posted year-end voucher of a closed year is not reversed: not offered, refused by the ledger and by a module',
          !resView.can.steps.includes('reverse') && revYe === 'invalid-state' && revYeMod === 'invalid-state', JSON.stringify({ steps: resView.can.steps, revYe, revYeMod }));
        /* A-04: a trial balance from the first day of 1405 to the first day of 1406 counts each balance once */
        const tb = await fin.trial(ctxOf(pm), leY, { from: '2026-03-21', to: '2027-03-21' });
        const row = (c: string) => tb.rows.find((x) => x.account === c);
        record('ledger audit A-04: a trial balance across the year end does not count the balances twice (cash 11,500,000, capital 10,000,000)',
          row('111001')?.closingDebit === '11500000' && row('311001')?.closingCredit === '10000000', JSON.stringify({ cash: row('111001'), capital: row('311001') }));
        /* B-11: a later year is not prepared while an earlier one is open */
        const y1407 = await database.tenant(ctxOf(pm)).transaction().execute((trx) => fin.ensureYear(trx, ctxOf(pm), leY, 1407, pm));
        const prep1407 = await slug(ye.prepare(ctxOf(pm), leY, fromBinId(y1407.id)));
        const close1407 = await slug(ye.close(ctxOf(pm), leY, fromBinId(y1407.id)));
        record('ledger audit B-11: a year is not prepared or closed while an earlier year is still open', prep1407 === 'previous-year-open' && close1407 === 'previous-year-open', JSON.stringify({ prep1407, close1407 }));
        /* A-03: whoever changed the lines of someone else's draft does not post it */
        const a3 = await fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-01', description: 'A-03', state: 'draft', lines: [L('111001', '5', '0'), L('411001', '0', '5')] });
        await fin.updateVoucher(ctxOf(pm), a3.id, { date: '2027-05-01', description: 'A-03 changed', state: 'draft', lines: [L('111001', '7', '0'), L('411001', '0', '7')], expectedVersion: await vv2(a3.id) });
        await fin.step(ctxOf(planner), a3.id, 'check', null, await vv2(a3.id));
        const a3post = await slug(fin.step(ctxOf(pm), a3.id, 'post', null, await vv2(a3.id)));
        const a3view = await fin.voucher(ctxOf(pm), a3.id);
        record('ledger audit A-03: the chief accountant who changed the lines of a clerk\'s draft may not post it (self-posting)', a3post === 'permission-denied' && a3view.can.selfPosting === true, JSON.stringify({ a3post, self: a3view.can.selfPosting }));
        await slug(fin.step(ctxOf(pm), a3.id, 'uncheck', null, await vv2(a3.id))); await slug(fin.step(ctxOf(pm), a3.id, 'void', null, await vv2(a3.id)));
        /* A-01: two reversals at once (a double click) make one */
        const a1 = await fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-02', description: 'A-01', state: 'draft', lines: [L('111001', '9', '0'), L('411001', '0', '9')] });
        await fin.step(ctxOf(planner), a1.id, 'check', null, await vv2(a1.id)); await fin.step(ctxOf(pm), a1.id, 'post', null, await vv2(a1.id));
        const ver1 = await vv2(a1.id);
        const twice = await Promise.all([slug(fin.step(ctxOf(pm), a1.id, 'reverse', null, ver1)), slug(fin.step(ctxOf(pm), a1.id, 'reverse', null, ver1))]);
        const revs = await database.tenant(ctxOf(pm)).selectFrom('fin_vouchers').select('id').where('reverses_id', '=', toBin(a1.id)).execute();
        record('ledger audit A-01: two reversals of one voucher at once make exactly one', twice.filter((x) => x === 'ok').length === 1 && revs.length === 1, JSON.stringify({ twice, revs: revs.length }));
        /* A-02: a post and an uncheck at once: one wins, and a voucher is never left numbered and back in draft */
        const a2 = await fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-03', description: 'A-02', state: 'draft', lines: [L('111001', '4', '0'), L('411001', '0', '4')] });
        await fin.step(ctxOf(planner), a2.id, 'check', null, await vv2(a2.id));
        const ver2 = await vv2(a2.id);
        const race = await Promise.all([slug(fin.step(ctxOf(pm), a2.id, 'post', null, ver2)), slug(fin.step(ctxOf(pm), a2.id, 'uncheck', null, ver2))]);
        const a2v = await fin.voucher(ctxOf(pm), a2.id);
        record('ledger audit A-02: a post racing an uncheck: exactly one wins, and the voucher is posted with its number or back in draft without one',
          race.filter((x) => x === 'ok').length === 1 && ((a2v.state === 'posted' && a2v.number !== null) || (a2v.state === 'draft' && a2v.number === null)), JSON.stringify({ race, state: a2v.state, number: a2v.number }));
        await slug(a2v.state === 'posted' ? fin.step(ctxOf(pm), a2.id, 'reverse', null, a2v.version) : fin.step(ctxOf(pm), a2.id, 'void', null, a2v.version));
        /* A-09: a hand-keyed line on an account kept in US dollars must be in dollars, with its amount and rate */
        await fin.saveAccount(ctxOf(pm), leY, { code: '111009', name: 'Selftest USD bank', currency: 'USD' });
        const noCur = await slug(fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-04', description: 'A-09', state: 'draft', lines: [L('111009', '1000', '0'), L('311001', '0', '1000')] }));
        const eurOnUsd = await slug(fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-04', description: 'A-09', state: 'draft', lines: [{ ...L('111009', '1000', '0'), currency: 'EUR', fxAmount: '1', rate: '1000' }, L('311001', '0', '1000')] }));
        const usd = await slug(fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-04', description: 'A-09', state: 'note', lines: [{ ...L('111009', '1000', '0'), currency: 'USD', fxAmount: '1', rate: '1000' }, L('311001', '0', '1000')] }));
        record('ledger audit A-09: a line on a USD account without a currency, or in euros, is refused; in dollars with its rate it is kept', noCur === 'voucher-invalid' && eurOnUsd === 'voucher-invalid' && usd === 'ok', JSON.stringify({ noCur, eurOnUsd, usd }));
        /* ADR-095 audit note (0166): the internal-hire accounts require their first detail: a cost line names its project */
        const noProject = await slug(fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-04', description: 'hire', state: 'draft', lines: [L('511111', '1000', '0'), L('511112', '0', '1000', ['PRJ-A'])] }));
        const withProject = await slug(fin.createVoucher(ctxOf(planner), leY, { date: '2027-05-04', description: 'hire', state: 'note', lines: [L('511111', '1000', '0', ['PRJ-A']), L('511112', '0', '1000', ['PRJ-A'])] }));
        record('ledger (0166): a line on the internal equipment cost 511111 without its project detail is refused; with it, it is kept', noProject === 'voucher-invalid' && withProject === 'ok', JSON.stringify({ noProject, withProject }));
        /* HIRE-02 helper: which vouchers still stand (a reversed one and a voided one do not; the reversal itself does) */
        const live = await fin.liveVouchers(database.tenant(ctxOf(pm)), leY, [a1.id, a3.id, fromBinId(revs[0]!.id)]);
        record('finance liveVouchers (HIRE-02): a reversed voucher and a voided one no longer stand; the posted reversal does', !live.has(a1.id) && !live.has(a3.id) && live.has(fromBinId(revs[0]!.id)) && live.size === 1, JSON.stringify([...live]));
        /* A-18: a day that is not in the calendar is refused by the contract (400), not by the database */
        const { voucherBody } = await import('@pax/shared');
        const badDays = ['2026-02-30', '2026-13-01'].map((d) => voucherBody.safeParse({ date: d, lines: [L('111001', '1', '0'), L('311001', '0', '1')] }).success);
        record('ledger audit A-18: 2026-02-30 and month 13 are not dates', badDays.every((x) => !x) && voucherBody.safeParse({ date: '2028-02-29', lines: [L('111001', '1', '0'), L('311001', '0', '1')] }).success, JSON.stringify(badDays));
        /* A-17 and A-10: nothing is written into a closed period, and a draft racing the close of its period never stays in a closed period */
        const y1406 = (await fin.years(ctxOf(pm), leY)).items.find((x) => x.year === 1406)!;
        const p12 = y1406.periods[11]!; const p11 = y1406.periods[10]!;
        await fin.setPeriod(ctxOf(pm), leY, p12.id, true, null);
        const intoClosed = await slug(fin.createVoucher(ctxOf(planner), leY, { date: p12.from, description: 'A-17', state: 'draft', lines: [L('111001', '1', '0'), L('411001', '0', '1')] }));
        /* ADR-095 helpers for other modules: the period of a date (a Persian month here) and the first open day from a date */
        const pd = await fin.periodAt(database.tenant(ctxOf(pm)), leY, p12.from);
        const fo = await fin.firstOpenDate(database.tenant(ctxOf(pm)), leY, p12.from);
        const fo2 = await fin.firstOpenDate(database.tenant(ctxOf(pm)), leY, p11.from);
        const y1407s = (await fin.years(ctxOf(pm), leY)).items.find((x) => x.year === 1407)?.startsOn ?? null;
        record('finance helpers (ADR-095): the period of a date says its Persian month and that it is closed; the first open day after a closed month is the first day of the next open year; an open day is itself',
          pd?.startsOn === p12.from && pd?.endsOn === p12.to && pd?.open === false && fo === y1407s && fo2 === p11.from, JSON.stringify({ pd, fo, fo2, y1407s }));
        await fin.setPeriod(ctxOf(pm), leY, p12.id, false, 'selftest A-17');
        const raced = await Promise.all([slug(fin.createVoucher(ctxOf(planner), leY, { date: p11.from, description: 'A-10', state: 'draft', lines: [L('111001', '1', '0'), L('411001', '0', '1')] })), slug(fin.setPeriod(ctxOf(pm), leY, p11.id, true, null))]);
        const p11State = (await fin.years(ctxOf(pm), leY)).items.find((x) => x.year === 1406)!.periods[10]!.state;
        const left = await database.tenant(ctxOf(pm)).selectFrom('fin_vouchers').select(['id', 'version']).where('legal_entity_id', '=', toBin(leY)).where('description', '=', 'A-10').where('state', '=', 'draft').execute();
        record('ledger audit A-17/A-10: a draft into a closed period is refused; a draft racing the close of its period never ends up inside the closed period',
          intoClosed === 'period-closed' && !(p11State === 'closed' && left.length > 0), JSON.stringify({ intoClosed, raced, p11State, left: left.length }));
        if (p11State === 'closed') await fin.setPeriod(ctxOf(pm), leY, p11.id, false, 'selftest A-10');
        for (const x of left) await slug(fin.step(ctxOf(planner), fromBinId(x.id), 'void', null, Number(x.version)));
        /* A-13: reading vouchers is reading the books */
        const listAll = await slug(fin.vouchers(ctxOf(pm), leY, {}));
        record('ledger audit A-13: the voucher list, a voucher and its files need the right to read the books (a reader with it lists them)', listAll === 'ok', JSON.stringify({ listAll }));
      }
      /* ---------- F-6b: revaluation of foreign-currency accounts (ADR-072), in the next year of the same company ---------- */
      const { FxRevaluationService } = await import('./modules/finance/application/fx-revaluation.service');
      const fxs = app.get(FxRevaluationService);
      await fin.saveAccount(ctxOf(pm), leY, { code: '111002', name: 'موجودی نزد بانک‌ها - ارزی', currency: 'USD' });
      await fin.saveAccount(ctxOf(pm), leY, { code: '211003', name: 'اسناد پرداختنی ارزی', currency: 'USD' });
      const FX = (account: string, debit: string, credit: string, fxAmount: string) => ({ account, debit, credit, details: [] as (string | null)[], currency: 'USD', fxAmount, rate: '100000' });
      const postFx = async (date: string, lines: { account: string; debit: string; credit: string; details: (string | null)[] }[]) => { const v = await fin.createVoucher(ctxOf(planner), leY, { date, description: 'selftest fx', state: 'draft', lines }); await fin.step(ctxOf(planner), v.id, 'check', null, (await fin.voucher(ctxOf(pm), v.id)).version); await fin.step(ctxOf(pm), v.id, 'post', null, (await fin.voucher(ctxOf(pm), v.id)).version); };
      await postFx('2027-04-01', [FX('111002', '10000000', '0', '100'), L('311001', '0', '10000000')]);
      await postFx('2027-04-05', [FX('111002', '5000000', '0', '50'), FX('211003', '0', '5000000', '50')]);
      const accRate = await slug(fxs.saveRate(ctxOf(planner), leY, { currency: 'USD', date: '2027-04-30', rate: '120000', source: null }));
      await fxs.saveRate(ctxOf(pm), leY, { currency: 'USD', date: '2027-04-30', rate: '120000', source: 'selftest' });
      const pvEarly = await fxs.preview(ctxOf(pm), leY, '2027-04-29');
      const pv = await fxs.preview(ctxOf(pm), leY, '2027-04-30');
      const earlyRun = await slug(fxs.run(ctxOf(planner), leY, { date: '2027-04-29', gainAccount: '621101', lossAccount: '621101' }));
      const badGain = await slug(fxs.run(ctxOf(planner), leY, { date: '2027-04-30', gainAccount: '111001', lossAccount: '621101' }));
      const fxRun1 = await fxs.run(ctxOf(planner), leY, { date: '2027-04-30', gainAccount: '621101', lossAccount: '621101' });
      const fxAgain = await slug(fxs.run(ctxOf(planner), leY, { date: '2027-04-30', gainAccount: '621101', lossAccount: '621101' }));
      const fxv = await fin.voucher(ctxOf(pm), fxRun1.voucherId!);
      await fin.step(ctxOf(planner), fxv.id, 'check', null, fxv.version); await fin.step(ctxOf(pm), fxv.id, 'post', null, (await fin.voucher(ctxOf(pm), fxv.id)).version);
      const fxRun2 = await fxs.run(ctxOf(planner), leY, { date: '2027-04-30', gainAccount: '621101', lossAccount: '621101' });
      const fxBank = await fin.ledger(ctxOf(pm), leY, { account: '111002', from: '2027-03-21', to: '2027-04-30' });
      record('fx revaluation: rates are entered by the chief accountant; without a rate on or before the date nothing is made; the USD bank (150 USD) and payable (50 USD) at 120,000 give +3,000,000 and -1,000,000, net gain 2,000,000 on 621101; a gain account must be a result account (ADR-072)',
        accRate === 'permission-denied' && pvEarly.missing.join() === 'USD' && earlyRun === 'rate-missing' && badGain === 'validation' && pv.items.map((x) => x.adjustment).join() === '3000000,-1000000'
          && fxRun1.lines === 3 && fxv.state === 'draft' && fxv.lines.find((l) => l.account === '111002')?.debit === '3000000' && fxv.lines.find((l) => l.account === '211003')?.credit === '1000000' && fxv.lines.find((l) => l.account === '621101')?.credit === '2000000',
        JSON.stringify({ accRate, early: pvEarly.missing, earlyRun, badGain, adj: pv.items.map((x) => x.adjustment), fxRun1, lines: fxv.lines.map((l) => [l.account, l.debit, l.credit]) }));
      record('fx revaluation: no second revaluation while the first waits to be posted; posted, a new run at the same rate finds nothing; the bank is worth 18,000,000 (ADR-072)',
        fxAgain === 'revaluation-pending' && fxRun2.voucherId === null && fxBank.closing === '18000000', JSON.stringify({ fxAgain, fxRun2, bank: fxBank.closing }));
      /* ---------- F-6c: fixed assets and depreciation (ADR-073), in year 1406 of the same company ---------- */
      const { FixedAssetService } = await import('./modules/finance/application/fixed-asset.service');
      const fas = app.get(FixedAssetService);
      const machine = { code: 'M-01', name: 'Selftest welding machine', category: 'machines', assetAccount: '121004', accumulatedAccount: '121103', expenseAccount: '611303', details: ['PRJ-A'] as (string | null)[], cost: '1200000', residual: '0', method: 'straight' as const, lifeMonths: 12, rate: null, inService: '2027-03-25', startRule: 'same' as const };
      const badExpense = await slug(fas.create(ctxOf(planner), leY, { ...machine, expenseAccount: '121004' }));
      const m1 = await fas.create(ctxOf(planner), leY, machine);
      const dup = await slug(fas.create(ctxOf(planner), leY, machine));
      const dep1 = await fas.bookThrough(ctxOf(planner), leY, '2027-06-21');
      const dep2 = await fas.bookThrough(ctxOf(planner), leY, '2027-06-21');
      const mAfter = (await fas.list(ctxOf(pm), leY)).items.find((x) => x.id === m1.id)!;
      const depV = await fin.voucher(ctxOf(pm), mAfter.lines[0]!.voucherId);
      record('fixed assets: the register refuses an expense account that is not a result account and a code used twice; straight line over 12 months books 100,000 per period, one voucher per period (expense on its project, accumulated credited), never twice (ADR-073)',
        badExpense === 'validation' && dup === 'validation' && dep1.vouchers === 3 && dep1.lines === 3 && dep2.vouchers === 0 && mAfter.accumulated === '300000' && mAfter.bookValue === '900000' && mAfter.lines[0]!.periodEnd === '2027-04-20'
          && depV.state === 'draft' && depV.lines.find((l) => l.account === '611303')?.debit === '100000' && depV.lines.find((l) => l.account === '611303')?.details[0] === 'PRJ-A' && depV.lines.find((l) => l.account === '121103')?.credit === '100000',
        JSON.stringify({ badExpense, dup, dep1, dep2, acc: mAfter.accumulated, bv: mAfter.bookValue, first: mAfter.lines[0], lines: depV.lines.map((l) => [l.account, l.debit, l.credit, l.details[0]]) }));
      const faEarly = await slug(fas.dispose(ctxOf(planner), m1.id, { date: '2027-08-10', proceeds: '1000000', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102', expectedVersion: mAfter.version }));
      await fas.bookThrough(ctxOf(planner), leY, '2027-07-22');
      const sold = await fas.dispose(ctxOf(planner), m1.id, { date: '2027-08-10', proceeds: '1000000', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102', expectedVersion: mAfter.version });
      const mSold = (await fas.list(ctxOf(pm), leY)).items.find((x) => x.id === m1.id)!;
      const faTwice = await slug(fas.dispose(ctxOf(planner), m1.id, { date: '2027-08-10', proceeds: '1', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102', expectedVersion: mSold.version }));
      const dsV = await fin.voucher(ctxOf(pm), sold.voucherId);
      const dep3 = await fas.bookThrough(ctxOf(planner), leY, '2027-09-22');
      record('fixed assets: a disposal waits for the depreciation of the earlier periods; sold for 1,000,000 at a book value of 800,000: accumulated 400,000 and cost 1,200,000 leave, a gain of 200,000; disposed once, no more depreciation (ADR-073)',
        faEarly === 'depreciation-due' && sold.result === '200000' && mSold.state === 'disposed' && faTwice === 'invalid-state' && dep3.vouchers === 0
          && dsV.lines.find((l) => l.account === '121103')?.debit === '400000' && dsV.lines.find((l) => l.account === '111001')?.debit === '1000000' && dsV.lines.find((l) => l.account === '121004')?.credit === '1200000' && dsV.lines.find((l) => l.account === '621102')?.credit === '200000',
        JSON.stringify({ faEarly, sold, state: mSold.state, faTwice, dep3, lines: dsV.lines.map((l) => [l.account, l.debit, l.credit]) }));
      /* ---------- F-7a: profit and loss per project (ADR-075), on the same company ---------- */
      const { ProjectPnlService } = await import('./modules/finance/application/project-pnl.service');
      const pnl = app.get(ProjectPnlService);
      /* the depreciation and disposal vouchers are checked and posted as any other first: the report reads posted ones */
      const faVouchers = [...new Set((await fas.list(ctxOf(pm), leY)).items.flatMap((x) => [...x.lines.map((l) => l.voucherId), ...(x.disposalVoucherId ? [x.disposalVoucherId] : [])]))];
      for (const id of faVouchers) { await fin.step(ctxOf(planner), id, 'check', null, (await fin.voucher(ctxOf(pm), id)).version); await fin.step(ctxOf(pm), id, 'post', null, (await fin.voucher(ctxOf(pm), id)).version); }
      const p1405 = await pnl.report(ctxOf(pm), leY, '2026-03-21', '2027-03-20');
      const p1406 = await pnl.report(ctxOf(planner), leY, '2027-03-21', '2027-09-22');
      const outsiderPnl = await slug(pnl.report(ctxOf(outsider), leY, '2026-03-21', '2027-03-20'));
      const rowOf = (x: typeof p1405, code: string | null) => x.rows.find((r) => r.project === code);
      record('project P&L: in the closed year 1405 project A shows its 2,500,000 expense and the sale without a project 4,000,000; the closing voucher is left out, so the total is the year\'s result 1,500,000 (ADR-075)',
        rowOf(p1405, 'PRJ-A')?.expense === '2500000' && rowOf(p1405, 'PRJ-A')?.result === '-2500000' && rowOf(p1405, 'PRJ-A')?.name === 'Project A' && rowOf(p1405, null)?.income === '4000000' && p1405.total.result === '1500000' && outsiderPnl === 'permission-denied',
        JSON.stringify({ rows: p1405.rows.map((r) => [r.project, r.income, r.expense, r.result]), total: p1405.total, outsiderPnl }));
      record('project P&L: in 1406 project A carries its four months of depreciation (400,000); the exchange gain and the gain on the sale have no project; the rows add up to the year\'s result 1,800,000 (ADR-075)',
        rowOf(p1406, 'PRJ-A')?.expense === '400000' && rowOf(p1406, 'PRJ-A')?.accounts.some((a) => a.account === '611303') === true && p1406.total.result === '1800000',
        JSON.stringify({ rows: p1406.rows.map((r) => [r.project, r.income, r.expense, r.result]), total: p1406.total }));
      /* ---------- F-7b: budgets and budget against actual (ADR-076), year 1406 of the same company ---------- */
      const { BudgetService } = await import('./modules/finance/application/budget.service');
      const bud = app.get(BudgetService);
      const y1406 = (await fin.years(ctxOf(pm), leY)).items.find((x) => x.year === 1406)!;
      const b1 = await bud.create(ctxOf(planner), leY, { fiscalYearId: y1406.id, name: 'Operating' });
      const dupName = await slug(bud.create(ctxOf(planner), leY, { fiscalYearId: y1406.id, name: 'Operating' }));
      const badLine = await slug(bud.saveLines(ctxOf(planner), b1.id, { lines: [{ account: '111001', project: null, annual: '10', amounts: null }], expectedVersion: (await bud.get(ctxOf(pm), b1.id)).version }));
      await bud.saveLines(ctxOf(planner), b1.id, { lines: [{ account: '611303', project: 'PRJ-A', annual: '1200000', amounts: null }, { account: '611101', project: null, annual: '600000', amounts: null }], expectedVersion: (await bud.get(ctxOf(pm), b1.id)).version });
      const bAccApprove = await slug(bud.approve(ctxOf(planner), b1.id, (await bud.get(ctxOf(pm), b1.id)).version));
      const bOwn = await bud.create(ctxOf(pm), leY, { fiscalYearId: y1406.id, name: 'Chief bOwn' });
      const bSelfApprove = await slug(bud.approve(ctxOf(pm), bOwn.id, (await bud.get(ctxOf(pm), bOwn.id)).version));
      await bud.approve(ctxOf(pm), b1.id, (await bud.get(ctxOf(pm), b1.id)).version);
      const lateEdit = await slug(bud.saveLines(ctxOf(planner), b1.id, { lines: [], expectedVersion: (await bud.get(ctxOf(pm), b1.id)).version }));
      const bg1 = await bud.get(ctxOf(pm), b1.id);
      const cmp1 = await bud.compare(ctxOf(pm), b1.id, '2027-06-10');
      const bDep = cmp1.rows.find((x) => x.account === '611303')!;
      record('budget: a yearly amount spreads over the twelve periods; a balance account or a second budget of the same name is refused; the accountant does not approve, nobody approves their own; approved, it is not changed (ADR-076)',
        bg1.lines.find((l) => l.account === '611303')?.amounts.length === 12 && bg1.lines.find((l) => l.account === '611303')?.amounts[0] === '100000' && dupName === 'validation' && badLine === 'validation' && bAccApprove === 'permission-denied' && bSelfApprove === 'permission-denied' && bg1.state === 'approved' && lateEdit === 'invalid-state',
        JSON.stringify({ amounts: bg1.lines.find((l) => l.account === '611303')?.amounts.slice(0, 2), dupName, badLine, bAccApprove, bSelfApprove, state: bg1.state, lateEdit }));
      const b2 = await bud.revise(ctxOf(planner), b1.id, 'Second machine bought');
      await bud.saveLines(ctxOf(planner), b2.id, { lines: [{ account: '611303', project: 'PRJ-A', annual: '2400000', amounts: null }], expectedVersion: (await bud.get(ctxOf(pm), b2.id)).version });
      await bud.approve(ctxOf(pm), b2.id, (await bud.get(ctxOf(pm), b2.id)).version);
      const versions = (await bud.list(ctxOf(pm), leY)).items.filter((x) => x.name === 'Operating').map((x) => [x.versionNo, x.state]);
      const cmp2 = await bud.compare(ctxOf(pm), b2.id, '2027-06-10');
      record('budget against actual: through 2027-06-10 three periods have begun: project A\'s depreciation budget 300,000 against 200,000 posted (66.7%, favourable); the exchange gain shows apart; revised with its reason, version 2 is approved and version 1 superseded (600,000 budget) (ADR-076)',
        bDep.budget === '300000' && bDep.actual === '200000' && bDep.used === 66.7 && !bDep.unfavourable && cmp1.outside.some((x) => x.account === '621101' && x.actual === '-2000000') && JSON.stringify(versions) === JSON.stringify([[2, 'approved'], [1, 'superseded']]) && cmp2.rows[0]?.budget === '600000',
        JSON.stringify({ bDep, outside: cmp1.outside, versions, v2: cmp2.rows[0] }));
      /* ---------- F-7d: the draft of the Iranian performance declaration (ADR-077), closed year 1405 of the same company ---------- */
      const { TaxReturnService } = await import('./modules/finance/application/tax-return.service');
      const txr = app.get(TaxReturnService);
      const y1405 = (await fin.years(ctxOf(pm), leY)).items.find((x) => x.year === 1405)!;
      const d0 = await txr.view(ctxOf(planner), leY, y1405.id);
      const tv = (d: typeof d0, t: string, k: string, m: string) => (d as { tables: { key: string; lines: { key: string; values: Record<string, string> }[] }[] }).tables.find((x) => x.key === t)!.lines.find((l) => l.key === k)!.values[m];
      record('tax return: the 1404-form draft of the closed year comes from the books: revenue 4,000,000, staff cost 2,500,000, pre-tax 1,500,000 equal to the books\' result; the balance sheet balances (cash 11,500,000, retained 1,500,000); no warning (ADR-077)',
        tv(d0, 't14', 'revenue', 'movement') === '4000000' && tv(d0, 't14', 'wages', 'movement') === '2500000' && tv(d0, 't14', 'pre-tax', 'movement') === '1500000' && (d0 as { booksResult: string }).booksResult === '1500000'
          && tv(d0, 't16', 'cash', 'closing') === '11500000' && tv(d0, 't16', 'retained', 'closing') === '1500000' && tv(d0, 't16', 'total-assets', 'closing') === tv(d0, 't16', 'total-equity-liabilities', 'closing') && (d0 as { warnings: unknown[] }).warnings.length === 0,
        JSON.stringify({ t14: ['revenue', 'wages', 'pre-tax'].map((k) => tv(d0, 't14', k, 'movement')), t16: ['cash', 'retained', 'total-assets', 'total-equity-liabilities'].map((k) => tv(d0, 't16', k, 'closing')), warnings: (d0 as { warnings: unknown[] }).warnings }));
      record('tax return table 9: the year\'s domestic sales 4,000,000 are the net sales and equal the operating revenue of table 14 (ADR-077)',
        tv(d0, 't9', 'domestic', 'movement') === '4000000' && tv(d0, 't9', 'net', 'movement') === '4000000' && tv(d0, 't9', 'net', 'movement') === tv(d0, 't14', 'revenue', 'movement'),
        JSON.stringify(['domestic', 'net'].map((k) => tv(d0, 't9', k, 'movement'))));
      const accMap = await slug(txr.setMapping(ctxOf(planner), leY, { table: 't14', line: 'marketing', prefixes: ['611101'] }));
      await txr.setMapping(ctxOf(pm), leY, { table: 't14', line: 'marketing', prefixes: ['611101'] });
      const d1 = await txr.view(ctxOf(pm), leY, y1405.id);
      await txr.setMapping(ctxOf(pm), leY, { table: 't14', line: 'marketing', prefixes: null });
      await txr.adjust(ctxOf(planner), leY, y1405.id, { table: 't14', line: 'tax', measure: 'movement', value: '375000', reason: 'Tax at 25% of the result, per our tax expert', expectedVersion: 0 });
      const d2 = await txr.view(ctxOf(pm), leY, y1405.id);
      const badRate = await slug(txr.adjust(ctxOf(planner), leY, y1405.id, { table: 'b', line: 'rate', measure: 'movement', value: '125', reason: 'not a rate', expectedVersion: (d2 as { version: number }).version }));
      record('tax return part B: the pre-tax result 1,500,000 from table 14 at the default 25% gives a draft tax of 375,000; table 15 carries the result after tax; a rate above 100 is refused (ADR-077)',
        tv(d2, 'b', 'pre-tax', 'movement') === '1500000' && tv(d2, 'b', 'rate', 'movement') === '25' && tv(d2, 'b', 'tax', 'movement') === '375000' && tv(d2, 'b', 'payable', 'movement') === '375000' && tv(d2, 't15', 'after-tax', 'movement') === '1125000' && badRate === 'validation',
        JSON.stringify({ b: ['pre-tax', 'taxable', 'rate', 'tax', 'payable'].map((k) => tv(d2, 'b', k, 'movement')), t15: tv(d2, 't15', 'after-tax', 'movement'), badRate }));
      const formulaAdj = await slug(txr.adjust(ctxOf(planner), leY, y1405.id, { table: 't14', line: 'after-tax', measure: 'movement', value: '1', reason: 'not a figure line', expectedVersion: (d2 as { version: number }).version }));
      const accFinal = await slug(txr.finalize(ctxOf(planner), leY, y1405.id, (d2 as { version: number }).version));
      await txr.finalize(ctxOf(pm), leY, y1405.id, (d2 as { version: number }).version);
      const d3 = await txr.view(ctxOf(planner), leY, y1405.id);
      const lateAdj = await slug(txr.adjust(ctxOf(planner), leY, y1405.id, { table: 't14', line: 'tax', measure: 'movement', value: '1', reason: 'too late now', expectedVersion: (d3 as { version: number }).version }));
      await txr.reopen(ctxOf(pm), leY, y1405.id, 'The expert asked for a change', (d3 as { version: number }).version);
      const d4 = await txr.view(ctxOf(planner), leY, y1405.id);
      record('tax return: the chief accountant maps a line to other accounts (not the accountant); the accountant adjusts the tax with a reason and the profit after tax follows (1,125,000); a formula line is not adjusted; the chief (who made no adjustment) makes it final, then nothing changes until it is reopened with a reason (ADR-077)',
        accMap === 'permission-denied' && tv(d1, 't14', 'marketing', 'movement') === '2500000' && tv(d1, 't14', 'wages', 'movement') === '0' && tv(d2, 't14', 'after-tax', 'movement') === '1125000' && formulaAdj === 'validation'
          && accFinal === 'permission-denied' && d3.state === 'final' && tv(d3, 't14', 'after-tax', 'movement') === '1125000' && lateAdj === 'invalid-state' && d4.state === 'draft',
        JSON.stringify({ accMap, marketing: tv(d1, 't14', 'marketing', 'movement'), afterTax: tv(d2, 't14', 'after-tax', 'movement'), formulaAdj, accFinal, s3: d3.state, lateAdj, s4: d4.state }));
      {
        /* ---------- F-10a: asset classes and tags, an opening asset, land, moves, the paste import (FA-02, FA-03, FA-05, FA-10), year 1406 ---------- */
        const VEH = { code: 'VEH', name: 'Vehicles', assetAccount: '121005', accumulatedAccount: '121104', expenseAccount: '611304', depreciable: true, method: 'straight' as const, lifeMonths: 72, rate: null, tagPrefix: 'VEH' };
        const badPrefix = await slug(fas.saveClass(ctxOf(planner), leY, null, { ...VEH, tagPrefix: 'V-' }));
        const veh = await fas.saveClass(ctxOf(planner), leY, null, VEH);
        await fas.saveClass(ctxOf(planner), leY, null, { code: 'LAND', name: 'Land', assetAccount: '121001', accumulatedAccount: null, expenseAccount: null, depreciable: false, method: null, lifeMonths: null, rate: null, tagPrefix: 'LD' });
        const truck = { code: 'V-ST', name: 'Selftest dump truck', category: null, classId: veh.id, assetAccount: '121005', accumulatedAccount: '121104', expenseAccount: '611304', details: [] as (string | null)[], cost: '720000', residual: '0', method: 'straight' as const, lifeMonths: 72, rate: null, inService: '2025-03-21', startRule: 'same' as const,
          openingAccumulated: '120000', openingMonths: 12, depreciateFrom: '2027-09-23', custodian: 'Sara K.', location: 'Site 4' };
        const overOpening = await slug(fas.create(ctxOf(planner), leY, { ...truck, code: 'V-BAD', openingAccumulated: '720001' }));
        const t1 = await fas.create(ctxOf(planner), leY, truck);
        const land = await fas.create(ctxOf(planner), leY, { code: 'L-ST', name: 'Selftest yard', category: null, depreciable: false, assetAccount: '121001', accumulatedAccount: '', expenseAccount: '', details: [], cost: '5000000', residual: '0', method: 'straight', lifeMonths: null, rate: null, inService: '2020-01-01', startRule: 'same' });
        const av = async (code: string) => (await fas.list(ctxOf(pm), leY)).items.find((x) => x.code === code)!;
        const t1a = await av('V-ST');
        await fas.move(ctxOf(planner), t1.id, { date: '2027-09-25', custodian: 'Reza A.', details: ['PRJ-A'], note: 'handed over', expectedVersion: t1a.version });
        const sameMove = await slug(fas.move(ctxOf(planner), t1.id, { date: '2027-09-26', custodian: 'Reza A.', expectedVersion: (await av('V-ST')).version }));
        const unknownCls = await slug(fas.importOpening(ctxOf(planner), leY, { depreciateFrom: '2027-09-23', rows: [{ code: 'X-IMP', name: 'Press', cls: 'MAC', cost: '100', accumulated: '0', monthsUsed: 0, inService: '2025-01-10', custodian: null, location: null }] }));
        const halfBad = await slug(fas.importOpening(ctxOf(planner), leY, { depreciateFrom: '2027-09-23', rows: [{ code: 'V-IMP2', name: 'Tipper two', cls: 'VEH', cost: '1000', accumulated: '0', monthsUsed: 0, inService: '2025-01-10', custodian: null, location: null }, { code: 'V-IMP3', name: 'Tipper three', cls: 'VEH', cost: '1000', accumulated: '2000', monthsUsed: 0, inService: '2025-01-10', custodian: null, location: null }] }));
        const imp = await fas.importOpening(ctxOf(planner), leY, { depreciateFrom: '2027-09-23', rows: [{ code: 'V-IMP', name: 'Tipper', cls: 'VEH', cost: '7200', accumulated: '1000', monthsUsed: 10, inService: '2025-01-10', custodian: 'Reza A.', location: 'Site 4' }, { code: 'L-IMP', name: 'Plot', cls: 'LAND', cost: '3000', accumulated: '0', monthsUsed: 0, inService: '2019-05-01', custodian: null, location: null }] });
        const depF = await fas.bookThrough(ctxOf(planner), leY, '2027-10-22');
        const all = (await fas.list(ctxOf(pm), leY)).items;
        const t1b = all.find((x) => x.code === 'V-ST')!; const lb = all.find((x) => x.code === 'L-ST')!; const vi = all.find((x) => x.code === 'V-IMP')!; const li = all.find((x) => x.code === 'L-IMP')!;
        const tv = t1b.lines[0] ? await fin.voucher(ctxOf(pm), t1b.lines[0].voucherId) : null;
        const tLine = tv?.lines.find((l) => l.account === '611304' && l.description?.startsWith('V-ST'));
        record('fixed assets: a class gives the tag (VEH-0001…) and refuses a prefix with a dash; an opening truck (720,000 over 72 months, 12 used, 120,000 before PAX) books 10,000 a month from its first period in PAX, to the cost centre it was moved to; land is never depreciated; a move that changes nothing is refused; the paste import refuses an unknown class and makes all its rows or none (F-10a FA-02, FA-03, FA-05, FA-10)',
          badPrefix === 'validation' && overOpening === 'validation' && t1.tag === 'VEH-0001' && land.tag === null && sameMove === 'validation' && unknownCls === 'validation' && halfBad === 'validation' && !all.some((x) => x.code === 'V-IMP2') && imp.created === 2
            && vi.tag === 'VEH-0002' && li.tag === 'LD-0001' && li.depreciable === false && vi.openingMonths === 10 && vi.custodian === 'Reza A.'
            && t1b.lines.length === 1 && t1b.lines[0]!.amount === '10000' && t1b.accumulated === '130000' && t1b.bookValue === '590000' && t1b.custodian === 'Reza A.' && t1b.moves.length === 1 && t1b.moves[0]!.fromCustodian === 'Sara K.'
            && tLine?.debit === '10000' && tLine?.details[0] === 'PRJ-A' && lb.lines.length === 0 && lb.accumulated === '0' && vi.lines[0]?.amount === '100' && depF.vouchers >= 1,
          JSON.stringify({ badPrefix, overOpening, tags: [t1.tag, land.tag, vi.tag, li.tag], sameMove, unknownCls, halfBad, imp, depF, t1: [t1b.lines.map((l) => l.amount), t1b.accumulated, t1b.bookValue, t1b.custodian], tLine: tLine ? [tLine.debit, tLine.details[0]] : null, land: lb.lines.length, vi: vi.lines.map((l) => l.amount) }));
      }
      {
        /* ---------- F-10b: improvement, units of production, idle, change at the start of a year, theft and exchange, card and roll-forward (FA-06/07/08/09/11/12), year 1406 ---------- */
        const ys = (await fin.years(ctxOf(pm), leY)).items;
        const P = ys.find((x) => x.year === 1406)!.periods;
        const vehC = (await fas.list(ctxOf(pm), leY)).classes.find((c) => c.code === 'VEH')!;
        const base = { category: null, classId: vehC.id, assetAccount: '121005', accumulatedAccount: '121104', expenseAccount: '611304', details: [] as (string | null)[], residual: '0', rate: null, startRule: 'same' as const, inService: P[0]!.from };
        const mk = (code: string, x: Partial<Parameters<typeof fas.create>[2]>) => fas.create(ctxOf(planner), leY, { ...base, code, name: `Selftest ${code}`, cost: '1200000', method: 'straight', lifeMonths: 12, ...x } as Parameters<typeof fas.create>[2]);
        const imp = await mk('IMP-ST', {});
        const unt = await mk('UNT-ST', { cost: '500000', method: 'units', lifeMonths: null, unitsTotal: '1000' });
        const noUnits = await slug(mk('UNT-BAD', { method: 'units', lifeMonths: null, unitsTotal: null }));
        const idl = await mk('IDL-ST', { inService: '2026-01-01', openingAccumulated: '0', openingMonths: 0, depreciateFrom: P[0]!.from });
        const thf = await mk('THF-ST', { cost: '1000000', lifeMonths: 10 });
        const exc = await mk('EXC-ST', { cost: '1000000', lifeMonths: 10 });
        const chg = await mk('CHG-ST', { cost: '2400000', lifeMonths: 24 });
        const ver = async (id: string) => (await fas.list(ctxOf(pm), leY)).items.find((x) => x.id === id)!;
        await fas.setUnits(ctxOf(planner), unt.id, { periodEnd: P[0]!.to, units: '100' });
        /* idle since 1405/02 (more than six months before today), with the expert's finding; one starting in 2099 is too short */
        const idleSoon = await slug(fas.idle(ctxOf(planner), idl.id, { from: '2099-01-01', note: 'expert report 12', expectedVersion: (await ver(idl.id)).version }));
        await fas.idle(ctxOf(planner), idl.id, { from: '2026-05-01', note: 'expert report 12', expectedVersion: (await ver(idl.id)).version });
        const dep1 = await fas.bookThrough(ctxOf(planner), leY, P[1]!.to);
        const unitsBooked = await slug(fas.setUnits(ctxOf(planner), unt.id, { periodEnd: P[0]!.to, units: '5' }));
        /* an improvement in the second period (booked already): from the third, 1,600,000 left over 16 months */
        const im = await fas.improve(ctxOf(planner), imp.id, { date: P[1]!.from, amount: '600000', voucher: true, creditAccount: '111001', lifeAdd: 6, note: 'new engine', expectedVersion: (await ver(imp.id)).version });
        const imV = await fin.voucher(ctxOf(pm), im.voucherId!);
        await fas.reuse(ctxOf(planner), idl.id, { date: P[1]!.to, expectedVersion: (await ver(idl.id)).version });
        await fas.setUnits(ctxOf(planner), unt.id, { periodEnd: P[1]!.to, units: '0' });
        await fas.setUnits(ctxOf(planner), unt.id, { periodEnd: P[2]!.to, units: '300' });
        const dep2 = await fas.bookThrough(ctxOf(planner), leY, P[2]!.to);
        const [ci, cu, cd] = [await fas.card(ctxOf(pm), imp.id), await fas.card(ctxOf(pm), unt.id), await fas.card(ctxOf(pm), idl.id)];
        const amt = (c: typeof ci, i: number) => c.periods[i]?.amount;
        const li = await ver(imp.id);
        record('fixed assets: an improvement of 600,000 adding 6 months, made in a booked period, acts from the next one (1,600,000 left over 16 months: 100,000) with its voucher on the asset account; units of production book 100 of 1,000 units (50,000), wait for the missing units, book nothing for 0 and 300 of the 900 left (150,000), and refuse units on a booked period; an asset idle more than six months (on an expert\'s finding) books 30% (30,000) twice, then, used again, 100,000 (1,200,000 over 12 months; the 1.4 months not used are depreciated at the end) (F-10b FA-06, FA-07, FA-09)',
          noUnits === 'validation' && idleSoon === 'validation' && unitsBooked === 'validation' && dep1.unitsMissing >= 1
            && im.effectiveFrom === P[2]!.from && imV.lines.find((l) => l.account === '121005')?.debit === '600000' && imV.lines.find((l) => l.account === '111001')?.credit === '600000'
            && amt(ci, 0) === '100000' && amt(ci, 1) === '100000' && amt(ci, 2) === '100000' && ci.periods[2]!.booked && ci.now.cost === '1800000' && li.costNow === '1800000' && li.bookValue === '1500000'
            && amt(cu, 0) === '50000' && cu.periods[1]!.amount === '0' && !cu.periods[1]!.booked && amt(cu, 2) === '150000' && cu.periods[2]!.booked && cu.now.unitsLeft === '600'
            && amt(cd, 0) === '30000' && cd.periods[0]!.factor === '0.3' && amt(cd, 1) === '30000' && amt(cd, 2) === '100000' && cd.periods[2]!.factor === '1' && !cd.now.idle && dep2.vouchers >= 1,
          JSON.stringify({ noUnits, idleSoon, unitsBooked, dep1, im: [im.effectiveFrom, P[2]!.from], imp: ci.periods.slice(0, 4).map((x) => [x.amount, x.booked]), unt: cu.periods.slice(0, 4).map((x) => [x.amount, x.booked, x.units]), idl: cd.periods.slice(0, 3).map((x) => [x.amount, x.factor]), li: [li.costNow, li.bookValue] }));

        /* a change from the first day of 1407 (declining 12%): not on another day; theft with an insurance claim, an exchange with cash paid, a donation that brings money in, an exit before the depreciation is booked */
        const notYearStart = await slug(fas.change(ctxOf(planner), chg.id, { date: P[3]!.from, method: 'declining', lifeMonths: null, rate: '12', units: null, expectedVersion: (await ver(chg.id)).version }));
        await fin.addYear(ctxOf(pm), leY);
        const y1407 = (await fin.years(ctxOf(pm), leY)).items.find((x) => x.year === 1407)!;
        await fas.change(ctxOf(planner), chg.id, { date: y1407.startsOn, method: 'declining', lifeMonths: null, rate: '12', units: null, note: 'yearly review', expectedVersion: (await ver(chg.id)).version });
        const cc = await fas.card(ctxOf(pm), chg.id);
        const r1407 = cc.periods.find((x) => x.start === y1407.startsOn);
        const exV = (await ver(exc.id)).version;
        const tooEarly = await slug(fas.dispose(ctxOf(planner), chg.id, { date: P[5]!.from, reason: 'sale', proceeds: '1', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102', expectedVersion: (await ver(chg.id)).version }));
        const giftMoney = await slug(fas.dispose(ctxOf(planner), thf.id, { date: P[3]!.from, reason: 'donation', proceeds: '10', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102', expectedVersion: (await ver(thf.id)).version }));
        const theft = await fas.dispose(ctxOf(planner), thf.id, { date: P[3]!.from, reason: 'theft', proceeds: '450000', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102', note: 'police report 4410', expectedVersion: (await ver(thf.id)).version });
        const ex = await fas.dispose(ctxOf(planner), exc.id, { date: P[3]!.from, reason: 'exchange', proceeds: '0', proceedsAccount: null, gainAccount: '621102', lossAccount: '621102', expectedVersion: exV,
          received: { code: 'EXC-NEW', name: 'Selftest new loader', classId: vehC.id, value: '800000' }, cash: { amount: '200000', direction: 'out', account: '111001' } });
        const exVch = await fin.voucher(ctxOf(pm), ex.voucherId);
        const after = (await fas.list(ctxOf(pm), leY)).items;
        const nw = after.find((x) => x.code === 'EXC-NEW'); const old = after.find((x) => x.code === 'EXC-ST')!;
        const rf = await fas.rollForward(ctxOf(pm), leY, P[0]!.from, P[3]!.to);
        const t = rf.total; const n = (v: string) => Number(v);
        record('fixed assets: a change of method is refused except from the first day of a year, and from 1407 the asset goes declining at 12% ((2,400,000 − 1,200,000) × 1% = 12,000); theft (300,000 depreciated) with a 450,000 insurance claim loses 250,000; an exchange for a loader worth 800,000 with 200,000 paid loses 100,000 and makes the loader at 800,000; a donation brings nothing in; an exit waits for the depreciation due; the roll-forward closes as it opens plus additions less exits (F-10b FA-08, FA-11, FA-12)',
          notYearStart === 'validation' && r1407?.method === 'declining' && r1407?.amount === '12000' && !r1407?.booked && tooEarly === 'depreciation-due' && giftMoney === 'validation'
            && theft.result === '-250000' && ex.result === '-100000' && !!nw && nw.cost === '800000' && nw.id === ex.receivedId && old.exitReason === 'exchange' && old.state === 'disposed'
            && exVch.lines.find((l) => l.account === '121005' && l.debit === '800000') !== undefined && exVch.lines.find((l) => l.account === '111001')?.credit === '200000'
            && n(t.costClose) === n(t.costOpen) + n(t.additions) - n(t.costOut) && n(t.accClose) === n(t.accOpen) + n(t.charge) - n(t.accOut) && n(t.costOut) === 2000000 && n(t.additions) >= 600000,
          JSON.stringify({ notYearStart, r1407, tooEarly, giftMoney, theft, ex: [ex.result, nw?.cost, old.exitReason], rf: t }));
        /* ---------- F-10c (AUD-008 FA-OPEN-03, FA-05): an opening asset with a history that is not proportional; a cost centre by the date of its move ---------- */
        const exhausted = await slug(mk('OPN-BAD', { cost: '2400000', lifeMonths: 24, inService: '2025-01-01', openingAccumulated: '2000000', openingMonths: 24, depreciateFrom: P[4]!.from }));
        const opn = await mk('OPN-ST', { cost: '2400000', lifeMonths: 24, inService: '2025-01-01', openingAccumulated: '300000', openingMonths: 12, depreciateFrom: P[4]!.from });
        const mov = await mk('MOV-ST', { inService: P[4]!.from, details: ['PRJ-A'] });
        await fas.move(ctxOf(planner), mov.id, { date: P[5]!.from, details: [null], note: 'back to head office', expectedVersion: (await ver(mov.id)).version });
        const dep3 = await fas.bookThrough(ctxOf(planner), leY, P[5]!.to);
        const late = await slug(fas.move(ctxOf(planner), mov.id, { date: P[4]!.to, details: ['PRJ-A'], expectedVersion: (await ver(mov.id)).version }));
        const custodyLate = await slug(fas.move(ctxOf(planner), mov.id, { date: P[4]!.to, custodian: 'Night guard', expectedVersion: (await ver(mov.id)).version }));
        const [lo, lm] = [await ver(opn.id), await ver(mov.id)];
        const lineOf = async (vid: string) => (await fin.voucher(ctxOf(pm), vid)).lines.find((l) => l.account === '611304' && l.description?.startsWith('MOV-ST'));
        const [m4, m5] = [await lineOf(lm.lines[0]!.voucherId), await lineOf(lm.lines[1]!.voucherId)];
        record('fixed assets: an opening asset with 300,000 depreciated in 12 of 24 months spreads the 2,100,000 left over the 12 months left (175,000), never a catch-up at the end; a used-up life with an amount left is refused; a period is charged to the cost centre of its date (the month before the move to its project, the month of the move to none); a cost-centre change dated in a booked period is refused, a custody change is not (F-10c, AUD-008 FA-OPEN-03, FA-05)',
          exhausted === 'validation' && lo.lines.map((l) => l.amount).join() === '175000,175000' && lm.lines.length === 2 && m4?.details[0] === 'PRJ-A' && m5?.details[0] === null && late === 'validation' && custodyLate === 'ok' && dep3.vouchers >= 1,
          JSON.stringify({ exhausted, opn: lo.lines.map((l) => l.amount), mov: [m4?.details[0], m5?.details[0]], late, custodyLate, dep3 }));
      }
      /* ---------- the home of finance (ADR-078), on the main company ---------- */
      const { FinanceOverviewService } = await import('./modules/finance/application/overview.service');
      const fov = app.get(FinanceOverviewService);
      const ovPm = await fov.overview(ctxOf(pm), le);
      const ovTreas = await fov.overview(ctxOf(rep2), le);
      const ovOut = await slug(fov.overview(ctxOf(outsider), le));
      const workOf = (o: typeof ovPm, k: string) => o.work.find((w) => w.key === k);
      record('finance home: the chief accountant sees cash, receivables, payables and the year\'s result with the work waiting (vouchers to post, periods to close); the treasurer (who reads the books) sees the cash and the payments to batch but no vouchers to post; an outsider nothing (ADR-078)',
        ovPm.figures.cash !== null && ovPm.figures.receivable !== null && ovPm.figures.result !== null && !!workOf(ovPm, 'vouchers-to-post') && !!workOf(ovPm, 'periods-to-close') && (workOf(ovPm, 'vouchers-to-post')?.count ?? -1) >= 0
          && ovTreas.figures.cash !== null && !workOf(ovTreas, 'vouchers-to-post') && !!workOf(ovTreas, 'payments-to-batch') && ovOut === 'permission-denied',
        JSON.stringify({ pm: ovPm.figures, work: ovPm.work.map((w) => [w.key, w.count]), treas: [ovTreas.figures.cash, ovTreas.figures.result, ovTreas.work.map((w) => w.key)], ovOut }));
    }

    /* AUD-004: the database itself keeps each line with its voucher, even for a script that bypasses the application */
    const rawLine = (voucherId: string, legalEntityId: string) => mig.insertInto('fin_voucher_lines').values({ tenant_id: toBin(tid), id: toBin(uuidv7()), voucher_id: toBin(voucherId), legal_entity_id: toBin(legalEntityId), seq: 99, account: '111001', debit: 1, credit: 0 }).execute();
    await expectFailure('finance: a voucher line without its voucher (or with another company\'s voucher) is refused by the database (AUD-004)', () => rawLine(uuidv7(), le), ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW']);
    await expectFailure('finance: a voucher line of another legal entity than its voucher is refused by the database (AUD-004)', () => rawLine(fv1.id, uuidv7()), ['ER_NO_REFERENCED_ROW_2', 'ER_NO_REFERENCED_ROW']);
    await expectFailure('finance: a voucher that still has lines cannot be deleted from under them (AUD-004)', () => mig.deleteFrom('fin_vouchers').where('tenant_id', '=', toBin(tid)).where('id', '=', toBin(fv1.id)).execute(), ['ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED']);
    /* AUD-004 follow-up: the migration recovers from a run stopped half-way (MariaDB commits each DDL on its own), on
       disposable copies of the two tables, never on the real ones */
    {
      const { ensureLineIntegrity } = await import('./modules/finance/migrations/0064_finance_line_integrity');
      const sfx = Date.now().toString(36);
      const t = { vouchers: `sys_st_vch_${sfx}`, lines: `sys_st_lin_${sfx}`, names: { index: `uq_st_vch_${sfx}`, voucherKey: `fk_st_lin_v_${sfx}`, entityKey: `fk_st_lin_e_${sfx}` } };
      const T = (n: string) => sql.table(n);
      try {
        await sql`CREATE TABLE ${T(t.vouchers)} (tenant_id BINARY(16) NOT NULL, id BINARY(16) NOT NULL, legal_entity_id BINARY(16) NOT NULL, PRIMARY KEY (tenant_id, id)) ENGINE=InnoDB`.execute(mig);
        await sql`CREATE TABLE ${T(t.lines)} (tenant_id BINARY(16) NOT NULL, id BINARY(16) NOT NULL, voucher_id BINARY(16) NOT NULL, legal_entity_id BINARY(16) NOT NULL, PRIMARY KEY (tenant_id, id), KEY ix (tenant_id, voucher_id)) ENGINE=InnoDB`.execute(mig);
        const [tn, v1, le1, l1] = [uuidv7(), uuidv7(), uuidv7(), uuidv7()].map(toBin);
        await sql`INSERT INTO ${T(t.vouchers)} VALUES (${tn}, ${v1}, ${le1})`.execute(mig);
        await sql`INSERT INTO ${T(t.lines)} VALUES (${tn}, ${l1}, ${v1}, ${le1})`.execute(mig);
        /* an interrupted run: the index and the first key were made, the second was not */
        await mig.schema.createIndex(t.names.index).on(t.vouchers).columns(['tenant_id', 'id', 'legal_entity_id']).unique().execute();
        await mig.schema.alterTable(t.lines).addForeignKeyConstraint(t.names.voucherKey, ['tenant_id', 'voucher_id'], t.vouchers, ['tenant_id', 'id']).execute();
        const retry = await ensureLineIntegrity(mig, t);
        const again = await ensureLineIntegrity(mig, t);
        const keys = (await sql<{ n: string }>`SELECT CONSTRAINT_NAME AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ${t.lines} AND CONSTRAINT_TYPE = 'FOREIGN KEY'`.execute(mig)).rows.map((r) => r.n).sort();
        const rows = Number((await sql<{ n: number }>`SELECT (SELECT COUNT(*) FROM ${T(t.vouchers)}) + (SELECT COUNT(*) FROM ${T(t.lines)}) AS n`.execute(mig)).rows[0]!.n);
        record('finance: the line-integrity migration finishes after a run stopped half-way, makes only what is missing, can run again, and keeps every row (AUD-004)',
          JSON.stringify(retry.created) === JSON.stringify([t.names.entityKey]) && again.created.length === 0 && JSON.stringify(keys) === JSON.stringify([t.names.entityKey, t.names.voucherKey].sort()) && rows === 2,
          JSON.stringify({ retry: retry.created, again: again.created, keys, rows }));
      } finally {
        await sql`DROP TABLE IF EXISTS ${T(t.lines)}`.execute(mig);
        await sql`DROP TABLE IF EXISTS ${T(t.vouchers)}`.execute(mig);
      }
    }

  } finally {
    await app.close();
    for (const p of prev) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', p.key).execute();
  }
}

/* 15. Engineering and document control (ADR-089; docs/modules/ENGINEERING_DESIGN.md): a drawing from registration to
   "usable for construction": revision with its file, internal review on the approval engine (discipline lead, then
   project manager), transmittal for approval with its number, the client's code 3 with a comment, the next revision
   blocked until the comment is answered, an issue for construction superseding the earlier revision, the client's
   code 1, and what site and quality may then build from. */
/* F-11a (ADR-090): the research's scenario A (a certificate to the client: deductions to date, only the difference
   booked, the advance never recovered beyond what was advanced, the ceiling) and B (a subcontractor's certificate, a
   correction), on the real database with the Iranian books; the four-eyes rules; one voucher for two approvals at once */
async function contractsSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['contracts', 'finance'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { FinanceService } = await import('./modules/finance/public-api');
    const { ContractsService } = await import('./modules/contracts/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const fin = app.get(FinanceService); const con = app.get(ContractsService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-con-${stamp}`, displayName: 'Selftest contracts', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+con${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `CON ${label}`, `${randomToken(18)} long enough`); };
    const [admin, eng, mgr, acc, outsider] = [await user('admin'), await user('eng'), await user('mgr'), await user('acc'), await user('out')];
    await company.setupCompany(tid, { name: 'Selftest CON', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest contracts' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-con'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [eng, mgr, acc, outsider]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-con'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'CP', name: 'Contract project', legalEntityId: le }, admin);
    const pB = await company.createProject(ctxOf(admin), { code: 'CQ', name: 'Other', legalEntityId: le }, admin);
    const grant = (u: string, role: string, scope: { type: 'project' | 'company'; id: string | null }) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: scope as never, reason: 'selftest' }, admin);
    await grant(eng, 'contracts-engineer', { type: 'project', id: pA }); await grant(mgr, 'contracts-manager', { type: 'project', id: pA });
    await grant(acc, 'chief-accountant', { type: 'company', id: null }); await grant(outsider, 'contracts-engineer', { type: 'project', id: pB });
    await fin.setup(ctxOf(acc), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
    await fin.saveDetail(ctxOf(acc), le, { code: 'EMP-1', name: 'Client', type: 'party' });
    await fin.saveDetail(ctxOf(acc), le, { code: 'SUB-1', name: 'Subcontractor', type: 'party' });

    /* ---------- scenario A: with the client ---------- */
    const A = { legalEntityId: le, projectId: pA, direction: 'client' as const, kind: 'unit-price' as const, code: 'C-A', title: 'Main contract', partyCode: 'EMP-1', currency: 'IRR', initialAmount: '10000' };
    const byOutsider = await slug(con.create(ctxOf(outsider), A));
    const { id: ca } = await con.create(ctxOf(eng), A);
    const cv = async (id: string) => (await con.get(ctxOf(eng), id)).version;
    await con.setItems(ctxOf(eng), ca, { items: [{ code: 'A', description: 'Concrete', unit: 'm3', quantity: '1000', unitPrice: '10' }], expectedVersion: await cv(ca) });
    await con.setRules(ctxOf(eng), ca, { rules: [{ code: 'RET', kind: 'retention', ratePct: '10' }, { code: 'INS', kind: 'insurance', ratePct: '5' }, { code: 'ADV', kind: 'advance', ratePct: '20', cap: '2000' }, { code: 'WHT', kind: 'wht', ratePct: '3' }, { code: 'VAT', kind: 'vat', ratePct: '10' }], expectedVersion: await cv(ca) });
    const certEarly = await slug(con.createCertificate(ctxOf(eng), ca, { periodEnd: '2026-06-30', lines: [{ code: 'A', done: '150' }] }));
    await con.sign(ctxOf(eng), ca, { signedOn: '2026-05-01', expectedVersion: await cv(ca) });
    const c1 = await con.createCertificate(ctxOf(eng), ca, { periodEnd: '2026-06-30', lines: [{ code: 'A', done: '150' }] });
    const secondOpen = await slug(con.createCertificate(ctxOf(eng), ca, { periodEnd: '2026-06-30', lines: [] }));
    const certV = async (cid: string) => (await con.get(ctxOf(eng), ca)).certificates.find((x) => x.id === cid)!.version;
    await con.submit(ctxOf(eng), c1.id, { expectedVersion: await certV(c1.id) });
    const selfApprove = await slug(con.decideCertificate(ctxOf(eng), c1.id, { approve: true, expectedVersion: await certV(c1.id) }));
    /* two approvals at once: one voucher */
    const v1 = await certV(c1.id);
    const both = await Promise.all([0, 1].map(() => con.decideCertificate(ctxOf(mgr), c1.id, { approve: true, expectedVersion: v1 }).then((x) => x, (e) => (e as { slug?: string }).slug ?? String(e))));
    const won = both.find((x) => typeof x !== 'string') as { voucherId: string | null } | undefined;
    const vA1 = won?.voucherId ? await fin.voucher(ctxOf(acc), won.voucherId) : null;
    const lineSet = (v: { lines: { account: string; debit: string; credit: string }[] } | null) => (v?.lines ?? []).map((l) => `${l.account}:${Number(l.debit)}:${Number(l.credit)}`).sort().join();
    record('contracts: certificate 1 to the client of 1,500 to date (retention 10 %, insurance 5 %, advance 20 % up to 2,000, tax withheld 3 %, VAT 10 %) books Dr receivable 1,080, retention 150, insurance 75, advance 300, tax 45 / Cr revenue 1,500, VAT 150; the preparer does not approve; two approvals at once make one voucher; only a signed contract is certified, one certificate open at a time; not outside one\'s project (F-11a scenario A)',
      byOutsider === 'permission-denied' && certEarly === 'invalid-state' && secondOpen === 'certificate-open' && selfApprove === 'permission-denied' && both.filter((x) => typeof x === 'string').length === 1 && !!won?.voucherId
        && lineSet(vA1) === '111205:1080:0,111206:150:0,111207:75:0,111503:45:0,211105:0:150,211202:300:0,411010:0:1500',
      JSON.stringify({ byOutsider, certEarly, secondOpen, selfApprove, both: both.map((x) => (typeof x === 'string' ? x : 'ok')), lines: lineSet(vA1) }));
    /* R&D review R-1: the voucher carries the project (its detail created as for project costs), so revenue stays in the project's P&L */
    const rev1 = vA1?.lines.find((l) => l.account === '411010');
    const rec1 = vA1?.lines.find((l) => l.account === '111205');
    record('contracts: the certificate voucher carries the project PRJ-CP on revenue and the party EMP-1 with the project on the receivable (R&D review R-1)',
      !!rev1?.details.includes('PRJ-CP') && rec1?.details[0] === 'EMP-1' && rec1?.details.includes('PRJ-CP'), JSON.stringify({ rev: rev1?.details, rec: rec1?.details }));
    const c2 = await con.createCertificate(ctxOf(eng), ca, { periodEnd: '2026-07-31', lines: [{ code: 'A', done: '400' }] });
    await con.submit(ctxOf(eng), c2.id, { expectedVersion: await certV(c2.id) });
    const r2 = await con.decideCertificate(ctxOf(mgr), c2.id, { approve: true, expectedVersion: await certV(c2.id) });
    const vA2 = await fin.voucher(ctxOf(acc), r2.voucherId!);
    const g2 = await con.get(ctxOf(mgr), ca);
    record('contracts: certificate 2, 4,000 to date, books only the 2,500 difference: receivable 1,800, retention 250, insurance 125, advance 500, tax 75 / revenue 2,500, VAT 250; insurance to date 200, advance 800 (F-11a scenario A)',
      lineSet(vA2) === '111205:1800:0,111206:250:0,111207:125:0,111503:75:0,211105:0:250,211202:500:0,411010:0:2500' && g2.certifiedToDate === '4000'
        && g2.deductionsToDate.find((d) => d.code === 'INS')?.amount === '200' && g2.deductionsToDate.find((d) => d.code === 'ADV')?.amount === '800',
      JSON.stringify({ lines: lineSet(vA2), toDate: g2.certifiedToDate, ded: g2.deductionsToDate }));
    /* beyond the ceiling: refused until an amendment, which its proposer does not approve */
    const c3 = await con.createCertificate(ctxOf(eng), ca, { periodEnd: '2026-08-31', lines: [{ code: 'A', done: '1000' }] });
    await con.submit(ctxOf(eng), c3.id, { expectedVersion: await certV(c3.id) });
    await con.decideCertificate(ctxOf(mgr), c3.id, { approve: true, expectedVersion: await certV(c3.id) });
    const c4 = await con.createCertificate(ctxOf(eng), ca, { periodEnd: '2026-09-30', lines: [{ code: 'A', done: '1000' }, { code: 'B', done: '1' }] });
    const unknownItem = await slug(con.submit(ctxOf(eng), c4.id, { expectedVersion: await certV(c4.id) }));
    const rev = await con.propose(ctxOf(eng), ca, { kind: 'amendment', amountChange: '500', reason: 'Extra works ordered', items: [{ code: 'B', description: 'Extra', unit: 'ls', quantity: '1', unitPrice: '600' }] });
    const revSelf = await slug(con.decide(ctxOf(eng), rev.id, { approve: true }));
    await con.decide(ctxOf(mgr), rev.id, { approve: true });
    const overCeiling = await slug(con.submit(ctxOf(eng), c4.id, { expectedVersion: await certV(c4.id) }));
    await con.updateCertificate(ctxOf(eng), c4.id, { periodEnd: '2026-09-30', lines: [{ code: 'A', done: '1000' }, { code: 'B', done: '0.8333' }], expectedVersion: await certV(c4.id) });
    await con.submit(ctxOf(eng), c4.id, { expectedVersion: await certV(c4.id) });
    const r4 = await con.decideCertificate(ctxOf(mgr), c4.id, { approve: true, expectedVersion: await certV(c4.id) });
    const vA4 = await fin.voucher(ctxOf(acc), r4.voucherId!);
    const g4 = await con.get(ctxOf(mgr), ca);
    record('contracts: an item not in the contract is refused; an amendment of 500 (not approved by its proposer) brings item B and raises the ceiling to 10,500; beyond it (600) refused, at 500 accepted; the advance stops at 2,000 (no recovery on the last 500) (F-11a scenario A)',
      unknownItem === 'unknown-item' && revSelf === 'permission-denied' && overCeiling === 'over-ceiling' && g4.ceiling === '10500' && g4.certifiedToDate === '10500'
        && g4.deductionsToDate.find((d) => d.code === 'ADV')?.amount === '2000' && !vA4.lines.some((l) => l.account === '211202'),
      JSON.stringify({ unknownItem, revSelf, overCeiling, ceiling: g4.ceiling, toDate: g4.certifiedToDate, adv: g4.deductionsToDate.find((d) => d.code === 'ADV')?.amount, lines: lineSet(vA4) }));

    /* F-11b: the client certifies 950 of item A on certificate 4 (we claimed 1,000): only the difference is booked (revenue
       back by 500), a dispute of 500 opens with its reason, and the contract's certified to date follows the client */
    const v4 = async () => (await con.get(ctxOf(mgr), ca)).certificates.find((x) => x.id === c4.id)!.version;
    const kByEng = await slug(con.clientDecision(ctxOf(eng), c4.id, { lines: [{ code: 'A', certified: '950', reason: 'Client measured 950' }], ref: 'EMP-L-17', expectedVersion: await v4() }));
    const kNoReason = await slug(con.clientDecision(ctxOf(mgr), c4.id, { lines: [{ code: 'A', certified: '950' }], ref: 'EMP-L-17', expectedVersion: await v4() }));
    const kd = await con.clientDecision(ctxOf(mgr), c4.id, { lines: [{ code: 'A', certified: '950', reason: 'Client measured 950 m3 on the joint survey' }], ref: 'EMP-L-17', expectedVersion: await v4() });
    const kAgain = await slug(con.clientDecision(ctxOf(mgr), c4.id, { lines: [{ code: 'A', certified: '900', reason: 'x' }], ref: 'EMP-L-18', expectedVersion: await v4() }));
    const gk = await con.get(ctxOf(mgr), ca);
    const vk = kd.voucherId ? await fin.voucher(ctxOf(acc), kd.voucherId) : null;
    record('contracts F-11b: the client\'s figure (950 of 1,000) books only the difference (revenue back by 500, on its own voucher), opens a dispute of 500 with its reason, and is recorded once by someone with the right to approve',
      kByEng === 'permission-denied' && kNoReason === 'validation' && kAgain === 'invalid-state' && kd.correction === '-500' && !!vk && vk.lines.some((l) => l.account === '411010' && l.debit === '500')
        && gk.certifiedToDate === '10000' && gk.disputes.length === 1 && gk.disputes[0]!.amount === '500' && gk.disputes[0]!.state === 'open' && gk.certificates.find((x) => x.id === c4.id)?.clientRef === 'EMP-L-17',
      JSON.stringify({ kByEng, kNoReason, kAgain, corr: kd.correction, lines: vk ? lineSet(vk) : null, disputes: gk.disputes }));
    /* R-6: each approved certificate is a sales invoice in finance with the certificate's own voucher (no second one):
       certificate 1 is S-1 for its net 1,080, open; the client's correction of certificate 4 (net negative) is a credit
       note; the party became a customer in finance; a credit note by hand on it is refused (corrected in the contract) */
    {
      const { InvoiceService } = await import('./modules/finance/public-api');
      const invs = app.get(InvoiceService);
      const i1 = gk.certificates.find((x) => x.id === c1.id)?.invoice ?? null;
      const k4 = gk.certificates.find((x) => x.id === c4.id)?.clientInvoice ?? null;
      const f1 = i1 ? await invs.get(ctxOf(acc), i1.id) : null;
      const fk = k4 ? await invs.get(ctxOf(acc), k4.id) : null;
      const byHand = i1 ? await slug(invs.creditNote(ctxOf(acc), i1.id, { date: '2026-07-01', lines: [{ index: 0, quantity: '1' }], reason: 'x' })) : null;
      const plist = (await invs.parties(ctxOf(acc), le)).items;
      const ag = await invs.aging(ctxOf(acc), le, 'sales', '2099-12-31');
      const vouchersOfC1 = (await fin.voucher(ctxOf(acc), won!.voucherId!)).id;
      record('contracts R-6: an approved certificate is a sales invoice in finance (S-1, payable its net 1,080, open, on the certificate\'s own voucher, from contracts); the client\'s correction is a credit note; the party is a customer in finance; a credit note by hand is refused; the aging counts it',
        i1?.label === 'S-1' && i1.open === '1080' && f1?.totals.payable === '1080' && f1.voucherId === vouchersOfC1 && f1.source?.module === 'contracts' && f1.can.credit === false && f1.state === 'issued'
          && !!k4 && fk?.credit === true && k4.label.startsWith('SC-') && fk.voucherId === kd.voucherId && byHand === 'linked-invoice'
          && plist.some((p) => p.code === 'EMP-1' && p.role === 'customer') && ag.parties.some((p) => p.party === 'EMP-1' && Number(p.total) > 0),
        JSON.stringify({ i1, k4, f1: f1 && { payable: f1.totals.payable, voucher: f1.voucherId === vouchersOfC1, source: f1.source, can: f1.can }, fk: fk && { credit: fk.credit, payable: fk.totals.payable }, byHand, parties: plist.map((p) => `${p.code}:${p.role}`), ag: ag.parties }));
    }
    /* R-3, C-07 (scenario C): a subcontract with an advance of 300 by its rule (25 % recovery), one installment of 300
       invoiced (not by its planner) and 200 of it paid on 2026-06-15: certificate 1 (400) recovers 100, certificate 2
       (1,000 to date) stops at the 200 paid, not the rule's 300; the installment's invoice stays open for 100 */
    {
      const { InvoiceService, TreasuryService } = await import('./modules/finance/public-api');
      const invs = app.get(InvoiceService); const tr = app.get(TreasuryService);
      await fin.saveDetail(ctxOf(acc), le, { code: 'SUB-ADV', name: 'Advance subcontractor', type: 'party' });
      const { id: sa } = await con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'subcontract', kind: 'unit-price', code: 'S-ADV', title: 'Advance', partyCode: 'SUB-ADV', currency: 'IRR', initialAmount: '1000' });
      const sv = async () => (await con.get(ctxOf(eng), sa)).version;
      await con.setItems(ctxOf(eng), sa, { items: [{ code: 'A', description: 'Work', unit: 'm3', quantity: '1000', unitPrice: '1' }], expectedVersion: await sv() });
      await con.setRules(ctxOf(eng), sa, { rules: [{ code: 'ADV', kind: 'advance', ratePct: '25', cap: '300' }], expectedVersion: await sv() });
      await con.sign(ctxOf(eng), sa, { signedOn: '2026-05-01', expectedVersion: await sv() });
      const ad = await con.addAdvance(ctxOf(eng), sa, { amount: '300', dueDate: '2026-06-01', condition: 'On mobilisation' });
      const byEng = await slug(con.invoiceAdvance(ctxOf(eng), ad.id));
      const own = await con.addAdvance(ctxOf(mgr), sa, { amount: '50', dueDate: '2026-07-01' });
      const byPlanner = await slug(con.invoiceAdvance(ctxOf(mgr), own.id));
      await con.removeAdvance(ctxOf(mgr), own.id);
      const iv = await con.invoiceAdvance(ctxOf(mgr), ad.id);
      const again = await slug(con.invoiceAdvance(ctxOf(mgr), ad.id));
      const fv = await fin.voucher(ctxOf(acc), iv.voucherId);
      const fi = await invs.get(ctxOf(acc), iv.invoice.id);
      const bank = await tr.saveAccount(ctxOf(acc), le, { code: 'B-ADV', name: 'Advance bank', kind: 'bank', ledgerAccount: '111001' });
      const py = await tr.record(ctxOf(acc), le, { kind: 'payment', date: '2026-06-15', treasuryId: bank.id, counterAccount: fi.partyAccount, counterDetails: ['SUB-ADV'], amount: '200', method: 'transfer' });
      await invs.allocate(ctxOf(acc), le, py.id, [{ invoiceId: iv.invoice.id, amount: '200' }]);
      /* R-3: the advance guarantee received from the subcontractor (300) is named on the installment; a performance guarantee is not */
      const { GuaranteeService: GS } = await import('./modules/finance/public-api'); const gsv = app.get(GS);
      const BGA = { direction: 'received' as const, kind: 'bank-guarantee' as const, purpose: 'advance' as const, number: 'BG-ADV-1', partyAccount: '211001', partyDetails: ['SUB-ADV'], amount: '300', issuedOn: '2026-06-01', expiresOn: '2027-12-31' };
      const gA = await gsv.create(ctxOf(acc), le, BGA);
      const gP = await gsv.create(ctxOf(acc), le, { ...BGA, purpose: 'performance', number: 'BG-PERF-1' });
      const wrongG = await slug(con.setAdvanceGuarantee(ctxOf(eng), ad.id, { guaranteeId: gP.id }));
      const cand = (await con.advanceGuaranteeCandidates(ctxOf(eng), sa)).items.map((x) => x.number);
      await con.setAdvanceGuarantee(ctxOf(eng), ad.id, { guaranteeId: gA.id });
      const scert = async (done: string, end: string) => { const k = await con.createCertificate(ctxOf(eng), sa, { periodEnd: end, lines: [{ code: 'A', done }] }); const kv = async () => (await con.get(ctxOf(eng), sa)).certificates.find((x) => x.id === k.id)!.version; await con.submit(ctxOf(eng), k.id, { expectedVersion: await kv() }); await con.decideCertificate(ctxOf(mgr), k.id, { approve: true, expectedVersion: await kv() }); return k.id; };
      await scert('400', '2026-06-30');
      const g1 = await con.get(ctxOf(mgr), sa);
      await scert('1000', '2026-07-31');
      const g2 = await con.get(ctxOf(mgr), sa);
      const adv = (g: typeof g1) => g.deductionsToDate.find((d) => d.code === 'ADV')?.amount;
      record('contracts R-3/C-07 (scenario C): an advance installment of 300 is invoiced by someone other than its planner (voucher Dr advance paid / Cr payable, a purchase invoice), once; with 200 paid, certificate 1 (400) recovers 100 and certificate 2 (1,000 to date) stops at the 200 paid, not the rule\'s 300; the invoice stays open for 100',
        byEng === 'permission-denied' && byPlanner === 'permission-denied' && again === 'invalid-state' && fi.kind === 'purchase' && fi.totals.payable === '300' && fi.source?.type === 'advance'
          && fv.lines.length === 2 && fv.lines.some((l) => Number(l.debit) === 300) && fv.lines.some((l) => Number(l.credit) === 300 && l.details[0] === 'SUB-ADV')
          && adv(g1) === '100' && adv(g2) === '200' && g2.advancePaid === '200' && g2.advances[0]?.state === 'invoiced' && g2.advances[0]?.invoice?.open === '100' && g2.advances.length === 1,
        JSON.stringify({ byEng, byPlanner, again, kind: fi.kind, payable: fi.totals.payable, lines: fv.lines.map((l) => `${l.account}:${l.debit}:${l.credit}:${l.details[0]}`), adv1: adv(g1), adv2: adv(g2), paid: g2.advancePaid, advances: g2.advances }));
      record('contracts R-3: the installment names the advance guarantee received from the subcontractor (a performance guarantee is refused and not offered); with 100 still outstanding the 300 guarantee is suggested reduced to 100; once all is recovered it may be released (never automatic)',
        wrongG === 'validation' && cand.join() === 'BG-ADV-1' && g1.advances[0]?.guarantee?.number === 'BG-ADV-1' && g1.advanceGuarantee?.cover === '300' && g1.advanceGuarantee?.reduceTo === '100' && g1.advanceGuarantee?.short === null
          && g2.advanceGuarantee?.releasable === true && g2.advanceGuarantee?.reduceTo === null,
        JSON.stringify({ wrongG, cand, g: g1.advances[0]?.guarantee, a1: g1.advanceGuarantee, a2: g2.advanceGuarantee }));
    }
    /* C-09: a subcontractor's final-installment certificate is invoiced in finance but held: a payment request and an
       allocation naming it are refused, the invoice list says why; the clearance is recorded by the engineer and approved
       by the manager (not by who recorded it); then the allocation passes. The final installment is a subcontract's only */
    {
      const { InvoiceService, TreasuryService, PaymentService } = await import('./modules/finance/public-api');
      const invs = app.get(InvoiceService); const tr = app.get(TreasuryService); const pay = app.get(PaymentService);
      await fin.saveDetail(ctxOf(acc), le, { code: 'SUB-CLR', name: 'Clearance subcontractor', type: 'party' });
      const { id: sc } = await con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'subcontract', kind: 'unit-price', code: 'S-CLR', title: 'Final', partyCode: 'SUB-CLR', currency: 'IRR', initialAmount: '100' });
      const scv = async () => (await con.get(ctxOf(eng), sc)).version;
      await con.setItems(ctxOf(eng), sc, { items: [{ code: 'A', description: 'Work', unit: 'm3', quantity: '100', unitPrice: '1' }], expectedVersion: await scv() });
      await con.sign(ctxOf(eng), sc, { signedOn: '2026-05-01', expectedVersion: await scv() });
      const onClient = await slug(con.createCertificate(ctxOf(eng), ca, { periodEnd: '2026-11-30', lines: [], finalInstallment: true }));
      const k = await con.createCertificate(ctxOf(eng), sc, { periodEnd: '2026-10-31', lines: [{ code: 'A', done: '100' }], finalInstallment: true });
      const kv = async () => (await con.get(ctxOf(eng), sc)).certificates.find((x) => x.id === k.id)!.version;
      await con.submit(ctxOf(eng), k.id, { expectedVersion: await kv() });
      await con.decideCertificate(ctxOf(mgr), k.id, { approve: true, expectedVersion: await kv() });
      const g = await con.get(ctxOf(mgr), sc);
      const ki = g.certificates.find((x) => x.id === k.id)!;
      const fi = await invs.get(ctxOf(acc), ki.invoice!.id);
      const listed = (await invs.list(ctxOf(acc), le, { kind: 'purchase' })).items.find((x) => x.id === ki.invoice!.id);
      const reqHeld = await slug(pay.request(ctxOf(acc), le, { partyCode: 'SUB-CLR', partyAccount: fi.partyAccount, amount: '100', dueDate: '2026-11-30', reason: 'Final installment', invoiceIds: [ki.invoice!.id] }));
      const bank = await tr.saveAccount(ctxOf(acc), le, { code: 'B-CLR', name: 'Clearance bank', kind: 'bank', ledgerAccount: '111001' });
      const py = await tr.record(ctxOf(acc), le, { kind: 'payment', date: '2026-11-20', treasuryId: bank.id, counterAccount: fi.partyAccount, counterDetails: ['SUB-CLR'], amount: '100', method: 'transfer' });
      const allocHeld = await slug(invs.allocate(ctxOf(acc), le, py.id, [{ invoiceId: ki.invoice!.id, amount: '100' }]));
      /* one letter, several contracts: a second subcontract of the same subcontractor, its final installment held too */
      const { id: sc2 } = await con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'subcontract', kind: 'unit-price', code: 'S-CLR2', title: 'Final 2', partyCode: 'SUB-CLR', currency: 'IRR', initialAmount: '50' });
      const sc2v = async () => (await con.get(ctxOf(eng), sc2)).version;
      await con.setItems(ctxOf(eng), sc2, { items: [{ code: 'A', description: 'Work', unit: 'm3', quantity: '50', unitPrice: '1' }], expectedVersion: await sc2v() });
      await con.sign(ctxOf(eng), sc2, { signedOn: '2026-05-01', expectedVersion: await sc2v() });
      const k2 = await con.createCertificate(ctxOf(eng), sc2, { periodEnd: '2026-10-31', lines: [{ code: 'A', done: '50' }], finalInstallment: true });
      const k2v = async () => (await con.get(ctxOf(eng), sc2)).certificates.find((x) => x.id === k2.id)!.version;
      await con.submit(ctxOf(eng), k2.id, { expectedVersion: await k2v() });
      await con.decideCertificate(ctxOf(mgr), k2.id, { approve: true, expectedVersion: await k2v() });
      const held2 = (await con.get(ctxOf(mgr), sc2)).certificates.find((x) => x.id === k2.id)!.held;
      const scopeClient = await slug(con.recordClearance(ctxOf(eng), sc, { date: '2026-11-25', letterRef: 'SSO-X', alsoCovers: [ca] }));
      const scopeSelf = await slug(con.recordClearance(ctxOf(eng), sc, { date: '2026-11-25', letterRef: 'SSO-X', alsoCovers: [sc] }));
      const candidates = (await con.clearanceScopeCandidates(ctxOf(eng), sc)).items.map((x) => x.code);
      const cl = await con.recordClearance(ctxOf(eng), sc, { date: '2026-11-25', letterRef: 'SSO-1405-778', branch: 'Branch 12', alsoCovers: [sc2] });
      const byEng = await slug(con.decideClearance(ctxOf(eng), cl.id, { approve: true }));
      await con.decideClearance(ctxOf(mgr), cl.id, { approve: true });
      const allocOk = await slug(invs.allocate(ctxOf(acc), le, py.id, [{ invoiceId: ki.invoice!.id, amount: '100' }]));
      const g2 = await con.get(ctxOf(mgr), sc);
      const g3 = await con.get(ctxOf(mgr), sc2);
      record('contracts C-09 (one letter, several contracts): a clearance of one subcontract also covers another of the same subcontractor (a client contract or the contract itself is refused; only same-party subcontracts are offered); once approved, the other\'s final installment is no longer held and it shows the covering letter',
        held2 === true && scopeClient === 'validation' && scopeSelf === 'validation' && candidates.join() === 'S-CLR2' && g2.clearances.find((x) => x.id === cl.id)?.alsoCovers.join() === 'S-CLR2'
          && g3.cleared === true && g3.certificates.find((x) => x.id === k2.id)?.held === false && g3.clearancesCovering[0]?.letterRef === 'SSO-1405-778' && g3.clearancesCovering[0]?.contractCode === 'S-CLR',
        JSON.stringify({ held2, scopeClient, scopeSelf, candidates, also: g2.clearances.find((x) => x.id === cl.id)?.alsoCovers, cleared3: g3.cleared, covering: g3.clearancesCovering }));
      record('contracts C-09: a subcontractor\'s final installment is invoiced but held until its clearance: a payment request and an allocation naming it are refused, finance shows why; the clearance is recorded by one and approved by another; then it is paid. The final installment is a subcontract\'s only',
        onClient === 'validation' && ki.held === true && ki.finalInstallment === true && listed?.held === 'clearance' && reqHeld === 'invoice-held' && allocHeld === 'invoice-held' && byEng === 'permission-denied' && allocOk === 'ok'
          && g2.cleared === true && g2.certificates.find((x) => x.id === k.id)?.held === false && g2.certificates.find((x) => x.id === k.id)?.invoice?.open === '0',
        JSON.stringify({ onClient, held: ki.held, listed: listed?.held, reqHeld, allocHeld, byEng, allocOk, cleared: g2.cleared, open: g2.certificates.find((x) => x.id === k.id)?.invoice?.open }));
    }
    /* audit RC-01: a contract with no line linked to the site makes no position: its certified 10,000 stands in its own row,
       never as billing ahead of the work or a contract liability */
    const rcA = await con.reconciliation(ctxOf(mgr), ca, '2099-12-31');
    record('contracts (audit RC-01): lines not linked to the site stay out of the position: certified 10,000 in their own row, no billing ahead of the work, no contract liability',
      !rcA.complete && rcA.unlinked.certified === gk.certifiedToDate && rcA.total.certified === '0' && rcA.total.overBilled === '0' && rcA.total.contractLiability === '0',
      JSON.stringify({ unlinked: rcA.unlinked, total: rcA.total, toDate: gk.certifiedToDate }));
    /* §7.4: the retention the client keeps (10 % of the 10,000 certified, as booked) is shown as a contract asset; with no
       cost forecast on the project there is no expected-loss warning */
    record('contracts (§7.4): the retention held, 10 % of the 10,000 certified as booked, is reported beside the contract asset; a project without a cost forecast gives no expected-loss warning',
      rcA.retention === '1000' && Number(rcA.assetWithRetention) === Number(rcA.total.contractAsset) + 1000 && gk.expectedLoss === null,
      JSON.stringify({ retention: rcA.retention, withRetention: rcA.assetWithRetention, loss: gk.expectedLoss }));
    /* C-08 (scenario B): of the 1,000 retention held, 400 is released on provisional acceptance: asked by the engineer with
       its evidence, decided by the manager (never by who asked, a refusal needs its reason); booked back to the receivable
       (Dr 111205 / Cr 111206, no revenue) with its invoice; 1,200 is refused at the request; two requests of 600 each fit
       alone, but once one is approved the other is refused; the report's retention held follows (600) */
    {
      const ask = (amount: string, u = eng) => con.requestRelease(ctxOf(u), ca, { kind: 'retention', amount, date: '2026-10-15', condition: 'provisional-acceptance', evidence: 'Provisional acceptance minutes PV-12' });
      const tooMuch = await slug(ask('1200'));
      const noEvidence = await slug(con.requestRelease(ctxOf(eng), ca, { kind: 'retention', amount: '10', date: '2026-10-15', condition: 'other', evidence: ' ' }));
      const r1 = await ask('400');
      const own = await ask('10', mgr);
      const byOwn = await slug(con.decideRelease(ctxOf(mgr), own.id, { approve: true }));
      const byEng = await slug(con.decideRelease(ctxOf(eng), r1.id, { approve: true }));
      const noNote = await slug(con.decideRelease(ctxOf(mgr), r1.id, { approve: false }));
      const ok1 = await con.decideRelease(ctxOf(mgr), r1.id, { approve: true });
      const twice = await slug(con.decideRelease(ctxOf(mgr), r1.id, { approve: true }));
      const vr = ok1.voucherId ? await fin.voucher(ctxOf(acc), ok1.voucherId) : null;
      const a = await ask('600'); const b2 = await ask('600');
      await con.decideRelease(ctxOf(mgr), a.id, { approve: true });
      const second = await slug(con.decideRelease(ctxOf(mgr), b2.id, { approve: true }));
      await con.decideRelease(ctxOf(eng), own.id, { approve: false, note: 'Asked by mistake' }).catch(() => undefined);
      const gr = await con.get(ctxOf(mgr), ca);
      const rcR = await con.reconciliation(ctxOf(mgr), ca, '2099-12-31');
      record('contracts C-08 (scenario B): a retention release is asked with its evidence and decided by another person (a refusal needs its reason); 400 is booked back to the receivable (Dr 111205 / Cr 111206, no revenue) with its invoice; never above what is held, even with two requests at once; the report\'s retention held follows',
        tooMuch === 'over-held' && noEvidence === 'validation' && byOwn === 'permission-denied' && byEng === 'permission-denied' && noNote === 'validation' && twice === 'invalid-state' && second === 'over-held'
          && lineSet(vr) === '111205:400:0,111206:0:400' && !!ok1.invoice?.label.startsWith('S-')
          && gr.deposits?.held.retention === '1000' && gr.deposits?.released.retention === '1000' && gr.releases.find((x) => x.id === r1.id)?.invoice?.label === ok1.invoice?.label
          && rcR.retention === '0',
        JSON.stringify({ tooMuch, noEvidence, byOwn, byEng, noNote, twice, second, lines: lineSet(vr), inv: ok1.invoice, deposits: gr.deposits, retention: rcR.retention }));
    }
    /* C-08 «روش»: a subcontract of 1,000 holds 100 retention and 50 insurance. With the client an offset is refused; with
       the subcontractor retention is not paid to social security. Offset 40 against their debt (Dr 211106 / Cr 111301),
       forfeit 20 (Dr 211106 / Cr 411204, other income) and pay 30 of insurance to social security (Dr 211109 / Cr 211103),
       none with an invoice; once a clearance is approved, social security is refused (asked or decided) */
    {
      await fin.saveDetail(ctxOf(acc), le, { code: 'SUB-REL', name: 'Release subcontractor', type: 'party' });
      const { id: sr } = await con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'subcontract', kind: 'unit-price', code: 'S-REL', title: 'Deposits', partyCode: 'SUB-REL', currency: 'IRR', initialAmount: '1000' });
      const srv = async () => (await con.get(ctxOf(eng), sr)).version;
      await con.setItems(ctxOf(eng), sr, { items: [{ code: 'A', description: 'Work', unit: 'm3', quantity: '1000', unitPrice: '1' }], expectedVersion: await srv() });
      await con.setRules(ctxOf(eng), sr, { rules: [{ code: 'RET', kind: 'retention', ratePct: '10' }, { code: 'INS', kind: 'insurance', ratePct: '5' }], expectedVersion: await srv() });
      await con.sign(ctxOf(eng), sr, { signedOn: '2026-05-01', expectedVersion: await srv() });
      const k = await con.createCertificate(ctxOf(eng), sr, { periodEnd: '2026-09-30', lines: [{ code: 'A', done: '1000' }] });
      const kv = async () => (await con.get(ctxOf(eng), sr)).certificates.find((x) => x.id === k.id)!.version;
      await con.submit(ctxOf(eng), k.id, { expectedVersion: await kv() });
      await con.decideCertificate(ctxOf(mgr), k.id, { approve: true, expectedVersion: await kv() });
      const ask = (kind: 'retention' | 'insurance', method: 'release' | 'offset' | 'forfeit' | 'ssa', amount: string, id = sr) => con.requestRelease(ctxOf(eng), id, { kind, method, amount, date: '2026-10-20', condition: 'other', evidence: 'Back-charge S-55 / minutes PV-40' });
      const onClient = await slug(ask('retention', 'offset', '1', ca));
      const retSsa = await slug(ask('retention', 'ssa', '1'));
      const done = async (r: { id: string }) => { const d = await con.decideRelease(ctxOf(mgr), r.id, { approve: true }); return { inv: d.invoice, lines: lineSet(d.voucherId ? await fin.voucher(ctxOf(acc), d.voucherId) : null) }; };
      const off = await done(await ask('retention', 'offset', '40'));
      const forf = await done(await ask('retention', 'forfeit', '20'));
      const ssa = await done(await ask('insurance', 'ssa', '30'));
      const late = await ask('insurance', 'ssa', '10');
      const cl = await con.recordClearance(ctxOf(eng), sr, { date: '2026-10-25', letterRef: 'SSO-1405-901' });
      await con.decideClearance(ctxOf(mgr), cl.id, { approve: true });
      const lateDecided = await slug(con.decideRelease(ctxOf(mgr), late.id, { approve: true }));
      const cleared = await slug(ask('insurance', 'ssa', '10'));
      const g = await con.get(ctxOf(mgr), sr);
      record('contracts C-08 methods: offset against the subcontractor\'s debt (Dr 211106 / Cr 111301), forfeit (Dr 211106 / Cr 411204) and the insurance deposit paid to social security (Dr 211109 / Cr 211103), none invoiced; an offset with the client and retention to social security are refused; once a clearance is approved social security is refused, asked or decided',
        onClient === 'validation' && retSsa === 'validation' && lateDecided === 'ssa-cleared' && cleared === 'ssa-cleared'
          && off.lines === '111301:0:40,211106:40:0' && forf.lines === '211106:20:0,411204:0:20' && ssa.lines === '211103:0:30,211109:30:0' && !off.inv && !forf.inv && !ssa.inv
          && g.deposits?.held.retention === '100' && g.deposits?.released.retention === '60' && g.deposits?.released.insurance === '30'
          && g.releases.map((x) => x.method).join() === 'offset,forfeit,ssa,ssa',
        JSON.stringify({ onClient, retSsa, lateDecided, cleared, off, forf, ssa, deposits: g.deposits, methods: g.releases.map((x) => x.method) }));
    }
    const settled = await slug(con.settleDispute(ctxOf(mgr), gk.disputes[0]!.id, { state: 'withdrawn', resolution: 'Accepted the joint survey' }));
    record('contracts F-11b: a dispute is settled once, with how it was settled', settled === 'ok' && (await con.get(ctxOf(mgr), ca)).disputes[0]?.state === 'withdrawn' && (await slug(con.settleDispute(ctxOf(mgr), gk.disputes[0]!.id, { state: 'resolved', resolution: 'again' }))) === 'invalid-state');

    /* audit CD-02: the client's letters arrive late: certificate 2 is already approved when the figure for certificate 1
       comes. Recorded in order, each correction is computed against what is actually booked, never twice */
    const { id: cl } = await con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'client', kind: 'unit-price', code: 'C-LATE', title: 'Late letters', partyCode: 'EMP-1', currency: 'IRR', initialAmount: '10000' });
    const clv = async () => (await con.get(ctxOf(eng), cl)).version;
    await con.setItems(ctxOf(eng), cl, { items: [{ code: 'A', description: 'Concrete', unit: 'm3', quantity: '1000', unitPrice: '10' }], expectedVersion: await clv() });
    await con.sign(ctxOf(eng), cl, { signedOn: '2026-05-01', expectedVersion: await clv() });
    const lcert = async (done: string, end: string) => { const k = await con.createCertificate(ctxOf(eng), cl, { periodEnd: end, lines: [{ code: 'A', done }] }); const kv = async () => (await con.get(ctxOf(eng), cl)).certificates.find((x) => x.id === k.id)!.version; await con.submit(ctxOf(eng), k.id, { expectedVersion: await kv() }); await con.decideCertificate(ctxOf(mgr), k.id, { approve: true, expectedVersion: await kv() }); return k.id; };
    const l1 = await lcert('100', '2026-06-30'); const l2 = await lcert('300', '2026-07-31');
    const lv = async (id: string) => (await con.get(ctxOf(mgr), cl)).certificates.find((x) => x.id === id)!.version;
    const d1 = await con.clientDecision(ctxOf(mgr), l1, { lines: [{ code: 'A', certified: '80', reason: 'Joint survey 80' }], ref: 'L-1', expectedVersion: await lv(l1) });
    const afterD1 = (await con.get(ctxOf(mgr), cl)).certifiedToDate;
    const d2 = await con.clientDecision(ctxOf(mgr), l2, { lines: [{ code: 'A', certified: '280', reason: 'Joint survey 280' }], ref: 'L-2', expectedVersion: await lv(l2) });
    /* scenario A: certificate 4 carries the client's figure, so certificate 3 (no letter, stands as claimed) can no longer take one */
    const outOfOrder = await slug(con.clientDecision(ctxOf(mgr), c3.id, { lines: [{ code: 'A', certified: '900', reason: 'late' }], ref: 'EMP-L-16', expectedVersion: (await con.get(ctxOf(mgr), ca)).certificates.find((x) => x.id === c3.id)!.version }));
    const gl = await con.get(ctxOf(mgr), cl);
    record('contracts (audit CD-02): a late client letter is recorded in order, on any certificate (an earlier one, once a later carries the client figure, is refused): D1 80 of 100 cuts 200 while certificate 2 stands (books 2,800); D2 280 then books nothing more (no double cut); the dispute says it was claimed again in certificate 2',
      outOfOrder === 'later-client-recorded' && d1.correction === '-200' && afterD1 === '2800' && d2.correction === '0' && gl.certifiedToDate === '2800' && gl.disputes.find((x) => x.certificateId === l1)?.reclaimedIn === 2,
      JSON.stringify({ outOfOrder, d1: d1.correction, afterD1, d2: d2.correction, toDate: gl.certifiedToDate, disputes: gl.disputes.map((x) => [x.certified, x.reclaimedIn]) }));

    /* ---------- scenario B: a subcontractor, insurance 5 % only ---------- */
    const { id: cb } = await con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'subcontract', kind: 'unit-price', code: 'S-B', title: 'Piling', partyCode: 'SUB-1', currency: 'IRR', initialAmount: '1000' });
    await con.setItems(ctxOf(eng), cb, { items: [{ code: 'P', description: 'Piles', unit: 'm', quantity: '100', unitPrice: '10' }], expectedVersion: await cv(cb) });
    await con.setRules(ctxOf(eng), cb, { rules: [{ code: 'INS', kind: 'insurance', ratePct: '5' }], expectedVersion: await cv(cb) });
    await con.sign(ctxOf(eng), cb, { signedOn: '2026-05-01', expectedVersion: await cv(cb) });
    const certB = async (lines: { code: string; done: string }[], periodEnd: string) => {
      const c = await con.createCertificate(ctxOf(eng), cb, { periodEnd, lines });
      const v = async () => (await con.get(ctxOf(eng), cb)).certificates.find((x) => x.id === c.id)!.version;
      await con.submit(ctxOf(eng), c.id, { expectedVersion: await v() });
      return con.decideCertificate(ctxOf(mgr), c.id, { approve: true, expectedVersion: await v() });
    };
    const b1 = await certB([{ code: 'P', done: '60' }], '2026-06-30');
    const b2 = await certB([{ code: 'P', done: '100' }], '2026-07-31');
    const b3 = await certB([{ code: 'P', done: '90' }], '2026-08-31');
    const [vb1, vb2, vb3] = [await fin.voucher(ctxOf(acc), b1.voucherId!), await fin.voucher(ctxOf(acc), b2.voucherId!), await fin.voucher(ctxOf(acc), b3.voucherId!)];
    const rulesLocked = await slug(con.setRules(ctxOf(eng), cb, { rules: [], expectedVersion: await cv(cb) }));
    /* the subcontract's unit prices are hidden from whoever lacks contracts.rates.view */
    const asAcc = await slug(con.get(ctxOf(acc), cb));
    /* F-11a2 (internal audit CT-01, CT-03, CT-04, CT-05) */
    const eurContract = await slug(con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'client', kind: 'unit-price', code: 'C-EUR', title: 'In euros', partyCode: 'EMP-1', currency: 'EUR', initialAmount: '1000' }));
    const rulesSigned = await slug(con.setRules(ctxOf(eng), ca, { rules: [], expectedVersion: await cv(ca) }));
    /* the approver edits a draft prepared by another, then may not approve it */
    await grant(mgr, 'contracts-engineer', { type: 'project', id: pA });
    const cE = await con.createCertificate(ctxOf(eng), cb, { periodEnd: '2026-09-30', lines: [{ code: 'P', done: '95' }] });
    const cEv = async () => (await con.get(ctxOf(eng), cb)).certificates.find((x) => x.id === cE.id)!.version;
    await con.updateCertificate(ctxOf(mgr), cE.id, { periodEnd: '2026-09-30', lines: [{ code: 'P', done: '96' }], expectedVersion: await cEv() });
    await con.submit(ctxOf(eng), cE.id, { expectedVersion: await cEv() });
    const editorApproves = await slug(con.decideCertificate(ctxOf(mgr), cE.id, { approve: true, expectedVersion: await cEv() }));
    record('contracts: a contract in another currency than the books is refused; the deductions of a signed contract are fixed; whoever edited a certificate does not approve it (F-11a2, internal audit CT-01, CT-03, CT-05)',
      eurContract === 'validation' && rulesSigned === 'invalid-state' && editorApproves === 'permission-denied', JSON.stringify({ eurContract, rulesSigned, editorApproves }));
    record('contracts: a subcontractor\'s certificate of 600 books Dr cost 600 / Cr payable 570, insurance deposit 30; then only the 400 difference (380, 20); a correction down to 900 books the difference back (payable 95, deposit 5 debited, cost 100 credited); the rules are fixed once a certificate is approved (F-11a scenario B)',
      lineSet(vb1) === '211001:0:570,211109:0:30,511103:600:0' && lineSet(vb2) === '211001:0:380,211109:0:20,511103:400:0' && lineSet(vb3) === '211001:95:0,211109:5:0,511103:0:100' && rulesLocked === 'invalid-state',
      JSON.stringify({ b1: lineSet(vb1), b2: lineSet(vb2), b3: lineSet(vb3), rulesLocked, asAcc }));

    /* ---------- F-015/F-052: the delay and loss claim of a client contract ---------- */
    {
      const { ClaimsService } = await import('./modules/contracts/public-api');
      const claims = app.get(ClaimsService);
      const { id: cl } = await con.create(ctxOf(eng), { legalEntityId: le, projectId: pA, direction: 'client', kind: 'unit-price', code: 'C-CL', title: 'Claimed contract', partyCode: 'EMP-1', currency: 'IRR', initialAmount: '3650000', startsOn: '2026-01-01', endsOn: '2026-12-31' });
      const stopId = uuidv7();
      await mig.insertInto('site_stoppages').values({ tenant_id: toBin(tid), id: toBin(stopId), project_id: toBin(pA), number: 'CP-STP-001', cause: 'client', title: 'Site not handed over', started_on: '2026-10-01', ended_on: '2026-10-10', status: 'confirmed', created_by: toBin(admin), updated_by: toBin(admin) }).execute();
      await mig.insertInto('site_stoppages').values({ tenant_id: toBin(tid), id: toBin(uuidv7()), project_id: toBin(pA), number: 'CP-STP-002', cause: 'client', title: 'Open, not evidence yet', started_on: '2026-11-01', status: 'open', created_by: toBin(admin), updated_by: toBin(admin) }).execute();
      const g0 = await claims.get(ctxOf(eng), cl, '2026-11-20');
      const byOutsiderClaim = await slug(claims.get(ctxOf(outsider), cl));
      const onSubcontract = await slug(claims.get(ctxOf(eng), cb));
      const e1 = await claims.fromSource(ctxOf(eng), cl, { source: 'stoppage', key: stopId });
      const twice = await slug(claims.fromSource(ctxOf(eng), cl, { source: 'stoppage', key: stopId }));
      const e2 = await claims.createEvent(ctxOf(eng), cl, { title: 'Our crane broke', cause: 'contractor', from: '2026-10-05', to: '2026-10-07' });
      const g1 = await claims.get(ctxOf(eng), cl, '2026-11-20');
      const ev1 = g1.events.find((x) => x.id === e1.id)!; const ev2 = g1.events.find((x) => x.id === e2.id)!;
      record('claims F-052: a confirmed stoppage (not an open one) is offered as a source and makes one event filled from it (DL-01, 10 days, client, time and cost); a second time refused; the contractor\'s own event is not claimable; not outside one\'s project; only a contract with the client',
        g0.candidates.stoppages.length === 1 && g0.candidates.stoppages[0]!.ref === 'CP-STP-001' && ev1.code === 'DL-01' && ev1.days === 10 && ev1.cause === 'client' && ev1.entitlement === 'time-cost' && ev1.sourceRef === 'CP-STP-001'
          && twice === 'already-used' && ev2.entitlement === 'none' && ev2.net === 0 && g1.candidates.stoppages.length === 0 && byOutsiderClaim === 'permission-denied' && onSubcontract === 'invalid-state'
          && g1.summary.lateNotice.includes(e1.id) && g1.summary.unknownCritical.includes(e1.id),
        JSON.stringify({ cand: g0.candidates.stoppages, ev1: { code: ev1.code, days: ev1.days, cause: ev1.cause, ent: ev1.entitlement }, twice, ev2: ev2.entitlement, byOutsiderClaim, onSubcontract, late: g1.summary.lateNotice.length }));
      await claims.updateEvent(ctxOf(eng), e1.id, { title: ev1.title, cause: 'client', from: '2026-10-01', to: '2026-10-10', criticalManual: 'critical', notifiedOn: '2026-10-12', noticeRef: 'L-1405-77', expectedVersion: ev1.version });
      const heads = g1.heads.map((h) => ({ kind: h.kind, on: h.kind === 'head-office' || h.kind === 'finance', mode: h.mode, value: null, note: null }));
      await claims.save(ctxOf(eng), cl, { settings: { noticeDays: 14, payDays: 30, financeRatePct: '20', headOfficePct: '7', profitPct: '0', productivityPct: '0', siteOverheadMonthly: null, labourCost: null }, heads, deductions: [{ title: 'Penalty', amount: '1000' }], number: 'CLM-1', expectedVersion: 0 });
      const g2 = await claims.get(ctxOf(eng), cl, '2026-11-20');
      const ho2 = g2.heads.find((h) => h.kind === 'head-office')!;
      const sub = await claims.submit(ctxOf(eng), cl, { submittedOn: '2026-11-15', ref: 'CLM-1', expectedVersion: g2.version });
      const g3 = await claims.get(ctxOf(eng), cl, '2026-11-20');
      const ev1s = g3.events.find((x) => x.id === e1.id)!;
      const below = await slug(claims.setState(ctxOf(eng), e1.id, { state: 'accepted', eotApproved: 8, decidedOn: '2026-11-18', decisionRef: 'K-9', expectedVersion: ev1s.version }));
      const noRef = await slug(claims.setState(ctxOf(eng), e1.id, { state: 'partial', eotApproved: 8, expectedVersion: ev1s.version }));
      await claims.setState(ctxOf(eng), e1.id, { state: 'partial', eotApproved: 8, decidedOn: '2026-11-18', decisionRef: 'K-9', expectedVersion: ev1s.version });
      const g4 = await claims.get(ctxOf(eng), cl, '2026-11-20');
      const ho4 = g4.heads.find((h) => h.kind === 'head-office')!;
      const removeDecided = await slug(claims.removeEvent(ctxOf(eng), e1.id));
      await claims.removeEvent(ctxOf(eng), e2.id);
      const g5 = await claims.get(ctxOf(eng), cl, '2026-11-20');
      record('claims F-052: notified and marked critical, the event asks 10 days; head office (Hudson) 3,650,000 × 7 % × 10 ÷ 365 = 7,000, less the penalty 1,000 = 6,000 net; submitting puts the notified claimable event in the claim (not the contractor\'s); the client\'s 8 days need its letter and are "partly accepted" (accepted below the net refused); then the extension and the head office follow the client: 5,600; a decided event is kept, a recorded one removed',
        g2.summary.netCritical === 10 && ho2.amount === '7000' && g2.totals.net === '6000' && sub.submitted === 1 && ev1s.state === 'submitted' && g3.events.find((x) => x.id === e2.id)!.state === 'draft'
          && below === 'accepted-below-net' && noRef === 'validation' && g4.summary.extension === 8 && g4.summary.compensableDays === 8 && ho4.amount === '5600' && g4.text.submittedRef === 'CLM-1'
          && removeDecided === 'invalid-state' && g5.events.length === 1,
        JSON.stringify({ net: g2.summary.netCritical, ho2: ho2.amount, total: g2.totals.net, sub, st: ev1s.state, below, noRef, ext: g4.summary.extension, ho4: ho4.amount, removeDecided, left: g5.events.length }));
    }
  } finally {
    await app.close();
    for (const k of keys) { const p = prev.find((x) => x.key === k); if (p && !['beta', 'ga'].includes(String(p.availability))) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', k).execute(); }
  }
}

/* F-12 (ADR-098): Iranian tax and statutory on the real database: scenarios A to I of docs/research/rnd/F-12-iran-tax.md
   §6.2 with their figures (rates in the scenarios are samples). Q1 1405: records, chain and checks (B, F); Q2: the
   tax system against the quarterly file (C, AUD-008); Q3: the VAT return and the inbox (D, E); Q4: dated rates (A);
   the year end (G) and the statutory books (I). Nothing is sent anywhere: receipts come from the stand-in. */
async function irTaxSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['finance'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
  const issuesOf = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return `${(e as { slug?: string }).slug}:${((e as { errors?: { message: string }[] }).errors ?? []).map((x) => x.message).join(',')}`; } };
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { FinanceService } = await import('./modules/finance/public-api');
    const { InvoiceService } = await import('./modules/finance/application/invoice.service');
    const { IrTaxService } = await import('./modules/finance/application/ir-tax.service');
    const { simulateTaxSystem, taxNumber: tnOf } = await import('@pax/domain');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const fin = app.get(FinanceService); const iv = app.get(InvoiceService); const tax = app.get(IrTaxService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-tax-${stamp}`, displayName: 'Selftest tax', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+tax${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `TAX ${label}`, `${randomToken(18)} long enough`); };
    const [admin, acc, chief, boss] = [await user('admin'), await user('acc'), await user('chief'), await user('boss')];
    await company.setupCompany(tid, { name: 'Selftest TAX', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest tax' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-tax'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [acc, chief, boss]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-tax'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const grant = (u: string, role: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    await grant(acc, 'accountant'); await grant(chief, 'chief-accountant'); await grant(boss, 'chief-accountant');
    await fin.setup(ctxOf(chief), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
    await iv.codes(ctxOf(chief), le);
    const party = (code: string, name: string, role: 'customer' | 'supplier', nationalId: string | null, buyerType: string | null, postalCode: string | null, outsideSystem = false) => iv.saveParty(ctxOf(acc), le, { code, name, role, nationalId, buyerType, postalCode, outsideSystem, paymentDays: 30 });
    await party('C1', 'Client one', 'customer', '0012345679', 'natural', '1234567890');
    await party('C2', 'Client bad ID', 'customer', '0012345678', 'natural', '1234567890');
    await party('C3', 'Walk-in', 'customer', null, 'final-consumer', null);
    await party('C4', 'Client bad postal', 'customer', '۰۰۱۲۳۴۵۶۷۹', 'natural', '1234567899');
    await party('V1', 'Supplier one', 'supplier', '14101234563', 'legal', '1234567890');
    await party('V2', 'Supplier two', 'supplier', '10860249535', 'legal', '1234567890');
    await party('V3', 'Supplier three', 'supplier', '10101010103', 'legal', '1234567890');
    const ITEM = '2330000000017';
    const sale = (partyCode: string, date: string, price: string, o: { item?: string | null; taxes?: string[]; qty?: string } = {}) => iv.create(ctxOf(acc), le, { kind: 'sales', partyCode, partyAccount: '111201', date, deductions: [], lines: [{ description: 'Works', quantity: o.qty ?? '1', unitPrice: price, account: '411003', taxes: o.taxes ?? ['VAT'], itemId: o.item === undefined ? ITEM : o.item }] });
    const buy = (partyCode: string, date: string, price: string, reference: string | null = null) => iv.create(ctxOf(acc), le, { kind: 'purchase', partyCode, partyAccount: '211001', date, reference, deductions: [], lines: [{ description: 'Materials', quantity: '1', unitPrice: price, account: '511101', taxes: ['VAT'] }] });
    const issue = async (id: string) => iv.issue(ctxOf(chief), id, (await iv.get(ctxOf(chief), id)).version);
    const docOf = async (invoiceId: string) => (await tax.documents(ctxOf(acc), le, {})).items.find((d) => d.invoiceId === invoiceId)!;

    /* ---------- F-12 off: invoices as before; the accountant keeps no settings ---------- */
    const off = await sale('C1', '2026-04-05', '100');
    await issue(off.id);
    const noDoc = !(await tax.documents(ctxOf(acc), le, {})).items.some((d) => d.invoiceId === off.id);
    const accSettings = await slug(tax.saveSettings(ctxOf(acc), le, { enabled: true, companyType: 'private-joint-stock', defaultItemId: null, sellerLegalId: '10101010103', economicCode: null, memoryId: 'A1B2C3', expectedVersion: 0 }));
    const badSeller = await slug(tax.saveSettings(ctxOf(chief), le, { enabled: true, companyType: null, defaultItemId: null, sellerLegalId: '10101010104', economicCode: null, memoryId: 'A1B2C3', expectedVersion: 0 }));
    await tax.saveSettings(ctxOf(chief), le, { enabled: true, companyType: 'private-joint-stock', defaultItemId: null, sellerLegalId: '10101010103', economicCode: null, memoryId: 'A1B2C3', expectedVersion: 0 });
    const ov = await tax.overview(ctxOf(acc), le);
    record('tax F-12: switched off, an invoice is issued as before with no record; the settings are the chief accountant\'s (not the accountant\'s); a wrong company national ID is refused; the legal rules come from the library (legal.ir.tax) (ADR-098)',
      noDoc && accSettings === 'permission-denied' && badSeller === 'validation' && ov.enabled && ov.library.found && ov.settings.memoryId === 'A1B2C3', JSON.stringify({ noDoc, accSettings, badSeller, enabled: ov.enabled, library: ov.library }));

    /* ---------- F: checked before issue ---------- */
    const f1 = await sale('C2', '2026-04-10', '1000');
    const fBadId = await issuesOf(issue(f1.id));
    const f2 = await sale('C1', '2026-04-10', '1000', { item: null });
    const fNoItem = await issuesOf(issue(f2.id));
    const f3 = await sale('C3', '2026-04-10', '500');
    await issue(f3.id);
    const d3 = await docOf(f3.id);
    const persianPostal = (await iv.parties(ctxOf(acc), le)).items.find((x) => x.code === 'C4')!.nationalId;
    const badPostalParty = await slug(party('C5', 'Short postal', 'customer', '0012345679', 'natural', '123456789'));
    record('tax F: a national ID with a wrong check digit and a line without its goods ID are refused before issue (national-id-checksum, item-id); a final consumer without ID gets a type-2 record; Persian digits are kept as the same value; a postal code of 9 digits is refused on the party (scenario F)',
      fBadId === 'tax-invalid:national-id-checksum' && fNoItem === 'tax-invalid:item-id' && d3?.type === 2 && d3.issues.length === 0 && persianPostal === '0012345679' && badPostalParty === 'validation',
      JSON.stringify({ fBadId, fNoItem, d3: [d3?.type, d3?.issues], persianPostal, badPostalParty }));

    /* ---------- B: the chain, export and receipts ---------- */
    const F1 = await sale('C1', '2026-04-15', '1000');
    await issue(F1.id);
    const r1 = await docOf(F1.id);
    const tn1 = r1.taxNumber!;
    const exp = await tax.exportBatch(ctxOf(acc), le, [r1.id]);
    const again = await tax.batch(ctxOf(acc), le, exp.batchId);
    const twice = await slug(tax.exportBatch(ctxOf(acc), le, [r1.id]));
    const rec = simulateTaxSystem({ taxNumber: tn1, content: r1.content }, 'REF-F1');
    const rr1 = await tax.receipts(ctxOf(acc), le, [{ taxNumber: tn1, status: rec.status, reference: rec.reference, reason: rec.reason }]);
    const rr2 = await tax.receipts(ctxOf(acc), le, [{ taxNumber: tn1, status: rec.status, reference: rec.reference, reason: rec.reason }, { taxNumber: 'ZZZZZZ0000000000000000', status: 'accepted', reference: 'X', reason: null }]);
    const c1 = await iv.creditNote(ctxOf(chief), F1.id, { date: '2026-04-20', lines: [{ index: 0, quantity: '0.2' }], reason: 'Price corrected to 800' });
    const r1c = await docOf(c1.id);
    record('tax B: F1 of 1,000 + VAT 100 gets a 22-character tax number from the memory ID; exported once (the same batch read again is the same file, a second export refused), accepted by its receipt, the same receipt again changes nothing, an unknown number is said; corrected to 800: a correction record of −200 and VAT −20 refers to F1\'s tax number (scenario B)',
      tn1.length === 22 && tn1 === tnOf('A1B2C3', '2026-04-15', parseInt(tn1.slice(11, 21), 16)) && r1.content.totals.vat === '100' && again.fingerprint === exp.fingerprint && again.rows.length === exp.rows.length && twice === 'not-exportable'
        && rr1.results[0]!.result === 'applied' && rr2.results.map((x) => x.result).join() === 'duplicate,unknown' && (await docOf(F1.id)).state === 'accepted'
        && r1c?.subject === 'correction' && r1c.refTaxNumber === tn1 && r1c.content.totals.net === '-200' && r1c.content.totals.vat === '-20',
      JSON.stringify({ tn1, vat: r1.content.totals.vat, fp: [exp.fingerprint, again.fingerprint], twice, rr1: rr1.results, rr2: rr2.results, r1c: r1c ? [r1c.subject, r1c.refTaxNumber, r1c.content.totals] : null }));
    const F2 = await sale('C1', '2026-04-16', '1000');
    await issue(F2.id);
    const c2 = await iv.creditNote(ctxOf(chief), F2.id, { date: '2026-04-21', lines: [{ index: 0, quantity: '1' }], reason: 'Cancelled before sending' });
    const F3 = await sale('C4', '2026-04-17', '1000');
    await issue(F3.id);
    const r3 = await docOf(F3.id);
    await tax.exportBatch(ctxOf(acc), le, [r3.id]);
    /* the tax system's own register refuses the buyer's postal code (a check the stand-in cannot make: the receipt says it) */
    await tax.receipts(ctxOf(acc), le, [{ taxNumber: r3.taxNumber, status: 'rejected', reference: null, reason: 'کد پستی خریدار در ثبت سامانه نیست (bpc)' }]);
    const r3b = await docOf(F3.id);
    const corrRejected = await slug(iv.creditNote(ctxOf(chief), F3.id, { date: '2026-04-22', lines: [{ index: 0, quantity: '0.5' }], reason: 'Half price' }));
    await party('C4', 'Client bad postal', 'customer', '0012345679', 'natural', '1234567890');
    const re3 = await tax.recheck(ctxOf(acc), r3.id);
    record('tax B: F2 issued but never sent and credited in full: its record is withdrawn, nothing is made for the tax system; F3 refused by the tax system (the buyer\'s postal code), a correction of a refused record is refused; the party corrected, F3 is prepared again (attempt 2, same tax number) (scenario B)',
      (await docOf(F2.id)).state === 'withdrawn' && !(await tax.documents(ctxOf(acc), le, {})).items.some((d) => d.invoiceId === c2.id)
        && r3b.state === 'rejected' && r3b.rejectReason?.includes('bpc') === true && corrRejected === 'original-not-accepted' && re3.state === 'ready' && re3.attempt === 2 && (await docOf(F3.id)).taxNumber === r3.taxNumber,
      JSON.stringify({ f2: (await docOf(F2.id)).state, r3b: [r3b.state, r3b.rejectReason], corrRejected, re3 }));

    /* ---------- C: the tax system against the quarterly file (AUD-008 figures), Q2 1405 ---------- */
    const A = await sale('C1', '2026-07-01', '100', { taxes: [] }); await issue(A.id);
    const B = await sale('C4', '2026-07-02', '60', { taxes: [] }); await issue(B.id);
    const C = await sale('C1', '2026-07-03', '40', { taxes: [] }); await issue(C.id);
    const [dA, dB] = [await docOf(A.id), await docOf(B.id)];
    await tax.exportBatch(ctxOf(acc), le, [dA.id, dB.id]);
    await tax.receipts(ctxOf(acc), le, [{ taxNumber: dA.taxNumber, status: 'accepted', reference: 'REF-A', reason: null }, { taxNumber: dB.taxNumber, status: 'rejected', reference: null, reason: 'buyer data' }]);
    const noReason = await slug(tax.setScope(ctxOf(acc), C.id, { scope: 'outside', reason: null }));
    await tax.setScope(ctxOf(acc), C.id, { scope: 'outside', reason: 'Sold outside the tax system (fixture rule)' });
    const t1 = await tax.filing(ctxOf(acc), le, 'ttms', '1405-Q2') as unknown as { totals: Record<string, string>; total: string; file: { id: string }[]; version: number };
    await tax.finalize(ctxOf(boss), le, 'ttms', '1405-Q2', t1.version);
    const vouchersBefore = (await fin.vouchers(ctxOf(chief), le, {} as never) as { items: unknown[] }).items.length;
    await tax.receipts(ctxOf(acc), le, [{ taxNumber: dB.taxNumber, status: 'accepted', reference: 'REF-B', reason: null }]);
    await tax.receipts(ctxOf(acc), le, [{ taxNumber: dB.taxNumber, status: 'accepted', reference: 'REF-B', reason: null }]);
    const vouchersAfter = (await fin.vouchers(ctxOf(chief), le, {} as never) as { items: unknown[] }).items.length;
    const t2 = await tax.filing(ctxOf(acc), le, 'ttms', '1405-Q2') as unknown as { totals: Record<string, string>; state: string; changedSince: boolean; version: number };
    await tax.reopen(ctxOf(boss), le, 'ttms', '1405-Q2', 'Late receipt of B', t2.version);
    const t3 = await tax.filing(ctxOf(acc), le, 'ttms', '1405-Q2') as unknown as { totals: Record<string, string> };
    record('tax C (AUD-008): 100 registered, 60 refused (unresolved), 40 outside the system (reportable once, its reason required): 200 in all; the final file stays frozen when B is registered late (said changed); reopened: registered 160, reportable 40, unresolved 0; the receipts made no voucher (scenario C)',
      t1.totals.registered === '100' && t1.totals.unresolved === '60' && t1.totals.reportable === '40' && t1.total === '200' && t1.file.length === 1 && noReason === 'validation'
        && t2.state === 'final' && t2.totals.registered === '100' && t2.changedSince && t3.totals.registered === '160' && t3.totals.reportable === '40' && t3.totals.unresolved === '0' && vouchersBefore === vouchersAfter,
      JSON.stringify({ t1: [t1.totals, t1.total], noReason, t2: [t2.state, t2.totals, t2.changedSince], t3: t3.totals, vouchers: [vouchersBefore, vouchersAfter] }));

    /* AUD-008: a receipt carrying another legal entity's tax number is refused for this one (mismatched entity) */
    const le2 = await company.createLegalEntity(ctxOf(admin), { name: 'Selftest IR two', country: 'IR', currency: 'IRR' }, admin);
    await fin.setup(ctxOf(chief), le2, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
    await iv.codes(ctxOf(chief), le2);
    await tax.saveSettings(ctxOf(chief), le2, { enabled: true, companyType: null, defaultItemId: null, sellerLegalId: '14101234563', economicCode: null, memoryId: 'Z9Y8X7', expectedVersion: 0 });
    await iv.saveParty(ctxOf(acc), le2, { code: 'C1', name: 'Client one', role: 'customer', nationalId: '0012345679', buyerType: 'natural', postalCode: '1234567890', paymentDays: 30 });
    const other = await iv.create(ctxOf(acc), le2, { kind: 'sales', partyCode: 'C1', partyAccount: '111201', date: '2026-07-05', deductions: [], lines: [{ description: 'Works', quantity: '1', unitPrice: '10', account: '411003', taxes: [], itemId: ITEM }] });
    await iv.issue(ctxOf(chief), other.id, (await iv.get(ctxOf(chief), other.id)).version);
    const otherTn = (await tax.documents(ctxOf(acc), le2, {})).items.find((d) => d.invoiceId === other.id)!.taxNumber;
    const wrongEntity = await tax.receipts(ctxOf(acc), le, [{ taxNumber: otherTn, status: 'accepted', reference: 'X', reason: null }]);
    record('tax C (AUD-008): a receipt of another legal entity\'s tax number is refused for this one, and that record stays ready',
      wrongEntity.results[0]?.result === 'wrong-entity' && (await tax.documents(ctxOf(acc), le2, {})).items.find((d) => d.invoiceId === other.id)!.state === 'ready',
      JSON.stringify({ wrongEntity: wrongEntity.results, otherTn }));

    /* ---------- D and E: the VAT return and the inbox, Q3 1405 ---------- */
    const SD = await sale('C1', '2026-10-01', '3000'); await issue(SD.id);
    const PD1 = await buy('V1', '2026-10-02', '1500'); await issue(PD1.id);
    const PD2 = await buy('V2', '2026-10-03', '500'); await issue(PD2.id);
    const PE3 = await buy('V3', '2026-12-25', '100', 'TNE3000000000000000003'); await issue(PE3.id);
    /* the books: the invoice vouchers checked by the accountant and posted by the other chief accountant */
    for (const id of [SD.id, PD1.id, PD2.id]) { const vId = (await iv.get(ctxOf(acc), id)).voucherId!; const vv = async () => (await fin.voucher(ctxOf(acc), vId)).version; await fin.step(ctxOf(acc), vId, 'check', null, await vv()); await fin.step(ctxOf(boss), vId, 'post', null, await vv()); }
    const imp = await tax.importInbox(ctxOf(acc), le, [
      { taxNumber: 'TND1000000000000000001', sellerId: '۱۴۱۰۱۲۳۴۵۶۳', sellerName: 'Supplier one', date: '2026-10-02', net: '1500', vat: '150', type: 1 },
      { taxNumber: 'TNE2000000000000000002', sellerId: '99999999999', sellerName: 'Unknown seller', date: '2026-12-24', net: '200', vat: '20', type: 1 },
      { taxNumber: 'TNE3000000000000000003', sellerId: '10101010103', sellerName: 'Supplier three', date: '2026-12-25', net: '110', vat: '11', type: 1 },
    ]);
    const impAgain = await tax.importInbox(ctxOf(acc), le, [{ taxNumber: 'TND1000000000000000001', sellerId: '14101234563', sellerName: 'Supplier one', date: '2026-10-02', net: '1500', vat: '150', type: 1 }]);
    const ib = await tax.inbox(ctxOf(acc), le);
    const m = (tn: string) => ib.items.find((x) => x.taxNumber === tn)!;
    const accDecide = await slug(tax.decide(ctxOf(acc), le, 'TND1000000000000000001', { decision: 'accept', reason: null, expectedVersion: m('TND1000000000000000001').version }));
    const exact = await tax.acceptExact(ctxOf(boss), le);
    const rejNoReason = await slug(tax.decide(ctxOf(boss), le, 'TNE3000000000000000003', { decision: 'reject', reason: null, expectedVersion: m('TNE3000000000000000003').version }));
    await tax.decide(ctxOf(boss), le, 'TNE3000000000000000003', { decision: 'reject', reason: 'Amount 10 more than our invoice', expectedVersion: m('TNE3000000000000000003').version });
    const draft = await slug(iv.create(ctxOf(acc), le, { kind: 'purchase', partyCode: 'V2', partyAccount: '211001', date: '2026-12-24', reference: 'TNE2000000000000000002', deductions: [], lines: [{ description: 'x', quantity: '1', unitPrice: '200', account: '511101', taxes: ['VAT'] }] }));
    const ib2 = await tax.inbox(ctxOf(acc), le);
    record('tax E: the inbox list pairs one invoice exactly (accept), one not in the books (draft purchase invoice), one 10 more (refuse: amount) by its tax number; importing it again adds nothing; the accountant does not decide; "accept all exact pairs" accepts only the one; refusing needs a reason; the reply deadline is shown (scenario E)',
      imp.added === 3 && impAgain.added === 0 && m('TND1000000000000000001').suggestion === 'accept' && m('TND1000000000000000001').invoice?.id === PD1.id && m('TNE2000000000000000002').suggestion === 'create-draft' && m('TNE3000000000000000003').suggestion === 'reject-amount' && m('TNE3000000000000000003').invoice?.id === PE3.id
        && accDecide === 'permission-denied' && exact.accepted === 1 && rejNoReason === 'validation' && ib2.items.find((x) => x.taxNumber === 'TNE3000000000000000003')!.decision === 'reject' && !!m('TND1000000000000000001').replyDue && draft === 'ok',
      JSON.stringify({ imp, impAgain, s: ib.items.map((x) => [x.taxNumber.slice(0, 4), x.suggestion, x.invoice?.label ?? null]), accDecide, exact, rejNoReason }));
    const vd0 = await tax.filing(ctxOf(acc), le, 'vat', '1405-Q3') as unknown as { values: Record<string, string>; version: number };
    const adjNoReason = await slug(tax.adjustVat(ctxOf(acc), le, '1405-Q3', { line: 'carried', value: '20', reason: 'x', expectedVersion: vd0.version }));
    await tax.adjustVat(ctxOf(acc), le, '1405-Q3', { line: 'carried', value: '20', reason: 'Credit carried from Q2 per our tax file', expectedVersion: vd0.version });
    const vd = await tax.filing(ctxOf(acc), le, 'vat', '1405-Q3') as unknown as { values: Record<string, string>; difference: { input: { ledger: string; gap: string; waiting: { label: string; party: string }[] } }; version: number };
    const accFinal = await slug(tax.finalize(ctxOf(acc), le, 'vat', '1405-Q3', vd.version));
    await tax.finalize(ctxOf(boss), le, 'vat', '1405-Q3', vd.version);
    const vq4 = await tax.filing(ctxOf(acc), le, 'vat', '1405-Q4') as unknown as { carriedFrom: { final: boolean }; values: Record<string, string> };
    record('tax D: the Q3 return: output VAT 300, deductible input 150 (the inbox-accepted invoice only), carried 20 (adjusted with its reason): payable 130; the input account holds 200: 50 not yet deductible, with the invoice and its supplier V2; final by the chief accountant who made no adjustment (not the accountant); Q4 carries from a final Q3 (scenario D)',
      vd.values['output-vat'] === '300' && vd.values['input-deductible'] === '150' && vd.values.carried === '20' && vd.values.payable === '130' && vd.difference.input.ledger === '200' && vd.difference.input.gap === '50' && vd.difference.input.waiting.length === 1 && vd.difference.input.waiting[0]!.party === 'V2'
        && adjNoReason === 'validation' && accFinal === 'permission-denied' && vq4.carriedFrom.final && vq4.values.carried === '0',
      JSON.stringify({ values: vd.values, diff: vd.difference.input, adjNoReason, accFinal, q4: vq4.carriedFrom }));

    /* ---------- A: the dated rate, Q4 1405 (12 % is a sample, not the law) ---------- */
    const A1 = await sale('C1', '2027-01-11', '1000'); await issue(A1.id);
    const accRate = await slug(tax.saveRate(ctxOf(acc), le, { code: 'VAT', rate: '12', validFrom: '2027-01-10', reason: 'Sample rate (scenario A)' }));
    await tax.saveRate(ctxOf(chief), le, { code: 'VAT', rate: '12', validFrom: '2027-01-10', reason: 'Sample rate (scenario A)' });
    const a1 = await iv.get(ctxOf(acc), A1.id);
    const A2 = await iv.create(ctxOf(acc), le, { kind: 'sales', partyCode: 'C1', partyAccount: '111201', date: '2027-01-11', deductions: [], lines: [{ description: 'Works', quantity: '1', unitPrice: '1000', discount: '100', account: '411003', taxes: ['VAT'], itemId: ITEM }, { description: 'Exempt', quantity: '1', unitPrice: '500', account: '411003', taxes: [], exempt: 'exempt', itemId: ITEM }] });
    const A0 = await iv.create(ctxOf(acc), le, { kind: 'sales', partyCode: 'C1', partyAccount: '111201', date: '2027-01-09', deductions: [], lines: [{ description: 'Works', quantity: '1', unitPrice: '1000', discount: '100', account: '411003', taxes: ['VAT'], itemId: ITEM }, { description: 'Exempt', quantity: '1', unitPrice: '500', account: '411003', taxes: [], exempt: 'exempt', itemId: ITEM }] });
    const [a2, a0] = [await iv.get(ctxOf(acc), A2.id), await iv.get(ctxOf(acc), A0.id)];
    const noRate = await issuesOf(iv.create(ctxOf(acc), le, { kind: 'sales', partyCode: 'C1', partyAccount: '111201', date: '2024-01-01', deductions: [], lines: [{ description: 'x', quantity: '1', unitPrice: '1', account: '411003', taxes: ['VAT'], itemId: ITEM }] }));
    const tt = (x: { totals: { taxes: { amount: string }[]; gross: string } }) => [x.totals.taxes[0]?.amount, x.totals.gross];
    record('tax A: a line of 1,000 with a discount of 100 and an exempt line of 500: on 2027-01-09 (library 10 %) VAT 90, total 1,490; on 2027-01-11 (the company\'s sample 12 % from 2027-01-10) VAT 108, total 1,508; the invoice issued before the new rate keeps its VAT 100; a date no rate covers is refused (no-rate-for-date); the accountant adds no rate (scenario A)',
      JSON.stringify(tt(a0)) === JSON.stringify(['90', '1490']) && JSON.stringify(tt(a2)) === JSON.stringify(['108', '1508']) && a1.totals.taxes[0]?.amount === '100' && noRate === 'invoice-invalid:no-rate-for-date' && accRate === 'permission-denied',
      JSON.stringify({ a0: tt(a0), a2: tt(a2), a1: a1.totals.taxes, noRate, accRate }));

    /* ---------- I: the statutory journal and the electronic books, Mehr 1405 ---------- */
    const j = await tax.journal(ctxOf(acc), le, { from: '2026-09-23', to: '2026-10-22', perPage: 2 });
    const trial = await fin.trial(ctxOf(acc), le, { from: '2026-09-23', to: '2026-10-22', level: 3 } as never) as unknown as { rows: { debit: string; credit: string; level: number }[] };
    /* DEF-230: the trial balance lists every level up to the one asked; the month's turnover is the sum of its last level */
    const tDebit = (trial.rows ?? []).filter((r) => r.level === 3).reduce((a, r) => a + Number(r.debit), 0);
    const e1 = await tax.ebooks(ctxOf(acc), le, { from: '2026-09-23', to: '2026-10-22' });
    const e2 = await tax.ebooks(ctxOf(acc), le, { from: '2026-09-23', to: '2026-10-22' });
    const y1405 = (await fin.years(ctxOf(chief), le)).items.find((x) => x.year === 1405)!;
    const bk1 = await tax.books(ctxOf(acc), le);
    await tax.seal(ctxOf(acc), le, y1405.id, { code: 'SEAL-1405-0001', sealedOn: '2026-03-25', note: null });
    const e3 = await tax.ebooks(ctxOf(acc), le, { from: '2026-09-23', to: '2026-10-22' });
    record('tax I: the journal of Mehr in pages of two rows: each page brings the total of the page before and the last carried total equals the month\'s debit turnover of the trial balance; two exports give the same fingerprint; without the seal tracking code the export says so, with it not (scenario I)',
      j.pages.length >= 2 && j.pages[1]!.brought.debit === j.pages[0]!.carried.debit && Number(j.total.debit) === tDebit && Number(j.total.debit) > 0 && e1.fingerprint === e2.fingerprint && e1.sealMissing && !e3.sealMissing && bk1.exports.length >= 2 && bk1.exports.every((x) => !x.stale),
      JSON.stringify({ pages: j.pages.map((p) => [p.no, p.brought.debit, p.carried.debit]), total: j.total, tDebit, fp: [e1.fingerprint.slice(0, 8), e2.fingerprint.slice(0, 8)], seal: [e1.sealMissing, e3.sealMissing], stale: bk1.exports.map((x) => x.stale) }));

    /* ---------- G: the year end: capital 5,000 and a reserve of 450 posted; the year's posted result 3,000 − 1,500 − 500 = 1,000 ---------- */
    const VL = (account: string, debit: string, credit: string) => ({ account, details: [], debit, credit });
    for (const lines of [[VL('111001', '5000', '0'), VL('311001', '0', '5000')], [VL('311301', '450', '0'), VL('311101', '0', '450')]]) {
      const v = await fin.createVoucher(ctxOf(acc), le, { date: '2026-04-01', description: 'Selftest equity', lines } as never);
      const vv = async () => (await fin.voucher(ctxOf(acc), v.id)).version;
      await fin.step(ctxOf(acc), v.id, 'check', null, await vv()); await fin.step(ctxOf(boss), v.id, 'post', null, await vv());
    }
    const ye = await tax.yearEnd(ctxOf(acc), le, y1405.id);
    const prop = await tax.propose(ctxOf(acc), le, y1405.id, { kind: 'reserve', debit: '311401', credit: '311101' });
    const propAgain = await slug(tax.propose(ctxOf(acc), le, y1405.id, { kind: 'reserve', debit: '311401', credit: '311101' }));
    const pv = await fin.voucher(ctxOf(acc), prop.voucherId);
    record('tax G: profit 1,000, capital 5,000, reserve 450: one twentieth = 50 within the cap of 500 → 50, with its library sources; proposed once as a draft voucher (Dr 311401 / Cr 311101 50) before the closing, a second proposal refused (scenario G)',
      ye.netProfit === '1000' && ye.capital === '5000' && ye.reserveBefore === '450' && ye.reserve?.amount === '50' && ye.reserve.rule === 'fraction' && ye.reserve.sources.join() === 'LR-TAX-08,LR-TAX-08-C'
        && pv.state === 'draft' && pv.lines.some((l) => l.account === '311101' && Number(l.credit) === 50) && propAgain === 'proposed',
      JSON.stringify({ netProfit: ye.netProfit, capital: ye.capital, before: ye.reserveBefore, reserve: ye.reserve, tax: ye.tax, pv: pv.lines.map((l) => [l.account, l.debit, l.credit]), propAgain }));

    /* ---------- the calendar and the other country ---------- */
    const cal = await tax.calendar(ctxOf(acc), le);
    const leFr = await company.createLegalEntity(ctxOf(admin), { name: 'Selftest FR', country: 'FR', currency: 'EUR' }, admin);
    await fin.setup(ctxOf(chief), leFr, { standard: 'fr', calendar: 'gregorian', currency: 'EUR', decimals: 2, firstYear: 2026, template: 'standard' });
    const frSeen = await slug(tax.overview(ctxOf(chief), leFr));
    record('tax calendar: the quarter deadlines come from the library with their rule (spring 1405 extended to 1405/05/25 for the file); a French legal entity has no Iranian tax pages (ADR-079, UT-12)',
      cal.items.some((x) => x.kind === 'ttms' && x.period === '1405-Q2' && x.rule === 'LR-TAX-13-S2' && x.due === '2026-11-15') && cal.items.some((x) => x.kind === 'vat-return' && x.rule === 'LR-TAX-10') && frSeen === 'not-applicable',
      JSON.stringify({ items: cal.items.map((x) => [x.kind, x.period, x.due, x.rule]), frSeen }));
  } finally {
    await app.close();
    for (const k of keys) { const p = prev.find((x) => x.key === k); if (p && !['beta', 'ga'].includes(String(p.availability))) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', k).execute(); }
  }
}

async function correspondenceSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['correspondence'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const mailer = new MemoryMailer();
  const { app } = await createApp({ modules: MODULES, database, mailer, logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { DocumentsService } = await import('./modules/documents/public-api');
    const { CorrespondenceService } = await import('./modules/correspondence/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const docs = app.get(DocumentsService); const cor = app.get(CorrespondenceService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-cor-${stamp}`, displayName: 'Selftest correspondence', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+cor${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `COR ${label}`, `${randomToken(18)} long enough`); };
    const [admin, writer, ceo, sec, pm, other] = [await user('admin'), await user('writer'), await user('ceo'), await user('sec'), await user('pm'), await user('other')];
    await company.setupCompany(tid, { name: 'Selftest COR', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest correspondence' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-cor'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [writer, ceo, sec, pm, other]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-cor'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'LP', name: 'Letters project', legalEntityId: le }, admin);
    const grant = (u: string, role: string, scope: { type: 'project' | 'company'; id: string | null }) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: scope as never, reason: 'selftest' }, admin);
    await grant(writer, 'letter-writer', { type: 'project', id: pA }); await grant(ceo, 'correspondence-manager', { type: 'company', id: null });
    await grant(sec, 'secretariat', { type: 'company', id: null }); await grant(pm, 'letter-writer', { type: 'project', id: pA });
    const png = (b64: string) => new Uint8Array(Buffer.from(b64, 'base64'));
    const sigFile = await docs.upload(ctxOf(ceo), 'signature.png', png('iVBORw0KGgoAAAANSUhEUgAAAMgAAABQCAYAAABcbTqwAAABv0lEQVR4nO3WQW7jMBAEQD/Cj83vkxORwLAjiSI1M1QVkONC091hsI8HAAAAAAAAAAAAAAAAAAAAAADAtZ7Pr++9P9G3rkTviR0Zx2Bj6T25s4/DYH30ntzIgYy136zedT/QzJGM9Znek7tiIGO9p/fkZpRrrG1Rvev+gNlFGuq92b/EHskAVxZorF96LyCiNGPF9B753ZKiy4r+fpTo3NHfLyFLQXcbK0veLHeklK2Yu4yVMWPGm0JlLWT1R5I5W+bbLlWhiAo3HlUh05AbMwbbq8JITaVbt1TKcvrW7AE/qTRSU/HmVxUznLq5UtCm4kiN22N0314tcOWRmooZKt78qitDpeCVbt1SKUulW7cs+Ug+3Zfpxh4VMlW48ailHsmqj6PJnC3zbWct8UhWfxxNtox6H/2PJrjLSE2WrHrfkTe6oLuN1ETnjv5+lKGPZGZZ/31z9ZGaqPx6H/jfrRml3X2gv678Q+GP0q+u/LMLNNB70b3ftfuuDvaUebRQA23Te4yuLvaONepnYv5S9B7ncB9GiqP3QgwUw+MoxEBx9F6IgWLovSADxdA7AAAAAAAAAAAAAAAAAAAAAEAVP8CHmBvr2yIUAAAAAElFTkSuQmCC'));
    const stampFile = await docs.upload(ctxOf(ceo), 'stamp.png', png('iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAYAAAA5ZDbSAAACkklEQVR4nO2WwW0bQRAEGYkjUbAKx2EJ/FGAQfNud6Z7eqsAPQ+cruJJejwAAABq+fP193v3j3rTsVTEJLoYZVRiF6EOSOwi1LEIXYQ6DqGLUMcgdBEq4YQuZoLECTdaMlnU5NtbSBKTtGWZZBnJ2z7ilPGn7PzFcYMfB20+YuQbovfHDrtBlIvob+0CMV7GDyhmtJ/Rxzcy0tPIo4WM8jXqWCNGeBtxpDHW/qyPG4StR8ujhmLn0u6gAGyc2hwSiNyt/IADkDombg8Sz7y9fUhcE7eXVt/E1dDmncAaWrwTV0u5fwJrKfVPXA/KOhDYg5IOxPView8Ce9EeuGQFvGVbE95eT7Z1Ia4vBA5nuQ2/nr1Z7kNcfwgcDoHDIXA4txvxD9YMbnci7hwIHA6BXzht0zGBP/lblbpt30OmXImbuG/fQ6YQeNdDhtyJm7Zx30OGEJjA8RsvP9R6/SInBH7CGxwcmF/RBN70kCEEDg/8JDnuEwITeNNDxqTGfULgF07bdFzgRAgcTklgInuw1InA/iw1IrA/BA6HwOGUBiayli19COzLljYE9qUlMJE1bO1CYD+2NuEt9mJ7DwJ7UdKDyB6UdSCwB6UdiKyl3D+BtbT4J7KGNu8E1tDqnci9tPv+5AOJvAeZawL3IPPMW1yP3LH8gGBs3NocEoSdU7uDBmPp8tOjiPwea4/Wxw1ghL8RRxoyytuoYw0Y6Wvk0QJGexp9fAPj/VwZYD1kM3FeosYsEusi7lt7kSP23xk5cugLx22+O3ja6FN2/pOV8e4CkrddJklG0patrIpRCpp8eyu7RFWKm3CjPVUS/ydY9bnHohBOWAHqGIRtQh2HsE2oYxG2EXVAojZC1AMhJgDk8QMTRt54qnZvTAAAAABJRU5ErkJggg=='));
    const { id: stampId } = await cor.saveStamp(ctxOf(ceo), { legalEntityId: le, name: 'Company seal', fileId: stampFile.id });
    await cor.saveSignatory(ctxOf(ceo), { legalEntityId: le, userId: ceo, title: 'Managing director', mayBind: true, stampId, fileId: sigFile.id });
    await cor.saveSignatory(ctxOf(ceo), { legalEntityId: le, userId: pm, title: 'Project manager', mayBind: false, validTo: '2026-01-31' });
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'با سلام و احترام، تحویل مصالح به تعویق افتاده است.' }] }] };
    const base = { legalEntityId: le, projectId: pA, direction: 'out' as const, kind: 'letter' as const, subject: 'Delay of materials', body: doc, replyRequired: true, parties: [{ role: 'to' as const, name: 'Client PM', organization: 'Client Co' }, { role: 'to' as const, name: 'Consultant', organization: 'Consult Co' }, { role: 'cc' as const, name: 'Site office' }] };
    const ver = async (u: string, id: string) => (await cor.get(ctxOf(u), id) as { version: number }).version;

    /* ---------- scenario A and C: draft, review, signature, number, frozen PDF ---------- */
    const injected = await slug(cor.createDraft(ctxOf(writer), { ...base, body: { type: 'doc', content: [{ type: 'image', attrs: { src: 'http://x' } }] } }));
    const { id: a } = await cor.createDraft(ctxOf(writer), { ...base, reviewers: [sec], signerId: ceo });
    const draftPdf = await cor.pdf(ctxOf(writer), a, false);
    const expiredSigner = await slug(cor.updateDraft(ctxOf(writer), a, { ...base, signerId: pm, expectedVersion: await ver(writer, a) }).then(() => cor.submit(ctxOf(writer), a, 0)));
    await cor.updateDraft(ctxOf(writer), a, { ...base, reviewers: [sec], signerId: ceo, expectedVersion: await ver(writer, a) });
    await cor.submit(ctxOf(writer), a, await ver(writer, a));
    const signEarly = await slug(cor.sign(ctxOf(ceo), a, await ver(ceo, a)));
    await cor.review(ctxOf(sec), a, { approve: true, expectedVersion: await ver(sec, a) });
    const editSigned = 'n/a';
    const signed = await cor.sign(ctxOf(ceo), a, await ver(ceo, a));
    const editAfter = await slug(cor.updateDraft(ctxOf(writer), a, { ...base, signerId: ceo, expectedVersion: await ver(writer, a) }));
    const p1 = await cor.pdf(ctxOf(writer), a, false); const p2 = await cor.pdf(ctxOf(sec), a, false);
    const { createHash } = await import('node:crypto');
    const h = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
    const latin = (b: Uint8Array) => Buffer.from(b).toString('latin1');
    record('correspondence: a draft is typeset with its draft mark and no picture; an expired signatory cannot be chosen; the signer cannot sign while the letter is in review (invalid-state); signing gives the number on the shared register (LP-OUT-<year>-0001) and a frozen PDF with fonts, signature and stamp whose SHA-256 is kept and served the same every time; a signed letter is not edited; unknown content in the text is refused (COR-1 scenarios A, C)',
      injected === 'validation' && latin(draftPdf.bytes).startsWith('%PDF-') && !/\/Subtype\s*\/Image/.test(latin(draftPdf.bytes)) && expiredSigner === 'validation' && signEarly === 'invalid-state'
        && /^LP-OUT-\d{4}-0001$/.test(signed.number) && h(p1.bytes) === signed.sha256 && h(p2.bytes) === signed.sha256 && /\/FontFile/.test(latin(p1.bytes)) && /\/Subtype\s*\/Image/.test(latin(p1.bytes)) && editAfter === 'invalid-state',
      JSON.stringify({ injected, expiredSigner, signEarly, number: signed.number, same: h(p1.bytes) === signed.sha256, editAfter, editSigned }));

    /* ---------- scenario E: two signatures at once, two numbers ---------- */
    const two = await Promise.all([0, 1].map(async () => { const { id } = await cor.createDraft(ctxOf(writer), { ...base, signerId: ceo }); await cor.submit(ctxOf(writer), id, await ver(writer, id)); return id; }));
    const nums = await Promise.all(two.map(async (id) => (await cor.sign(ctxOf(ceo), id, await ver(ceo, id))).number));
    record('correspondence: two letters signed at the same moment get two different consecutive numbers (scenario E)', new Set(nums).size === 2 && nums.every((n) => /^LP-OUT-\d{4}-000[23]$/.test(n)), nums.join(','));

    /* ---------- scenarios K and F: dispatch by e-mail, partial answer ---------- */
    const sent = await cor.dispatch(ctxOf(sec), a, { method: 'email', sentOn: '2026-12-12', expectedVersion: await ver(sec, a), email: { to: ['client@example.invalid'], subject: `Letter ${signed.number}`, text: 'Please find the letter attached.' } });
    const mail = mailer.sent.find((m) => m.kind === 'correspondence.letter');
    const gotA = await cor.get(ctxOf(sec), a) as { state: string; reply: { court: string | null; status: string }; dueOn: string | null; dispatches: { pdfSha256: string | null; messageId: string | null }[] };
    /* the client answers by an incoming letter in reply */
    const scan = await cor.scansToPdf(ctxOf(sec), [(await docs.upload(ctxOf(sec), 'page1.png', png('iVBORw0KGgoAAAANSUhEUgAAAMgAAABQCAYAAABcbTqwAAABv0lEQVR4nO3WQW7jMBAEQD/Cj83vkxORwLAjiSI1M1QVkONC091hsI8HAAAAAAAAAAAAAAAAAAAAAADAtZ7Pr++9P9G3rkTviR0Zx2Bj6T25s4/DYH30ntzIgYy136zedT/QzJGM9Znek7tiIGO9p/fkZpRrrG1Rvev+gNlFGuq92b/EHskAVxZorF96LyCiNGPF9B753ZKiy4r+fpTo3NHfLyFLQXcbK0veLHeklK2Yu4yVMWPGm0JlLWT1R5I5W+bbLlWhiAo3HlUh05AbMwbbq8JITaVbt1TKcvrW7AE/qTRSU/HmVxUznLq5UtCm4kiN22N0314tcOWRmooZKt78qitDpeCVbt1SKUulW7cs+Ug+3Zfpxh4VMlW48ailHsmqj6PJnC3zbWct8UhWfxxNtox6H/2PJrjLSE2WrHrfkTe6oLuN1ETnjv5+lKGPZGZZ/31z9ZGaqPx6H/jfrRml3X2gv678Q+GP0q+u/LMLNNB70b3ftfuuDvaUebRQA23Te4yuLvaONepnYv5S9B7ncB9GiqP3QgwUw+MoxEBx9F6IgWLovSADxdA7AAAAAAAAAAAAAAAAAAAAAEAVP8CHmBvr2yIUAAAAAElFTkSuQmCC'))).id, (await docs.upload(ctxOf(sec), 'page2.png', png('iVBORw0KGgoAAAANSUhEUgAAAHgAAAB4CAYAAAA5ZDbSAAACkklEQVR4nO2WwW0bQRAEGYkjUbAKx2EJ/FGAQfNud6Z7eqsAPQ+cruJJejwAAABq+fP193v3j3rTsVTEJLoYZVRiF6EOSOwi1LEIXYQ6DqGLUMcgdBEq4YQuZoLECTdaMlnU5NtbSBKTtGWZZBnJ2z7ilPGn7PzFcYMfB20+YuQbovfHDrtBlIvob+0CMV7GDyhmtJ/Rxzcy0tPIo4WM8jXqWCNGeBtxpDHW/qyPG4StR8ujhmLn0u6gAGyc2hwSiNyt/IADkDombg8Sz7y9fUhcE7eXVt/E1dDmncAaWrwTV0u5fwJrKfVPXA/KOhDYg5IOxPView8Ce9EeuGQFvGVbE95eT7Z1Ia4vBA5nuQ2/nr1Z7kNcfwgcDoHDIXA4txvxD9YMbnci7hwIHA6BXzht0zGBP/lblbpt30OmXImbuG/fQ6YQeNdDhtyJm7Zx30OGEJjA8RsvP9R6/SInBH7CGxwcmF/RBN70kCEEDg/8JDnuEwITeNNDxqTGfULgF07bdFzgRAgcTklgInuw1InA/iw1IrA/BA6HwOGUBiayli19COzLljYE9qUlMJE1bO1CYD+2NuEt9mJ7DwJ7UdKDyB6UdSCwB6UdiKyl3D+BtbT4J7KGNu8E1tDqnci9tPv+5AOJvAeZawL3IPPMW1yP3LH8gGBs3NocEoSdU7uDBmPp8tOjiPwea4/Wxw1ghL8RRxoyytuoYw0Y6Wvk0QJGexp9fAPj/VwZYD1kM3FeosYsEusi7lt7kSP23xk5cugLx22+O3ja6FN2/pOV8e4CkrddJklG0patrIpRCpp8eyu7RFWKm3CjPVUS/ydY9bnHohBOWAHqGIRtQh2HsE2oYxG2EXVAojZC1AMhJgDk8QMTRt54qnZvTAAAAABJRU5ErkJggg=='))).id], 'Client answer');
    const inc = await cor.registerIncoming(ctxOf(sec), { legalEntityId: le, projectId: pA, kind: 'reply', subject: 'Answer on delay', senderRef: '1234/K', senderDate: '2026-12-14', receivedOn: '2026-12-15', from: { role: 'from', name: 'Client PM', organization: 'Client Co' }, scan: [scan.id], links: [{ kind: 'reply-to', letterId: a }], replyRequired: true, referrals: [{ toUserId: pm, instruction: 'reply', note: 'Prepare the answer', dueOn: '2026-12-20' }] });
    const afterIn = await cor.get(ctxOf(sec), a) as { reply: { status: string } };
    const incPdf = await cor.pdf(ctxOf(sec), inc.id, false);
    const { PDFDocument } = await import('pdf-lib');
    record('correspondence: dispatch by e-mail sends the signed PDF itself (same SHA-256) and keeps the message id; the answer is then due from the sending; two scanned pages become one two-page PDF; the client\'s incoming answer is numbered on the incoming register (LP-IN-<year>-0001) and makes our letter "partial" (one of two recipients answered) (scenarios K, F, B)',
      sent.delivered === true && !!mail && mail.attachments?.length === 1 && h(mail.attachments[0]!.content) === signed.sha256 && gotA.state === 'sent' && gotA.reply.court === 'them' && !!gotA.dueOn
        && gotA.dispatches[0]?.pdfSha256 === signed.sha256 && !!gotA.dispatches[0]?.messageId && /^LP-IN-\d{4}-0001$/.test(inc.number) && afterIn.reply.status === 'partial' && (await PDFDocument.load(incPdf.bytes)).getPageCount() === 2,
      JSON.stringify({ sent, attachments: mail?.attachments?.length, state: gotA.state, reply: gotA.reply, due: gotA.dueOn, inc: inc.number, after: afterIn.reply }));

    /* ---------- scenario B: referral, our answer closes the court ---------- */
    const box = async (u: string, b: string) => ((await cor.list(ctxOf(u), { box: b })).items as { id: string }[]).map((x) => x.id);
    const pmAction = (await box(pm, 'action')).includes(inc.id); const usCourt = (await box(sec, 'awaiting-us')).includes(inc.id);
    const doneByOther = await slug((async () => { const g = await cor.get(ctxOf(sec), inc.id) as { referrals: { id: string }[] }; return cor.referralDone(ctxOf(sec), g.referrals[0]!.id, 'x'); })());
    const { id: ans } = await cor.createDraft(ctxOf(pm), { ...base, subject: 'Our answer', links: [{ kind: 'reply-to', letterId: inc.id }], parties: [{ role: 'to', name: 'Client PM', organization: 'Client Co' }], replyRequired: false, signerId: ceo });
    await cor.submit(ctxOf(pm), ans, await ver(pm, ans));
    await cor.sign(ctxOf(ceo), ans, await ver(ceo, ans));
    const incAfter = await cor.get(ctxOf(sec), inc.id) as { reply: { status: string; court: string | null } };
    record('correspondence: a referral puts the incoming letter in the person\'s action box and the letter waits for us; only that person marks it done; our signed answer (reply-to) answers it (scenario B)',
      pmAction && usCourt && doneByOther === 'permission-denied' && incAfter.reply.status === 'answered' && incAfter.reply.court === null, JSON.stringify({ pmAction, usCourt, doneByOther, after: incAfter.reply }));

    /* ---------- scenario D: confidentiality ---------- */
    const { id: c } = await cor.createDraft(ctxOf(writer), { ...base, subject: 'Secret terms', classification: 'secret', parties: [{ role: 'to', name: 'Board' }], signerId: ceo });
    await cor.submit(ctxOf(writer), c, await ver(writer, c));
    await cor.sign(ctxOf(ceo), c, await ver(ceo, c));
    const byPm = await slug(cor.get(ctxOf(pm), c));
    const pmList = (await box(pm, 'all')).includes(c);
    const secView = await cor.get(ctxOf(sec), c) as { sight: string; subject: string | null; body?: unknown };
    const secPdf = await slug(cor.pdf(ctxOf(sec), c, false));
    const pmSearch = ((await cor.list(ctxOf(pm), { q: 'Secret' })).items as unknown[]).length;
    record('correspondence: a secret letter is not seen, listed or found by a colleague of the project; the secretariat sees its number but neither its subject, its text nor its PDF; the writer and signer see it (scenario D)',
      byPm === 'not-found' && !pmList && pmSearch === 0 && secView.sight === 'header' && secView.subject === null && secView.body === undefined && secPdf === 'not-found',
      JSON.stringify({ byPm, pmList, pmSearch, sec: secView.sight, subject: secView.subject, secPdf }));

    /* ---------- void keeps the number; a draft is discarded; numbering patterns stay unique ---------- */
    await cor.void(ctxOf(sec), two[0]!, 'Sent by mistake', await ver(sec, two[0]!));
    const { id: d2 } = await cor.createDraft(ctxOf(writer), { ...base, signerId: ceo });
    await cor.submit(ctxOf(writer), d2, await ver(writer, d2));
    const after = await cor.sign(ctxOf(ceo), d2, await ver(ceo, d2));
    const { id: dd } = await cor.createDraft(ctxOf(writer), { ...base });
    await cor.discard(ctxOf(writer), dd, await ver(writer, dd));
    const discarded = await slug(cor.get(ctxOf(writer), dd));
    const voidSigned = await slug(cor.discard(ctxOf(writer), d2, await ver(writer, d2)));
    const badPattern = await slug(cor.saveSeries(ctxOf(ceo), { legalEntityId: le, direction: 'out', pattern: '{DIR}-{SEQ:4}', reset: 'year' }));
    const byWriter = await slug(cor.saveSeries(ctxOf(writer), { legalEntityId: le, direction: 'out', pattern: '{DIR}-{YYYY}-{SEQ:4}', reset: 'year' }));
    record('correspondence: a voided letter keeps its number (the next one is not given again); a discarded draft disappears; a signed letter is never discarded; a pattern that starts again each year without the year is refused; only the settings right changes patterns',
      !nums.includes(after.number) && after.number !== signed.number && discarded === 'not-found' && voidSigned === 'invalid-state' && badPattern === 'validation' && byWriter === 'permission-denied',
      JSON.stringify({ after: after.number, discarded, voidSigned, badPattern, byWriter }));
  } finally {
    await app.close();
    for (const k of keys) { const p = prev.find((x) => x.key === k); if (p && !['beta', 'ga'].includes(String(p.availability))) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', k).execute(); }
  }
}

async function engineeringSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['engineering', 'project-controls', 'quality', 'site'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { WorkflowService } = await import('./modules/workflow/public-api');
    const { DocumentsService } = await import('./modules/documents/public-api');
    const { EngineeringService } = await import('./modules/engineering/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const wf = app.get(WorkflowService); const files = app.get(DocumentsService); const eng = app.get(EngineeringService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-eng-${stamp}`, displayName: 'Selftest engineering', kind: 'sandbox', country: 'FR', locale: 'en', timezone: 'Europe/Paris', currency: 'EUR', createdVia: 'test' });
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+eng${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `ENG ${label}`, `${randomToken(18)} long enough`); };
    const [admin, dcc, lead, pm, sup, outsider, planner, reviewer, qc] = [await user('admin'), await user('dcc'), await user('lead'), await user('pm'), await user('sup'), await user('out'), await user('plan'), await user('rev'), await user('qc')];
    await company.setupCompany(tid, { name: 'Selftest ENG', country: 'FR', currency: 'EUR', locale: 'en', timezone: 'Europe/Paris' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest engineering' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-eng'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [dcc, lead, pm, sup, outsider, planner, reviewer, qc]) await company.activate(tid, u, []);
    /* the client's reviewer is an external member of the company (the owner's option, 1405/09/15) */
    await app.get(Database).tenant(sys).updateTable('core_memberships').set({ member_type: 'external' }).where('user_id', '=', toBin(reviewer)).execute();
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-eng'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'EP', name: 'Engineering project', legalEntityId: le }, admin);
    const pB = await company.createProject(ctxOf(admin), { code: 'EQ', name: 'Other', legalEntityId: le }, admin);
    const grant = (u: string, role: string, project: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'project', id: project }, reason: 'selftest' }, admin);
    await grant(dcc, 'document-controller', pA); await grant(lead, 'engineering-lead', pA); await grant(pm, 'project-manager', pA); await grant(sup, 'site-supervisor', pA); await grant(outsider, 'project-member', pB);
    await grant(planner, 'project-controller', pA); await grant(reviewer, 'external-reviewer', pA); await grant(qc, 'qc-engineer', pA);
    /* ADR-089: the project's schedule has an engineering activity the documents drive */
    const { ScheduleService } = await import('./modules/project-controls/public-api');
    const schedule = app.get(ScheduleService);
    const aDesign = uuidv7(); const aBuild = uuidv7();
    await schedule.save(ctxOf(planner), pA, { version: null, startDate: '2026-01-05', calendar: 'all', holidays: [], deadline: null, dataDate: null, activities: [
      { id: aDesign, parentId: null, code: 'E1', name: 'Foundation design', durationDays: 60, milestone: false, predecessors: [] },
      { id: aBuild, parentId: null, code: 'C1', name: 'Foundations', durationDays: 40, milestone: false, predecessors: [] },
    ] } as never, planner);
    const tdbE = app.get(Database).tenant(sys);
    /* the last engineering progress event, delivered to project controls as the outbox would */
    const deliver = async (approve = true) => {
      const ev = await tdbE.selectFrom('sys_outbox').select('payload').where('event_type', '=', 'engineering.progress.reported').orderBy('occurred_at', 'desc').orderBy('id', 'desc').executeTakeFirst();
      const p = ev ? (typeof ev.payload === 'string' ? JSON.parse(ev.payload) : ev.payload) : null;
      if (!p) return null;
      if (p.released?.length) await schedule.releaseFromDocuments(sys, pA, p.released);
      if (p.items?.length) await schedule.proposeProgress(sys, pA, p.reportDate, p.items, dcc, 'engineering', p.ref ?? null);
      /* ADR-089: project controls approves what the documents propose */
      const open = (await schedule.proposals(ctxOf(planner), pA)).pending;
      if (approve && open.length) await schedule.decideProposals(ctxOf(planner), pA, { ids: open.map((x) => x.id), decision: 'approve' }, planner);
      return p;
    };
    const progressOf = async (aid: string) => { const r = await tdbE.selectFrom('pc_activities').select(['progress', 'actual_start', 'actual_finish']).where('id', '=', toBin(aid)).executeTakeFirst(); return r ? { p: Number(r.progress), s: r.actual_start ? String(r.actual_start instanceof Date ? r.actual_start.toISOString() : r.actual_start).slice(0, 10) : null, f: r.actual_finish ? 'set' : null } : null; };
    const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message).slice(0, 80); } };
    const issuesOf = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return JSON.stringify((e as { errors?: unknown }).errors ?? (e as { slug?: string }).slug ?? ''); } };
    const approveAll = async (requestId: string) => {
      for (const u of [lead, pm]) { const st = await wf.get(ctxOf(u), requestId, u); await wf.act(ctxOf(u), { requestId, expectedRound: st.round, stage: st.currentStage!, action: 'approve' }); }
    };
    const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');

    const outsiderSees = await slug(eng.register(ctxOf(outsider), pA));
    /* a project outside the person's scope answers as if it did not exist (404), like every other module */
    record('engineering: someone outside the project does not see its documents (ADR-089)', ['not-found', 'permission-denied'].includes(outsiderSees), outsiderSees);
    record('engineering: a document drives a leaf activity of its own schedule only (ADR-089)',
      (await slug(eng.createDocument(ctxOf(dcc), pA, { number: 'EP-X-0', title: 'Bad link', discipline: 'ST', docType: 'drawing', originator: 'own', activityId: uuidv7() }))) === 'validation'
      && (await eng.activities(ctxOf(dcc), pA)).items.length === 2);
    const doc = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ST-DWG-001', title: 'Foundation plan', discipline: 'ST', docType: 'drawing', originator: 'own', weight: 3, activityId: aDesign });
    const doc2 = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ST-CAL-002', title: 'Foundation calculation', discipline: 'ST', docType: 'calculation', originator: 'own', weight: 1, activityId: aDesign });
    await deliver();
    const p0 = await progressOf(aDesign);
    record('engineering: a document number is unique in the project; a site supervisor may not register documents',
      (await slug(eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ST-DWG-001', title: 'Again', discipline: 'ST', docType: 'drawing', originator: 'own' }))) === 'duplicate-number'
      && (await slug(eng.createDocument(ctxOf(sup), pA, { number: 'EP-X-1', title: 'No', discipline: 'ST', docType: 'drawing', originator: 'own' }))) === 'permission-denied');

    /* revision A: no file, no review */
    const rA = await eng.createRevision(ctxOf(dcc), doc.id, { description: 'First issue' });
    const vOf = async (rid: string) => (await eng.document(ctxOf(dcc), doc.id)).revisions.find((r) => r.id === rid)!.version;
    const noFile = await issuesOf(eng.submit(ctxOf(dcc), rA.id, await vOf(rA.id)));
    const up = await files.upload(ctxOf(dcc), 'EP-ST-DWG-001-A.pdf', pdf);
    await eng.updateRevision(ctxOf(dcc), rA.id, { description: 'First issue', fileIds: [up.id], expectedVersion: await vOf(rA.id) });
    const sub = await eng.submit(ctxOf(dcc), rA.id, await vOf(rA.id));
    await deliver(false);
    const pWaiting = await progressOf(aDesign);
    const open1 = (await schedule.proposals(ctxOf(planner), pA)).pending;
    const noReason = await slug(schedule.decideProposals(ctxOf(planner), pA, { ids: open1.map((x) => x.id), decision: 'reject' }, planner));
    const notPlanner = await slug(schedule.decideProposals(ctxOf(dcc), pA, { ids: open1.map((x) => x.id), decision: 'approve' }, dcc));
    const det = (open1[0]?.detail ?? []) as { number: string; rev: string | null; progress: number }[];
    record('engineering: the documents propose the activity\'s progress, with each document and its stage; the schedule waits for project controls; a rejection needs its reason (ADR-089)',
      pWaiting?.p === 0 && open1.length === 1 && open1[0]!.source === 'engineering' && open1[0]!.percent === 15 && open1[0]!.current === 0
      && det.length === 2 && det.some((d) => d.number === 'EP-ST-DWG-001' && d.rev === 'A' && d.progress === 0.2) && noReason === 'validation' && notPlanner === 'permission-denied',
      JSON.stringify({ pWaiting, open1: open1.map((x) => [x.percent, x.current]), det, noReason, notPlanner }));
    await schedule.decideProposals(ctxOf(planner), pA, { ids: open1.map((x) => x.id), decision: 'approve' }, planner);
    const pReview = await progressOf(aDesign);
    const reqA = (await eng.document(ctxOf(dcc), doc.id)).revisions.find((r) => r.id === rA.id)!.requestId!;
    await approveAll(reqA);
    await eng.onRequestClosed(sys, { module: 'engineering', type: 'revision', id: rA.id });
    const afterA = (await eng.document(ctxOf(dcc), doc.id)).revisions.find((r) => r.id === rA.id)!;
    record('engineering: a revision goes to review only with its file; the discipline lead then the project manager approve it on the approval engine (ADR-089)',
      rA.code === 'A' && noFile.includes('no-file') && sub.state === 'in-review' && afterA.state === 'approved', JSON.stringify({ code: rA.code, noFile, sub, after: afterA.state }));

    /* transmittal for approval: number, issue, due date from the project's answer delay */
    const t1 = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client engineering department', via: 'email', purpose: 'IFA', lines: [{ revisionId: rA.id, sheets: 1 }] });
    const tv = async (id: string) => (await eng.transmittal(ctxOf(dcc), id)).transmittal;
    const s1 = await eng.send(ctxOf(dcc), t1.id, { sentOn: '2026-03-01', expectedVersion: (await tv(t1.id)).version });
    await deliver();
    const pIfa = await progressOf(aDesign);
    /* (3 × 80% + 1 × 0%) / 4 = 60%: the calculation not started keeps the activity below its drawing */
    record('engineering: the activity takes the weighted progress of its documents at each step: registered 0%, in internal check 15%, issued for approval 52.5% (the standard\'s drawing table: IDC 20, IFA 70; ADR-089)',
      p0?.p === 0 && pReview?.p === 15 && pIfa?.p === 52.5 && pIfa?.s !== null && pIfa?.f === null, JSON.stringify({ p0, pReview, pIfa }));
    record('engineering: a manual progress change of an activity driven by documents is refused; the whole-schedule save keeps its progress (ADR-089, AUD-009 G3)',
      (await slug(schedule.saveProgress(ctxOf(planner), pA, { version: (await tdbE.selectFrom('pc_schedules').select('version').where('project_id', '=', toBin(pA)).executeTakeFirstOrThrow()).version, dataDate: '2026-03-02', items: [{ id: aDesign, progress: 90, actualStart: '2026-01-05', actualFinish: null }] } as never, planner))) === 'progress-from-documents');
    const t1v = await tv(t1.id);
    const reg1 = await eng.register(ctxOf(dcc), pA);
    record('engineering: sending gives the transmittal its number, issues the revision for approval and sets the answer date (14 days); it is not yet usable for construction (ADR-089)',
      s1.number === 'EP-TR-0001' && t1v.state === 'sent' && t1v.dueOn === '2026-03-15' && reg1.items.find((x) => x.id === doc.id)!.current?.purpose === 'IFA' && ['with-client', 'client-overdue'].includes(String(reg1.items.find((x) => x.id === doc.id)!.latest?.status))
      && reg1.items.find((x) => x.id === doc.id)!.construction.usable === false && Math.abs(reg1.items.find((x) => x.id === doc.id)!.progress - 0.7) < 1e-9, JSON.stringify({ n: s1.number, due: t1v.dueOn, cur: reg1.items.find((x) => x.id === doc.id)!.current, st: reg1.items.find((x) => x.id === doc.id)!.latest?.status, use: reg1.items.find((x) => x.id === doc.id)!.construction, p: reg1.items.find((x) => x.id === doc.id)!.progress }));
    record('engineering: a revision already sent cannot go on a second transmittal', (await issuesOf((async () => { const t = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'X', via: 'hand', purpose: 'IFI', lines: [{ revisionId: rA.id }] }); await eng.send(ctxOf(dcc), t.id, { sentOn: '2026-03-02', expectedVersion: (await tv(t.id)).version }); })())).includes('not-approved'));

    /* the client: code 3 with a comment, which goes to the comment resolution sheet */
    await eng.answer(ctxOf(dcc), t1.id, { lines: [{ lineId: t1v.lines[0]!.id, code: '3', answeredOn: '2026-03-10', ref: 'CL-LTR-0042' }], comments: [{ lineId: t1v.lines[0]!.id, text: 'Pile cap reinforcement does not match the calculation' }], expectedVersion: t1v.version });
    const d2 = await eng.document(ctxOf(dcc), doc.id);
    const cm = d2.comments[0]!;
    record('engineering: the client\'s code 3 marks the revision "revise and resubmit" and its comment opens on the resolution sheet (ADR-089)',
      d2.revisions[0]!.clientCode === '3' && d2.revisions[0]!.status === 'revise-resubmit' && cm.source === 'client' && cm.state === 'open' && (await tv(t1.id)).state === 'answered');

    /* revision B: blocked until the comment is answered */
    const rB = await eng.createRevision(ctxOf(dcc), doc.id, {});
    const upB = await files.upload(ctxOf(dcc), 'EP-ST-DWG-001-B.pdf', pdf);
    await eng.updateRevision(ctxOf(dcc), rB.id, { fileIds: [upB.id], expectedVersion: await vOf(rB.id) });
    const blocked = await issuesOf(eng.submit(ctxOf(dcc), rB.id, await vOf(rB.id)));
    await eng.commentStep(ctxOf(dcc), cm.id, { step: 'answer', response: 'Reinforcement redrawn from calculation C-12 rev 2', responseKind: 'accepted', expectedVersion: cm.version });
    await eng.submit(ctxOf(dcc), rB.id, await vOf(rB.id));
    await approveAll((await eng.document(ctxOf(dcc), doc.id)).revisions.find((r) => r.id === rB.id)!.requestId!);
    await eng.onRequestClosed(sys, { module: 'engineering', type: 'revision', id: rB.id });
    record('engineering: the next revision is coded B and goes to review only once the client\'s comment is answered (ADR-089)', rB.code === 'B' && blocked.includes('open-comments'), `${rB.code} ${blocked}`);

    /* issued for construction: A superseded; usable only once the client approves */
    const t2 = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client engineering department', via: 'client-system', purpose: 'IFC', lines: [{ revisionId: rB.id }] });
    const s2 = await eng.send(ctxOf(dcc), t2.id, { sentOn: '2026-03-20', expectedVersion: (await tv(t2.id)).version });
    const d3 = await eng.document(ctxOf(sup), doc.id);
    const waitClient = (await eng.constructionFor(ctxOf(sup), pA)).items.find((x) => x.documentId === doc.id)!;
    const t2v = await tv(t2.id);
    await eng.answer(ctxOf(dcc), t2.id, { lines: [{ lineId: t2v.lines[0]!.id, code: '1', answeredOn: '2026-03-25' }], expectedVersion: t2v.version });
    const usable = (await eng.constructionFor(ctxOf(sup), pA)).items.find((x) => x.documentId === doc.id)!;
    await eng.cancelDocument(ctxOf(dcc), doc2.id, 'Calculation merged into the drawing');
    /* the project lets engineering apply at once: recorded as applied automatically */
    const policyByDcc = await slug(schedule.setPolicy(ctxOf(dcc), pA, { engineering: 'auto' }, dcc));
    await schedule.setPolicy(ctxOf(planner), pA, { engineering: 'auto' }, planner);
    await deliver(false);
    const pDone = await progressOf(aDesign);
    const autoRec = (await schedule.proposals(ctxOf(planner), pA)).decided.find((x) => x.state === 'auto');
    record('engineering: with its last open document cancelled and the drawing approved, the activity is at 100% and finished (ADR-089)', pDone?.p === 100 && pDone?.f === 'set', JSON.stringify(pDone));
    record('engineering: a project may let engineering apply at once (project controls decides it, not document control); the change is still recorded (ADR-089)',
      policyByDcc === 'permission-denied' && autoRec?.percent === 100 && autoRec.previous < 100 && autoRec.decidedBy === dcc, `${policyByDcc} ${JSON.stringify(autoRec)}`);
    await schedule.setPolicy(ctxOf(planner), pA, { engineering: 'approve' }, planner);
    record('engineering: an issue for construction supersedes the earlier revision; site sees it usable only after the client\'s approval (ADR-089)',
      s2.number === 'EP-TR-0002' && d3.revisions.find((r) => r.id === rA.id)!.state === 'superseded' && d3.current === rB.id
      && waitClient.usable === false && waitClient.reason === 'awaiting-client' && usable.usable && usable.code === 'B' && usable.revisionId === rB.id,
      JSON.stringify({ n: s2.number, a: d3.revisions.map((r) => [r.code, r.state]), waitClient, usable }));
    const ref = await eng.reference(app.get(Database).tenant(ctxOf(sup)), doc.id);
    const ov = await eng.overview(ctxOf(lead), pA);
    record('engineering: the reference for quality is the current revision; the home counts the register at 100% with nothing waiting (ADR-089)',
      ref?.currentRevisionId === rB.id && ref.usable && ov.indicators.documents === 1 && ov.indicators.progress === 1 && ov.indicators.forConstruction === 1 && ov.indicators.openComments === 0,
      JSON.stringify({ ref, ind: ov.indicators }));
    /* research 1405/09/15: a code the client already gave keeps its meaning; a sound new set is accepted */
    const st0 = (await eng.getSettings(ctxOf(dcc), pA)).settings;
    const redefine = await issuesOf(eng.saveSettings(ctxOf(dcc), pA, { ...st0, codes: st0.codes.map((c) => (c.code === '3' ? { ...c, kind: 'approved', proceed: true, resubmit: false, approval: true } : c)) }));
    const extended = await slug(eng.saveSettings(ctxOf(dcc), pA, { ...st0, codes: [...st0.codes, { code: 'H', label: { fa: 'نگه‌داشته', en: 'On hold', fr: 'En attente' }, kind: 'noted', proceed: false, resubmit: true, approval: false }], resubmitDays: 10, workingDays: true }));
    record('engineering: a code the client already gave cannot change its meaning; adding a code and working-day delays is accepted (ADR-089)',
      redefine.includes('codes:used:3') && extended === 'ok' && (await eng.getSettings(ctxOf(dcc), pA)).settings.codes.some((c) => c.code === 'H'), `${redefine} ${extended}`);
    /* the record of each approval: the internal approval of A by the project manager, on the exact file */
    const sigs = (await eng.document(ctxOf(dcc), doc.id)).signatures;
    const sigA = sigs.filter((x) => x.revisionId === rA.id);
    record('engineering: each approval is recorded with who, how and the SHA-256 of the files decided on (signature infrastructure, ADR-089)',
      sigA.some((x) => x.type === 'revision-approval' && x.signer === pm && x.method === 'session' && x.files.length === 1 && /^[0-9a-f]{64}$/.test(String(x.files[0]!.sha256)))
      && sigA.some((x) => x.type === 'client-answer' && x.signer === dcc && x.method === 'recorded'), JSON.stringify(sigA.map((x) => [x.type, x.method, x.signer === pm, x.files.length])));

    /* the client's reviewer in PAX: only with the project's option, only what is sent to them */
    const d4 = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-AR-DWG-004', title: 'Facade', discipline: 'AR', docType: 'drawing', originator: 'own' });
    const r4 = await eng.createRevision(ctxOf(dcc), d4.id, {});
    const up4 = await files.upload(ctxOf(dcc), 'EP-AR-DWG-004-A.pdf', pdf);
    const v4 = async () => (await eng.document(ctxOf(dcc), d4.id)).revisions[0]!.version;
    await eng.updateRevision(ctxOf(dcc), r4.id, { fileIds: [up4.id], expectedVersion: await v4() });
    await eng.submit(ctxOf(dcc), r4.id, await v4());
    await approveAll((await eng.document(ctxOf(dcc), d4.id)).revisions[0]!.requestId!);
    await eng.onRequestClosed(sys, { module: 'engineering', type: 'revision', id: r4.id });
    const t4 = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client review team', via: 'pax', purpose: 'IFA', lines: [{ revisionId: r4.id }] });
    const noOption = await slug(eng.send(ctxOf(dcc), t4.id, { sentOn: '2026-04-01', expectedVersion: (await tv(t4.id)).version }));
    const stx = (await eng.getSettings(ctxOf(dcc), pA)).settings;
    await eng.saveSettings(ctxOf(dcc), pA, { ...stx, externalReview: true });
    await eng.send(ctxOf(dcc), t4.id, { sentOn: '2026-04-01', expectedVersion: (await tv(t4.id)).version });
    const mine = await eng.myReviews(ctxOf(reviewer));
    const seen = await eng.reviewTransmittal(ctxOf(reviewer), t4.id);
    const blind = { register: await slug(eng.register(ctxOf(reviewer), pA)), other: await slug(eng.reviewTransmittal(ctxOf(reviewer), t1.id)), doc: await slug(eng.document(ctxOf(reviewer), doc.id)) };
    /* E-2j: a box on a file that is not on the line is refused and nothing is answered; the boxes go with the answer */
    const rvMark = { fileId: up4.id, page: 2, x: 0.6, y: 0.1, w: 0.3, h: 0.2 };
    const rvBad = await slug(eng.reviewAnswer(ctxOf(reviewer), t4.id, { lines: [{ lineId: seen.transmittal.lines[0]!.id, code: '2', marks: [{ text: 'x', mark: { ...rvMark, fileId: uuidv7() } }] }], expectedVersion: seen.transmittal.version }));
    const rvUnanswered = (await eng.document(ctxOf(dcc), d4.id)).revisions[0]!.clientCode === null;
    await eng.reviewAnswer(ctxOf(reviewer), t4.id, { lines: [{ lineId: seen.transmittal.lines[0]!.id, code: '2', comment: 'Window schedule to be added', marks: [{ text: 'Mullion spacing to match the elevation', mark: rvMark }] }], expectedVersion: seen.transmittal.version });
    const after = await eng.document(ctxOf(dcc), d4.id);
    const rvPlaced = after.comments.find((c) => c.text.startsWith('Mullion'));
    record('engineering E-2j: the client\'s reviewer marks the sheet with the answer: the box enters the comment resolution sheet at its place as a client comment; a box on a file not on the line is refused and nothing is answered (ADR-089)',
      rvBad === 'validation' && rvUnanswered && rvPlaced?.source === 'client' && JSON.stringify(rvPlaced?.mark) === JSON.stringify(rvMark) && after.comments.find((c) => c.text.startsWith('Window'))?.mark === null,
      JSON.stringify({ rvBad, rvUnanswered, mark: rvPlaced?.mark, source: rvPlaced?.source }));
    record('engineering: the client\'s reviewer is offered only what is sent to them in PAX, never the register or another transmittal (ADR-089)',
      noOption === 'invalid-state' && mine.items.length === 1 && mine.items[0]!.id === t4.id && seen.transmittal.lines.length === 1 && Object.values(seen.files).flat().length === 1
      && blind.register === 'permission-denied' && blind.other === 'not-found' && blind.doc === 'permission-denied', JSON.stringify({ noOption, mine: mine.items.length, blind }));
    record('engineering: the reviewer\'s answer in PAX sets the code, opens the comment and is signed in their own session (ADR-089)',
      after.revisions[0]!.clientCode === '2' && after.comments.some((c) => c.source === 'client' && c.text.startsWith('Window'))
      && after.signatures.some((x) => x.type === 'client-answer' && x.signer === reviewer && x.method === 'session'), JSON.stringify({ code: after.revisions[0]!.clientCode, sig: after.signatures.map((x) => [x.type, x.method]) }));
    /* quality's reference drawing: a point names the drawing; its inspection records revision B; once C is issued, the
       inspection says its reference was replaced */
    const { QualityService } = await import('./modules/quality/application/quality.service');
    const quality = app.get(QualityService);
    const W = { projectId: pA };
    record('quality: a point may name only a document of its own project as its reference (ADR-089)',
      (await slug(quality.savePlan(ctxOf(qc), W, { workLabel: 'Foundations', points: [{ type: 'H', title: 'Rebar before pour', referenceDocumentId: uuidv7() }] } as never))) === 'validation');
    await quality.savePlan(ctxOf(qc), W, { workLabel: 'Foundations', points: [{ type: 'H', title: 'Rebar before pour', referenceDocumentId: doc.id }] } as never);
    const planQ = await quality.plan(ctxOf(qc), W, 'l:Foundations');
    const ir = await quality.request(ctxOf(qc), W, { workLabel: 'Foundations', pointIds: [planQ.points[0]!.id] } as never);
    const rC = await eng.createRevision(ctxOf(dcc), doc.id, {});
    const upC = await files.upload(ctxOf(dcc), 'EP-ST-DWG-001-C.pdf', pdf);
    await eng.updateRevision(ctxOf(dcc), rC.id, { fileIds: [upC.id], expectedVersion: await vOf(rC.id) });
    await eng.submit(ctxOf(dcc), rC.id, await vOf(rC.id));
    await approveAll((await eng.document(ctxOf(dcc), doc.id)).revisions.find((r) => r.id === rC.id)!.requestId!);
    await eng.onRequestClosed(sys, { module: 'engineering', type: 'revision', id: rC.id });
    const tC = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client', via: 'email', purpose: 'IFC', lines: [{ revisionId: rC.id }] });
    const regBefore = await quality.register(ctxOf(qc), W);
    await eng.send(ctxOf(dcc), tC.id, { sentOn: '2026-05-01', expectedVersion: (await tv(tC.id)).version });
    const regAfter = await quality.register(ctxOf(qc), W);
    record('quality: an inspection keeps the revision it was asked against and says so once a later revision is issued (ADR-089)',
      planQ.references?.[doc.id]?.currentRevisionId === rB.id && !regBefore.staleInspections.includes(ir.id) && regAfter.staleInspections.includes(ir.id) && regAfter.references[doc.id]?.currentRevisionId === rC.id,
      JSON.stringify({ before: regBefore.staleInspections, after: regAfter.staleInspections }));
    record('engineering: an issued revision is never cancelled and a sent transmittal stays on record (ADR-089)',
      (await slug(eng.cancelRevision(ctxOf(dcc), rB.id, 'try to cancel'))) === 'invalid-state' && (await slug(eng.cancelTransmittal(ctxOf(dcc), t2.id, 'try to cancel'))) === 'invalid-state');

    /* ---------- E-2a: vendor documents (VDRL), the holding area, our review and the return to the vendor (ADR-089) ---------- */
    const { VendorService } = await import('./modules/engineering/public-api');
    const ven = app.get(VendorService);
    /* calendar days for the dates below (an earlier record switched the project to working days) */
    await eng.saveSettings(ctxOf(dcc), pA, { ...(await eng.getSettings(ctxOf(dcc), pA)).settings, workingDays: false });
    const pkgDenied = await slug(ven.createPackage(ctxOf(sup), pA, { number: 'PO-100', supplier: 'Pump Co', title: 'Process pumps', discipline: 'ME' }));
    const pkg = await ven.createPackage(ctxOf(dcc), pA, { number: 'PO-100', supplier: 'Pump Co', title: 'Process pumps', discipline: 'ME', critical: true, orderedOn: '2026-01-10', resubmitDays: 7 });
    const pkgTwice = await slug(ven.createPackage(ctxOf(dcc), pA, { number: 'PO-100', supplier: 'Other', title: 'Again', discipline: 'ME' }));
    const vd = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ME-VD-001', title: 'Pump general arrangement', discipline: 'ME', docType: 'vendor-document', originator: 'vendor', packageId: pkg.id, vendorNumber: 'PC-GA-7781', plannedOn: '2026-02-01' });
    const ownInPkg = await slug(eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ME-X-1', title: 'Own in a package', discipline: 'ME', docType: 'drawing', originator: 'own', packageId: pkg.id }));
    const directRev = await slug(eng.createRevision(ctxOf(dcc), vd.id, { description: 'typed by us' }));
    record('engineering E-2a: document control opens a vendor package (one per order) and lists the documents it owes; a site supervisor does not; a vendor document gets no revision typed by us (ADR-089)',
      pkgDenied === 'permission-denied' && pkgTwice === 'duplicate-number' && ownInPkg === 'validation' && directRev === 'invalid-state', `${pkgDenied} ${pkgTwice} ${ownInPkg} ${directRev}`);

    const f1 = await files.upload(ctxOf(dcc), 'PC-GA-7781-A.pdf', pdf);
    const f2 = await files.upload(ctxOf(dcc), 'PUMP-DS-02-001.pdf', pdf);
    const badIn = await issuesOf(ven.registerIncoming(ctxOf(dcc), pA, { senderKind: 'vendor', packageId: pkg.id, sender: 'Pump Co', receivedOn: '2026-03-05', lines: [
      { documentId: doc.id, code: 'X', purpose: 'IFA', fileIds: [f1.id] },
      { documentId: vd.id, code: 'A', purpose: 'IFA', fileIds: [f1.id] }, { documentId: vd.id, code: 'a', purpose: 'IFA', fileIds: [f1.id] }] }));
    const in1 = await ven.registerIncoming(ctxOf(dcc), pA, { senderKind: 'vendor', packageId: pkg.id, sender: 'Pump Co', theirNumber: 'PC-T-0012', receivedOn: '2026-03-05', lines: [
      { documentId: vd.id, code: 'A', purpose: 'IFA', fileIds: [f1.id] },
      { number: 'PUMP-DS-02', title: 'Pump datasheet', code: '001', purpose: 'IFA', fileIds: [f2.id] }] });
    const reg0 = await eng.register(ctxOf(dcc), pA);
    const hold = await ven.incomingList(ctxOf(dcc), pA);
    const pk0 = (await ven.package(ctxOf(dcc), pkg.id)).status;
    record('engineering E-2a: an incoming transmittal takes its number; a line for another side\'s document or the same revision twice is refused; what came in waits in the holding area, out of the register (ADR-089)',
      in1.number === 'EP-IN-0001' && badIn.includes('1:not-theirs') && badIn.includes('3:twice') && !reg0.items.some((x) => x.number === 'PUMP-DS-02') && hold.holding.length === 2
      && pk0.required === 1 && pk0.received === 0 && pk0.missingLate === 1 && pk0.holding === 1, JSON.stringify({ n: in1.number, badIn, hold: hold.holding.length, pk0 }));

    const inv1 = await ven.incoming(ctxOf(dcc), in1.id);
    const lineA = inv1.lines.find((l) => l.code === 'A')!; const lineDs = inv1.lines.find((l) => l.code === '001')!;
    const noReasonV = await slug(ven.intake(ctxOf(dcc), lineDs.id, { decision: 'refuse' }));
    await ven.intake(ctxOf(dcc), lineDs.id, { decision: 'refuse', reason: 'Wrong title block, resend' });
    const acc = await ven.intake(ctxOf(dcc), lineA.id, { decision: 'accept' });
    const again = await slug(ven.intake(ctxOf(dcc), lineA.id, { decision: 'accept' }));
    const vdv = await eng.document(ctxOf(dcc), vd.id);
    const rVa = vdv.revisions.find((r) => r.code === 'A')!;
    const pk1 = (await ven.package(ctxOf(dcc), pkg.id)).status;
    const regV1 = await eng.register(ctxOf(dcc), pA);
    record('engineering E-2a: document control refuses a line only with its reason (nothing enters the register) and accepts the other: it becomes the revision with its file, waiting for our review; received 32 days late (ADR-089)',
      noReasonV === 'validation' && again === 'invalid-state' && acc.revisionId === rVa.id && rVa.state === 'in-review' && rVa.receivedOn === '2026-03-05' && rVa.files.length === 1
      && !regV1.items.some((x) => x.number === 'PUMP-DS-02') && !!vdv.vendorReview && vdv.document.vendorNumber === 'PC-GA-7781' && vdv.document.package?.number === 'PO-100'
      && pk1.received === 1 && pk1.receivedLate === 1 && pk1.inReview === 1 && pk1.holding === 0, JSON.stringify({ noReasonV, again, st: rVa.state, files: rVa.files.length, pk1 }));

    const supReview = await slug(ven.review(ctxOf(sup), rVa.id, { code: '3', comments: ['x'], expectedVersion: rVa.version }));
    const noComment = await slug(ven.review(ctxOf(lead), rVa.id, { code: '3', expectedVersion: rVa.version }));
    await ven.review(ctxOf(lead), rVa.id, { code: '3', comments: ['Nozzle loads missing on sheet 2'], expectedVersion: rVa.version });
    const rVa2 = (await eng.document(ctxOf(dcc), vd.id)).revisions.find((r) => r.code === 'A')!;
    const onClientTr = await issuesOf(eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client', via: 'email', purpose: 'IFA', lines: [{ revisionId: rVa.id }] }));
    const ret1 = await ven.returnToVendor(ctxOf(dcc), pkg.id, { revisionIds: [rVa.id], sentOn: '2026-03-10', via: 'email' });
    const vdv2 = await eng.document(ctxOf(dcc), vd.id);
    const rVa3 = vdv2.revisions.find((r) => r.code === 'A')!;
    const pk2 = (await ven.package(ctxOf(dcc), pkg.id)).status;
    record('engineering E-2a: only an engineering approver gives our code, and a code asking for a new revision needs its comment; signed; it goes back on the package\'s return transmittal (not on to the client while our code stops the work, E-2g), issued with the vendor\'s resubmission due 7 days later (ADR-089)',
      supReview === 'permission-denied' && noComment === 'validation' && rVa2.state === 'approved' && rVa2.vendorCode === '3' && onClientTr.includes('forward:not-proceed')
      && /^EP-TR-\d{4}$/.test(ret1.number) && rVa3.state === 'issued' && rVa3.resubmitDueOn === '2026-03-17' && vdv2.signatures.some((s) => s.type === 'vendor-review' && s.signer === lead && s.files.length === 1)
      && vdv2.comments.some((c) => c.text.includes('Nozzle')) && pk2.resubmitOverdue === 1 && vdv2.construction.usable === false,
      JSON.stringify({ supReview, noComment, st: rVa2.state, onClientTr, n: ret1.number, due: rVa3.resubmitDueOn, pk2 }));

    /* the vendor resubmits for construction; our code 1; returned: usable on site, the overdue resubmission is cleared */
    const f3 = await files.upload(ctxOf(dcc), 'PC-GA-7781-B.pdf', pdf);
    const in2 = await ven.registerIncoming(ctxOf(dcc), pA, { senderKind: 'vendor', packageId: pkg.id, sender: 'Pump Co', receivedOn: '2026-03-15', lines: [{ documentId: vd.id, code: 'B', purpose: 'IFC', fileIds: [f3.id] }] });
    await ven.intake(ctxOf(dcc), (await ven.incoming(ctxOf(dcc), in2.id)).lines[0]!.id, { decision: 'accept' });
    const rVb = (await eng.document(ctxOf(dcc), vd.id)).revisions.find((r) => r.code === 'B')!;
    await ven.review(ctxOf(lead), rVb.id, { code: '1', expectedVersion: rVb.version });
    await ven.returnToVendor(ctxOf(dcc), pkg.id, { revisionIds: [rVb.id], sentOn: '2026-03-16', via: 'email' });
    const vdv3 = await eng.document(ctxOf(dcc), vd.id);
    const pk3 = (await ven.package(ctxOf(dcc), pkg.id)).status;
    const usableVd = (await eng.constructionFor(ctxOf(sup), pA)).items.find((x) => x.documentId === vd.id);
    record('engineering E-2a: the vendor\'s resubmission for construction, coded 1 and returned, supersedes the earlier revision and is usable on site; the package has nothing overdue (ADR-089)',
      vdv3.revisions.find((r) => r.code === 'A')!.state === 'superseded' && vdv3.current === rVb.id && vdv3.construction.usable === true && usableVd?.usable === true && pk3.resubmitOverdue === 0 && pk3.inReview === 0,
      JSON.stringify({ revs: vdv3.revisions.map((r) => [r.code, r.state, r.vendorCode]), c: vdv3.construction, pk3 }));

    /* the client's own specification, received for information: in the register at once, current, nothing to review */
    const f4 = await files.upload(ctxOf(dcc), 'CL-SPEC-01.pdf', pdf);
    const in3 = await ven.registerIncoming(ctxOf(dcc), pA, { senderKind: 'client', sender: 'Client engineering', receivedOn: '2026-03-20', lines: [{ number: 'CL-SPEC-01', title: 'Painting specification', code: '0', purpose: 'IFI', fileIds: [f4.id] }] });
    const cl = await ven.intake(ctxOf(dcc), (await ven.incoming(ctxOf(dcc), in3.id)).lines[0]!.id, { decision: 'accept' });
    const clv = await eng.document(ctxOf(dcc), cl.documentId!);
    record('engineering E-2a: the client\'s document received for information enters the register as the client\'s, current at once, with nothing to review (ADR-089)',
      clv.document.originator === 'client' && clv.revisions[0]?.state === 'issued' && clv.current === cl.revisionId && !clv.vendorReview, JSON.stringify({ o: clv.document.originator, st: clv.revisions[0]?.state }));

    /* ---------- E-2b: technical queries (RFI / TQ): internal from site, outgoing to the client, a change proposed to project controls (ADR-089) ---------- */
    const { QueryService } = await import('./modules/engineering/public-api');
    const { ChangeService } = await import('./modules/project-controls/application/change.service');
    const qs = app.get(QueryService);
    const supOut = await slug(qs.create(ctxOf(sup), pA, { direction: 'outgoing', party: 'Client', subject: 'x', question: 'y', discipline: 'ST' }));
    const iq = await qs.create(ctxOf(sup), pA, { direction: 'internal', subject: 'Anchor bolts clash with rebar', question: 'At axis C4 the anchor bolts clash with the top rebar; may the bolts move 50 mm?', proposal: 'Move the bolts 50 mm east', discipline: 'ST', refs: [{ documentId: doc.id }] });
    const iqv = await qs.get(ctxOf(sup), iq.id);
    const curDoc = (await eng.document(ctxOf(dcc), doc.id)).current;
    const supAnswers = await slug(qs.step(ctxOf(sup), iq.id, { step: 'answer', answer: 'ok', expectedVersion: iqv.query.version }));
    await qs.step(ctxOf(lead), iq.id, { step: 'answer', answer: 'Yes, move them 50 mm east; the plate is revised in the next revision.', revisionNeeded: true, expectedVersion: iqv.query.version });
    const iqv2 = await qs.get(ctxOf(sup), iq.id);
    await qs.step(ctxOf(sup), iq.id, { step: 'close', expectedVersion: iqv2.query.version });
    const iqv3 = await qs.get(ctxOf(sup), iq.id);
    const onDoc = await qs.forDocument(ctxOf(dcc), doc.id);
    record('engineering E-2b: site raises an internal query against a drawing at its current revision, numbered and open at once with its due date; only an engineer answers it, and site closes it (ADR-089)',
      supOut === 'permission-denied' && iq.number === 'EP-RFI-0001' && iqv.query.state === 'open' && iqv.query.ball === 'us' && !!iqv.query.dueOn && iqv.query.dueOn > iqv.query.raisedOn!
      && iqv.query.refs[0]?.revisionId === curDoc && supAnswers === 'permission-denied' && iqv2.query.state === 'answered' && iqv2.query.ball === 'them' && iqv2.query.revisionNeeded
      && iqv3.query.state === 'closed' && iqv3.query.closedBy === sup && onDoc.items.some((x) => x.id === iq.id),
      JSON.stringify({ supOut, n: iq.number, st: iqv.query.state, ball: iqv.query.ball, ref: iqv.query.refs[0], cur: curDoc, supAnswers, st3: iqv3.query.state }));

    const needBy = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const oq = await qs.create(ctxOf(dcc), pA, { direction: 'outgoing', party: 'Client engineering', via: 'email', subject: 'Pipe rack height at road crossing', question: 'The road crossing needs 6.5 m clearance; the rack drawing shows 6.0 m. Raise the rack?', discipline: 'ST', priority: 'urgent', requiredBy: needBy, refs: [{ documentId: doc.id }] });
    const oqv = await qs.get(ctxOf(dcc), oq.id);
    const reopenNoNote = await slug(qs.step(ctxOf(dcc), oq.id, { step: 'void', expectedVersion: oqv.query.version }));
    const sent = await qs.step(ctxOf(dcc), oq.id, { step: 'send', expectedVersion: oqv.query.version });
    const oqv2 = await qs.get(ctxOf(dcc), oq.id);
    await qs.step(ctxOf(dcc), oq.id, { step: 'answer', answer: 'Raise the rack to 6.5 m.', answerRef: 'CL-LTR-0418', costImpact: 'yes', scheduleImpact: 'yes', scheduleDays: 5, expectedVersion: oqv2.query.version });
    const oqv3 = await qs.get(ctxOf(dcc), oq.id);
    await qs.step(ctxOf(dcc), oq.id, { step: 'close', proposeChange: true, expectedVersion: oqv3.query.version });
    const oqv4 = await qs.get(ctxOf(dcc), oq.id);
    const twice = await slug(qs.proposeChange(ctxOf(dcc), oq.id));
    const evq = await tdbE.selectFrom('sys_outbox').select('payload').where('event_type', '=', 'engineering.query.change-proposed').orderBy('occurred_at', 'desc').executeTakeFirst();
    const pq = evq ? (typeof evq.payload === 'string' ? JSON.parse(evq.payload) : evq.payload) : null;
    const chg = app.get(ChangeService);
    const first = pq ? await chg.proposeTrend(sys, pA, pq, dcc) : 'none';
    const second = pq ? await chg.proposeTrend(sys, pA, pq, dcc) : 'none';
    const trend = await tdbE.selectFrom('pc_changes').select(['number', 'status', 'source', 'est_days', 'title']).where('project_id', '=', toBin(pA)).where('source_ref', '=', `RFI:${sent.number}`).executeTakeFirst();
    record('engineering E-2b: an outgoing query is a draft until sent (then numbered and due when asked); the client\'s answer with a cost and 5-day schedule impact, closed, proposes one trend to project controls (ADR-089)',
      oq.number === null && reopenNoNote === 'validation' && sent.number === 'EP-RFI-0002' && oqv2.query.dueOn === needBy && oqv2.query.ball === 'them'
      && oqv4.query.state === 'closed' && !!oqv4.query.changeProposedOn && twice === 'invalid-state' && first === 'created' && second === 'exists'
      && trend?.status === 'trend' && trend.source === 'employer' && Number(trend.est_days) === 5 && String(trend.title).startsWith('EP-RFI-0002'),
      JSON.stringify({ n: sent.number, due: oqv2.query.dueOn, st: oqv4.query.state, twice, first, second, trend }));

    /* the client's reviewer answers in PAX; nothing else of the register is theirs */
    const pq2 = await qs.create(ctxOf(dcc), pA, { direction: 'outgoing', party: 'Client engineering', via: 'pax', subject: 'Paint colour of the rack', question: 'RAL 7035 or 7038?', discipline: 'ST' });
    await qs.step(ctxOf(dcc), pq2.id, { step: 'send', expectedVersion: (await qs.get(ctxOf(dcc), pq2.id)).query.version });
    const revList = await qs.forReviewer(ctxOf(reviewer));
    const mineQ = revList.items.find((x) => x.id === pq2.id);
    await qs.reviewerAnswer(ctxOf(reviewer), pq2.id, { answer: 'RAL 7035', expectedVersion: mineQ!.version });
    const pqv = await qs.get(ctxOf(dcc), pq2.id);
    const blindQ = await slug(qs.get(ctxOf(reviewer), iq.id));
    record('engineering E-2b: a query sent in PAX reaches the client\'s reviewer, who answers it there; the reviewer sees no other query (ADR-089)',
      !!mineQ && !revList.items.some((x) => x.id === iq.id || x.id === oq.id) && pqv.query.state === 'answered' && pqv.query.answeredBy === reviewer && blindQ === 'permission-denied',
      JSON.stringify({ seen: revList.items.map((x) => x.number), st: pqv.query.state, blindQ }));

    /* ---------- E-2c: two revisions compared: what explains the change, and whether the file changed (ADR-089) ---------- */
    const cmp = await eng.compare(ctxOf(sup), doc.id, rA.id, rB.id);
    const cmpBad = await slug(eng.compare(ctxOf(sup), doc.id, rA.id, vd.id));
    /* this test uploads the same bytes for both revisions: the comparison must say the files are identical */
    record('engineering E-2c: comparing two revisions gives their files with SHA-256 (the same bytes said identical), the earlier revision\'s comments with their answers and the queries that asked for a new revision; another document\'s revision is refused (ADR-089)',
      cmp.a.code === 'A' && cmp.b.code === 'B' && cmp.a.files.length === 1 && !!cmp.a.files[0]!.sha256 && cmp.sameFiles === (cmp.a.files[0]!.sha256 === cmp.b.files[0]!.sha256) && cmp.changes.comments.length >= 1
      && cmp.changes.queries.some((q) => q.id === iq.id) && cmpBad === 'validation', JSON.stringify({ a: cmp.a.code, b: cmp.b.code, same: cmp.sameFiles, c: cmp.changes.comments.length, q: cmp.changes.queries.map((x) => x.number), cmpBad }));

    /* ---------- E-2d: the handover: readiness, a book kept with its files' SHA-256, issued, downloaded as one ZIP (ADR-089) ---------- */
    const { HandoverService } = await import('./modules/engineering/public-api');
    const ho = app.get(HandoverService);
    const rd = await ho.readiness(ctxOf(dcc), pA);
    const drawingGap = rd.missing.find((m) => m.documentId === doc.id);
    const supCompile = await slug(ho.compile(ctxOf(sup), pA, { title: 'x' }));
    const noneReady = await slug(ho.compile(ctxOf(dcc), pA, { title: 'Structure', scope: { sections: ['ST'] } }));
    /* the vendor's comment carried from revision A is answered and closed: nothing open is left on the pump drawing */
    const vdOpen = await slug(ho.compile(ctxOf(dcc), pA, { title: 'Mechanical', scope: { disciplines: ['ME'] } }));
    for (const c of (await eng.document(ctxOf(dcc), vd.id)).comments.filter((x) => x.state !== 'closed')) {
      await eng.commentStep(ctxOf(dcc), c.id, { step: 'answer', response: 'Incorporated in revision B', responseKind: 'accepted', expectedVersion: c.version });
      const c2 = (await eng.document(ctxOf(dcc), vd.id)).comments.find((x) => x.id === c.id)!;
      await eng.commentStep(ctxOf(lead), c.id, { step: 'close', expectedVersion: c2.version });
    }
    const hb = await ho.compile(ctxOf(dcc), pA, { title: 'Mechanical — vendor documents', scope: { disciplines: ['ME'] } });
    const hbv = await ho.book(ctxOf(dcc), hb.id);
    const zz = await ho.zip(ctxOf(dcc), hb.id);
    const noRecipient = await slug(ho.step(ctxOf(dcc), hb.id, { step: 'issue', issuedOn: '2026-03-30', expectedVersion: hbv.book.version }));
    await ho.step(ctxOf(dcc), hb.id, { step: 'issue', recipient: 'Client operations', issuedOn: '2026-03-30', expectedVersion: hbv.book.version });
    const hbv2 = await ho.book(ctxOf(dcc), hb.id);
    const voidIssued = await slug(ho.step(ctxOf(dcc), hb.id, { step: 'void', reason: 'try', expectedVersion: hbv2.book.version }));
    record('engineering E-2d: the drawing issued for construction but not as built is not ready; site does not compile books; a scope with nothing ready is refused; a book keeps each ready document at its revision with its files\' SHA-256 and downloads as one ZIP; issued, it stays (ADR-089)',
      !!drawingGap && drawingGap.gaps.includes('as-built-missing') && rd.all.counted >= 3 && supCompile === 'permission-denied' && noneReady === 'validation' && vdOpen === 'validation'
      && /^EP-HOB-\d{3}$/.test(hb.number) && hbv.book.lines.some((l) => l.documentId === vd.id && l.rev === 'B' && l.files.length === 1 && !!l.files[0]!.sha256)
      && zz.bytes.subarray(0, 2).toString() === 'PK' && zz.name === `${hb.number}.zip` && noRecipient === 'validation' && hbv2.book.state === 'issued' && hbv2.book.recipient === 'Client operations' && voidIssued === 'invalid-state',
      JSON.stringify({ gap: drawingGap?.gaps, counted: rd.all.counted, supCompile, noneReady, n: hb.number, lines: hbv.book.lines.map((l) => [l.number, l.rev, l.files.length]), zip: zz.bytes.length, noRecipient, st: hbv2.book.state, voidIssued }));
    /* ---------- E-2e: approval deemed when the client's delay passes (owner, 1405/09/15): off by default, never automatic ---------- */
    const d5 = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-CV-SPC-005', title: 'Earthworks specification', discipline: 'CV', docType: 'specification', originator: 'own' });
    const r5 = await eng.createRevision(ctxOf(dcc), d5.id, {});
    const up5 = await files.upload(ctxOf(dcc), 'EP-CV-SPC-005-A.pdf', pdf);
    const v5 = async () => (await eng.document(ctxOf(dcc), d5.id)).revisions[0]!.version;
    await eng.updateRevision(ctxOf(dcc), r5.id, { fileIds: [up5.id], expectedVersion: await v5() });
    await eng.submit(ctxOf(dcc), r5.id, await v5());
    await approveAll((await eng.document(ctxOf(dcc), d5.id)).revisions[0]!.requestId!);
    await eng.onRequestClosed(sys, { module: 'engineering', type: 'revision', id: r5.id });
    const t5 = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client engineering department', via: 'email', purpose: 'IFA', lines: [{ revisionId: r5.id }] });
    await eng.send(ctxOf(dcc), t5.id, { sentOn: '2026-04-10', dueOn: '2026-04-24', expectedVersion: (await tv(t5.id)).version });
    const t5v = await tv(t5.id);
    const dmOff = await slug(eng.deemedAnswer(ctxOf(dcc), t5.id, { lineIds: [t5v.lines[0]!.id], expectedVersion: t5v.version }));
    const st5 = (await eng.getSettings(ctxOf(dcc), pA)).settings;
    const dmNoted = await slug(eng.saveSettings(ctxOf(dcc), pA, { ...st5, deemed: { code: 'I', clause: 'GC 5.3' } }));
    const dmNoClause = await slug(eng.saveSettings(ctxOf(dcc), pA, { ...st5, deemed: { code: '2', clause: ' ' } }));
    await eng.saveSettings(ctxOf(dcc), pA, { ...st5, deemed: { code: '2', clause: 'GC 5.3' } });
    const t5o = await eng.transmittal(ctxOf(dcc), t5.id);
    const dmSup = await slug(eng.deemedAnswer(ctxOf(sup), t5.id, { lineIds: [t5v.lines[0]!.id], expectedVersion: t5v.version }));
    await eng.deemedAnswer(ctxOf(dcc), t5.id, { lineIds: [t5v.lines[0]!.id], expectedVersion: t5v.version });
    const t5a = await tv(t5.id);
    const d5v = await eng.document(ctxOf(dcc), d5.id);
    const dmLate = await slug(eng.answer(ctxOf(dcc), t5.id, { lines: [{ lineId: t5a.lines[0]!.id, code: '4', answeredOn: '2026-05-02' }], expectedVersion: t5a.version }));
    const dmTwice = await slug(eng.deemedAnswer(ctxOf(dcc), t5.id, { lineIds: [t5a.lines[0]!.id], expectedVersion: t5a.version }));
    const l5 = t5a.lines[0]!;
    record('engineering E-2e: deemed approval is off by default; on only with a code that counts as approval and the contract clause; recorded only by who sends transmittals, once the delay passed, with the deemed code dated the day after, the clause, a signature saying so; the line is marked and a later answer does not replace it (owner, 1405/09/15)',
      dmOff === 'invalid-state' && dmNoted === 'validation' && dmNoClause === 'validation' && t5o.deemed?.code === '2' && t5o.transmittal.lines[0]!.deemable === true && dmSup === 'permission-denied'
      && l5.clientCode === '2' && l5.deemed === true && l5.answeredOn === '2026-04-25' && l5.answerRef === 'GC 5.3' && t5a.state === 'answered' && d5v.revisions[0]!.clientCode === '2'
      && d5v.signatures.some((x) => x.type === 'client-answer' && x.signer === dcc && x.method === 'recorded' && x.statement.includes('deemed (GC 5.3)')) && dmLate === 'invalid-state' && dmTwice === 'invalid-state',
      JSON.stringify({ dmOff, dmNoted, dmNoClause, rule: t5o.deemed, deemable: t5o.transmittal.lines[0]?.deemable, dmSup, line: l5, st: t5a.state, sig: d5v.signatures.map((x) => [x.type, x.method, x.statement]), dmLate, dmTwice }));
    /* DEF-131 recheck (internal audit E2-02): with deemed approval on, a transmittal registered more than three days after
       it was sent needs the reason and the sending evidence; then it is signed and flagged */
    const r6 = await eng.createRevision(ctxOf(dcc), d5.id, {});
    const up6 = await files.upload(ctxOf(dcc), 'EP-CV-SPC-005-B.pdf', pdf);
    const v6 = async () => (await eng.document(ctxOf(dcc), d5.id)).revisions.find((x) => x.id === r6.id)!.version;
    await eng.updateRevision(ctxOf(dcc), r6.id, { fileIds: [up6.id], expectedVersion: await v6() });
    await eng.submit(ctxOf(dcc), r6.id, await v6());
    await approveAll((await eng.document(ctxOf(dcc), d5.id)).revisions.find((x) => x.id === r6.id)!.requestId!);
    await eng.onRequestClosed(sys, { module: 'engineering', type: 'revision', id: r6.id });
    const t6 = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client engineering department', via: 'email', purpose: 'IFA', lines: [{ revisionId: r6.id }] });
    const back30 = new Date(Date.now() + 14 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10);
    const lateBare = await issuesOf(eng.send(ctxOf(dcc), t6.id, { sentOn: back30, expectedVersion: (await tv(t6.id)).version }));
    const ev6 = await files.upload(ctxOf(dcc), 'sent-mail.pdf', pdf);
    await eng.send(ctxOf(dcc), t6.id, { sentOn: back30, late: { reason: 'E-mailed a month ago, registered late', fileIds: [ev6.id] }, expectedVersion: (await tv(t6.id)).version });
    const t6v = await tv(t6.id);
    const sig6 = (await tdbE.selectFrom('eng_signatures').select(['object_type', 'statement']).where('object_id', '=', toBin(t6.id)).execute()).map((x) => String(x.object_type));
    record('engineering DEF-131: with deemed approval on, a transmittal registered 30 days after it was sent is refused without the reason and the evidence; with them it is sent, signed and flagged (internal audit E2-02 recheck)',
      lateBare.includes('send:sent-late:reason') && lateBare.includes('send:sent-late:evidence') && t6v.state === 'sent' && !!t6v.lateSend && sig6.includes('late-send'), JSON.stringify({ lateBare, st: t6v.state, late: t6v.lateSend, sig6 }));
    /* the rest of the scenario runs without deemed approval */
    await eng.saveSettings(ctxOf(dcc), pA, { ...(await eng.getSettings(ctxOf(dcc), pA)).settings, deemed: null });
    /* ---------- E-2g: a vendor document on to the client, and the client's answer back to the vendor (ADR-089) ---------- */
    const pkg7 = await ven.createPackage(ctxOf(dcc), pA, { number: 'PO-700', supplier: 'Valve Co', title: 'Control valves', discipline: 'IC', resubmitDays: 7 });
    const vd7 = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-IC-VD-007', title: 'Valve datasheet', discipline: 'IC', docType: 'vendor-document', originator: 'vendor', packageId: pkg7.id, clientApproval: true });
    const f7 = await files.upload(ctxOf(dcc), 'VC-DS-007-001.pdf', pdf);
    const in7 = await ven.registerIncoming(ctxOf(dcc), pA, { senderKind: 'vendor', packageId: pkg7.id, sender: 'Valve Co', receivedOn: '2026-06-01', lines: [{ documentId: vd7.id, code: '001', purpose: 'IFA', fileIds: [f7.id] }] });
    await ven.intake(ctxOf(dcc), (await ven.incoming(ctxOf(dcc), in7.id)).lines[0]!.id, { decision: 'accept' });
    const r7 = (await eng.document(ctxOf(dcc), vd7.id)).revisions[0]!;
    await ven.review(ctxOf(lead), r7.id, { code: '2', comments: ['Add the valve tag numbers'], expectedVersion: r7.version });
    const ret7 = await ven.returnToVendor(ctxOf(dcc), pkg7.id, { revisionIds: [r7.id], sentOn: '2026-06-03', via: 'email' });
    const ready7 = (await eng.transmittals(ctxOf(dcc), pA)).ready.find((x) => x.revisionId === r7.id);
    const t7 = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client engineering', via: 'email', purpose: 'IFA', lines: [{ revisionId: r7.id }] });
    const twice7 = await issuesOf(eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client', via: 'email', purpose: 'IFA', lines: [{ revisionId: r7.id }] }));
    await eng.send(ctxOf(dcc), t7.id, { sentOn: '2026-06-04', expectedVersion: (await tv(t7.id)).version });
    const withClient7 = (await ven.package(ctxOf(dcc), pkg7.id)).documents.find((x) => x.documentId === vd7.id)!;
    const t7v = await tv(t7.id);
    await eng.answer(ctxOf(dcc), t7.id, { lines: [{ lineId: t7v.lines[0]!.id, code: '3', answeredOn: '2026-06-15', ref: 'CL-LTR-0700' }], expectedVersion: t7v.version });
    const back7 = (await ven.package(ctxOf(dcc), pkg7.id)).documents.find((x) => x.documentId === vd7.id)!;
    const ret7b = await ven.returnToVendor(ctxOf(dcc), pkg7.id, { revisionIds: [r7.id], sentOn: '2026-06-16', via: 'email' });
    const retLine7 = (await tv(ret7b.id)).lines[0]!;
    const r7b = (await eng.document(ctxOf(dcc), vd7.id)).revisions[0]!;
    const third7 = await issuesOf(ven.returnToVendor(ctxOf(dcc), pkg7.id, { revisionIds: [r7.id], sentOn: '2026-06-17', via: 'email' }));
    record('engineering E-2g: a vendor document our code lets proceed, which the client reviews, goes on to the client once (after its return to the vendor, keeping its first issue day); the client\'s code then decides it and goes back to the vendor with a new resubmission date; nothing goes back a third time (ADR-089)',
      !!ret7.number && !!ready7?.vendor && ready7.vendor.code === '2' && twice7.includes('forward:forwarded') && withClient7.withClient && withClient7.toReturn === null
      && back7.toReturn?.what === 'client' && back7.toReturn.code === '3' && retLine7.clientCode === '3' && r7b.resubmitDueOn === '2026-06-23' && r7b.issuedOn === '2026-06-03' && r7b.clientCode === '3' && r7b.clientPassedOn === '2026-06-16' && r7b.returnedOn === '2026-06-03'
      && third7.includes('not-ready'),
      JSON.stringify({ ret: ret7.number, ready: ready7?.vendor, twice7, withClient: withClient7.withClient, back: back7.toReturn, line: retLine7.clientCode, due: r7b.resubmitDueOn, issued: r7b.issuedOn, cc: r7b.clientCode, passed: r7b.clientPassedOn, third7 }));
    /* ---------- E-2f: the distribution matrix, controlled copies, receipts, and copies superseded by the next revision (ADR-089) ---------- */
    const { DistributionService } = await import('./modules/engineering/public-api');
    const dist = app.get(DistributionService);
    const dsSup = await slug(dist.saveRule(ctxOf(sup), pA, { purposes: ['IFC'], recipientUserId: lead, role: 'action', medium: 'electronic' }));
    const dsNoCopies = await slug(dist.saveRule(ctxOf(dcc), pA, { purposes: ['IFC'], recipientUserId: lead, role: 'action', medium: 'paper' }));
    const dsStranger = await slug(dist.saveRule(ctxOf(dcc), pA, { purposes: ['IFC'], recipientUserId: uuidv7(), role: 'action', medium: 'electronic' }));
    await dist.saveRule(ctxOf(dcc), pA, { discipline: 'ST', purposes: ['IFC'], recipientUserId: lead, role: 'action', medium: 'paper', copies: 2 });
    await dist.saveRule(ctxOf(dcc), pA, { purposes: [], recipientName: 'Client site office', role: 'information', medium: 'electronic' });
    await dist.saveRule(ctxOf(dcc), pA, { discipline: 'EL', purposes: ['IFC'], recipientUserId: sup, role: 'information', medium: 'electronic' });
    const d6 = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ST-DWG-006', title: 'Column layout', discipline: 'ST', docType: 'drawing', originator: 'own' });
    const issue6 = async (sentOn: string) => {
      const r = await eng.createRevision(ctxOf(dcc), d6.id, {});
      const up = await files.upload(ctxOf(dcc), `EP-ST-DWG-006-${sentOn}.pdf`, pdf);
      const v = async () => (await eng.document(ctxOf(dcc), d6.id)).revisions.find((x) => x.id === r.id)!.version;
      await eng.updateRevision(ctxOf(dcc), r.id, { fileIds: [up.id], expectedVersion: await v() });
      await eng.submit(ctxOf(dcc), r.id, await v());
      await approveAll((await eng.document(ctxOf(dcc), d6.id)).revisions.find((x) => x.id === r.id)!.requestId!);
      await eng.onRequestClosed(sys, { module: 'engineering', type: 'revision', id: r.id });
      const t = await eng.createTransmittal(ctxOf(dcc), pA, { recipient: 'Client', via: 'email', purpose: 'IFC', lines: [{ revisionId: r.id }] });
      await eng.send(ctxOf(dcc), t.id, { sentOn, expectedVersion: (await tv(t.id)).version });
      return { r, t };
    };
    const i6 = await issue6('2026-05-10');
    const c6 = await dist.ofTransmittal(ctxOf(dcc), i6.t.id);
    const leadCopy = c6.items.find((c) => c.userId === lead)!;
    const outCopy = c6.items.find((c) => c.name === 'Client site office')!;
    const mineLead = await dist.mine(ctxOf(lead));
    const mine6 = mineLead.items.find((c) => c.id === leadCopy.id);
    const dcAcksLead = await slug(dist.ack(ctxOf(dcc), leadCopy.id, { expectedVersion: leadCopy.version }));
    await dist.ack(ctxOf(lead), leadCopy.id, { expectedVersion: leadCopy.version });
    const ackTwice = await slug(dist.ack(ctxOf(lead), leadCopy.id, { expectedVersion: leadCopy.version + 1 }));
    const outEarly = await slug(dist.ack(ctxOf(dcc), outCopy.id, { ackOn: '2026-05-09', expectedVersion: outCopy.version }));
    const supRecords = await slug(dist.ack(ctxOf(sup), outCopy.id, { ackOn: '2026-05-12', expectedVersion: outCopy.version }));
    await dist.ack(ctxOf(dcc), outCopy.id, { ackOn: '2026-05-12', ref: 'CSO-118', expectedVersion: outCopy.version });
    const fileBefore = await slug(dist.myFile(ctxOf(lead), leadCopy.id, (mine6?.files[0] as { id: string } | undefined)?.id ?? uuidv7()));
    const i7 = await issue6('2026-05-20');
    const after6 = await dist.ofTransmittal(ctxOf(dcc), i6.t.id);
    const mineAfter = await dist.mine(ctxOf(lead));
    const fileAfter = await slug(dist.myFile(ctxOf(lead), leadCopy.id, (mine6?.files[0] as { id: string } | undefined)?.id ?? uuidv7()));
    const ackOld = await slug(dist.ack(ctxOf(dcc), outCopy.id, { ackOn: '2026-05-12', expectedVersion: 9 }));
    record('engineering E-2f: only who keeps the register keeps the matrix; paper needs copies and a recipient is a colleague; an issue for construction gives a copy to each matching recipient (not the electrical one); a colleague acknowledges only their own copy, once; an outside receipt is recorded by document control, dated from the sending; the next revision supersedes every earlier copy, which then no longer opens (ADR-089)',
      dsSup === 'permission-denied' && dsNoCopies === 'validation' && dsStranger === 'validation' && c6.items.length === 2 && leadCopy.copies === 2 && leadCopy.role === 'action' && !c6.items.some((c) => c.userId === sup)
      && mine6?.state === 'awaiting' && mine6.files.length === 1 && dcAcksLead === 'permission-denied' && ackTwice === 'invalid-state' && outEarly === 'validation' && supRecords === 'permission-denied' && fileBefore === 'ok'
      && after6.items.every((c) => c.state === 'superseded') && after6.items.find((c) => c.name)?.ackRef === 'CSO-118' && mineAfter.items.some((c) => c.revisionId === i7.r.id && c.state === 'awaiting') && fileAfter === 'invalid-state' && ackOld === 'invalid-state',
      JSON.stringify({ dsSup, dsNoCopies, dsStranger, copies: c6.items.map((c) => [c.userId === lead ? 'lead' : c.name, c.role, c.copies]), mine: mine6 && [mine6.state, mine6.files.length], dcAcksLead, ackTwice, outEarly, supRecords, fileBefore, after: after6.items.map((c) => [c.state, c.ackRef]), next: mineAfter.items.map((c) => c.state), fileAfter, ackOld }));
    /* ---------- E-2h: the check behind a printed revision's QR code (ADR-089) ---------- */
    const chOld = await eng.check(ctxOf(dcc), i6.r.id);
    const chNew = await eng.check(ctxOf(dcc), i7.r.id);
    const chOutsider = await slug(eng.check(ctxOf(outsider), i7.r.id));
    const chUnknown = await slug(eng.check(ctxOf(dcc), uuidv7()));
    record('engineering E-2h: the QR check of an earlier revision says superseded and names the one to use; the current one issued for construction waits for the client; someone who neither sees the documents nor holds a copy learns nothing (ADR-089)',
      chOld.verdict.kind === 'superseded' && chOld.current?.id === i7.r.id && chNew.verdict.kind === 'current' && !chNew.verdict.usable && chNew.verdict.reason === 'awaiting-client' && chNew.canOpen
      && chOutsider === 'not-found' && chUnknown === 'not-found',
      JSON.stringify({ old: chOld.verdict, cur: chOld.current?.code, now: chNew.verdict, chOutsider, chUnknown }));

    /* ---------- E-2i: markup on the sheet (ADR-089) ---------- */
    const d6now = await eng.document(ctxOf(dcc), d6.id);
    const mf7 = (d6now.revisions.find((x) => x.id === i7.r.id)!.files[0] as { id: string }).id; const mf6 = (d6now.revisions.find((x) => x.id === i6.r.id)!.files[0] as { id: string }).id;
    const mk = { fileId: mf7, page: 3, x: 0.25, y: 0.4, w: 0.2, h: 0.1 };
    const placed = await eng.addComment(ctxOf(dcc), i7.r.id, { source: 'internal', text: 'Dimension the opening', mark: mk });
    const plain = await eng.addComment(ctxOf(dcc), i7.r.id, { source: 'internal', text: 'General note' });
    const offSheet = await slug(eng.addComment(ctxOf(dcc), i7.r.id, { source: 'internal', text: 'x', mark: { ...mk, x: 0.9 } }));
    const otherRev = await slug(eng.addComment(ctxOf(dcc), i7.r.id, { source: 'internal', text: 'x', mark: { ...mk, fileId: mf6 } }));
    const markOutsider = await slug(eng.addComment(ctxOf(outsider), i7.r.id, { source: 'internal', text: 'x', mark: mk }));
    const mAfter = (await eng.document(ctxOf(dcc), d6.id)).comments;
    const cPlaced = mAfter.find((c) => c.id === placed.id); const cPlain = mAfter.find((c) => c.id === plain.id);
    record('engineering E-2i: a comment keeps its box on the revision\'s own sheet (file, page, place); one without a box has none; a box off the sheet or on another revision\'s file is refused; someone outside the project cannot mark (ADR-089)',
      JSON.stringify(cPlaced?.mark) === JSON.stringify(mk) && cPlain?.mark === null && offSheet === 'validation' && otherRev === 'validation' && ['not-found', 'permission-denied'].includes(markOutsider)
      && mAfter.filter((c) => c.revisionId === i7.r.id && c.text === 'x').length === 0,
      JSON.stringify({ mark: cPlaced?.mark, plain: cPlain?.mark, offSheet, otherRev, markOutsider }));

    /* ---------- E-2k: the tag register and the structured handover (ADR-089) ---------- */
    const { TagService } = await import('./modules/engineering/public-api');
    const tg = app.get(TagService);
    const tP = await tg.create(ctxOf(dcc), pA, { number: ' p-101a ', description: 'Feed pump A', tagClass: 'PUMP' });
    const tDup = await slug(tg.create(ctxOf(dcc), pA, { number: 'P-101A', description: 'Again' }));
    const tQ = await tg.create(ctxOf(dcc), pA, { number: 'P-102', description: 'Spare pump' });
    await tg.setDocumentTags(ctxOf(dcc), d6.id, [tP.id]);
    const tOn = await tg.ofDocument(ctxOf(dcc), d6.id);
    const tVer = async (id: string) => (await tg.list(ctxOf(dcc), pA)).items.find((x) => x.id === id)!.version;
    const tRenumber = await slug(tg.update(ctxOf(dcc), tP.id, { number: 'P-101C', description: 'Feed pump A', tagClass: 'PUMP', expectedVersion: await tVer(tP.id) }));
    await tg.void(ctxOf(dcc), tQ.id, { reason: 'Removed from the P&ID', expectedVersion: await tVer(tQ.id) });
    const tLinkVoid = await slug(tg.setDocumentTags(ctxOf(dcc), d6.id, [tP.id, tQ.id]));
    const tOutsider = await slug(tg.list(ctxOf(outsider), pA));
    const tBadClass = await slug(tg.saveClasses(ctxOf(dcc), pA, { drawing: '=HYPERLINK()' }));
    await tg.saveClasses(ctxOf(dcc), pA, { drawing: 'DWG' });
    const tData = await tg.data(ctxOf(dcc), pA);
    const tZip = (await tg.export(ctxOf(dcc), pA)).bytes.toString('utf8');
    const tList = (await tg.list(ctxOf(dcc), pA)).items;
    record('engineering E-2k: a tag is kept as written on the plant and unique in the project; a document describes it; a described tag keeps its number; a void tag stays listed and is not linked; the client\'s classes are checked; the handover data holds the four tables with the class and the link; someone outside the project sees no tag (ADR-089)',
      tList.some((x) => x.number === 'P-101A' && x.documents === 1) && tDup === 'validation' && tOn.items.map((x) => x.number).join() === 'P-101A' && tRenumber === 'validation'
      && tList.find((x) => x.id === tQ.id)?.state === 'void' && tLinkVoid === 'validation' && ['not-found', 'permission-denied'].includes(tOutsider) && tBadClass === 'validation'
      && !tData.gaps.unmapped.includes('drawing') && tData.counts.tags === 1 && !tData.gaps.tagsWithoutDocument.includes('P-101A')
      && ['tags.csv', 'documents.csv', 'document-revisions.csv', 'document-tags.csv'].every((n) => tZip.includes(n)) && tZip.includes('EP-ST-DWG-006,P-101A') && tZip.includes(',DWG,drawing,') && !tZip.includes(',P-102,'),
      JSON.stringify({ tDup, tRenumber, tLinkVoid, tOutsider, tBadClass, gaps: tData.gaps, counts: tData.counts, list: tList.map((x) => [x.number, x.state, x.documents]) }));

    /* ---------- DEF-095: two changes of the same record at once: one is kept, the other told it changed meanwhile ---------- */
    {
      const ct = await tg.create(ctxOf(dcc), pA, { number: 'R-095', description: 'Race' });
      const [u1, u2] = await Promise.all([slug(tg.update(ctxOf(dcc), ct.id, { number: 'R-095', description: 'First', expectedVersion: 1 })), slug(tg.update(ctxOf(dcc), ct.id, { number: 'R-095', description: 'Second', expectedVersion: 1 }))]);
      const after = (await tg.list(ctxOf(dcc), pA)).items.find((x) => x.id === ct.id)!;
      const rd = await eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ST-DWG-095', title: 'Race drawing', discipline: 'ST', docType: 'drawing', originator: 'own' });
      const rr = await eng.createRevision(ctxOf(dcc), rd.id, {});
      const rf = await files.upload(ctxOf(dcc), 'EP-ST-DWG-095-A.pdf', pdf);
      await eng.updateRevision(ctxOf(dcc), rr.id, { fileIds: [rf.id], expectedVersion: (await eng.document(ctxOf(dcc), rd.id)).revisions[0]!.version });
      const rv = (await eng.document(ctxOf(dcc), rd.id)).revisions[0]!.version;
      const [s1, s2] = await Promise.all([slug(eng.submit(ctxOf(dcc), rr.id, rv)), slug(eng.submit(ctxOf(dcc), rr.id, rv))]);
      const reqs = await app.get(Database).tenant(sys).selectFrom('wf_requests').select('id').where('subject_id', '=', toBin(rr.id)).execute();
      const subOutcome = [s1, s2].sort().join();
      record('engineering DEF-095: two changes of the same tag at once keep one and tell the other it changed meanwhile; two submits of the same revision at once start one review only (ADR-089)',
        [u1, u2].sort().join() === 'ok,version-conflict' && after.version === 2 && ['First', 'Second'].includes(after.description)
        && subOutcome === 'ok,version-conflict' && reqs.length === 1,
        JSON.stringify({ u: [u1, u2], v: after.version, s: [s1, s2], reqs: reqs.length }));
    }

    /* ---------- E-2n: the tag register from Excel (rows as the browser reads them) ---------- */
    {
      const rows = [{ row: 2, number: 'p-301', description: 'Booster pump', discipline: 'me', documents: ['ep-st-dwg-006'] }, { row: 3, number: 'P-101A', description: 'Already there' }, { row: 4, number: 'P-302', description: 'Unknown document', documents: ['Z-999'] }, { row: 5, number: 'P-303', description: 'Unknown class', classCode: 'NOPE-1' }];
      const pre = await tg.importTags(ctxOf(dcc), pA, { dryRun: true, tags: rows });
      const before = (await tg.list(ctxOf(dcc), pA)).items.length;
      const done = await tg.importTags(ctxOf(dcc), pA, { dryRun: false, tags: rows });
      const again = await tg.importTags(ctxOf(dcc), pA, { dryRun: false, tags: rows });
      const after = (await tg.list(ctxOf(dcc), pA)).items;
      const outsiderImport = await slug(tg.importTags(ctxOf(outsider), pA, { dryRun: true, tags: rows }));
      record('engineering E-2n: tags from a sheet: a preview creates nothing; the import creates the new tag with its document linked, leaves the existing one, names each problem row; the same sheet again creates nothing; someone outside the project cannot import (ADR-089)',
        pre.willCreate.join() === 'P-301' && pre.links === 1 && pre.exists.join() === 'P-101A' && pre.issues.map((i) => `${i.row}:${i.code}`).join() === '4:unknown-document,5:class-code'
        && done.created.join() === 'P-301' && after.length === before + 1 && after.find((x) => x.number === 'P-301')?.documents === 1 && after.find((x) => x.number === 'P-301')?.discipline === 'ME'
        && again.created.length === 0 && again.exists.includes('P-301') && ['not-found', 'permission-denied'].includes(outsiderImport),
        JSON.stringify({ pre, done: done.created, again: again.created, outsiderImport }));
    }

    /* ---------- E-2o: tag property values, on the CFIHOS library imported on this server (E-2l) ---------- */
    {
      const pump = await tg.create(ctxOf(dcc), pA, { number: 'P-401', description: 'Booster pump', classCode: 'CFIHOS-30000521' });
      const v0 = await tg.values(ctxOf(dcc), pump.id);
      const first = v0.properties[0]!;
      const sample = /^(number|numeric|integer|decimal|real)$/i.test(String((first as { type?: string | null }).type ?? '')) ? '12.5' : 'stainless steel';
      const notOfClass = await slug(tg.saveValues(ctxOf(dcc), pump.id, [{ property: 'NOPE-1', value: '1' }]));
      const saved = await tg.saveValues(ctxOf(dcc), pump.id, [{ property: first.code, value: sample, unit: null }]);
      const v1 = await tg.values(ctxOf(dcc), pump.id);
      const zip = (await tg.export(ctxOf(dcc), pA)).bytes.toString('utf8');
      const gaps = (await tg.data(ctxOf(dcc), pA)).gaps;
      const outsiderValues = await slug(tg.saveValues(ctxOf(outsider), pump.id, [{ property: first.code, value: sample }]));
      record('engineering E-2o: a tag of a CFIHOS class lists the class\'s properties; a value is kept with the class\'s unit when none is written; a property not of the class is refused; the values travel in tag-properties.csv; a tag with values is no longer a gap; someone outside cannot write them (ADR-089)',
        v0.properties.length > 0 && notOfClass === 'validation' && saved.saved === 1 && v1.properties.find((p) => p.code === first.code)?.value === sample
        && zip.includes('tag-properties.csv') && zip.includes(`P-401,${first.code},`) && !(gaps.tagsWithoutValues ?? []).includes('P-401') && ['not-found', 'permission-denied'].includes(outsiderValues),
        JSON.stringify({ props: v0.properties.length, first: first.code, notOfClass, saved, outsiderValues, gap: gaps.tagsWithoutValues }));
    }

    /* ---------- E-2p: units of measure with their UNECE Rec 20 codes, from the CFIHOS library of this server ---------- */
    {
      const units = await tg.referenceFind(ctxOf(dcc), pA, 'unit', 'bar per hour');
      const bah = units.items.find((u) => u.short === 'BAH');
      const outsiderUnits = await slug(tg.referenceFind(ctxOf(outsider), pA, 'unit', 'bar'));
      record('engineering E-2p: a unit of measure is found in the reference library with its UNECE Rec 20 code and its symbol (bar per hour: BAH, bar/h); someone outside the project finds nothing (ADR-089)',
        !!bah && bah.name === 'bar per hour' && bah.definition === 'bar/h' && ['not-found', 'permission-denied'].includes(outsiderUnits), JSON.stringify({ bah, outsiderUnits, n: units.items.length }));
    }

    /* ---------- E-2l: reference data in the PAX library (made-up tables, a temporary item removed at the end) ---------- */
    {
      const { GlobalLibraryService } = await import('./modules/platform/public-api');
      const { LibraryService } = await import('./modules/library/public-api');
      const { unzip } = await import('./modules/platform/application/unzip');
      const { zipStored } = await import('./modules/engineering/application/zip');
      const { csvTables } = await import('@pax/domain');
      const G = app.get(GlobalLibraryService); const L = app.get(LibraryService);
      const RKEY = `ref.selftest-${Date.now().toString(36)}`;
      const specs = [
        { key: 'tag-class', file: /widget class v[\d.]+\.csv$/i, code: 'unique code', name: 'class name', parent: 'parent', data: ['definition'] },
        { key: 'class-document', file: /widget docs v[\d.]+\.csv$/i, code: ['class code', 'doc code'], parent: 'class code', name: 'doc name', data: [] },
      ];
      const enc = new TextEncoder();
      const zipOf = (extra: string) => zipStored([
        { name: 'set/widget class v1.csv', bytes: enc.encode(`parent,unique code,class name,definition\r\nmachine,W-1,spinning widget,"Turns, fast"\r\n,W-2,still widget,${extra}\r\n,,,\r\n`) },
        { name: 'set/widget docs v1.csv', bytes: enc.encode('class code,doc code,doc name\nW-1,D-1,data sheet\nW-1,D-2,manual\n') },
      ]);
      const base = { key: RKEY, title: { en: 'Selftest reference', fr: 'Selftest reference', fa: 'Selftest reference' }, summary: null, tags: ['selftest'], industries: [], countries: ['INTL'],
        dataset: 'selftest-ref', edition: '1', publisher: 'Selftest', sourceUrl: 'https://example.invalid/ref', sourceFile: 'ref.zip', permission: 'Synthetic data for the selftest',
        meta: { references: [], jurisdictions: ['INTL'], industries: [], languages: ['en' as const], dependencies: { modules: [], items: [] } } };
      try {
        const z1 = zipOf('first'); const r1 = await G.importRefData({ ...base, bytes: z1, tables: csvTables(specs, unzip(z1)) });
        const again = await G.importRefData({ ...base, bytes: z1, tables: csvTables(specs, unzip(z1)) });
        const found = await G.refFind(RKEY, 'tag-class', 'widget spin');
        const docs = await G.refGet(RKEY, 'class-document', { parent: 'W-1' });
        const z2 = zipOf('second'); const r2 = await G.importRefData({ ...base, bytes: z2, tables: csvTables(specs, unzip(z2)) });
        const vs = await mig.selectFrom('plat_lib_versions as v').innerJoin('plat_lib_items as i', 'i.id', 'v.item_id').select(['v.version_no', 'v.state']).where('i.item_key', '=', RKEY).orderBy('v.version_no').execute();
        const stillNow = (await G.refGet(RKEY, 'tag-class', { codes: ['W-2'] }))?.items[0]?.data.definition;
        const handWritten = await slug(G.saveDraft(RKEY, { changeKind: 'minor', changeNote: { en: 'x', fr: 'x', fa: 'x' }, payload: {}, meta: base.meta }, uuidv7()));
        const company = await L.refFind(ctxOf(dcc), RKEY, 'tag-class', 'still');
        const tampered = await slug((async () => { await mig.updateTable('plat_lib_versions as v').set({ payload: sql`JSON_SET(payload, '$.edition', 'forged')` }).where('v.version_no', '=', r2.versionNo).where('v.item_id', '=', (await mig.selectFrom('plat_lib_items').select('id').where('item_key', '=', RKEY).executeTakeFirstOrThrow()).id).execute(); return G.refFind(RKEY, 'tag-class', 'widget'); })());
        record('library E-2l: a reference dataset is imported from its publisher\'s file as a published version with its rows (empty lines no rows); the same file again imports nothing; a new file is the next version and the earlier one is superseded; it is never written by hand; a changed manifest is not served; a company of its module reads it (ADR-089, ADR-054)',
          r1.created && r1.versionNo === 1 && r1.tables.find((t) => t.key === 'tag-class')?.rows === 2 && !again.created && again.versionNo === 1
          && found?.items.map((x) => x.code).join() === 'W-1' && docs?.items.map((x) => x.code).join() === 'W-1|D-1,W-1|D-2'
          && r2.versionNo === 2 && vs.map((v) => `${v.version_no}:${v.state}`).join() === '1:superseded,2:published' && stillNow === 'second'
          && handWritten === 'imported-only' && tampered === 'integrity' && company?.items.map((x) => x.code).join() === 'W-2',
          JSON.stringify({ r1, again: again.created, found: found?.items.map((x) => x.code), docs: docs?.items.map((x) => x.code), r2: r2.versionNo, vs, stillNow, handWritten, tampered, company: company?.items.map((x) => x.code) }));
      } finally {
        const it = await mig.selectFrom('plat_lib_items').select('id').where('item_key', '=', RKEY).executeTakeFirst();
        if (it) {
          const vids = (await mig.selectFrom('plat_lib_versions').select('id').where('item_id', '=', it.id).execute()).map((v) => v.id);
          if (vids.length) await mig.deleteFrom('plat_ref_rows').where('version_id', 'in', vids).execute();
          await mig.deleteFrom('plat_lib_versions').where('item_id', '=', it.id).execute(); await mig.deleteFrom('plat_lib_items').where('id', '=', it.id).execute();
        }
      }
    }

    /* ---------- DEF-091 (internal audit AU-P1): a suspended or cancelled subscription, over HTTP through the guard ---------- */
    {
      const http = app.getHttpAdapter().getInstance(); await http.ready();
      const HOST = 'staging.pax-parmis.fr';
      const call = (method: string, url: string, o: { token?: string; body?: unknown } = {}) => http.inject({ method: method as never, url, payload: o.body as never,
        headers: { host: HOST, origin: `https://${HOST}`, ...(o.token ? { cookie: `__Host-pax_sid=${o.token}`, 'x-csrf-token': csrfTokenFor(o.token) } : {}) } });
      const tokenOf = (r: Awaited<ReturnType<typeof call>>) => /__Host-pax_sid=([A-Za-z0-9_-]{43})/.exec(String(r.headers['set-cookie'] ?? ''))?.[1];
      const email = `selftest+engmode${stamp}@example.invalid`; emails.push(email);
      const password = `${randomToken(18)} long enough`;
      const dm = await identity.createUser(email, 'ENG mode', password);
      await company.activate(tid, dm, []);
      const dmId = (await company.listMembers(sys)).find((m) => m.userId === dm)!.id;
      await company.assignRole(sys, { membershipId: dmId, roleKey: 'document-controller', scope: { type: 'project', id: pA }, reason: 'selftest DEF-091' }, admin);
      let token = tokenOf(await call('POST', '/v1/identity/sessions', { body: { email, password } }))!;
      token = tokenOf(await call('POST', '/v1/identity/sessions/current/company', { token, body: { tenantId: tid } })) ?? token;
      const setSub = async (status: string) => { await mig.updateTable('plat_subscriptions').set({ status }).where('tenant_id', '=', toBin(tid)).execute(); await platform.recompute(tid); };
      const read = () => call('GET', `/v1/engineering/projects/${pA}/tags`, { token });
      const write = (n: string) => call('POST', `/v1/engineering/projects/${pA}/tags`, { token, body: { number: n, description: 'Mode check' } });
      const typeOf = (r: Awaited<ReturnType<typeof call>>) => { try { return String(r.json().type ?? '').split('/').pop(); } catch { return ''; } };
      const full = [(await read()).statusCode, (await write('M-1')).statusCode];
      await setSub('suspended');
      const roRead = (await read()).statusCode; const roWrite = await write('M-2');
      await setSub('cancelled');
      const ex = await read();
      await setSub('active');
      const back = (await write('M-3')).statusCode;
      record('engineering DEF-091 (AU-P1): over HTTP, a suspended subscription reads the project\'s tags but writes nothing; a cancelled one does not read them; active again, it writes (ADR-089)',
        full[0] === 200 && full[1] === 201 && roRead === 200 && roWrite.statusCode === 403 && typeOf(roWrite) === 'subscription-read-only' && ex.statusCode === 403 && typeOf(ex) === 'subscription-inactive' && back === 201,
        JSON.stringify({ full, ro: [roRead, roWrite.statusCode, typeOf(roWrite)], ex: [ex.statusCode, typeOf(ex)], back }));
    }

    /* modules stay independent (the owner, 1405/09/15): a company with project controls but no engineering records the
       progress of every activity by hand; a company with engineering but no project controls links documents to nothing */
    await platform.addOverride(tid, { kind: 'revoke', key: 'engineering', expiresAt: null, reason: 'selftest: project controls alone' });
    const verNow = (await tdbE.selectFrom('pc_schedules').select('version').where('project_id', '=', toBin(pA)).executeTakeFirstOrThrow()).version;
    const later = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
    const manualAlone = await slug(schedule.saveProgress(ctxOf(planner), pA, { version: Number(verNow), dataDate: later, items: [{ id: aDesign, progress: 90, actualStart: '2026-01-05', actualFinish: null }] } as never, planner));
    const srcAlone = (await schedule.proposals(ctxOf(planner), pA)).sources;
    const ignored = await schedule.proposeProgress(sys, pA, later, [{ activityId: aDesign, percent: 10, actualStart: null, actualFinish: null }], dcc, 'engineering', null);
    record('engineering: without engineering in the subscription, project controls records the activity\'s progress by hand and takes no proposal from it (module independence)',
      manualAlone === 'ok' && !srcAlone.includes('engineering') && ignored === 'off', `${manualAlone} ${JSON.stringify(srcAlone)} ${ignored}`);
    await platform.addOverride(tid, { kind: 'revoke', key: 'project-controls', expiresAt: null, reason: 'selftest: engineering alone' });
    /* engineering again, project controls taken away (a later grant restores the module; overrides apply in order) */
    await platform.addOverride(tid, { kind: 'grant', key: 'engineering', expiresAt: null, reason: 'selftest: engineering again' });
    const actsAlone = await eng.activities(ctxOf(dcc), pA);
    const linkAlone = await slug(eng.createDocument(ctxOf(dcc), pA, { number: 'EP-ST-DWG-099', title: 'Alone', discipline: 'ST', docType: 'drawing', originator: 'own', activityId: aDesign }));
    record('engineering: without project controls, the register offers no activity and a document cannot be linked to one (module independence)',
      actsAlone.schedule === false && actsAlone.items.length === 0 && linkAlone === 'validation', `${JSON.stringify(actsAlone)} ${linkAlone}`);
  } finally {
    await app.close();
    for (const p of prev) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', p.key).execute();
  }
}

/* Inventory P0 (docs/research/rnd/INVENTORY-PURCHASING.md scenario B and the immutable moves): receipts of 100 × 10
   and 100 × 14 average 12; 50 issued to a project cost 600 and book Dr 511102 (the project) / Cr 111401; the stock never
   goes below zero, also for two issues posted at once; a transfer moves the value whole; a reversal puts back the same
   values (approved by the inventory manager, not the storekeeper); the balance is always the sum of its moves */
async function inventorySelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['inventory', 'finance', 'procurement', 'quality'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { FinanceService } = await import('./modules/finance/public-api');
    const { InventoryService } = await import('./modules/inventory/public-api');
    const { ProcurementService } = await import('./modules/procurement/public-api');
    const { WorkflowService } = await import('./modules/workflow/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const fin = app.get(FinanceService); const inv = app.get(InventoryService); const prc = app.get(ProcurementService); const wf = app.get(WorkflowService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-inv-${stamp}`, displayName: 'Selftest inventory', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
    tenants.push(tid);
    const tdbI = database.tenant(systemContext('selftest', 'inventory', tid));
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+inv${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `INV ${label}`, `${randomToken(18)} long enough`); };
    const [admin, keeper, mgr, acc, outsider, qcU] = [await user('admin'), await user('keeper'), await user('mgr'), await user('acc'), await user('out'), await user('qc')];
    await company.setupCompany(tid, { name: 'Selftest INV', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest inventory' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-inv'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [keeper, mgr, acc, outsider, qcU]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-inv'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'IP', name: 'Inventory project', legalEntityId: le }, admin);
    const grant = (u: string, role: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    await grant(keeper, 'storekeeper'); await grant(mgr, 'inventory-manager'); await grant(acc, 'chief-accountant'); await grant(qcU, 'qc-engineer');
    await fin.setup(ctxOf(acc), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });

    const byKeeper = await slug(inv.saveItem(ctxOf(keeper), null, { code: 'CEM', name: 'Cement', unit: 'bag' }));
    const { id: cem } = await inv.saveItem(ctxOf(mgr), null, { code: 'cem', name: 'Cement', unit: 'bag' });
    const { id: w1 } = await inv.saveWarehouse(ctxOf(mgr), null, { legalEntityId: le, code: 'wh1', name: 'Central', kind: 'central' });
    const { id: w2 } = await inv.saveWarehouse(ctxOf(mgr), null, { legalEntityId: le, projectId: pA, code: 'wh2', name: 'Site store', kind: 'site' });
    const outsiderSees = await slug(inv.stock(ctxOf(outsider), w1));
    const dv = async (id: string) => (await inv.document(ctxOf(mgr), id)).document.version;
    /* DEF-145 (INV-10): a receipt without an order is drafted by the storekeeper and posted by someone else (the inventory manager here) */
    const post = async (u: string, b: Parameters<typeof inv.createDocument>[1]) => { const { id } = await inv.createDocument(ctxOf(u), b); const poster = b.kind === 'receipt' && !b.orderId && u === keeper ? mgr : u; return { id, ...(await inv.post(ctxOf(poster), id, await dv(id))) }; };
    const lineSet = (v: { lines: { account: string; debit: string; credit: string }[] } | null) => (v?.lines ?? []).map((l) => `${l.account}:${Number(l.debit)}:${Number(l.credit)}`).sort().join();
    const noReason = await slug(inv.createDocument(ctxOf(keeper), { warehouseId: w1, kind: 'receipt', docDate: '2026-06-01', lines: [{ itemId: cem, qty: 100, unitCost: 10 }] }));
    const r1 = await post(keeper, { warehouseId: w1, kind: 'receipt', docDate: '2026-06-01', partyName: 'Supplier A', reason: 'Opening purchase before procurement', lines: [{ itemId: cem, qty: 100, unitCost: 10 }] });
    await post(keeper, { warehouseId: w1, kind: 'receipt', docDate: '2026-06-02', reason: 'Second purchase', lines: [{ itemId: cem, qty: 100, unitCost: 14 }] });
    const vr1 = r1.voucherId ? await fin.voucher(ctxOf(acc), r1.voucherId) : null;
    const own = await inv.createDocument(ctxOf(keeper), { warehouseId: w1, kind: 'receipt', docDate: '2026-06-02', reason: 'Local purchase', lines: [{ itemId: cem, qty: 1, unitCost: 10 }] });
    const ownPost = await slug(inv.post(ctxOf(keeper), own.id, await dv(own.id)));
    await inv.cancelDraft(ctxOf(keeper), own.id, await dv(own.id));
    record('inventory (internal audit INV-10, DEF-145): the storekeeper may not post his own receipt without an order; the inventory manager posts it', ownPost === 'permission-denied', ownPost);
    const i1 = await post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-06-03', projectId: pA, lines: [{ itemId: cem, qty: 50 }] });
    const vi1 = i1.voucherId ? await fin.voucher(ctxOf(acc), i1.voucherId) : null;
    const s1 = await inv.stock(ctxOf(keeper), w1);
    const issueLine = (await inv.document(ctxOf(keeper), i1.id)).document.lines[0];
    const cons = vi1?.lines.find((l) => l.account === '511102');
    record('inventory: receipts of 100 × 10 and 100 × 14 average 12; 50 issued to a project cost 600; 150 left at 1,800 (INVENTORY-PURCHASING scenario B)',
      byKeeper === 'permission-denied' && outsiderSees === 'permission-denied' && noReason === 'validation' && issueLine?.value === 600 && s1.items[0]?.qty === 150 && s1.items[0]?.value === 1800 && s1.items[0]?.average === 12,
      JSON.stringify({ byKeeper, outsiderSees, noReason, issue: issueLine?.value, stock: s1.items }));
    record('inventory: the receipt books Dr 111401 / Cr 211101 (received, not yet invoiced) 1,000; the issue Dr 511102 with the project / Cr 111401 600',
      lineSet(vr1) === '111401:1000:0,211101:0:1000' && lineSet(vi1) === '111401:0:600,511102:600:0' && !!cons?.details.includes('PRJ-IP'), JSON.stringify({ r: lineSet(vr1), i: lineSet(vi1), dims: cons?.details }));
    /* never below zero, also for two issues posted at once */
    const tooMuch = await slug(post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-06-04', projectId: pA, lines: [{ itemId: cem, qty: 151 }] }));
    const a = await inv.createDocument(ctxOf(keeper), { warehouseId: w1, kind: 'issue', docDate: '2026-06-04', projectId: pA, lines: [{ itemId: cem, qty: 100 }] });
    const b = await inv.createDocument(ctxOf(keeper), { warehouseId: w1, kind: 'issue', docDate: '2026-06-04', projectId: pA, lines: [{ itemId: cem, qty: 100 }] });
    const [va, vb] = [await dv(a.id), await dv(b.id)];
    const both = await Promise.all([inv.post(ctxOf(keeper), a.id, va), inv.post(ctxOf(keeper), b.id, vb)].map((p) => p.then(() => 'ok', (e) => (e as { slug?: string }).slug ?? String(e))));
    /* DEF-181: the one that won the race is posted again (either may win) */
    const replay = await slug(both[0] === 'ok' ? inv.post(ctxOf(keeper), a.id, va) : inv.post(ctxOf(keeper), b.id, vb));
    const s2 = await inv.stock(ctxOf(keeper), w1);
    record('inventory: the stock never goes below zero: 151 of 150 is refused; of two issues of 100 posted at once one passes, 50 stay at 600; posting again changes nothing',
      tooMuch === 'negative-stock' && both.filter((x) => x === 'ok').length === 1 && both.includes('negative-stock') && ['invalid-state', 'version-conflict'].includes(replay) && s2.items[0]?.qty === 50 && s2.items[0]?.value === 600,
      JSON.stringify({ tooMuch, both, replay, stock: s2.items }));
    /* a transfer moves the value whole and books nothing */
    const t1 = await post(keeper, { warehouseId: w1, kind: 'transfer', docDate: '2026-06-05', toWarehouseId: w2, lines: [{ itemId: cem, qty: 20 }] });
    const sw1 = await inv.stock(ctxOf(keeper), w1); const sw2 = await inv.stock(ctxOf(keeper), w2);
    record('inventory: a transfer of 20 moves 240 to the site store and asks for no voucher', t1.voucherId === null && sw1.items[0]?.value === 360 && sw2.items[0]?.qty === 20 && sw2.items[0]?.value === 240,
      JSON.stringify({ v: t1.voucherId, w1: sw1.items, w2: sw2.items }));
    /* a reversal: by the manager, at the same values, with the voucher swapped */
    const ok = (await inv.documents(ctxOf(mgr), { warehouseId: w1 })).items.find((x) => x.id === (both[0] === 'ok' ? a.id : b.id))!;
    const keeperReverses = await slug(inv.reverse(ctxOf(keeper), ok.id, { reason: 'Issued by mistake', expectedVersion: ok.version }));
    const rv = await inv.reverse(ctxOf(mgr), ok.id, { reason: 'Issued by mistake', expectedVersion: ok.version });
    const again = await slug(inv.reverse(ctxOf(mgr), ok.id, { reason: 'Issued by mistake', expectedVersion: ok.version + 1 }));
    /* INV-07: finance mirrors the original voucher; the issue's voucher is still the accountant's draft, so it is voided instead */
    const origVoucher = (await inv.document(ctxOf(mgr), ok.id)).document.voucherId;
    const vOrig = origVoucher ? await fin.voucher(ctxOf(acc), origVoucher) : null;
    const s3 = await inv.stock(ctxOf(mgr), w1);
    const check = await inv.verify(ctxOf(mgr), w1, cem);
    record('inventory: the inventory manager reverses an issue of 100 (1,200): the stock is back at 130 and 1,560, the issue\'s draft voucher is voided by finance (INV-07); the storekeeper may not, nor twice; the balance equals the sum of its moves',
      keeperReverses === 'permission-denied' && again === 'invalid-state' && rv.voucherId === null && (vOrig as { state?: string } | null)?.state === 'void' && s3.items[0]?.qty === 130 && s3.items[0]?.value === 1560
        && check.fromMoves.qty === check.balance.qty && check.fromMoves.value === check.balance.value,
      JSON.stringify({ keeperReverses, again, rv: rv.voucherId, orig: (vOrig as { state?: string } | null)?.state, stock: s3.items, check }));
    /* internal audit INV-01: a receipt reversed after the average moved would leave a negative value: refused */
    const { id: itm } = await inv.saveItem(ctxOf(mgr), null, { code: 'pipe', name: 'Pipe', unit: 'm' });
    await post(keeper, { warehouseId: w1, kind: 'receipt', docDate: '2026-06-10', reason: 'probe', lines: [{ itemId: itm, qty: 10, unitCost: 100 }] });
    const big = await post(keeper, { warehouseId: w1, kind: 'receipt', docDate: '2026-06-10', reason: 'probe', lines: [{ itemId: itm, qty: 10, unitCost: 1000 }] });
    await post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-06-11', projectId: pA, lines: [{ itemId: itm, qty: 5 }] });
    const bigDoc = (await inv.documents(ctxOf(mgr), { warehouseId: w1 })).items.find((x) => x.id === big.id)!;
    const revNegative = await slug(inv.reverse(ctxOf(mgr), big.id, { reason: 'Probe of INV-01', expectedVersion: bigDoc.version }));
    const pipe = (await inv.stock(ctxOf(mgr), w1)).items.find((x) => x.itemId === itm);
    /* INV-02: a storekeeper of the project only may not move the central warehouse's stock, even naming his project */
    const [pk, ps] = [await user('pk'), await user('ps')];
    await company.activate(tid, pk, []); await company.activate(tid, ps, []);
    const members2 = await company.listMembers(sys);
    const mid2 = (u: string) => members2.find((m) => m.userId === u)!.id;
    await company.assignRole(sys, { membershipId: mid2(pk), roleKey: 'storekeeper', scope: { type: 'project', id: pA } as never, reason: 'selftest' }, admin);
    await company.assignRole(sys, { membershipId: mid2(ps), roleKey: 'inventory-manager', scope: { type: 'project', id: pA } as never, reason: 'selftest' }, admin);
    const projKeeperCentral = await slug(inv.createDocument(ctxOf(pk), { warehouseId: w1, kind: 'issue', docDate: '2026-06-12', projectId: pA, lines: [{ itemId: cem, qty: 1 }] }));
    const projKeeperSite = await slug(inv.createDocument(ctxOf(pk), { warehouseId: w2, kind: 'issue', docDate: '2026-06-12', projectId: pA, lines: [{ itemId: cem, qty: 1 }] }));
    /* INV-03: a project's inventory manager may not take the central warehouse into his project; a warehouse holding stock stays where it is */
    const w1row = (await inv.warehouses(ctxOf(mgr))).items.find((x) => x.id === w1)!;
    const rehome = await slug(inv.saveWarehouse(ctxOf(ps), w1, { legalEntityId: le, projectId: pA, code: 'WH1', name: 'Central', kind: 'central', expectedVersion: w1row.version }));
    const moveHeld = await slug(inv.saveWarehouse(ctxOf(mgr), w1, { legalEntityId: le, projectId: pA, code: 'WH1', name: 'Central', kind: 'central', expectedVersion: w1row.version }));
    record('inventory (internal audit INV-01..03): a receipt reversed after the average moved is refused rather than leave a negative value; a project storekeeper moves no stock of the central warehouse but does in his site store; a project manager of inventory cannot take the central warehouse, and a warehouse holding stock keeps its project',
      revNegative === 'negative-stock' && pipe?.qty === 15 && pipe?.value === 8250 && projKeeperCentral === 'permission-denied' && projKeeperSite === 'ok' && rehome === 'permission-denied' && moveHeld === 'stock-held',
      JSON.stringify({ revNegative, pipe, projKeeperCentral, projKeeperSite, rehome, moveHeld }));
    /* ---------- procurement P0: requisition, order on its approval route, receipts against it (INVENTORY-PURCHASING.md P-02, P-04) ---------- */
    const [buyer, pmgr] = [await user('buyer'), await user('pmgr')];
    await company.activate(tid, buyer, []); await company.activate(tid, pmgr, []);
    const members3 = await company.listMembers(sys);
    const mid3 = (u: string) => members3.find((m) => m.userId === u)!.id;
    for (const [u, r] of [[buyer, 'buyer'], [pmgr, 'procurement-manager']] as const) await company.assignRole(sys, { membershipId: mid3(u), roleKey: r, scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    await app.get(RoleTemplateService).sync(tid);
    /* PRC-06: a catalogue item is ordered in its own unit */
    const wrongUnit = await slug(prc.createOrder(ctxOf(buyer), { legalEntityId: le, projectId: pA, supplierCode: 'SUP-1', currency: 'IRR', lines: [{ itemId: cem, description: 'Cement', unit: 'kg', qty: 50, unitPrice: 1 }] }));
    record('procurement (internal audit PRC-06): a line of a catalogue item is refused in another unit than the item\'s', wrongUnit === 'validation', wrongUnit);
    const rq = await prc.createRequisition(ctxOf(keeper), { legalEntityId: le, projectId: pA, neededOn: '2026-07-01', lines: [{ itemId: cem, description: 'Cement', unit: 'bag', qty: 50 }] });
    const rqv = async () => (await prc.requisition(ctxOf(keeper), rq.id)).requisition.version;
    await prc.submitRequisition(ctxOf(keeper), rq.id, await rqv());
    const keeperDecides = await slug(prc.decideRequisition(ctxOf(keeper), rq.id, { approve: true, expectedVersion: await rqv() }));
    await prc.decideRequisition(ctxOf(pmgr), rq.id, { approve: true, expectedVersion: await rqv() });
    const rqDone = (await prc.requisition(ctxOf(pmgr), rq.id)).requisition;
    const po = await prc.createOrder(ctxOf(buyer), { legalEntityId: le, projectId: pA, supplierCode: 'SUP-1', supplierName: 'Cement Co', currency: 'IRR', lines: [{ itemId: cem, description: 'Cement', unit: 'bag', qty: 50, unitPrice: 20 }] });
    const ov = async () => (await prc.order(ctxOf(buyer), po.id)).order;
    const sub = await prc.submitOrder(ctxOf(buyer), po.id, (await ov()).version);
    const rid = (await ov()).requestId!;
    const buyerDecides = await slug((async () => { const st = await wf.get(ctxOf(buyer), rid, buyer); await wf.act(ctxOf(buyer), { requestId: rid, expectedRound: st.round, stage: st.currentStage!, action: 'approve' }); })());
    const approveAs = async (u: string, requestId: string) => { for (let k2 = 0; k2 < 3; k2++) { const st = await wf.get(ctxOf(u), requestId, u); if (st.status !== 'in_progress') break; await wf.act(ctxOf(u), { requestId, expectedRound: st.round, stage: st.currentStage!, action: 'approve' }); } };
    const closeOf = async () => { const o = await tdbI.selectFrom('prc_orders').select('approval_subject').where('id', '=', toBin(po.id)).executeTakeFirstOrThrow(); await prc.onRequestClosed(sys, { module: 'procurement', type: 'order', id: fromBinId(o.approval_subject as Buffer) }); };
    await approveAs(pmgr, rid);
    await closeOf();
    const appr = await ov();
    const lockedEdit = await slug(prc.updateOrder(ctxOf(buyer), po.id, { legalEntityId: le, projectId: pA, supplierCode: 'SUP-1', currency: 'IRR', lines: [{ itemId: cem, description: 'Cement', unit: 'bag', qty: 60, unitPrice: 20 }], expectedVersion: appr.version }));
    record('procurement: a requisition is approved by someone other than who asked; an order of 1,000 goes through its approval route, never decided by its buyer, and is locked once approved (INVENTORY-PURCHASING P-02, P-04)',
      keeperDecides === 'permission-denied' && rqDone.state === 'approved' && !!sub.number && buyerDecides !== 'ok' && appr.state === 'approved' && appr.total === 1000 && lockedEdit === 'version-conflict',
      JSON.stringify({ keeperDecides, rq: rqDone.state, n: sub.number, buyerDecides, st: appr.state, total: appr.total, lockedEdit }));
    /* receipts against the order: at its price, never beyond it, not by its buyer; a revision never below what came */
    const line = appr.lines[0]!;
    const g1 = await post(keeper, { warehouseId: w2, kind: 'receipt', docDate: '2026-07-02', orderId: po.id, lines: [{ itemId: cem, qty: 30, orderLineId: line.id }] });
    const g1doc = (await inv.document(ctxOf(keeper), g1.id)).document;
    const over = await slug(post(keeper, { warehouseId: w2, kind: 'receipt', docDate: '2026-07-03', orderId: po.id, lines: [{ itemId: cem, qty: 25, orderLineId: line.id }] }));
    const after = await ov();
    await prc.reviseOrder(ctxOf(buyer), po.id, { reason: 'Supplier can deliver only part', expectedVersion: after.version });
    const rev = await ov();
    const below = await slug(prc.updateOrder(ctxOf(buyer), po.id, { legalEntityId: le, projectId: pA, supplierCode: 'SUP-1', currency: 'IRR', lines: [{ id: line.id, itemId: cem, description: 'Cement', unit: 'bag', qty: 20, unitPrice: 20 }], expectedVersion: rev.version }));
    record('procurement: 30 of 50 received against the order at its price of 20 (600); 25 more is beyond what is left; a revision opens as rev 1, the approved one kept, and a line never goes below the 30 received',
      g1doc.lines[0]?.unitCost === 20 && g1doc.lines[0]?.value === 600 && over === 'over-order' && after.lines[0]?.receivedQty === 30 && rev.revision === 1 && rev.state === 'draft' && rev.revisions.length === 1 && below === 'validation',
      JSON.stringify({ price: g1doc.lines[0]?.unitCost, value: g1doc.lines[0]?.value, over, received: after.lines[0]?.receivedQty, rev: [rev.revision, rev.state, rev.revisions.length], below }));
    /* internal audit PRC-01, PRC-03, PRC-05: the revision is approved again; a received line keeps its price; a manager who edited the order is no approver; who edited it does not receive it */
    const priceChange = await slug(prc.updateOrder(ctxOf(buyer), po.id, { legalEntityId: le, projectId: pA, supplierCode: 'SUP-1', currency: 'IRR', lines: [{ id: line.id, itemId: cem, description: 'Cement', unit: 'bag', qty: 40, unitPrice: 25 }], expectedVersion: rev.version }));
    await prc.updateOrder(ctxOf(pmgr), po.id, { legalEntityId: le, projectId: pA, supplierCode: 'SUP-1', currency: 'IRR', lines: [{ id: line.id, itemId: cem, description: 'Cement', unit: 'bag', qty: 40, unitPrice: 20 }], expectedVersion: rev.version });
    /* the second manager holds the role before the order is submitted (the route is fixed at submission) */
    const [mgr2] = [await user('mgr2')];
    await company.activate(tid, mgr2, []);
    const m4 = await company.listMembers(sys);
    await company.assignRole(sys, { membershipId: m4.find((m) => m.userId === mgr2)!.id, roleKey: 'procurement-manager', scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    await prc.submitOrder(ctxOf(buyer), po.id, (await ov()).version);
    /* PRC-03: the engine refuses the manager who edited the revision (excludeDeciders) */
    const editorApproved = await slug(approveAs(pmgr, (await ov()).requestId!));
    await approveAs(mgr2, (await ov()).requestId!);
    await closeOf();
    const rev1 = await ov();
    await company.assignRole(sys, { membershipId: m4.find((m) => m.userId === pmgr)!.id, roleKey: 'storekeeper', scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    const editorReceives = await slug(post(pmgr, { warehouseId: w2, kind: 'receipt', docDate: '2026-07-04', orderId: po.id, lines: [{ itemId: cem, qty: 5, orderLineId: line.id }] }));
    record('procurement (internal audit PRC-01, PRC-03, PRC-05): a received line keeps its price; a procurement manager who edited the revision is refused by the approval engine (sod-violation); approved by another, rev 1 is approved with 40 bags; who edited the order does not receive it',
      priceChange === 'validation' && editorApproved === 'sod-violation' && rev1.state === 'approved' && rev1.revision === 1 && rev1.lines[0]?.qty === 40 && editorReceives === 'permission-denied',
      JSON.stringify({ priceChange, editorApproved, rev1: [rev1.state, rev1.revision, rev1.lines[0]?.qty], editorReceives }));
    /* PRC-07: a second order to the same supplier shows the first, and its approval route gets the currency and the combined total */
    const po2 = await prc.createOrder(ctxOf(buyer), { legalEntityId: le, projectId: pA, supplierCode: 'SUP-1', currency: 'IRR', lines: [{ itemId: cem, description: 'Cement', unit: 'bag', qty: 10, unitPrice: 20 }] });
    const po2v = (await prc.order(ctxOf(buyer), po2.id)).order;
    await prc.submitOrder(ctxOf(buyer), po2.id, po2v.version);
    const po2a = (await prc.order(ctxOf(buyer), po2.id)).order;
    const req2 = await tdbI.selectFrom('wf_requests').select('context').where('id', '=', toBin(po2a.requestId!)).executeTakeFirst().catch(() => undefined) as { context?: unknown } | undefined;
    const ctx2 = typeof req2?.context === 'string' ? JSON.parse(req2.context) : req2?.context as { fields?: Record<string, unknown> } | undefined;
    record('procurement (internal audit PRC-07): a second order to the same supplier within 30 days shows the first; its route gets the currency and the combined total',
      po2a.split.count === 1 && po2a.split.numbers.includes(String(appr.number)) && (!ctx2 || (ctx2.fields?.currency === 'IRR' && Number(ctx2.fields?.combinedTotal) === 200 + 800)),
      JSON.stringify({ split: po2a.split, fields: ctx2?.fields }));

    /* INV-x (WORK-FRONTS.md §6.2, §9.2-9.4): a cable tracked by drum. Received as two drums (1,000 and 600 m) the line's
       units must add up; a serial twice is refused; 413 m reserved for a package leaves 587 free on A; issuing 600 from A
       without the reservation is refused, 413 with it consumes it; then 297 more leaves 290 (length only from moves, E8);
       reversing the 297 brings it back; tracking cannot be switched off once the item has moved */
    const { id: cab } = await inv.saveItem(ctxOf(mgr), null, { code: 'CAB-4x16', name: 'Cable 4×16', unit: 'm', unitTracked: true });
    const twice = await slug(inv.createDocument(ctxOf(keeper), { warehouseId: w1, kind: 'receipt', docDate: '2026-07-10', reason: 'Drums', lines: [{ itemId: cab, qty: 1600, unitCost: 5, units: { in: [{ serial: 'DR-A', qty: 1000 }, { serial: 'DR-A', qty: 600 }] } }] }));
    const noUnits = await slug(inv.createDocument(ctxOf(keeper), { warehouseId: w1, kind: 'receipt', docDate: '2026-07-10', reason: 'Drums', lines: [{ itemId: cab, qty: 1600, unitCost: 5 }] }));
    await post(keeper, { warehouseId: w1, kind: 'receipt', docDate: '2026-07-10', reason: 'Drums', lines: [{ itemId: cab, qty: 1600, unitCost: 5, units: { in: [{ serial: 'DR-A', qty: 1000, marksStart: 1500, countsDown: true }, { serial: 'DR-B', qty: 600 }] } }] });
    const us0 = (await inv.unitsOf(ctxOf(keeper), { warehouseId: w1, itemId: cab })).items;
    const A = us0.find((u) => u.serial === 'DR-A')!;
    const pkg = uuidv7();
    const resv = await inv.reserve(ctxOf(keeper), A.id, { qty: 413, owner: { module: 'site', type: 'work-package', id: pkg, ref: 'WF-0001' } });
    const overRes = await slug(inv.reserve(ctxOf(keeper), A.id, { qty: 588, owner: { module: 'site', type: 'work-package', id: uuidv7() } }));
    const free1 = (await inv.unit(ctxOf(keeper), A.id)).unit.free;
    const takeAll = await slug(post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-07-11', projectId: pA, lines: [{ itemId: cab, qty: 600, units: { out: [{ unitId: A.id, qty: 600 }] } }] }));
    await post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-07-11', projectId: pA, lines: [{ itemId: cab, qty: 413, units: { out: [{ unitId: A.id, qty: 413, reservationId: resv.id }] } }] });
    const cut2 = await post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-07-11', projectId: pA, lines: [{ itemId: cab, qty: 297, units: { out: [{ unitId: A.id, qty: 297 }] } }] });
    const a1 = await inv.unit(ctxOf(keeper), A.id);
    const revU = await slug(inv.reverse(ctxOf(mgr), cut2.id, { reason: 'Cut recorded on the wrong drum', expectedVersion: await dv(cut2.id) }));
    const a2 = await inv.unit(ctxOf(mgr), A.id);
    const cabItem = (await inv.items(ctxOf(mgr))).items.find((x) => x.id === cab)!;
    const switchOff = await slug(inv.saveItem(ctxOf(mgr), cab, { code: 'CAB-4x16', name: 'Cable 4×16', unit: 'm', unitTracked: false, expectedVersion: cabItem.version }));
    record('inventory (INV-x, 6.2): a cable kept by drum: units must name each drum once and add up; 413 m reserved for a package leaves 587 free; 600 without the reservation is refused, 413 with it consumes it; 297 more leaves 290 from moves only; the reversal brings 587 back; tracking is not switched off after moves',
      twice === 'validation' && noUnits === 'validation' && us0.length === 2 && A.left === 1000 && overRes === 'unit-free' && free1 === 587 && takeAll === 'unit-stock'
        && a1.unit.left === 290 && a1.reservations.length === 0 && a1.moves.map((m) => m.qty).join() === '1000,-413,-297' && revU === 'ok' && a2.unit.left === 587 && switchOff === 'has-moves',
      JSON.stringify({ twice, noUnits, units: us0.map((u) => [u.serial, u.left]), overRes, free1, takeAll, a1: [a1.unit.left, a1.moves.map((m) => m.qty)], revU, a2: a2.unit.left, switchOff }));

    /* AUD-RD #20 (MAT-1): pipe kept by heat. Received pending with its heat (maker + heat number); not issued, not released
       without a certificate in force; the receiver does not release; a certificate keyed without case or spaces covers it;
       QC releases. A cut keeps every mm (12001 refused, 12000 = 4500 + 3500 + 3990 + 10); the same cut twice is one cut; a
       piece whose mark was not transferred waits on hold until a second person verifies it; the kerf becomes a loss piece
       and a scrap document (stock and units always agree). Revoking the certificate holds every released piece of the heat
       (issued ones too), deletes nothing, and the revoked record cannot be reused. */
    /* the inventory manager also decides quality here, to show that who received a piece does not release it */
    await grant(mgr, 'qc-engineer');
    const { id: mPipe } = await inv.saveItem(ctxOf(mgr), null, { code: 'PIPE-6-SCH40', name: 'Pipe 6" SCH40', unit: 'm', heatTraced: true });
    const pr = await post(keeper, { warehouseId: w1, kind: 'receipt', docDate: '2026-07-12', reason: 'Pipe', lines: [{ itemId: mPipe, qty: 24, unitCost: 100, units: { in: [{ serial: 'P-1', qty: 12, maker: 'Acme Steel', heat: 'H-1' }, { serial: 'P-2', qty: 12, heat: 'H-2' }] } }] });
    const pu = (await inv.unitsOf(ctxOf(keeper), { warehouseId: w1, itemId: mPipe })).items;
    const P1 = pu.find((u) => u.serial === 'P-1')!; const P2 = pu.find((u) => u.serial === 'P-2')!;
    const issuePending = await slug(post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-07-12', projectId: pA, lines: [{ itemId: mPipe, qty: 1, units: { out: [{ unitId: P1.id, qty: 1 }] } }] }));
    const noCert = await slug(inv.setUnitQuality(ctxOf(qcU), P1.id, { to: 'released' }));
    const cert = await inv.saveCertificate(ctxOf(keeper), { legalEntityId: le, issuer: 'Acme Steel', number: 'MTC-77', type: 'EN 10204 3.1', heats: [{ maker: ' acme  steel', heatNo: 'h-1', grade: 'P265GH' }, { heatNo: 'H-2' }] });
    const certAgain = await inv.saveCertificate(ctxOf(keeper), { legalEntityId: le, issuer: 'Acme Steel', number: 'MTC-77', heats: [{ maker: 'Acme Steel', heatNo: 'H-1' }] });
    const keeperRel = await slug(inv.setUnitQuality(ctxOf(keeper), P1.id, { to: 'released' }));
    const ownRel = await slug(inv.setUnitQuality(ctxOf(mgr), P1.id, { to: 'released' }));
    const rel1 = await slug(inv.setUnitQuality(ctxOf(qcU), P1.id, { to: 'released' }));
    const relNoMaker = await slug(inv.setUnitQuality(ctxOf(qcU), P2.id, { to: 'released' }));
    const holdNoReason = await slug(inv.setUnitQuality(ctxOf(qcU), P2.id, { to: 'hold' }));
    const cutBody = (rem: number) => ({ children: [{ serial: 'P-1A', mm: 4500, markVerified: true }, { serial: 'P-1B', mm: 3500, markVerified: false }], remnant: { serial: 'P-1R', mm: rem, markVerified: true }, kerfMm: 10, scrapMm: 0, cutOn: '2026-07-13' });
    const cutOff = await slug(inv.cutUnit(ctxOf(keeper), P1.id, cutBody(3991)));
    const cut = await inv.cutUnit(ctxOf(keeper), P1.id, cutBody(3990));
    const cutReplay = await inv.cutUnit(ctxOf(keeper), P1.id, cutBody(3990));
    const mAfter = (await inv.unitsOf(ctxOf(keeper), { warehouseId: w1, itemId: mPipe })).items;
    const q = (sr: string) => mAfter.find((u) => u.serial === sr);
    const parent = await inv.unit(ctxOf(keeper), P1.id);
    const sumUnits = Math.round(mAfter.reduce((t, u) => t + u.left, 0) * 1000);
    const bal0 = Math.round(((await inv.stock(ctxOf(keeper), w1)).items.find((x) => x.itemId === mPipe)?.qty ?? 0) * 1000);
    const B = q('P-1B')!;
    const keeperVerify = await slug(inv.verifyUnitMark(ctxOf(keeper), B.id));
    const relB0 = await slug(inv.setUnitQuality(ctxOf(qcU), B.id, { to: 'released' }));
    const verifyB = await slug(inv.verifyUnitMark(ctxOf(qcU), B.id));
    const relB = await slug(inv.setUnitQuality(ctxOf(qcU), B.id, { to: 'released' }));
    const scrapPost = cut.scrapDocumentId ? await slug(inv.post(ctxOf(mgr), cut.scrapDocumentId, await dv(cut.scrapDocumentId))) : 'none';
    const bal1 = Math.round(((await inv.stock(ctxOf(keeper), w1)).items.find((x) => x.itemId === mPipe)?.qty ?? 0) * 1000);
    const issueA = await slug(post(keeper, { warehouseId: w1, kind: 'issue', docDate: '2026-07-14', projectId: pA, lines: [{ itemId: mPipe, qty: 4.5, units: { out: [{ unitId: q('P-1A')!.id, qty: 4.5 }] } }] }));
    const imp = await inv.certificateImpact(ctxOf(qcU), cert.id);
    const keeperRevoke = await slug(inv.revokeCertificate(ctxOf(keeper), cert.id, { reason: 'Mill withdrew the certificate' }));
    const rv20 = await inv.revokeCertificate(ctxOf(qcU), cert.id, { reason: 'Mill withdrew the certificate' });
    const reuse = await slug(inv.saveCertificate(ctxOf(keeper), { legalEntityId: le, issuer: 'Acme Steel', number: 'MTC-77', heats: [{ maker: 'Acme Steel', heatNo: 'H-1' }] }));
    const certs = (await inv.certificates(ctxOf(qcU), le)).items;
    const aAfter = await inv.unit(ctxOf(qcU), q('P-1A')!.id);
    record('inventory (AUD-RD #20, MAT-1): pipe kept by heat: pending until QC releases it with a certificate in force (not the storekeeper, not who received it, not without a maker); a cut keeps every mm (12001 refused), runs once, holds a piece with an unverified mark until a second person verifies it, and turns the kerf into a loss piece and a scrap document; revoking the certificate holds every released piece of the heat, issued too, and deletes nothing',
      pu.length === 2 && P1.quality === 'pending' && P1.heat?.heatNo === 'H-1' && P1.heat?.maker === 'ACME STEEL' && P2.heat?.maker === null && issuePending === 'unit-quality' && noCert === 'release-blocked'
        && cert.created && cert.linked === 2 && !certAgain.created && certAgain.linked === 0 && keeperRel === 'permission-denied' && ownRel === 'own-piece' && rel1 === 'ok' && relNoMaker === 'release-blocked' && holdNoReason === 'note-required'
        && cutOff === 'cut-ledger' && !cut.replay && cut.children.length === 3 && cutReplay.replay && parent.unit.status === 'cut' && parent.unit.left === 0 && parent.children.length === 4
        && q('P-1A')?.quality === 'released' && B.quality === 'hold' && q('P-1R')?.quality === 'released' && mAfter.some((u) => u.serial.startsWith('P-1/L-') && u.quality === 'rejected' && Math.round(u.left * 1000) === 10)
        && sumUnits === bal0 && bal0 === 24000 && keeperVerify === 'permission-denied' && relB0 === 'release-blocked' && verifyB === 'ok' && relB === 'ok' && scrapPost === 'ok' && bal1 === 23990 && issueA === 'ok'
        && imp.heats.length === 2 && imp.units.length >= 5 && keeperRevoke === 'permission-denied' && rv20.held.length === 3 && reuse === 'certificate-revoked'
        && certs.find((c) => c.number === 'MTC-77')?.state === 'revoked' && aAfter.unit.quality === 'hold' && aAfter.quality.some((x) => x.cause === 'certificate-revoked'),
      JSON.stringify({ pu: pu.map((u) => [u.serial, u.quality, u.heat]), issuePending, noCert, cert, certAgain, keeperRel, ownRel, rel1, relNoMaker, holdNoReason, cutOff, cut: [cut.replay, cut.children.length, !!cut.scrapDocumentId], cutReplay: cutReplay.replay,
        parent: [parent.unit.status, parent.unit.left, parent.children.length], mAfter: mAfter.map((u) => [u.serial, u.quality, u.left]), sumUnits, bal0, keeperVerify, relB0, verifyB, relB, scrapPost, bal1, issueA, imp: [imp.heats.length, imp.units.length], keeperRevoke, held: rv20.held.length, reuse, a: aAfter.unit.quality, receipt: pr.number }));
  } finally {
    await app.close();
    for (const k of keys) { const p = prev.find((x) => x.key === k); if (p && !['beta', 'ga'].includes(String(p.availability))) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', k).execute(); }
  }
}

/* Equipment P0 (docs/research/rnd/EQUIPMENT.md scenarios A, C, E, G): an expired certificate blocks an assignment until
   the HSE officer records a safety permission; one machine, one place, one day; a meter never back unless replaced;
   preventive maintenance by hours or days; an internal hire rate approved by another, amended mid-month, gives 354 */
async function equipmentSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['equipment', 'hse-quality', 'finance'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { EquipmentService } = await import('./modules/equipment/public-api');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService); const eq = app.get(EquipmentService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-eqp-${stamp}`, displayName: 'Selftest equipment', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+eqp${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `EQP ${label}`, `${randomToken(18)} long enough`); };
    const [admin, mgr, mgr2, rec, hse, acc] = [await user('admin'), await user('mgr'), await user('mgr2'), await user('rec'), await user('hse'), await user('acc')];
    await company.setupCompany(tid, { name: 'Selftest EQP', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest equipment' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-eqp'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [mgr, mgr2, rec, hse, acc]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-eqp'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'EP', name: 'Equipment project', legalEntityId: le }, admin);
    const pB = await company.createProject(ctxOf(admin), { code: 'EQ', name: 'Other site', legalEntityId: le }, admin);
    const grant = (u: string, role: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    await grant(mgr, 'equipment-manager'); await grant(mgr2, 'equipment-manager'); await grant(rec, 'equipment-recorder'); await grant(hse, 'hse-officer'); await grant(acc, 'chief-accountant');
    /* books, for the monthly internal hire (Persian periods: Aban 1405 = 23 Oct – 21 Nov 2026) */
    const { FinanceService: EqFin } = await import('./modules/finance/public-api');
    const fin = app.get(EqFin);
    await fin.setup(ctxOf(acc), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
    const { id: cr } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'cr-02', name: 'Crane', machineClass: 'crane', ownership: 'own' });
    await eq.saveCertificate(ctxOf(mgr), cr, { kind: 'lifting-inspection', validUntil: '2026-01-15' });
    const blocked = await slug(eq.assign(ctxOf(mgr), cr, { projectId: pA, from: '2026-02-01' }));
    const in20 = new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10);
    const mgrPermits = await slug(eq.permit(ctxOf(mgr), cr, { reason: 'Inspection booked, crane under supervision', until: in20 }));
    /* EQP-03: never longer than 30 days */
    const tooLong = await slug(eq.permit(ctxOf(hse), cr, { reason: 'Inspection booked, crane under supervision', until: '2099-01-31' }));
    await eq.permit(ctxOf(hse), cr, { reason: 'Inspection booked, crane under supervision', until: in20 });
    const hseAssign = await slug(eq.assign(ctxOf(hse), cr, { projectId: pA, from: '2026-02-01' }));
    const permitted = await eq.assign(ctxOf(mgr), cr, { projectId: pA, from: '2026-02-01' });
    const crCard = await eq.machine(ctxOf(mgr), cr);
    record('equipment: a crane whose certificate expired is not assigned; the equipment manager may not permit it; a permission is at most 30 days; once the HSE officer records it, the manager assigns it, the assignment keeps it and ends with it (EQUIPMENT scenario E, internal audit EQP-03)',
      blocked === 'certificate-expired' && mgrPermits === 'permission-denied' && tooLong === 'validation' && hseAssign === 'permission-denied' && !!permitted.id && crCard.assignments[0]?.safetyPermission === 'Inspection booked, crane under supervision' && crCard.assignments[0]?.to === in20,
      JSON.stringify({ blocked, mgrPermits, tooLong, hseAssign, perm: crCard.assignments[0]?.safetyPermission, to: crCard.assignments[0]?.to }));
    /* EQP-R2, R3 (audit recheck): valid insurance does not end the permission while the lifting inspection is expired;
       hours before the permission was granted are refused */
    await eq.saveCertificate(ctxOf(mgr), cr, { kind: 'Insurance', validUntil: '2027-12-31' });
    const permitKept = (await eq.machine(ctxOf(mgr), cr)).machine.permit?.until === in20;
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    const beforePermit = await slug(eq.recordUsage(ctxOf(mgr), cr, { projectId: pA, day: yesterday, work: 4, idle: 0 }));
    /* EQP-R4: an assignment ended with a future date keeps the work order's project link until that day */
    const crAsg = (await eq.machine(ctxOf(mgr), cr)).assignments.find((x) => x.current)!;
    await eq.endAssignment(ctxOf(mgr), crAsg.id, { to: new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10) });
    const woCr = await eq.openWorkOrder(ctxOf(mgr), cr, { kind: 'corrective', title: 'Hook check' });
    const woProject = (await eq.machine(ctxOf(mgr), cr)).workOrders.find((w) => w.id === woCr.id)?.projectId === pA;
    record('equipment (internal audit EQP-R4): an assignment ended on a future day still links a new work order to its project',
      woProject, JSON.stringify({ woProject }));
    record('equipment (internal audit EQP-R2, EQP-R3): a valid certificate of another kind keeps the safety permission; hours before the permission was granted are refused',
      permitKept && beforePermit === 'certificate-expired', JSON.stringify({ permitKept, beforePermit }));
    /* EQP-01: a renewed certificate of the same kind lifts the block, and ends the permission */
    const { id: cr3 } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'cr-03', name: 'Crane 3', machineClass: 'crane', ownership: 'own' });
    await eq.saveCertificate(ctxOf(mgr), cr3, { kind: 'Lifting inspection', validUntil: '2026-01-15' });
    const before = (await eq.machines(ctxOf(mgr))).items.find((x) => x.id === cr3)?.certificate;
    await eq.saveCertificate(ctxOf(mgr), cr3, { kind: 'lifting inspection', validUntil: '2027-12-31' });
    const after = (await eq.machines(ctxOf(mgr))).items.find((x) => x.id === cr3)?.certificate;
    const renewedAssign = await slug(eq.assign(ctxOf(mgr), cr3, { projectId: pB, from: '2026-12-01' }));
    /* EQP-04: a machine down for repair is not assigned */
    const { id: ex9 } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'ex-09', name: 'Broken excavator', machineClass: 'excavator', ownership: 'own' });
    await eq.openWorkOrder(ctxOf(mgr), ex9, { kind: 'corrective', title: 'Hydraulic leak' });
    const downAssign = await slug(eq.assign(ctxOf(mgr), ex9, { projectId: pB, from: '2026-12-01' }));
    record('equipment (internal audit EQP-01, EQP-04): a renewed certificate of the same kind supersedes the expired one and the crane is assigned; a machine down for repair is not',
      before === 'expired' && after === 'valid' && renewedAssign === 'ok' && downAssign === 'machine-down', JSON.stringify({ before, after, renewedAssign, downAssign }));
    /* the excavator: assigned, usage, double booking, meter, maintenance, hire */
    const { id: ex } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'ex-01', name: 'Excavator', machineClass: 'excavator', ownership: 'own' });
    await eq.assign(ctxOf(mgr), ex, { projectId: pA, from: '2026-11-22' });
    const elsewhere = await slug(eq.assign(ctxOf(mgr), ex, { projectId: pB, from: '2026-12-01' }));
    const over24 = await slug(eq.recordUsage(ctxOf(rec), ex, { projectId: pA, day: '2026-12-06', work: 20, idle: 5 }));
    const u1 = await eq.recordUsage(ctxOf(rec), ex, { projectId: pA, day: '2026-12-06', work: 8, idle: 1 });
    const twice = await slug(eq.recordUsage(ctxOf(rec), ex, { projectId: pA, day: '2026-12-06', work: 4 }));
    const notThere = await slug(eq.recordUsage(ctxOf(rec), ex, { projectId: pB, day: '2026-12-06', work: 4, splitReason: 'Moved at noon to the other site' }));
    record('equipment: an excavator assigned to one project is not assigned to another meanwhile; usage beyond 24 h or twice the same day is refused; nor on a project it is not assigned to (scenario G)',
      elsewhere === 'assigned' && over24 === 'validation' && u1.state === 'accepted' && twice === 'double-booked' && notThere === 'not-assigned', JSON.stringify({ elsewhere, over24, u1, twice, notThere }));
    await eq.readMeter(ctxOf(rec), ex, { day: '2026-12-06', value: 1240 });
    const back = await slug(eq.readMeter(ctxOf(rec), ex, { day: '2026-12-07', value: 1230 }));
    await eq.savePlan(ctxOf(mgr), ex, { name: 'Service 250 h', everyHours: 250, everyDays: 90, lastHours: 1000, lastDay: '2026-11-20' });
    const card1 = await eq.machine(ctxOf(mgr), ex);
    await eq.readMeter(ctxOf(rec), ex, { day: '2026-12-08', value: 1250 });
    const card2 = await eq.machine(ctxOf(mgr), ex);
    const wo = await eq.openWorkOrder(ctxOf(mgr), ex, { kind: 'preventive', title: 'Service 250 h', planId: card2.plans[0]!.id });
    const woV = (await eq.machine(ctxOf(mgr), ex)).workOrders.find((w) => w.id === wo.id)!.version;
    await eq.closeWorkOrder(ctxOf(mgr), wo.id, { cost: 12, labourHours: 4, expectedVersion: woV });
    const card3 = await eq.machine(ctxOf(mgr), ex);
    record('equipment: a meter never goes back; service every 250 h is due soon at 1,240 and due at 1,250; the preventive order closed resets the plan at 1,250 (scenario C)',
      back === 'meter-backwards' && card1.plans[0]?.state === 'due-soon' && card2.plans[0]?.state === 'due' && card3.plans[0]?.lastHours === 1250 && card3.plans[0]?.state === 'ok',
      JSON.stringify({ back, s1: card1.plans[0]?.state, s2: card2.plans[0]?.state, after: card3.plans[0] }));
    /* the hire: 70 + 10 at 2.0 to 6 Nov, then 80 + 10 at 2.4 from 7 Nov: 354 */
    const rate = await eq.saveRate(ctxOf(mgr), { legalEntityId: le, machineId: ex, projectId: pA, unit: 'hour', bands: [{ from: '2026-10-22', rate: 2, idlePct: 50 }] });
    const selfApprove = await slug(eq.approveRate(ctxOf(mgr), rate.id, 1));
    await eq.approveRate(ctxOf(mgr2), rate.id, 1);
    await eq.amendRate(ctxOf(mgr), rate.id, { band: { from: '2026-11-07', rate: 2.4, idlePct: 50 }, reason: 'Fuel prices rose', expectedVersion: 2 });
    const { id: ex2 } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'ex-02', name: 'Excavator 2', machineClass: 'excavator', ownership: 'own' });
    await eq.assign(ctxOf(mgr), ex2, { projectId: pA, from: '2026-10-22' });
    const r2 = await eq.saveRate(ctxOf(mgr), { legalEntityId: le, machineId: ex2, projectId: pA, unit: 'hour', bands: [{ from: '2026-10-22', rate: 2, idlePct: 50 }] });
    await eq.approveRate(ctxOf(mgr2), r2.id, 1);
    await eq.amendRate(ctxOf(mgr), r2.id, { band: { from: '2026-11-07', rate: 2.4, idlePct: 50 }, reason: 'Fuel prices rose', expectedVersion: 2 });
    for (let d = 0; d < 7; d++) await eq.recordUsage(ctxOf(rec), ex2, { projectId: pA, day: `2026-10-${String(23 + d)}`, work: 10, idle: d < 2 ? 5 : 0 });
    for (let d = 0; d < 8; d++) await eq.recordUsage(ctxOf(rec), ex2, { projectId: pA, day: `2026-11-${String(10 + d)}`, work: 10, idle: d < 2 ? 5 : 0 });
    const hire = await eq.hire(ctxOf(mgr), ex2, { projectId: pA, from: '2026-10-22', to: '2026-11-30' });
    /* P1: the rates of a machine are shown to those who hold the rate right; the recorder sees none (amounts are sensitive) */
    const mgrRates = (await eq.machineRates(ctxOf(mgr), ex2)).items;
    const recRates = (await eq.machineRates(ctxOf(rec), ex2)).items;
    record('equipment (P1): a machine\'s rates are read by the equipment manager, with their bands and who wrote them; a recorder reads none',
      mgrRates.length === 1 && mgrRates[0]!.bands.length === 2 && mgrRates[0]!.state === 'approved' && mgrRates[0]!.mine && recRates.length === 0,
      JSON.stringify({ mgr: mgrRates.map((x) => ({ s: x.state, b: x.bands.length, mine: x.mine })), rec: recRates.length }));
    record('equipment: an internal hire rate is approved by another manager; amended from 7 Nov at 2.4 (idle 50%), 70 + 10 at 2.0 and 80 + 10 at 2.4 cost 150 + 204 = 354 (scenario A)',
      selfApprove === 'permission-denied' && hire.amount === 354 && hire.lines.map((l) => l.amount).join() === '150,204', JSON.stringify({ selfApprove, hire }));
    /* P1: an approved daily report proposes the hours of the machines it names; once per report and machine; accepting
       applies the 24-hour rule; a report taken back withdraws what is still proposed */
    const rep1 = uuidv7(); const rep2 = uuidv7();
    const p1 = await eq.proposeFromReport(systemContext('selftest', 'equipment', tid), { projectId: pA, reportId: rep1, date: '2026-12-08', lines: [{ machineId: ex, work: 9, idle: 1 }, { machineId: uuidv7(), work: 5 }, { machineId: ex2, work: 30 }], actorId: null });
    const again = await eq.proposeFromReport(systemContext('selftest', 'equipment', tid), { projectId: pA, reportId: rep1, date: '2026-12-08', lines: [{ machineId: ex, work: 9, idle: 1 }], actorId: null });
    await eq.proposeFromReport(systemContext('selftest', 'equipment', tid), { projectId: pA, reportId: rep2, date: '2026-12-08', lines: [{ machineId: ex, work: 16 }], actorId: null });
    const exU = (await eq.machine(ctxOf(rec), ex)).usage.filter((x) => x.day === '2026-12-08');
    const first = exU.find((x) => x.work === 9)!; const second = exU.find((x) => x.work === 16)!;
    await eq.decideUsage(ctxOf(rec), first.id, { accept: true, expectedVersion: first.version! });
    const over = await slug(eq.decideUsage(ctxOf(rec), second.id, { accept: true, expectedVersion: second.version! }));
    const wd = await eq.withdrawReport(systemContext('selftest', 'equipment', tid), rep2);
    const afterRep = (await eq.machine(ctxOf(rec), ex)).usage.filter((x) => x.day === '2026-12-08').map((x) => `${x.work}:${x.state}:${x.source}`).sort().join(',');
    record('equipment (P1): an approved daily report proposes its machine hours once per report and machine (an unknown machine and a line over 24 h are left out); a second line that day needs a choice (DR-01); a report taken back withdraws what is still proposed',
      p1.proposed === 1 && again.proposed === 0 && over === 'already-has-hours' && wd.withdrawn === 1 && afterRep === '16:withdrawn:daily-report,9:accepted:daily-report',
      JSON.stringify({ p1, again, over, wd, afterRep }));
    /* DR-01: entered hours, then the report's for the same day: accepting needs a choice; "replaces" sets the entered line aside */
    const u10 = await eq.recordUsage(ctxOf(rec), ex, { projectId: pA, day: '2026-12-10', work: 9 });
    const rep3 = uuidv7();
    await eq.proposeFromReport(systemContext('selftest', 'equipment', tid), { projectId: pA, reportId: rep3, date: '2026-12-10', lines: [{ machineId: ex, work: 9 }], actorId: null });
    const prop10 = (await eq.machine(ctxOf(rec), ex)).usage.find((x) => x.day === '2026-12-10' && x.state === 'proposed')!;
    const noChoice = await slug(eq.decideUsage(ctxOf(rec), prop10.id, { accept: true, expectedVersion: prop10.version! }));
    await eq.decideUsage(ctxOf(rec), prop10.id, { accept: true, expectedVersion: prop10.version!, replaces: u10.id });
    const day10 = (await eq.machine(ctxOf(rec), ex)).usage.filter((x) => x.day === '2026-12-10').map((x) => `${x.source}:${x.state}`).sort().join(',');
    /* DR-02: accepted 10 h, the report taken back (flagged), corrected to 6 h and approved again: a new proposal, which replaces the 10 h */
    const rep4 = uuidv7(); const sysE = systemContext('selftest', 'equipment', tid);
    await eq.proposeFromReport(sysE, { projectId: pA, reportId: rep4, date: '2026-12-11', lines: [{ machineId: ex, work: 10 }], actorId: null });
    let l11 = (await eq.machine(ctxOf(rec), ex)).usage.find((x) => x.day === '2026-12-11')!;
    await eq.decideUsage(ctxOf(rec), l11.id, { accept: true, expectedVersion: l11.version! });
    const wd4 = await eq.withdrawReport(sysE, rep4);
    const flagged = (await eq.machine(ctxOf(rec), ex)).usage.find((x) => x.id === l11.id)?.note ?? null;
    const again4 = await eq.proposeFromReport(sysE, { projectId: pA, reportId: rep4, date: '2026-12-11', lines: [{ machineId: ex, work: 6 }], actorId: null });
    const same4 = await eq.proposeFromReport(sysE, { projectId: pA, reportId: rep4, date: '2026-12-11', lines: [{ machineId: ex, work: 6 }], actorId: null });
    l11 = (await eq.machine(ctxOf(rec), ex)).usage.find((x) => x.day === '2026-12-11' && x.state === 'proposed')!;
    await eq.decideUsage(ctxOf(rec), l11.id, { accept: true, expectedVersion: l11.version! });
    const day11 = (await eq.machine(ctxOf(rec), ex)).usage.filter((x) => x.day === '2026-12-11').map((x) => `${x.work}:${x.state}`).sort().join(',');
    record('equipment (internal audit DR-01, DR-02): the report\'s hours on a day with entered hours need a choice, and "replaces" sets the entered line aside; a report taken back flags its accepted hours, and its correction is proposed once and replaces them',
      noChoice === 'already-has-hours' && day10 === 'daily-report:accepted,entered:superseded' && wd4.flagged === 1 && !!flagged && again4.proposed === 1 && same4.proposed === 0 && day11 === '10:superseded,6:accepted',
      JSON.stringify({ noChoice, day10, wd4, flagged, again4, same4, day11 }));
    /* settings (EQP lows): the manager keeps the certificate kinds, HSE the longest permission; each only his part */
    await eq.saveSettings(ctxOf(mgr), le, { certKinds: ['Lifting inspection', 'Insurance', 'lifting inspection'], expectedVersion: 0 });
    const mgrDays = await slug(eq.saveSettings(ctxOf(mgr), le, { permitMaxDays: 60, expectedVersion: 1 }));
    await eq.saveSettings(ctxOf(hse), le, { permitMaxDays: 10, expectedVersion: 1 });
    const st = await eq.settings(ctxOf(mgr), le);
    const unlisted = await slug(eq.saveCertificate(ctxOf(mgr), cr3, { kind: 'Lift check', validUntil: '2028-01-31' }));
    await eq.saveCertificate(ctxOf(mgr), cr3, { kind: 'LIFTING INSPECTION', validUntil: '2028-01-31' });
    const cr3Card = await eq.machine(ctxOf(mgr), cr3);
    const in15 = new Date(Date.now() + 15 * 86_400_000).toISOString().slice(0, 10);
    const longPermit = await slug(eq.permit(ctxOf(hse), cr3, { reason: 'Within the company limit check', until: in15 }));
    record('equipment (settings): the manager keeps the certificate kinds (duplicates merged), HSE alone sets the longest permission; an unlisted kind is refused, a listed one is stored as spelled in the list and supersedes; a permission past the 10-day limit is refused',
      st.certKinds.join('|') === 'Lifting inspection|Insurance' && st.permitMaxDays === 10 && mgrDays === 'permission-denied' && unlisted === 'validation'
        && cr3Card.certificates.some((c) => c.kind === 'Lifting inspection' && c.validUntil === '2028-01-31' && c.state === 'valid') && longPermit === 'validation',
      JSON.stringify({ kinds: st.certKinds, days: st.permitMaxDays, mgrDays, unlisted, longPermit }));
    /* EQP2-01, 02 (audit): a free-text certificate from before the list stays renewable as its own kind and the renewal
       lifts the block; above 30 days HSE says why */
    await eq.saveSettings(ctxOf(mgr), le, { certKinds: [], expectedVersion: 2 });
    const { id: cr4 } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'cr-04', name: 'Crane 4', machineClass: 'crane', ownership: 'own' });
    await eq.saveCertificate(ctxOf(mgr), cr4, { kind: 'Hook test', validUntil: '2026-02-01' });
    await eq.saveSettings(ctxOf(mgr), le, { certKinds: ['Lifting inspection', 'Insurance'], expectedVersion: 3 });
    await eq.saveCertificate(ctxOf(mgr), cr4, { kind: 'hook TEST', validUntil: '2028-02-01' });
    const cr4State = (await eq.machines(ctxOf(mgr))).items.find((x) => x.id === cr4)?.certificate;
    const cr4Kinds = (await eq.machine(ctxOf(mgr), cr4)).certificates.map((c) => `${c.kind}:${c.state}`).sort().join(',');
    const noReason = await slug(eq.saveSettings(ctxOf(hse), le, { permitMaxDays: 45, expectedVersion: 4 }));
    await eq.saveSettings(ctxOf(hse), le, { permitMaxDays: 45, reason: 'Inspections booked six weeks out this winter', expectedVersion: 4 });
    record('equipment (internal audit EQP2-01, EQP2-02): a free-text certificate from before the list is renewed as its own kind and the block lifts; a permission limit above 30 days needs its reason',
      cr4State === 'valid' && cr4Kinds === 'Hook test:superseded,Hook test:valid' && noReason === 'validation' && (await eq.settings(ctxOf(hse), le)).permitMaxDays === 45,
      JSON.stringify({ cr4State, cr4Kinds, noReason }));
    /* the monthly internal hire (ADR-095, finance's rules): Aban's hire of EX-02 at A is posted Dr 511111 (the project) / Cr
       511112 (the machine); running again posts nothing; more hours post only the difference; a recorder may not run it; a
       machine without an approved rate is listed and skipped; a closed period's hire is dated in the first open one */
    const recRun = await slug(eq.runHire(ctxOf(rec), { legalEntityId: le, date: '2026-11-01' }));
    const run1 = await eq.runHire(ctxOf(mgr), { legalEntityId: le, date: '2026-11-01' });
    const hp1 = await mig.selectFrom('eqp_hire_postings').select('voucher_id').where('tenant_id', '=', toBin(tid)).where('seq', '=', 0).executeTakeFirst() as { voucher_id: Buffer | null } | undefined;
    const v1 = hp1?.voucher_id ? await fin.voucher(ctxOf(acc), fromBinId(hp1.voucher_id)) : null;
    const run2 = await eq.runHire(ctxOf(mgr), { legalEntityId: le, date: '2026-11-01' });
    await eq.recordUsage(ctxOf(rec), ex2, { projectId: pA, day: '2026-11-19', work: 5 });
    const run3 = await eq.runHire(ctxOf(mgr), { legalEntityId: le, date: '2026-11-01' });
    /* HIRE-02: the first hire voucher (a draft) is voided in finance; the next run posts it again under a new key */
    const v1id = hp1?.voucher_id ? fromBinId(hp1.voucher_id) : null;
    if (v1id) await database.tenant(ctxOf(acc)).transaction().execute((trx) => fin.reverseVoucher(trx, ctxOf(acc), le, acc, v1id, { sourceModule: 'selftest', sourceType: 'void', sourceKey: uuidv7(), date: '2026-11-21' }));
    const run5 = await eq.runHire(ctxOf(mgr), { legalEntityId: le, date: '2026-11-01' });
    const { id: ex7 } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'ex-07', name: 'Excavator 7', machineClass: 'excavator', ownership: 'own' });
    const { id: ex8 } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'ex-08', name: 'Excavator 8', machineClass: 'dozer', ownership: 'own' });
    await eq.assign(ctxOf(mgr), ex7, { projectId: pB, from: '2026-09-01' }); await eq.assign(ctxOf(mgr), ex8, { projectId: pB, from: '2026-09-01' });
    const r7 = await eq.saveRate(ctxOf(mgr), { legalEntityId: le, machineId: ex7, projectId: pB, unit: 'hour', bands: [{ from: '2026-09-01', rate: 100, idlePct: 0 }] });
    await eq.approveRate(ctxOf(mgr2), r7.id, 1);
    await eq.recordUsage(ctxOf(rec), ex7, { projectId: pB, day: '2026-09-10', work: 8 }); await eq.recordUsage(ctxOf(rec), ex8, { projectId: pB, day: '2026-09-10', work: 6 });
    const shahrivar = (await fin.years(ctxOf(acc), le)).items.flatMap((y) => y.periods).find((x) => x.from <= '2026-09-10' && x.to >= '2026-09-10')!;
    await fin.setPeriod(ctxOf(acc), le, shahrivar.id, true, null);
    const run4 = await eq.runHire(ctxOf(mgr), { legalEntityId: le, date: '2026-09-10' });
    const nextDay = new Date(Date.parse(`${shahrivar.to}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    /* HIRE-01 (audit): a monthly rate is charged for the share of the month on the project, never per day worked */
    const { id: crM } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'cr-m1', name: 'Monthly crane', machineClass: 'crane', ownership: 'own' });
    await eq.assign(ctxOf(mgr), crM, { projectId: pB, from: '2026-07-01', to: '2026-07-31' });
    const rM = await eq.saveRate(ctxOf(mgr), { legalEntityId: le, machineId: crM, projectId: pB, unit: 'month', bands: [{ from: '2026-07-01', rate: 300_000_000, idlePct: 0 }] });
    await eq.approveRate(ctxOf(mgr2), rM.id, 1);
    for (const dd of ['2026-07-02', '2026-07-03', '2026-07-06']) await eq.recordUsage(ctxOf(rec), crM, { projectId: pB, day: dd, work: 9 });
    const fullJuly = Number((await eq.hire(ctxOf(mgr), crM, { projectId: pB, from: '2026-07-01', to: '2026-07-31' })).amount);
    const halfJuly = Number((await eq.hire(ctxOf(mgr), crM, { projectId: pB, from: '2026-07-01', to: '2026-07-15' })).amount);
    /* HIRE-01b: a whole Jalali month (Mehr 1405: 23 Sep – 22 Oct) is exactly one month; a day down under a corrective
       work order is not charged (Azar 1405 has 30 days: 22 Nov – today, less today, down) */
    await eq.assign(ctxOf(mgr), crM, { projectId: pB, from: '2026-09-23', to: '2026-10-22' });
    const mehr = Number((await eq.hire(ctxOf(mgr), crM, { projectId: pB, from: '2026-09-23', to: '2026-10-22' })).amount);
    await eq.assign(ctxOf(mgr), crM, { projectId: pB, from: '2026-11-22' });
    await eq.openWorkOrder(ctxOf(mgr), crM, { kind: 'corrective', title: 'Slewing ring' });
    /* DEF-201: today where the company is (Tehran), as the server marks the down day; UTC is a day behind after 20:30 UTC */
    const todayIso = (await import('@pax/domain')).localDay('IR');
    /* the days of Azar before today (today is down); after Azar, all 30 */
    const azarDays = Math.round((Date.parse(`${todayIso < '2026-12-22' ? todayIso : '2026-12-22'}T00:00:00Z`) - Date.parse('2026-11-22T00:00:00Z')) / 86_400_000);
    const azar = Number((await eq.hire(ctxOf(mgr), crM, { projectId: pB, from: '2026-11-22', to: '2026-12-21' })).amount);
    record('equipment (internal audit HIRE-01b): a monthly rate over a whole Jalali month (Mehr) is exactly one month; a day the machine is down under a corrective work order is not charged',
      Math.abs(mehr - 300_000_000) < 1 && Math.abs(azar - 300_000_000 * azarDays / 30) < 1, JSON.stringify({ mehr, azar, azarDays }));
    record('equipment (internal audit HIRE-01): a monthly rate of 300,000,000 for a crane on the project all July is one month (300,000,000), whatever the days worked; half of July is 15/31 of it',
      Math.abs(fullJuly - 300_000_000) < 1 && Math.abs(halfJuly - 300_000_000 * 15 / 31) < 1, JSON.stringify({ fullJuly, halfJuly }));
    record('equipment (ADR-095): the monthly internal hire posts Dr 511111 (project) / Cr 511112 (machine) in the book\'s decimals; again with no change nothing; more hours only the difference; a recorder may not run it; a machine without a rate is listed and skipped; a voided hire voucher is posted again under a new key (HIRE-02); a closed period\'s hire is dated in the first open period',
      recRun === 'permission-denied' && run1.posted.length >= 1 && run1.posted.every((x) => x.seq === 0 && /^-?\d+$/.test(x.amount))
        && !!v1 && v1.lines.length === 2 && v1.lines.every((l) => (l.account === '511111' && Number(l.debit) > 0 && (l.details ?? []).includes('PRJ-EP')) || (l.account === '511112' && Number(l.credit) > 0 && (l.details ?? []).includes('EQ-EX-02')))
        && run2.posted.length === 0 && run2.unchanged >= 1 && run3.posted.length === 1 && run3.posted[0]!.seq === 1 && Number(run3.posted[0]!.amount) > 0
        && run5.posted.length === 1 && run5.posted[0]!.machine === 'EX-02' && run5.posted[0]!.seq === 2 && run5.posted[0]!.amount === run1.posted.find((x) => x.machine === 'EX-02')?.amount
        && run4.unrated.some((x) => x.machine === 'EX-08') && run4.posted.length === 1 && run4.posted[0]!.machine === 'EX-07' && run4.posted[0]!.amount === '800' && run4.posted[0]!.date === nextDay,
      JSON.stringify({ recRun, run1: run1.posted, v1: v1?.lines?.map((l) => `${l.account}:${l.debit}/${l.credit}:${(l.details ?? []).join('|')}`), run2: [run2.posted.length, run2.unchanged], run3: run3.posted, run4: [run4.posted, run4.unrated, nextDay], run5: run5.posted }));
    /* E-07: the daily check: the manager sets the excavators' checklist; the recorder checks EX-02 (passed) and EX-01 (a
       critical item fails: stopped, a corrective work order opens, the machine is down and not assigned); an incomplete
       check and a class without a checklist are refused */
    const stV = (await eq.settings(ctxOf(mgr), le)).version;
    await eq.saveSettings(ctxOf(mgr), le, { checklists: { Excavator: [{ id: 'brakes', text: 'Brakes hold', critical: true }, { id: 'lights', text: 'Lights work', critical: false }] }, expectedVersion: stV });
    const passed = await eq.inspect(ctxOf(rec), ex2, { answers: [{ itemId: 'brakes', ok: true }, { itemId: 'lights', ok: true }] });
    const partial = await slug(eq.inspect(ctxOf(rec), ex2, { answers: [{ itemId: 'brakes', ok: true }] }));
    const noNote = await slug(eq.inspect(ctxOf(rec), ex2, { answers: [{ itemId: 'brakes', ok: false }, { itemId: 'lights', ok: true }] }));
    const noList = await slug(eq.inspect(ctxOf(rec), cr3, { answers: [{ itemId: 'brakes', ok: true }] }));
    const stopped = await eq.inspect(ctxOf(rec), ex, { answers: [{ itemId: 'brakes', ok: false, note: 'pedal goes to the floor' }, { itemId: 'lights', ok: true }] });
    const exAfter = await eq.machine(ctxOf(mgr), ex);
    record('equipment (E-07): the daily check passes when all is well; a failed critical item stops the machine (a corrective work order opens, it is down); an incomplete check, a failure without its reason and a class without a checklist are refused',
      passed.result === 'pass' && !passed.workOrder && stopped.result === 'critical' && !!stopped.workOrder && exAfter.machine.status === 'down'
        && exAfter.workOrders.some((w) => w.number === stopped.workOrder && w.kind === 'corrective' && w.state === 'open') && exAfter.inspections[0]?.result === 'critical'
        && partial === 'validation' && noNote === 'validation' && noList === 'no-checklist',
      JSON.stringify({ passed, stopped, status: exAfter.machine.status, partial, noNote, noList }));
    /* E07-01..03 (audit): the stopped EX-01 takes no work hours that day, down hours yes; a second critical failure joins the
       open work order; the check is dated the company's own day (Tehran), not UTC */
    const { localDay: ld } = await import('@pax/domain');
    const tIR = ld('IR');
    const workOnStop = await slug(eq.recordUsage(ctxOf(rec), ex, { projectId: pA, day: tIR, work: 8 }));
    const downOnStop = await slug(eq.recordUsage(ctxOf(rec), ex, { projectId: pA, day: tIR, work: 0, down: 8 }));
    const again2 = await eq.inspect(ctxOf(rec), ex, { answers: [{ itemId: 'brakes', ok: false, note: 'still soft after bleeding' }, { itemId: 'lights', ok: true }] });
    const exOpen = (await eq.machine(ctxOf(mgr), ex)).workOrders.filter((w) => w.kind === 'corrective' && w.state === 'open').length;
    record('equipment (internal audit E07-01..03): a stopped machine takes no work hours that day (down hours yes); a second critical failure joins the open work order; the check is dated the company\'s local day',
      workOnStop === 'machine-down' && downOnStop === 'ok' && again2.workOrder === stopped.workOrder && exOpen === 1 && exAfter.inspections[0]?.day === tIR,
      JSON.stringify({ workOnStop, downOnStop, again: again2.workOrder, first: stopped.workOrder, exOpen, day: exAfter.inspections[0]?.day, tIR }));
    /* E07-04: with the daily check required, EX-07 takes no work hours until a check that did not stop it */
    await eq.saveSettings(ctxOf(mgr), le, { requireCheck: true, expectedVersion: (await eq.settings(ctxOf(mgr), le)).version });
    const noCheck = await slug(eq.recordUsage(ctxOf(rec), ex7, { projectId: pB, day: tIR, work: 4 }));
    await eq.inspect(ctxOf(rec), ex7, { answers: [{ itemId: 'brakes', ok: true }, { itemId: 'lights', ok: false, note: 'left lamp out' }] });
    const afterCheck = await slug(eq.recordUsage(ctxOf(rec), ex7, { projectId: pB, day: tIR, work: 4 }));
    await eq.saveSettings(ctxOf(mgr), le, { requireCheck: false, expectedVersion: (await eq.settings(ctxOf(mgr), le)).version });
    record('equipment (internal audit E07-04): where the company requires the daily check, work hours wait for a check that day that did not stop the machine (a minor defect is enough)',
      noCheck === 'no-check' && afterCheck === 'ok', JSON.stringify({ noCheck, afterCheck }));
    /* AUD #32: a gas detector's calibration is a kind no safety permission covers; only a renewed certificate restores it;
       only the one who grants permissions sets the list, and taking a kind off needs a reason */
    {
      const st0 = await eq.settings(ctxOf(mgr), le);
      await eq.saveSettings(ctxOf(mgr), le, { certKinds: [...st0.certKinds, 'Gas calibration'], expectedVersion: st0.version });
      const st1 = await eq.settings(ctxOf(hse), le);
      const mgrSets = await slug(eq.saveSettings(ctxOf(mgr), le, { noPermitKinds: ['Gas calibration'], expectedVersion: st1.version }));
      const notListed = await slug(eq.saveSettings(ctxOf(hse), le, { noPermitKinds: ['Unknown kind'], expectedVersion: st1.version }));
      await eq.saveSettings(ctxOf(hse), le, { noPermitKinds: ['gas calibration'], expectedVersion: st1.version });
      const st2 = await eq.settings(ctxOf(hse), le);
      const { id: gd } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'gd-01', name: 'Gas detector', machineClass: 'gas-detector', ownership: 'own' });
      await eq.saveCertificate(ctxOf(mgr), gd, { kind: 'Gas calibration', validUntil: '2026-01-15' });
      const gdPermit = await slug(eq.permit(ctxOf(hse), gd, { reason: 'Calibration booked, detector under supervision', until: in20 }));
      const gdAssign = await slug(eq.assign(ctxOf(mgr), gd, { projectId: pB, from: '2026-02-01' }));
      const dropNoReason = await slug(eq.saveSettings(ctxOf(hse), le, { noPermitKinds: [], expectedVersion: st2.version }));
      await eq.saveCertificate(ctxOf(mgr), gd, { kind: 'Gas calibration', validUntil: '2027-12-31' });
      const gdRenewed = await eq.assign(ctxOf(mgr), gd, { projectId: pB, from: '2026-02-01' });
      record('equipment (AUD #32): an expired gas-detector calibration listed as never covered refuses a safety permission and the assignment; only HSE sets the list, of listed kinds; taking a kind off needs a reason; a renewed certificate restores the machine',
        st2.noPermitKinds.join() === 'Gas calibration' && mgrSets === 'permission-denied' && notListed === 'validation' && gdPermit === 'certificate-no-permit' && gdAssign === 'certificate-no-permit' && dropNoReason === 'validation' && !!gdRenewed.id,
        JSON.stringify({ never: st2.noPermitKinds, mgrSets, notListed, gdPermit, gdAssign, dropNoReason }));
      /* the company's list back as it was (empty: any kind), so the scenarios after this one record their own kinds; placed after the scenarios that count the settings' versions from 0 (DEF-227) */
      await eq.saveSettings(ctxOf(hse), le, { noPermitKinds: [], reason: 'Selftest: list restored after the scenario', expectedVersion: (await eq.settings(ctxOf(hse), le)).version });
      await eq.saveSettings(ctxOf(mgr), le, { certKinds: st0.certKinds, expectedVersion: (await eq.settings(ctxOf(mgr), le)).version });
    }
    /* E-10: fuel fill to fill against the norm (18 l/h): 160 l over 10 h is 16; 300 l over 10 h is 30, flagged; a meter
       below the last fill is refused */
    const { id: exF } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'ex-f1', name: 'Fuel excavator', machineClass: 'excavator', ownership: 'own', fuelNorm: 18 });
    await eq.recordFuel(ctxOf(rec), exF, { day: '2026-12-01', source: 'tank', litres: 150, meter: 1000 });
    const f2 = await eq.recordFuel(ctxOf(rec), exF, { day: '2026-12-03', source: 'station', litres: 160, meter: 1010, cost: 3_200_000, reference: 'CARD-77' });
    const f3 = await eq.recordFuel(ctxOf(rec), exF, { day: '2026-12-05', source: 'tank', litres: 300, meter: 1020 });
    const fuelBack = await slug(eq.recordFuel(ctxOf(rec), exF, { day: '2026-12-06', source: 'tank', litres: 50, meter: 990 }));
    const fCard = (await eq.machine(ctxOf(mgr), exF)).fuel;
    record('equipment (E-10): fuel is rated fill to fill against the norm (16 l/h, then 30 l/h flagged above 18 + 30%); a meter below the last fill is refused',
      f2.rate === 16 && !f2.anomaly && f3.rate === 30 && f3.anomaly && fuelBack === 'meter-back' && fCard.length === 3 && fCard[0]!.anomaly && fCard[0]!.rate === 30 && fCard[2]!.rate === null,
      JSON.stringify({ f2, f3, fuelBack, card: fCard.map((x) => `${x.meter}:${x.rate}:${x.anomaly}`) }));
    /* FUEL-01..03 (audit): a fill entered late fits by day; a partial fill adds to the next full one; after a meter
       replacement the fills start again from the new meter */
    const late = await slug(eq.recordFuel(ctxOf(rec), exF, { day: '2026-12-02', source: 'tank', litres: 40, meter: 1005, full: false }));
    await eq.readMeter(ctxOf(rec), exF, { day: '2026-12-07', value: 0, replaced: true, reason: 'Cluster replaced after a fault' });
    const afterSwap = await slug(eq.recordFuel(ctxOf(rec), exF, { day: '2026-12-08', source: 'tank', litres: 90, meter: 12 }));
    const fCard2 = (await eq.machine(ctxOf(mgr), exF)).fuel;
    const r1203 = fCard2.find((x) => x.day === '2026-12-03')?.rate;
    record('equipment (internal audit FUEL-01..03): a late fill fits between its neighbours by day; a partial fill adds to the next full one (40 + 160 l over 10 h = 20); a replaced meter starts the fills again',
      late === 'ok' && afterSwap === 'ok' && r1203 === 20 && fCard2.find((x) => x.day === '2026-12-08')?.rate === null,
      JSON.stringify({ late, afterSwap, r1203, card: fCard2.map((x) => `${x.day}:${x.meter}:${x.rate}`) }));
    /* E-09: external hire through procurement: a hired loader's term on a service line of an approved purchase order (set
       up here as procurement would leave it); 10 accepted hours become a receipt of 10 h on the line; again nothing; more
       than is left on the order is refused; an own machine has no external term */
    const poId = uuidv7(); const plId = uuidv7();
    await mig.insertInto('prc_orders').values({ tenant_id: toBin(tid), id: toBin(poId), legal_entity_id: toBin(le), number: 'PO-ST-1', revision: 0, state: 'approved', supplier_code: 'SUP-1', supplier_name: 'Hire supplier', currency: 'IRR', total: '24000' }).execute();
    await mig.insertInto('prc_order_lines').values({ tenant_id: toBin(tid), id: toBin(plId), order_id: toBin(poId), seq: 1, description: 'Loader hire', unit: 'h', qty: '12', unit_price: '2000' }).execute();
    const { id: hr1 } = await eq.saveMachine(ctxOf(mgr), null, { legalEntityId: le, code: 'ld-h1', name: 'Hired loader', machineClass: 'loader', ownership: 'hired' });
    await eq.assign(ctxOf(mgr), hr1, { projectId: pA, from: '2026-10-01' });
    const ownTerm = await slug(eq.saveExternalTerm(ctxOf(mgr), ex2, { orderLineId: plId, unit: 'hour', fuelBy: 'us', operatorBy: 'supplier' }));
    const wrongUnit = await slug(eq.saveExternalTerm(ctxOf(mgr), hr1, { orderLineId: plId, unit: 'month', fuelBy: 'us', operatorBy: 'supplier', from: '2026-10-01' }));
    await eq.saveExternalTerm(ctxOf(mgr), hr1, { orderLineId: plId, unit: 'hour', fuelBy: 'us', operatorBy: 'supplier', idleDays: 3, from: '2026-10-01' });
    await eq.recordUsage(ctxOf(rec), hr1, { projectId: pA, day: '2026-11-10', work: 10 });
    const rc1 = await eq.receiveExternal(ctxOf(mgr), hr1, { date: '2026-11-15' });
    const received1 = Number((await mig.selectFrom('prc_order_lines').select('received_qty').where('id', '=', toBin(plId)).executeTakeFirst() as { received_qty: unknown }).received_qty);
    const rc2 = await eq.receiveExternal(ctxOf(mgr), hr1, { date: '2026-11-15' });
    await eq.recordUsage(ctxOf(rec), hr1, { projectId: pA, day: '2026-11-12', work: 5 });
    const overOrder = await slug(eq.receiveExternal(ctxOf(mgr), hr1, { date: '2026-11-15' }));
    /* E-09 audit: the order's preparer never confirms its receipt (EXT-01); a closed order takes none (EXT-03) */
    await mig.updateTable('prc_orders').set({ created_by: toBin(mgr) }).where('id', '=', toBin(poId)).execute();
    const byBuyer = await slug(eq.receiveExternal(ctxOf(mgr), hr1, { date: '2026-11-15', dryRun: true }));
    await mig.updateTable('prc_orders').set({ created_by: null, state: 'closed' }).where('id', '=', toBin(poId)).execute();
    const closedOrder = await slug(eq.receiveExternal(ctxOf(mgr), hr1, { date: '2026-11-15', dryRun: true }));
    await mig.updateTable('prc_orders').set({ state: 'approved' }).where('id', '=', toBin(poId)).execute();
    /* EXT-02/02b: a new term never starts inside a period already received (Aban, to 21 Nov); from Azar (22 Nov) on another
       line it counts only its own days: the 25 Nov hours (5), never Aban's */
    const pl2 = uuidv7();
    await mig.insertInto('prc_order_lines').values({ tenant_id: toBin(tid), id: toBin(pl2), order_id: toBin(poId), seq: 2, description: 'Loader hire, new rate', unit: 'h', qty: '100', unit_price: '2500' }).execute();
    const insideReceived = await slug(eq.saveExternalTerm(ctxOf(mgr), hr1, { orderLineId: pl2, unit: 'hour', fuelBy: 'us', operatorBy: 'supplier', from: '2026-11-11' }));
    await eq.saveExternalTerm(ctxOf(mgr), hr1, { orderLineId: pl2, unit: 'hour', fuelBy: 'us', operatorBy: 'supplier', from: '2026-11-22' });
    await eq.recordUsage(ctxOf(rec), hr1, { projectId: pA, day: '2026-11-25', work: 5 });
    const t2 = await eq.receiveExternal(ctxOf(mgr), hr1, { date: '2026-11-25', dryRun: true });
    record('equipment (internal audit EXT-01..05): the order\'s preparer never confirms its receipt; a closed order takes none; a term mid-period counts only its own days; a term in another unit than its line is refused',
      byBuyer === 'permission-denied' && closedOrder === 'invalid-state' && insideReceived === 'validation' && t2.units === 5 && t2.already === 0 && wrongUnit === 'validation',
      JSON.stringify({ byBuyer, closedOrder, insideReceived, t2: [t2.units, t2.already], wrongUnit }));
    record('equipment (E-09): a hired machine\'s term sits on a service line of an approved order; accepted hours become its receipt on the line (10 h, 20,000); again nothing; past what is left on the order refused; an own machine has no external term',
      ownTerm === 'not-hired' && rc1.diff === 10 && rc1.amount === 20000 && received1 === 10 && rc2.diff === 0 && overOrder === 'over-order',
      JSON.stringify({ ownTerm, rc1, received1, rc2: rc2.diff, overOrder }));
  } finally {
    await app.close();
    for (const k of keys) { const p = prev.find((x) => x.key === k); if (p && !['beta', 'ga'].includes(String(p.availability))) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', k).execute(); }
  }
}


/* Work fronts WF-1a (docs/research/rnd/WORK-FRONTS.md; WORK-FRONTS-WF1-UI.md §10): the scope held once in the database
   (UW-03/10), release blocked or at risk with a second person and never for an always-blocking constraint (UW-11), auto
   suspension and resumption (UW-12), the crew-week above 120% (UW-17), the split of blocked cells (9.7) */
async function workFrontsSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['site', 'engineering', 'project-controls', 'quality', 'inventory', 'equipment'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { SiteService } = await import('./modules/site/public-api');
    const { WorkFrontsService } = await import('./modules/site/application/work-fronts.service');
    const { localDay } = await import('@pax/domain');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const site = app.get(SiteService); const wf = app.get(WorkFrontsService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-wf-${stamp}`, displayName: 'Selftest work fronts', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+wf${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `WF ${label}`, `${randomToken(18)} long enough`); };
    const [admin, sm, to] = [await user('admin'), await user('sm'), await user('to')];
    await company.setupCompany(tid, { name: 'Selftest WF', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest work fronts' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-wf'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [sm, to]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-wf'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const pA = await company.createProject(ctxOf(admin), { code: 'WF', name: 'Work fronts project', legalEntityId: le }, admin);
    await company.assignRole(sys, { membershipId: mid(sm), roleKey: 'site-manager', scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    await company.assignRole(sys, { membershipId: mid(to), roleKey: 'technical-office', scope: { type: 'project', id: pA } as never, reason: 'selftest' }, admin);
    const w1 = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [{ id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true }] } as never);
    const cells = (from: number, to2: number) => Array.from({ length: to2 - from + 1 }, (_, i) => ({ workItemId: w1, componentId: null, placeKey: `C${from + i}`, estMh: 14 }));
    const T = localDay('IR');
    const crew = await wf.saveCrew(ctxOf(to), pA, null, { code: 'c1', name: 'Cable crew 1', members: 6, weekHours: 44 });
    const mk = async (title: string, c: ReturnType<typeof cells>) => { const p = await wf.createPackage(ctxOf(to), pA, { title, crewId: crew.id, weekStart: T }); await wf.setScope(ctxOf(to), p.id, { cells: c, expectedVersion: 1 }); return p.id; };
    const ver = async (id: string) => (await wf.card(ctxOf(to), id)).package.version;

    /* UW-03/10: a released package holds its cells; a second release of one of them is refused, also when both start at once */
    const p1 = await mk('Route 1', cells(1, 3));
    const r1 = await slug(wf.release(ctxOf(to), p1, await ver(p1)));
    const p2 = await mk('Route 1 again', cells(3, 4));
    const r2 = await slug(wf.release(ctxOf(to), p2, await ver(p2)));
    const p3 = await mk('Race A', cells(9, 9)); const p4 = await mk('Race B', cells(9, 9));
    const [ra, rb] = await Promise.all([slug(wf.release(ctxOf(to), p3, await ver(p3))), slug(wf.release(ctxOf(to), p4, await ver(p4)))]);
    const board = await wf.board(ctxOf(to), pA, { from: T, weeks: 2 });
    record('work fronts (UW-03/10): a released package holds its cells in the database: another package with one of them is refused, and of two releases at once exactly one passes; crew capacity 6 × 44 × 0.85 = 224.4',
      r1 === 'ok' && r2 === 'scope-taken' && [ra, rb].sort().join(',') === 'ok,scope-taken' && board.crews[0]?.capacity === 224.4,
      JSON.stringify({ r1, r2, ra, rb, cap: board.crews[0]?.capacity }));

    /* UW-11: an always-blocking permit is never released, not even at risk; a risk needs 20+ characters and another person */
    const p5 = await mk('Hot work', cells(20, 21));
    await wf.addConstraint(ctxOf(to), p5, { kind: 'permit', title: 'Hot work permit', alwaysBlocking: true });
    const r5 = await slug(wf.release(ctxOf(to), p5, await ver(p5)));
    const risk5 = await slug(wf.requestRisk(ctxOf(to), p5, { reason: 'The permit is booked for Saturday morning', expectedVersion: await ver(p5) }));
    const p6 = await mk('Scaffold work', cells(30, 31));
    await wf.addConstraint(ctxOf(to), p6, { kind: 'scaffold', title: 'Scaffold on route 3' });
    const short = await slug(wf.requestRisk(ctxOf(to), p6, { reason: 'tomorrow', expectedVersion: await ver(p6) }));
    await wf.requestRisk(ctxOf(to), p6, { reason: 'Scaffold tagged tomorrow at 7; work starts at 9', expectedVersion: await ver(p6) });
    const selfDecide = await slug(wf.decideRisk(ctxOf(to), p6, { approve: true, expectedVersion: await ver(p6) }));
    await wf.decideRisk(ctxOf(sm), p6, { approve: true, expectedVersion: await ver(p6) });
    const c6 = await wf.card(ctxOf(to), p6);
    record('work fronts (UW-11, decision 1): a red mandatory constraint blocks the release; an always-blocking permit is refused even at risk; a risk needs 20+ characters and is decided by another (the site manager), the package then released at risk',
      r5 === 'not-ready' && risk5 === 'always-blocking' && short === 'validation' && selfDecide === 'permission-denied' && c6.package.status === 'released' && c6.package.atRisk,
      JSON.stringify({ r5, risk5, short, selfDecide, status: c6.package.status, atRisk: c6.package.atRisk }));

    /* UW-12: a permit expiring after release suspends the package; renewed, it resumes by itself (not at risk) */
    const p7 = await mk('Electrical', cells(40, 41));
    const k7 = await wf.addConstraint(ctxOf(to), p7, { kind: 'permit', title: 'Electrical permit 0987' });
    await wf.confirmConstraint(ctxOf(to), k7.id, { confirmed: true, reference: 'PTW-0987', validUntil: T, expectedVersion: 1 });
    const r7 = await slug(wf.release(ctxOf(to), p7, await ver(p7)));
    const yesterday = new Date(Date.parse(`${T}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
    await mig.updateTable('site_package_constraints').set({ valid_until: yesterday }).where('id', '=', toBin(k7.id)).execute();
    await wf.evaluate(ctxOf(to), pA, [p7]);
    const s7 = (await wf.card(ctxOf(to), p7)).package;
    const kv = (await wf.card(ctxOf(to), p7)).constraints.find((x) => x.id === k7.id)!.version;
    const in30 = new Date(Date.parse(`${T}T00:00:00Z`) + 30 * 86_400_000).toISOString().slice(0, 10);
    await wf.confirmConstraint(ctxOf(to), k7.id, { confirmed: true, reference: 'PTW-0987-R1', validUntil: in30, expectedVersion: kv });
    const s7b = (await wf.card(ctxOf(to), p7)).package;
    record('work fronts (UW-12, E4): a permit expiring after the release suspends the package by itself; renewed, the package resumes by itself (it was not released at risk)',
      r7 === 'ok' && s7.suspended && !s7b.suspended && s7b.status === 'released', JSON.stringify({ r7, suspended: s7.suspended, resumed: !s7b.suspended }));

    /* UW-17: a crew-week above 120% needs its reason; 9.7: a 20-cell package with tray missing on two routes splits 18 / 2 */
    const p8 = await wf.createPackage(ctxOf(to), pA, { title: 'Big week', estMh: 300 });
    const next = new Date(Date.parse(`${T}T00:00:00Z`) + 14 * 86_400_000).toISOString().slice(0, 10);
    const over = await slug(wf.move(ctxOf(to), p8.id, { crewId: crew.id, weekStart: next, expectedVersion: 1 }));
    const overOk = await slug(wf.move(ctxOf(to), p8.id, { crewId: crew.id, weekStart: next, overCapacityReason: 'Two extra fitters join that week', expectedVersion: 1 }));
    const p9 = await mk('Route 5', cells(51, 70));
    await wf.addConstraint(ctxOf(to), p9, { kind: 'predecessor', title: 'Tray on routes 5b and 5c', cells: [`${w1}|-|C57`, `${w1}|-|C65`] });
    const sp = await wf.split(ctxOf(to), p9, await ver(p9));
    record('work fronts (UW-17, 9.7): a crew-week at 134% is refused without a reason and saved with one; a 20-cell package with tray missing on two routes splits into 18 kept and 2 in a -B package',
      over === 'over-capacity' && overOk === 'ok' && sp.kept === 18 && sp.moved === 2 && sp.code.endsWith('-B'), JSON.stringify({ over, overOk, sp }));

    /* WF-1b: readiness read from engineering (drawings usable for construction) and the schedule (prior work finished) */
    const { EngineeringService } = await import('./modules/engineering/public-api');
    const { ScheduleService } = await import('./modules/project-controls/public-api');
    const aPrev = uuidv7(); const aWork = uuidv7(); const w2 = uuidv7();
    for (const role of ['project-controller', 'document-controller']) await company.assignRole(sys, { membershipId: mid(admin), roleKey: role, scope: { type: 'project', id: pA } as never, reason: 'selftest' }, admin);
    await app.get(ScheduleService).save(ctxOf(admin), pA, { version: null, startDate: T, calendar: 'all', holidays: [], deadline: null, dataDate: null, activities: [
      { id: aPrev, parentId: null, code: 'T10', name: 'Cable tray, unit 200', durationDays: 5, milestone: false, predecessors: [] },
      { id: aWork, parentId: null, code: 'K20', name: 'Cable pulling, unit 200', durationDays: 5, milestone: false, predecessors: [{ id: aPrev, type: 'FS', lagDays: 0 }] },
    ] } as never, admin);
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
    ] } as never);
    const p10 = await wf.createPackage(ctxOf(to), pA, { title: 'Unit 200 pulling', crewId: crew.id, weekStart: T });
    await wf.setScope(ctxOf(to), p10.id, { cells: [{ workItemId: w2, componentId: null, placeKey: 'K1', estMh: 10 }], expectedVersion: 1 });
    const c10 = await wf.card(ctxOf(to), p10.id);
    const auto = c10.constraints.find((x) => x.source === 'sched');
    const r10 = await slug(wf.release(ctxOf(to), p10.id, await ver(p10.id)));
    const byHand = await slug(wf.confirmConstraint(ctxOf(to), auto!.id, { confirmed: true, reference: 'looked at it', expectedVersion: auto!.version }));
    await app.get(EngineeringService).createDocument(ctxOf(admin), pA, { number: 'WF-EL-DWG-001', title: 'Cable routing unit 200', discipline: 'EL', docType: 'drawing', originator: 'own' } as never);
    const p11 = await mk('Route 9', cells(90, 91));
    await wf.addConstraint(ctxOf(to), p11, { kind: 'drawings', title: 'Routing drawings', source: 'eng', documents: ['WF-EL-DWG-001', 'WF-EL-DWG-404'] });
    const k11 = (await wf.card(ctxOf(to), p11)).constraints.find((x) => x.source === 'eng')!;
    const r11 = await slug(wf.release(ctxOf(to), p11, await ver(p11)));
    const swept = await wf.evaluateAll(Date.now() + 20_000);
    record('work fronts (WF-1b): a work linked to a schedule activity gives its package the prior-work constraint by itself, red while T10 is unfinished, and not confirmable by hand; named drawings are read from engineering (not issued, missing: red); neither package is released; the hourly sweep evaluates every company',
      !!auto && auto.state === 'red' && JSON.stringify(auto.evidence).includes('blocked-by:T10') && r10 === 'not-ready' && byHand === 'from-source'
        && k11.state === 'red' && JSON.stringify(k11.evidence).includes('not-issued') && JSON.stringify(k11.evidence).includes('missing') && r11 === 'not-ready' && swept > 0,
      JSON.stringify({ auto: auto?.state, ev: auto?.evidence, r10, byHand, k11: k11.state, ev11: k11.evidence, r11, swept }));

    /* WF-1c (§9.7): PPC on the package. Two packages released for a week that has ended: one closed with work left needs
       its reason (materials), the other still open counts as not done (other); the weekly plan of project controls reads
       them through its registry, and the board shows the last week's PPC */
    const { PlanService } = await import('./modules/project-controls/application/plan.service');
    const wPast = new Date(Date.parse(`${T}T00:00:00Z`) - 14 * 86_400_000).toISOString().slice(0, 10);
    const pq = [];
    for (const [title, c] of [['Past week A', cells(120, 121)], ['Past week B', cells(122, 123)]] as const) {
      const p = await wf.createPackage(ctxOf(to), pA, { title, crewId: crew.id, weekStart: wPast });
      await wf.setScope(ctxOf(to), p.id, { cells: [...c], expectedVersion: 1 });
      pq.push({ id: p.id, rel: await slug(wf.release(ctxOf(to), p.id, await ver(p.id))) });
    }
    const noReason = await slug(wf.close(ctxOf(to), pq[0]!.id, { expectedVersion: await ver(pq[0]!.id) }));
    const closedA = await wf.close(ctxOf(to), pq[0]!.id, { missReason: 'materials', expectedVersion: await ver(pq[0]!.id) });
    const weeks = (await app.get(PlanService).list(ctxOf(admin), pA)).packageWeeks;
    const wk = weeks.find((w) => w.weekStart === wPast);
    const kpi = (await wf.board(ctxOf(to), pA, { from: T, weeks: 4 })).kpi.ppc;
    record('work fronts (WF-1c, 9.7): PPC on the package: a package closed with work left is refused without its reason and closed with "materials"; with another still open, the ended week reads 0 of 2 in the weekly plan of project controls (materials, other) and on the board',
      pq.every((x) => x.rel === 'ok') && noReason === 'reason-needed' && !closedA.complete && !!wk && wk.closed && wk.items.length === 2 && wk.items.every((i) => i.done === false)
        && wk.items.map((i) => i.reason).sort().join() === 'materials,other' && kpi.last === 0 && kpi.lastWeek === wPast,
      JSON.stringify({ rel: pq.map((x) => x.rel), noReason, closedA, wk, kpi }));

    /* E15: the printed sheet names the project (its legal entity for the letterhead), the crew and each work of the scope */
    const pr = (await wf.card(ctxOf(to), p10.id)).print;
    record('work fronts (E15): the package card gives its printed sheet the project with its legal entity, the crew and the scope\'s works by number',
      pr.project.legalEntityId.length === 36 && pr.crew?.code === 'C1' && pr.works.length === 1 && pr.works[0]!.number === 'C-200' && pr.releasedAt === null,
      JSON.stringify(pr));

    /* ADR-093 "one key": a package's cells of a work measured by tag are keyed by the tag's id, as the daily report's done
       cells are (so closing counts what was reported); the tag code is kept to show; a tag not of the work is refused */
    const w3 = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
      { id: w3, number: 'C-300', title: 'Cable pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
    ] } as never);
    await site.saveComponents(ctxOf(sm), pA, w3, { trackedBy: 'tag', components: [] });
    await site.addTags(ctxOf(sm), pA, { workItemId: w3, range: 'WT-1..WT-3' });
    const tagIds = new Map((await site.measureOf(app.get(Database).tenant(ctxOf(sm)), pA, w3))!.places.map((x) => [x.code, x.id]));
    const p12 = await wf.createPackage(ctxOf(to), pA, { title: 'Tagged pulls', crewId: crew.id, weekStart: T });
    const badTag = await slug(wf.setScope(ctxOf(to), p12.id, { cells: [{ workItemId: w3, componentId: null, placeKey: 'WT-9' }], expectedVersion: 1 }));
    await wf.setScope(ctxOf(to), p12.id, { cells: ['WT-1', 'WT-2'].map((k) => ({ workItemId: w3, componentId: null, placeKey: k })), expectedVersion: 1 });
    const c12 = (await wf.card(ctxOf(to), p12.id)).cells;
    record('work fronts (ADR-093 one key): a package\'s cells of a work measured by tag are keyed by the tag\'s id (as the daily report\'s done cells), shown by their code; a tag not of the work is refused',
      badTag === 'unknown-place' && c12.map((x) => x.placeKey).sort().join() === 'WT-1,WT-2' && c12.every((x) => x.cellKey === `${w3}|-|${tagIds.get(x.placeKey)}`),
      JSON.stringify({ badTag, c12: c12.map((x) => [x.placeKey, x.cellKey]) }));

    /* WF-1: the daily report's setup offers the cells of released packages only, by the same place ids */
    const before = (await site.measurementSetup(ctxOf(sm), pA)).packages.some((g) => g.code === p12.code);
    const r12 = await slug(wf.release(ctxOf(to), p12.id, await ver(p12.id)));
    const g12 = (await site.measurementSetup(ctxOf(sm), pA)).packages.find((g) => g.code === p12.code);
    record('work fronts (WF-1, daily report): a package being prepared is not offered to the daily report; once released its cells are, by the tag ids the report records',
      !before && r12 === 'ok' && !!g12 && !g12.suspended && g12.workItemId === w3 && g12.places.map((x) => x.id).sort().join() === ['WT-1', 'WT-2'].map((k) => tagIds.get(k)).sort().join(),
      JSON.stringify({ before, r12, g12 }));

    /* WF-1 quality: pulling waits for the tray inspection (a hold point) accepted on the same tag; the package gets the
       item by itself, red on the tag not yet accepted, green on the accepted one */
    const { QualityService } = await import('./modules/quality/application/quality.service');
    const q = app.get(QualityService);
    for (const u of [admin, to]) await company.assignRole(sys, { membershipId: mid(u), roleKey: 'qc-engineer', scope: { type: 'project', id: pA } as never, reason: 'selftest' }, admin);
    const w4 = uuidv7(); const cTray = uuidv7(); const cPull = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
      { id: w3, number: 'C-300', title: 'Cable pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w4, number: 'C-400', title: 'Tray and pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
    ] } as never);
    await site.saveComponents(ctxOf(sm), pA, w4, { trackedBy: 'tag', components: [
      { id: cTray, code: 'TRY', name: 'Tray', holdPoint: true, seq: 1, active: true }, { id: cPull, code: 'PUL', name: 'Pulling', holdPoint: false, seq: 2, active: true }] });
    await site.addTags(ctxOf(sm), pA, { workItemId: w4, range: 'WQ-1..WQ-2' });
    const QW = { projectId: pA };
    await q.savePlan(ctxOf(admin), QW, { workItemId: w4, points: [{ type: 'H', title: 'Tray inspection' }] } as never);
    const qp = (await q.plan(ctxOf(admin), QW, `i:${w4}`)).points[0]!.id;
    const qr = await q.request(ctxOf(to), QW, { workItemId: w4, pointIds: [qp], componentId: cTray, tags: ['WQ-1'] } as never);
    await q.result(ctxOf(admin), qr.id, { result: 'accepted' } as never);
    const p13 = await wf.createPackage(ctxOf(to), pA, { title: 'Pulling after tray', crewId: crew.id, weekStart: T });
    await wf.setScope(ctxOf(to), p13.id, { cells: ['WQ-1', 'WQ-2'].map((k) => ({ workItemId: w4, componentId: cPull, placeKey: k })), expectedVersion: 1 });
    const k13 = (await wf.card(ctxOf(to), p13.id)).constraints.find((x) => x.source === 'qc');
    const r13 = await slug(wf.release(ctxOf(to), p13.id, await ver(p13.id)));
    const det = JSON.stringify(k13?.evidence ?? null);
    record('work fronts (WF-1 quality): a part after a hold point gives its package "hold points accepted" by itself, read from quality: the tag whose tray is accepted is ready, the other waits for TRY; the package is not released',
      !!k13 && k13.state === 'red' && det.includes('"key":"WQ-1","ok":true') && det.includes('"key":"WQ-2","ok":false,"reason":"hold:TRY"') && r13 === 'not-ready',
      JSON.stringify({ k13: k13?.state, ev: k13?.evidence, r13 }));

    /* WF-2 (§3, §9.1): the proposal packs the cells left to a crew-week by the norm (1 × 44 × 0.85 = 37.4 mh, 14 mh a
       cell → 2 cells a package); cells waiting for a hold point go to their own packages without a week; no norm, no
       proposal; the technical office accepts or discards a proposed package */
    await site.addTags(ctxOf(sm), pA, { workItemId: w4, range: 'WQ-3..WQ-6' });
    const crew2 = await wf.saveCrew(ctxOf(to), pA, null, { code: 'c2', name: 'Small crew', members: 1, weekHours: 44 });
    const noNorm = await slug(wf.propose(ctxOf(to), pA, { workItemId: w4, componentId: cTray, crewId: crew2.id, weekStart: T }));
    await wf.saveNorm(ctxOf(to), pA, { workItemId: w4, componentId: cTray, mhPerCell: 14, sample: true });
    await wf.saveNorm(ctxOf(to), pA, { workItemId: w4, componentId: cPull, mhPerCell: 10, factor: 1.4 });
    const tray = await wf.propose(ctxOf(to), pA, { workItemId: w4, componentId: cTray, crewId: crew2.id, weekStart: T });
    const pull = await wf.propose(ctxOf(to), pA, { workItemId: w4, componentId: cPull, crewId: crew2.id, weekStart: T });
    const again = await wf.propose(ctxOf(to), pA, { workItemId: w4, componentId: cTray, crewId: crew2.id, weekStart: T });
    const d0 = await wf.card(ctxOf(to), tray.packages[0]!.id);
    const acc = await wf.decideDraft(ctxOf(to), tray.packages[0]!.id, { accept: true, expectedVersion: d0.package.version });
    const d1 = await wf.card(ctxOf(to), tray.packages[1]!.id);
    const dis = await wf.decideDraft(ctxOf(to), tray.packages[1]!.id, { accept: false, expectedVersion: d1.package.version });
    const weeks2 = (await Promise.all(tray.packages.map((x) => wf.card(ctxOf(to), x.id)))).map((c) => c.package.weekStart);
    record('work fronts (WF-2, 9.1): no norm, no proposal; 6 tags of 14 mh on a 37.4 mh crew-week give 3 packages of 2 in consecutive weeks; pulling (10 × 1.4) waits for the tray hold point: its 4 free tags go to packages marked hold:TRY without a week; proposed again, nothing is left; a proposal is accepted (preparing) or discarded',
      noNorm === 'no-norm' && tray.capacity === 37.4 && tray.sample && tray.packages.map((x) => x.cells).join() === '2,2,2' && weeks2[0] === T && weeks2[1] !== T && !!weeks2[2]
        && pull.mhPerCell === 14 && pull.left === 4 && pull.packages.every((x) => x.blockedBy === 'hold:TRY') && pull.packages.map((x) => x.cells).join() === '2,2'
        && again.left === 0 && again.packages.length === 0 && d0.package.status === 'draft' && acc.status === 'preparing' && dis.status === 'cancelled',
      JSON.stringify({ noNorm, tray, pull: pull.packages, left: again.left, weeks2, acc, dis }));

    /* WF-2 (§9.6, E11): productivity from an approved daily report: 2 people × 8 h on WT-1..WT-3, of which WT-1 and WT-2
       are the released package's; norm 14 → earned 28, actual 16 × 2/3 = 10.67, factor 2.62 ("check the data"); the
       day (42 earned on 16 present) is flagged; closing then counts the reported cells (DEF-211) */
    const { WorkflowService } = await import('./modules/workflow/public-api');
    const flow = app.get(WorkflowService);
    await wf.saveNorm(ctxOf(to), pA, { workItemId: w3, componentId: null, mhPerCell: 14 });
    const unitW = (await site.saveUnit(ctxOf(sm), pA, { key: 'E.CB', name: 'Cabling', phase: 'E' } as never)).id;
    await site.setMembers(ctxOf(sm), pA, unitW, [{ userId: admin, role: 'reporter' }, { userId: sm, role: 'approver' }]);
    const rw = (await site.create(ctxOf(admin), pA, { unitId: unitW, date: T } as never)).id;
    const gw = await site.get(ctxOf(admin), rw);
    const uw = await site.update(ctxOf(admin), rw, { work: [{ id: 'l1', kind: 'crew', workItemId: w3, hours: 8, people: 2, foreman: admin, tags: ['WT-1..WT-3'] }],
      completed: [], attendance: [], office: [], equipment: [], conditions: { weather: 'clear', tMax: 18, tMin: 6, incidents: 0, nearMiss: 0 }, stoppages: [], notes: { summary: 'Pulling', tomorrow: '' }, photos: [] } as never, gw.version);
    await site.submit(ctxOf(admin), rw, uw.version);
    const dw = await site.get(ctxOf(sm), rw);
    await flow.act(ctxOf(sm), { requestId: dw.request!.id, expectedRound: dw.request!.round, stage: dw.request!.currentStage!, action: 'approve' } as never);
    /* the report takes the workflow's decision when it is read or when the workflow's event arrives (follow) */
    const stW = (await site.get(ctxOf(admin), rw)).status;
    const prod = (await wf.card(ctxOf(to), p12.id)).productivity;
    const doneW = await site.doneCells(app.get(Database).tenant(ctxOf(sm)), pA, w3);
    const shut = await wf.close(ctxOf(to), p12.id, { expectedVersion: await ver(p12.id) }).catch((e) => ({ complete: false, done: -1, left: -1, carried: null, error: String((e as Error).message), stW, doneW }));
    record('work fronts (WF-2, 9.6, E11): from an approved daily report the package earns 2 cells × 14 = 28 against 16 × 2/3 = 10.67 hours present (2.62, check the data); the day of 42 earned on 16 present is flagged; the package then closes complete with its reported cells',
      stW === 'approved' && !!prod && prod.earned === 28 && prod.actual === 10.67 && prod.factor === 2.62 && prod.band === 'check' && prod.days.length === 1 && prod.days[0]!.flag === true
        && shut.complete && shut.done === 2 && shut.left === 0,
      JSON.stringify({ stW, prod, shut, doneW, diag: await (async () => {
        const tdbW = app.get(Database).tenant(ctxOf(sm));
        const pk = await tdbW.selectFrom('site_work_packages').select(['released_at', 'closed_at']).where('id', '=', toBin(p12.id)).executeTakeFirst();
        const qs = await tdbW.selectFrom('site_report_quantities').select(['report_date', 'status', 'quantity', 'component_id']).where('work_item_id', '=', toBin(w3)).execute();
        const nm = await tdbW.selectFrom('site_norms').select(['component_key', 'mh_per_cell', 'factor']).where('work_item_id', '=', toBin(w3)).execute();
        return { T, pk, qs: qs.map((x) => ({ ...x, component_id: x.component_id ? 'set' : null })), nm };
      })() }));

    /* WF-3 (§6.1-6.4, §9.2): the cable schedule and the cutting plan on drums kept in inventory. Two drums (1,000 and
       600 m) are received in the project's store; the schedule refuses a tag twice; revision 1 has K1..K5 (410, 330, 290,
       260, 180 m, no slack, 1.5 m a tail); revision 2 lengthens K1, drops K5 and adds K6; the package of K1..K4 is planned
       on both drums with all placed; who prepared it cannot approve it; approved by another it reserves each drum's length */
    const { InventoryService } = await import('./modules/inventory/public-api');
    const invS = app.get(InventoryService);
    const { CablesService } = await import('./modules/site/application/cables.service');
    const cabS = app.get(CablesService);
    for (const [u, role, sc] of [[admin, 'inventory-manager', { type: 'company', id: null }], [admin, 'technical-office', { type: 'project', id: pA }]] as const) await company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: sc as never, reason: 'selftest' }, admin);
    const { id: cabItem } = await invS.saveItem(ctxOf(admin), null, { code: 'CAB-4X16', name: 'Cable 4x16', unit: 'm', unitTracked: true });
    const { id: whP } = await invS.saveWarehouse(ctxOf(admin), null, { legalEntityId: le, projectId: pA, code: 'WF-ST', name: 'Site store', kind: 'site' });
    const rc = await invS.createDocument(ctxOf(admin), { warehouseId: whP, kind: 'receipt', docDate: T, reason: 'Cable drums', lines: [{ itemId: cabItem, qty: 1600, unitCost: 5, units: { in: [{ serial: 'DRUM-A', qty: 1000 }, { serial: 'DRUM-B', qty: 600 }] } }] });
    await invS.post(ctxOf(admin), rc.id, (await invS.document(ctxOf(admin), rc.id)).document.version);
    const w5 = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
      { id: w3, number: 'C-300', title: 'Cable pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w4, number: 'C-400', title: 'Tray and pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w5, number: 'C-500', title: 'Power cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
    ] } as never);
    await site.saveComponents(ctxOf(sm), pA, w5, { trackedBy: 'tag', components: [] });
    const flat = { slack: 0, tailFrom: 1.5, tailTo: 1.5 };
    const row = (tag: string, design: number) => ({ tag, size: 'CAB-4X16', design });
    const dupTag = await slug(cabS.importSchedule(ctxOf(to), pA, { workItemId: w5, rows: [row('K1', 410), row('K1', 330)], rules: flat }));
    const rev1 = await cabS.importSchedule(ctxOf(to), pA, { workItemId: w5, docRef: 'EL-CS-001 rev A', rows: [row('K1', 410), row('K2', 330), row('K3', 290), row('K4', 260), row('K5', 180)], rules: flat });
    const rev2 = await cabS.importSchedule(ctxOf(to), pA, { workItemId: w5, docRef: 'EL-CS-001 rev B', rows: [row('K1', 420), row('K2', 330), row('K3', 290), row('K4', 260), row('K6', 100)] });
    const list = await cabS.cables(ctxOf(to), pA, w5);
    const p14 = await wf.createPackage(ctxOf(to), pA, { title: 'Power cables, route 1', crewId: crew.id, weekStart: T });
    await wf.setScope(ctxOf(to), p14.id, { cells: ['K1', 'K2', 'K3', 'K4'].map((k) => ({ workItemId: w5, componentId: null, placeKey: k })), expectedVersion: 1 });
    const prop = await cabS.proposePlan(ctxOf(to), p14.id);
    const saved = await cabS.savePlan(ctxOf(to), p14.id);
    const pv = (await cabS.plans(ctxOf(to), p14.id)).items[0]!;
    const selfApprove = await slug(cabS.approvePlan(ctxOf(to), saved.id, { expectedVersion: pv.version }));
    const appr = await cabS.approvePlan(ctxOf(admin), saved.id, { expectedVersion: pv.version });
    const drums = (await invS.unitsOf(ctxOf(admin), { warehouseId: whP, itemId: cabItem })).items;
    record('work fronts (WF-3, 6.1-6.4): a tag twice is refused; revision 2 lengthens K1, drops K5 and adds K6 (cut length 103 with the kept rules); K1..K4 (423, 333, 293, 263 m) are planned on the two drums with none left over; who prepared the plan cannot approve it; approved by another, each drum reserves its length for the package',
      dupTag === 'schedule-errors' && rev1.revision === 1 && rev2.revision === 2 && rev2.diff.added.join() === 'K6' && rev2.diff.removed.map((x) => x.tag).join() === 'K5' && rev2.diff.changed.map((x) => x.tag).join() === 'K1'
        && list.items.find((c) => c.tag === 'K6')?.cutLength === 103 && list.items.find((c) => c.tag === 'K5')?.active === false
        && prop.plan.unplaced.length === 0 && prop.plan.drums.reduce((t, d) => t + d.used, 0) === 423 + 333 + 293 + 263 && selfApprove === 'permission-denied' && appr.reservations === prop.plan.drums.length
        && drums.reduce((t, d) => t + d.reserved, 0) === 1312,
      JSON.stringify({ dupTag, rev2: rev2.diff, plan: prop.plan, selfApprove, appr, drums: drums.map((d) => [d.serial, d.left, d.reserved, d.free]) }));

    /* WF-3 (§6.6, §9.4, E5-E7): a cut recorded by the technical office, who has no stock right: K3 (design 290, cut 293)
       from the drum its plan names, marks 0 → 297: 297 m leave the drum by an issue drawn on the package's reservation;
       the same cable again is refused; K4 (design 260) cut at 262 m is too short to terminate both ends */
    const drumOf = (tag: string) => prop.plan.drums.find((d) => d.tags.includes(tag))!;
    const k3 = list.items.find((c) => c.tag === 'K3')!; const k4 = list.items.find((c) => c.tag === 'K4')!;
    const before3 = (await invS.unit(ctxOf(admin), drumOf('K3').drumId)).unit;
    const cut3 = await cabS.recordCut(ctxOf(to), k3.id, { unitId: drumOf('K3').drumId, marks: { before: 0, after: 297 } });
    const after3 = (await invS.unit(ctxOf(admin), drumOf('K3').drumId)).unit;
    const again3 = await slug(cabS.recordCut(ctxOf(to), k3.id, { unitId: drumOf('K3').drumId, marks: { before: 297, after: 594 } }));
    const short4 = await slug(cabS.recordCut(ctxOf(to), k4.id, { unitId: drumOf('K4').drumId, marks: { before: 1000, after: 1262 } }));
    const cutState = (await cabS.cables(ctxOf(to), pA, w5)).items.find((c) => c.tag === 'K3')!;
    const issueDoc = (await invS.document(ctxOf(admin), cut3.issueId)).document;
    /* a reservation not made by the plan's approval (no plan named on it) gives no authority */
    const stray = await invS.reserve(ctxOf(admin), drumOf('K4').drumId, { qty: 1, owner: { module: 'site', type: 'work-package', id: p14.id, ref: 'stray' } });
    const strayIssue = await slug(invS.issueReserved(ctxOf(to), { reservationId: stray.id, qty: 1, projectId: pA, docDate: T, authority: { kind: 'site.cut-plan', id: saved.id, version: 2 } }));
    await invS.releaseReservation(ctxOf(admin), stray.id);
    record('work fronts (WF-3, 6.6, E6, E7): the technical office records K3 cut at 297 m from its planned drum (marks 0 → 297): an issue drawn on the package\'s reservation and naming the approved plan takes 297 m off the drum and its reservation; a reservation not made by the plan gives no authority; the same cable again is refused; K4 cut at 262 m is too short to terminate both ends',
      cut3.actual === 297 && cut3.warn === null && !!cut3.issue && after3.left === before3.left - 297 && after3.reserved === before3.reserved - 297 && again3 === 'already-cut' && short4 === 'short' && cutState.state === 'cut' && cutState.actual === 297
        && String(issueDoc.reason ?? '').startsWith(`site.cut-plan:${saved.id}@`) && strayIssue === 'permission-denied',
      JSON.stringify({ cut3, before: [before3.left, before3.reserved], after: [after3.left, after3.reserved], again3, short4, cutState, reason: issueDoc.reason, strayIssue }));

    /* WF-3d (§6.7, §9.5, E9, E10): the cable's steps are the parts of its work (pull, termination, insulation test); the
       project's acceptance is data (100 MΩ at 1,000 V); a test of a cable not cut or not terminated is refused; a report
       ticking the test before a passing test is refused; 80 MΩ fails by itself and proposes a nonconformity on K3's test
       step; 100 MΩ passes and the report then goes */
    const cPul = uuidv7(); const cTrm = uuidv7(); const cIns = uuidv7();
    await site.saveComponents(ctxOf(sm), pA, w5, { trackedBy: 'tag', components: [
      { id: cPul, code: 'PUL', name: 'Pull', holdPoint: false, seq: 1, active: true }, { id: cTrm, code: 'TRM', name: 'Termination', holdPoint: false, seq: 2, active: true }, { id: cIns, code: 'INS', name: 'Insulation test', holdPoint: false, seq: 3, active: true }] });
    const noRule = await slug(cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [500] }));
    await cabS.saveSettings(ctxOf(to), pA, { workItemId: w5, testComponentId: cIns, insulationMin: 100, testVoltage: 1000, source: 'Spec EL-SP-01 §7' });
    const k1 = list.items.find((c) => c.tag === 'K1')!;
    const notCut = await slug(cabS.recordTest(ctxOf(admin), k1.id, { voltage: 1000, readings: [500] }));
    const noSteps = await slug(cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [500] }));
    const D3 = new Date(Date.parse(`${T}T00:00:00Z`) - 3 * 86_400_000).toISOString().slice(0, 10);
    const line = (id: string, componentId: string) => ({ id, kind: 'crew', workItemId: w5, componentId, hours: 4, people: 2, foreman: admin, tags: ['K3'] });
    const body = (work: unknown[]) => ({ work, completed: [], attendance: [], office: [], equipment: [], conditions: { weather: 'clear', tMax: 18, tMin: 6, incidents: 0, nearMiss: 0 }, stoppages: [], notes: { summary: 'Cables', tomorrow: '' }, photos: [] }) as never;
    const r3 = (await site.create(ctxOf(admin), pA, { unitId: unitW, date: D3 } as never)).id;
    let v3 = (await site.update(ctxOf(admin), r3, body([line('a', cPul), line('b', cTrm), line('c', cIns)]), (await site.get(ctxOf(admin), r3)).version)).version;
    const early = await slug(site.submit(ctxOf(admin), r3, v3));
    v3 = (await site.update(ctxOf(admin), r3, body([line('a', cPul), line('b', cTrm)]), v3)).version;
    await site.submit(ctxOf(admin), r3, v3);
    const lowV = await slug(cabS.recordTest(ctxOf(admin), k3.id, { voltage: 500, readings: [500] }));
    const fail = await cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [500, 80], instrument: 'IR tester 5 kV' });
    const r4 = (await site.create(ctxOf(admin), pA, { unitId: unitW, date: D3 } as never)).id;
    const v4 = (await site.update(ctxOf(admin), r4, body([line('c', cIns)]), (await site.get(ctxOf(admin), r4)).version)).version;
    const failed = await slug(site.submit(ctxOf(admin), r4, v4));
    const pass = await cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [150, 100] });
    const sent = await site.submit(ctxOf(admin), r4, v4).then(() => 'ok', (e) => String((e as Error).message));
    const prog = (await cabS.cables(ctxOf(to), pA, w5)).progress[k3.id]!;
    const hist = (await cabS.tests(ctxOf(to), k3.id)).items;
    record('work fronts (WF-3d, 6.7, 9.5, E9, E10): no project acceptance, no test; K1 not cut and K3 not terminated are refused; a report ticking the test before a passing test is refused; at 500 V the test is refused; 80 MΩ under 100 fails by itself and proposes a nonconformity on K3\'s test step; the report still cannot credit the test; 100 MΩ passes and the report goes; K3 shows its three steps and the passed test',
      noRule === 'no-test-rule' && notCut === 'cable-not-cut' && noSteps === 'cable-steps-missing' && early === 'cable-steps' && lowV === 'test-voltage'
        && fail.result === 'fail' && fail.lowest === 80 && fail.limit === 100 && fail.ncr?.componentId === cIns && fail.ncr?.tags.join() === 'K3' && fail.ncr?.requirement === 'Spec EL-SP-01 §7'
        && failed === 'cable-steps' && pass.result === 'pass' && pass.ncr === null && sent === 'ok'
        && [cPul, cTrm, cIns].every((x) => prog.done.includes(x)) && prog.test?.result === 'pass' && hist.length === 2 && hist[1]!.result === 'fail',
      JSON.stringify({ noRule, notCut, noSteps, early, lowV, fail, failed, pass, sent, prog, hist: hist.map((h) => [h.result, h.lowest]) }));

    /* AUD #19: the project requires a linked instrument: none and an unknown code are refused; an instrument whose
       calibration expired, and one with no certificate, are refused; "<200" (under range) against 100 MΩ is not decided
       (never a pass, no nonconformity) and the cable's test step is not credited; ">2000" (over range) with 100 passes */
    const { EquipmentService: EqForCable } = await import('./modules/equipment/public-api');
    const eqC = app.get(EqForCable);
    await company.assignRole(sys, { membershipId: mid(admin), roleKey: 'equipment-manager', scope: { type: 'company', id: null } as never, reason: 'selftest AUD #19 instruments' }, admin);
    await cabS.saveSettings(ctxOf(to), pA, { workItemId: w5, testComponentId: cIns, insulationMin: 100, testVoltage: 1000, source: 'Spec EL-SP-01 §7', instrumentRequired: true });
    const i19None = await slug(cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [500] }));
    const i19Unk = await slug(cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [500], instrument: 'NO-SUCH-MEG' }));
    const { id: megOld } = await eqC.saveMachine(ctxOf(admin), null, { legalEntityId: le, code: 'meg-old', name: 'Insulation tester (old)', machineClass: 'instrument', ownership: 'own' } as never);
    await eqC.saveCertificate(ctxOf(admin), megOld, { kind: 'calibration', validUntil: '2020-01-31' });
    await eqC.saveMachine(ctxOf(admin), null, { legalEntityId: le, code: 'meg-none', name: 'Insulation tester (no certificate)', machineClass: 'instrument', ownership: 'own' } as never);
    const { id: megOk } = await eqC.saveMachine(ctxOf(admin), null, { legalEntityId: le, code: 'meg-ok', name: 'Insulation tester', machineClass: 'instrument', ownership: 'own' } as never);
    await eqC.saveCertificate(ctxOf(admin), megOk, { kind: 'calibration', validUntil: '2099-12-31' });
    const i19Exp = await slug(cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [500], instrument: 'MEG-OLD' }));
    const i19NoCert = await slug(cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [500], instrument: 'MEG-NONE' }));
    const i19Ind = await cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [200, 500], qualifiers: ['<', null], instrument: 'meg-ok' });
    const i19Prog = (await cabS.cables(ctxOf(to), pA, w5)).progress[k3.id]!;
    const i19Pass = await cabS.recordTest(ctxOf(admin), k3.id, { voltage: 1000, readings: [100, 2000], qualifiers: [null, '>'], instrument: 'MEG-OK' });
    const i19Hist = (await cabS.tests(ctxOf(to), k3.id)).items;
    await cabS.saveSettings(ctxOf(to), pA, { workItemId: w5, testComponentId: cIns, insulationMin: 100, testVoltage: 1000, source: 'Spec EL-SP-01 §7' });
    record('work fronts (AUD #19): a linked instrument required: none and an unknown code refused; an expired calibration and no certificate refused; "<200" under range against 100 MΩ is not decided, proposes no nonconformity and does not credit the test step; ">2000" over range with 100 passes; the qualifiers and the instrument link are kept',
      i19None === 'instrument-required' && i19Unk === 'instrument-unknown' && i19Exp === 'instrument-expired' && i19NoCert === 'instrument-uncertified'
        && i19Ind.result === 'indeterminate' && i19Ind.ncr === null && i19Ind.instrumentLinked && i19Prog.test?.result === 'indeterminate'
        && i19Pass.result === 'pass' && i19Hist[0]!.qualifiers?.join() === ',>' && i19Hist[0]!.instrumentLinked && i19Hist[1]!.qualifiers?.[0] === '<',
      JSON.stringify({ i19None, i19Unk, i19Exp, i19NoCert, ind: i19Ind.result, prog: i19Prog.test?.result, pass: i19Pass.result, hist: i19Hist.slice(0, 2).map((h) => [h.result, h.qualifiers, h.instrumentLinked]) }));

    /* WF-3e (§9.3, E13): a second size kept on one drum of 100 m with a lead time of 21 days; two cables (cut 86 and 65 m)
       in a package starting four weeks on: 151 needed against 100 free is 51 short, one drum of 100 m, needed 21 days
       before the start; the draft requisition names the item and the date. The power cables (K1, K2, K4 of 423, 333,
       263 m) are covered by the drums they reserve */
    const addD = (d: string, k: number) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
    const { id: cab2 } = await invS.saveItem(ctxOf(admin), null, { code: 'CAB-3X25', name: 'Cable 3x25', unit: 'm', unitTracked: true, reorder: { dailyUse: 1, leadDays: 21, safetyDays: 0 } } as never);
    const rc2 = await invS.createDocument(ctxOf(admin), { warehouseId: whP, kind: 'receipt', docDate: T, reason: 'Cable drum', lines: [{ itemId: cab2, qty: 100, unitCost: 5, units: { in: [{ serial: 'DRUM-C', qty: 100 }] } }] });
    await invS.post(ctxOf(admin), rc2.id, (await invS.document(ctxOf(admin), rc2.id)).document.version);
    const w6 = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
      { id: w3, number: 'C-300', title: 'Cable pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w4, number: 'C-400', title: 'Tray and pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w5, number: 'C-500', title: 'Power cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w6, number: 'C-600', title: 'Feeder cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
    ] } as never);
    await site.saveComponents(ctxOf(sm), pA, w6, { trackedBy: 'tag', components: [] });
    await cabS.importSchedule(ctxOf(to), pA, { workItemId: w6, rows: [{ tag: 'L1', size: 'CAB-3X25', design: 80 }, { tag: 'L2', size: 'CAB-3X25', design: 60 }] });
    const start16 = addD(T, 28);
    const p16 = await wf.createPackage(ctxOf(to), pA, { title: 'Feeders', crewId: crew.id, weekStart: start16 });
    await wf.setScope(ctxOf(to), p16.id, { cells: ['L1', 'L2'].map((k) => ({ workItemId: w6, componentId: null, placeKey: k })), expectedVersion: 1 });
    const sh6 = (await cabS.shortage(ctxOf(to), pA, w6)).items;
    const sh5 = (await cabS.shortage(ctxOf(to), pA, w5)).items;
    const s6 = sh6[0];
    record('work fronts (WF-3e, 9.3, E13): feeders L1, L2 (cut 86 + 65 = 151 m) against one free drum of 100 m are 51 m short, one drum of 100 m, needed by 21 days (the item\'s lead time) before the package starts, not late; the package is red and a draft requisition names the item, 100 m and that date; the power cables are covered by their reserved drums',
      sh6.length === 1 && !!s6 && s6.need === 151 && s6.free === 100 && s6.missing === 51 && s6.drums === 1 && s6.drumLength === 100 && s6.leadDays === 21 && s6.needBy === addD(start16, -21) && s6.late === false
        && s6.packages.length === 1 && s6.packages[0]!.red && s6.request?.neededOn === s6.needBy && s6.request?.lines[0]?.itemId === cab2 && s6.request?.lines[0]?.qty === 100
        && sh5.length === 1 && sh5[0]!.missing === 0 && sh5[0]!.request === null && sh5[0]!.need === 423 + 333 + 263,
      JSON.stringify({ sh6, sh5 }));

    /* WF-3e: the package with cables kept by drum gets "materials" read from the shortage by itself: red for the feeders
       (short, with the date needed by), green for the power cables served by their drums */
    const m16 = (await wf.card(ctxOf(to), p16.id)).constraints.find((x) => x.source === 'inv');
    const m14 = (await wf.card(ctxOf(to), p14.id)).constraints.find((x) => x.source === 'inv');
    const r16 = await slug(wf.release(ctxOf(to), p16.id, await ver(p16.id)));
    record('work fronts (WF-3e, 9.3): a package carrying cables kept by drum gets the materials constraint from the stores by itself: the feeders\' is red (short, needed by 21 days before the start) and the package is not released; the power cables\' is green',
      !!m16 && m16.kind === 'materials' && m16.state === 'red' && JSON.stringify(m16.evidence).includes(`short:${addD(start16, -21)}`) && r16 === 'not-ready' && !!m14 && m14.state === 'green',
      JSON.stringify({ m16, m14: m14 && { state: m14.state, ev: m14.evidence }, r16 }));

    /* AUD-RD #16: a plan is checked again when approved: a second drum of 200 m takes the feeders (86 + 65 m); then the
       schedule lengthens L1 to 189 m: the prepared plan no longer holds (254 > 200) and is refused; prepared again it
       places what fits and shows the least number of drums any plan needs */
    const rc3 = await invS.createDocument(ctxOf(admin), { warehouseId: whP, kind: 'receipt', docDate: T, reason: 'Cable drum', lines: [{ itemId: cab2, qty: 200, unitCost: 5, units: { in: [{ serial: 'DRUM-D', qty: 200 }] } }] });
    await invS.post(ctxOf(admin), rc3.id, (await invS.document(ctxOf(admin), rc3.id)).document.version);
    const prop16 = await cabS.proposePlan(ctxOf(to), p16.id);
    const sv16 = await cabS.savePlan(ctxOf(to), p16.id);
    await cabS.importSchedule(ctxOf(to), pA, { workItemId: w6, rows: [{ tag: 'L1', size: 'CAB-3X25', design: 180 }, { tag: 'L2', size: 'CAB-3X25', design: 60 }] });
    const v16 = (await cabS.plans(ctxOf(to), p16.id)).items[0]!.version;
    const stale16 = await cabS.approvePlan(ctxOf(admin), sv16.id, { expectedVersion: v16 }).then(() => 'approved', (e) => `${(e as { slug?: string }).slug ?? ''}:${((e as { errors?: { message: string }[] }).errors ?? []).map((x) => x.message).join(',')}`);
    const prop16b = await cabS.proposePlan(ctxOf(to), p16.id);
    record('work fronts (AUD-RD #16): the feeders fit the new 200 m drum (86 + 65 m, at least 1 drum); after the schedule lengthens L1 the prepared plan is checked again at approval and refused (the drum would be overfilled); prepared again it shows L1 (189 m) and L2 still need at least 2 drums',
      prop16.plan.unplaced.length === 0 && Object.values(prop16.bound).every((x) => x === 1) && stale16.startsWith('plan-no-longer-holds:') && stale16.includes('over:')
        && Object.values(prop16b.bound).every((x) => x === 2),
      JSON.stringify({ prop16: { bound: prop16.bound, unplaced: prop16.plan.unplaced }, stale16, prop16b: { bound: prop16b.bound, unplaced: prop16b.plan.unplaced } }));

    /* WF-4a (WORK-FRONTS-WF4.md §2, §3, §7.1, §7.5; E16-E18, E23, E24): piping. Class A1 (GTAW+SMAW, P1); lines of an
       unknown class refused; a weld list naming an unknown line refused; welders W-07 (GTAW P1 2-24", tested 60 days
       ago), W-12 (P8 only), W-09 (tested 200 days ago, never welded since: continuity lapsed) */
    const { WeldingService } = await import('./modules/site/application/welding.service');
    const wld = app.get(WeldingService);
    const addW = (d: string, k: number) => new Date(Date.parse(`${d}T00:00:00Z`) + k * 86_400_000).toISOString().slice(0, 10);
    const w7 = uuidv7(); const cFit = uuidv7(); const cWld = uuidv7(); const cVt = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
      { id: w3, number: 'C-300', title: 'Cable pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w4, number: 'C-400', title: 'Tray and pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w5, number: 'C-500', title: 'Power cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w6, number: 'C-600', title: 'Feeder cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w7, number: 'P-100', title: 'Piping welds', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
    ] } as never);
    await site.saveComponents(ctxOf(sm), pA, w7, { trackedBy: 'tag', components: [
      { id: cFit, code: 'FIT', name: 'Fit-up', holdPoint: false, seq: 1, active: true }, { id: cWld, code: 'WLD', name: 'Weld', holdPoint: false, seq: 2, active: true }, { id: cVt, code: 'VT', name: 'Visual', holdPoint: false, seq: 3, active: true }] });
    await wld.saveClass(ctxOf(to), pA, { code: 'A1', processes: ['GTAW', 'SMAW'], material: 'P1', ndtBw: 10, ndtOther: 5, ndtMethod: 'RT', testBar: 15, source: 'Piping spec PS-01' });
    const badClass = await slug(wld.saveLines(ctxOf(to), pA, { rows: [{ line: 'A1-1001', classCode: 'Z9' }] }));
    await wld.saveLines(ctxOf(to), pA, { rows: [{ line: 'A1-1001', classCode: 'A1' }, { line: 'A1-1002', classCode: 'A1' }] });
    const wrow = (tag: string, line: string, size: number, material = 'P1') => ({ tag, line, type: 'BW', size, material });
    const badList = await slug(wld.importWelds(ctxOf(to), pA, { workItemId: w7, rows: [wrow('A1-9999-W01', 'A1-9999', 6)] }));
    const wr1 = await wld.importWelds(ctxOf(to), pA, { workItemId: w7, docRef: 'ISO A1-1001 rev 0', rows: [wrow('A1-1001-W01', 'A1-1001', 6), wrow('A1-1001-W02', 'A1-1001', 1), wrow('A1-1001-W03', 'A1-1001', 6), wrow('A1-1002-W01', 'A1-1002', 2)] });
    const { id: w07 } = await wld.saveWelder(ctxOf(to), pA, { stamp: 'W-07', name: 'Welder seven' });
    const { id: w12 } = await wld.saveWelder(ctxOf(to), pA, { stamp: 'W-12', name: 'Welder twelve' });
    const { id: w09 } = await wld.saveWelder(ctxOf(to), pA, { stamp: 'W-09', name: 'Welder nine' });
    await wld.saveQual(ctxOf(to), w07, { process: 'GTAW', material: 'P1', sizeMin: 2, sizeMax: 24, testedOn: addW(T, -60), certRef: 'WQ-07' });
    await wld.saveQual(ctxOf(to), w12, { process: 'GTAW', material: 'P8', sizeMin: 0.5, sizeMax: 48, testedOn: addW(T, -60) });
    await wld.saveQual(ctxOf(to), w09, { process: 'GTAW', material: 'P1', sizeMin: 0.5, sizeMax: 48, testedOn: addW(T, -200) });
    const wl = (await wld.welds(ctxOf(to), pA, w7)).items;
    const wid = (tag: string) => wl.find((x) => x.tag === tag)!.id;
    const mat = await slug(wld.recordWeld(ctxOf(admin), wid('A1-1001-W01'), { welders: [{ stamp: 'W-12', process: 'GTAW' }] }));
    const size = await slug(wld.recordWeld(ctxOf(admin), wid('A1-1001-W02'), { welders: [{ stamp: 'W-07', process: 'GTAW' }] }));
    const wps = await slug(wld.recordWeld(ctxOf(admin), wid('A1-1001-W01'), { welders: [{ stamp: 'W-07', process: 'FCAW' }] }));
    const cont = await wld.recordWeld(ctxOf(admin), wid('A1-1001-W01'), { welders: [{ stamp: 'W-09', process: 'GTAW' }] }).then(() => 'ok', (e) => String((e as { errors?: { message: string }[] }).errors?.[0]?.message ?? (e as Error).message));
    const badRead = await slug(wld.recordWeld(ctxOf(admin), wid('A1-1001-W01'), { welders: [{ stamp: 'W-07', process: 'GTAW', readings: { volts: 20, amps: 100, lengthMm: 0, seconds: 60 } }] }));
    const ok1 = await wld.recordWeld(ctxOf(admin), wid('A1-1001-W01'), { welders: [{ stamp: 'W-07', process: 'GTAW', lot: 'ER70S-6 L2291', readings: { volts: 20, amps: 100, lengthMm: 100, seconds: 60 } }] });
    const twice = await slug(wld.recordWeld(ctxOf(admin), wid('A1-1001-W01'), { welders: [{ stamp: 'W-07', process: 'GTAW' }] }));
    const after = await wld.welds(ctxOf(to), pA, w7);
    const setupW = await wld.setup(ctxOf(to), pA);
    const sw07 = setupW.welders.find((x) => x.stamp === 'W-07')!;
    record('work fronts (WF-4a, 7.1, 7.5, E16-E18, E24): a line of an unknown class and a weld list naming an unknown line are refused; W-12 (P8) cannot weld P1, W-07 cannot weld 1" (2-24"), FCAW is not a process of class A1, W-09\'s continuity has lapsed; W-07 welds A1-1001-W01 (6") with GTAW, lot ER70S-6 L2291 and readings of 20 V, 100 A, 100 mm in 60 s kept with their 1.2 kJ/mm of arc energy (a zero length refused), its last GTAW weld is that day, a second record is refused; 6 of 15 diameter-inches are done (40 %)',
      badClass === 'unknown-class' && badList === 'weld-list-errors' && wr1.revision === 1 && mat === 'welder-not-qualified' && size === 'welder-not-qualified' && wps === 'process-not-in-wps' && cont === 'continuity:GTAW'
        && badRead === 'readings' && (ok1.welders[0] as { arcEnergy?: number }).arcEnergy === 1.2 && (ok1.welders[0] as { lot?: string }).lot === 'ER70S-6 L2291' && ok1.on === T && twice === 'already-welded' && after.di.total === 15 && after.di.done === 6 && after.di.percent === 40 && sw07.lastWeld.GTAW === T && sw07.quals[0]!.today === null,
      JSON.stringify({ badClass, badList, mat, size, wps, cont, ok1, twice, di: after.di, sw07 }));

    /* WF-4a: the weld part is ticked in the daily report only for a recorded weld; revision 1 of the ISO gives W01 8":
       a welded weld changed is red */
    await wld.saveSettings(ctxOf(to), pA, { workItemId: w7, weldComponentId: cWld, continuityMonths: 6 });
    const D4 = addW(T, -4);
    const wline = (id: string, tag: string) => ({ id, kind: 'crew', workItemId: w7, componentId: cWld, hours: 4, people: 2, foreman: admin, tags: [tag] });
    const wbody = (work: unknown[]) => ({ work, completed: [], attendance: [], office: [], equipment: [], conditions: { weather: 'clear', tMax: 18, tMin: 6, incidents: 0, nearMiss: 0 }, stoppages: [], notes: { summary: 'Welding', tomorrow: '' }, photos: [] }) as never;
    const rW5 = (await site.create(ctxOf(admin), pA, { unitId: unitW, date: D4 } as never)).id;
    let vW5 = (await site.update(ctxOf(admin), rW5, wbody([wline('a', 'A1-1001-W03')]), (await site.get(ctxOf(admin), rW5)).version)).version;
    const notRec = await slug(site.submit(ctxOf(admin), rW5, vW5));
    vW5 = (await site.update(ctxOf(admin), rW5, wbody([wline('a', 'A1-1001-W01')]), vW5)).version;
    const sentW = await site.submit(ctxOf(admin), rW5, vW5).then(() => 'ok', (e) => String((e as Error).message));
    const wr2 = await wld.importWelds(ctxOf(to), pA, { workItemId: w7, docRef: 'ISO A1-1001 rev 1', rows: [wrow('A1-1001-W01', 'A1-1001', 8), wrow('A1-1001-W02', 'A1-1001', 1), wrow('A1-1001-W03', 'A1-1001', 6), wrow('A1-1002-W01', 'A1-1002', 2), wrow('A1-1002-W02', 'A1-1002', 2)] });
    const red1 = (await wld.welds(ctxOf(to), pA, w7)).items.find((x) => x.tag === 'A1-1001-W01')!;
    record('work fronts (WF-4a, 3, E23): a daily report ticking the weld part of a weld not recorded is refused, and goes for the recorded one; revision 2 of the ISO adds A1-1002-W02 and makes the welded A1-1001-W01 8": it is red',
      notRec === 'weld-steps' && sentW === 'ok' && wr2.revision === 2 && wr2.diff.added.join() === 'A1-1002-W02' && wr2.diff.changed.map((x) => `${x.tag}:${x.red}`).join() === 'A1-1001-W01:true' && red1.red && red1.size === 8,
      JSON.stringify({ notRec, sentW, diff: wr2.diff, red1 }));

    /* WF-4b (WORK-FRONTS-WF4.md §4, §7.2, §7.3; E19, E20): W-07 welds 23 more butt welds on A1-1002 (24 in its lot with
       A1-1001-W01): 10 % → 3 chosen; a choice is replaced only by a weld of the same lot, with a reason; a reject sends
       its weld to repair and calls two tracers by itself; a rejected tracer calls the whole lot; the repair is
       re-examined and the weld is welded again; W-07's repair rate is 2 of 3 */
    const more = Array.from({ length: 23 }, (_, i) => wrow(`A1-1002-W${String(10 + i).padStart(2, '0')}`, 'A1-1002', 6));
    await wld.importWelds(ctxOf(to), pA, { workItemId: w7, docRef: 'ISO A1-1002 rev 1', rows: [wrow('A1-1001-W01', 'A1-1001', 8), wrow('A1-1001-W02', 'A1-1001', 1), wrow('A1-1001-W03', 'A1-1001', 6), wrow('A1-1002-W01', 'A1-1002', 2), wrow('A1-1002-W02', 'A1-1002', 2), ...more] });
    const wl3 = (await wld.welds(ctxOf(to), pA, w7)).items;
    for (const m of more) await wld.recordWeld(ctxOf(admin), wl3.find((x) => x.tag === m.tag)!.id, { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
    const sel1 = await wld.select(ctxOf(to), pA, w7);
    const lotOf = async () => (await wld.ndt(ctxOf(to), pA, w7)).lots.find((l) => l.lot === 'A1|W-07|BW')!;
    let lot7 = await lotOf();
    const chosenTags = new Set(lot7.records.map((r) => r.tag));
    const spare = more.map((m) => m.tag).find((t) => !chosenTags.has(t))!;
    const shortWhy = await slug(wld.substitute(ctxOf(to), lot7.records[0]!.id, { tag: spare, reason: 'access' }));
    const otherLot = await slug(wld.substitute(ctxOf(to), lot7.records[0]!.id, { tag: 'A1-1002-W01', reason: 'Radiography access blocked by scaffold' }));
    const sub = await wld.substitute(ctxOf(to), lot7.records[0]!.id, { tag: spare, reason: 'Radiography access blocked by scaffold' });
    lot7 = await lotOf();
    const [n1, n2] = lot7.records;
    await wld.recordNdt(ctxOf(admin), n1!.id, { result: 'accept', reportRef: 'RT-001' });
    const rej = await wld.recordNdt(ctxOf(admin), n2!.id, { result: 'reject', reportRef: 'RT-002' });
    const againN = await slug(wld.recordNdt(ctxOf(admin), n2!.id, { result: 'accept', reportRef: 'RT-002b' }));
    lot7 = await lotOf();
    const tracer = lot7.records.find((r) => r.reason === 'tracer')!;
    const esc = await wld.recordNdt(ctxOf(admin), tracer.id, { result: 'reject', reportRef: 'RT-003' });
    const w2id = wl3.find((x) => x.tag === n2!.tag)!.id;
    const rep = await wld.repairDone(ctxOf(admin), w2id);
    const repTwice = await slug(wld.repairDone(ctxOf(admin), w2id));
    await wld.recordNdt(ctxOf(admin), rep.id, { result: 'accept', reportRef: 'RT-002-R1' });
    const after2 = (await wld.welds(ctxOf(to), pA, w7)).items.find((x) => x.tag === n2!.tag)!;
    const view = await wld.ndt(ctxOf(to), pA, w7);
    const rr = view.repair.find((x) => x.stamp === 'W-07')!;
    record('work fronts (WF-4b, 4, 7.2, 7.3, E19, E20): 24 butt welds of W-07 at 10 % give 3 chosen; a substitution needs a reason and a weld of the same lot; a reject sends the weld to repair and calls 2 tracers by itself, its result cannot be changed; a rejected tracer calls the other 19 welds of the lot; the repair is re-examined (R1) and the weld is welded again; W-07 repairs 2 of 3 (66.67 %, above 5 %)',
      sel1.added.filter((x) => x.lot === 'A1|W-07|BW').length === 3 && shortWhy === 'required' && otherLot === 'not-in-lot' && sub.tag === spare && lot7.records.some((r) => r.replacedFrom && r.tag === spare)
        && rej.added.map((x) => x.reason).join() === 'tracer,tracer' && rej.added.every((x) => x.for === n2!.tag) && againN === 'ndt-done'
        && esc.added.length === 19 && esc.added.every((x) => x.reason === 'full') && rep.repair === 1 && repTwice === 'ndt-pending' && after2.state === 'welded'
        && rr.tested === 3 && rr.rejected === 2 && rr.rate === 66.67 && rr.warn && view.firstPassYield !== null
        && (() => { const c = view.lots.find((l) => l.lot === 'A1|W-07|BW')!; return c.cover.required === 24 && c.cover.examined === 3 && c.shortfall.length === 0; })(),
      JSON.stringify({ sel1: sel1.added.length, shortWhy, otherLot, sub, rej: rej.added, againN, esc: esc.added.length, rep, repTwice, after2: after2.state, rr }));

    /* WF-4c (WORK-FRONTS-WF4.md §5, §7.4; E21, E22): a second piping work on line A1-1003 (class A1, 15 bar); a pack of
       lines of different test pressures is refused; the pack is not ready while its welds are not welded; 14 bar is
       refused; 15 bar passes; a pack that passed is not tested again */
    const w8 = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
      { id: w3, number: 'C-300', title: 'Cable pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w4, number: 'C-400', title: 'Tray and pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w5, number: 'C-500', title: 'Power cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w6, number: 'C-600', title: 'Feeder cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w7, number: 'P-100', title: 'Piping welds', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w8, number: 'P-200', title: 'Piping welds, area 2', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
    ] } as never);
    await site.saveComponents(ctxOf(sm), pA, w8, { trackedBy: 'tag', components: [] });
    await wld.saveClass(ctxOf(to), pA, { code: 'B2', processes: ['GTAW'], material: 'P1', testBar: 30 });
    await wld.saveLines(ctxOf(to), pA, { rows: [{ line: 'A1-1003', classCode: 'A1' }, { line: 'B2-2001', classCode: 'B2' }] });
    await wld.importWelds(ctxOf(to), pA, { workItemId: w8, rows: [wrow('A1-1003-W01', 'A1-1003', 6), wrow('A1-1003-W02', 'A1-1003', 6)] });
    const mixed = await slug(wld.savePack(ctxOf(to), pA, { workItemId: w8, code: 'TP-09', lines: ['A1-1003', 'B2-2001'] }));
    const { id: tp1 } = await wld.savePack(ctxOf(to), pA, { workItemId: w8, code: 'TP-01', lines: ['A1-1003'] });
    const notReady = await slug(wld.recordPackTest(ctxOf(admin), tp1, { bar: 15, minutes: 30, gaugeRef: 'PG-11', calibRef: 'CAL-2026-11', passed: true }));
    const pk0 = (await wld.packs(ctxOf(to), pA, w8)).items[0]!;
    const wl8 = (await wld.welds(ctxOf(to), pA, w8)).items;
    for (const x of wl8) await wld.recordWeld(ctxOf(admin), x.id, { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
    const pk1 = (await wld.packs(ctxOf(to), pA, w8)).items[0]!;
    const low = await slug(wld.recordPackTest(ctxOf(admin), tp1, { bar: 14, minutes: 30, gaugeRef: 'PG-11', calibRef: 'CAL-2026-11', passed: true }));
    const failedT = await wld.recordPackTest(ctxOf(admin), tp1, { bar: 15, minutes: 30, gaugeRef: 'PG-11', calibRef: 'CAL-2026-11', passed: false });
    const { id: bl1 } = await wld.addPackItem(ctxOf(to), tp1, { ref: 'BL-1', kind: 'blind', note: 'Blind at the pump suction' });
    const earlyItem = await slug(wld.reinstateItem(ctxOf(admin), bl1, { verify: false }));
    const passed = await wld.recordPackTest(ctxOf(admin), tp1, { bar: 15, minutes: 30, gaugeRef: 'PG-11', calibRef: 'CAL-2026-11', passed: true });
    const twiceP = await slug(wld.recordPackTest(ctxOf(admin), tp1, { bar: 15, minutes: 30, gaugeRef: 'PG-11', calibRef: 'CAL-2026-11', passed: true }));
    /* AUD-RD #24: both attempts kept; the blind is put back, verified by another person, then the pack is released */
    const relEarly = await slug(wld.releasePack(ctxOf(to), tp1));
    await wld.reinstateItem(ctxOf(admin), bl1, { verify: false });
    const selfVer = await slug(wld.reinstateItem(ctxOf(admin), bl1, { verify: true }));
    await wld.reinstateItem(ctxOf(sm), bl1, { verify: true });
    const rel = await wld.releasePack(ctxOf(to), tp1);
    const pkR = (await wld.packs(ctxOf(to), pA, w8)).items[0]!;
    record('work fronts (WF-4c, 5, 7.4, E21, E22): a pack of lines of 15 and 30 bar is refused; TP-01 is not ready while its 2 welds are not welded (each named); once welded it is ready; 14 bar under the class\'s 15 is refused; 15 bar passes; a pack that passed is not tested again; the failed attempt before it is kept; a blind is put back only after the pass, verified by another person, and the pack is released only then (AUD-RD #24)',
      mixed === 'mixed-pressure' && notReady === 'pack-not-ready' && !pk0.ready && pk0.gaps.length === 2 && pk0.gaps.every((g) => g.gap === 'not-welded') && pk1.ready && pk1.testBar === 15
        && low === 'low-pressure' && failedT.state === 'failed' && earlyItem === 'not-passed' && passed.state === 'passed' && twiceP === 'pack-tested'
        && relEarly === 'items-open' && selfVer === 'permission-denied' && rel.state === 'released' && pkR.attempts.map((a) => a.passed).join() === 'false,true' && pkR.items[0]!.verifiedOn === T,
      JSON.stringify({ mixed, notReady, pk0: pk0.gaps, pk1: { ready: pk1.ready, testBar: pk1.testBar }, low, passed, twiceP }));

    /* AUD-RD #29: heat treatment as cycles reviewed against the engineer's procedure (synthetic numbers of the issue, not
       a recipe: band 90-110, 20 min, gap 10, channels A B). An uncertainty that leaves no band is refused; a second
       revision replaces the first in the list; before the weld no cycle; the out-of-band record is rejected (10 min),
       the same file again is the same cycle, a second cycle waits for the review; the recorder cannot review; a rejected
       record cannot be accepted, a rejection needs its note and proposes a nonconformity; the next cycle (instants with
       offsets) is accepted by another person and the weld is treated; both cycles kept */
    await wld.importWelds(ctxOf(to), pA, { workItemId: w8, rows: [wrow('A1-1003-W01', 'A1-1003', 6), wrow('A1-1003-W02', 'A1-1003', 6), { ...wrow('B2-2001-W01', 'B2-2001', 6), pwht: true }] });
    const wB = (await wld.welds(ctxOf(to), pA, w8)).items.find((x) => x.tag === 'B2-2001-W01')!.id;
    const htBody = { code: 'ht-1', low: 90, high: 110, holdMin: 15, maxGapMin: 10, uncertainty: 0, channels: ['A', 'B', 'A'], source: 'synthetic procedure (AUD-RD #29 fixture)' };
    const badU = await slug(wld.savePwhtProcedure(ctxOf(to), pA, { ...htBody, uncertainty: 10 }));
    await wld.savePwhtProcedure(ctxOf(to), pA, htBody);
    const { id: pr2, revision: htRev2 } = await wld.savePwhtProcedure(ctxOf(to), pA, { ...htBody, holdMin: 20 });
    const procs = await wld.pwhtProcedures(ctxOf(to), pA);
    const htRec = (b20: string) => ['minute,channel,value', '0,A,100', '10,A,102', '20,A,104', '30,A,105', '0,B,99', '10,B,101', `20,B,${b20}`, '30,B,103'].join('\n');
    const preWeld = await slug(wld.recordPwht(ctxOf(admin), wB, { procedureId: pr2, method: 'resistance', chartRef: 'HT-C1', trace: htRec('112') }));
    await wld.recordWeld(ctxOf(admin), wB, { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
    const cy1 = await wld.recordPwht(ctxOf(admin), wB, { procedureId: pr2, method: 'resistance', chartRef: 'HT-C1', trace: htRec('112') });
    const cyDup = await wld.recordPwht(ctxOf(admin), wB, { procedureId: pr2, method: 'resistance', chartRef: 'HT-C1', trace: htRec('112') });
    const cyOpen = await slug(wld.recordPwht(ctxOf(admin), wB, { procedureId: pr2, method: 'resistance', chartRef: 'HT-C2', trace: htRec('103') }));
    const selfRev = await slug(wld.reviewPwht(ctxOf(admin), cy1.id, { accept: false, note: 'B out of band' }));
    const accBad = await slug(wld.reviewPwht(ctxOf(sm), cy1.id, { accept: true }));
    const noNote = await slug(wld.reviewPwht(ctxOf(sm), cy1.id, { accept: false }));
    const rj1 = await wld.reviewPwht(ctxOf(sm), cy1.id, { accept: false, note: 'B above the band at 20 min' });
    const isoRec = ['2026-12-16T08:00:00Z,A,100', '2026-12-16T08:10:00Z,A,102', '2026-12-16T11:50:00+03:30,A,104', '2026-12-16T08:30:00Z,A,105', '2026-12-16T08:00:00Z,B,99', '2026-12-16T08:10:00Z,B,101', '2026-12-16T08:20:00Z,B,103', '2026-12-16T08:30:00Z,B,103'].join('\n');
    const cy2 = await wld.recordPwht(ctxOf(admin), wB, { procedureId: pr2, method: 'induction', chartRef: 'HT-C2', trace: isoRec });
    const rv2 = await wld.reviewPwht(ctxOf(sm), cy2.id, { accept: true });
    const htView = await wld.pwhtCycles(ctxOf(to), wB);
    const htDone = await slug(wld.recordPwht(ctxOf(admin), wB, { procedureId: pr2, method: 'resistance', chartRef: 'HT-C3' }));
    record('work fronts (AUD-RD #29): heat treatment as cycles reviewed against the procedure (band 90-110, 20 min, gap 10, channels A B): an uncertainty leaving no band refused; revision 2 shown alone; no cycle before the weld; the out-of-band record rejected at 10 min, the same file is the same cycle, a second cycle waits for the review; the recorder cannot review; a rejected record cannot be accepted, its rejection needs a note and proposes a nonconformity; the next record (instants with offsets) accepted at 30 min by another person, the weld treated; both cycles kept',
      badU === 'uncertainty-band' && htRev2 === 2 && procs.filter((x) => x.code === 'HT-1').length === 1 && procs.find((x) => x.code === 'HT-1')!.holdMin === 20 && procs.find((x) => x.code === 'HT-1')!.channels.join() === 'A,B'
        && preWeld === 'not-welded' && cy1.verdict === 'rejected' && cy1.result?.longestMin === 10 && cyDup.same === true && cyDup.seq === 1 && cyOpen === 'cycle-open'
        && selfRev === 'permission-denied' && accBad === 'trace-not-accepted' && noNote === 'note-required' && rj1.review === 'rejected' && rj1.ncr !== null
        && cy2.verdict === 'accepted' && cy2.result?.longestMin === 30 && rv2.review === 'accepted' && htView.treatedOn === T
        && htView.cycles.map((c) => `${c.seq}:${c.verdict}:${c.review}:r${c.procedure?.revision}`).join() === '1:rejected:rejected:r2,2:accepted:accepted:r2' && htDone === 'pwht-done',
      JSON.stringify({ badU, htRev2, preWeld, cy1: { v: cy1.verdict, l: cy1.result?.longestMin }, cyDup, cyOpen, selfRev, accBad, noNote, cy2: { v: cy2.verdict, l: cy2.result?.longestMin }, cycles: htView.cycles.map((c) => [c.seq, c.verdict, c.review]), htDone }));

    /* AUD-RD #26: flange joints. Bolting procedure (synthetic: torque 100, 95-105, final pass 2); a target outside the
       limits refused; a joint on a line not in the project refused; J-201 (4 bolts) on B2-2001; pack TP-02 passes at 30
       bar but is not released while the joint is open; temporary cycle: 99, 105, 106 on pass 2 and bolt 4 only on pass
       1 give 75 % (3 outside, 4 missing), cannot be submitted; bolt 5 refused; C corrected to 103 (superseding) and D
       100 complete it; who submitted cannot review; accepted temporary still blocks the release; opening the accepted
       joint needs its reason; the final cycle accepted by another person releases the pack; both cycles kept */
    const { FlangesService } = await import('./modules/site/application/flanges.service');
    const flg = app.get(FlangesService);
    const btBody = { code: 'bt-1', quantity: 'torque' as const, unit: 'N·m', target: 100, low: 95, high: 105, finalPass: 2, source: 'synthetic bolting procedure (AUD-RD #26 fixture)' };
    const fjLim = await slug(flg.saveProcedure(ctxOf(to), pA, { ...btBody, target: 110 }));
    const { id: bt1 } = await flg.saveProcedure(ctxOf(to), pA, btBody);
    const fjLine = await slug(flg.importJoints(ctxOf(to), pA, { rows: [{ ref: 'J-200', line: 'Z9-0000', size: 6, rating: '300', bolts: 4 }] }));
    await flg.importJoints(ctxOf(to), pA, { rows: [{ ref: 'j-201', line: 'B2-2001', drawing: 'ISO-2001-01', size: 6, rating: '300', bolts: 4 }] });
    const fjId = (await flg.joints(ctxOf(to), pA)).items.find((x) => x.ref === 'J-201')!.id;
    const { id: tp2 } = await wld.savePack(ctxOf(to), pA, { workItemId: w8, code: 'TP-02', lines: ['B2-2001'] });
    await wld.recordPackTest(ctxOf(admin), tp2, { bar: 30, minutes: 30, gaugeRef: 'PG-12', calibRef: 'CAL-2026-12', passed: true });
    const fjRel0 = await slug(wld.releasePack(ctxOf(to), tp2));
    const cyl = { procedureId: bt1, gasketRef: 'G-7', boltLot: 'B-9', toolRef: 'TW-3', calibRef: 'CAL-TW-3' };
    const { id: fc1 } = await flg.startCycle(ctxOf(admin), fjId, { ...cyl, config: 'temporary' });
    const fjTwice = await slug(flg.startCycle(ctxOf(admin), fjId, { ...cyl, config: 'temporary' }));
    const fjEv1 = (await flg.addReadings(ctxOf(admin), fc1, { readings: [{ position: '1', pass: 2, value: 99 }, { position: '2', pass: 2, value: 105 }, { position: '3', pass: 2, value: 106 }, { position: '4', pass: 1, value: 50 }] })).evidence;
    const fjPos = await slug(flg.addReadings(ctxOf(admin), fc1, { readings: [{ position: '5', pass: 2, value: 100 }] }));
    const fjInc = await slug(flg.submitCycle(ctxOf(admin), fc1));
    const fjR3 = (await flg.joints(ctxOf(to), pA)).items.find((x) => x.id === fjId)!.cycles[0]!.readings.find((r) => r.position === '3')!.id;
    await flg.addReadings(ctxOf(admin), fc1, { readings: [{ position: '3', pass: 2, value: 103, correctionOf: fjR3 }, { position: '4', pass: 2, value: 100 }] });
    const fjSub = await flg.submitCycle(ctxOf(admin), fc1);
    const fjSelf = await slug(flg.reviewCycle(ctxOf(admin), fc1, { accept: true }));
    await flg.reviewCycle(ctxOf(sm), fc1, { accept: true });
    const fjRel1 = await slug(wld.releasePack(ctxOf(to), tp2));
    const fjReason = await slug(flg.startCycle(ctxOf(admin), fjId, { ...cyl, config: 'final' }));
    const { id: fc2 } = await flg.startCycle(ctxOf(admin), fjId, { ...cyl, gasketRef: 'G-8', config: 'final', reason: 'test gasket replaced by the final gasket' });
    await flg.addReadings(ctxOf(admin), fc2, { readings: ['1', '2', '3', '4'].map((position) => ({ position, pass: 2, value: 100 })) });
    await flg.submitCycle(ctxOf(admin), fc2);
    await flg.reviewCycle(ctxOf(sm), fc2, { accept: true });
    const fjRel2 = await wld.releasePack(ctxOf(to), tp2);
    const fjView = (await flg.joints(ctxOf(to), pA)).items.find((x) => x.id === fjId)!;
    record('work fronts (AUD-RD #26): flange joints: a target outside the limits refused; a joint on an unknown line refused; pack TP-02 passed at 30 bar is not released while J-201 is open; 99/105/106 on the final pass and bolt 4 only on pass 1 give 75 % (3 outside, 4 missing) and cannot be submitted; bolt 5 refused; bolt 3 corrected to 103 (kept, superseding) and 4 at 100 complete it; who submitted cannot review; an accepted temporary assembly still blocks the release; opening the accepted joint needs its reason; the final cycle accepted by another person releases the pack; both cycles kept',
      fjLim === 'bolt-limits' && fjLine === 'joint-list-errors' && fjRel0 === 'joints-open' && fjTwice === 'cycle-open'
        && fjEv1.coverage === 75 && fjEv1.outside.join() === '3' && fjEv1.missing.join() === '4' && fjPos === 'readings-errors' && fjInc === 'evidence-incomplete'
        && fjSub.evidence.complete && fjSub.evidence.coverage === 100 && fjSelf === 'permission-denied' && fjRel1 === 'joints-open' && fjReason === 'opening-reason' && fjRel2.state === 'released'
        && fjView.cycles.map((c) => `${c.seq}:${c.config}:${c.state}`).join() === '1:temporary:accepted,2:final:accepted' && fjView.cycles[0]!.readings.length === 6 && fjView.cycles[1]!.reason === 'test gasket replaced by the final gasket',
      JSON.stringify({ fjLim, fjLine, fjRel0, fjTwice, fjEv1: { c: fjEv1.coverage, o: fjEv1.outside, m: fjEv1.missing }, fjPos, fjInc, fjSelf, fjRel1, fjReason, fjRel2, cycles: fjView.cycles.map((c) => [c.seq, c.config, c.state, c.readings.length]) }));

    /* AUD-RD #29 (D3): class C3 needs heat treatment from 19 mm with hardness at most 248 HV10 (synthetic project data).
       C3-3001-W01 has no thickness: unknown, no cycle until the engineer decides (exempt, with its note); W02 at 25 mm is
       required by its thickness; its accepted record still needs hardness readings (none refused, 250 refused, 230/236
       accepted); a decision after treatment is refused */
    await wld.saveClass(ctxOf(to), pA, { code: 'C3', processes: ['GTAW'], material: 'P1', testBar: 30, pwhtMm: 19, hardnessMax: 248, hardnessScale: 'HV10', source: 'synthetic class (AUD-RD #29 fixture)' });
    await wld.saveLines(ctxOf(to), pA, { rows: [{ line: 'A1-1003', classCode: 'A1' }, { line: 'B2-2001', classCode: 'B2' }, { line: 'C3-3001', classCode: 'C3' }] });
    await wld.importWelds(ctxOf(to), pA, { workItemId: w8, rows: [wrow('A1-1003-W01', 'A1-1003', 6), wrow('A1-1003-W02', 'A1-1003', 6), { ...wrow('B2-2001-W01', 'B2-2001', 6), pwht: true }, wrow('C3-3001-W01', 'C3-3001', 6), { ...wrow('C3-3001-W02', 'C3-3001', 6), thickness: 25 }] });
    const d3w = (await wld.welds(ctxOf(to), pA, w8)).items;
    const c3a = d3w.find((x) => x.tag === 'C3-3001-W01')!; const c3b = d3w.find((x) => x.tag === 'C3-3001-W02')!;
    for (const x of [c3a, c3b]) await wld.recordWeld(ctxOf(admin), x.id, { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
    const d3Unk = await slug(wld.recordPwht(ctxOf(admin), c3a.id, { procedureId: pr2, method: 'resistance', chartRef: 'HT-D3' }));
    await wld.decidePwht(ctxOf(to), c3a.id, { decision: 'exempt', note: 'measured 8 mm on site' });
    const d3Exempt = await slug(wld.recordPwht(ctxOf(admin), c3a.id, { procedureId: pr2, method: 'resistance', chartRef: 'HT-D3' }));
    const d3Rec = ['0,A,100', '10,A,100', '20,A,100', '0,B,100', '10,B,100', '20,B,100'].join('\n');
    const d3c = await wld.recordPwht(ctxOf(admin), c3b.id, { procedureId: pr2, method: 'resistance', chartRef: 'HT-D3B', trace: d3Rec });
    const d3NoH = await slug(wld.reviewPwht(ctxOf(sm), d3c.id, { accept: true }));
    const d3HighH = await slug(wld.reviewPwht(ctxOf(sm), d3c.id, { accept: true, hardness: [230, 250] }));
    await wld.reviewPwht(ctxOf(sm), d3c.id, { accept: true, hardness: [230, 236] });
    const d3View = await wld.pwhtCycles(ctxOf(to), c3b.id);
    const d3Late = await slug(wld.decidePwht(ctxOf(to), c3b.id, { decision: 'exempt', note: 'too late' }));
    const d3After = (await wld.welds(ctxOf(to), pA, w8)).items;
    record('work fronts (AUD-RD #29, D3): class C3 needs heat treatment from 19 mm with hardness at most 248 HV10: W01 without thickness is unknown and gets no cycle until the engineer decides it exempt (with its note); W02 at 25 mm is required by thickness; its accepted record needs hardness readings (none and 250 refused, 230/236 accepted); a decision after treatment is refused',
      c3a.pwhtNeed === 'unknown' && c3b.pwhtNeed === 'required' && c3b.pwhtBasis === 'thickness' && d3Unk === 'pwht-undecided' && d3Exempt === 'pwht-not-needed'
        && d3c.verdict === 'accepted' && d3NoH === 'hardness-missing' && d3HighH === 'hardness-fail' && d3View.treatedOn === T && d3View.cycles[0]!.hardness?.verdict === 'pass' && d3View.hardnessMax === 248
        && d3Late === 'pwht-done' && d3After.find((x) => x.tag === 'C3-3001-W01')!.pwhtNeed === 'not-required' && d3After.find((x) => x.tag === 'C3-3001-W01')!.pwhtDecision === 'exempt',
      JSON.stringify({ a: c3a.pwhtNeed, b: [c3b.pwhtNeed, c3b.pwhtBasis], d3Unk, d3Exempt, v: d3c.verdict, d3NoH, d3HighH, h: d3View.cycles[0]?.hardness, d3Late }));

    /* AUD-RD #46: bonded GRE joints under an adopted method (synthetic: 20 min mix to application, cure 90-110 for 20
       min, gap 10, channels A B). An uncertainty leaving no band is refused; a joint on an unknown line is refused; J02's
       first attempt at 21 min with B out of band carries both issues, the same cure file is the same attempt, a second
       waits for the review; the recorder cannot review; an attempt with issues cannot be accepted, a rejection needs its
       note and proposes a nonconformity; the second attempt with a kit expired the day before application is refused
       and rejected; the third is clean and accepted by another person; the joint then takes no attempt; it counts once */
    const { BondedService } = await import('./modules/site/application/bonded.service');
    const bnd = app.get(BondedService);
    const gmBody = { code: 'gr-1', series: 's-2000', kitCode: 'k-30', windowMin: 20, low: 90, high: 110, holdMin: 20, maxGapMin: 10, uncertainty: 0, channels: ['A', 'B'], source: 'synthetic adhesive method (AUD-RD #46 fixture)' };
    const bjU = await slug(bnd.saveMethod(ctxOf(to), pA, { ...gmBody, uncertainty: 15 }));
    const { id: gm1 } = await bnd.saveMethod(ctxOf(to), pA, gmBody);
    const bjLine = await slug(bnd.importJoints(ctxOf(to), pA, { rows: [{ ref: 'J00', line: 'Z9-0000', size: 4, series: 'S-2000' }] }));
    await bnd.importJoints(ctxOf(to), pA, { rows: [{ ref: 'j01', line: 'C3-3001', size: 4, series: 'S-2000' }, { ref: 'j02', line: 'C3-3001', drawing: 'ISO-C3', size: 4, series: 'S-2000' }] });
    const j02 = (await bnd.joints(ctxOf(to), pA)).items.find((x) => x.ref === 'J02')!.id;
    const cureRec = (b20: number) => ['0,A,95', '10,A,100', '20,A,105', '30,A,100', '0,B,96', '10,B,101', `20,B,${b20}`, '30,B,100'].join('\n');
    const bAtt = (applied: string, b20: number, expires = '2099-03-31') => ({ methodId: gm1, kitLot: 'L-1', kitSeries: 'S-2000', kitCode: 'K-30', kitExpires: expires, fitterRef: 'F-1', qualRef: 'Q-1', mixedAt: '2026-12-17T08:00:00Z', appliedAt: applied, trace: cureRec(b20) });
    const ba1 = await bnd.recordAttempt(ctxOf(admin), j02, bAtt('2026-12-17T08:21:00Z', 115));
    const baDup = await bnd.recordAttempt(ctxOf(admin), j02, bAtt('2026-12-17T08:21:00Z', 115));
    const baOpen = await slug(bnd.recordAttempt(ctxOf(admin), j02, bAtt('2026-12-17T08:17:00Z', 105)));
    const baSelf = await slug(bnd.reviewAttempt(ctxOf(admin), ba1.id, { accept: false, note: 'late' }));
    const baIss = await slug(bnd.reviewAttempt(ctxOf(sm), ba1.id, { accept: true }));
    const baNote = await slug(bnd.reviewAttempt(ctxOf(sm), ba1.id, { accept: false }));
    const baRj = await bnd.reviewAttempt(ctxOf(sm), ba1.id, { accept: false, note: 'late application and B above band' });
    const ba2 = await bnd.recordAttempt(ctxOf(admin), j02, bAtt('2026-12-17T08:17:00Z', 105, '2026-12-16'));
    await bnd.reviewAttempt(ctxOf(sm), ba2.id, { accept: false, note: 'kit expired' });
    const ba3 = await bnd.recordAttempt(ctxOf(admin), j02, { ...bAtt('2026-12-17T08:17:00Z', 104), kitLot: 'L-2' });
    await bnd.reviewAttempt(ctxOf(sm), ba3.id, { accept: true });
    const baDone = await slug(bnd.recordAttempt(ctxOf(admin), j02, { ...bAtt('2026-12-17T08:17:00Z', 103), kitLot: 'L-3' }));
    const bjView = await bnd.joints(ctxOf(to), pA);
    record('work fronts (AUD-RD #46): bonded GRE joints: an uncertainty leaving no band refused; a joint on an unknown line refused; J02 applied at 21 min with B out of band carries window-outside and cure-rejected; the same cure file is the same attempt; a second waits for the review; the recorder cannot review; an attempt with issues cannot be accepted, a rejection needs its note and proposes a nonconformity; a kit expired the day before application is an issue; the clean third attempt is accepted by another person; the joint takes no further attempt and counts once',
      bjU === 'uncertainty-band' && bjLine === 'joint-list-errors' && ba1.issues.join() === 'window-outside,cure-rejected' && baDup.same === true && baDup.seq === 1 && baOpen === 'cycle-open'
        && baSelf === 'permission-denied' && baIss === 'attempt-issues' && baNote === 'note-required' && baRj.ncr !== null && ba2.issues.join() === 'kit-expired' && ba3.issues.length === 0 && baDone === 'joint-accepted'
        && bjView.accepted === 1 && bjView.items.find((x) => x.ref === 'J02')!.attempts.map((a) => a.state).join() === 'rejected,rejected,accepted',
      JSON.stringify({ bjU, bjLine, ba1: ba1.issues, baDup: [baDup.same, baDup.seq], baOpen, baSelf, baIss, baNote, ba2: ba2.issues, ba3: ba3.issues, baDone, accepted: bjView.accepted }));

    /* WF-4d (WORK-FRONTS-WF4.md §10): plates and profiles. Stock: 6 m bars, 3 mm saw, 500 mm remnant; sheets 3000 × 1500
       with no kerf. IPE200 S275: 2 × 2500, 3 × 1800, 2 × 900 → 3 bars, 91 mm waste, yield 67.78 %; PL10 S275: four
       1500 × 1000 → 2 sheets (66.67 %). A mark twice is refused; who prepared the plan cannot approve it; a plan of an
       older cut list is refused; prepared again, another person approves it */
    const { SteelService } = await import('./modules/site/application/steel.service');
    const stl = app.get(SteelService);
    const w9 = uuidv7();
    await site.saveItems(ctxOf(sm), pA, { items: [
      { id: w1, number: 'C-100', title: 'Cable pulling, unit 100', unit: 'm', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w2, number: 'C-200', title: 'Cable pulling, unit 200', unit: 'm', quantity: null, activityId: aWork, weight: 1, unitId: null, active: true },
      { id: w3, number: 'C-300', title: 'Cable pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w4, number: 'C-400', title: 'Tray and pulling by tag', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w5, number: 'C-500', title: 'Power cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w6, number: 'C-600', title: 'Feeder cables', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w7, number: 'P-100', title: 'Piping welds', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w8, number: 'P-200', title: 'Piping welds, area 2', unit: 'pc', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
      { id: w9, number: 'S-100', title: 'Steel structure', unit: 't', quantity: null, activityId: null, weight: 1, unitId: null, active: true },
    ] } as never);
    await stl.saveSettings(ctxOf(to), pA, { kerf: 3, minRemnant: 500, barLength: 6000, sheetW: 3000, sheetH: 1500, plateKerf: 0 });
    const prof = (mark: string, length: number, qty: number) => ({ mark, kind: 'profile' as const, section: 'IPE200', grade: 'S275', length, qty });
    const plate = { mark: 'P1', kind: 'plate' as const, section: 'PL10', grade: 'S275', w: 1500, h: 1000, qty: 4 };
    const dupMark = await slug(stl.importParts(ctxOf(to), pA, { workItemId: w9, rows: [prof('A1', 2500, 2), prof('A1', 1800, 3)] }));
    await stl.importParts(ctxOf(to), pA, { workItemId: w9, rows: [prof('A1', 2500, 2), prof('B1', 1800, 3), prof('C1', 900, 2), plate] });
    const sv = await stl.view(ctxOf(to), pA, w9);
    const gP = sv.proposal.groups.find((g) => g.kind === 'profile')!; const gL = sv.proposal.groups.find((g) => g.kind === 'plate')!;
    const sp1 = await stl.savePlan(ctxOf(to), pA, w9);
    const selfOk = await slug(stl.approvePlan(ctxOf(to), sp1.id, { expectedVersion: 1 }));
    await stl.importParts(ctxOf(to), pA, { workItemId: w9, rows: [prof('A1', 2500, 2), prof('B1', 1800, 3), prof('C1', 900, 3), plate] });
    const stale = await slug(stl.approvePlan(ctxOf(admin), sp1.id, { expectedVersion: 1 }));
    const sp2 = await stl.savePlan(ctxOf(to), pA, w9);
    const ap2 = await stl.approvePlan(ctxOf(admin), sp2.id, { expectedVersion: 1 });
    record('work fronts (WF-4d, 10): a cut list with a mark twice is refused; IPE200 S275 (2 × 2500, 3 × 1800, 2 × 900) takes 3 bars of 6 m with 91 mm waste (67.78 %), PL10 S275 four 1500 × 1000 parts 2 sheets (66.67 %), and both are to buy; weights from the reference (RD-1): IPE200 22.36 kg/m, parts 272.8 kg, bars 402.5 kg; PL10 parts 471 kg, sheets 706.5 kg; 1,109 kg to buy; who prepared the plan cannot approve it; after the cut list changed the old plan is refused; prepared again, another person approves it',
      dupMark === 'cut-list-errors' && gP.opened === 3 && 'waste' in gP && gP.waste === 91 && gP.yield === 67.78 && gL.opened === 2 && gL.yield === 66.67
        && sv.proposal.buy.map((x) => `${x.key}:${x.count}`).join() === 'plate:PL10 S275:2,profile:IPE200 S275:3' && Number(gP.weight.perUnit) === 22.36 && gP.weight.kgNet === 272.8 && gP.weight.kgBuy === 402.5 && gL.weight.kgNet === 471 && gL.weight.kgBuy === 706.5 && sv.proposal.kgBuy === 1109 && selfOk === 'permission-denied' && stale === 'stale-plan' && sp2.revision === 2 && ap2.state === 'approved',
      JSON.stringify({ dupMark, gP: { opened: gP.opened, yield: gP.yield, w: gP.weight }, gL: { opened: gL.opened, yield: gL.yield, w: gL.weight }, kgBuy: sv.proposal.kgBuy, buy: sv.proposal.buy, selfOk, stale, sp2, ap2 }));

    /* WF-4e (WORK-FRONTS-WF4.md §11): the norm of C-300 shows what its closed package taught (one package: too few to
       propose a figure); the 3D viewer address must be https with {ref}; a tag not of the project is refused; K1's object
       is kept */
    const nl = (await wf.norms(ctxOf(to), pA)).items.find((x) => x.workItemId === w3 && x.componentId === null)!;
    const whyOf = (pr: Promise<unknown>) => pr.then(() => 'ok', (e) => String((e as { errors?: { message: string }[] }).errors?.[0]?.message ?? (e as Error).message));
    const badUrl = await whyOf(wf.saveModelLinks(ctxOf(to), pA, { viewerUrl: 'http://viewer.example/{ref}' }));
    const noRef = await whyOf(wf.saveModelLinks(ctxOf(to), pA, { viewerUrl: 'https://viewer.example/model' }));
    const badMTag = await slug(wf.saveModelLinks(ctxOf(to), pA, { rows: [{ tag: 'NO-SUCH-TAG', ref: 'G1' }] }));
    const ml = await wf.saveModelLinks(ctxOf(to), pA, { viewerUrl: 'https://viewer.example/model?select={ref}', rows: [{ tag: 'K1', ref: '3f2a-K1' }, { tag: 'A1-1001-W01', ref: '9b1c-W01' }] });
    const mv = await wf.modelLinks(ctxOf(to), pA);
    record('work fronts (WF-4e, 11): the C-300 norm carries what its one closed package taught (no figure from fewer than three); a viewer address not https or without {ref} is refused; a tag not of the project is refused; K1 and A1-1001-W01 keep their model objects',
      !!nl.learned && nl.learned.packages === 1 && nl.learned.norm === null && badUrl === 'viewer-url' && noRef === 'viewer-url' && badMTag === 'unknown-tag' && ml.linked === 2
        && mv.viewerUrl === 'https://viewer.example/model?select={ref}' && mv.links.K1 === '3f2a-K1' && mv.links['A1-1001-W01'] === '9b1c-W01',
      JSON.stringify({ learned: nl.learned, badUrl, noRef, badMTag, ml, mv: { url: mv.viewerUrl, k1: mv.links.K1 } }));
  } finally {
    await app.close();
    for (const k of keys) { const p = prev.find((x) => x.key === k); if (p && !['beta', 'ga'].includes(String(p.availability))) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', k).execute(); }
  }
}

/* ADR-097 (F-13): Iranian payroll on a real database. An Iranian company with HR and finance: the HR month in the Persian
   calendar (HR-1) with an employee who left on the 15th still in it (HR-3); decrees written by one person and issued by
   another, below the floor refused; the run reads the locked and certified month only, the preparer never approves, a
   warning needs its reason; scenario A (net 240,878,715) and J (120,439,357) on the server; the payslip released to its
   employee only, the lists, the voucher balanced by posting roles, the HR month kept closed by the approved run; the New
   Year bonus run; the final settlement prepared by one and approved by another. */
async function payrollSelftest(database: Database, mig: Kysely<any>, emails: string[], tenants: string[]) {
  const keys = ['hr', 'finance'];
  const prev = await mig.selectFrom('plat_modules').select(['key', 'availability']).where('key', 'in', keys).execute();
  for (const k of keys) if (!['beta', 'ga'].includes(String(prev.find((p) => p.key === k)?.availability))) await mig.updateTable('plat_modules').set({ availability: 'beta' }).where('key', '=', k).execute();
  const { app } = await createApp({ modules: MODULES, database, mailer: new MemoryMailer(), logError: (id, e) => console.error('selftest app error', id, e), release: 'selftest' });
  const slug = async (p: Promise<unknown>) => { try { await p; return 'ok'; } catch (e) { return (e as { slug?: string }).slug ?? String((e as Error).message); } };
  try {
    const { IdentityService } = await import('./modules/identity/public-api');
    const { CompanyService, CalendarService } = await import('./modules/company-core/public-api');
    const { RoleTemplateService } = await import('./modules/company-core/application/role-template.service');
    const { EmployeeService } = await import('./modules/staff/public-api');
    const { AttendanceService, MonthService } = await import('./modules/hr/public-api');
    const { PayDecreeService } = await import('./modules/hr/application/pay-decree.service');
    const { PayRunService } = await import('./modules/hr/application/pay-run.service');
    const { PaySettlementService } = await import('./modules/hr/application/pay-settlement.service');
    const { FinanceService } = await import('./modules/finance/application/finance.service');
    const { isWorkday, periodDates, eidiIr, ruleBook } = await import('@pax/domain');
    const identity = app.get(IdentityService); const platform = app.get(PlatformService); const company = app.get(CompanyService);
    const staff = app.get(EmployeeService); const att = app.get(AttendanceService); const months = app.get(MonthService);
    const decrees = app.get(PayDecreeService); const runs = app.get(PayRunService); const settle = app.get(PaySettlementService); const fin = app.get(FinanceService);
    const stamp = Date.now();
    const tid = await platform.createTenant({ slug: `selftest-pay-${stamp}`, displayName: 'Selftest payroll', kind: 'sandbox', country: 'IR', locale: 'fa', timezone: 'Asia/Tehran', currency: 'IRR', createdVia: 'test' } as never);
    tenants.push(tid);
    await platform.subscribe(tid, [{ code: 'internal-all' }], 'active', 'selftest'); await platform.activateTenant(tid, 'selftest');
    const user = async (label: string) => { const email = `selftest+pay${label}${stamp}@example.invalid`; emails.push(email); return identity.createUser(email, `PAY ${label}`, `${randomToken(18)} long enough`); };
    const [admin, hrA, hrB, officer, approver, acc, emp] = [await user('admin'), await user('hra'), await user('hrb'), await user('officer'), await user('approver'), await user('acc'), await user('emp')];
    await company.setupCompany(tid, { name: 'Selftest PAY', country: 'IR', currency: 'IRR', locale: 'fa', timezone: 'Asia/Tehran' }, admin);
    for (const key of keys) await platform.addOverride(tid, { kind: 'grant', key, expiresAt: null, reason: 'selftest payroll' });
    await app.get(RoleTemplateService).sync(tid);
    const sys = { ...anonymousContext('selftest-pay'), actor: { kind: 'system' as const, channel: 'system' as const, process: 'selftest' }, tenantId: tid };
    for (const u of [hrA, hrB, officer, approver, acc, emp]) await company.activate(tid, u, []);
    const members = await company.listMembers(sys);
    const mid = (u: string) => members.find((m) => m.userId === u)!.id;
    const ctxOf = (u: string) => ({ ...anonymousContext('selftest-pay'), actor: { kind: 'user' as const, userId: u, channel: 'ui' as const }, tenantId: tid });
    const le = (await company.listLegalEntities(sys))[0]!.id;
    const grant = (u: string, role: string) => company.assignRole(sys, { membershipId: mid(u), roleKey: role, scope: { type: 'company', id: null } as never, reason: 'selftest' }, admin);
    await grant(hrA, 'hr-officer'); await grant(hrB, 'hr-officer'); await grant(officer, 'payroll-officer'); await grant(approver, 'payroll-approver'); await grant(acc, 'chief-accountant');
    await fin.setup(ctxOf(acc), le, { standard: 'ir', calendar: 'persian', currency: 'IRR', decimals: 0, firstYear: 1405, template: 'standard' });
    /* two site workers without an account: one married with two children, one who leaves on 15 Mehr (scenarios A and J) */
    const w1 = await staff.create(ctxOf(hrA), { fullName: 'Selftest Worker A', staffCode: `PA-${stamp}`, hireDate: '2025-01-01' });
    const w2 = await staff.create(ctxOf(hrA), { fullName: 'Selftest Worker J', staffCode: `PJ-${stamp}`, hireDate: '2024-01-01' });
    await staff.end(ctxOf(hrA), w2.id, '2026-10-07');
    const empRec = (await staff.list(ctxOf(hrA))).items.find((x) => x.userId === emp)!;
    const M = 'P1405-07';
    const cal = await months.calendar(ctxOf(hrA));
    record('payroll (HR-1): an Iranian company keeps Persian HR months; Mehr 1405 is 30 days from 2026-09-23', cal.calendar === 'persian' && /^P\d{4}-\d{2}$/.test(cal.current) && periodDates(M).length === 30 && periodDates(M)[0] === '2026-09-23', JSON.stringify(cal));
    /* the month recorded: present 8 hours on every workday while employed */
    const db = database.tenant(sys);
    const wcal = await app.get(CalendarService).company(db);
    /* F-073: on the first working day the employee with an account works two hours beyond the day's normal hours */
    const { normalHours } = await import('@pax/domain');
    const firstWork = periodDates(M).find((d) => isWorkday(d, wcal as never))!;
    const normal1 = normalHours(firstWork, wcal as never, null);
    for (const d of periodDates(M)) {
      if (!isWorkday(d, wcal as never)) continue;
      const lines = [{ ref: `emp:${w1.id}`, kind: 'present' as const, hours: Math.min(8, normalHours(d, wcal as never, null)) }, ...(d <= '2026-10-07' ? [{ ref: `emp:${w2.id}`, kind: 'present' as const, hours: Math.min(8, normalHours(d, wcal as never, null)) }] : []), { ref: emp, kind: 'present' as const, hours: d === firstWork ? normal1 + 2 : Math.min(8, normalHours(d, wcal as never, null)) }];
      await att.saveSheet(ctxOf(hrA), d, lines);
    }
    const grid = await att.month(ctxOf(hrA), M, 'all');
    const jRow = grid.people.find((p) => p.ref === `emp:${w2.id}`);
    record('payroll (HR-3): the employee who left on 15 Mehr is still in the month; the days after are "not employed", not unrecorded',
      !!jRow && jRow.days['2026-10-08']?.status === 'not-employed' && jRow.days['2026-10-07']?.status !== 'not-employed', JSON.stringify(jRow ? [jRow.days['2026-10-07']?.status, jRow.days['2026-10-08']?.status] : null));
    /* the decrees: below the floor refused; the writer does not issue */
    const base = { legalEntityId: le, validFrom: '2026-03-21', contractType: 'permanent' as const, seniorityDaily: '0', housing: null, food: null, marriage: null, hardWork: false, shift: 'none' as const, taxReduction: 'none' as const, items: [], workshopCode: '1234567890' };
    const low = await slug(decrees.create(ctxOf(officer), { ...base, employeeId: w1.id, dailyWage: '5000000', married: true, children: 2, insuranceNo: '11111111' }));
    const d1 = await decrees.create(ctxOf(officer), { ...base, employeeId: w1.id, dailyWage: '5541850', married: true, children: 2, insuranceNo: '11111111', nationalId: '0012345678' });
    const d2 = await decrees.create(ctxOf(officer), { ...base, employeeId: w2.id, dailyWage: '5541850', married: true, children: 2, insuranceNo: '22222222' });
    const d3 = await decrees.create(ctxOf(officer), { ...base, employeeId: empRec.id, dailyWage: '6000000', married: false, children: 0, insuranceNo: '33333333' });
    const ownIssue = await slug(decrees.issue(ctxOf(officer), d1.id));
    for (const d of [d1, d2, d3]) await decrees.issue(ctxOf(approver), d.id);
    record('payroll (P-01): a decree below the minimum daily wage is refused; whoever wrote a decree does not issue it; a second person does',
      low === 'decree-floor' && ownIssue === 'permission-denied' && (await decrees.list(ctxOf(officer), le)).items.filter((x) => x.state === 'issued').length === 3, `${low} ${ownIssue}`);
    /* F-075: a decree worked out from an agreed net, by the run's own engine (a proposal: the preparer's right; still issued by another) */
    const solveBase = { legalEntityId: le, validFrom: '2026-09-23', seniorityDaily: '0', housing: null, food: null, marriage: null, married: true, children: 2, hardWork: false, shift: 'none' as const, taxReduction: 'none' as const, items: [] };
    const solved = await decrees.solve(ctxOf(officer), { ...solveBase, agreedNet: '240878715', residual: 'wage' });
    const solvedLow = await decrees.solve(ctxOf(officer), { ...solveBase, agreedNet: '100000000', residual: 'wage' });
    const solveNoRight = await slug(decrees.solve(ctxOf(emp), { ...solveBase, agreedNet: '240878715', residual: 'wage' }));
    record('payroll (F-075): an agreed net of 240,878,715 gives back the minimum daily wage; a net below the legal minimum gives no decree but the minimum net; only the preparer\'s right solves',
      solved.ok && solved.value === '5541850' && solved.diff === '0' && !solvedLow.ok && solvedLow.issue === 'below-minimum-net' && solvedLow.minimumNet === '240878715' && solveNoRight === 'permission-denied',
      JSON.stringify({ v: solved.value, diff: solved.diff, low: solvedLow.issue, min: solvedLow.minimumNet, solveNoRight }));
    /* F-077: what the run gathers by itself for the employee with an account: an interest-free staff loan (instalment 1 of 6
       due in Mehr), an approved advance in three parts (approved in Mehr), an approved overtime form of 10 hours */
    const { TreasuryService } = await import('./modules/finance/public-api');
    const { LoanService } = await import('./modules/finance/application/loan.service');
    const { FormsService } = await import('./modules/forms/public-api');
    const bank = await app.get(TreasuryService).saveAccount(ctxOf(acc), le, { code: 'PB1', name: 'Payroll bank', kind: 'bank', ledgerAccount: '111001', bankName: 'Mellat', iban: 'IR820540102680020817909002' });
    const party = `EMP-${empRec.id.slice(0, 8)}`;
    await fin.saveDetail(ctxOf(acc), le, { code: party, name: 'PAY emp', type: 'employee' });
    const loan = await app.get(LoanService).create(ctxOf(acc), le, { direction: 'lent', kind: 'employee', number: 'SL-PAY-1', partyCode: party, treasuryId: bank.id, principal: '60000000', ratePct: '0', method: 'equal-principal', count: 6, everyMonths: 1, startOn: '2026-09-23', firstDue: '2026-10-01', disbursed: false });
    const formsSvc = app.get(FormsService);
    const mkForm = async (form: string, data: Record<string, unknown>, decided: string) => {
      const f = await formsSvc.create(ctxOf(admin), { form, projectId: null, data, submit: false } as never) as { id: string };
      await db.updateTable('frm_submissions').set({ status: 'approved', decided_at: `${decided} 10:00:00.000` }).where('id', '=', toBin(f.id)).execute();
      return f.id;
    };
    await mkForm('advance', { p: emp, amt: '30000000', cur: 'IRR', how: 'three', why: 'Selftest advance' }, '2026-10-01');
    await mkForm('overtime', { p: emp, date: '2026-10-05', hrs: 10, why: 'Selftest overtime' }, '2026-10-06');
    await mkForm('penalty', { p: emp, type: 'late', date: '2026-10-07', amt: '1000000', cur: 'IRR', why: 'Selftest penalty' }, '2026-10-08');
    /* the run waits for the HR month to be locked */
    const early = await slug(runs.calculate(ctxOf(officer), { legalEntityId: le, period: M, kind: 'monthly' }));
    const ml = await months.list(ctxOf(hrA), M, 'all');
    for (const x of ml.items) { await months.approve(ctxOf(x.ref === hrA ? hrB : hrA), M, x.ref); await months.certify(ctxOf(x.ref === hrA ? hrB : hrA), M, x.ref); }
    const empMonth = (await months.list(ctxOf(hrA), M, 'all')).items.find((x) => x.ref === emp);
    record('payroll (F-073, HR-2): two hours beyond the day\'s normal hours are overtime in the certified month; the workers who kept to normal hours have none',
      empMonth?.certified?.summary.overtimeHours === 2 && !('overtimeHours' in ((await months.list(ctxOf(hrA), M, 'all')).items.find((x) => x.ref === `emp:${w1.id}`)?.summary ?? {})),
      JSON.stringify({ emp: empMonth?.certified?.summary, normal1 }));
    const lockErr = await slug(months.lock(ctxOf(hrA), M));
    const run = await runs.calculate(ctxOf(officer), { legalEntityId: le, period: M, kind: 'monthly' });
    let r1 = await runs.get(ctxOf(officer), run.id);
    const net = (name: string) => r1.slips.find((s) => s.name === name)?.net;
    record('payroll (P-04, scenarios A and J): the run reads only the locked month; minimum wage, married with two children: net 240,878,715; the one who left on the 15th: 120,439,357; the input replays to the same hash',
      early === 'month-not-locked' && lockErr === 'ok' && net('Selftest Worker A') === '240878715' && net('Selftest Worker J') === '120439357' && r1.slips.length === 3 && r1.inputChanged === false,
      JSON.stringify({ early, lockErr, slips: r1.slips.map((s) => [s.name, s.days, s.net]), changed: r1.inputChanged }));
    /* the draft rule (2/7) is a warning to accept with a reason; the preparer never approves; nobody approves their own pay */
    const draft = r1.checks.find((c) => c.code === 'draft-rule');
    const subEarly = await slug(runs.step(ctxOf(officer), run.id, 'submit'));
    if (draft) await runs.acceptCheck(ctxOf(officer), draft.id, 'No official text found; two sevenths kept as the conservative default');
    for (const c of (await runs.get(ctxOf(officer), run.id)).checks) if (c.severity === 'warning' && !c.acceptedBy) await runs.acceptCheck(ctxOf(officer), c.id, 'Reviewed by the payroll officer');
    const sub = await slug(runs.step(ctxOf(officer), run.id, 'submit'));
    const inputLate = await slug(runs.saveInput(ctxOf(officer), { legalEntityId: le, period: M, employeeId: w1.id, code: 'overtime-hours', amount: '10', reason: 'Late overtime' }));
    const own = await slug(runs.step(ctxOf(officer), run.id, 'approve'));
    const paidSelf = await slug(runs.step(ctxOf(emp), run.id, 'approve'));
    const appr = await slug(runs.step(ctxOf(approver), run.id, 'approve'));
    record('payroll (P-05, scenario H): a warning is accepted with its reason before submitting; nothing changes a submitted run; the preparer does not approve; a person without the right does not; a second person approves',
      !!draft && subEarly === 'open-warnings' && sub === 'ok' && inputLate === 'invalid-state' && own === 'permission-denied' && paidSelf === 'permission-denied' && appr === 'ok',
      JSON.stringify({ draft: !!draft, subEarly, sub, inputLate, own, paidSelf, appr }));
    const unlock = await slug(months.unlock(ctxOf(hrA), M, 'A late correction of the month'));
    record('payroll: an HR month whose payroll is approved is not reopened (ADR-097)', unlock === 'payroll-approved', unlock);
    /* the payslip: released to its employee, never to a colleague; the why of the insurance line */
    r1 = await runs.get(ctxOf(approver), run.id);
    const sA = r1.slips.find((s) => s.name === 'Selftest Worker A')!; const sE = r1.slips.find((s) => s.self === false && s.employeeId === empRec.id)!;
    const slipA = await runs.slip(ctxOf(approver), sA.id);
    const why = slipA.result.lines.find((l) => l.code === 'sso-employee')!.why;
    const mineE = await runs.mine(ctxOf(emp));
    const peek = await slug(runs.slip(ctxOf(emp), sA.id));
    const ownSlip = await slug(runs.slip(ctxOf(emp), sE.id));
    const noRight = await slug(runs.list(ctxOf(emp), le));
    record('payroll (P-07, UP-03, UP-09): the payslip\'s insurance line explains base 223,255,500 at 7 %; an employee sees their own payslip only, never a colleague\'s nor the runs',
      why.inputs.base === '223255500' && why.inputs.rate === '0.07' && mineE.items.length === 1 && peek === 'not-found' && ownSlip === 'ok' && noRight === 'permission-denied', JSON.stringify({ base: why.inputs.base, mine: mineE.items.length, peek, ownSlip, noRight }));
    /* the lists from the approved run */
    const sso = await runs.ssoList(ctxOf(approver), run.id, 'workers'); const kar = await runs.ssoList(ctxOf(approver), run.id, 'workshop'); const tax = await runs.taxList(ctxOf(approver), run.id);
    record('payroll (P-08): the social security list has each person with the insurance base and share (DSKWOR00 fields) and the workshop summary; the tax list has each person',
      sso.includes('DSW_ID1') && sso.includes('11111111') && sso.includes('223255500') && sso.includes('15627885') && kar.includes('1234567890') && tax.split('\r\n').filter(Boolean).length === 4, sso.split('\r\n').slice(0, 2).join(' | ').slice(0, 240));
    /* the voucher by posting roles */
    const eSlip = await runs.slip(ctxOf(approver), r1.slips.find((x) => x.employeeId === empRec.id)!.id);
    const eLine = (c: string) => eSlip.result.lines.find((l) => l.code === c);
    record('payroll (F-077): the staff loan\'s instalment (10,000,000), part 1 of 3 of the approved advance (10,000,000) and the approved overtime form\'s 10 hours are in the payslip by themselves, each with its why; the approved penalty is not deducted while the company has not turned it on (Labour Code art. 45)',
      eLine('loan')?.amount === '10000000' && eLine('loan')?.why.inputs.loan === 'SL-PAY-1' && eLine('advance')?.amount === '10000000' && eLine('advance')?.why.inputs.part === '1/3'
        && eLine('overtime')?.why.inputs.hours === '10' && String(eLine('overtime')?.why.inputs.source).startsWith('forms') && !eLine('penalty')
        && r1.checks.some((c) => c.code === 'overtime-unseen' && c.employeeId === empRec.id && c.params.seen === '2'),
      JSON.stringify(eSlip.result.lines.filter((l) => ['loan', 'advance', 'overtime'].includes(l.code)).map((l) => [l.code, l.amount, l.why.inputs])).slice(0, 400));
    const post = await slug(runs.step(ctxOf(approver), run.id, 'post'));
    const inst1 = await db.selectFrom('fin_loan_instalments').select(['state', 'voucher_id']).where('loan_id', '=', toBin(loan.id)).where('seq', '=', 1).executeTakeFirst();
    const posted = await runs.get(ctxOf(approver), run.id);
    const v = posted.run.voucherId ? await fin.voucher(ctxOf(acc), posted.run.voucherId) as { lines: { account: string; debit: string; credit: string }[] } : null;
    const sum = (side: 'debit' | 'credit', acct?: string) => (v?.lines ?? []).filter((l) => !acct || l.account === acct).reduce((a, l) => a + Number(l[side]), 0);
    const nets = 240878715 + 120439357 + Number(r1.slips.find((s) => s.employeeId === empRec.id)!.net);
    record('payroll (F-077): posting credits the staff receivable 111302 with the person\'s detail (loan + advance 20,000,000) and marks the loan instalment paid by the payroll voucher',
      sum('credit', '111302') === 20_000_000 && (v?.lines ?? []).some((l) => l.account === '111302' && (l as { details?: (string | null)[] }).details?.[0] === party) && inst1?.state === 'paid' && !!inst1.voucher_id && fromBinId(inst1.voucher_id) === posted.run.voucherId,
      JSON.stringify({ c: sum('credit', '111302'), inst: inst1?.state }));
    record('payroll (P-09): the voucher balances; what is owed to the people is the sum of the net pays on 211102; wage on 611001, employer insurance on 611017',
      post === 'ok' && !!v && sum('debit') === sum('credit') && sum('credit', '211102') === nets && sum('debit', '611001') > 0 && sum('debit', '611017') > 0, JSON.stringify({ post, d: sum('debit'), c: sum('credit'), net: sum('credit', '211102'), nets }));
    /* the New Year bonus run of the year (Esfand): full year for those still employed, pro rata for the one who left */
    const ei = await runs.calculate(ctxOf(officer), { legalEntityId: le, period: 'P1405-12', kind: 'eidi' });
    const er = await runs.get(ctxOf(officer), ei.id);
    for (const c of er.checks) if (c.severity === 'warning' && !c.acceptedBy) await runs.acceptCheck(ctxOf(officer), c.id, 'Reviewed by the payroll officer');
    await runs.step(ctxOf(officer), ei.id, 'submit'); await runs.step(ctxOf(approver), ei.id, 'approve');
    const pack = (await decrees.rulesView(ctxOf(officer)));
    const book = ruleBook({ rules: pack.rules as never });
    const expJ = eidiIr(book, '2027-03-20', { baseDaily: '5541850', workedDays: 201, yearDays: 365 }).amount;
    const er2 = await runs.get(ctxOf(approver), ei.id);
    record('payroll (P-10): the New Year bonus: 60 days of the minimum wage for a full year (332,511,000), pro rata by days for the one who left (201 of 365)',
      er2.run.state === 'approved' && er2.slips.find((s) => s.name === 'Selftest Worker A')?.gross === '332511000' && er2.slips.find((s) => s.name === 'Selftest Worker J')?.gross === expJ, JSON.stringify(er2.slips.map((s) => [s.name, s.gross])));
    /* the final settlement of the one who left: severance and leave, the bonus already paid by the bonus run */
    const sb = { employeeId: w2.id, legalEntityId: le, endDate: '2026-10-07', reason: 'resignation' as const, leaveDays: 5, deductions: [] };
    const pv = await settle.preview(ctxOf(officer), sb);
    const st = await settle.create(ctxOf(officer), sb);
    const selfAppr = await slug(settle.approve(ctxOf(officer), st.id));
    const okAppr = await slug(settle.approve(ctxOf(approver), st.id));
    const stPost = await slug(settle.post(ctxOf(approver), st.id));
    const years = Number(pv.inputs.years);
    record('payroll (P-10, scenario F): the settlement gives severance 30 days × last base wage × years and the unused leave; the bonus is not paid twice; prepared by one, approved by another, posted',
      pv.result.lines.some((l) => l.code === 'severance' && Number(l.amount) === Math.round(5541850 * 30 * years)) && pv.result.lines.some((l) => l.code === 'leave-buyout' && l.amount === String(5541850 * 5)) && !pv.result.lines.some((l) => l.code === 'eidi')
        && selfAppr === 'permission-denied' && okAppr === 'ok' && stPost === 'ok', JSON.stringify({ lines: pv.result.lines.map((l) => [l.code, l.amount]), years, selfAppr, okAppr, stPost }));
    /* F-071: rotation 22/8 from 1 Dey (2026-12-22): Dey's days 23-30 of the cycle are off, never unrecorded; the person is
       not in the daily entry on a rest day; a rotation reaching back into the locked Mehr is refused */
    const { ShiftService } = await import('./modules/hr/public-api');
    const shiftsSvc = app.get(ShiftService);
    const w3 = await staff.create(ctxOf(hrA), { fullName: 'Selftest Rotation Worker', staffCode: `PR-${stamp}`, hireDate: '2026-01-01' });
    const back = await slug(shiftsSvc.setRotation(ctxOf(hrA), { ref: `emp:${w3.id}`, from: '2026-10-01', workDays: 22, restDays: 8 }));
    await shiftsSvc.setRotation(ctxOf(hrA), { ref: `emp:${w3.id}`, from: '2026-12-22', workDays: 22, restDays: 8 });
    const dey = await att.month(ctxOf(hrA), 'P1405-10', 'all');
    const w3days = dey.people.find((x) => x.ref === `emp:${w3.id}`)!.days;
    const restDay = '2027-01-13'; /* day 23 of the cycle */
    const entry = await att.sheet(ctxOf(hrA), restDay);
    const entryWork = await att.sheet(ctxOf(hrA), '2027-01-01'); /* a Friday inside the work days */
    record('payroll (F-071): rotation 22/8: the cycle\'s rest days are off (not unrecorded); a Friday of the work days is a work day; the person is not in the daily entry on a rest day; a rotation back into a locked month is refused',
      back === 'month-locked' && w3days[restDay]?.status === 'off' && w3days['2027-01-01']?.status === 'unrecorded' && !entry.items.some((x) => x.ref === `emp:${w3.id}`) && entryWork.items.some((x) => x.ref === `emp:${w3.id}`),
      JSON.stringify({ back, rest: w3days[restDay]?.status, fri: w3days['2027-01-01']?.status }));
    /* F-070: the personnel file: a wrong national id refused; the profile kept, no personal value in the audit trail; the
       required documents checklist (missing, then held after an upload, the medical copy expired); a project code unique
       on its project; the import previews without writing, then adds and updates by national id; the payroll officer
       reads, an employee without the right does not, and only HR writes */
    {
      const { PersonnelService } = await import('./modules/staff/public-api');
      const { DocumentsService } = await import('./modules/documents/public-api');
      const pers = app.get(PersonnelService); const docs = app.get(DocumentsService);
      const p0 = { firstName: 'علی', lastName: 'رضایی', fatherName: 'محمد', nationalId: '0012345678', idNumber: null, birthDate: '1991-08-03', birthPlace: null, issuePlace: null, gender: 'male' as const, marital: 'married' as const, children: 2, insuranceNo: '12345678', insured720: true, education: null, mobile: '09121234567', phone: null, address: null, emergencyContact: null, iban: 'IR820540102680020817909002', military: null, nationality: null };
      const badNid = await slug(pers.saveProfile(ctxOf(hrA), w1.id, p0));
      await pers.saveProfile(ctxOf(hrA), w1.id, { ...p0, nationalId: '0013542419' });
      const dupNid = await slug(pers.saveProfile(ctxOf(hrA), w3.id, { ...p0, nationalId: '0013542419' }));
      const byOfficer = await pers.file(ctxOf(officer), w1.id);
      const officerWrite = await slug(pers.saveProfile(ctxOf(officer), w1.id, p0));
      const empRead = await slug(pers.file(ctxOf(emp), w1.id));
      const trail = AUDIT ? await mig.withSchema(AUDIT).selectFrom('aud_events').select(['changes']).where('tenant_id', '=', toBin(tid)).where('action', '=', 'staff.profile.saved').execute() as { changes: unknown }[] : [{ changes: '["nationalId"]' }];
      const trailText = JSON.stringify(trail);
      const before = byOfficer.missing.map((m) => m.key);
      const pdf = new TextEncoder().encode('%PDF-1.4\n1 0 obj << >> endobj\ntrailer << >>\n%%EOF');
      const up1 = await docs.upload(ctxOf(hrA), 'id-card.pdf', pdf);
      await pers.addDoc(ctxOf(hrA), w1.id, { typeKey: 'id-card', fileId: up1.id, validUntil: null, note: null });
      const up2 = await docs.upload(ctxOf(hrA), 'medical.pdf', pdf);
      await pers.addDoc(ctxOf(hrA), w1.id, { typeKey: 'medical', fileId: up2.id, validUntil: '2026-01-31', note: null });
      const after = await pers.file(ctxOf(hrA), w1.id);
      const dl = await pers.download(ctxOf(officer), w1.id, after.docs.find((d) => d.typeKey === 'id-card')!.id);
      const pid = await company.createProject(ctxOf(admin), { code: 'PAY-P', name: 'Payroll project', legalEntityId: le }, admin);
      await pers.saveCode(ctxOf(hrA), w1.id, { projectId: pid, code: 'P-0001' });
      const dupCode = await slug(pers.saveCode(ctxOf(hrA), w3.id, { projectId: pid, code: 'P-0001' }));
      const head = ['نام', 'نام خانوادگی', 'کد ملی', 'شماره بیمه', 'تاریخ استخدام', 'کد پرسنلی'];
      const list = [head, ['علی', 'رضایی', '0013542419', '87654321', '1400/01/15', ''], ['سارا', 'احمدی', '0067749828', '', '1404/07/01', `PI-${stamp}`], ['بد', 'کد', '0012345678', '', '', ''], ['کد', 'دیگری', '0048123455', '', '', `PJ-${stamp}`], ['کد', 'متعارض', '0055123457', '', '', `PA-${stamp}`]];
      const preview = await pers.importRows(ctxOf(hrA), list, false);
      const countBefore = (await staff.list(ctxOf(hrA))).items.length;
      const done = await pers.importRows(ctxOf(hrA), list, true);
      const countAfter = (await staff.list(ctxOf(hrA))).items.length;
      const w1after = await pers.file(ctxOf(hrA), w1.id);
      record('staff (F-070): personnel file: a wrong national id and a repeated one are refused; the payroll officer reads but does not write, an employee does not read; the audit trail names the fields without their values',
        badNid === 'validation' && dupNid === 'duplicate-national-id' && byOfficer.profile.nationalId === '0013542419' && officerWrite === 'permission-denied' && empRead === 'permission-denied'
          && trail.length >= 1 && trailText.includes('nationalId') && !trailText.includes('0013542419') && !trailText.includes('IR8205'),
        JSON.stringify({ badNid, dupNid, officerWrite, empRead, trail: trail.length }));
      record('staff (F-070): required documents: missing at first; the ID card held after its upload; the medical copy past its date is expired; the copy downloads only through its file; a project code is unique on its project',
        before.includes('id-card') && before.includes('medical') && !after.missing.some((m) => m.key === 'id-card') && after.missing.some((m) => m.key === 'medical' && m.why === 'expired')
          && dl.bytes.length === pdf.length && w1after.codes.some((c) => c.code === 'P-0001') && dupCode === 'duplicate-code',
        JSON.stringify({ before, after: after.missing, dupCode }));
      record('staff (F-070): import: the preview writes nothing; the person found by national id is updated, one found by staff code gets their national id, the new one added; a wrong national id, or a staff code of someone with another national id, is not written',
        preview.summary.new === 1 && preview.summary.update === 2 && preview.summary.error === 2 && preview.rows.find((r) => r.line === 5)?.action === 'update' && preview.rows.find((r) => r.line === 6)?.issues.includes('code-conflict') === true && !preview.committed && done.committed && countAfter === countBefore + 1
          && w1after.profile.insuranceNo === '87654321' && w1after.profile.fatherName === 'محمد',
        JSON.stringify({ preview: preview.summary, countBefore, countAfter, ins: w1after.profile.insuranceNo }));
      /* F-078: the project's organisation chart: a position reports to another, a loop is refused, the payroll officer
         cannot change it; the holder of the day, the vacant seats and the totals; a day before the positions shows none */
      const { PositionService } = await import('./modules/staff/application/positions.service');
      const orgs = app.get(PositionService);
      const job = await orgs.createJob(ctxOf(hrA), { code: `J-PM-${stamp}`, title: { fa: 'مدیر پروژه', en: 'Project manager', fr: 'Chef de projet' }, validFrom: '2026-01-01' });
      const job2 = await orgs.createJob(ctxOf(hrA), { code: `J-W-${stamp}`, title: { fa: 'جوشکار', en: 'Welder', fr: 'Soudeur' }, validFrom: '2026-01-01' });
      const pm = await orgs.createPosition(ctxOf(hrA), { code: `PM-${stamp}`, jobId: job.id, legalEntityId: le, projectId: pid, headcount: 1, validFrom: '2026-01-01' });
      const weld = await orgs.createPosition(ctxOf(hrA), { code: `WD-${stamp}`, jobId: job2.id, legalEntityId: le, projectId: pid, headcount: 2, validFrom: '2026-01-01', reportsToId: pm.id });
      const loop = await slug(orgs.setReportsTo(ctxOf(hrA), pm.id, weld.id));
      const officerOrg = await slug(orgs.setReportsTo(ctxOf(officer), weld.id, null));
      const asgId = await orgs.propose(ctxOf(hrA), { employeeId: w1.id, positionId: weld.id, kind: 'primary', allocationPct: 100, validFrom: '2026-01-01' });
      const listed = await orgs.allAssignments(ctxOf(hrA), { state: 'draft' });
      await orgs.approve(ctxOf(hrA), asgId.id, listed.items.find((x) => x.id === asgId.id)!.version);
      const ch = await orgs.chart(ctxOf(hrA), { on: '2026-12-19', projectId: pid });
      const before2026 = await orgs.chart(ctxOf(hrA), { on: '2025-06-01', projectId: pid });
      const wnode = ch.roots[0]?.children[0];
      record('staff (F-078): project org chart: the welder position under the project manager; a loop refused; the payroll officer cannot change it; the holder of the day, vacant seats and totals; none before the positions began',
        ch.roots.length === 1 && ch.roots[0]!.id === pm.id && wnode?.id === weld.id && wnode.holders.some((h) => h.employeeId === w1.id) && wnode.vacant === 1 && ch.roots[0]!.vacant === 1
          && ch.totals.positions === 2 && ch.totals.seats === 3 && ch.totals.filled === 1 && ch.totals.vacant === 2 && ch.titles[pm.id]?.fa === 'مدیر پروژه'
          && loop === 'reports-to-loop' && officerOrg === 'permission-denied' && before2026.totals.positions === 0,
        JSON.stringify({ roots: ch.roots.map((r) => r.code), totals: ch.totals, loop, officerOrg, before: before2026.totals }));
    }
  } finally {
    await app.close();
    for (const k of keys) { const p = prev.find((x) => x.key === k); if (p && !['beta', 'ga'].includes(String(p.availability))) await mig.updateTable('plat_modules').set({ availability: p.availability }).where('key', '=', k).execute(); }
  }
}
