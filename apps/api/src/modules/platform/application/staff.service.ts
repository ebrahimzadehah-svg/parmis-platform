/* Platform staff of the Owner Console (PHASE4_PLAN 4.1; DATA_MODEL A-11; SECURITY_ARCHITECTURE 3). Separate from customer
   identities: own accounts, sessions and cookie (the console runs on its own host). Rules stricter than for customers:
   - the second factor (TOTP) is mandatory: a session stays mfaPending until the code is given, and an account without a
     confirmed second factor must enrol one before anything else; there is no way around it
   - sessions: 30 minutes idle, 8 hours absolute; a new session id at every step (fixation)
   - throttling by account and by address; every sign-in step is written to plat_staff_events
   - accounts are created by a command on the host (first owner) or later by an owner in the console; a one-time setup
     link (24 h) lets the person choose a password; nobody else ever sees it. */
import { Injectable } from '@nestjs/common';
import { Inject } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { FieldCipher, randomToken, sha256 } from '../../../kernel/crypto';
import { Database } from '../../../kernel/db';
import { ipBytes } from '../../../kernel/auth/ip';
import { burnVerification, checkPolicy, hashPassword, verifyPassword, type PolicyIssue } from '../../../kernel/auth/passwords';
import { newTotpSecret, otpauthUri, verifyTotp } from '../../../kernel/auth/totp';
import type { ResolvedSession, SessionResolver } from '../../../kernel/tokens';

export const STAFF_IDLE_MS = 30 * 60_000;
export const STAFF_ABSOLUTE_MS = 8 * 60 * 60_000;
const SETUP_TTL_MS = 24 * 60 * 60_000;
const WINDOW_MS = 15 * 60_000;
const TOUCH_MS = 60_000;
export type StaffRole = 'owner' | 'operator' | 'viewer';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const parseInstant = (v: string | Date): Date => (v instanceof Date ? v : new Date(`${v.replace(' ', 'T')}Z`));
const normalizeEmail = (e: string) => e.normalize('NFC').trim().toLowerCase();

export class StaffError extends Error {
  constructor(readonly code: 'invalid-credentials' | 'throttled' | 'invalid-code' | 'password-policy' | 'invalid-or-expired-token' | 'conflict' | 'not-allowed', readonly retryAfterS?: number, readonly issues?: PolicyIssue[]) {
    super(code);
  }
}

export interface StaffClient { ip?: string; userAgent?: string }

/* Keys are read on first use (the app boots without them; the second factor then fails closed) */
let cipher: FieldCipher | undefined;
const fieldCipher = () => (cipher ??= FieldCipher.fromEnv());

@Injectable()
export class StaffService implements SessionResolver {
  constructor(@Inject(Database) private readonly database: Database) {}
  private get db(): Kysely<any> { return this.database.platform(); }

  private async event(kind: string, succeeded: boolean, o: { staffId?: string | null; email?: string; client?: StaffClient; detail?: unknown } = {}) {
    await this.db.insertInto('plat_staff_events').values({
      id: toBin(uuidv7()), staff_id: o.staffId ? toBin(o.staffId) : null, email_normalized: o.email ?? null, kind, succeeded,
      detail: o.detail === undefined ? null : JSON.stringify(o.detail), ip: ipBytes(o.client?.ip),
    }).execute();
  }

  private async failures(f: { email?: string; ip?: Buffer | null; kind: string }): Promise<number> {
    let q = this.db.selectFrom('plat_staff_events').select((eb) => eb.fn.countAll().as('n'))
      .where('kind', '=', f.kind).where('succeeded', '=', false).where('at', '>=', instant(new Date(Date.now() - WINDOW_MS)));
    if (f.email) q = q.where('email_normalized', '=', f.email);
    if (f.ip) q = q.where('ip', '=', f.ip);
    return Number((await q.executeTakeFirst())?.n ?? 0);
  }

  /* ---------- accounts ---------- */

  /* A new staff account without a password; returns a one-time setup token (24 h) for the person to choose one */
  async createStaff(email: string, displayName: string, role: StaffRole, byStaffId: string | null): Promise<{ staffId: string; setupToken: string }> {
    const emailN = normalizeEmail(email);
    if (await this.db.selectFrom('plat_staff_users').select('id').where('email_normalized', '=', emailN).executeTakeFirst()) throw new StaffError('conflict');
    const staffId = uuidv7();
    await this.db.insertInto('plat_staff_users').values({ id: toBin(staffId), email: email.trim(), email_normalized: emailN, display_name: displayName, role }).execute();
    await this.event('staff-created', true, { staffId: byStaffId, email: emailN, detail: { staffId, role } });
    return { staffId, setupToken: await this.issueSetup(staffId) };
  }

