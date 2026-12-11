/* Identity: users, sign-in with throttling, server-side sessions, TOTP and recovery codes, step-up, password change
   and reset, invitations (SECURITY_ARCHITECTURE section 3; DATA_MODEL 3-2). Control-plane data only, through the
   platform database handle. Error messages never reveal whether an account exists (3-5). */
import { Inject, Injectable, Optional } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { isIP } from 'node:net';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { FieldCipher, randomToken, safeEqual, sha256 } from '../../../kernel/crypto';
import { Database } from '../../../kernel/db';
import { MAILER, MEMBERSHIP_DIRECTORY, MEMBERSHIP_SINK, type Mailer, type MembershipDirectory, type MembershipSink, type ResolvedSession, type SessionResolver } from '../../../kernel/tokens';
import { burnVerification, checkPolicy, hashPassword, needsRehash, verifyPassword, type PolicyIssue } from '../../../kernel/auth/passwords';
import { newRecoveryCodes, newTotpSecret, normalizeRecoveryCode, otpauthUri, verifyTotp } from '../../../kernel/auth/totp';

export const IDLE_MS = 60 * 60_000;           // 3-4: 60 minutes idle
export const ABSOLUTE_MS = 12 * 60 * 60_000;  // 3-4: 12 hours absolute
const TOUCH_MS = 60_000;
const WINDOW_MS = 15 * 60_000;
const RESET_TTL_MS = 30 * 60_000;             // 3-6
const SETUP_TTL_MS = 72 * 60 * 60_000;        // new administrator from the console (PHASE4_PLAN 4.2)
const INVITE_TTL_MS = 7 * 24 * 60 * 60_000;   // 3-6

export type IdentityErrorCode =
  | 'invalid-credentials' | 'throttled' | 'mfa-required' | 'invalid-code' | 'password-policy'
  | 'invalid-or-expired-token' | 'not-available' | 'conflict' | 'mfa-enrolment-required';

export class IdentityError extends Error {
  constructor(readonly code: IdentityErrorCode, readonly retryAfterS?: number, readonly issues?: PolicyIssue[]) {
    super(code); this.name = 'IdentityError';
  }
}

