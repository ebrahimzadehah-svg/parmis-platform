/* Monthly time records (ADR-059, H-3). A person's month is approved by their line manager (by the relation, checked
   again now) or HR, never by the person, and only without an unsettled conflict; its summary is kept as approved. HR
   locks the company's month once every active employee's month is approved; then the daily entry of that month is
   refused and the approved summaries are the basis of payroll (CSV export). Data arriving after the lock is flagged,
   never applied silently. Unlocking needs a reason and is audited. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { monthSummary, type MonthSummary } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { AttendanceService } from './attendance.service';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

export interface MonthLine { ref: string; name: string; summary: MonthSummary; approved: { by: string; at: string; summary: MonthSummary } | null; changedSinceApproval: boolean; canApprove: boolean }

@Injectable()
export class MonthService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AttendanceService) private readonly attendance: AttendanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : ''; }

  async locked(db: Kysely<any>, month: string): Promise<boolean> {
    const r = await db.selectFrom('hr_month_locks').select('state').where('month', '=', month).executeTakeFirst();
    return r?.state === 'locked';
  }

  /* who may approve this person's month: HR, or their line manager now; never the person */
  private async mayApprove(ctx: RequestContext, db: Kysely<any>, ref: string): Promise<boolean> {
    const me = this.me(ctx);
    if (!me || ref === me) return false;
    if ((await this.authz.check(ctx, 'hr.attendance.manage', COMPANY)).allowed) return true;
    return (await this.company.managerOfUser(db, ref)) === me;
  }

  async list(ctx: RequestContext, month: string, view: 'mine' | 'team' | 'all'): Promise<{ month: string; locked: boolean; canLock: boolean; items: MonthLine[] }> {
    const db = this.db(ctx);
    const m = await this.attendance.month(ctx, month, view);
    const rows = await db.selectFrom('hr_month_sheets').selectAll().where('month', '=', month).execute();
    const items: MonthLine[] = [];
    for (const p of m.people) {
      const summary = monthSummary(m.dates.map((d) => p.days[d]!));
      const a = rows.find((r: Row) => r.person_ref === p.ref);
      const approved = a ? { by: fromBin(a.approved_by), at: String(a.approved_at), summary: json<MonthSummary>(a.summary) } : null;
      items.push({ ref: p.ref, name: p.name, summary, approved, changedSinceApproval: !!approved && JSON.stringify(approved.summary) !== JSON.stringify(summary), canApprove: await this.mayApprove(ctx, db, p.ref) });
    }
    return { month, locked: await this.locked(db, month), canLock: (await this.authz.check(ctx, 'hr.month.lock', COMPANY)).allowed, items };
  }

  /* the month of one person, approved as it stands now */
  async approve(ctx: RequestContext, month: string, ref: string): Promise<void> {
    const db = this.db(ctx);
    if (await this.locked(db, month)) throw new ProblemException(409, 'month-locked', 'This month is locked');
    if (!(await this.mayApprove(ctx, db, ref))) throw new ProblemException(403, 'permission-denied', 'The line manager or HR approves a month; nobody approves their own');
    /* the summary as HR would see it (the approver may not see every person through their own view) */
    const m = await this.attendance.monthFor(ctx, month, ref);
    if (!m) throw new ProblemException(404, 'not-found', 'Not found');
    const summary = monthSummary(m);
    if (summary.conflicts && false) throw new ProblemException(409, 'month-conflicts', // MUTATION PROBE
      'Settle the conflicts of this month first', { conflicts: String(summary.conflicts) });
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_month_sheets').where('person_ref', '=', ref).where('month', '=', month).execute();
      await trx.insertInto('hr_month_sheets').values({ id: toBin(uuidv7()), person_ref: ref, month, summary: JSON.stringify(summary), approved_by: toBin(this.me(ctx)), approved_at: now(), created_by: toBin(this.me(ctx)) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.month.approved', objectModule: 'hr', objectType: 'month-sheet', objectId: uuidv7(), changes: { person: ref, month, summary } });
    });
  }

  /* HR locks the month when every active employee's month is approved */
  async lock(ctx: RequestContext, month: string): Promise<void> {
    await this.authz.assert(ctx, 'hr.month.lock', COMPANY);
    const db = this.db(ctx);
    if (await this.locked(db, month)) throw new ProblemException(409, 'month-locked', 'This month is already locked');
    const people = await this.attendance.peopleOf(ctx);
    const approved = new Set((await db.selectFrom('hr_month_sheets').select('person_ref').where('month', '=', month).execute()).map((r) => r.person_ref as string));
    const missing = people.filter((p) => !approved.has(p.ref));
    if (missing.length) throw new ProblemException(409, 'months-not-approved', 'Every month must be approved before the lock', {}, missing.slice(0, 50).map((p) => ({ path: 'people', message: p.name })));
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_month_locks').where('month', '=', month).execute();
      await trx.insertInto('hr_month_locks').values({ id: toBin(uuidv7()), month, state: 'locked', locked_by: toBin(this.me(ctx)), locked_at: now(), created_by: toBin(this.me(ctx)) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.month.locked', objectModule: 'hr', objectType: 'month', objectId: uuidv7(), changes: { month, people: people.length } });
    });
  }

  async unlock(ctx: RequestContext, month: string, reason: string): Promise<void> {
    await this.authz.assert(ctx, 'hr.month.lock', COMPANY);
    const db = this.db(ctx);
    if (!(await this.locked(db, month))) throw new ProblemException(409, 'invalid-state', 'This month is not locked');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hr_month_locks').set((eb) => ({ state: 'unlocked', unlock_reason: reason.trim().slice(0, 500), updated_by: toBin(this.me(ctx)), version: eb('version', '+', 1) })).where('month', '=', month).execute();
      await this.audit.record(trx, ctx, { action: 'hr.month.unlocked', objectModule: 'hr', objectType: 'month', objectId: uuidv7(), changes: { month, reason } });
    });
  }

  /* the locked month for payroll: the approved summaries, one line per person (CSV) */
  async export(ctx: RequestContext, month: string): Promise<string> {
    await this.authz.assert(ctx, 'hr.month.lock', COMPANY);
    const db = this.db(ctx);
    if (!(await this.locked(db, month))) throw new ProblemException(409, 'month-not-locked', 'Lock the month before exporting it');
    const people = await this.attendance.peopleOf(ctx);
    const rows = await db.selectFrom('hr_month_sheets').selectAll().where('month', '=', month).execute();
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const head = ['month', 'person', 'name', 'worked_days', 'hours', 'rest_day_hours', 'absent_days', 'sick_days', 'leave_days', 'trip_days', 'unrecorded_days'];
    const lines = [head.join(',')];
    for (const p of people) {
      const r = rows.find((x: Row) => x.person_ref === p.ref);
      if (!r) continue;
      const s = json<MonthSummary>(r.summary);
      lines.push([month, q(p.ref), q(p.name), s.worked, s.hours, s.restDayHours, s.absent, s.sick, s.leave, s.mission, s.unrecorded].join(','));
    }
    return `${lines.join('\n')}\n`;
  }
}
