/* The project schedule (docs/modules/project-controls.md; PHASE6_PLAN 6.1). Access: company-core decides, on THIS project
   (PERMISSION_MODEL 4; a schedule outside the caller's projects is "not found", scenario 7). Every save validates and
   calculates on the server with the verified engine (packages/domain scheduling: D-01 cycles and D-02 zero durations are
   rejected; progress C-32..C-37 with D-03) and keeps the result with the schedule; nothing is saved when the schedule is
   not valid. Two ways to save: the whole schedule (schedule.manage) or only progress at a data date (progress.update),
   both version guarded. Every save with a data date records a progress point (D-07) for the actual S-curve. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { applyVariation, calculateSchedule, variationBaseline, type BaselineEntry, type ScheduleInput, type ScheduledActivity, type ScheduleTotals } from '@pax/domain';
import { hasEntitlement, type BaselineResponseBody, type CreateBaselineBody, type ProgressDecisionBody, type ProgressPolicyBody, type RequestContext, type SaveProgressBody, type SaveScheduleBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { OutboxService } from '../../jobs/public-api';
import { IdentityService } from '../../identity/public-api';
import { NotificationService } from '../../notification/public-api';
import { PlatformService } from '../../platform/public-api';
import { CostService } from './cost.service';
import { PeriodService, periodClosed, type PeriodView } from './period.service';
import { ResourceService, type OverheadView, type ResourceView } from './resource.service';
import { physicalFor } from './physical';

/* Recorded with every result so a later engine change can be told apart */
export const SCHEDULE_ENGINE = 'cpm-v2+golden-03+progress';
const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const invalid = (issues: { code: string; activityIds: string[] }[]) => new ProblemException(422, 'schedule-invalid', 'The schedule is not valid', {}, issues.map((i) => ({ path: i.code, message: i.activityIds.join(',') })));

type Cal = 'all' | 'fri' | 'thufri';
type Row = Record<string, any>;
/* F-006: 'stages' = stages reached recorded in project controls; 'procurement' = the procurement module's order stages */
export type ProgressSource = 'site' | 'engineering' | 'procurement' | 'stages';
const MODULE_SOURCES: ProgressSource[] = ['site', 'engineering', 'procurement'];
export interface ReportedItem { activityId: string; percent: number; actualStart: string | null; actualFinish: string | null; detail?: unknown }
interface CalendarRow { id: string; name: string; workdays: number[]; holidays: string[]; extraWorkdays: string[] }
type WeightMode = 'duration' | 'manual' | 'cost' | 'physical';
interface Settings {
  startDate: string; calendar: Cal; holidays: string[]; deadline: string | null; dataDate: string | null;
  /* PC-9 */
  workdays: number[] | null; extraWorkdays: string[]; calendars: CalendarRow[]; weightMode: WeightMode;
}
interface Step { name: string; weight: number; done: boolean }
/* progress of an activity measured by weighted steps (P6 activity steps) */
const stepsPct = (steps: Step[] | null) => { if (!steps?.length) return null; const w = steps.reduce((n, x) => n + x.weight, 0); return w > 0 ? Math.round((steps.filter((x) => x.done).reduce((n, x) => n + x.weight, 0) / w) * 10000) / 100 : null; };
export interface Act {
  id: string; parentId: string | null; code: string; name: string; durationDays: number; milestone: boolean; milestoneKind: 'start' | 'finish' | null;
  constraint: { type: string; date: string | null } | null; predecessors: { id: string; type: string; lagDays: number }[];
  progress: number; actualStart: string | null; actualFinish: string | null;
  /* PC-5 */
  responsible: Responsible | null; phase: Phase | null; evidenceRef: string | null; evidenceUrl: string | null;
  /* PC-6 */
  internalDays: number | null; resources: { resourceId: string; unitsPerDay: number | null; quantity: number | null }[];
  /* PC-9 */
  calendarId: string | null; weight: number | null; steps: Step[] | null;
  /* F-001 */
  contractItem: string | null; remainingDays: number | null; resumeDate: string | null; note: string | null;
}
type Responsible = 'employer' | 'contractor' | 'consultant' | 'other';
type Phase = 'G' | 'E' | 'P' | 'C';

type Dates = Record<string, { start: string; finish: string }>;
export interface BaselineInfo {
  id: string; number: number; reason: string; note: string | null; status: string; isCurrent: boolean; scheduleVersion: number; finish: string; activities: number;
  responseCode: string | null; responseRef: string | null; responseDate: string | null; createdAt: string;
}
export interface ScheduleView {
  schedule: null | (Settings & { weights?: Record<string, number> | null; version: number; calculatedAt: string | null; finish: string | null; engine: string | null; totals: ScheduleTotals | null; progressPoints: { dataDate: string; planned: number; actual: number; forecastFinish: string; currency: string | null; bac: number | null; pv: number | null; ev: number | null; ac: number | null; eac: number | null }[] });
  activities: (Act & { result: ScheduledActivity | null })[];
  baselines: BaselineInfo[];
  /* dates of the current baseline, so the browser calculates variances exactly like the server */
  currentBaseline: null | { id: string; number: number; dates: Dates };
  canManage: boolean;
  canProgress: boolean;
  canBaseline: boolean;
  /* the project's contract scope (company-core): activities of a section outside it are done by others */
  contractScope: string[];
  /* PC-6: the project's resources (prices only with cost.view) and overhead rows */
  resources: ResourceView[]; overheads: OverheadView[]; canResources: boolean; canCost: boolean;
  /* PC-8: the closed period and who may close it */
  period: PeriodView; canClose: boolean;
}

function engineInput(s: Settings, acts: Act[], baseline: Dates | null = null, weights: Record<string, number> | null = null): ScheduleInput {
  return {
    start: s.startDate, calendar: { mode: s.calendar, holidays: s.holidays, workdays: s.workdays, extraWorkdays: s.extraWorkdays }, deadline: s.deadline, dataDate: s.dataDate, baseline,
    calendars: s.calendars.map((c) => ({ id: c.id, mode: 'all', holidays: c.holidays, workdays: c.workdays, extraWorkdays: c.extraWorkdays })), weights,
    activities: acts.map((a) => ({
      id: a.id, name: a.name, parentId: a.parentId, durationDays: a.milestone ? 0 : a.durationDays, milestone: a.milestone, milestoneKind: a.milestoneKind ?? undefined,
      predecessors: a.predecessors as ScheduleInput['activities'][number]['predecessors'], constraint: (a.constraint as ScheduleInput['activities'][number]['constraint']) ?? null,
      progress: a.actualFinish ? 1 : a.progress / 100, actualStart: a.actualStart, actualFinish: a.actualFinish, calendarId: a.calendarId,
      remainingDays: a.remainingDays, resumeDate: a.resumeDate,
    })),
  };
}

