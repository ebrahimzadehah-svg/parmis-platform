/* Attendance exceptions (ADR-061, H-2b part 2). An exception is a person's day with at least one conflict; every reason
   is shown at once, with what each source says. The person (or HR for someone without a computer) writes an
   explanation, which changes no source. The line manager (by the relation, checked again now) or HR decides the day's
   status and hours with a written reason, never for their own day; the sources stay as they are and the decision is
   bound to their fingerprint, so a source that changes afterwards makes it stale and the day an exception again.
   A locked month takes neither. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { daySignature, monthDates, type DayConflict, type ResolvedStatus } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { isLockedOn } from './periods';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from '../../company-core/public-api';
import { AttendanceService } from './attendance.service';
import { MonthService } from './month.service';

type Row = Record<string, any>;
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const now = () => new Date().toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => String(v instanceof Date ? v.toISOString() : v).slice(0, 10);

export interface ExceptionItem {
  ref: string; name: string; date: string;
  reasons: DayConflict[]; status: string; hours: number | null; resolved: boolean; stale: boolean;
  /* what each source says */
  sources: { groupEntry: { kind: string; hours: number | null } | null; reports: { count: number; hours: number }; device: { hours: number | null; incomplete: boolean } | null; leave: boolean; mission: boolean };
  explanation: { text: string; by: string | null; at: string } | null;
  decision: { status: string; hours: number | null; reason: string; by: string; at: string } | null;
  canExplain: boolean; canDecide: boolean;
}