export interface ClientInfo { ip?: string; userAgent?: string }
export interface SignInResult { token: string; sessionId: string; mfaRequired: boolean }
export interface CipherSource { get(): FieldCipher }
export const FIELD_CIPHER = Symbol('FIELD_CIPHER');

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const parseInstant = (v: string | Date): Date => (v instanceof Date ? v : new Date(`${v.replace(' ', 'T')}Z`));
export const normalizeEmail = (e: string) => e.normalize('NFC').trim().toLowerCase();
const ipBytes = (ip?: string): Buffer | null => {
  if (!ip) return null;
  const v = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  if (isIP(v) === 4) return Buffer.from(v.split('.').map(Number));
  if (isIP(v) === 6) {
    const [head, tail] = v.split('::');
    const h = head ? head.split(':') : []; const t = tail ? tail.split(':') : [];
    const groups = [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
    return Buffer.from(groups.flatMap((g) => { const n = parseInt(g || '0', 16); return [n >> 8, n & 255]; }));
  }
  return null;
};

@Injectable()
export class IdentityService implements SessionResolver {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(FIELD_CIPHER) private readonly cipher: CipherSource,
    @Optional() @Inject(MEMBERSHIP_SINK) private readonly memberships?: MembershipSink,
    @Optional() @Inject(MEMBERSHIP_DIRECTORY) private readonly directory?: MembershipDirectory,
  ) {}

  /* ---------- companies of the signed-in identity and the switch (CONVENTIONS 5: a new session id) ---------- */

  async companies(userId: string): Promise<{ tenantId: string; name: string }[]> {
    if (!this.directory) return [];
    const ids = (await this.directory.tenantsOf(userId)).map((t) => t.tenantId);
    if (!ids.length) return [];
    const rows = await this.pdb.selectFrom('plat_tenants').select(['id', 'display_name', 'status']).where('id', 'in', ids.map(toBin)).where('status', '=', 'active').execute();
    return rows.map((r) => ({ tenantId: fromBin(r.id), name: r.display_name })).sort((a, b) => a.name.localeCompare(b.name));
  }

  async switchCompany(session: { sessionId: string; userId: string; aal: number }, tenantId: string, client: ClientInfo): Promise<string> {
    if (!this.directory || !(await this.directory.isActiveMember(tenantId, session.userId))) throw new IdentityError('invalid-or-expired-token');
    const t = await this.pdb.selectFrom('plat_tenants').select('status').where('id', '=', toBin(tenantId)).executeTakeFirst();
    if (!t || t.status !== 'active') throw new IdentityError('invalid-or-expired-token');
    if (session.aal < 2 && (await this.directory.requiresMfa(tenantId, session.userId))) throw new IdentityError('mfa-enrolment-required');
    return this.rotate(session.sessionId, { tenantId }, client);
  }

  private get pdb(): Kysely<any> { return this.database.platform(); }

  /* ---------- users ---------- */

  async createUser(email: string, displayName: string, password: string, opts: { verified?: boolean } = {}): Promise<string> {
    const issues = checkPolicy(password, [email.split('@')[0] ?? '', displayName]);
    if (issues.length) throw new IdentityError('password-policy', undefined, issues);
    const id = uuidv7(); const now = instant(new Date());
    try {
      await this.pdb.insertInto('idn_users').values({
        id: toBin(id), email: email.trim(), email_normalized: normalizeEmail(email), display_name: displayName, status: 'active',
        password_hash: await hashPassword(password), password_changed_at: now, email_verified_at: opts.verified ? now : null,
      }).execute();
    } catch (e) {
      if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new IdentityError('conflict');
      throw e;
    }
    return id;
  }

  /* Names (and e-mail addresses) of the given users, for company-core lists; never a search over all users */
  async namesOf(userIds: readonly string[]): Promise<Map<string, { displayName: string; email: string; locale: string | null }>> {
    const ids = [...new Set(userIds)];
    if (!ids.length) return new Map();
    const rows = await this.pdb.selectFrom('idn_users').select(['id', 'display_name', 'email', 'locale']).where('id', 'in', ids.map(toBin)).execute();
    return new Map(rows.map((r) => [fromBin(r.id), { displayName: r.display_name, email: r.email, locale: r.locale ?? null }]));
  }

  /* The language the user chose in the app: used for e-mails (notifications) */
  async setLocale(userId: string, locale: 'fa' | 'en' | 'fr'): Promise<void> {
    await this.pdb.updateTable('idn_users').set({ locale }).where('id', '=', toBin(userId)).execute();
  }

  async profile(userId: string) {
    const u = await this.pdb.selectFrom('idn_users').select(['email', 'display_name', 'locale', 'status', 'email_verified_at'])
      .where('id', '=', toBin(userId)).executeTakeFirstOrThrow();
    const mfa = await this.confirmedTotp(this.pdb, userId);
    return { id: userId, email: u.email, displayName: u.display_name, locale: u.locale, emailVerified: u.email_verified_at !== null, mfaEnabled: mfa !== undefined };
  }

  /* ---------- sign-in and throttling (3-5) ---------- */

  async signIn(email: string, password: string, client: ClientInfo): Promise<SignInResult> {
    const emailN = normalizeEmail(email); const ip = ipBytes(client.ip); const since = instant(new Date(Date.now() - WINDOW_MS));
    if (ip) {
      const byIp = await this.countFailures({ ip, kind: 'password', since });
      if (byIp >= 30) throw new IdentityError('throttled', 900);
    }
    const byAccount = await this.countFailures({ email: emailN, kind: 'password', since });
    if (byAccount >= 5) throw new IdentityError('throttled', Math.min(900, 60 * 2 ** (byAccount - 5)));

    const user = await this.pdb.selectFrom('idn_users').select(['id', 'status', 'password_hash', 'locked_until', 'failed_logins', 'email'])
      .where('email_normalized', '=', emailN).executeTakeFirst();
    const lockedUntil = user?.locked_until ? parseInstant(user.locked_until) : null;
    const usable = user && user.status === 'active' && user.password_hash && !(lockedUntil && lockedUntil > new Date());
    const ok = usable ? await verifyPassword(password, user.password_hash) : (await burnVerification(password), false);

    if (!ok) {
      await this.recordAttempt({ email: emailN, ip, userId: user ? fromBin(user.id) : null, kind: 'password', succeeded: false, reason: usable ? 'wrong-password' : 'unusable' });
      if (user && usable) {
        const failed = Number(user.failed_logins) + 1;
        const patch: Record<string, unknown> = { failed_logins: failed };
        if (failed >= 100) patch.status = 'locked';                                   // until a password reset
        else if (byAccount + 1 >= 10) patch.locked_until = instant(new Date(Date.now() + WINDOW_MS)); // soft lock
        await this.pdb.updateTable('idn_users').set(patch).where('id', '=', user.id).execute();
        if (failed >= 100 || byAccount + 1 === 10) {
          await this.mailer.send({ to: user.email, kind: 'account-locked', subject: 'PAX: sign-in paused after failed attempts',
            text: 'Several failed sign-in attempts were made on your PAX account, so password sign-in is paused. If this was not you, reset your password.' });
        }
      }
      throw new IdentityError('invalid-credentials');
    }

    const userId = fromBin(user!.id);
    await this.recordAttempt({ email: emailN, ip, userId, kind: 'password', succeeded: true });
    const patch: Record<string, unknown> = { failed_logins: 0, locked_until: null, last_login_at: instant(new Date()) };
    if (needsRehash(user!.password_hash)) patch.password_hash = await hashPassword(password);
    await this.pdb.updateTable('idn_users').set(patch).where('id', '=', user!.id).execute();

    const mfa = await this.confirmedTotp(this.pdb, userId);
    const { token, sessionId } = await this.createSession(userId, { aal: 1, mfaPending: mfa !== undefined, tenantId: null }, client);
    return { token, sessionId, mfaRequired: mfa !== undefined };
  }

  private async countFailures(f: { email?: string; ip?: Buffer; userId?: string; kind: string; since: string }): Promise<number> {
    let q = this.pdb.selectFrom('idn_login_attempts').select((eb) => eb.fn.countAll().as('n'))
      .where('kind', '=', f.kind).where('succeeded', '=', 0).where('at', '>=', f.since);
    if (f.email) q = q.where('email_normalized', '=', f.email);
    if (f.ip) q = q.where('ip', '=', f.ip);
    if (f.userId) q = q.where('user_id', '=', toBin(f.userId));
    return Number((await q.executeTakeFirst())?.n ?? 0);
  }

  private async recordAttempt(a: { email?: string | null; ip: Buffer | null; userId: string | null; kind: string; succeeded: boolean; reason?: string }) {
    await this.pdb.insertInto('idn_login_attempts').values({
      id: toBin(uuidv7()), email_normalized: a.email ?? null, ip: a.ip, user_id: a.userId && toBin(a.userId),
      kind: a.kind, succeeded: a.succeeded, failure_reason: a.reason ?? null,
    }).execute();
  }

  /* ---------- sessions (3-4) ---------- */

  private async createSession(userId: string, s: { aal: number; mfaPending: boolean; tenantId: string | null; createdAt?: Date }, client: ClientInfo, trx?: Transaction<any>) {
    const token = randomToken(); const id = uuidv7(); const now = new Date();
    const created = s.createdAt ?? now;
    await (trx ?? this.pdb).insertInto('idn_sessions').values({
      id: toBin(id), session_hash: sha256(token), user_id: toBin(userId), active_tenant_id: s.tenantId && toBin(s.tenantId),
      aal: s.aal, mfa_pending: s.mfaPending, last_auth_at: instant(now), last_seen_at: instant(now),
      ip: ipBytes(client.ip), user_agent: client.userAgent?.slice(0, 300) ?? null,
      created_at: instant(created), expires_at: instant(new Date(created.getTime() + ABSOLUTE_MS)),
    }).execute();
    return { token, sessionId: id };
  }

  async resolve(token: string): Promise<ResolvedSession | null> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const row = await this.pdb.selectFrom('idn_sessions as s').innerJoin('idn_users as u', 'u.id', 's.user_id')
      .select(['s.id', 's.user_id', 's.active_tenant_id', 's.aal', 's.mfa_pending', 's.last_auth_at', 's.last_seen_at', 's.expires_at', 'u.status'])
      .where('s.session_hash', '=', sha256(token)).where('s.revoked_at', 'is', null).executeTakeFirst();
    if (!row) return null;
    const now = Date.now(); const lastSeen = parseInstant(row.last_seen_at).getTime();
    const reason = row.status !== 'active' ? 'user-inactive' : parseInstant(row.expires_at).getTime() <= now ? 'expired' : now - lastSeen > IDLE_MS ? 'idle' : null;
    if (reason) { await this.revoke(fromBin(row.id), reason); return null; }
    if (now - lastSeen > TOUCH_MS) await this.pdb.updateTable('idn_sessions').set({ last_seen_at: instant(new Date(now)) }).where('id', '=', row.id).execute();
    return {
      sessionId: fromBin(row.id), userId: fromBin(row.user_id), tenantId: row.active_tenant_id ? fromBin(row.active_tenant_id) : null,
      aal: Number(row.aal), mfaPending: Boolean(row.mfa_pending), lastAuthAt: parseInstant(row.last_auth_at),
    };
  }

  /* New id for the same session (sign-in step completed, step-up, tenant switch): the old token stops working */
  async rotate(sessionId: string, patch: { aal?: number; mfaPending?: boolean; reauthenticated?: boolean; tenantId?: string | null }, client: ClientInfo): Promise<string> {
    return this.pdb.transaction().execute(async (trx) => {
      const s = await trx.selectFrom('idn_sessions').select(['user_id', 'aal', 'mfa_pending', 'active_tenant_id', 'last_auth_at', 'created_at'])
        .where('id', '=', toBin(sessionId)).where('revoked_at', 'is', null).forUpdate().executeTakeFirstOrThrow();
      await trx.updateTable('idn_sessions').set({ revoked_at: instant(new Date()), revoke_reason: 'rotated' }).where('id', '=', toBin(sessionId)).execute();
      const { token, sessionId: newId } = await this.createSession(fromBin(s.user_id), {
        aal: patch.aal ?? Number(s.aal), mfaPending: patch.mfaPending ?? Boolean(s.mfa_pending),
        tenantId: patch.tenantId !== undefined ? patch.tenantId : s.active_tenant_id ? fromBin(s.active_tenant_id) : null,
        createdAt: parseInstant(s.created_at), // rotation never extends the absolute lifetime
      }, client, trx);
      if (!patch.reauthenticated) await trx.updateTable('idn_sessions').set({ last_auth_at: s.last_auth_at }).where('id', '=', toBin(newId)).execute();
      return token;
    });
  }

  async revoke(sessionId: string, reason: string): Promise<void> {
    await this.pdb.updateTable('idn_sessions').set({ revoked_at: instant(new Date()), revoke_reason: reason })
      .where('id', '=', toBin(sessionId)).where('revoked_at', 'is', null).execute();
  }

  async revokeAllFor(userId: string, reason: string, exceptSessionId?: string): Promise<void> {
    let q = this.pdb.updateTable('idn_sessions').set({ revoked_at: instant(new Date()), revoke_reason: reason })
      .where('user_id', '=', toBin(userId)).where('revoked_at', 'is', null);
    if (exceptSessionId) q = q.where('id', '!=', toBin(exceptSessionId));
    await q.execute();
  }

  async listSessions(userId: string, currentSessionId: string) {
    const rows = await this.pdb.selectFrom('idn_sessions').select(['id', 'created_at', 'last_seen_at', 'user_agent', 'aal'])
      .where('user_id', '=', toBin(userId)).where('revoked_at', 'is', null).orderBy('last_seen_at', 'desc').execute();
    return rows.map((r) => ({
      id: fromBin(r.id), createdAt: parseInstant(r.created_at).toISOString(), lastSeenAt: parseInstant(r.last_seen_at).toISOString(),
      userAgent: r.user_agent, aal: Number(r.aal), current: fromBin(r.id) === currentSessionId,
    }));
  }

  async revokeOwn(userId: string, sessionId: string): Promise<boolean> {
    const r = await this.pdb.updateTable('idn_sessions').set({ revoked_at: instant(new Date()), revoke_reason: 'user' })
      .where('id', '=', toBin(sessionId)).where('user_id', '=', toBin(userId)).where('revoked_at', 'is', null).executeTakeFirst();
    return Number(r.numUpdatedRows) > 0;
  }

  /* ---------- MFA (3-3) ---------- */

  private async confirmedTotp(db: Kysely<any>, userId: string) {
    return db.selectFrom('idn_mfa_methods').select(['id', 'secret_enc', 'last_used_step'])
      .where('user_id', '=', toBin(userId)).where('kind', '=', 'totp').where('confirmed_at', 'is not', null).where('disabled_at', 'is', null)
      .orderBy('confirmed_at', 'desc').executeTakeFirst();
  }

  private secretOf(methodId: Buffer, stored: Buffer): Buffer {
    return this.cipher.get().decrypt(stored, { tenantId: null, table: 'idn_mfa_methods', column: 'secret', recordId: fromBin(methodId) });
  }

  /* Second step of sign-in. Five wrong codes end the half-open session (sign in with the password again). */
  async completeMfa(session: { sessionId: string; userId: string }, code: string, client: ClientInfo): Promise<string> {
    const since = instant(new Date(Date.now() - 60 * 60_000));
    if (await this.countFailures({ userId: session.userId, kind: 'totp', since }) >= 10) throw new IdentityError('throttled', 3600);
    const m = await this.confirmedTotp(this.pdb, session.userId);
    if (!m) throw new IdentityError('invalid-code');
    const step = verifyTotp(this.secretOf(m.id, m.secret_enc), code, Date.now(), m.last_used_step === null ? null : Number(m.last_used_step));
    if (step === null) {
      await this.recordAttempt({ ip: ipBytes(client.ip), userId: session.userId, kind: 'totp', succeeded: false, reason: 'wrong-code' });
      const inSession = await this.countFailures({ userId: session.userId, kind: 'totp', since: instant(new Date(Date.now() - IDLE_MS)) });
      if (inSession >= 5) await this.revoke(session.sessionId, 'mfa-failures');
      throw new IdentityError('invalid-code');
    }
    const used = await this.pdb.updateTable('idn_mfa_methods').set({ last_used_step: step }).where('id', '=', m.id)
      .where((eb) => eb.or([eb('last_used_step', 'is', null), eb('last_used_step', '<', step)])).executeTakeFirst();
    if (Number(used.numUpdatedRows) === 0) throw new IdentityError('invalid-code'); // the same code was just used concurrently
    await this.recordAttempt({ ip: ipBytes(client.ip), userId: session.userId, kind: 'totp', succeeded: true });
    return this.rotate(session.sessionId, { aal: 2, mfaPending: false, reauthenticated: true }, client);
  }

  async completeMfaWithRecoveryCode(session: { sessionId: string; userId: string }, code: string, client: ClientInfo): Promise<string> {
    const hash = sha256(normalizeRecoveryCode(code));
    const r = await this.pdb.updateTable('idn_recovery_codes').set({ used_at: instant(new Date()) })
      .where('user_id', '=', toBin(session.userId)).where('code_hash', '=', hash).where('used_at', 'is', null).executeTakeFirst();
    if (Number(r.numUpdatedRows) !== 1) {
      await this.recordAttempt({ ip: ipBytes(client.ip), userId: session.userId, kind: 'recovery', succeeded: false, reason: 'wrong-code' });
      throw new IdentityError('invalid-code');
    }
    await this.recordAttempt({ ip: ipBytes(client.ip), userId: session.userId, kind: 'recovery', succeeded: true });
    return this.rotate(session.sessionId, { aal: 2, mfaPending: false, reauthenticated: true }, client);
  }

  /* Enrolment: a new unconfirmed secret, shown once as an otpauth URI */
  async startTotp(userId: string): Promise<{ otpauthUri: string; secret: string }> {
    const u = await this.pdb.selectFrom('idn_users').select('email').where('id', '=', toBin(userId)).executeTakeFirstOrThrow();
    const secret = newTotpSecret(); const id = uuidv7();
    const cipher = this.cipher.get();
    const enc = cipher.encrypt(secret, { tenantId: null, table: 'idn_mfa_methods', column: 'secret', recordId: id });
    await this.pdb.insertInto('idn_mfa_methods').values({ id: toBin(id), user_id: toBin(userId), kind: 'totp', secret_enc: enc, secret_key_id: cipher.keyIdOf(enc) }).execute();
    const uri = otpauthUri(secret, u.email);
    return { otpauthUri: uri, secret: new URL(uri).searchParams.get('secret')! };
  }

  /* Confirms the newest pending secret with a code; replaces any earlier method; returns 10 fresh recovery codes */
  async confirmTotp(session: { sessionId: string; userId: string }, code: string, client: ClientInfo): Promise<{ recoveryCodes: string[]; token: string }> {
    const pending = await this.pdb.selectFrom('idn_mfa_methods').select(['id', 'secret_enc'])
      .where('user_id', '=', toBin(session.userId)).where('confirmed_at', 'is', null).where('disabled_at', 'is', null)
      .orderBy('created_at', 'desc').executeTakeFirst();
    if (!pending) throw new IdentityError('invalid-code');
    const step = verifyTotp(this.secretOf(pending.id, pending.secret_enc), code, Date.now(), null);
    if (step === null) throw new IdentityError('invalid-code');
    const codes = newRecoveryCodes();
    await this.pdb.transaction().execute(async (trx) => {
      const now = instant(new Date());
      await trx.updateTable('idn_mfa_methods').set({ disabled_at: now }).where('user_id', '=', toBin(session.userId)).where('id', '!=', pending.id).where('disabled_at', 'is', null).execute();
      await trx.updateTable('idn_mfa_methods').set({ confirmed_at: now, last_used_step: step }).where('id', '=', pending.id).execute();
      const batch = await trx.selectFrom('idn_recovery_codes').select((eb) => eb.fn.max('batch_no').as('b')).where('user_id', '=', toBin(session.userId)).executeTakeFirst();
      await trx.updateTable('idn_recovery_codes').set({ used_at: now }).where('user_id', '=', toBin(session.userId)).where('used_at', 'is', null).execute();
      await trx.insertInto('idn_recovery_codes').values(codes.map((c) => ({
        id: toBin(uuidv7()), user_id: toBin(session.userId), code_hash: sha256(normalizeRecoveryCode(c)), batch_no: Number(batch?.b ?? 0) + 1,
      }))).execute();
    });
    const u = await this.profile(session.userId);
    await this.mailer.send({ to: u.email, kind: 'mfa-enabled', subject: 'PAX: two-step sign-in turned on', text: 'Two-step sign-in was turned on for your PAX account. If this was not you, contact your administrator.' });
    const token = await this.rotate(session.sessionId, { aal: 2, mfaPending: false, reauthenticated: true }, client);
    return { recoveryCodes: codes, token };
  }

  /* ---------- step-up and password change ---------- */

  async reauthenticate(session: { sessionId: string; userId: string }, password: string, code: string | undefined, client: ClientInfo): Promise<string> {
    const u = await this.pdb.selectFrom('idn_users').select(['password_hash']).where('id', '=', toBin(session.userId)).executeTakeFirstOrThrow();
    if (!u.password_hash || !(await verifyPassword(password, u.password_hash))) {
      await this.recordAttempt({ ip: ipBytes(client.ip), userId: session.userId, kind: 'password', succeeded: false, reason: 'step-up' });
      throw new IdentityError('invalid-credentials');
    }
    const m = await this.confirmedTotp(this.pdb, session.userId);
    if (m) {
      const step = code ? verifyTotp(this.secretOf(m.id, m.secret_enc), code, Date.now(), m.last_used_step === null ? null : Number(m.last_used_step)) : null;
      if (step === null) throw new IdentityError(code ? 'invalid-code' : 'mfa-required');
      await this.pdb.updateTable('idn_mfa_methods').set({ last_used_step: step }).where('id', '=', m.id).execute();
    }
    return this.rotate(session.sessionId, { reauthenticated: true }, client);
  }

  async changePassword(session: { sessionId: string; userId: string }, newPassword: string): Promise<void> {
    const u = await this.pdb.selectFrom('idn_users').select(['email', 'display_name']).where('id', '=', toBin(session.userId)).executeTakeFirstOrThrow();
    const issues = checkPolicy(newPassword, [u.email.split('@')[0] ?? '', u.display_name]);
    if (issues.length) throw new IdentityError('password-policy', undefined, issues);
    await this.pdb.updateTable('idn_users').set({ password_hash: await hashPassword(newPassword), password_changed_at: instant(new Date()) })
      .where('id', '=', toBin(session.userId)).execute();
    await this.revokeAllFor(session.userId, 'password-changed', session.sessionId);
    await this.mailer.send({ to: u.email, kind: 'password-changed', subject: 'PAX: your password was changed', text: 'Your PAX password was changed and your other sessions were signed out. If this was not you, reset your password now.' });
  }

  /* ---------- password reset (3-6): same answer whether or not the account exists ---------- */

  async requestPasswordReset(email: string, client: ClientInfo, linkBase: string): Promise<void> {
    const emailN = normalizeEmail(email); const ip = ipBytes(client.ip); const since = instant(new Date(Date.now() - 60 * 60_000));
    const byEmail = await this.countAttempts({ email: emailN, kind: 'reset_request', since });
    const byIp = ip ? await this.countAttempts({ ip, kind: 'reset_request', since }) : 0;
    await this.recordAttempt({ email: emailN, ip, userId: null, kind: 'reset_request', succeeded: true });
    if (byEmail >= 3 || byIp >= 3) return; // silently: the answer stays the same
    const user = await this.pdb.selectFrom('idn_users').select(['id', 'email', 'status']).where('email_normalized', '=', emailN).executeTakeFirst();
    if (!user || user.status === 'disabled') return;
    const token = randomToken();
    await this.pdb.transaction().execute(async (trx) => {
      await trx.updateTable('idn_one_time_tokens').set({ used_at: instant(new Date()) })
        .where('user_id', '=', user.id).where('purpose', '=', 'password_reset').where('used_at', 'is', null).execute();
      await trx.insertInto('idn_one_time_tokens').values({
        id: toBin(uuidv7()), user_id: user.id, purpose: 'password_reset', token_hash: sha256(token), email: user.email,
        expires_at: instant(new Date(Date.now() + RESET_TTL_MS)),
      }).execute();
    });
    await this.mailer.send({ to: user.email, kind: 'password-reset', subject: 'PAX: reset your password',
      text: `Use this link within 30 minutes to choose a new password: ${linkBase}${token}\nIf you did not ask for this, ignore this message.` });
  }

  /* Company administrator set up from the Owner Console (PHASE4_PLAN 4.2). Step 1: an account if none exists (a long
     random password nobody sees). An existing account is reused as it is. */
  async ensureAdminAccount(email: string, displayName: string): Promise<{ userId: string; created: boolean }> {
    const found = await this.pdb.selectFrom('idn_users').select(['id']).where('email_normalized', '=', normalizeEmail(email)).executeTakeFirst();
    if (found) return { userId: fromBin(found.id), created: false };
    return { userId: await this.createUser(email, displayName, `${randomToken(24)}-${randomToken(24)}`, { verified: true }), created: true };
  }

  /* Step 2, once the company is ready: a new administrator receives a welcome e-mail with a link to choose the password
     (72 hours); an existing account receives a short notice instead */
  async sendAdminWelcome(userId: string, created: boolean, linkBase: string, companyName: string): Promise<void> {
    const u = await this.pdb.selectFrom('idn_users').select(['email']).where('id', '=', toBin(userId)).executeTakeFirstOrThrow();
    const company = companyName.replace(/[\r\n]+/g, ' ').slice(0, 200);
    if (!created) {
      await this.mailer.send({ to: u.email, kind: 'company-added', subject: 'PAX: you are the administrator of a new company',
        text: `You are now an administrator of ${company} on PAX. Sign in as usual and choose the company.` });
      return;
    }
    const token = randomToken();
    await this.pdb.updateTable('idn_one_time_tokens').set({ used_at: instant(new Date()) }).where('user_id', '=', toBin(userId)).where('purpose', '=', 'password_reset').where('used_at', 'is', null).execute();
    await this.pdb.insertInto('idn_one_time_tokens').values({
      id: toBin(uuidv7()), user_id: toBin(userId), purpose: 'password_reset', token_hash: sha256(token), email: u.email,
      expires_at: instant(new Date(Date.now() + SETUP_TTL_MS)),
    }).execute();
    await this.mailer.send({ to: u.email, kind: 'account-setup', subject: 'PAX: your company account is ready',
      text: `An administrator account was created for you in ${company} on PAX.\nChoose your password within 3 days: ${linkBase}${token}\nThen sign in and turn on two-step sign-in (required for administrators).` });
  }

  private async countAttempts(f: { email?: string; ip?: Buffer; kind: string; since: string }): Promise<number> {
    let q = this.pdb.selectFrom('idn_login_attempts').select((eb) => eb.fn.countAll().as('n')).where('kind', '=', f.kind).where('at', '>=', f.since);
    if (f.email) q = q.where('email_normalized', '=', f.email);
    if (f.ip) q = q.where('ip', '=', f.ip);
    return Number((await q.executeTakeFirst())?.n ?? 0);
  }

  /* MFA is never bypassed by a reset: an account with a second factor needs a current code (or a recovery code) */
  async redeemPasswordReset(token: string, newPassword: string, secondFactor: { totp?: string; recoveryCode?: string }): Promise<void> {
    const row = await this.pdb.selectFrom('idn_one_time_tokens as t').innerJoin('idn_users as u', 'u.id', 't.user_id')
      .select(['t.id', 't.user_id', 't.expires_at', 'u.email', 'u.display_name', 'u.status'])
      .where('t.token_hash', '=', sha256(token)).where('t.purpose', '=', 'password_reset').where('t.used_at', 'is', null).executeTakeFirst();
    if (!row || parseInstant(row.expires_at) <= new Date() || row.status === 'disabled') throw new IdentityError('invalid-or-expired-token');
    const userId = fromBin(row.user_id);
    const issues = checkPolicy(newPassword, [row.email.split('@')[0] ?? '', row.display_name]);
    if (issues.length) throw new IdentityError('password-policy', undefined, issues);

    const m = await this.confirmedTotp(this.pdb, userId);
    let step: number | null = null;
    if (m) {
      /* internal audit L-03: every wrong code is counted against the user; the fifth burns the token (a new reset e-mail
         is needed), so the six digits cannot be guessed within the token's life */
      const since = instant(new Date(Date.now() - 60 * 60_000));
      if (await this.countFailures({ userId, kind: 'totp', since }) >= 5) {
        await this.pdb.updateTable('idn_one_time_tokens').set({ used_at: instant(new Date()) }).where('id', '=', row.id).where('used_at', 'is', null).execute();
        throw new IdentityError('invalid-or-expired-token');
      }
      if (secondFactor.totp) step = verifyTotp(this.secretOf(m.id, m.secret_enc), secondFactor.totp, Date.now(), m.last_used_step === null ? null : Number(m.last_used_step));
      const recoveryOk = !step && secondFactor.recoveryCode ? await this.useRecoveryCode(userId, secondFactor.recoveryCode) : false;
      if (step === null && !recoveryOk) {
        if (secondFactor.totp || secondFactor.recoveryCode) {
          await this.recordAttempt({ ip: null, userId, kind: 'totp', succeeded: false, reason: 'reset-wrong-code' });
          if (await this.countFailures({ userId, kind: 'totp', since }) >= 5) await this.pdb.updateTable('idn_one_time_tokens').set({ used_at: instant(new Date()) }).where('id', '=', row.id).where('used_at', 'is', null).execute();
        }
        throw new IdentityError(secondFactor.totp || secondFactor.recoveryCode ? 'invalid-code' : 'mfa-required');
      }
    }
    const hash = await hashPassword(newPassword);
    await this.pdb.transaction().execute(async (trx) => {
      const used = await trx.updateTable('idn_one_time_tokens').set({ used_at: instant(new Date()) }).where('id', '=', row.id).where('used_at', 'is', null).executeTakeFirst();
      if (Number(used.numUpdatedRows) !== 1) throw new IdentityError('invalid-or-expired-token');
      if (m && step !== null) await trx.updateTable('idn_mfa_methods').set({ last_used_step: step }).where('id', '=', m.id).execute();
      await trx.updateTable('idn_users').set({
        password_hash: hash, password_changed_at: instant(new Date()), failed_logins: 0, locked_until: null,
        status: row.status === 'locked' ? 'active' : row.status,
      }).where('id', '=', row.user_id).execute();
      await trx.updateTable('idn_one_time_tokens').set({ used_at: instant(new Date()) }).where('user_id', '=', row.user_id).where('used_at', 'is', null).execute();
    });
    await this.revokeAllFor(userId, 'password-reset');
    await this.mailer.send({ to: row.email, kind: 'password-changed', subject: 'PAX: your password was reset', text: 'Your PAX password was reset and every session was signed out. If this was not you, contact your administrator.' });
  }

  private async useRecoveryCode(userId: string, code: string): Promise<boolean> {
    const r = await this.pdb.updateTable('idn_recovery_codes').set({ used_at: instant(new Date()) })
      .where('user_id', '=', toBin(userId)).where('code_hash', '=', sha256(normalizeRecoveryCode(code))).where('used_at', 'is', null).executeTakeFirst();
    return Number(r.numUpdatedRows) === 1;
  }

  /* ---------- invitations (3-6). Creating them needs company-core permissions; acceptance needs memberships (3.4). ---------- */

  async createInvitation(tenantId: string, email: string, roleKeys: string[], invitedBy: string | null, linkBase: string): Promise<string> {
    const token = randomToken(); const id = uuidv7();
    await this.pdb.insertInto('idn_invitations').values({
      id: toBin(id), tenant_id: toBin(tenantId), email_normalized: normalizeEmail(email), token_hash: sha256(token),
      initial_role_keys: JSON.stringify(roleKeys), invited_by: invitedBy && toBin(invitedBy), expires_at: instant(new Date(Date.now() + INVITE_TTL_MS)),
    }).execute();
    await this.mailer.send({ to: email.trim(), kind: 'invitation', subject: 'PAX: you have been invited',
      text: `You have been invited to a company on PAX. Accept within 7 days: ${linkBase}${token}` });
    return id;
  }

  async revokeInvitation(tenantId: string, invitationId: string): Promise<boolean> {
    const r = await this.pdb.updateTable('idn_invitations').set({ revoked_at: instant(new Date()) })
      .where('id', '=', toBin(invitationId)).where('tenant_id', '=', toBin(tenantId)).where('accepted_at', 'is', null).where('revoked_at', 'is', null).executeTakeFirst();
    return Number(r.numUpdatedRows) === 1;
  }

  /* Bound to the tenant and the invited e-mail. An existing identity must be the signed-in user; a new one sets a password. */
  async acceptInvitation(token: string, input: { signedInUserId?: string; displayName?: string; password?: string }): Promise<{ userId: string; tenantId: string }> {
    if (!this.memberships) throw new IdentityError('not-available');
    const inv = await this.pdb.selectFrom('idn_invitations').select(['id', 'tenant_id', 'email_normalized', 'initial_role_keys', 'expires_at'])
      .where('token_hash', '=', sha256(token)).where('accepted_at', 'is', null).where('revoked_at', 'is', null).executeTakeFirst();
    if (!inv || parseInstant(inv.expires_at) <= new Date()) throw new IdentityError('invalid-or-expired-token');
    const existing = await this.pdb.selectFrom('idn_users').select(['id']).where('email_normalized', '=', inv.email_normalized).executeTakeFirst();
    let userId: string;
    if (existing) {
      userId = fromBin(existing.id);
      if (input.signedInUserId !== userId) throw new IdentityError('invalid-credentials');
    } else {
      if (!input.password || !input.displayName) throw new IdentityError('password-policy', undefined, ['too-short']);
      userId = await this.createUser(inv.email_normalized, input.displayName, input.password, { verified: true });
    }
    const roles = (typeof inv.initial_role_keys === 'string' ? JSON.parse(inv.initial_role_keys) : inv.initial_role_keys) as string[];
    await this.memberships.activate(fromBin(inv.tenant_id), userId, roles);
    await this.pdb.updateTable('idn_invitations').set({ accepted_at: instant(new Date()), accepted_user_id: toBin(userId) }).where('id', '=', inv.id).execute();
    return { userId, tenantId: fromBin(inv.tenant_id) };
  }

  /* ---------- console health (aggregate counts only: no e-mail, IP, name or user id leaves this method) ---------- */

  async securityStats(now = new Date()): Promise<SecurityStats> {
    const db = this.pdb;
    const at = instant(now);
    const ago = (d: number) => instant(new Date(now.getTime() - d * 86_400_000));
    const users = await db.selectFrom('idn_users').select(['status', (eb) => eb.fn.countAll<string>().as('n')]).groupBy('status').execute();
    const lockedNow = await db.selectFrom('idn_users').select((eb) => eb.fn.countAll<string>().as('n')).where('locked_until', '>', at).executeTakeFirst();
    const withMfa = await db.selectFrom('idn_users as u').innerJoin('idn_mfa_methods as m', 'm.user_id', 'u.id')
      .select((eb) => eb.fn.count<string>('u.id').distinct().as('n'))
      .where('u.status', '=', 'active').where('m.confirmed_at', 'is not', null).where('m.disabled_at', 'is', null).executeTakeFirst();
    const sessions = await db.selectFrom('idn_sessions').select(['aal', (eb) => eb.fn.countAll<string>().as('n')])
      .where('revoked_at', 'is', null).where('expires_at', '>', at).groupBy('aal').execute();
    const attempts = await db.selectFrom('idn_login_attempts').select(['kind', 'succeeded', (eb) => eb.fn.countAll<string>().as('n')])
      .where('at', '>=', ago(7)).groupBy(['kind', 'succeeded']).execute();
    const reasons = await db.selectFrom('idn_login_attempts').select(['failure_reason', (eb) => eb.fn.countAll<string>().as('n')])
      .where('at', '>=', ago(7)).where('succeeded', '=', false).groupBy('failure_reason').execute();
    const daily = await db.selectFrom('idn_login_attempts')
      .select([(eb) => eb.fn<string>('DATE', ['at']).as('day'), 'succeeded', (eb) => eb.fn.countAll<string>().as('n')])
      .where('at', '>=', ago(13)).where('kind', 'in', ['password', 'totp', 'recovery']).groupBy([(eb) => eb.fn('DATE', ['at']), 'succeeded']).execute();
    /* sources that failed five times or more in a day: a count, never the addresses */
    const noisy = await db.selectFrom((qb) => qb.selectFrom('idn_login_attempts').select('ip').where('at', '>=', ago(1)).where('succeeded', '=', false)
      .where('ip', 'is not', null).groupBy('ip').having((eb) => eb.fn.countAll(), '>=', 5).as('x')).select((eb) => eb.fn.countAll<string>().as('n')).executeTakeFirst();
    const days: { day: string; ok: number; failed: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
      const of = (ok: boolean) => Number(daily.find((r) => String(r.day).slice(0, 10) === d && Boolean(Number(r.succeeded)) === ok)?.n ?? 0);
      days.push({ day: d, ok: of(true), failed: of(false) });
    }
    const usersBy = Object.fromEntries(users.map((r) => [r.status, Number(r.n)]));
    return {
      users: usersBy, lockedNow: Number(lockedNow?.n ?? 0), activeWithMfa: Number(withMfa?.n ?? 0),
      sessions: { total: sessions.reduce((a, r) => a + Number(r.n), 0), mfa: sessions.filter((r) => Number(r.aal) >= 2).reduce((a, r) => a + Number(r.n), 0) },
      attempts7d: attempts.map((r) => ({ kind: r.kind, succeeded: Boolean(Number(r.succeeded)), count: Number(r.n) })),
      failureReasons7d: reasons.map((r) => ({ reason: r.failure_reason ?? 'other', count: Number(r.n) })),
      noisySources24h: Number(noisy?.n ?? 0), daily: days,
    };
  }
}

export interface SecurityStats {
  users: Record<string, number>; lockedNow: number; activeWithMfa: number; sessions: { total: number; mfa: number };
  attempts7d: { kind: string; succeeded: boolean; count: number }[]; failureReasons7d: { reason: string; count: number }[];
  noisySources24h: number; daily: { day: string; ok: number; failed: number }[];
}
