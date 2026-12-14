/* Weekly work plans (PC-9; Last Planner System): commitments for a week and their result. Read with schedule.view;
   committing and closing a week with progress.update (the people who record progress on site). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import type { WeeklyPlan } from '@pax/domain';
import type { ClosePlanBody, RequestContext, WeeklyPlanBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));

/* WF-1c (WORK-FRONTS.md §9.7): site registers how its released work packages read as weekly commitments (PPC on the
   package), so the weekly plan shows them beside the activities. Project controls imports nothing of site and works
   alone: with no source (no site, or site without work fronts), there are no package weeks. */
export interface PackagePlanSource { packagePlans(db: Kysely<any>, projectId: string, legalEntityId: string): Promise<WeeklyPlan[]> }
@Injectable()
export class PackagePlanRegistry {
  source: PackagePlanSource | null = null;
  register(s: PackagePlanSource) { this.source = s; }
}

@Injectable()
export class PlanService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(PackagePlanRegistry) private readonly packages: PackagePlanRegistry,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private async record(ctx: RequestContext, projectId: string) { const p = await this.company.getProject(ctx, projectId); return { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId }; }

  async list(ctx: RequestContext, projectId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.schedule.view', rec);
    const db = this.db(ctx);
    const plans = await db.selectFrom('pc_weekly_plans').selectAll().where('project_id', '=', toBin(projectId)).orderBy('week_start', 'desc').limit(60).execute();
    const items = plans.length ? await db.selectFrom('pc_plan_items').selectAll().where('plan_id', 'in', plans.map((p) => p.id)).orderBy('sort').execute() : [];
    return {
      items: plans.map((p) => ({
        weekStart: day(p.week_start)!, status: p.status, closedAt: p.closed_at ? `${String(p.closed_at).replace(' ', 'T')}Z` : null,
        items: items.filter((i) => fromBin(i.plan_id) === fromBin(p.id)).map((i) => ({ activityId: fromBin(i.activity_id), code: i.activity_code, name: i.activity_name, targetPct: i.target_pct === null ? null : Number(i.target_pct), done: i.done === null ? null : Boolean(i.done), reason: i.reason ?? null, note: i.note ?? null })),
      })),
      canEdit: (await this.authz.check(ctx, 'project-controls.progress.update', rec)).allowed,
      packageWeeks: this.packages.source ? await this.packages.source.packagePlans(db, projectId, rec.legalEntityId) : [],
    };
  }

  async commit(ctx: RequestContext, projectId: string, weekStart: string, b: WeeklyPlanBody, actorUserId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.progress.update', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const acts = b.items.length ? await trx.selectFrom('pc_activities').select(['id', 'code', 'name']).where('project_id', '=', toBin(projectId)).where('id', 'in', b.items.map((i) => toBin(i.activityId))).execute() : [];
      const known = new Map(acts.map((a) => [fromBin(a.id), a]));
      if (b.items.some((i) => !known.has(i.activityId))) throw new ProblemException(422, 'unknown-activity', 'An activity is not one of this project\'s');
      let p = await trx.selectFrom('pc_weekly_plans').selectAll().where('project_id', '=', toBin(projectId)).where('week_start', '=', weekStart).forUpdate().executeTakeFirst();
      if (p && p.status === 'closed') throw new ProblemException(409, 'invalid-state', 'This week is closed');
      if (!p) { await trx.insertInto('pc_weekly_plans').values({ id: toBin(uuidv7()), project_id: toBin(projectId), week_start: weekStart, created_by: toBin(actorUserId) }).execute(); p = await trx.selectFrom('pc_weekly_plans').selectAll().where('project_id', '=', toBin(projectId)).where('week_start', '=', weekStart).executeTakeFirstOrThrow(); }
      await trx.deleteFrom('pc_plan_items').where('plan_id', '=', p.id).execute();
      if (b.items.length) await trx.insertInto('pc_plan_items').values(b.items.map((i, k) => ({ id: toBin(uuidv7()), plan_id: p!.id, activity_id: toBin(i.activityId), activity_code: known.get(i.activityId)!.code, activity_name: known.get(i.activityId)!.name, target_pct: i.targetPct ?? null, note: i.note ?? null, sort: k }))).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.plan.committed', objectModule: 'project-controls', objectType: 'weekly-plan', objectId: fromBin(p.id), projectId, changes: { weekStart, items: b.items.length } });
    });
  }

  async close(ctx: RequestContext, projectId: string, weekStart: string, b: ClosePlanBody, actorUserId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.progress.update', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const p = await trx.selectFrom('pc_weekly_plans').selectAll().where('project_id', '=', toBin(projectId)).where('week_start', '=', weekStart).forUpdate().executeTakeFirst();
      if (!p) throw new ProblemException(404, 'not-found', 'Not found');
      if (p.status === 'closed') throw new ProblemException(409, 'invalid-state', 'This week is already closed');
      const items = await trx.selectFrom('pc_plan_items').select(['id', 'activity_id']).where('plan_id', '=', p.id).execute();
      const res = new Map(b.results.map((r) => [r.activityId, r]));
      if (items.some((i) => !res.has(fromBin(i.activity_id)))) throw new ProblemException(422, 'validation', 'Every commitment needs a result');
      for (const i of items) { const r = res.get(fromBin(i.activity_id))!; await trx.updateTable('pc_plan_items').set({ done: r.done, reason: r.done ? null : r.reason ?? 'other', note: r.note ?? null }).where('id', '=', i.id).execute(); }
      await trx.updateTable('pc_weekly_plans').set({ status: 'closed', closed_at: instant(new Date()), closed_by: toBin(actorUserId) }).where('id', '=', p.id).execute();
      const done = b.results.filter((r) => r.done).length;
      await this.audit.record(trx, ctx, { action: 'project-controls.plan.closed', objectModule: 'project-controls', objectType: 'weekly-plan', objectId: fromBin(p.id), projectId, changes: { weekStart, committed: items.length, done, ppc: items.length ? done / items.length : null } });
    });
  }
}
