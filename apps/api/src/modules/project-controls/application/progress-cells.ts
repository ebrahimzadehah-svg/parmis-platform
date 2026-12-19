/* PC-x (ADR-093; PROGRESS-TO-PAYMENT.md §7.1): progress from the parts of works measured by place. Project controls owns the
   credit weights and the result; the facts come from the modules that own them, through a registry they fill at start-up
   (site: its works by place and the cells done on approved days; quality: the accepted cells less those under an open
   nonconformity). Project controls imports neither (site and quality depend on it, not the reverse), and works alone: with
   no source registered, nothing is added. The result goes through the usual progress proposals (ADR-089). Rules:
   @pax/domain progress-cells.ts. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { activityPercent, cellKey, workCredit, type KeyedWork } from '@pax/domain';
import type { RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { ScheduleService, type ReportedItem } from './schedule.service';

export type NamedWork = Omit<KeyedWork, 'components'> & { number: string; title: string; components: { id: string; code: string; name: string; holdPoint: boolean }[] };
export interface SiteCellSource {
  /** the works by place of a project, with their part names, and the total work weight of each activity (all its works) */
  keyedWorks(db: Kysely<any>, projectId: string): Promise<{ works: NamedWork[]; activityWeight: Record<string, number> }>;
  doneCells(db: Kysely<any>, projectId: string, workItemId: string): Promise<{ componentId: string | null; place: string }[]>;
  /** the site's percent of activities from works by quantity (works by place counted as 0) */
  basePercent(db: Kysely<any>, projectId: string, activityIds: string[]): Promise<Record<string, { percent: number; actualStart: string | null; actualFinish: string | null }>>;
}
export interface QualityCellSource { acceptedCellsOf(db: Kysely<any>, projectId: string, workItemId: string): Promise<Set<string>> }
/** F-010: the people and machines of the site's approved daily reports, per day (project controls compares them with
    the resource plan; site registers how it reads its reports, project controls imports nothing of site) */
export interface SiteActualDay { date: string; labor: { role: string; people: number; hours: number }[]; equipment: { name: string; machineId: string | null; count: number; hours: number }[] }
export interface SiteActualSource { resourceActuals(db: Kysely<any>, projectId: string, from: string, to: string): Promise<SiteActualDay[]> }

@Injectable()
export class ProgressCellRegistry {
  site: SiteCellSource | null = null;
  quality: QualityCellSource | null = null;
  registerSite(s: SiteCellSource) { this.site = s; }
  registerQuality(q: QualityCellSource) { this.quality = q; }
  actuals: SiteActualSource | null = null;
  registerActuals(a: SiteActualSource) { this.actuals = a; }
}

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');

