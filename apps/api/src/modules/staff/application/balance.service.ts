/* Leave balance (ADR-057, H-1). The company's rules (from the country's draft starting values until the company
   confirms them), and a ledger per person and leave type: the opening balance HR enters, the leave taken (when approved)
   and given back (when voided), adjustments with a reason. What a person earns follows from the rule and the start
   date (computed, packages/domain/src/leave.ts). Nothing is overwritten: a correction is a new line. Who sees a balance:
   the person, their line manager, HR. */
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { DEFAULT_LEAVE_PACK, LEAVE_PACKS, MAX_LEAVE_SPAN_DAYS, leaveBalance, leaveDays, type LeavePolicy } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CalendarService, CompanyService, PeopleDirectory } from '../../company-core/public-api';
import { FormGuards } from '../../forms/public-api';
import { IdentityService } from '../../identity/public-api';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const today = () => new Date().toISOString().slice(0, 10);
const day = (v: unknown) => (v ? String(v instanceof Date ? v.toISOString() : v).slice(0, 10) : null);

export interface PolicyView extends LeavePolicy { startDate: string; draft: boolean; source: string; version: number }
export interface BalanceLine { type: string; annualDays: number; earned: number; ledger: number; balance: number; draft: boolean; enforce: 'warn' | 'block' }