  /* A fresh setup link (forgotten password or lost authenticator: the owner reissues; earlier links stop working) */
  async issueSetup(staffId: string): Promise<string> {
    const token = randomToken();
    await this.db.updateTable('plat_staff_tokens').set({ used_at: instant(new Date()) }).where('staff_id', '=', toBin(staffId)).where('used_at', 'is', null).execute();
    await this.db.insertInto('plat_staff_tokens').values({
      id: toBin(uuidv7()), staff_id: toBin(staffId), purpose: 'setup', token_hash: sha256(token), expires_at: instant(new Date(Date.now() + SETUP_TTL_MS)),
    }).execute();
    return token;
  }

  async staffIdByEmail(email: string): Promise<string | null> {
    const r = await this.db.selectFrom('plat_staff_users').select('id').where('email_normalized', '=', normalizeEmail(email)).executeTakeFirst();
    return r ? fromBin(r.id) : null;
  }

  /* Redeeming a setup link: sets the password, removes any second factor (a new one is enrolled at the next sign-in)
     and ends every session of the account */
  async redeemSetup(token: string, password: string, client: StaffClient): Promise<void> {
    const t = await this.db.selectFrom('plat_staff_tokens as t').innerJoin('plat_staff_users as u', 'u.id', 't.staff_id')
      .select(['t.id', 't.staff_id', 't.expires_at', 'u.email_normalized', 'u.display_name', 'u.status'])
      .where('t.token_hash', '=', sha256(token)).where('t.used_at', 'is', null).executeTakeFirst();
    if (!t || parseInstant(t.expires_at) <= new Date() || t.status !== 'active') throw new StaffError('invalid-or-expired-token');
    /* the same policy as for customers (at least 15 characters), although staff always have a second factor */
    const issues = checkPolicy(password, [t.email_normalized.split('@')[0] ?? '', t.display_name]);
    if (issues.length) throw new StaffError('password-policy', undefined, issues);
    const hash = await hashPassword(password);
    const staffId = fromBin(t.staff_id); const now = instant(new Date());
    await this.db.transaction().execute(async (trx) => {
      const used = await trx.updateTable('plat_staff_tokens').set({ used_at: now }).where('id', '=', t.id).where('used_at', 'is', null).executeTakeFirst();
      if (Number(used.numUpdatedRows) !== 1) throw new StaffError('invalid-or-expired-token');
      await trx.updateTable('plat_staff_users').set({ password_hash: hash, password_changed_at: now, locked_until: null, updated_at: now }).where('id', '=', t.staff_id).execute();
      await trx.updateTable('plat_staff_mfa').set({ disabled_at: now }).where('staff_id', '=', t.staff_id).where('disabled_at', 'is', null).execute();
      await trx.updateTable('plat_staff_sessions').set({ revoked_at: now }).where('staff_id', '=', t.staff_id).where('revoked_at', 'is', null).execute();
    });
    await this.event('setup-redeemed', true, { staffId, email: t.email_normalized, client });
  }

  /* ---------- sign-in ---------- */

  async signIn(email: string, password: string, client: StaffClient): Promise<{ token: string; enrolRequired: boolean }> {
    const emailN = normalizeEmail(email); const ip = ipBytes(client.ip);
    if (ip && (await this.failures({ ip, kind: 'password' })) >= 20) throw new StaffError('throttled', 900);
    const byAccount = await this.failures({ email: emailN, kind: 'password' });
    if (byAccount >= 5) throw new StaffError('throttled', Math.min(900, 60 * 2 ** (byAccount - 5)));
    const u = await this.db.selectFrom('plat_staff_users').select(['id', 'status', 'password_hash']).where('email_normalized', '=', emailN).executeTakeFirst();
    const ok = u && u.status === 'active' && u.password_hash ? await verifyPassword(password, u.password_hash) : (await burnVerification(password), false);
    if (!ok || !u) { await this.event('password', false, { email: emailN, client, staffId: u ? fromBin(u.id) : null }); throw new StaffError('invalid-credentials'); }
    const staffId = fromBin(u.id);
    await this.event('password', true, { email: emailN, client, staffId });
    return { token: await this.createSession(staffId, client), enrolRequired: !(await this.confirmedMfa(staffId)) };
  }