@Injectable()
export class ScheduleService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(ResourceService) private readonly resourceService: ResourceService,
    @Inject(CostService) private readonly costService: CostService,
    @Inject(PeriodService) private readonly periods: PeriodService,
    @Inject(PlatformService) private readonly platform: PlatformService,
    @Inject(NotificationService) private readonly notifications: NotificationService,
    @Inject(IdentityService) private readonly identity: IdentityService,
  ) {}

  /* PC-8: nothing on or before the closed date may change: no data date in it, no actual date into or out of it */
  private static checkLock(lock: string | null, dataDate: string | null, storedDataDate: string | null, before: Act[], after: Act[]) {
    if (!lock) return;
    /* the data date cannot be moved into the closed period; while it stays in it (just after closing), the plan may be
       edited but no progress may change until the next data date */
    if (dataDate && dataDate <= lock && dataDate !== storedDataDate) throw periodClosed(lock);
    if (dataDate && dataDate <= lock) {
      const was = new Map(before.map((b) => [b.id, b]));
      for (const a of after) { const b = was.get(a.id); if (b ? b.progress !== a.progress : a.progress > 0) throw periodClosed(lock); }
    }
    const now = new Map(after.map((a) => [a.id, a]));
    const inside = (d: string | null | undefined) => Boolean(d && d <= lock);
    for (const b of before) {
      const a = now.get(b.id);
      const sDiff = (a?.actualStart ?? null) !== b.actualStart; const fDiff = (a?.actualFinish ?? null) !== b.actualFinish;
      if ((sDiff && (inside(b.actualStart) || inside(a?.actualStart))) || (fDiff && (inside(b.actualFinish) || inside(a?.actualFinish)))) throw periodClosed(lock);
      /* a finished activity of the closed period keeps its progress */
      if (inside(b.actualFinish) && a && a.progress !== b.progress && !a.actualFinish) throw periodClosed(lock);
    }
    for (const a of after) if (!before.some((b) => b.id === a.id) && (inside(a.actualStart) || inside(a.actualFinish))) throw periodClosed(lock);
  }

  /* the earned value at the data date for its progress point (PC-7); never blocks a save */
  private async evmOf(trx: Transaction<any>, projectId: string, st: Settings, result: { activities: ScheduledActivity[]; totals: ScheduleTotals }, acts: Act[]) {
    if (!st.dataDate) return null;
    try { return await this.costService.snapshot(trx, projectId, { start: st.startDate, calendar: st.calendar, holidays: st.holidays, dataDate: st.dataDate }, result, acts); }
    catch { return null; }
  }

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  /* The project must be visible, then the permission must cover it (404 outside the caller's scope) */
  private async project(ctx: RequestContext, projectId: string, permission: string) {
    const p = await this.company.getProject(ctx, projectId);
    const record = { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    await this.authz.assert(ctx, permission, record);
    return { project: p, record };
  }

  /* the settings of a stored schedule, with its activity calendars */
  private async settingsOf(db: Kysely<any> | Transaction<any>, s: Record<string, any>, dataDate?: string | null): Promise<Settings> {
    return {
      startDate: day(s.start_date)!, calendar: s.calendar_mode, holidays: json<string[]>(s.holidays), deadline: day(s.deadline), dataDate: dataDate === undefined ? day(s.data_date) : dataDate,
      workdays: s.workdays ? json<number[]>(s.workdays) : null, extraWorkdays: s.extra_workdays ? json<string[]>(s.extra_workdays) : [], weightMode: s.weight_mode ?? 'duration',
      calendars: await this.calendarsOf(db, fromBin(s.project_id)),
    };
  }

  private async calendarsOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<CalendarRow[]> {
    return (await db.selectFrom('pc_calendars').selectAll().where('project_id', '=', toBin(projectId)).orderBy('sort').execute())
      .map((c) => ({ id: fromBin(c.id), name: c.name, workdays: json<number[]>(c.workdays), holidays: json<string[]>(c.holidays), extraWorkdays: json<string[]>(c.extra_workdays) }));
  }

  /* PC-9: the weights of the progress: manual weights, or each activity's budget (resources × price, in the cost base
     currency; amounts without a rate are left out); null for the legacy duration weighting */
  private async weightsFor(db: Kysely<any> | Transaction<any>, projectId: string, st: Settings, acts: Act[]): Promise<Record<string, number> | null> {
    if (st.weightMode === 'manual') { const w = Object.fromEntries(acts.filter((a) => (a.weight ?? 0) > 0).map((a) => [a.id, a.weight!])); return Object.keys(w).length ? w : null; }
    /* F-006: the approved three-level weight set (budgets for its cost shares) */
    if (st.weightMode === 'physical') { const p = await physicalFor(db, projectId, acts, await this.costWeights(db, projectId, acts)); return p && Object.keys(p.weights).length ? p.weights : null; }
    if (st.weightMode !== 'cost') return null;
    return this.costWeights(db, projectId, acts);
  }

  /* each activity's budget (resources × price, in the cost base currency; amounts without a rate are left out) */
  async costWeights(db: Kysely<any> | Transaction<any>, projectId: string, acts: Act[]): Promise<Record<string, number> | null> {
    const res = new Map((await db.selectFrom('pc_resources').select(['id', 'unit_price', 'currency']).where('project_id', '=', toBin(projectId)).execute()).map((r) => [fromBin(r.id), { price: r.unit_price === null ? null : Number(r.unit_price), currency: r.currency }]));
    const cs = await db.selectFrom('pc_cost_settings').select(['base_currency', 'rates']).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    const base = cs?.base_currency ?? null; const rates = cs ? json<Record<string, number>>(cs.rates) : {};
    const out: Record<string, number> = {};
    for (const a of acts) {
      const days = Math.max(1, Math.round(a.internalDays && a.internalDays > 0 ? a.internalDays : a.durationDays));
      let v = 0;
      for (const x of a.resources) {
        const r = res.get(x.resourceId); if (!r || r.price === null) continue;
        const k = base === null || r.currency === base ? 1 : rates[r.currency]; if (!k) continue;
        v += ((x.unitsPerDay ?? 0) * days + (x.quantity ?? 0)) * r.price * k;
      }
      if (v > 0) out[a.id] = v;
    }
    return Object.keys(out).length ? out : null;
  }

  private async load(db: Kysely<any> | Transaction<any>, scheduleId: Buffer): Promise<Act[]> {
    const acts = await db.selectFrom('pc_activities').selectAll().where('schedule_id', '=', scheduleId).orderBy('sort').execute();
    const rels = await db.selectFrom('pc_relationships').selectAll().where('schedule_id', '=', scheduleId).execute();
    const asg = await db.selectFrom('pc_assignments').selectAll().where('schedule_id', '=', scheduleId).orderBy('sort').execute();
    return acts.map((a) => {
      const id = fromBin(a.id);
      return {
        id, parentId: a.parent_id ? fromBin(a.parent_id) : null, code: a.code, name: a.name, durationDays: Number(a.duration_days),
        milestone: Boolean(a.milestone), milestoneKind: a.milestone_kind, constraint: a.constraint_type ? { type: a.constraint_type, date: day(a.constraint_date) } : null,
        predecessors: rels.filter((r) => fromBin(r.to_activity_id) === id).map((r) => ({ id: fromBin(r.from_activity_id), type: r.type, lagDays: Number(r.lag_days) })),
        progress: Number(a.progress ?? 0), actualStart: day(a.actual_start), actualFinish: day(a.actual_finish),
        responsible: a.responsible ?? null, phase: a.phase ?? null, evidenceRef: a.evidence_ref ?? null, evidenceUrl: a.evidence_url ?? null,
        internalDays: a.internal_days === null || a.internal_days === undefined ? null : Number(a.internal_days),
        resources: asg.filter((x) => fromBin(x.activity_id) === id).map((x) => ({ resourceId: fromBin(x.resource_id), unitsPerDay: x.units_per_day === null ? null : Number(x.units_per_day), quantity: x.quantity === null ? null : Number(x.quantity) })),
        calendarId: a.calendar_id ? fromBin(a.calendar_id) : null, weight: a.weight === null || a.weight === undefined ? null : Number(a.weight), steps: a.steps ? json<Step[]>(a.steps) : null,
        contractItem: a.contract_item ?? null, remainingDays: a.remaining_days === null || a.remaining_days === undefined ? null : Number(a.remaining_days), resumeDate: day(a.resume_date), note: a.note ?? null,
      };
    });
  }

  async get(ctx: RequestContext, projectId: string): Promise<ScheduleView> {
    const { project, record } = await this.project(ctx, projectId, 'project-controls.schedule.view');
    const contractScope = project.contractScope;
    const canManage = (await this.authz.check(ctx, 'project-controls.schedule.manage', record)).allowed;
    const canProgress = canManage || (await this.authz.check(ctx, 'project-controls.progress.update', record)).allowed;
    const canBaseline = (await this.authz.check(ctx, 'project-controls.baseline.manage', record)).allowed;
    const canResources = (await this.authz.check(ctx, 'project-controls.resources.manage', record)).allowed;
    const canCost = (await this.authz.check(ctx, 'project-controls.cost.view', record)).allowed;
    const db = this.db(ctx);
    const canClose = (await this.authz.check(ctx, 'project-controls.period.close', record)).allowed;
    const res = { ...(await this.resourceService.ofProject(db, projectId, canCost)), canResources, canCost, period: await this.periods.view(db, projectId), canClose };
    const s = await db.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return { schedule: null, activities: [], baselines: [], currentBaseline: null, canManage, canProgress, canBaseline, contractScope, ...res };
    const acts = await this.load(db, s.id);
    const st = await this.settingsOf(db, s);
    /* cost weights are shared as shares of one (the browser needs them for its live calculation; no amounts) */
    const cw = st.weightMode === 'cost' || st.weightMode === 'physical' ? await this.weightsFor(db, projectId, st, acts) : null;
    const cwSum = cw ? Object.values(cw).reduce((n, v) => n + v, 0) : 0;
    const weights = cw && cwSum > 0 ? Object.fromEntries(Object.entries(cw).map(([k, v]) => [k, v / cwSum])) : null;
    const calc = json<{ activities: ScheduledActivity[]; totals?: ScheduleTotals } | null>(s.calc_result);
    const results = new Map((calc?.activities ?? []).map((a) => [a.id, a]));
    const points = await db.selectFrom('pc_progress_points').select(['data_date', 'planned_pct', 'actual_pct', 'forecast_finish', 'currency', 'bac', 'pv', 'ev', 'ac', 'eac']).where('schedule_id', '=', s.id).orderBy('data_date').execute();
    const n = (v: unknown) => (v === null || v === undefined ? null : Number(v));
    return {
      schedule: {
        version: Number(s.version), ...st, weights,
        calculatedAt: s.calc_at ? `${String(s.calc_at).replace(' ', 'T')}Z` : null, finish: day(s.calc_finish), engine: s.calc_engine, totals: calc?.totals ?? null,
        /* earned value figures only for those who may see costs */
        progressPoints: points.map((p) => ({ dataDate: day(p.data_date)!, planned: Number(p.planned_pct), actual: Number(p.actual_pct), forecastFinish: day(p.forecast_finish)!,
          currency: canCost ? p.currency ?? null : null, bac: canCost ? n(p.bac) : null, pv: canCost ? n(p.pv) : null, ev: canCost ? n(p.ev) : null, ac: canCost ? n(p.ac) : null, eac: canCost ? n(p.eac) : null })),
      },
      activities: acts.map((a) => ({ ...a, result: results.get(a.id) ?? null })),
      baselines: (await db.selectFrom('pc_baselines').select(['id', 'number', 'reason', 'note', 'status', 'is_current', 'schedule_version', 'finish', 'snapshot', 'response_code', 'response_ref', 'response_date', 'created_at']).where('schedule_id', '=', s.id).orderBy('number', 'desc').execute())
        .map((b) => ({ id: fromBin(b.id), number: Number(b.number), reason: b.reason, note: b.note, status: b.status, isCurrent: Boolean(b.is_current), scheduleVersion: Number(b.schedule_version), finish: day(b.finish)!,
          activities: json<unknown[]>(b.snapshot).length, responseCode: b.response_code, responseRef: b.response_ref, responseDate: day(b.response_date), createdAt: `${String(b.created_at).replace(' ', 'T')}Z` })),
      currentBaseline: await this.currentBaseline(db, s.id),
      canManage, canProgress, canBaseline, contractScope, ...res,
    };
  }

  /* F-006: the activities of a project's schedule (empty without one) */
  async activitiesOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<{ acts: Act[]; weightMode: WeightMode }> {
    const s = await db.selectFrom('pc_schedules').select(['id', 'weight_mode']).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    return s ? { acts: await this.load(db, s.id), weightMode: s.weight_mode ?? 'duration' } : { acts: [], weightMode: 'duration' };
  }
  /* F-006: the schedule calculated again after the weights in force changed (no new schedule version) */
  async recalcProject(trx: Transaction<any>, projectId: string): Promise<void> {
    const s = await trx.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
    if (s) await this.recalc(trx, s);
  }

  /* F-012: the stored schedule as the engine reads it (the risk simulation), with the activities' codes; null without one */
  async engineInputOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<{ input: ScheduleInput; activities: { id: string; code: string; name: string; parentId: string | null; milestone: boolean }[] } | null> {
    const s = await db.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return null;
    const acts = await this.load(db, s.id);
    if (!acts.length) return null;
    const st = await this.settingsOf(db, s);
    return { input: engineInput(st, acts, null, await this.weightsFor(db, projectId, st, acts)), activities: acts.map((a) => ({ id: a.id, code: a.code, name: a.name, parentId: a.parentId, milestone: a.milestone })) };
  }

  private async currentBaseline(db: Kysely<any> | Transaction<any>, scheduleId: Buffer): Promise<{ id: string; number: number; dates: Dates } | null> {
    const b = await db.selectFrom('pc_baselines').select(['id', 'number', 'snapshot']).where('schedule_id', '=', scheduleId).where('is_current', '=', true).executeTakeFirst();
    if (!b) return null;
    const dates: Dates = {};
    for (const a of json<{ id: string; start: string; finish: string; summary: boolean }[]>(b.snapshot)) if (!a.summary) dates[a.id] = { start: a.start, finish: a.finish };
    return { id: fromBin(b.id), number: Number(b.number), dates };
  }

  /* After the current baseline changes: the same schedule calculated again against it (no new schedule version) */
  private async recalc(trx: Transaction<any>, s: Record<string, any>) {
    const acts = await this.load(trx, s.id);
    if (!acts.length) return;
    const settings = await this.settingsOf(trx, s);
    const result = calculateSchedule(engineInput(settings, acts, (await this.currentBaseline(trx, s.id))?.dates ?? null, await this.weightsFor(trx, fromBin(s.project_id), settings, acts)));
    if (!result.ok) return;
    await trx.updateTable('pc_schedules').set({ calc_at: instant(new Date()), calc_result: JSON.stringify({ activities: result.activities, totals: result.totals }) }).where('id', '=', s.id).execute();
  }

  /* Rev.0, Rev.1 …: the current calculated dates of the saved schedule, frozen */
  async createBaseline(ctx: RequestContext, projectId: string, body: CreateBaselineBody, actorUserId: string): Promise<{ id: string; number: number }> {
    await this.project(ctx, projectId, 'project-controls.baseline.manage');
    return this.db(ctx).transaction().execute(async (trx) => {
      const s = await trx.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (!s) throw new ProblemException(404, 'not-found', 'Not found');
      const calc = json<{ activities: ScheduledActivity[] } | null>(s.calc_result);
      const acts = await this.load(trx, s.id);
      if (!calc || !acts.length) throw new ProblemException(409, 'invalid-state', 'Save a schedule with activities first');
      const res = new Map(calc.activities.map((a) => [a.id, a]));
      const snapshot = acts.map((a) => { const r = res.get(a.id); return { id: a.id, code: a.code, name: a.name, start: r?.earlyStart ?? day(s.start_date), finish: r?.earlyFinish ?? day(s.start_date), duration: r?.durationDays ?? a.durationDays, milestone: a.milestone, summary: Boolean(r?.summary), parentId: a.parentId, preds: a.predecessors }; });
      const last = await trx.selectFrom('pc_baselines').select((eb) => eb.fn.max('number').as('n')).where('schedule_id', '=', s.id).executeTakeFirst();
      const number = last?.n === null || last?.n === undefined ? 0 : Number(last.n) + 1;
      const first = number === 0;
      const makeCurrent = body.makeCurrent ?? true;
      if (makeCurrent) await trx.updateTable('pc_baselines').set({ is_current: false }).where('schedule_id', '=', s.id).execute();
      const id = uuidv7();
      await trx.insertInto('pc_baselines').values({
        id: toBin(id), schedule_id: s.id, number, reason: first ? 'initial' : body.reason, note: body.note ?? null, status: body.submitted ? 'submitted' : 'internal', is_current: makeCurrent,
        schedule_version: Number(s.version), finish: day(s.calc_finish) ?? day(s.start_date), snapshot: JSON.stringify(snapshot), created_by: toBin(actorUserId),
      }).execute();
      if (makeCurrent) await this.recalc(trx, s);
      await this.audit.record(trx, ctx, { action: 'project-controls.baseline.set', objectModule: 'project-controls', objectType: 'baseline', objectId: id, projectId, changes: { number, reason: first ? 'initial' : body.reason, note: body.note ?? null, current: makeCurrent, scheduleVersion: Number(s.version), finish: day(s.calc_finish) } });
      await this.outbox.publish(trx, ctx, { type: 'project-controls.baseline.set', aggregateType: 'schedule', aggregateId: fromBin(s.id), payload: { projectId, number, current: makeCurrent } });
      return { id, number };
    });
  }

  private async baselineRow(trx: Transaction<any>, projectId: string, baselineId: string) {
    const s = await trx.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
    const b = s && await trx.selectFrom('pc_baselines').selectAll().where('id', '=', toBin(baselineId)).where('schedule_id', '=', s.id).executeTakeFirst();
    if (!s || !b) throw new ProblemException(404, 'not-found', 'Not found');
    return { s, b };
  }

  async setCurrentBaseline(ctx: RequestContext, projectId: string, baselineId: string): Promise<void> {
    await this.project(ctx, projectId, 'project-controls.baseline.manage');
    await this.db(ctx).transaction().execute(async (trx) => {
      const { s, b } = await this.baselineRow(trx, projectId, baselineId);
      await trx.updateTable('pc_baselines').set({ is_current: false }).where('schedule_id', '=', s.id).execute();
      await trx.updateTable('pc_baselines').set({ is_current: true }).where('id', '=', b.id).execute();
      await this.recalc(trx, s);
      await this.audit.record(trx, ctx, { action: 'project-controls.baseline.made-current', objectModule: 'project-controls', objectType: 'baseline', objectId: baselineId, projectId, changes: { number: Number(b.number) } });
    });
  }

  /* the client's response to a submitted baseline: 1 and 2 approve, 3 asks for a revision, deemed acceptance */
  async respondBaseline(ctx: RequestContext, projectId: string, baselineId: string, body: BaselineResponseBody, actorUserId: string): Promise<void> {
    await this.project(ctx, projectId, 'project-controls.baseline.manage');
    await this.db(ctx).transaction().execute(async (trx) => {
      const { b } = await this.baselineRow(trx, projectId, baselineId);
      const status = body.code === '3' ? 'revise' : body.code === 'deemed' ? 'deemed' : 'approved';
      await trx.updateTable('pc_baselines').set({ status, response_code: body.code, response_ref: body.reference ?? null, response_date: body.date, note: body.note ?? b.note, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', b.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.baseline.response', objectModule: 'project-controls', objectType: 'baseline', objectId: baselineId, projectId, changes: { number: Number(b.number), code: body.code, reference: body.reference ?? null, date: body.date, status } });
    });
  }

  /* one baseline's snapshot, for comparing two versions in the browser */
  async getBaseline(ctx: RequestContext, projectId: string, baselineId: string) {
    await this.project(ctx, projectId, 'project-controls.schedule.view');
    const db = this.db(ctx);
    const s = await db.selectFrom('pc_schedules').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst();
    const b = s && await db.selectFrom('pc_baselines').select(['number', 'finish', 'snapshot']).where('id', '=', toBin(baselineId)).where('schedule_id', '=', s.id).executeTakeFirst();
    if (!b) throw new ProblemException(404, 'not-found', 'Not found');
    return { id: baselineId, number: Number(b.number), finish: day(b.finish), activities: json<unknown[]>(b.snapshot) };
  }

  /* Whole schedule (plan and progress). Validates and calculates first: an invalid schedule is answered 422. */
  async save(ctx: RequestContext, projectId: string, body: SaveScheduleBody, actorUserId: string): Promise<{ version: number; finish: string }> {
    await this.project(ctx, projectId, 'project-controls.schedule.manage');
    return this.db(ctx).transaction().execute((trx) => this.saveIn(trx, ctx, projectId, body, actorUserId));
  }

  /* the whole-schedule save inside a transaction the caller holds (also used by an approved change, PC-8b) */
  async saveIn(trx: Transaction<any>, ctx: RequestContext, projectId: string, body: SaveScheduleBody, actorUserId: string): Promise<{ version: number; finish: string }> {
    const codes = new Set<string>();
    for (const a of body.activities) {
      if (codes.has(a.code.toLowerCase())) throw invalid([{ code: 'duplicate-code', activityIds: [a.id] }]);
      codes.add(a.code.toLowerCase());
    }
    const stored = await trx.selectFrom('pc_schedules').select(['workdays', 'extra_workdays', 'weight_mode']).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    const settings: Settings = {
      startDate: body.startDate, calendar: body.calendar, holidays: body.holidays, deadline: body.deadline, dataDate: body.dataDate,
      /* left out by an older client: what is stored */
      workdays: body.workdays !== undefined ? body.workdays : stored?.workdays ? json<number[]>(stored.workdays) : null,
      extraWorkdays: body.extraWorkdays ?? (stored?.extra_workdays ? json<string[]>(stored.extra_workdays) : []),
      weightMode: body.weightMode ?? stored?.weight_mode ?? 'duration',
      calendars: body.calendars ?? await this.calendarsOf(trx, projectId),
    };
    const acts: Act[] = body.activities.map((a) => ({
      id: a.id, parentId: a.parentId, code: a.code, name: a.name, durationDays: a.milestone ? 0 : a.durationDays, milestone: a.milestone, milestoneKind: a.milestone ? a.milestoneKind ?? 'finish' : null,
      constraint: a.constraint ?? null, predecessors: a.predecessors, progress: a.actualFinish ? 100 : a.progress ?? 0, actualStart: a.actualStart ?? null, actualFinish: a.actualFinish ?? null,
      responsible: a.responsible ?? null, phase: a.phase ?? null, evidenceRef: a.evidenceRef || null, evidenceUrl: a.evidenceUrl || null,
      internalDays: a.internalDays || null, resources: (a.resources ?? []).map((x) => ({ resourceId: x.resourceId, unitsPerDay: x.unitsPerDay || null, quantity: x.quantity || null })),
      calendarId: a.calendarId ?? null, weight: a.weight ?? null, steps: a.steps?.length ? a.steps : null,
      /* left out by an older client: none (the whole schedule is sent each time) */
      contractItem: a.contractItem || null, note: a.note || null,
      /* the remaining days and the resume date only mean something once an activity started and before it finished */
      remainingDays: a.actualStart && !a.actualFinish && a.remainingDays ? a.remainingDays : null, resumeDate: a.actualStart && !a.actualFinish && a.resumeDate ? a.resumeDate : null,
    }));
    /* steps decide the percentage; a calendar must be one of the schedule's */
    for (const a of acts) if (a.steps && !a.actualFinish) a.progress = stepsPct(a.steps) ?? a.progress;
    /* ADR-089: an activity whose progress comes from engineering's documents keeps it; the plan may change around it */
    const driven = await this.drivenActivities(trx, projectId, await this.entitled(ctx, 'engineering'));
    if (driven.size) {
      const kept = await trx.selectFrom('pc_activities').select(['id', 'progress', 'actual_start', 'actual_finish']).where('project_id', '=', toBin(projectId)).where('id', 'in', [...driven].map(toBin)).execute();
      for (const k of kept) { const a = acts.find((x) => x.id === fromBin(k.id)); if (a) { a.progress = Number(k.progress); a.actualStart = day(k.actual_start); a.actualFinish = day(k.actual_finish); } }
    }
    const calIds = new Set(settings.calendars.map((c) => c.id));
    const badCal = acts.filter((a) => a.calendarId && !calIds.has(a.calendarId));
    if (badCal.length) throw new ProblemException(422, 'unknown-calendar', 'An activity names a calendar that is not one of the schedule\'s', {}, badCal.map((a) => ({ path: 'calendarId', message: a.id })));
    /* every assigned resource must be one of this project's resources */
    const used = [...new Set(acts.flatMap((a) => a.resources.map((x) => x.resourceId)))];
    if (used.length) {
      const known = new Set((await trx.selectFrom('pc_resources').select('id').where('project_id', '=', toBin(projectId)).where('id', 'in', used.map(toBin)).execute()).map((r) => fromBin(r.id)));
      const unknown = used.filter((id) => !known.has(id));
      if (unknown.length) throw new ProblemException(422, 'unknown-resource', 'An activity names a resource that is not one of the project\'s resources', {}, unknown.map((id) => ({ path: 'resources', message: id })));
    }
    const existing = await trx.selectFrom('pc_schedules').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst();
    const baseline = existing ? (await this.currentBaseline(trx, existing.id))?.dates ?? null : null;
    const result = acts.length ? calculateSchedule(engineInput(settings, acts, baseline, await this.weightsFor(trx, projectId, settings, acts))) : { ok: true as const, projectFinish: body.startDate, activities: [], totals: { plannedPct: 0, actualPct: 0, forecastFinish: body.startDate, curve: [], baselineFinish: null, finishVariance: null } };
    if (!result.ok) throw invalid(result.issues);

    const s = await trx.selectFrom('pc_schedules').select(['id', 'version']).where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
    if ((s ? Number(s.version) : null) !== body.version) throw new ProblemException(409, 'conflict', 'The schedule was changed by someone else; reload it');
    if (s) {
      const stored = await trx.selectFrom('pc_schedules').select('data_date').where('id', '=', s.id).executeTakeFirst();
      ScheduleService.checkLock(await this.periods.lockOf(trx, projectId), settings.dataDate, day(stored?.data_date), await this.load(trx, s.id), acts);
    }
    const now = new Date();
    const values = {
      start_date: settings.startDate, calendar_mode: settings.calendar, holidays: JSON.stringify(settings.holidays), deadline: settings.deadline, data_date: settings.dataDate,
      workdays: settings.workdays ? JSON.stringify(settings.workdays) : null, extra_workdays: JSON.stringify(settings.extraWorkdays), weight_mode: settings.weightMode,
      calc_engine: SCHEDULE_ENGINE, calc_at: instant(now), calc_finish: result.projectFinish, calc_result: JSON.stringify({ activities: result.activities, totals: result.totals }),
      updated_at: instant(now), updated_by: toBin(actorUserId),
    };
    let scheduleId: Buffer; let version: number;
    if (s) {
      scheduleId = s.id; version = Number(s.version) + 1;
      await trx.updateTable('pc_schedules').set({ ...values, version }).where('id', '=', s.id).execute();
      await trx.deleteFrom('pc_relationships').where('schedule_id', '=', s.id).execute();
      await trx.deleteFrom('pc_assignments').where('schedule_id', '=', s.id).execute();
      await trx.deleteFrom('pc_activities').where('schedule_id', '=', s.id).execute();
    } else {
      scheduleId = toBin(uuidv7()); version = 1;
      await trx.insertInto('pc_schedules').values({ id: scheduleId, project_id: toBin(projectId), ...values, created_by: toBin(actorUserId) }).execute();
    }
    /* PC-9: the activity calendars travel with the schedule */
    if (body.calendars !== undefined) {
      await trx.deleteFrom('pc_calendars').where('project_id', '=', toBin(projectId)).execute();
      if (body.calendars.length) await trx.insertInto('pc_calendars').values(body.calendars.map((c, i) => ({ id: toBin(c.id), project_id: toBin(projectId), name: c.name, workdays: JSON.stringify([...c.workdays].sort()), holidays: JSON.stringify(c.holidays), extra_workdays: JSON.stringify(c.extraWorkdays), sort: i }))).execute();
    }
    if (acts.length) {
      try {
        await trx.insertInto('pc_activities').values(acts.map((a, i) => ({
          id: toBin(a.id), schedule_id: scheduleId, project_id: toBin(projectId), parent_id: a.parentId ? toBin(a.parentId) : null, sort: i,
          code: a.code, name: a.name, duration_days: a.durationDays, milestone: a.milestone, milestone_kind: a.milestoneKind,
          constraint_type: a.constraint?.type ?? null, constraint_date: a.constraint?.date ?? null,
          progress: a.progress, actual_start: a.actualStart, actual_finish: a.actualFinish,
          responsible: a.responsible, phase: a.phase, evidence_ref: a.evidenceRef, evidence_url: a.evidenceUrl, internal_days: a.internalDays,
          calendar_id: a.calendarId ? toBin(a.calendarId) : null, weight: a.weight, steps: a.steps ? JSON.stringify(a.steps) : null,
          contract_item: a.contractItem, remaining_days: a.remainingDays, resume_date: a.resumeDate, note: a.note, created_by: toBin(actorUserId),
        }))).execute();
      } catch (e) {
        /* an activity id that belongs to another schedule of the company */
        if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'An activity id is already used elsewhere');
        throw e;
      }
      const asg = acts.flatMap((a) => a.resources.map((x, i) => ({ id: toBin(uuidv7()), schedule_id: scheduleId, activity_id: toBin(a.id), resource_id: toBin(x.resourceId), units_per_day: x.unitsPerDay, quantity: x.quantity, sort: i })));
      if (asg.length) await trx.insertInto('pc_assignments').values(asg).execute();
      const rels = acts.flatMap((a) => a.predecessors.map((p) => ({ from: p.id, to: a.id, type: p.type, lag: p.lagDays })));
      if (rels.length) {
        await trx.insertInto('pc_relationships').values(rels.map((r) => ({
          id: toBin(uuidv7()), schedule_id: scheduleId, from_activity_id: toBin(r.from), to_activity_id: toBin(r.to), type: r.type, lag_days: r.lag,
        }))).execute();
      }
    }
    await this.point(trx, scheduleId, settings.dataDate, result.totals, version, actorUserId, await this.evmOf(trx, projectId, settings, result, acts));
    const critical = result.activities.filter((a) => a.critical && !a.summary).length;
    await this.audit.record(trx, ctx, {
      action: 'project-controls.schedule.saved', objectModule: 'project-controls', objectType: 'schedule', objectId: fromBin(scheduleId), projectId,
      changes: { version, activities: acts.length, finish: result.projectFinish, critical, dataDate: settings.dataDate, actual: result.totals.actualPct, engine: SCHEDULE_ENGINE },
    });
    await this.outbox.publish(trx, ctx, {
      type: 'project-controls.schedule.calculated', aggregateType: 'schedule', aggregateId: fromBin(scheduleId),
      payload: { projectId, version, finish: result.projectFinish, forecastFinish: result.totals.forecastFinish, deadline: settings.deadline },
    });
    return { version, finish: result.projectFinish };
  }

  /* PC-8b: the schedule part of an approved change, inside the caller's transaction. The activities change (a new
     activity after the affected ones, or the affected ones lengthened), the schedule is saved as usual (validation,
     period lock, audit), and a new baseline revision carries only this change (@pax/domain variationBaseline). */
  async variationIn(trx: Transaction<any>, ctx: RequestContext, projectId: string, x: { days: number; mode: 'new' | 'extend'; affected: string[]; number: string; title: string; reference: string | null }, actorUserId: string): Promise<{ activityId: string | null; baselineNumber: number; version: number }> {
    const s = await trx.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
    if (!s) throw new ProblemException(409, 'invalid-state', 'Save a schedule first');
    const acts = await this.load(trx, s.id);
    const newId = uuidv7();
    let code = `VO-${x.number}`.slice(0, 40); let n = 2; while (acts.some((a) => a.code.toLowerCase() === code.toLowerCase())) code = `VO-${x.number}-${n++}`.slice(0, 40);
    const name = `${x.reference ? `${x.reference} — ` : ''}${x.number}: ${x.title}`.slice(0, 300);
    const plan = applyVariation({ activities: acts.map((a) => ({ id: a.id, parentId: a.parentId, code: a.code, name: a.name, durationDays: a.durationDays, milestone: a.milestone, predecessors: a.predecessors })), days: x.days, mode: x.mode, affected: x.affected, newActivity: { id: newId, code, name } });
    const byId = new Map(acts.map((a) => [a.id, a]));
    const added = plan.find((a) => a.id === newId) ?? null;
    const body: SaveScheduleBody = {
      version: Number(s.version), startDate: day(s.start_date)!, calendar: s.calendar_mode, holidays: json<string[]>(s.holidays), deadline: day(s.deadline), dataDate: day(s.data_date),
      activities: plan.map((p) => {
        const a = byId.get(p.id);
        return {
          id: p.id, parentId: p.parentId, code: p.code, name: p.name, durationDays: p.durationDays, milestone: p.milestone, milestoneKind: a?.milestoneKind ?? null,
          constraint: (a?.constraint as SaveScheduleBody['activities'][number]['constraint']) ?? null, predecessors: p.predecessors as SaveScheduleBody['activities'][number]['predecessors'],
          progress: a?.progress ?? 0, actualStart: a?.actualStart ?? null, actualFinish: a?.actualFinish ?? null,
          responsible: a?.responsible ?? (a ? null : 'contractor'), phase: a?.phase ?? null, evidenceRef: a?.evidenceRef ?? null, evidenceUrl: a?.evidenceUrl ?? null,
          internalDays: a?.internalDays ?? null, resources: a?.resources.map((r) => ({ resourceId: r.resourceId, unitsPerDay: r.unitsPerDay, quantity: r.quantity })) ?? [],
          calendarId: a?.calendarId ?? null, weight: a?.weight ?? null, steps: a?.steps ?? null,
          contractItem: a?.contractItem ?? null, remainingDays: a?.remainingDays ?? null, resumeDate: a?.resumeDate ?? null, note: a?.note ?? null,
        };
      }),
    };
    const saved = await this.saveIn(trx, ctx, projectId, body, actorUserId);
    /* the next baseline revision: the current baseline with only this change (or the plan as saved, without a baseline) */
    const cur = await trx.selectFrom('pc_baselines').select(['snapshot']).where('schedule_id', '=', s.id).where('is_current', '=', true).executeTakeFirst();
    const fresh = await trx.selectFrom('pc_schedules').select(['calc_result', 'version']).where('id', '=', s.id).executeTakeFirstOrThrow();
    const calc = json<{ activities: ScheduledActivity[] }>(fresh.calc_result);
    const now = await this.load(trx, s.id);
    const res = new Map(calc.activities.map((a) => [a.id, a]));
    const asEntry = (a: Act): BaselineEntry => { const r = res.get(a.id); return { id: a.id, code: a.code, name: a.name, start: r?.earlyStart ?? day(s.start_date)!, finish: r?.earlyFinish ?? day(s.start_date)!, duration: r?.durationDays ?? a.durationDays, milestone: a.milestone, summary: Boolean(r?.summary), parentId: a.parentId, preds: a.predecessors }; };
    const snapshot = cur
      ? variationBaseline(json<BaselineEntry[]>(cur.snapshot), { days: x.days, mode: x.mode, affected: x.affected, added: added ? { id: added.id, code: added.code, name: added.name, parentId: added.parentId } : null })
      : now.map(asEntry);
    const last = await trx.selectFrom('pc_baselines').select((eb) => eb.fn.max('number').as('n')).where('schedule_id', '=', s.id).executeTakeFirst();
    const number = last?.n === null || last?.n === undefined ? 0 : Number(last.n) + 1;
    await trx.updateTable('pc_baselines').set({ is_current: false }).where('schedule_id', '=', s.id).execute();
    const id = uuidv7();
    const finish = snapshot.reduce((m, b) => (b.finish > m ? b.finish : m), day(s.start_date)!);
    await trx.insertInto('pc_baselines').values({
      id: toBin(id), schedule_id: s.id, number, reason: number === 0 ? 'initial' : 'variation', note: `${x.number}${x.reference ? ` (${x.reference})` : ''}: ${x.days > 0 ? '+' : ''}${x.days} — ${x.title}`.slice(0, 1000),
      status: 'approved', is_current: true, schedule_version: Number(fresh.version), finish, snapshot: JSON.stringify(snapshot), created_by: toBin(actorUserId),
    }).execute();
    await this.recalc(trx, { ...s, version: fresh.version });
    await this.audit.record(trx, ctx, { action: 'project-controls.baseline.set', objectModule: 'project-controls', objectType: 'baseline', objectId: id, projectId, changes: { number, reason: 'variation', change: x.number, days: x.days, mode: x.mode, finish } });
    return { activityId: added?.id ?? null, baselineNumber: number, version: saved.version };
  }

  /* Progress only (PC-3): percent and actual dates at a data date; the plan stays as it is */
  async saveProgress(ctx: RequestContext, projectId: string, body: SaveProgressBody, actorUserId: string): Promise<{ version: number; actual: number; forecastFinish: string }> {
    await this.project(ctx, projectId, 'project-controls.progress.update');
    return this.db(ctx).transaction().execute(async (trx) => {
      const s = await trx.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (!s) throw new ProblemException(404, 'not-found', 'Not found');
      if (Number(s.version) !== body.version) throw new ProblemException(409, 'conflict', 'The schedule was changed by someone else; reload it');
      const acts = await this.load(trx, s.id);
      const before = acts.map((a) => ({ ...a }));
      const byId = new Map(acts.map((a) => [a.id, a]));
      const driven = await this.drivenActivities(trx, projectId, await this.entitled(ctx, 'engineering'));
      for (const it of body.items) {
        const a = byId.get(it.id);
        if (!a) throw new ProblemException(404, 'not-found', 'Not found');
        /* ADR-089: its progress comes from its documents (one source per activity, AUD-009 G3) */
        if (driven.has(a.id) && (it.progress !== a.progress || (it.actualStart ?? null) !== (a.actualStart ?? null) || (it.actualFinish ?? null) !== (a.actualFinish ?? null))) {
          throw new ProblemException(409, 'progress-from-documents', 'The progress of this activity comes from its engineering documents', {}, [{ path: 'activity', message: a.code }]);
        }
        if (it.actualFinish && it.actualStart && it.actualFinish < it.actualStart) throw invalid([{ code: 'finish-before-start', activityIds: [a.id] }]);
        if ((it.actualStart && it.actualStart > body.dataDate) || (it.actualFinish && it.actualFinish > body.dataDate)) throw invalid([{ code: 'actual-after-data-date', activityIds: [a.id] }]);
        a.progress = it.actualFinish ? 100 : it.progress; a.actualStart = it.actualStart ?? (it.progress > 0 ? a.actualStart : null); a.actualFinish = it.actualFinish;
        /* steps decide the percentage of an activity measured by steps */
        if (it.stepsDone && a.steps?.length) { a.steps = a.steps.map((x, k) => ({ ...x, done: Boolean(it.stepsDone![k]) })); if (!a.actualFinish) a.progress = stepsPct(a.steps) ?? a.progress; }
        if (it.evidenceRef !== undefined) a.evidenceRef = it.evidenceRef || null;
        if (it.evidenceUrl !== undefined) a.evidenceUrl = it.evidenceUrl || null;
      }
      const settings = await this.settingsOf(trx, s, body.dataDate);
      /* a progress update is all progress: never at a data date inside the closed period */
      const lock = await this.periods.lockOf(trx, projectId);
      if (lock && body.dataDate <= lock) throw periodClosed(lock);
      ScheduleService.checkLock(lock, body.dataDate, day(s.data_date), before, acts);
      const result = calculateSchedule(engineInput(settings, acts, (await this.currentBaseline(trx, s.id))?.dates ?? null, await this.weightsFor(trx, projectId, settings, acts)));
      if (!result.ok) throw invalid(result.issues);
      const now = new Date(); const version = Number(s.version) + 1;
      await trx.updateTable('pc_schedules').set({
        data_date: body.dataDate, calc_engine: SCHEDULE_ENGINE, calc_at: instant(now), calc_finish: result.projectFinish,
        calc_result: JSON.stringify({ activities: result.activities, totals: result.totals }), updated_at: instant(now), updated_by: toBin(actorUserId), version,
      }).where('id', '=', s.id).execute();
      for (const it of body.items) {
        const a = byId.get(it.id)!;
        await trx.updateTable('pc_activities').set({ progress: a.progress, actual_start: a.actualStart, actual_finish: a.actualFinish, evidence_ref: a.evidenceRef, evidence_url: a.evidenceUrl, steps: a.steps ? JSON.stringify(a.steps) : null, updated_at: instant(now), updated_by: toBin(actorUserId) })
          .where('id', '=', toBin(it.id)).where('schedule_id', '=', s.id).execute();
      }
      await this.point(trx, s.id, body.dataDate, result.totals, version, actorUserId, await this.evmOf(trx, projectId, settings, result, acts));
      await this.audit.record(trx, ctx, {
        action: 'project-controls.progress.recorded', objectModule: 'project-controls', objectType: 'schedule', objectId: fromBin(s.id), projectId,
        changes: { version, dataDate: body.dataDate, items: body.items.length, actual: result.totals.actualPct, planned: result.totals.plannedPct, forecastFinish: result.totals.forecastFinish },
      });
      await this.outbox.publish(trx, ctx, {
        type: 'project-controls.progress.recorded', aggregateType: 'schedule', aggregateId: fromBin(s.id),
        payload: { projectId, version, dataDate: body.dataDate, actual: result.totals.actualPct, planned: result.totals.plannedPct, forecastFinish: result.totals.forecastFinish },
      });
      return { version, actual: result.totals.actualPct, forecastFinish: result.totals.forecastFinish };
    });
  }

  /* one point per data date: the latest save of that date wins (D-07) */
  private async point(trx: Transaction<any>, scheduleId: Buffer, dataDate: string | null, t: ScheduleTotals, version: number, actorUserId: string, evm: { currency: string; bac: number; pv: number; ev: number; ac: number; eac: number | null } | null = null) {
    if (!dataDate) return;
    const v = { planned_pct: t.plannedPct, actual_pct: t.actualPct, forecast_finish: t.forecastFinish, schedule_version: version, recorded_at: instant(new Date()), recorded_by: toBin(actorUserId),
      currency: evm?.currency ?? null, bac: evm?.bac ?? null, pv: evm?.pv ?? null, ev: evm?.ev ?? null, ac: evm?.ac ?? null, eac: evm?.eac ?? null };
    const existing = await trx.selectFrom('pc_progress_points').select('id').where('schedule_id', '=', scheduleId).where('data_date', '=', dataDate).executeTakeFirst();
    if (existing) await trx.updateTable('pc_progress_points').set(v).where('id', '=', existing.id).execute();
    else await trx.insertInto('pc_progress_points').values({ id: toBin(uuidv7()), schedule_id: scheduleId, data_date: dataDate, ...v }).execute();
  }

  /* ---------- for the site module (6.3; docs/modules/site.md): no permission of this module is asked, the site module
     has checked its own on the project ---------- */

  /* the leaf activities a daily report may name (code, name, planned dates, progress) */
  /* site S-3a: each leaf activity also says whether it is ready (every predecessor finished, Last Planner "make ready")
     and which predecessors still block it, so the foreman sees today's work ready first */
  async siteActivities(ctx: RequestContext, projectId: string): Promise<{ id: string; code: string; name: string; start: string | null; finish: string | null; progress: number; ready: boolean; blockedBy: string[] }[]> {
    const db = this.db(ctx);
    const s = await db.selectFrom('pc_schedules').select(['id', 'calc_result']).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return [];
    const acts = await this.load(db, s.id);
    const parents = new Set(acts.map((a) => a.parentId).filter(Boolean));
    const calc = s.calc_result ? json<{ activities: { id: string; earlyStart?: string; earlyFinish?: string; start?: string; finish?: string }[] }>(s.calc_result).activities ?? [] : [];
    const dates = new Map(calc.map((c) => [c.id, c]));
    const byId = new Map(acts.map((a) => [a.id, a]));
    return acts.filter((a) => !parents.has(a.id)).map((a) => {
      const c = dates.get(a.id);
      const blockedBy = (a.predecessors ?? []).map((p) => byId.get(p.id)).filter((p): p is NonNullable<typeof p> => !!p && Number(p.progress) < 100).map((p) => p.code);
      return { id: a.id, code: a.code, name: a.name, start: c?.earlyStart ?? c?.start ?? null, finish: c?.earlyFinish ?? c?.finish ?? null, progress: a.progress, ready: blockedBy.length === 0, blockedBy };
    });
  }

  async lockFor(ctx: RequestContext, projectId: string): Promise<string | null> { return this.periods.lockOf(this.db(ctx), projectId); }

  /* Progress reported by approved daily reports (event site.progress.reported): the activities named get their percent and
     actual dates, the schedule is recalculated and a progress point is recorded at the report's date (never moving the data
     date back). Nothing changes inside the closed period. Activities that are not leaves or no longer exist are skipped. */
  async applyReportedProgress(ctx: RequestContext, projectId: string, reportDate: string, items: ReportedItem[], actorUserId: string, source: ProgressSource = 'site'): Promise<'applied' | 'no-schedule' | 'locked' | 'nothing'> {
    return this.db(ctx).transaction().execute(async (trx) => (await this.applyIn(trx, ctx, projectId, reportDate, items, actorUserId, source)).status);
  }
  private async applyIn(trx: Transaction<any>, ctx: RequestContext, projectId: string, reportDate: string, items: ReportedItem[], actorUserId: string, source: ProgressSource): Promise<{ status: 'applied' | 'no-schedule' | 'locked' | 'nothing'; version: number | null }> {
    {
      const s = await trx.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (!s) return { status: 'no-schedule', version: null };
      const lock = await this.periods.lockOf(trx, projectId);
      const stored = day(s.data_date);
      const dataDate = stored && stored > reportDate ? stored : reportDate;
      if (lock && (reportDate <= lock || dataDate <= lock)) return { status: 'locked', version: null };
      const acts = await this.load(trx, s.id);
      const parents = new Set(acts.map((a) => a.parentId).filter(Boolean));
      const byId = new Map(acts.map((a) => [a.id, a]));
      const touched: Act[] = [];
      for (const it of items) {
        const a = byId.get(it.activityId);
        if (!a || parents.has(a.id)) continue;
        const pct = Math.max(0, Math.min(100, Math.round(it.percent * 100) / 100));
        a.progress = pct; a.actualStart = pct > 0 || it.actualStart ? (it.actualStart ?? a.actualStart) : null; a.actualFinish = pct >= 100 ? (it.actualFinish ?? reportDate) : null;
        /* ADR-089: from now on its documents drive it */
        if (source === 'engineering') await trx.insertInto('pc_progress_sources').values({ id: toBin(uuidv7()), project_id: toBin(projectId), activity_id: toBin(a.id), source: 'engineering', created_by: toBin(actorUserId), updated_by: toBin(actorUserId) }).onDuplicateKeyUpdate({ source: 'engineering' }).execute();
        if (a.actualStart && a.actualStart > dataDate) a.actualStart = dataDate;
        if (a.actualFinish && a.actualFinish > dataDate) a.actualFinish = dataDate;
        touched.push(a);
      }
      if (!touched.length) return { status: 'nothing', version: null };
      const settings = await this.settingsOf(trx, s, dataDate);
      const result = calculateSchedule(engineInput(settings, acts, (await this.currentBaseline(trx, s.id))?.dates ?? null, await this.weightsFor(trx, projectId, settings, acts)));
      if (!result.ok) return { status: 'nothing', version: null };
      const now = new Date(); const version = Number(s.version) + 1;
      await trx.updateTable('pc_schedules').set({
        data_date: dataDate, calc_engine: SCHEDULE_ENGINE, calc_at: instant(now), calc_finish: result.projectFinish,
        calc_result: JSON.stringify({ activities: result.activities, totals: result.totals }), updated_at: instant(now), updated_by: toBin(actorUserId), version,
      }).where('id', '=', s.id).execute();
      for (const a of touched) {
        await trx.updateTable('pc_activities').set({ progress: a.progress, actual_start: a.actualStart, actual_finish: a.actualFinish, updated_at: instant(now), updated_by: toBin(actorUserId) })
          .where('id', '=', toBin(a.id)).where('schedule_id', '=', s.id).execute();
      }
      await this.point(trx, s.id, dataDate, result.totals, version, actorUserId, await this.evmOf(trx, projectId, settings, result, acts));
      await this.audit.record(trx, ctx, { action: 'project-controls.progress.recorded', objectModule: 'project-controls', objectType: 'schedule', objectId: fromBin(s.id), projectId, changes: { version, dataDate, items: touched.length, source } });
      await this.outbox.publish(trx, ctx, { type: 'project-controls.progress.recorded', aggregateType: 'schedule', aggregateId: fromBin(s.id), payload: { projectId, version, dataDate, actual: result.totals.actualPct, planned: result.totals.plannedPct, forecastFinish: result.totals.forecastFinish, source } });
      return { status: 'applied', version };
    }
  }

  /* ---------------------------------------------------------------- ADR-089: engineering drives activities */
  /* only while the company has engineering: a company that has project controls alone records every progress by hand */
  private async drivenActivities(db: Kysely<any>, projectId: string, engineeringOn: boolean): Promise<Set<string>> {
    if (!engineeringOn) return new Set();
    return new Set((await db.selectFrom('pc_progress_sources').select('activity_id').where('project_id', '=', toBin(projectId)).where('source', '=', 'engineering').execute()).map((r) => fromBin(r.activity_id)));
  }
  /* an activity no longer linked to any document is given back to manual progress (its last progress stays) */
  async releaseFromDocuments(ctx: RequestContext, projectId: string, activityIds: string[]): Promise<void> {
    if (!activityIds.length) return;
    /* what it still proposed is void: the documents no longer drive it */
    await this.db(ctx).updateTable('pc_progress_proposals').set({ state: 'void', decided_at: instant(new Date()), decision_note: 'unlinked' }).where('project_id', '=', toBin(projectId)).where('activity_id', 'in', activityIds.map(toBin)).where('source', '=', 'engineering').where('state', '=', 'pending').execute();
    await this.db(ctx).deleteFrom('pc_progress_sources').where('project_id', '=', toBin(projectId)).where('activity_id', 'in', activityIds.map(toBin)).execute();
  }
  /* the leaf activities of a project's schedule, with their baseline dates, for linking documents to them; no
     permission check: the calling module checks its own and only lists them to someone who may see the project */
  /* F-111/F-013: the schedule's calculated activities and progress points for the weekly and monthly client reports
     (read by site; never recalculated): planned dates are the calculated early dates, actuals as recorded */
  async reportFacts(db: Kysely<any>, projectId: string): Promise<{ activities: { id: string; code: string; name: string; milestone: boolean; plannedStart: string | null; plannedFinish: string | null; actualStart: string | null; actualFinish: string | null; progress: number; status: string; finishVariance: number | null }[]; points: { date: string; planned: number; actual: number }[] }> {
    const s = await db.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return { activities: [], points: [] };
    const acts = await this.load(db, s.id);
    const res = new Map((json<{ activities: ScheduledActivity[] } | null>(s.calc_result)?.activities ?? []).map((a) => [a.id, a]));
    const pts = await db.selectFrom('pc_progress_points').select(['data_date', 'planned_pct', 'actual_pct']).where('schedule_id', '=', s.id).orderBy('data_date').execute();
    return {
      activities: acts.flatMap((a) => { const r = res.get(a.id); if (!r || r.summary) return []; return [{ id: a.id, code: a.code, name: a.name, milestone: a.milestone, plannedStart: r.earlyStart, plannedFinish: r.earlyFinish, actualStart: a.actualStart, actualFinish: a.actualFinish, progress: a.progress, status: r.status, finishVariance: r.finishVariance }]; }),
      points: pts.map((p) => ({ date: day(p.data_date)!, planned: Number(p.planned_pct), actual: Number(p.actual_pct) })),
    };
  }

  /* F-020: the activities measured by weighted steps (procurement and permit stages are their steps), read by site for
     the "stages completed today" of a procurement or permits report; nothing is written here */
  async stagedActivities(db: Kysely<any>, projectId: string): Promise<{ id: string; code: string; name: string; phase: string | null; steps: { name: string; weight: number; done: boolean }[] }[]> {
    const s = await db.selectFrom('pc_schedules').select(['id']).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return [];
    const acts = await this.load(db, s.id);
    return acts.filter((a) => a.steps?.length).map((a) => ({ id: a.id, code: a.code, name: a.name, phase: a.phase ?? null, steps: a.steps!.map((x) => ({ name: x.name, weight: x.weight, done: x.done })) }));
  }

  /* F-015/F-052: the schedule's own results for a delay claim, read by contracts: each activity's baseline and actual
     finish, status, critical flag and float as calculated at the last save (never recalculated here); with prices, the
     site overhead per day (the project's overhead resources) and the labour cost of the plan */
  async delayFacts(db: Kysely<any>, projectId: string, prices: boolean): Promise<{
    dataDate: string | null; hasBaseline: boolean; currency: string | null;
    activities: { id: string; code: string; name: string; milestone: boolean; responsible: string | null; status: string; baselineFinish: string | null; actualFinish: string | null; forecastFinish: string | null; critical: boolean; totalFloat: number | null }[];
    overheadPerDay: string | null; labourCost: string | null;
  }> {
    const s = await db.selectFrom('pc_schedules').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return { dataDate: null, hasBaseline: false, currency: null, activities: [], overheadPerDay: null, labourCost: null };
    const acts = await this.load(db, s.id);
    const settings = await this.settingsOf(db, s);
    const calc = json<{ activities: ScheduledActivity[] } | null>(s.calc_result);
    const res = new Map((calc?.activities ?? []).map((a) => [a.id, a]));
    const base = await this.currentBaseline(db, s.id);
    const activities = acts.flatMap((a) => {
      const r = res.get(a.id);
      if (!r || r.summary) return [];
      return [{ id: a.id, code: a.code, name: a.name, milestone: a.milestone, responsible: a.responsible ?? null, status: r.status, baselineFinish: r.baselineFinish, actualFinish: a.actualFinish, forecastFinish: r.forecastFinish, critical: r.critical, totalFloat: r.totalFloat }];
    });
    let overheadPerDay: string | null = null; let labourCost: string | null = null; let currency: string | null = null;
    if (prices) {
      const { resources, overheads } = await this.resourceService.ofProject(db, projectId, true);
      const byId = new Map(resources.map((r) => [r.id, r]));
      currency = resources.find((r) => r.unitPrice !== null)?.currency ?? null;
      const today = settings.dataDate ?? new Date().toISOString().slice(0, 10);
      const live = overheads.filter((o) => (!o.from || o.from <= today) && (!o.to || o.to >= today));
      const oh = live.reduce((n, o) => { const r = byId.get(o.resourceId); return r?.unitPrice === null || r?.unitPrice === undefined ? n : n + o.unitsPerDay * r.unitPrice; }, 0);
      overheadPerDay = live.length ? String(Math.round(oh * 100) / 100) : null;
      let lab = 0; let any = false;
      for (const a of acts) for (const x of a.resources) {
        const r = byId.get(x.resourceId);
        if (r?.kind !== 'labor' || r.unitPrice === null) continue;
        const q = x.quantity ?? (x.unitsPerDay !== null ? x.unitsPerDay * a.durationDays : null);
        if (q === null) continue;
        lab += q * r.unitPrice; any = true;
      }
      labourCost = any ? String(Math.round(lab * 100) / 100) : null;
    }
    return { dataDate: settings.dataDate, hasBaseline: !!base, currency, activities, overheadPerDay, labourCost };
  }

  async linkableActivities(db: Kysely<any>, projectId: string): Promise<{ id: string; code: string; name: string; plannedStart: string | null; plannedFinish: string | null; progress: number; drivenByDocuments: boolean; proposed: number | null }[]> {
    const s = await db.selectFrom('pc_schedules').select(['id', 'calc_result']).where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return [];
    const acts = await db.selectFrom('pc_activities').select(['id', 'parent_id', 'code', 'name', 'progress', 'milestone']).where('schedule_id', '=', s.id).orderBy('sort').execute();
    const parents = new Set(acts.map((a) => (a.parent_id ? fromBin(a.parent_id) : '')).filter(Boolean));
    const calc = json<{ activities?: { id: string; earlyStart?: string; earlyFinish?: string; start?: string; finish?: string }[] }>(s.calc_result ?? null) ?? {};
    const dates = new Map((calc.activities ?? []).map((x) => [x.id, x]));
    const driven = await this.drivenActivities(db, projectId, true);
    const pending = new Map((await db.selectFrom('pc_progress_proposals').select(['activity_id', 'percent']).where('project_id', '=', toBin(projectId)).where('source', '=', 'engineering').where('state', '=', 'pending').execute()).map((r) => [fromBin(r.activity_id), Number(r.percent)]));
    return acts.filter((a) => !parents.has(fromBin(a.id)) && !a.milestone).map((a) => {
      const d = dates.get(fromBin(a.id));
      return { id: fromBin(a.id), code: a.code, name: a.name, plannedStart: d?.start ?? d?.earlyStart ?? null, plannedFinish: d?.finish ?? d?.earlyFinish ?? null, progress: Number(a.progress), drivenByDocuments: driven.has(fromBin(a.id)), proposed: pending.get(fromBin(a.id)) ?? null };
    });
  }

  /* ---------------------------------------------------------------- progress from other modules (ADR-089, the owner 1405/09/15)
     Site's approved daily reports and engineering's documents propose progress; project controls approves it before the
     schedule changes, so it knows how the schedule moved and where each percentage came from. A project may let a source
     apply at once (policy 'auto'); that is recorded the same way. A company without project controls records nothing. */
  private async entitled(ctx: RequestContext, module: string): Promise<boolean> {
    const snap = ctx.tenantId ? await this.platform.snapshot(ctx.tenantId) : null;
    return !!snap && hasEntitlement(snap, module);
  }
  private async policyOf(db: Kysely<any>, projectId: string): Promise<Record<ProgressSource, 'approve' | 'auto'>> {
    const rows = await db.selectFrom('pc_progress_policy').select(['source', 'mode']).where('project_id', '=', toBin(projectId)).execute();
    const out: Record<ProgressSource, 'approve' | 'auto'> = { site: 'approve', engineering: 'approve', procurement: 'approve', stages: 'approve' };
    for (const r of rows) if (r.source in out) out[r.source as ProgressSource] = r.mode;
    return out;
  }
  private async recordOf(db: Kysely<any>, projectId: string) {
    const p = await db.selectFrom('core_projects').select(['code', 'legal_entity_id', 'responsible_org_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst();
    return p ? { code: String(p.code), scope: { projectId, legalEntityId: fromBin(p.legal_entity_id), orgUnitId: p.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null, operationalUnitId: null } } : null;
  }

  /* Called by the event handlers: one proposal per activity named, replacing the source's earlier pending one; nothing
     is proposed when it says what the schedule already holds. */
  async proposeProgress(ctx: RequestContext, projectId: string, asOf: string, items: ReportedItem[] | ((trx: Kysely<any>) => Promise<ReportedItem[]>), reportedBy: string, source: ProgressSource, sourceRef: string | null): Promise<'proposed' | 'applied' | 'no-schedule' | 'nothing' | 'locked' | 'off'> {
    if (!(await this.entitled(ctx, 'project-controls')) || (MODULE_SOURCES.includes(source) && !(await this.entitled(ctx, source)))) return 'off';
    return this.db(ctx).transaction().execute(async (trx) => {
      const s = await trx.selectFrom('pc_schedules').select('id').where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (!s) return 'no-schedule';
      /* audit PCX-03: items computed from other modules' facts are computed here, under the schedule's lock, so a later
         fact never loses to an earlier read committed after it */
      const list = typeof items === 'function' ? await items(trx) : items;
      const acts = await this.load(trx, s.id);
      const parents = new Set(acts.map((a) => a.parentId).filter(Boolean));
      const byId = new Map(acts.map((a) => [a.id, a]));
      const now = instant(new Date());
      const ids: Buffer[] = [];
      for (const it of list) {
        const a = byId.get(it.activityId);
        if (!a || parents.has(a.id)) continue;
        const pct = Math.max(0, Math.min(100, Math.round(it.percent * 100) / 100));
        await trx.updateTable('pc_progress_proposals').set({ state: 'superseded', decided_at: now }).where('activity_id', '=', toBin(a.id)).where('source', '=', source).where('state', '=', 'pending').execute();
        if (pct === a.progress && (pct > 0) === Boolean(a.actualStart) && (pct >= 100) === Boolean(a.actualFinish)) continue;
        const id = toBin(uuidv7()); ids.push(id);
        await trx.insertInto('pc_progress_proposals').values({ id, project_id: toBin(projectId), activity_id: toBin(a.id), source, source_ref: sourceRef?.slice(0, 200) ?? null, detail: it.detail === undefined ? null : JSON.stringify(it.detail),
          as_of: asOf, percent: pct, actual_start: it.actualStart, actual_finish: pct >= 100 ? (it.actualFinish ?? asOf) : null, previous: a.progress, state: 'pending', reported_by: toBin(reportedBy), created_by: toBin(reportedBy), updated_by: toBin(reportedBy) }).execute();
      }
      if (!ids.length) return 'nothing';
      if ((await this.policyOf(trx, projectId))[source] === 'auto') {
        const r = await this.decideIn(trx, ctx, projectId, ids, 'auto', reportedBy, null);
        return r === 'locked' ? 'locked' : 'applied';
      }
      const rec = await this.recordOf(trx, projectId);
      if (rec) for (const u of await this.company.holdersOf(trx, 'project-controller', rec.scope as never)) {
        await this.notifications.notify(trx, { recipientUserId: u, kind: 'project-controls.progress.proposed', title: rec.code, body: `${source}: ${ids.length}`, link: `/p/${projectId}?tab=progress` });
      }
      return 'proposed';
    });
  }

  /* apply the proposals, oldest report first; one recalculation per report date */
  private async decideIn(trx: Transaction<any>, ctx: RequestContext, projectId: string, ids: Buffer[], state: 'approved' | 'auto', actor: string, note: string | null): Promise<'applied' | 'locked' | 'nothing'> {
    const rows = await trx.selectFrom('pc_progress_proposals').selectAll().where('id', 'in', ids).orderBy('as_of').execute();
    const groups = new Map<string, Row[]>();
    for (const r of rows) { const k = `${day(r.as_of)}|${r.source}`; groups.set(k, [...(groups.get(k) ?? []), r]); }
    let any = false;
    for (const [k, rs] of groups) {
      const [asOf, source] = k.split('|') as [string, ProgressSource];
      const out = await this.applyIn(trx, ctx, projectId, asOf, rs.map((r) => ({ activityId: fromBin(r.activity_id), percent: Number(r.percent), actualStart: day(r.actual_start), actualFinish: day(r.actual_finish) })), actor, source);
      if (out.status === 'locked') throw periodClosed((await this.periods.lockOf(trx, projectId))!);
      if (out.status === 'applied') any = true;
      await trx.updateTable('pc_progress_proposals').set({ state, decided_by: toBin(actor), decided_at: instant(new Date()), decision_note: note, schedule_version: out.version, updated_by: toBin(actor) }).where('id', 'in', rs.map((r) => r.id)).execute();
    }
    return any ? 'applied' : 'nothing';
  }

  /* the proposals of a project: those waiting, and the latest decided, for the person who may see the schedule */
  async proposals(ctx: RequestContext, projectId: string) {
    const { record } = await this.project(ctx, projectId, 'project-controls.schedule.view');
    const db = this.db(ctx);
    const canDecide = (await this.authz.check(ctx, 'project-controls.progress.approve', record)).allowed;
    const s = await db.selectFrom('pc_schedules').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst();
    const acts = s ? await this.load(db, s.id) : [];
    const byId = new Map(acts.map((a) => [a.id, a]));
    const on: ProgressSource[] = [];
    for (const x of MODULE_SOURCES) if (await this.entitled(ctx, x)) on.push(x);
    /* F-006: stages reached are recorded in project controls itself; shown once the project has any */
    if (await db.selectFrom('pc_stage_marks').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst()) on.push('stages');
    const view = (r: Row) => {
      const a = byId.get(fromBin(r.activity_id));
      return { id: fromBin(r.id), activityId: fromBin(r.activity_id), code: a?.code ?? null, name: a?.name ?? null, current: a ? a.progress : null, source: r.source as ProgressSource, sourceRef: r.source_ref ?? null,
        detail: r.detail ? json<unknown>(r.detail) : null, asOf: day(r.as_of)!, percent: Number(r.percent), previous: Number(r.previous), actualStart: day(r.actual_start), actualFinish: day(r.actual_finish), state: r.state as string,
        reportedBy: r.reported_by ? fromBin(r.reported_by) : null, decidedBy: r.decided_by ? fromBin(r.decided_by) : null, decidedAt: r.decided_at ? `${String(r.decided_at).replace(' ', 'T')}Z` : null, note: r.decision_note ?? null };
    };
    const pending = await db.selectFrom('pc_progress_proposals').selectAll().where('project_id', '=', toBin(projectId)).where('state', '=', 'pending').orderBy('as_of').orderBy('id').execute();
    const decided = await db.selectFrom('pc_progress_proposals').selectAll().where('project_id', '=', toBin(projectId)).where('state', 'in', ['approved', 'rejected', 'auto']).orderBy('decided_at', 'desc').limit(200).execute();
    const people = [...new Set([...pending, ...decided].flatMap((r) => [r.reported_by, r.decided_by]).filter(Boolean).map((b) => fromBin(b)))];
    const names = Object.fromEntries([...(await this.identity.namesOf(people))].map(([k, v]) => [k, v.displayName ?? '']));
    return { pending: pending.filter((r) => on.includes(r.source as ProgressSource)).map(view), decided: decided.map(view), policy: await this.policyOf(db, projectId), sources: on, canDecide, hasSchedule: !!s, names };
  }

  async decideProposals(ctx: RequestContext, projectId: string, b: ProgressDecisionBody, actor: string): Promise<{ applied: number; rejected: number }> {
    await this.project(ctx, projectId, 'project-controls.progress.approve');
    if (b.decision === 'reject' && !b.note?.trim()) throw new ProblemException(400, 'validation', 'Say why', {}, [{ path: 'note', message: 'required' }]);
    return this.db(ctx).transaction().execute(async (trx) => {
      const rows = await trx.selectFrom('pc_progress_proposals').select(['id', 'state']).where('project_id', '=', toBin(projectId)).where('id', 'in', b.ids.map(toBin)).forUpdate().execute();
      if (rows.length !== b.ids.length) throw new ProblemException(404, 'not-found', 'Not found');
      if (rows.some((r) => r.state !== 'pending')) throw new ProblemException(409, 'proposal-decided', 'One of them was decided or replaced meanwhile; reload');
      const ids = rows.map((r) => r.id);
      if (b.decision === 'approve') await this.decideIn(trx, ctx, projectId, ids, 'approved', actor, b.note?.trim() || null);
      else await trx.updateTable('pc_progress_proposals').set({ state: 'rejected', decided_by: toBin(actor), decided_at: instant(new Date()), decision_note: b.note!.trim().slice(0, 500), updated_by: toBin(actor) }).where('id', 'in', ids).execute();
      await this.audit.record(trx, ctx, { action: b.decision === 'approve' ? 'project-controls.progress.approved' : 'project-controls.progress.rejected', objectModule: 'project-controls', objectType: 'progress-proposal', objectId: projectId, projectId, changes: { ids: b.ids, note: b.note ?? null } });
      return b.decision === 'approve' ? { applied: ids.length, rejected: 0 } : { applied: 0, rejected: ids.length };
    });
  }

  async setPolicy(ctx: RequestContext, projectId: string, b: ProgressPolicyBody, actor: string): Promise<void> {
    await this.project(ctx, projectId, 'project-controls.progress.approve');
    await this.db(ctx).transaction().execute(async (trx) => {
      for (const [source, mode] of Object.entries(b) as [ProgressSource, 'approve' | 'auto'][]) {
        await trx.insertInto('pc_progress_policy').values({ id: toBin(uuidv7()), project_id: toBin(projectId), source, mode, created_by: toBin(actor), updated_by: toBin(actor) }).onDuplicateKeyUpdate({ mode, updated_by: toBin(actor) }).execute();
      }
      await this.audit.record(trx, ctx, { action: 'project-controls.progress.policy', objectModule: 'project-controls', objectType: 'schedule', objectId: projectId, projectId, changes: b });
    });
  }

}
