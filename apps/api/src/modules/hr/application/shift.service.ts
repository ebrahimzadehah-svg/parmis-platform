/* Shifts and allocation (ADR-063, H-2b part 4). HR defines the company's shifts and gives each person an assignment
   (shift, project or cost centre) from an effective date; the history stays. The month's allocation report gives each
   person's planned hours (their shift on working days), actual hours, and the hours by project or cost centre: an
   approved daily report's hours go to its project, the rest of the day to the person's assignment of that day. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { allocateMonth, isWorkday, monthDates, payPeriodOf, rotationOn, validRotation, validShift, type Rotation, type ShiftAssignment } from '@pax/domain';
import { lockedPeriods } from './periods';
const addDayIso = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CalendarService, CompanyService } from '../../company-core/public-api';
import { AttendanceService } from './attendance.service';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const day = (v: unknown) => String(v instanceof Date ? v.toISOString() : v).slice(0, 10);

export interface ShiftView { id: string; code: string; name: string; start: string; end: string; breakMinutes: number; active: boolean; version: number }
export interface AssignmentView { ref: string; from: string; shiftId: string | null; shiftCode: string | null; projectId: string | null; projectCode: string | null; costCenter: string | null }

@Injectable()
export class ShiftService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(AttendanceService) private readonly attendance: AttendanceService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : ''; }
  private async projects(ctx: RequestContext): Promise<Map<string, string>> {
    try { return new Map((await this.company.listProjects(ctx)).map((p) => [p.id, p.code as string])); } catch { return new Map(); }
  }

  async shifts(ctx: RequestContext): Promise<{ items: ShiftView[]; canManage: boolean }> {
    const canManage = (await this.authz.check(ctx, 'hr.attendance.manage', COMPANY)).allowed;
    if (!canManage && !(await this.authz.check(ctx, 'hr.attendance.view', COMPANY)).allowed) throw new ProblemException(403, 'permission-denied', 'You do not have this permission');
    const rows = await this.db(ctx).selectFrom('hr_shifts').selectAll().orderBy('code').execute();
    return { canManage, items: rows.map((r: Row) => ({ id: fromBin(r.id), code: r.code, name: r.name, start: r.start_time, end: r.end_time, breakMinutes: Number(r.break_minutes), active: !!Number(r.active), version: Number(r.version) })) };
  }

  async saveShift(ctx: RequestContext, input: { id: string | null; code: string; name: string; start: string; end: string; breakMinutes: number; active: boolean; expectedVersion: number | null }): Promise<{ id: string }> {
    await this.authz.assert(ctx, 'hr.attendance.manage', COMPANY);
    if (!validShift({ start: input.start, end: input.end, breakMinutes: input.breakMinutes })) throw new ProblemException(400, 'validation', 'A start and end (HH:mm), a break, and between 0 and 16 hours of work', {}, [{ path: 'end', message: 'shift' }]);
    const db = this.db(ctx); const me = this.me(ctx);
    const clash = await db.selectFrom('hr_shifts').select('id').where('code', '=', input.code).executeTakeFirst();
    if (clash && (!input.id || fromBin(clash.id) !== input.id)) throw new ProblemException(409, 'duplicate', 'This code is already used', {}, [{ path: 'code', message: 'taken' }]);
    const id = input.id ?? uuidv7();
    await db.transaction().execute(async (trx) => {
      if (input.id) {
        const r = await trx.updateTable('hr_shifts').set((eb) => ({ code: input.code, name: input.name, start_time: input.start, end_time: input.end, break_minutes: input.breakMinutes, active: input.active ? 1 : 0, updated_by: toBin(me), version: eb('version', '+', 1) }))
          .where('id', '=', toBin(input.id)).where('version', '=', input.expectedVersion ?? -1).executeTakeFirst();
        if (!Number(r.numUpdatedRows)) throw new ProblemException(409, 'stale', 'Someone changed this shift: reload');
      } else {
        await trx.insertInto('hr_shifts').values({ id: toBin(id), code: input.code, name: input.name, start_time: input.start, end_time: input.end, break_minutes: input.breakMinutes, active: input.active ? 1 : 0, created_by: toBin(me), updated_by: toBin(me) }).execute();
      }
      await this.audit.record(trx, ctx, { action: input.id ? 'hr.shift.updated' : 'hr.shift.created', objectModule: 'hr', objectType: 'shift', objectId: id, changes: { ...input, id } });
    });
    return { id };
  }

  /* the assignments: everyone's (HR) with the one in force on a date, or one person's history */
  async assignments(ctx: RequestContext, on: string): Promise<{ people: { ref: string; name: string; current: AssignmentView | null; history: AssignmentView[] }[]; projects: { id: string; code: string }[] }> {
    await this.authz.assert(ctx, 'hr.attendance.manage', COMPANY);
    const db = this.db(ctx);
    const people = await this.attendance.activeOf(ctx);
    const all = await this.load(ctx, db, people.map((p) => p.ref));
    const proj = await this.projects(ctx);
    return {
      projects: [...proj.entries()].map(([id, code]) => ({ id, code })),
      people: people.map((p) => {
        const h = (all.get(p.ref) ?? []).sort((a, b) => b.from.localeCompare(a.from));
        return { ref: p.ref, name: p.name, current: h.find((a) => a.from <= on) ?? null, history: h };
      }),
    };
  }
  private async load(ctx: RequestContext, db: Kysely<any>, refs: string[]): Promise<Map<string, AssignmentView[]>> {
    const out = new Map<string, AssignmentView[]>();
    if (!refs.length) return out;
    const rows = await db.selectFrom('hr_assignments as a').leftJoin('hr_shifts as s', 's.id', 'a.shift_id').select(['a.person_ref', 'a.from_date', 'a.shift_id', 'a.project_id', 'a.cost_center', 's.code as shift_code']).where('a.person_ref', 'in', refs).execute();
    const proj = await this.projects(ctx);
    for (const r of rows as Row[]) {
      const pid = r.project_id ? fromBin(r.project_id) : null;
      const v: AssignmentView = { ref: r.person_ref, from: day(r.from_date), shiftId: r.shift_id ? fromBin(r.shift_id) : null, shiftCode: r.shift_code ?? null, projectId: pid, projectCode: pid ? proj.get(pid) ?? null : null, costCenter: r.cost_center ?? null };
      out.set(v.ref, [...(out.get(v.ref) ?? []), v]);
    }
    return out;
  }

  /* an assignment from a date (replacing one of the same date); the earlier ones stay as history */
  async assign(ctx: RequestContext, input: { ref: string; from: string; shiftId: string | null; projectId: string | null; costCenter: string | null }): Promise<void> {
    await this.authz.assert(ctx, 'hr.attendance.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    if (!(await this.attendance.activeOf(ctx)).some((p) => p.ref === input.ref)) throw new ProblemException(400, 'validation', 'Only active employees', {}, [{ path: 'ref', message: input.ref }]);
    if (input.shiftId && !(await db.selectFrom('hr_shifts').select('id').where('id', '=', toBin(input.shiftId)).where('active', '=', 1).executeTakeFirst())) throw new ProblemException(400, 'validation', 'An active shift', {}, [{ path: 'shiftId', message: 'unknown' }]);
    if (input.projectId && !(await this.projects(ctx)).has(input.projectId)) throw new ProblemException(400, 'validation', 'A project of this company', {}, [{ path: 'projectId', message: 'unknown' }]);
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_assignments').where('person_ref', '=', input.ref).where('from_date', '=', input.from).execute();
      await trx.insertInto('hr_assignments').values({ id: toBin(uuidv7()), person_ref: input.ref, from_date: input.from, shift_id: input.shiftId ? toBin(input.shiftId) : null, project_id: input.projectId ? toBin(input.projectId) : null, cost_center: input.costCenter, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.assignment.set', objectModule: 'hr', objectType: 'assignment', objectId: uuidv7(), changes: input });
    });
  }

  /* F-071: the rotations (کار اقماری) of everyone, the one in force on a day first */
  async rotations(ctx: RequestContext, on: string): Promise<{ people: { ref: string; name: string; current: Rotation | null; history: Rotation[] }[] }> {
    await this.authz.assert(ctx, 'hr.attendance.manage', COMPANY);
    const db = this.db(ctx);
    const people = await this.attendance.activeOf(ctx);
    const all = await this.attendance.rotationsOf(db, people.map((p) => p.ref));
    return { people: people.map((p) => { const h = (all.get(p.ref) ?? []).sort((a, b) => b.from.localeCompare(a.from)); return { ref: p.ref, name: p.name, current: rotationOn(h, on), history: h }; }) };
  }

  /* F-071: a rotation from a day (work and rest days), or none from a day (workDays 0); the one before ends the day before.
     Never from a day of a locked month: the month's certified days would change */
  async setRotation(ctx: RequestContext, b: { ref: string; from: string; workDays: number; restDays: number }): Promise<void> {
    await this.authz.assert(ctx, 'hr.attendance.manage', COMPANY);
    const db = this.db(ctx); const me = this.me(ctx);
    if (!(await this.attendance.activeOf(ctx)).some((p) => p.ref === b.ref)) throw new ProblemException(400, 'validation', 'Only active employees', {}, [{ path: 'ref', message: b.ref }]);
    if (b.workDays !== 0 && !validRotation(b)) throw new ProblemException(400, 'validation', 'Work and rest days of at least one each, ninety days at most', {}, [{ path: 'workDays', message: 'rotation' }]);
    const locks = await lockedPeriods(db);
    if (locks.some((k) => { const p = payPeriodOf(k); return !!p && p.to >= b.from; })) throw new ProblemException(409, 'month-locked', 'A month from this day on is locked');
    await db.transaction().execute(async (trx) => {
      await trx.updateTable('hr_rotations').set({ valid_to: addDayIso(b.from, -1), updated_by: toBin(me) }).where('person_ref', '=', b.ref).where('valid_from', '<', b.from).where((eb) => eb.or([eb('valid_to', 'is', null), eb('valid_to', '>=', b.from)])).execute();
      await trx.deleteFrom('hr_rotations').where('person_ref', '=', b.ref).where('valid_from', '>=', b.from).execute();
      if (b.workDays > 0) await trx.insertInto('hr_rotations').values({ id: toBin(uuidv7()), person_ref: b.ref, valid_from: b.from, valid_to: null, work_days: b.workDays, rest_days: b.restDays, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.rotation.set', objectModule: 'hr', objectType: 'rotation', objectId: uuidv7(), changes: b });
    });
  }

  /* the allocation of a month (HR: hr.attendance.view): planned and actual hours, and the hours by project or cost centre */
  async allocation(ctx: RequestContext, month: string): Promise<{ month: string; items: { ref: string; name: string; planned: number; actual: number; lines: { key: string; label: string; hours: number }[] }[] }> {
    await this.authz.assert(ctx, 'hr.attendance.view', COMPANY);
    const dates = monthDates(month);
    if (!dates.length) throw new ProblemException(400, 'validation', 'A month (YYYY-MM)');
    const db = this.db(ctx);
    const m = await this.attendance.month(ctx, month, 'all');
    const refs = m.people.map((p) => p.ref);
    const i = await this.attendance.inputs(db, refs, dates[0]!, dates.at(-1)!);
    const views = await this.load(ctx, db, refs);
    const shiftRows = await db.selectFrom('hr_shifts').selectAll().execute();
    const shiftOf = new Map(shiftRows.map((r: Row) => [fromBin(r.id), { code: r.code as string, start: r.start_time as string, end: r.end_time as string, breakMinutes: Number(r.break_minutes) }]));
    const cal = await this.calendars.company(db);
    const proj = await this.projects(ctx);
    const label = (k: string) => (k.startsWith('project:') ? proj.get(k.slice(8)) ?? k.slice(8, 16) : k.startsWith('cc:') ? k.slice(3) : k);
    return {
      month,
      items: m.people.map((p) => {
        const list: ShiftAssignment[] = (views.get(p.ref) ?? []).map((a) => ({ from: a.from, shift: a.shiftId ? shiftOf.get(a.shiftId) ?? null : null, projectId: a.projectId, costCenter: a.costCenter }));
        const a = allocateMonth(dates.map((d) => { const v = p.days[d]!; return { date: d, workday: cal ? isWorkday(d, cal) : true, present: v.status === 'present', hours: v.hours, siteByProject: i.siteByProject(p.ref, d) }; }), list);
        return { ref: p.ref, name: p.name, planned: a.planned, actual: a.actual, lines: a.lines.map((l) => ({ ...l, label: label(l.key) })) };
      }),
    };
  }
}