  private async createSession(staffId: string, client: StaffClient, o: { aal?: number; mfaPending?: boolean; createdAt?: Date } = {}): Promise<string> {
    const token = randomToken(); const now = new Date();
    await this.db.insertInto('plat_staff_sessions').values({
      id: toBin(uuidv7()), staff_id: toBin(staffId), token_hash: sha256(token), aal: o.aal ?? 1, mfa_pending: o.mfaPending ?? true,
      created_at: instant(o.createdAt ?? now), last_seen_at: instant(now), last_auth_at: instant(now), user_agent: client.userAgent?.slice(0, 300) ?? null,
    }).execute();
    return token;
  }

  /* SessionResolver of the console build. Sessions without the second factor stay mfaPending, whatever happens. */
  async resolve(token: string): Promise<ResolvedSession | null> {
    if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const r = await this.db.selectFrom('plat_staff_sessions as s').innerJoin('plat_staff_users as u', 'u.id', 's.staff_id')
      .select(['s.id', 's.staff_id', 's.aal', 's.mfa_pending', 's.created_at', 's.last_seen_at', 's.last_auth_at', 'u.status'])
      .where('s.token_hash', '=', sha256(token)).where('s.revoked_at', 'is', null).executeTakeFirst();
    if (!r) return null;
    const now = Date.now();
    if (r.status !== 'active' || now - parseInstant(r.created_at).getTime() > STAFF_ABSOLUTE_MS || now - parseInstant(r.last_seen_at).getTime() > STAFF_IDLE_MS) {
      await this.db.updateTable('plat_staff_sessions').set({ revoked_at: instant(new Date()) }).where('id', '=', r.id).execute();
      return null;
    }
    if (now - parseInstant(r.last_seen_at).getTime() > TOUCH_MS) await this.db.updateTable('plat_staff_sessions').set({ last_seen_at: instant(new Date(now)) }).where('id', '=', r.id).execute();
    const aal = Number(r.aal);
    return { sessionId: fromBin(r.id), userId: fromBin(r.staff_id), tenantId: null, aal, mfaPending: Boolean(r.mfa_pending) || aal < 2, lastAuthAt: parseInstant(r.last_auth_at) };
  }

  /* New session id for the same sign-in, then the old token stops working */
  private async rotate(sessionId: string, patch: { aal: number; mfaPending: boolean }, client: StaffClient): Promise<string> {
    return this.db.transaction().execute(async (trx) => {
      const s = await trx.selectFrom('plat_staff_sessions').select(['staff_id', 'created_at']).where('id', '=', toBin(sessionId)).where('revoked_at', 'is', null).forUpdate().executeTakeFirst();
      if (!s) throw new StaffError('invalid-credentials');
      await trx.updateTable('plat_staff_sessions').set({ revoked_at: instant(new Date()) }).where('id', '=', toBin(sessionId)).execute();
      const token = randomToken(); const now = new Date();
      await trx.insertInto('plat_staff_sessions').values({
        id: toBin(uuidv7()), staff_id: s.staff_id, token_hash: sha256(token), aal: patch.aal, mfa_pending: patch.mfaPending,
        created_at: s.created_at, last_seen_at: instant(now), last_auth_at: instant(now), user_agent: client.userAgent?.slice(0, 300) ?? null,
      }).execute();
      return token;
    });
  }

  async signOut(sessionId: string): Promise<void> {
    await this.db.updateTable('plat_staff_sessions').set({ revoked_at: instant(new Date()) }).where('id', '=', toBin(sessionId)).where('revoked_at', 'is', null).execute();
  }

  /* ---------- second factor ---------- */

  private async confirmedMfa(staffId: string) {
    return this.db.selectFrom('plat_staff_mfa').select(['id', 'secret_enc', 'last_used_step']).where('staff_id', '=', toBin(staffId))
      .where('confirmed_at', 'is not', null).where('disabled_at', 'is', null).executeTakeFirst();
  }
  private secretOf(id: Buffer, enc: Buffer): Buffer {
    return fieldCipher().decrypt(enc, { tenantId: null, table: 'plat_staff_mfa', column: 'secret', recordId: fromBin(id) });
  }