@Injectable()
export class ProgressCellService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(ProgressCellRegistry) private readonly registry: ProgressCellRegistry,
    @Inject(ScheduleService) private readonly schedule: ScheduleService,
  ) {}
  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private async record(ctx: RequestContext, projectId: string) { const p = await this.company.getProject(ctx, projectId); return { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId }; }

  /** F-11b: a work's credit weights per part, for contracts' physical progress at contract price (§4.3 A: never price
      weights); a part without a weight counts 1, as in the progress */
  async creditWeights(db: Kysely<any>, projectId: string, workItemId: string): Promise<Record<string, number>> {
    return (await this.weightsOf(db, projectId)).get(workItemId) ?? {};
  }
  private async weightsOf(db: Kysely<any>, projectId: string): Promise<Map<string, Record<string, number>>> {
    const rows = await db.selectFrom('pc_credit_weights').select(['work_item_id', 'component_id', 'weight']).where('project_id', '=', toBin(projectId)).execute();
    const out = new Map<string, Record<string, number>>();
    for (const r of rows) { const w = fromBin(r.work_item_id); out.set(w, { ...(out.get(w) ?? {}), [fromBin(r.component_id)]: Number(r.weight) }); }
    return out;
  }
  /* each work by place: its share earned (0..1) with the cells counted per part */
  private async credits(db: Kysely<any>, projectId: string, only?: Set<string>) {
    const site = this.registry.site;
    if (!site) return { works: [], activityWeight: {} as Record<string, number>, rows: [] as { work: NamedWork; weights: Record<string, number>; credit: number; parts: { id: string; done: number; credited: number }[] }[] };
    const { works, activityWeight } = await site.keyedWorks(db, projectId);
    const weights = await this.weightsOf(db, projectId);
    const rows = [];
    for (const w of works.filter((x) => !only || (x.activityId && only.has(x.activityId)) || only.has(x.id))) {
      const done = new Set((await site.doneCells(db, projectId, w.id)).map((c) => cellKey(c.componentId, c.place)));
      const accepted = this.registry.quality ? await this.registry.quality.acceptedCellsOf(db, projectId, w.id) : new Set<string>();
      const wt = weights.get(w.id) ?? {};
      const credit = workCredit(w, wt, done, accepted);
      const parts = w.components.map((c) => ({ id: c.id, done: w.places.filter((p) => done.has(cellKey(c.id, p))).length, credited: w.places.filter((p) => done.has(cellKey(c.id, p)) && (!c.holdPoint || accepted.has(cellKey(c.id, p)))).length }));
      rows.push({ work: w, weights: wt, credit, parts });
    }
    return { works, activityWeight, rows };
  }

  /** site.progress.reported: the activities named get their works by place added to the site's percent (which counted them 0) */
  async augment(db: Kysely<any>, projectId: string, items: ReportedItem[]): Promise<ReportedItem[]> {
    if (!this.registry.site || !items.length) return items;
    const { activityWeight, rows } = await this.credits(db, projectId, new Set(items.map((i) => i.activityId)));
    if (!rows.length) return items;
    return items.map((it) => {
      const mine = rows.filter((r) => r.work.activityId === it.activityId);
      if (!mine.length) return it;
      const percent = activityPercent(it.percent, mine.map((r) => ({ weight: r.work.weight, credit: r.credit })), activityWeight[it.activityId] ?? 0);
      return { ...it, percent, actualFinish: percent >= 100 ? it.actualFinish : null, detail: { byPlace: mine.map((r) => ({ work: r.work.number, credit: Math.round(r.credit * 10000) / 100 })) } };
    });
  }

  /** a change of acceptance (quality events): the activity of the work is proposed again from the site's percent and its works by place */
  async recompute(ctx: RequestContext, projectId: string, workItemId: string, actorId: string, ref: string | null): Promise<string> {
    const site = this.registry.site;
    if (!site) return 'off';
    const { works } = await site.keyedWorks(this.db(ctx), projectId);
    const work = works.find((w) => w.id === workItemId);
    if (!work?.activityId) return 'nothing';
    const activityId = work.activityId;
    const today = new Date(Date.now()).toISOString().slice(0, 10);
    /* audit PCX-03: the facts are read under the schedule's lock; PCX-04: the start stays the site's (or the activity's own), never the event's day */
    return this.schedule.proposeProgress(ctx, projectId, today, async (trx) => {
      const base = (await site.basePercent(trx, projectId, [activityId]))[activityId] ?? { percent: 0, actualStart: null, actualFinish: null };
      return this.augment(trx, projectId, [{ activityId, percent: base.percent, actualStart: base.actualStart, actualFinish: base.actualFinish }]);
    }, actorId, 'site', ref);
  }

  /* ---------------------------------------------------------------- the weights page */
  async view(ctx: RequestContext, projectId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.schedule.view', rec);
    const { rows } = await this.credits(this.db(ctx), projectId);
    return {
      sources: { site: !!this.registry.site, quality: !!this.registry.quality },
      works: rows.map((r) => ({ id: r.work.id, number: r.work.number, title: r.work.title, activityId: r.work.activityId, places: r.work.places.length, credit: Math.round(r.credit * 10000) / 100,
        parts: r.work.components.map((c) => ({ id: c.id, code: c.code, name: c.name, holdPoint: c.holdPoint, weight: r.weights[c.id] ?? null, done: r.parts.find((p) => p.id === c.id)?.done ?? 0, credited: r.parts.find((p) => p.id === c.id)?.credited ?? 0 })) })),
      frozen: !!(await this.db(ctx).selectFrom('pc_schedules as s').innerJoin('pc_baselines as b', 'b.schedule_id', 's.id').select('b.id').where('s.project_id', '=', toBin(projectId)).executeTakeFirst().catch(() => null)),
      can: { manage: (await this.authz.check(ctx, 'project-controls.schedule.manage', rec)).allowed, baseline: (await this.authz.check(ctx, 'project-controls.baseline.manage', rec)).allowed },
    };
  }
  async saveWeights(ctx: RequestContext, projectId: string, workItemId: string, weights: Record<string, number>, reason: string | null, actorId: string, expected?: Record<string, number | null> | null): Promise<void> {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.schedule.manage', rec);
    const db = this.db(ctx);
    const site = this.registry.site;
    const work = site ? (await site.keyedWorks(db, projectId)).works.find((w) => w.id === workItemId) : null;
    if (!work) throw new ProblemException(404, 'not-found', 'Not a work measured by place of this project');
    const unknown = Object.keys(weights).filter((k) => !work.components.some((c) => c.id === k));
    if (unknown.length) throw new ProblemException(400, 'validation', 'A part is not of this work', {}, unknown.map((k) => ({ path: `weights.${k}`, message: 'unknown' })));
    /* audit PCX-05: every part is given its weight (a missing one would weigh 1 against weights such as 50 or 30) */
    const missing = work.components.filter((c) => weights[c.id] === undefined);
    if (missing.length) throw new ProblemException(400, 'weights-incomplete', 'Give a weight to every part of the work', {}, missing.map((c) => ({ path: `weights.${c.id}`, message: c.code })));
    if (Object.values(weights).reduce((s, x) => s + x, 0) <= 0) throw new ProblemException(400, 'validation', 'The weights add up to nothing', {}, [{ path: 'weights', message: 'zero' }]);
    /* audit PCX-02 (P2, PROGRESS_RULES_STANDARD): the rules of credit are frozen with the baseline: only who may set the
       baseline changes them, with the reason kept (the reported periods' points are snapshots and stay as they were) */
    const baseline = await db.selectFrom('pc_schedules as s').innerJoin('pc_baselines as b', 'b.schedule_id', 's.id').select('b.id').where('s.project_id', '=', toBin(projectId)).executeTakeFirst().catch(() => null);
    if (baseline) {
      if (!(await this.authz.check(ctx, 'project-controls.baseline.manage', rec)).allowed) throw new ProblemException(403, 'baseline-frozen', 'The weights are frozen with the baseline: whoever sets the baseline changes them');
      if (!reason?.trim()) throw new ProblemException(400, 'reason-required', 'A baseline is set: give the reason for changing the weights', {}, [{ path: 'reason', message: 'required' }]);
    }
    const before = (await this.weightsOf(db, projectId)).get(workItemId) ?? {};
    /* audit PCX-06: the weights the editor saw must still be the stored ones */
    if (expected) for (const c of work.components) if ((before[c.id] ?? null) !== (expected[c.id] ?? null)) throw new ProblemException(409, 'version-conflict', 'The weights were changed meanwhile');
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('pc_credit_weights').where('project_id', '=', toBin(projectId)).where('work_item_id', '=', toBin(workItemId)).execute();
      for (const [c, w] of Object.entries(weights)) await trx.insertInto('pc_credit_weights').values({ id: toBin(uuidv7()), project_id: toBin(projectId), work_item_id: toBin(workItemId), component_id: toBin(c), weight: w, created_by: toBin(actorId), updated_by: toBin(actorId), created_at: instant(new Date()), updated_at: instant(new Date()) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.credit-weights.saved', objectModule: 'project-controls', objectType: 'work', objectId: workItemId, projectId, changes: { before, after: weights, reason: reason?.trim() || null, baseline: !!baseline } });
    });
    /* audit PCX-02: the activity is proposed again at once (not left stale until the next report or acceptance) */
    await this.recompute(ctx, projectId, workItemId, actorId, 'weights').catch(() => null);
  }
}