@Injectable()
export class ExceptionService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AttendanceService) private readonly attendance: AttendanceService,
    @Inject(MonthService) private readonly months: MonthService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext): string { return ctx.actor.kind === 'user' ? ctx.actor.userId : ''; }

  /* the exceptions of a month: mine, my team's or everyone's (the attendance view's rules); settled ones on request */
  async list(ctx: RequestContext, month: string, view: 'mine' | 'team' | 'all', settled: boolean): Promise<{ month: string; locked: boolean; items: ExceptionItem[] }> {
    const db = this.db(ctx); const me = this.me(ctx);
    const m = await this.attendance.month(ctx, month, view);
    const locked = await this.months.locked(db, month);
    const hrManage = (await this.authz.check(ctx, 'hr.attendance.manage', COMPANY)).allowed;
    const picked: { ref: string; name: string; date: string }[] = [];
    for (const p of m.people) for (const d of m.dates) { const v = p.days[d]!; if (v.conflicts.length || (settled && v.resolved)) picked.push({ ref: p.ref, name: p.name, date: d }); }
    const refs = [...new Set(picked.map((x) => x.ref))];
    const from = m.dates[0]!; const to = m.dates.at(-1)!;
    const i = await this.attendance.inputs(db, refs, from, to);
    const notes = refs.length ? await db.selectFrom('hr_day_notes').selectAll().where('person_ref', 'in', refs).where('on_date', '>=', from).where('on_date', '<=', to).execute() : [];
    const decs = refs.length ? await db.selectFrom('hr_day_resolutions').selectAll().where('person_ref', 'in', refs).where('on_date', '>=', from).where('on_date', '<=', to).execute() : [];
    const decide = new Map<string, boolean>();
    for (const r of refs) decide.set(r, !locked && (await this.months.mayApprove(ctx, db, r)));
    const items: ExceptionItem[] = picked.map(({ ref, name, date }) => {
      const v = m.people.find((p) => p.ref === ref)!.days[date]!;
      const f = i.factsOf(ref, date);
      const g = f.find((x) => x.source === 'group-entry');
      const reps = f.filter((x) => x.source === 'site-report');
      const dev = f.filter((x) => x.source === 'device');
      const n = notes.find((x: Row) => x.person_ref === ref && day(x.on_date) === date);
      const r = decs.find((x: Row) => x.person_ref === ref && day(x.on_date) === date);
      return {
        ref, name, date, reasons: v.conflicts, status: v.status, hours: v.hours, resolved: v.resolved, stale: v.stale,
        sources: {
          groupEntry: g ? { kind: g.kind, hours: g.hours } : null,
          reports: { count: reps.length, hours: reps.reduce((a, x) => a + (x.hours ?? 0), 0) },
          device: dev.length ? { hours: dev.some((x) => x.hours !== null) ? dev.reduce((a, x) => a + (x.hours ?? 0), 0) : null, incomplete: dev.some((x) => x.incomplete) } : null,
          leave: i.onLeave(ref, date), mission: i.onMission(ref, date),
        },
        explanation: n ? { text: n.note, by: n.updated_by ? fromBin(n.updated_by) : null, at: String(n.updated_at) } : null,
        decision: r ? { status: r.status, hours: r.hours === null ? null : Number(r.hours), reason: r.reason, by: fromBin(r.decided_by), at: String(r.decided_at) } : null,
        canExplain: !locked && (ref === me || hrManage), canDecide: decide.get(ref) ?? false,
      };
    });
    return { month, locked, items };
  }

  private async open(ctx: RequestContext, db: Kysely<any>, ref: string, date: string) {
    if (!ISO.test(date)) throw new ProblemException(400, 'validation', 'A date');
    if (await isLockedOn(db, date)) throw new ProblemException(409, 'month-locked', 'This month is locked');
    const days = await this.attendance.monthFor(ctx, date.slice(0, 7), ref);
    const v = days?.find((_, k) => monthDates(date.slice(0, 7))[k] === date);
    if (!v) throw new ProblemException(404, 'not-found', 'No such person or day');
    return v;
  }

  /* the person's explanation (or HR's for them): no source changes */
  async explain(ctx: RequestContext, ref: string, date: string, text: string): Promise<void> {
    const db = this.db(ctx); const me = this.me(ctx);
    if (ref !== me && !(await this.authz.check(ctx, 'hr.attendance.manage', COMPANY)).allowed) throw new ProblemException(403, 'permission-denied', 'You do not have this permission');
    const v = await this.open(ctx, db, ref, date);
    if (!v.conflicts.length && !v.resolved) throw new ProblemException(409, 'not-an-exception', 'This day has no conflict to explain');
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_day_notes').where('person_ref', '=', ref).where('on_date', '=', date).execute();
      await trx.insertInto('hr_day_notes').values({ id: toBin(uuidv7()), person_ref: ref, on_date: date, note: text, created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.exception.explain', objectModule: 'hr', objectType: 'attendance-day', objectId: uuidv7(), changes: { ref, date, text } });
    });
  }

  /* the decision of the line manager or HR, with its reason, bound to the sources as they are now */
  async decide(ctx: RequestContext, ref: string, date: string, status: ResolvedStatus, hours: number | null, reason: string): Promise<void> {
    const db = this.db(ctx); const me = this.me(ctx);
    if (!(await this.months.mayApprove(ctx, db, ref))) throw new ProblemException(403, 'permission-denied', 'Only the line manager or HR decides, never for their own day');
    const v = await this.open(ctx, db, ref, date);
    if (!v.conflicts.length && !v.resolved) throw new ProblemException(409, 'not-an-exception', 'This day has no conflict to decide');
    if (status === 'present' && (hours === null || hours <= 0)) throw new ProblemException(400, 'validation', 'Hours for a present day', {}, [{ path: 'hours', message: 'required' }]);
    const i = await this.attendance.inputs(db, [ref], date, date);
    const signature = daySignature(i.factsOf(ref, date), i.onLeave(ref, date), i.onMission(ref, date));
    const before = await db.selectFrom('hr_day_resolutions').select(['status', 'hours', 'reason']).where('person_ref', '=', ref).where('on_date', '=', date).executeTakeFirst();
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('hr_day_resolutions').where('person_ref', '=', ref).where('on_date', '=', date).execute();
      await trx.insertInto('hr_day_resolutions').values({ id: toBin(uuidv7()), person_ref: ref, on_date: date, status, hours: status === 'present' ? hours : null, reason, signature, decided_by: toBin(me), decided_at: now(), created_by: toBin(me), updated_by: toBin(me) }).execute();
      await this.audit.record(trx, ctx, { action: 'hr.exception.decide', objectModule: 'hr', objectType: 'attendance-day', objectId: uuidv7(), changes: { ref, date, reasons: v.conflicts, before: before ?? null, after: { status, hours, reason } } });
    });
  }
}