  /* Enrolment is possible only while the account has no confirmed second factor (a lost one is reset by a setup link) */
  async startEnrolment(staffId: string): Promise<{ otpauthUri: string; secret: string }> {
    if (await this.confirmedMfa(staffId)) throw new StaffError('not-allowed');
    const u = await this.db.selectFrom('plat_staff_users').select('email').where('id', '=', toBin(staffId)).executeTakeFirstOrThrow();
    const secret = newTotpSecret(); const id = uuidv7(); const c = fieldCipher();
    const enc = c.encrypt(secret, { tenantId: null, table: 'plat_staff_mfa', column: 'secret', recordId: id });
    await this.db.insertInto('plat_staff_mfa').values({ id: toBin(id), staff_id: toBin(staffId), secret_enc: enc, secret_key_id: c.keyIdOf(enc) }).execute();
    const uri = otpauthUri(secret, u.email, 'PAX Console');
    return { otpauthUri: uri, secret: new URL(uri).searchParams.get('secret')! };
  }

  async confirmEnrolment(session: { sessionId: string; userId: string }, code: string, client: StaffClient): Promise<string> {
    if (await this.confirmedMfa(session.userId)) throw new StaffError('not-allowed');
    const pending = await this.db.selectFrom('plat_staff_mfa').select(['id', 'secret_enc']).where('staff_id', '=', toBin(session.userId))
      .where('confirmed_at', 'is', null).where('disabled_at', 'is', null).orderBy('created_at', 'desc').executeTakeFirst();
    const step = pending ? verifyTotp(this.secretOf(pending.id, pending.secret_enc), code, Date.now(), null) : null;
    if (!pending || step === null) { await this.event('totp-enrol', false, { staffId: session.userId, client }); throw new StaffError('invalid-code'); }
    const now = instant(new Date());
    await this.db.updateTable('plat_staff_mfa').set({ disabled_at: now }).where('staff_id', '=', toBin(session.userId)).where('id', '!=', pending.id).where('disabled_at', 'is', null).execute();
    await this.db.updateTable('plat_staff_mfa').set({ confirmed_at: now, last_used_step: step }).where('id', '=', pending.id).execute();
    await this.event('totp-enrol', true, { staffId: session.userId, client });
    return this.rotate(session.sessionId, { aal: 2, mfaPending: false }, client);
  }

  async verifySecondFactor(session: { sessionId: string; userId: string }, code: string, client: StaffClient): Promise<string> {
    if ((await this.failures({ email: undefined, kind: `totp:${session.userId}` })) >= 5) { await this.signOut(session.sessionId); throw new StaffError('throttled', 900); }
    const m = await this.confirmedMfa(session.userId);
    const step = m ? verifyTotp(this.secretOf(m.id, m.secret_enc), code, Date.now(), m.last_used_step === null ? null : Number(m.last_used_step)) : null;
    if (!m || step === null) { await this.event(`totp:${session.userId}`, false, { staffId: session.userId, client }); throw new StaffError('invalid-code'); }
    const r = await this.db.updateTable('plat_staff_mfa').set({ last_used_step: step }).where('id', '=', m.id)
      .where((eb) => eb.or([eb('last_used_step', 'is', null), eb('last_used_step', '<', step)])).executeTakeFirst();
    if (Number(r.numUpdatedRows) !== 1) throw new StaffError('invalid-code'); // replay
    await this.event('totp', true, { staffId: session.userId, client });
    return this.rotate(session.sessionId, { aal: 2, mfaPending: false }, client);
  }

  /* Console actions in the staff event log (who, what, on which company; never customer data) */
  async record(staffId: string, kind: string, detail: unknown): Promise<void> { await this.event(kind, true, { staffId, detail }); }

  /* ---------- staff administration (owner) ---------- */