@Injectable()
export class BalanceService implements OnModuleInit {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(PeopleDirectory) private readonly directory: PeopleDirectory,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(FormGuards) private readonly guards: FormGuards,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : ''; }

  /* a leave beyond the balance cannot be sent when the company's rule blocks it */
  onModuleInit(): void {
    this.guards.register('leave', async (db, _ctx, v) => {
      const ref = typeof v.p === 'string' ? v.p : null; const type = typeof v.type === 'string' ? v.type : null; const from = typeof v.from === 'string' ? v.from : null;
      if (!ref || !type || !from) return;
      /* AUD-006: a range longer than a year is refused, whatever the rule (never counted short) */
      const to = typeof v.to === 'string' ? v.to : null;
      try { leaveDays(from, to, null, true); } catch { throw new ProblemException(400, 'leave-span', `A leave request covers at most ${MAX_LEAVE_SPAN_DAYS} days`); }
      const p = (await this.policies(db)).find((x) => x.type === type);
      if (!p || p.enforce !== 'block') return;
      const asked = await this.daysOf(db, p, from, typeof v.to === 'string' ? v.to : null);
      /* the balance today, approved future leave included (taken on its approval date) */
      const b = await this.lineFor(db, ref, p);
      if (b.balance < asked) throw new ProblemException(409, 'insufficient-leave', 'This leave is more than the balance', { balance: String(b.balance), asked: String(asked) });
    });
  }

  /* the company's rules; the first read sets the country's draft starting values (earning from this month on) */
  async policies(db: Kysely<any>): Promise<PolicyView[]> {
    let rows = await db.selectFrom('stf_leave_policies').selectAll().orderBy('leave_type').execute();
    if (!rows.length) {
      const prof = await db.selectFrom('core_company_profiles').select('country').executeTakeFirst();
      const country = String(prof?.country ?? '').toUpperCase();
      const pack = LEAVE_PACKS[country] ?? DEFAULT_LEAVE_PACK;
      const start = `${today().slice(0, 7)}-01`;
      for (const p of pack) {
        await db.insertInto('stf_leave_policies').values({ id: toBin(uuidv7()), leave_type: p.type, annual_days: p.annualDays, accrual: p.accrual, count_holidays: p.countHolidays, enforce: p.enforce, start_date: start, draft: true, source: LEAVE_PACKS[country] ? `pack:${country}` : 'pack:default' })
          .onDuplicateKeyUpdate({ leave_type: p.type }).execute();
      }
      rows = await db.selectFrom('stf_leave_policies').selectAll().orderBy('leave_type').execute();
    }
    return rows.map((r: Row) => ({ type: r.leave_type, annualDays: Number(r.annual_days), accrual: r.accrual, countHolidays: !!r.count_holidays, enforce: r.enforce, startDate: day(r.start_date)!, draft: !!r.draft, source: r.source, version: Number(r.version) }));
  }

  async listPolicies(ctx: RequestContext): Promise<{ items: PolicyView[]; canManage: boolean }> {
    return { items: await this.policies(this.db(ctx)), canManage: (await this.authz.check(ctx, 'staff.leave.manage', COMPANY)).allowed };
  }

  /* the company confirms or edits a rule: it is no longer a draft */
  async setPolicy(ctx: RequestContext, type: string, b: Omit<LeavePolicy, 'type'> & { expectedVersion: number }): Promise<void> {
    await this.authz.assert(ctx, 'staff.leave.manage', COMPANY);
    const db = this.db(ctx);
    const r = await db.selectFrom('stf_leave_policies').selectAll().where('leave_type', '=', type).executeTakeFirst();
    const pid = r ? fromBin(r.id) : uuidv7();
    await db.transaction().execute(async (trx) => {
      if (r) {
        if (Number(r.version) !== b.expectedVersion) throw new ProblemException(409, 'version-conflict', 'The rule was changed meanwhile; reload');
        await trx.updateTable('stf_leave_policies').set((eb) => ({ annual_days: b.annualDays, accrual: b.accrual, count_holidays: b.countHolidays, enforce: b.enforce, draft: false, source: 'company', updated_by: toBin(this.me(ctx)), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      } else {
        await trx.insertInto('stf_leave_policies').values({ id: toBin(pid), leave_type: type, annual_days: b.annualDays, accrual: b.accrual, count_holidays: b.countHolidays, enforce: b.enforce, start_date: `${today().slice(0, 7)}-01`, draft: false, source: 'company', created_by: toBin(this.me(ctx)), updated_by: toBin(this.me(ctx)) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'staff.leave.policy-set', objectModule: 'staff', objectType: 'leave-policy', objectId: pid, changes: { type, from: r ? { annualDays: Number(r.annual_days), accrual: r.accrual, countHolidays: !!r.count_holidays, enforce: r.enforce } : null, to: { annualDays: b.annualDays, accrual: b.accrual, countHolidays: b.countHolidays, enforce: b.enforce } } });
    });
  }

  private async daysOf(db: Kysely<any>, p: LeavePolicy, from: string, to: string | null): Promise<number> {
    const cal = p.countHolidays ? null : await this.calendars.company(db);
    return leaveDays(from, to, cal, p.countHolidays);
  }

  /* when a person starts earning: their hire date (employee record) or the rule's start, whichever is later */
  private async startOf(db: Kysely<any>, ref: string, p: PolicyView): Promise<string | null> {
    const q = db.selectFrom('stf_employees').select(['hire_date', 'status']);
    const e = UUID_RE.test(ref) ? await q.where('user_id', '=', toBin(ref)).executeTakeFirst()
      : ref.startsWith('emp:') && UUID_RE.test(ref.slice(4)) ? await q.where('id', '=', toBin(ref.slice(4))).executeTakeFirst() : undefined;
    if (!e) return null;
    const hire = day(e.hire_date);
    return hire && hire > p.startDate ? hire : p.startDate;
  }

  private async lineFor(db: Kysely<any>, ref: string, p: PolicyView, asOf = today()): Promise<BalanceLine> {
    const ledger = await db.selectFrom('stf_leave_ledger').select('days').where('person_ref', '=', ref).where('leave_type', '=', p.type).where('on_date', '<=', asOf).execute();
    const b = leaveBalance(p, await this.startOf(db, ref, p), asOf, ledger.map((x) => ({ days: Number(x.days) })));
    return { type: p.type, annualDays: p.annualDays, ...b, draft: p.draft, enforce: p.enforce };
  }

  /* the person, their line manager, or HR */
  private async mayView(ctx: RequestContext, db: Kysely<any>, ref: string): Promise<boolean> {
    const me = this.me(ctx);
    if (ref === me) return true;
    if ((await this.company.managerOfUser(db, ref)) === me) return true;
    return (await this.authz.check(ctx, 'staff.leave.view', COMPANY)).allowed;
  }

  async balance(ctx: RequestContext, ref: string): Promise<{ person: string; items: BalanceLine[] }> {
    const db = this.db(ctx);
    if (!(await this.mayView(ctx, db, ref))) throw new ProblemException(404, 'not-found', 'Not found');
    const items: BalanceLine[] = [];
    for (const p of await this.policies(db)) items.push(await this.lineFor(db, ref, p));
    return { person: ref, items };
  }

  /* HR: every active employee's balance */
  async balances(ctx: RequestContext): Promise<{ items: { ref: string; name: string; lines: BalanceLine[] }[]; canManage: boolean }> {
    await this.authz.assert(ctx, 'staff.leave.view', COMPANY);
    const db = this.db(ctx);
    const pols = await this.policies(db);
    const emps = await db.selectFrom('stf_employees').select(['id', 'user_id', 'full_name']).where('status', '=', 'active').orderBy('full_name').execute();
    const items = [];
    for (const e of emps) {
      const ref = e.user_id ? fromBin(e.user_id) : `emp:${fromBin(e.id)}`;
      const lines: BalanceLine[] = [];
      for (const p of pols) lines.push(await this.lineFor(db, ref, p));
      items.push({ ref, name: e.full_name as string, lines });
    }
    return { items, canManage: (await this.authz.check(ctx, 'staff.leave.manage', COMPANY)).allowed };
  }

  /* HR enters the opening balance or corrects one, always with a reason; never changes a line */
  async adjust(ctx: RequestContext, b: { person: string; type: string; days: number; kind: 'opening' | 'adjustment'; reason: string }): Promise<void> {
    await this.authz.assert(ctx, 'staff.leave.manage', COMPANY);
    const db = this.db(ctx);
    if (!(await this.policies(db)).some((p) => p.type === b.type)) throw new ProblemException(400, 'validation', 'No rule for this leave type');
    const ok = UUID_RE.test(b.person) ? await db.selectFrom('stf_employees').select('id').where('user_id', '=', toBin(b.person)).where('status', '=', 'active').executeTakeFirst()
      : b.person.startsWith('emp:') && UUID_RE.test(b.person.slice(4)) ? await db.selectFrom('stf_employees').select('id').where('id', '=', toBin(b.person.slice(4))).where('status', '=', 'active').executeTakeFirst() : undefined;
    if (!ok) throw new ProblemException(404, 'not-found', 'Not found');
    const id = uuidv7();
    await db.transaction().execute(async (trx) => {
      await trx.insertInto('stf_leave_ledger').values({ id: toBin(id), person_ref: b.person, leave_type: b.type, kind: b.kind, days: b.days, on_date: today(), reason: b.reason.trim().slice(0, 500), created_by: toBin(this.me(ctx)) }).execute();
      await this.audit.record(trx, ctx, { action: 'staff.leave.adjusted', objectModule: 'staff', objectType: 'leave-ledger', objectId: id, changes: { person: b.person, type: b.type, kind: b.kind, days: b.days, reason: b.reason } });
    });
  }

  /* an approved leave is taken from the balance once, on the day it is approved (a future leave lowers today's
     balance); a voided one is given back once */
  async taken(db: Kysely<any>, submissionId: string, ref: string, type: string | null, from: string, to: string | null): Promise<number | null> {
    const p = type ? (await this.policies(db)).find((x) => x.type === type) : undefined;
    if (!p) return null;
    const days = await this.daysOf(db, p, from, to);
    await db.insertInto('stf_leave_ledger').values({ id: toBin(uuidv7()), person_ref: ref, leave_type: p.type, kind: 'taken', days: -days, on_date: today(), submission_id: toBin(submissionId), dedup_key: `taken:${submissionId}` })
      .onDuplicateKeyUpdate({ dedup_key: `taken:${submissionId}` }).execute();
    return days;
  }
  async returned(db: Kysely<any>, submissionId: string): Promise<void> {
    const t = await db.selectFrom('stf_leave_ledger').selectAll().where('dedup_key', '=', `taken:${submissionId}`).executeTakeFirst();
    if (!t) return;
    await db.insertInto('stf_leave_ledger').values({ id: toBin(uuidv7()), person_ref: t.person_ref, leave_type: t.leave_type, kind: 'returned', days: -Number(t.days), on_date: today(), submission_id: t.submission_id, dedup_key: `returned:${submissionId}` })
      .onDuplicateKeyUpdate({ dedup_key: `returned:${submissionId}` }).execute();
  }

  /* names for the balances page */
  async namesOf(db: Kysely<any>, refs: string[]): Promise<Record<string, string | null>> {
    const users = refs.filter((r) => UUID_RE.test(r)); const others = refs.filter((r) => this.directory.isRef(r));
    const a = await this.identity.namesOf(users); const b = await this.directory.namesOf(db, others);
    return Object.fromEntries([...[...a].map(([k, v]) => [k, v.displayName ?? null] as const), ...[...b]]);
  }
}
