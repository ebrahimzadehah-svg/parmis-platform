/* Daily attendance (ADR-058, H-2). Facts come from approved daily site reports (on their approval event; withdrawn when
   the report is returned) and from the administration's group entry. The day of each person is computed from them, the
   company's calendar, the leave register and approved trip orders (packages/domain/src/attendance.ts); a conflict is
   shown, never settled by itself. Who sees what: one's own days, a line manager their team's, whoever holds
   hr.attendance.view everyone's; the group entry needs hr.attendance.manage. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { assignmentOn, attendanceDay, dayBeyond, employedOn, monthDates, normalHours, NOT_EMPLOYED, rotationCalendar, rotationOn, rotationWorks, type Rotation, type AttendanceFact, type DayResolution, type DayView, type ShiftAssignment } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { isLockedOn, lockedOn, lockedPeriods } from './periods';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CalendarService, CompanyService } from '../../company-core/public-api';
import { FormsService } from '../../forms/public-api';
import { SiteService } from '../../site/public-api';
import { EmployeeService, LeaveService } from '../../staff/public-api';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown) => String(v instanceof Date ? v.toISOString() : v).slice(0, 10);
const addDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const spread = (ranges: { ref: string; from: string; to: string }[], from: string, to: string) => {
  const s = new Set<string>();
  for (const r of ranges) for (let d = r.from < from ? from : r.from, g = 0; d <= r.to && d <= to && g < 400; d = addDay(d), g++) s.add(`${r.ref}|${d}`);
  return s;
};

export interface GroupLine { ref: string; name: string; kind: 'present' | 'absent' | 'sick'; hours: number | null; fromReport: boolean }

@Injectable()
export class AttendanceService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(CalendarService) private readonly calendars: CalendarService,
    @Inject(EmployeeService) private readonly employees: EmployeeService,
    @Inject(LeaveService) private readonly leave: LeaveService,
    @Inject(FormsService) private readonly forms: FormsService,
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : ''; }

  /* internal audit SD2-05: one state-based sync for every site event. What the report should give now (approved and, in day
     mode, its day approved) is compared with what HR holds; nothing changes when they agree (idempotent, any order); inside
     a locked month nothing changes either: each person concerned gets a day note for the HR officer (ADR-059) */
  async syncReport(ctx: RequestContext, reportId: string): Promise<'same' | 'changed' | 'locked' | 'none'> {
    const db = this.db(ctx);
    const want = await this.site.approvedAttendance(db, reportId);
    const at = want ? { date: want.date } : await this.site.reportDay(db, reportId);
    const have = await db.selectFrom('hr_attendance_facts').select(['person_ref', 'on_date', 'hours']).where('source', '=', 'site-report').where('source_ref', '=', reportId).execute() as { person_ref: string; on_date: unknown; hours: unknown }[];
    const key = (p: string, h: unknown) => `${p}:${h === null || h === undefined ? '' : Number(h)}`;
    const wantKeys = (want?.people ?? []).map((p) => key(p.ref, p.hours)).sort().join('|');
    const haveKeys = have.map((h) => key(h.person_ref, h.hours)).sort().join('|');
    if (!at && !have.length) return 'none';
    if (wantKeys === haveKeys) return 'same';
    /* ADR-097 (HR-1): locked in either calendar, by the lock's bounds */
    const keys = await lockedPeriods(db);
    const locked = [...(at ? [at.date] : []), ...have.map((h) => String(h.on_date instanceof Date ? h.on_date.toISOString() : h.on_date).slice(0, 10))].some((d) => lockedOn(keys, d));
    if (locked) {
      const people = new Set([...(want?.people ?? []).map((p) => p.ref), ...have.map((h) => h.person_ref)]);
      const date = at?.date ?? String(have[0]?.on_date).slice(0, 10);
      for (const p of people) {
        const note = `Site report changed after the month was locked (${reportId.slice(0, 8)}): review`;
        const cur = await db.selectFrom('hr_day_notes').select(['id', 'note']).where('person_ref', '=', p).where('on_date', '=', date).executeTakeFirst() as { id: Buffer; note: string } | undefined;
        if (!cur) await db.insertInto('hr_day_notes').values({ id: toBin(uuidv7()), person_ref: p, on_date: date, note }).execute();
        else if (!cur.note.includes(reportId.slice(0, 8))) await db.updateTable('hr_day_notes').set({ note: `${cur.note} · ${note}`.slice(0, 1000) }).where('id', '=', cur.id).execute();
      }
      return 'locked';
    }
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_attendance_facts').where('source', '=', 'site-report').where('source_ref', '=', reportId).execute();
      for (const p of want?.people ?? []) {
        await trx.insertInto('hr_attendance_facts').values({ id: toBin(uuidv7()), person_ref: p.ref, on_date: want!.date, kind: 'present', hours: p.hours, source: 'site-report', source_ref: reportId, project_id: toBin(want!.projectId) } as never).execute();
      }
    });
    return 'changed';
  }

  /* an approved daily report: its people are present that day (its own facts replaced, so an approval after a return
     does not count twice) */
  async onReportApproved(ctx: RequestContext, reportId: string): Promise<number> {
    const db = this.db(ctx);
    const a = await this.site.approvedAttendance(db, reportId);
    if (!a) return 0;
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_attendance_facts').where('source', '=', 'site-report').where('source_ref', '=', reportId).execute();
      for (const p of a.people) {
        await trx.insertInto('hr_attendance_facts').values({ id: toBin(uuidv7()), person_ref: p.ref, on_date: a.date, kind: 'present', hours: p.hours, source: 'site-report', source_ref: reportId, project_id: toBin(a.projectId) }).execute();
      }
    });
    return a.people.length;
  }
  /* a report returned after its approval: its facts are withdrawn */
  async onReportReturned(ctx: RequestContext, reportId: string): Promise<void> {
    await this.db(ctx).deleteFrom('hr_attendance_facts').where('source', '=', 'site-report').where('source_ref', '=', reportId).execute();
  }

  /* the group entry of a day: every active employee, present by default; what the reports already say is shown */
  async sheet(ctx: RequestContext, date: string): Promise<{ date: string; items: GroupLine[] }> {
    if (!ISO.test(date)) throw new ProblemException(400, 'validation', 'A date');
    await this.authz.assert(ctx, 'hr.attendance.manage', COMPANY);
    const db = this.db(ctx);
    /* DEF-223 (HR-3): everyone employed that day, an employee whose end is recorded later included, up to their end */
    const rots = await this.rotationsOf(db, (await this.employees.employedPeople(ctx, db, date, date)).map((p) => p.ref));
    /* F-071: a person whose rotation rests that day is not in the day's entry (nobody marks them present by default) */
    const people = (await this.employees.employedPeople(ctx, db, date, date)).filter((p) => { const r = rotationOn(rots.get(p.ref) ?? [], date); return !r || rotationWorks(r, date); });
    const facts = await db.selectFrom('hr_attendance_facts').selectAll().where('on_date', '=', date).execute();
    return {
      date,
      items: people.map((p) => {
        const g = facts.find((f: Row) => f.person_ref === p.ref && f.source === 'group-entry');
        const rep = facts.find((f: Row) => f.person_ref === p.ref && f.source === 'site-report');
        return { ref: p.ref, name: p.name, kind: (g?.kind ?? 'present') as GroupLine['kind'], hours: g?.hours !== undefined && g?.hours !== null ? Number(g.hours) : rep?.hours ? Number(rep.hours) : 8, fromReport: !!rep };
      }),
    };
  }

  /* the group entry is saved for the day: one fact per person (replaced), audited */
  async saveSheet(ctx: RequestContext, date: string, lines: { ref: string; kind: 'present' | 'absent' | 'sick'; hours: number | null }[]): Promise<void> {
    if (!ISO.test(date)) throw new ProblemException(400, 'validation', 'A date');
    await this.authz.assert(ctx, 'hr.attendance.manage', COMPANY);
    const db = this.db(ctx);
    /* ADR-059: a locked month is not changed */
    if (await isLockedOn(db, date)) throw new ProblemException(409, 'month-locked', 'This month is locked');
    const known = new Set((await this.employees.employedPeople(ctx, db, date, date)).map((p) => p.ref));
    const bad = lines.filter((l) => !known.has(l.ref));
    if (bad.length) throw new ProblemException(400, 'validation', 'Only people employed on that day', {}, bad.map((b) => ({ path: 'lines', message: b.ref })));
    await db.transaction().execute(async (trx) => {
      for (const l of lines) {
        await trx.deleteFrom('hr_attendance_facts').where('person_ref', '=', l.ref).where('on_date', '=', date).where('source', '=', 'group-entry').execute();
        await trx.insertInto('hr_attendance_facts').values({ id: toBin(uuidv7()), person_ref: l.ref, on_date: date, kind: l.kind, hours: l.kind === 'present' ? l.hours : null, source: 'group-entry', source_ref: 'group', created_by: toBin(this.me(ctx)), updated_by: toBin(this.me(ctx)) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'hr.attendance.group-entry', objectModule: 'hr', objectType: 'attendance-day', objectId: uuidv7(), changes: { date, lines: lines.length, absent: lines.filter((l) => l.kind !== 'present').map((l) => ({ ref: l.ref, kind: l.kind })) } });
    });
  }

  /* everything a day is computed from, for these people over [from, to] (ADR-058, ADR-061) */
  async inputs(db: Kysely<any>, refs: string[], from: string, to: string) {
    const facts = refs.length ? await db.selectFrom('hr_attendance_facts').selectAll().where('person_ref', 'in', refs).where('on_date', '>=', from).where('on_date', '<=', to).execute() : [];
    const res = refs.length ? await db.selectFrom('hr_day_resolutions').select(['person_ref', 'on_date', 'status', 'hours', 'signature']).where('person_ref', 'in', refs).where('on_date', '>=', from).where('on_date', '<=', to).execute() : [];
    const leaveSet = spread(await this.leave.approvedRanges(db, from, to), from, to);
    const missionSet = spread(await this.forms.approvedRanges(db, 'mission', from, to), from, to);
    const resolutions = new Map<string, DayResolution>(res.map((r: Row) => [`${r.person_ref}|${day(r.on_date)}`, { status: r.status, hours: r.hours === null ? null : Number(r.hours), signature: String(r.signature) }]));
    const factsOf = (ref: string, d: string): AttendanceFact[] => facts.filter((x: Row) => x.person_ref === ref && day(x.on_date) === d).map((x: Row) => ({ kind: x.kind, hours: x.hours === null ? null : Number(x.hours), source: x.source, incomplete: x.note === 'incomplete' }));
    /* ADR-063: the hours of the approved daily reports of a day, by their project */
    const siteByProject = (ref: string, d: string): Record<string, number> => {
      const o: Record<string, number> = {};
      for (const x of facts as Row[]) if (x.person_ref === ref && day(x.on_date) === d && x.source === 'site-report' && x.project_id && x.hours !== null) { const k = fromBin(x.project_id); o[k] = (o[k] ?? 0) + Number(x.hours); }
      return o;
    };
    return {
      factsOf, siteByProject, onLeave: (ref: string, d: string) => leaveSet.has(`${ref}|${d}`), onMission: (ref: string, d: string) => missionSet.has(`${ref}|${d}`),
      resolution: (ref: string, d: string) => resolutions.get(`${ref}|${d}`) ?? null,
    };
  }

  /* F-071: the rotations of these people (their own cycle replaces the company calendar on the days it covers) */
  async rotationsOf(db: Kysely<any>, refs: string[]): Promise<Map<string, Rotation[]>> {
    const out = new Map<string, Rotation[]>();
    if (!refs.length) return out;
    const rows = await db.selectFrom('hr_rotations').select(['person_ref', 'valid_from', 'valid_to', 'work_days', 'rest_days']).where('person_ref', 'in', refs).execute() as Row[];
    for (const r of rows) out.set(String(r.person_ref), [...(out.get(String(r.person_ref)) ?? []), { from: day(r.valid_from), to: r.valid_to ? day(r.valid_to) : null, workDays: Number(r.work_days), restDays: Number(r.rest_days) }]);
    return out;
  }
  private personCal<C extends Parameters<typeof rotationCalendar>[0]>(cal: C | null, rot: readonly Rotation[] | undefined, dates: readonly string[]): C | null {
    return cal && rot?.length ? rotationCalendar(cal, rot, dates) : cal;
  }

  /* F-073 (HR-2): the shift assignments of these people (ADR-063), to know each day's normal hours and night hours */
  private async shiftPlans(db: Kysely<any>, refs: string[]): Promise<Map<string, ShiftAssignment[]>> {
    const out = new Map<string, ShiftAssignment[]>();
    if (!refs.length) return out;
    const rows = await db.selectFrom('hr_assignments as a').leftJoin('hr_shifts as s', 's.id', 'a.shift_id').select(['a.person_ref', 'a.from_date', 'a.project_id', 'a.cost_center', 's.code', 's.start_time', 's.end_time', 's.break_minutes']).where('a.person_ref', 'in', refs).execute() as Row[];
    for (const r of rows) {
      const v: ShiftAssignment = { from: day(r.from_date), shift: r.code ? { code: String(r.code), start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5), breakMinutes: Number(r.break_minutes ?? 0) } : null, projectId: r.project_id ? fromBin(r.project_id) : null, costCenter: r.cost_center ?? null };
      out.set(String(r.person_ref), [...(out.get(String(r.person_ref)) ?? []), v]);
    }
    return out;
  }
  /* F-073: a present day with what it holds beyond its normal hours (only when there is something, so a day's view is
     unchanged otherwise) */
  private beyond(v: DayView, d: string, cal: Parameters<typeof normalHours>[1], plan: readonly ShiftAssignment[] | undefined): DayView {
    if (v.status !== 'present') return v;
    const shift = plan ? assignmentOn(plan, d)?.shift ?? null : null;
    const b = dayBeyond(v.hours, normalHours(d, cal, shift), v.restDay, shift);
    return b.overtime || b.night ? { ...v, ...(b.overtime ? { overtime: b.overtime } : {}), ...(b.night ? { night: b.night } : {}) } : v;
  }

  /* ADR-059, ADR-097 (HR-3): the people employed in a month, and the days of one person's month (for the month's approval,
     whoever approves); a day outside the employment is "not employed" */
  async activeOf(ctx: RequestContext): Promise<{ ref: string; name: string }[]> { return this.employees.activePeople(ctx, this.db(ctx)); }
  async peopleOf(ctx: RequestContext, month: string): Promise<{ ref: string; name: string }[]> {
    const dates = monthDates(month);
    return dates.length ? this.employees.employedPeople(ctx, this.db(ctx), dates[0]!, dates.at(-1)!) : [];
  }
  async monthFor(ctx: RequestContext, month: string, ref: string): Promise<DayView[] | null> {
    const dates = monthDates(month);
    const db = this.db(ctx);
    if (!dates.length) return null;
    const from = dates[0]!; const to = dates.at(-1)!;
    const p = (await this.employees.employedPeople(ctx, db, from, to)).find((x) => x.ref === ref);
    if (!p) return null;
    const cal = await this.calendars.company(db);
    const i = await this.inputs(db, [ref], from, to);
    const plan = (await this.shiftPlans(db, [ref])).get(ref);
    const pcal = this.personCal(cal as never, (await this.rotationsOf(db, [ref])).get(ref), dates) as unknown as typeof cal;
    return dates.map((d) => (employedOn(d, p.hireDate, p.endDate) ? this.beyond(attendanceDay(d, pcal, i.factsOf(ref, d), i.onLeave(ref, d), i.onMission(ref, d), i.resolution(ref, d)), d, pcal as never, plan) : NOT_EMPLOYED));
  }

  /* a month of days: mine, my team's, or everyone's (hr.attendance.view) */
  async month(ctx: RequestContext, month: string, view: 'mine' | 'team' | 'all'): Promise<{ month: string; dates: string[]; people: { ref: string; name: string; days: Record<string, DayView>; conflicts: number }[]; canAll: boolean; hasTeam: boolean }> {
    const dates = monthDates(month);
    if (!dates.length) throw new ProblemException(400, 'validation', 'A month (YYYY-MM or P1405-09)');
    const db = this.db(ctx); const me = this.me(ctx);
    const canAll = (await this.authz.check(ctx, 'hr.attendance.view', COMPANY)).allowed;
    const all = await this.employees.employedPeople(ctx, db, dates[0]!, dates.at(-1)!);
    const team = new Set(await this.company.reportsOf(db, me));
    const teamEmp = new Set((await this.employees.reportsWithoutAccount(db, me)).map((id) => `emp:${id}`));
    const hasTeam = team.size + teamEmp.size > 0;
    const people = view === 'mine' ? all.filter((p) => p.ref === me) : view === 'team' ? all.filter((p) => team.has(p.ref) || teamEmp.has(p.ref)) : canAll ? all : null;
    if (!people) throw new ProblemException(403, 'permission-denied', 'You do not have this permission');
    const from = dates[0]!; const to = dates.at(-1)!;
    const cal = await this.calendars.company(db);
    const refs = people.map((p) => p.ref);
    const i = await this.inputs(db, refs, from, to);
    const plans = await this.shiftPlans(db, refs);
    const rots = await this.rotationsOf(db, refs);
    return {
      month, dates, canAll, hasTeam,
      people: people.map((p) => {
        const days: Record<string, DayView> = {};
        let conflicts = 0;
        const pcal = this.personCal(cal as never, rots.get(p.ref), dates) as unknown as typeof cal;
        for (const d of dates) {
          const v = employedOn(d, p.hireDate, p.endDate) ? this.beyond(attendanceDay(d, pcal, i.factsOf(p.ref, d), i.onLeave(p.ref, d), i.onMission(p.ref, d), i.resolution(p.ref, d)), d, pcal as never, plans.get(p.ref)) : NOT_EMPLOYED;
          if (v.conflict) conflicts++;
          days[d] = v;
        }
        return { ref: p.ref, name: p.name, days, conflicts };
      }),
    };
  }
}