  async list() {
    const rows = await this.db.selectFrom('plat_staff_users').select(['id', 'email', 'display_name', 'role', 'status', 'created_at']).orderBy('created_at').execute();
    const mfa = await this.db.selectFrom('plat_staff_mfa').select('staff_id').where('confirmed_at', 'is not', null).where('disabled_at', 'is', null).execute();
    const last = await this.db.selectFrom('plat_staff_events').select(['staff_id', (eb) => eb.fn.max('at').as('at')]).where('kind', 'in', ['totp', 'totp-enrol']).where('succeeded', '=', true).groupBy('staff_id').execute();
    const enrolled = new Set(mfa.map((m) => fromBin(m.staff_id)));
    const lastOf = new Map(last.filter((l) => l.staff_id).map((l) => [fromBin(l.staff_id as Buffer), l.at]));
    return rows.map((r) => ({
      id: fromBin(r.id), email: r.email, displayName: r.display_name, role: r.role as StaffRole, status: r.status as 'active' | 'disabled',
      mfaEnrolled: enrolled.has(fromBin(r.id)), createdAt: r.created_at, lastSignInAt: lastOf.get(fromBin(r.id)) ?? null,
    }));
  }

  /* The last active owner can neither lose the role nor be disabled: the console must never lock itself out */
  async update(staffId: string, patch: { role?: StaffRole; status?: 'active' | 'disabled' }, byStaffId: string): Promise<void> {
    const u = await this.db.selectFrom('plat_staff_users').select(['role', 'status']).where('id', '=', toBin(staffId)).executeTakeFirst();
    if (!u) throw new StaffError('not-allowed');
    const losesOwner = u.role === 'owner' && u.status === 'active' && ((patch.role && patch.role !== 'owner') || patch.status === 'disabled');
    if (losesOwner) {
      const owners = await this.db.selectFrom('plat_staff_users').select((eb) => eb.fn.countAll().as('n')).where('role', '=', 'owner').where('status', '=', 'active').executeTakeFirst();
      if (Number(owners?.n ?? 0) <= 1) throw new StaffError('not-allowed');
    }
    if (patch.status === 'disabled' && staffId === byStaffId) throw new StaffError('not-allowed');
    const now = instant(new Date());
    await this.db.updateTable('plat_staff_users').set({ ...(patch.role ? { role: patch.role } : {}), ...(patch.status ? { status: patch.status } : {}), updated_at: now }).where('id', '=', toBin(staffId)).execute();
    if (patch.status === 'disabled') await this.db.updateTable('plat_staff_sessions').set({ revoked_at: now }).where('staff_id', '=', toBin(staffId)).where('revoked_at', 'is', null).execute();
    await this.event('staff-updated', true, { staffId: byStaffId, detail: { target: staffId, ...patch } });
  }

  /* The console activity log: sign-ins and every console action, newest first */
  async events(f: { limit?: number; before?: string; staffId?: string; actionsOnly?: boolean } = {}) {
    let q = this.db.selectFrom('plat_staff_events as e').leftJoin('plat_staff_users as u', 'u.id', 'e.staff_id')
      .select(['e.id', 'e.staff_id', 'u.display_name', 'e.email_normalized', 'e.kind', 'e.succeeded', 'e.detail', 'e.at'])
      .orderBy('e.at', 'desc').orderBy('e.id', 'desc').limit(Math.min(f.limit ?? 100, 200));
    if (f.before) q = q.where('e.at', '<', f.before);
    if (f.staffId) q = q.where('e.staff_id', '=', toBin(f.staffId));
    if (f.actionsOnly) q = q.where('e.kind', 'not like', 'totp%').where('e.kind', 'not in', ['password', 'sign-out', 'setup-redeemed']);
    const rows = await q.execute();
    return rows.map((r) => ({
      id: fromBin(r.id), staffId: r.staff_id ? fromBin(r.staff_id) : null, staffName: r.display_name ?? null, email: r.email_normalized,
      kind: r.kind.startsWith('totp:') ? 'totp' : r.kind, succeeded: Boolean(r.succeeded), detail: typeof r.detail === 'string' ? JSON.parse(r.detail) : r.detail, at: r.at,
    }));
  }

  /* ---------- profile ---------- */

  async profile(staffId: string) {
    const u = await this.db.selectFrom('plat_staff_users').select(['id', 'email', 'display_name', 'role', 'status']).where('id', '=', toBin(staffId)).executeTakeFirstOrThrow();
    return { id: staffId, email: u.email, displayName: u.display_name, role: u.role as StaffRole, mfaEnrolled: Boolean(await this.confirmedMfa(staffId)) };
  }

  async role(staffId: string): Promise<StaffRole | null> {
    const u = await this.db.selectFrom('plat_staff_users').select(['role', 'status']).where('id', '=', toBin(staffId)).executeTakeFirst();
    return u && u.status === 'active' ? (u.role as StaffRole) : null;
  }
}
