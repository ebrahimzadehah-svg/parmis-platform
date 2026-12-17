/* Monthly time records (ADR-059, H-3). A person's month is approved by their line manager (by the relation, checked
   again now) or HR, never by the person, and only without an unsettled conflict; its summary is kept as approved. HR
   locks the company's month once every active employee's month is approved; then the daily entry of that month is
   refused and the approved summaries are the basis of payroll (CSV export). Data arriving after the lock is flagged,
   never applied silently. Unlocking needs a reason and is audited. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { localDay, monthSummary, type MonthSummary } from '@pax/domain';
import { currentPeriod, hrCalendar } from './periods';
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

/* ADR-062: stage 1, the operational approval (line manager or HR); stage 2, the payroll-input certification (HR, never
   for their own month), on exactly the approved summary */
export interface MonthLine {
  ref: string; name: string; summary: MonthSummary;
  approved: { by: string; at: string; summary: MonthSummary } | null; changedSinceApproval: boolean; canApprove: boolean;
  certified: { by: string; at: string; summary: MonthSummary } | null; canCertify: boolean;
}
export interface ExportLine { ref: string; name: string; summary: MonthSummary }
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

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

  /* ADR-097 (HR-1): the company's HR calendar (Persian for an Iranian employer) and its current month */
  async calendar(ctx: RequestContext): Promise<{ calendar: 'persian' | 'gregorian'; current: string }> {
    const db = this.db(ctx);
    const calendar = await hrCalendar(db);
    return { calendar, current: currentPeriod(calendar, localDay(calendar === 'persian' ? 'IR' : null)) };
  }

  async locked(db: Kysely<any>, month: string): Promise<boolean> {
    const r = await db.selectFrom('hr_month_locks').select('state').where('month', '=', month).executeTakeFirst();
    return r?.state === 'locked';
  }

  /* who may approve this person's month: HR, or their line manager now; never the person */
  async mayApprove(ctx: RequestContext, db: Kysely<any>, ref: string): Promise<boolean> {
    const me = this.me(ctx);
    if (!me || ref === me) return false;
    if ((await this.authz.check(ctx, 'hr.attendance.manage', COMPANY)).allowed) return true;
    return (await this.company.managerOfUser(db, ref)) === me;
  }

  async list(ctx: RequestContext, month: string, view: 'mine' | 'team' | 'all'): Promise<{ month: string; locked: boolean; canLock: boolean; items: MonthLine[] }> {
    const db = this.db(ctx);
    const m = await this.attendance.month(ctx, month, view);
    const rows = await db.selectFrom('hr_month_sheets').selectAll().where('month', '=', month).execute();
    const canLock = (await this.authz.check(ctx, 'hr.month.lock', COMPANY)).allowed;
    const isLocked = await this.locked(db, month);
    const items: MonthLine[] = [];
    for (const p of m.people) {
      const summary = monthSummary(m.dates.map((d) => p.days[d]!));
      const a = rows.find((r: Row) => r.person_ref === p.ref);
      const approved = a ? { by: fromBin(a.approved_by), at: String(a.approved_at), summary: json<MonthSummary>(a.summary) } : null;
      const changed = !!approved && !same(approved.summary, summary);
      const certified = a?.payroll_summary ? { by: fromBin(a.payroll_by), at: String(a.payroll_at), summary: json<MonthSummary>(a.payroll_summary) } : null;
      items.push({ ref: p.ref, name: p.name, summary, approved, changedSinceApproval: changed, canApprove: await this.mayApprove(ctx, db, p.ref), certified, canCertify: canLock && !isLocked && !!approved && !changed && !certified && p.ref !== this.me(ctx) });
    }
    return { month, locked: isLocked, canLock, items };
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
    if (summary.conflicts) throw new ProblemException(409, 'month-conflicts', 'Settle the conflicts of this month first', { conflicts: String(summary.conflicts) });
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_month_sheets').where('person_ref', '=', ref).where('month', '=', month).execute();
      await trx.insertInto('hr_month_sheets').values({ id: toBin(uuidv7()), person_ref: ref, month, summary: JSON.stringify(summary), approved_by: toBin(this.me(ctx)), approved_at: now(), created_by: toBin(this.me(ctx)) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.month.approved', objectModule: 'hr', objectType: 'month-sheet', objectId: uuidv7(), changes: { person: ref, month, summary } });
    });
  }

  /* ADR-074: an approval made by mistake is withdrawn, with its reason, by whoever may approve that month, while HR has
     not certified it for payroll and the month is not locked; the month waits for approval again */
  async withdraw(ctx: RequestContext, month: string, ref: string, reason: string): Promise<void> {
    const db = this.db(ctx);
    if (await this.locked(db, month)) throw new ProblemException(409, 'month-locked', 'This month is locked');
    if (!(await this.mayApprove(ctx, db, ref))) throw new ProblemException(403, 'permission-denied', 'The line manager or HR withdraws an approval; nobody their own');
    const r = await db.selectFrom('hr_month_sheets').selectAll().where('person_ref', '=', ref).where('month', '=', month).executeTakeFirst();
    if (!r) throw new ProblemException(409, 'not-approved', 'This month is not approved');
    if (r.payroll_summary) throw new ProblemException(409, 'month-certified', 'HR certified this month for payroll: it is not withdrawn');
    await db.transaction().execute(async (trx) => {
      const n = await trx.deleteFrom('hr_month_sheets').where('id', '=', r.id).where('payroll_summary', 'is', null).executeTakeFirst();
      if (!Number(n.numDeletedRows)) throw new ProblemException(409, 'month-certified', 'HR certified this month for payroll: it is not withdrawn');
      await this.audit.record(trx, ctx, { action: 'hr.month.approval-withdrawn', objectModule: 'hr', objectType: 'month-sheet', objectId: uuidv7(), changes: { person: ref, month, reason, approvedBy: fromBin(r.approved_by) } });
    });
  }

  /* HR locks the month when every active employee's month is approved */
  async lock(ctx: RequestContext, month: string): Promise<void> {
    await this.authz.assert(ctx, 'hr.month.lock', COMPANY);
    const db = this.db(ctx);
    if (await this.locked(db, month)) throw new ProblemException(409, 'month-locked', 'This month is already locked');
    /* ADR-062: every active employee's month approved, unchanged since, and certified for payroll on that summary */
    const m = await this.attendance.month(ctx, month, 'all');
    const people = m.people;
    const sheets = await db.selectFrom('hr_month_sheets').selectAll().where('month', '=', month).execute();
    const sheetOf = (ref: string) => sheets.find((r: Row) => r.person_ref === ref);
    const nowOf = (p: (typeof people)[number]) => monthSummary(m.dates.map((d) => p.days[d]!));
    const missing = people.filter((p) => !sheetOf(p.ref));
    if (missing.length) throw new ProblemException(409, 'months-not-approved', 'Every month must be approved before the lock', {}, missing.slice(0, 50).map((p) => ({ path: 'people', message: p.name })));
    const changed = people.filter((p) => !same(json(sheetOf(p.ref)!.summary), nowOf(p)));
    if (changed.length) throw new ProblemException(409, 'months-changed', 'Some months changed after their approval: approve them again', {}, changed.slice(0, 50).map((p) => ({ path: 'people', message: p.name })));
    const uncertified = people.filter((p) => { const r = sheetOf(p.ref)!; return !r.payroll_summary || !same(json(r.payroll_summary), json(r.summary)); });
    if (uncertified.length) throw new ProblemException(409, 'months-not-certified', 'Every month must be certified for payroll before the lock', {}, uncertified.slice(0, 50).map((p) => ({ path: 'people', message: p.name })));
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
    /* ADR-097: once a payroll run of the month is approved, the month is reopened only by returning that run */
    if (await db.selectFrom('hr_pay_runs').select('id').where('period_key', '=', month).where('kind', '=', 'monthly').where('state', 'in', ['approved', 'posted']).executeTakeFirst()) throw new ProblemException(409, 'payroll-approved', 'The payroll of this month is approved: return it before reopening the month');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hr_month_locks').set((eb) => ({ state: 'unlocked', unlock_reason: reason.trim().slice(0, 500), updated_by: toBin(this.me(ctx)), version: eb('version', '+', 1) })).where('month', '=', month).execute();
      await this.audit.record(trx, ctx, { action: 'hr.month.unlocked', objectModule: 'hr', objectType: 'month', objectId: uuidv7(), changes: { month, reason } });
    });
  }

  /* ADR-062 stage 2: HR certifies a person's month for payroll, on exactly the approved summary; never their own */
  async certify(ctx: RequestContext, month: string, ref: string): Promise<void> {
    await this.authz.assert(ctx, 'hr.month.lock', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    if (ref === me) throw new ProblemException(403, 'permission-denied', 'Nobody certifies their own month');
    if (await this.locked(db, month)) throw new ProblemException(409, 'month-locked', 'This month is locked');
    const r = await db.selectFrom('hr_month_sheets').selectAll().where('person_ref', '=', ref).where('month', '=', month).executeTakeFirst();
    if (!r) throw new ProblemException(409, 'not-approved', 'The month is approved by the line manager first');
    const days = await this.attendance.monthFor(ctx, month, ref);
    if (!days || !same(json(r.summary), monthSummary(days))) throw new ProblemException(409, 'changed-since-approval', 'The month changed after its approval: it is approved again first');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hr_month_sheets').set((eb) => ({ payroll_summary: JSON.stringify(json(r.summary)), payroll_by: toBin(me), payroll_at: now(), updated_by: toBin(me), version: eb('version', '+', 1) })).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'hr.month.certified', objectModule: 'hr', objectType: 'month-sheet', objectId: uuidv7(), changes: { person: ref, month, summary: json(r.summary) } });
    });
  }

  /* the payroll export of a locked month: a numbered version of the certified summaries. The same content again is the
     same version; a different one (a late correction after an unlock) is the next version, each line marked new,
     changed or same against the previous one, with the previous values (ADR-062) */
  async export(ctx: RequestContext, month: string): Promise<string> {
    await this.authz.assert(ctx, 'hr.month.lock', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    if (!(await this.locked(db, month))) throw new ProblemException(409, 'month-not-locked', 'Lock the month before exporting it');
    const people = await this.attendance.peopleOf(ctx, month);
    const rows = await db.selectFrom('hr_month_sheets').selectAll().where('month', '=', month).execute();
    const lines: ExportLine[] = [];
    for (const p of people) { const r = rows.find((x: Row) => x.person_ref === p.ref); if (r?.payroll_summary) lines.push({ ref: p.ref, name: p.name, summary: json<MonthSummary>(r.payroll_summary) }); }
    const prevRows = await db.selectFrom('hr_month_exports').select(['export_no', 'rows']).where('month', '=', month).orderBy('export_no', 'desc').limit(2).execute();
    let no: number; let before: ExportLine[] = [];
    const last = prevRows[0];
    if (last && same(json(last.rows), lines)) { no = Number(last.export_no); before = prevRows[1] ? json<ExportLine[]>(prevRows[1].rows) : []; }
    else {
      no = last ? Number(last.export_no) + 1 : 1; before = last ? json<ExportLine[]>(last.rows) : [];
      await db.transaction().execute(async (trx) => {
        await trx.insertInto('hr_month_exports').values({ id: toBin(uuidv7()), month, export_no: no, rows: JSON.stringify(lines), created_by: toBin(me), updated_by: toBin(me) }).execute();
        await this.audit.record(trx, ctx, { action: 'hr.month.exported', objectModule: 'hr', objectType: 'month', objectId: uuidv7(), changes: { month, exportNo: no, people: lines.length } });
      });
    }
    const q = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const head = ['month', 'export_no', 'change', 'person', 'name', 'worked_days', 'hours', 'rest_day_hours', 'absent_days', 'sick_days', 'leave_days', 'trip_days', 'unrecorded_days', 'previous_worked_days', 'previous_hours'];
    const out = [head.join(',')];
    for (const l of lines) {
      const p = before.find((b) => b.ref === l.ref); const s = l.summary;
      const change = no === 1 || !p ? (no === 1 ? 'first' : 'new') : same(p.summary, s) ? 'same' : 'changed';
      out.push([month, no, change, q(l.ref), q(l.name), s.worked, s.hours, s.restDayHours, s.absent, s.sick, s.leave, s.mission, s.unrecorded, p && change === 'changed' ? p.summary.worked : '', p && change === 'changed' ? p.summary.hours : ''].join(','));
    }
    /* people of the previous version no longer exported (ended, or not certified now) */
    for (const p of before) if (!lines.some((l) => l.ref === p.ref)) out.push([month, no, 'removed', q(p.ref), q(p.name), '', '', '', '', '', '', '', '', p.summary.worked, p.summary.hours].join(','));
    return `${out.join('\n')}\n`;
  }

  /* the exports of a month, newest first */
  async exports(ctx: RequestContext, month: string): Promise<{ items: { no: number; at: string; by: string | null; people: number }[] }> {
    await this.authz.assert(ctx, 'hr.month.lock', COMPANY);
    const rows = await this.db(ctx).selectFrom('hr_month_exports').select(['export_no', 'created_at', 'created_by', 'rows']).where('month', '=', month).orderBy('export_no', 'desc').execute();
    return { items: rows.map((r: Row) => ({ no: Number(r.export_no), at: String(r.created_at), by: r.created_by ? fromBin(r.created_by) : null, people: json<unknown[]>(r.rows).length })) };
  }
}
