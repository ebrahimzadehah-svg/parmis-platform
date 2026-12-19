/* Client reporting (F-013, F-028, F-111, F-080; legacy wk.js wprHtml, final.js mprHtml sections, the progress report
   with photos, the HSE report): what the project already holds, put together for a week or a month and printed for the
   client. Read only, from the owners: the schedule's calculated activities and progress points (project controls), the
   approved daily reports and the stoppage log (site), the documents and the client's answers (engineering), the letters
   waiting for the client (correspondence) and the goods received (inventory). Rights: whoever may read the project's
   site reports. The rules are pure, in @pax/domain client-report.ts. */
import { Inject, Injectable } from '@nestjs/common';
import { fromBin, toBin } from '@pax/db';
import { albumByActivity, periodSite, stoppageDays, weeklyReport, weekStartOf, type DailyReportContent, type ReportDay } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { ProblemException } from '../../../kernel/problem';
import { CorrespondenceService } from '../../correspondence/public-api';
import { EngineeringService } from '../../engineering/public-api';
import { InventoryService } from '../../inventory/public-api';
import { ScheduleService } from '../../project-controls/public-api';
import { SiteService } from './site.service';

type Row = Record<string, any>;
const day = (v: unknown) => (v === null || v === undefined ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const safe = async <T>(f: () => Promise<T>, d: T): Promise<T> => { try { return await f(); } catch { return d; } };
const denied = () => new ProblemException(403, 'permission-denied', 'Reading the client reports needs the right to see the project\'s site reports');

@Injectable()
export class SiteClientReportService {
  constructor(
    @Inject(SiteService) private readonly site: SiteService,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
    @Inject(EngineeringService) private readonly engineering: EngineeringService,
    @Inject(CorrespondenceService) private readonly letters: CorrespondenceService,
    @Inject(InventoryService) private readonly inventory: InventoryService,
  ) {}

  /* one row per approved report of the period: its people, man-hours, stoppages, photos, the activities it touched,
     problems, deliveries (named from the project's materials) and the safety counts of its conditions */
  private async days(a: Awaited<ReturnType<SiteService['projectAccess']>>, projectId: string, from: string, to: string): Promise<ReportDay[]> {
    const rows = await a.db.selectFrom('site_daily_reports as r').innerJoin('site_report_units as u', 'u.id', 'r.unit_id').select(['r.id', 'r.report_date', 'r.people', 'r.man_hours', 'r.stoppage_hours', 'r.content', 'u.unit_key'])
      .where('r.project_id', '=', toBin(projectId)).where('r.status', '=', 'approved').where('r.report_date', '>=', from).where('r.report_date', '<=', to).orderBy('r.report_date').limit(5000).execute() as Row[];
    const items = new Map(((await a.db.selectFrom('site_work_items').select(['id', 'activity_id']).where('project_id', '=', toBin(projectId)).execute()) as Row[]).map((i) => [fromBin(i.id), i.activity_id ? fromBin(i.activity_id) : null]));
    const mats = new Map(((await a.db.selectFrom('site_materials').select(['id', 'name', 'measure_unit']).where('project_id', '=', toBin(projectId)).execute()) as Row[]).map((m) => [fromBin(m.id), m]));
    return rows.map((r) => {
      const c = json<DailyReportContent>(r.content);
      const acts = [...c.work.map((w) => (w.workItemId ? items.get(w.workItemId) ?? null : w.free?.activityId ?? null)), ...c.completed].filter((x): x is string => !!x);
      return {
        reportId: fromBin(r.id), date: day(r.report_date)!, unit: r.unit_key, people: Number(r.people), manHours: Number(r.man_hours), stoppageHours: Number(r.stoppage_hours), photos: c.photos ?? [],
        activityIds: [...new Set(acts)], problems: c.notes?.problems ?? null,
        deliveries: (c.deliveries ?? []).filter((x) => typeof x.quantity === 'number').map((x) => { const m = x.materialId ? mats.get(x.materialId) : null; return { name: m ? String(m.name) : x.name ?? '—', quantity: x.quantity, unit: m ? String(m.measure_unit) : x.unit ?? null }; }),
        lti: c.conditions?.lti ?? 0, incidents: c.conditions?.incidents ?? 0, nearMiss: c.conditions?.nearMiss ?? 0,
      };
    });
  }

  private async access(ctx: RequestContext, projectId: string) {
    const a = await this.site.projectAccess(ctx, projectId);
    if (!a.view && !a.approve) throw denied();
    return a;
  }

  /* the month's (or any period's) sections from site, HSE counts, engineering, materials and photos */
  async period(ctx: RequestContext, projectId: string, from: string, to: string) {
    const a = await this.access(ctx, projectId);
    if (to < from) throw new ProblemException(400, 'validation', 'The end is on or after the start', {}, [{ path: 'to', message: 'order' }]);
    const days = await this.days(a, projectId, from, to);
    const facts = await safe(() => this.schedule.reportFacts(a.db, projectId), { activities: [], points: [] });
    const names = new Map(facts.activities.map((x) => [x.id, { code: x.code, name: x.name }]));
    const stops = (await a.db.selectFrom('site_stoppages').selectAll().where('project_id', '=', toBin(projectId)).where('status', '!=', 'void').where('started_on', '<=', to).orderBy('started_on').execute() as Row[])
      .filter((s) => !s.ended_on || day(s.ended_on)! >= from)
      .map((s) => ({ number: s.number, cause: s.cause, title: s.title, startedOn: day(s.started_on)!, endedOn: day(s.ended_on), status: s.status, days: stoppageDays(day(s.started_on)!, day(s.ended_on), to) }));
    const receipts = await safe(() => this.inventory.receiptsBetween(a.db, projectId, from, to), []);
    return {
      from, to, project: { id: projectId, code: a.p.code, name: a.p.name, legalEntityId: a.scope.legalEntityId },
      site: periodSite(days, from, to), stoppages: stops,
      engineering: await safe(() => this.engineering.periodDocuments(a.db, projectId, from, to), null),
      receipts,
      album: albumByActivity(days, from, to).map((g) => ({ ...g, activity: g.activityId ? names.get(g.activityId) ?? null : null })),
      progress: { start: facts.points.filter((p) => p.date < from).at(-1) ?? null, end: facts.points.filter((p) => p.date <= to).at(-1) ?? null },
    };
  }

  /* the weekly progress and client report (legacy wprHtml) */
  async weekly(ctx: RequestContext, projectId: string, date: string) {
    const a = await this.access(ctx, projectId);
    const country = a.scope.legalEntityId ? ((await a.db.selectFrom('core_legal_entities').select('country').where('id', '=', toBin(a.scope.legalEntityId)).executeTakeFirst()) as Row | undefined)?.country : null;
    const ws = weekStartOf(date, country === 'IR' ? 'saturday' : 'monday');
    const today = new Date().toISOString().slice(0, 10);
    const asOf = today < ws ? ws : today;
    const facts = await safe(() => this.schedule.reportFacts(a.db, projectId), { activities: [], points: [] });
    const w = weeklyReport(facts.activities, facts.points, ws, asOf);
    const days = await this.days(a, projectId, w.from, w.to);
    const stops = (await a.db.selectFrom('site_stoppages').select(['status', 'started_on', 'ended_on']).where('project_id', '=', toBin(projectId)).where('status', '!=', 'void').where('started_on', '<=', w.to).execute() as Row[]).filter((s) => !s.ended_on || day(s.ended_on)! >= w.from).length;
    return {
      ...w, project: { id: projectId, code: a.p.code, name: a.p.name, legalEntityId: a.scope.legalEntityId }, firstDay: country === 'IR' ? 'saturday' : 'monday',
      site: periodSite(days, w.from, w.to), stoppages: stops,
      followUps: await safe(() => this.letters.awaitingReply(a.db, a.scope.legalEntityId, projectId), { waiting: 0, overdue: 0 }),
      photos: days.flatMap((d) => d.photos.map((f) => ({ fileId: f, reportId: d.reportId, date: d.date }))).slice(0, 12),
    };
  }
}
