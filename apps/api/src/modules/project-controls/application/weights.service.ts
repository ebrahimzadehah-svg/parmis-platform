/* Physical progress weights and stage progress (F-006; legacy phys.js pmModel/pmView and the versioned procedure tables).
   Three-level weight sets: a draft is edited (schedule.manage), approved with a date and a reference (baseline.manage,
   sensitive: it changes what progress means), then locked; a later draft needs a reason. The approved set in force
   weighs the schedule when its weighting is "physical". Stage tables per kind are versioned: each save is a new dated
   version. A stage reached on an activity (recorded here, or reported by the procurement module) is measured by the
   version in force on its date and reaches the schedule as a proposal project controls approves (ADR-089 module
   independence: no other module changes the schedule). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { checkStageTable, DEFAULT_STAGE_TABLES, DEFAULT_WEIGHT_SET, stagePercent, stageTableAt, type Stage, type ProgressStageKind, type StageTable, type WeightSetDef } from '@pax/domain';
import type { ApproveWeightsBody, RequestContext, StageMarkBody, StageTableBody, WeightSetBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { IdentityService } from '../../identity/public-api';
import { baselineDurations, contractScopeOf, physicalFor } from './physical';
import { ScheduleService, type ProgressSource } from './schedule.service';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const stamp = (v: unknown) => (v ? `${String(v).replace(' ', 'T')}Z` : null);
/* the first version of a kind, made from the default table at first use, is in force from the start */
const FIRST_DAY = '2000-01-01';

@Injectable()
export class WeightService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(IdentityService) private readonly identity: IdentityService,
    @Inject(ScheduleService) private readonly schedules: ScheduleService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private async record(ctx: RequestContext, projectId: string, permission: string) {
    const p = await this.company.getProject(ctx, projectId);
    const rec = { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
    await this.authz.assert(ctx, permission, rec);
    return rec;
  }
  private async can(ctx: RequestContext, permission: string, rec: { projectId: string }) { return (await this.authz.check(ctx, permission, rec)).allowed; }

  private async tablesOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<(StageTable & { note: string | null; createdAt: string | null })[]> {
    return (await db.selectFrom('pc_stage_tables').selectAll().where('project_id', '=', toBin(projectId)).orderBy('kind').orderBy('number').execute())
      .map((r) => ({ kind: r.kind as ProgressStageKind, version: Number(r.number), effectiveFrom: day(r.effective_from)!, stages: json<Stage[]>(r.stages), note: r.note ?? null, createdAt: stamp(r.created_at) }));
  }

  async get(ctx: RequestContext, projectId: string) {
    const rec = await this.record(ctx, projectId, 'project-controls.schedule.view');
    const db = this.db(ctx);
    const { acts, weightMode } = await this.schedules.activitiesOf(db, projectId);
    const sets = await db.selectFrom('pc_weight_sets').selectAll().where('project_id', '=', toBin(projectId)).orderBy('number', 'desc').execute();
    const draft = sets.find((x) => x.status === 'draft') ?? null;
    const current = sets.find((x) => x.status === 'approved') ?? null;
    const defOf = (r: Record<string, any> | null): WeightSetDef => (r ? { ...DEFAULT_WEIGHT_SET, ...json<WeightSetDef>(r.definition) } : DEFAULT_WEIGHT_SET);
    const costs = await this.schedules.costWeights(db, projectId, acts);
    const people = [...new Set(sets.map((x) => x.approved_by).filter(Boolean).map((b) => fromBin(b)))];
    const names = Object.fromEntries([...(await this.identity.namesOf(people))].map(([k, v]) => [k, v.displayName ?? '']));
    const marks = await db.selectFrom('pc_stage_marks').selectAll().where('project_id', '=', toBin(projectId)).orderBy('reached_on', 'desc').orderBy('created_at', 'desc').limit(500).execute();
    const bl = await baselineDurations(db, projectId);
    /* costs leave as shares of the total (proportions only, no amounts): the page weighs live with the same rule */
    const costSum = costs ? Object.values(costs).reduce((n, v) => n + v, 0) : 0;
    return {
      weightMode, scope: await contractScopeOf(db, projectId),
      activities: acts.map((a) => ({ id: a.id, code: a.code, name: a.name, parentId: a.parentId, phase: a.phase, milestone: a.milestone, responsible: a.responsible,
        durationDays: bl.get(a.id) ?? a.durationDays, costShare: costs && costSum > 0 && costs[a.id] ? costs[a.id]! / costSum : null })),
      sets: sets.map((x) => ({ number: Number(x.number), status: x.status, reason: x.reason ?? null, approvedOn: day(x.approved_on), reference: x.reference ?? null, approvedBy: x.approved_by ? names[fromBin(x.approved_by)] ?? null : null, approvedAt: stamp(x.approved_at), createdAt: stamp(x.created_at),
        weights: x.snapshot ? json<{ weights: Record<string, number> }>(x.snapshot).weights : null })),
      draft: draft ? { number: Number(draft.number), definition: defOf(draft), reason: draft.reason ?? null } : null,
      current: current ? { number: Number(current.number), definition: defOf(current), approvedOn: day(current.approved_on), reference: current.reference ?? null } : null,
      /* the draft's weights as they would measure, and the weights in force */
      proposed: await physicalFor(db, projectId, acts, costs, defOf(draft ?? current)),
      inForce: current ? await physicalFor(db, projectId, acts, costs, defOf(current)) : null,
      stageTables: await this.tablesOf(db, projectId), defaults: DEFAULT_STAGE_TABLES,
      marks: marks.map((m) => ({ id: fromBin(m.id), activityId: fromBin(m.activity_id), kind: m.kind, stageKey: m.stage_key, reachedOn: day(m.reached_on)!, reference: m.reference ?? null, tableNumber: Number(m.table_number), percent: Number(m.percent), source: m.source, outcome: m.outcome, createdAt: stamp(m.created_at) })),
      canManage: await this.can(ctx, 'project-controls.schedule.manage', rec), canApprove: await this.can(ctx, 'project-controls.baseline.manage', rec), canRecord: await this.can(ctx, 'project-controls.progress.update', rec),
    };
  }

  async saveDraft(ctx: RequestContext, projectId: string, b: WeightSetBody, actor: string): Promise<{ number: number }> {
    await this.record(ctx, projectId, 'project-controls.schedule.manage');
    const def: WeightSetDef = { phaseWeights: b.phaseWeights, unitLevel: b.unitLevel, unitMethod: b.unitMethod, unitManual: b.unitManual, activityMethod: b.activityMethod, activityManual: b.activityManual };
    return this.db(ctx).transaction().execute(async (trx) => {
      const sets = await trx.selectFrom('pc_weight_sets').select(['id', 'number', 'status']).where('project_id', '=', toBin(projectId)).orderBy('number', 'desc').forUpdate().execute();
      const approved = sets.some((x) => x.status === 'approved');
      /* locked: once a set is approved, a new draft says why the weights change */
      if (approved && !b.reason?.trim()) throw new ProblemException(422, 'reason-needed', 'The weights are approved: say why they change', {}, [{ path: 'reason', message: 'required' }]);
      const draft = sets.find((x) => x.status === 'draft');
      const v = { definition: JSON.stringify(def), reason: b.reason?.trim() || null, updated_at: instant(new Date()), updated_by: toBin(actor) };
      let number: number;
      if (draft) { number = Number(draft.number); await trx.updateTable('pc_weight_sets').set(v).where('id', '=', draft.id).execute(); }
      else { number = Number(sets[0]?.number ?? 0) + 1; await trx.insertInto('pc_weight_sets').values({ id: toBin(uuidv7()), project_id: toBin(projectId), number, status: 'draft', ...v, created_by: toBin(actor) }).execute(); }
      /* a schedule weighted by a draft (none approved yet) follows it */
      if (!approved) await this.schedules.recalcProject(trx, projectId);
      await this.audit.record(trx, ctx, { action: 'project-controls.weights.draft-saved', objectModule: 'project-controls', objectType: 'weight-set', objectId: projectId, projectId, changes: { number, ...def, unitManual: Object.keys(def.unitManual).length, activityManual: Object.keys(def.activityManual).length, reason: b.reason ?? null } });
      return { number };
    });
  }

  async discardDraft(ctx: RequestContext, projectId: string): Promise<void> {
    await this.record(ctx, projectId, 'project-controls.schedule.manage');
    await this.db(ctx).transaction().execute(async (trx) => {
      const d = await trx.selectFrom('pc_weight_sets').select(['id', 'number']).where('project_id', '=', toBin(projectId)).where('status', '=', 'draft').executeTakeFirst();
      if (!d) throw new ProblemException(404, 'not-found', 'No draft');
      await trx.deleteFrom('pc_weight_sets').where('id', '=', d.id).execute();
      await this.schedules.recalcProject(trx, projectId);
      await this.audit.record(trx, ctx, { action: 'project-controls.weights.draft-discarded', objectModule: 'project-controls', objectType: 'weight-set', objectId: projectId, projectId, changes: { number: Number(d.number) } });
    });
  }

  async approve(ctx: RequestContext, projectId: string, b: ApproveWeightsBody, actor: string): Promise<{ number: number }> {
    await this.record(ctx, projectId, 'project-controls.baseline.manage');
    return this.db(ctx).transaction().execute(async (trx) => {
      const d = await trx.selectFrom('pc_weight_sets').selectAll().where('project_id', '=', toBin(projectId)).where('status', '=', 'draft').forUpdate().executeTakeFirst();
      if (!d) throw new ProblemException(409, 'no-draft', 'There is no draft of weights to approve');
      const def = { ...DEFAULT_WEIGHT_SET, ...json<WeightSetDef>(d.definition) };
      const { acts } = await this.schedules.activitiesOf(trx, projectId);
      const p = await physicalFor(trx, projectId, acts, await this.schedules.costWeights(trx, projectId, acts), def);
      if (!p || p.issues.includes('no-weighted-activity')) throw new ProblemException(422, 'no-weighted-activity', 'No activity carries weight: give the activities their contract sections first');
      await trx.updateTable('pc_weight_sets').set({ status: 'superseded', updated_at: instant(new Date()), updated_by: toBin(actor) }).where('project_id', '=', toBin(projectId)).where('status', '=', 'approved').execute();
      await trx.updateTable('pc_weight_sets').set({ status: 'approved', approved_on: b.approvedOn, reference: b.reference, approved_by: toBin(actor), approved_at: instant(new Date()), snapshot: JSON.stringify({ weights: p.weights, phases: p.phases }), updated_at: instant(new Date()), updated_by: toBin(actor) }).where('id', '=', d.id).execute();
      await this.schedules.recalcProject(trx, projectId);
      await this.audit.record(trx, ctx, { action: 'project-controls.weights.approved', objectModule: 'project-controls', objectType: 'weight-set', objectId: projectId, projectId, changes: { number: Number(d.number), approvedOn: b.approvedOn, reference: b.reference, phases: p.phases.map((x) => ({ phase: x.phase, weight: Math.round(x.weight * 10000) / 100, units: x.units.length })) } });
      return { number: Number(d.number) };
    });
  }

  async saveStageTable(ctx: RequestContext, projectId: string, kind: ProgressStageKind, b: StageTableBody, actor: string): Promise<{ number: number }> {
    await this.record(ctx, projectId, 'project-controls.schedule.manage');
    const issues = checkStageTable(b.stages);
    if (issues.length) throw new ProblemException(422, 'stage-table-invalid', 'The stages are not in order or do not end at 100 %', {}, issues.map((i) => ({ path: 'stages', message: i })));
    return this.db(ctx).transaction().execute(async (trx) => {
      const last = await trx.selectFrom('pc_stage_tables').select(['number', 'effective_from']).where('project_id', '=', toBin(projectId)).where('kind', '=', kind).orderBy('number', 'desc').forUpdate().executeTakeFirst();
      /* a version in force from a date before the last one would rewrite reports already measured */
      if (last && b.effectiveFrom < day(last.effective_from)!) throw new ProblemException(422, 'effective-before-last', 'A new version starts on or after the last one', {}, [{ path: 'effectiveFrom', message: day(last.effective_from)! }]);
      const number = Number(last?.number ?? 0) + 1;
      await trx.insertInto('pc_stage_tables').values({ id: toBin(uuidv7()), project_id: toBin(projectId), kind, number, effective_from: b.effectiveFrom, stages: JSON.stringify(b.stages), note: b.note ?? null, created_by: toBin(actor), updated_by: toBin(actor) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.stages.table-saved', objectModule: 'project-controls', objectType: 'stage-table', objectId: projectId, projectId, changes: { kind, number, effectiveFrom: b.effectiveFrom, stages: b.stages } });
      return { number };
    });
  }

  /* for the site's daily report (track 2): the stage tables in force on a date, per kind (a kind with no saved version
     reads the default table); the site records stage keys from these, never percentages */
  async stageOptions(db: Kysely<any>, projectId: string, date: string): Promise<Record<ProgressStageKind, { version: number; stages: Stage[] }>> {
    const tables = await this.tablesOf(db, projectId);
    const out = {} as Record<ProgressStageKind, { version: number; stages: Stage[] }>;
    for (const k of Object.keys(DEFAULT_STAGE_TABLES) as ProgressStageKind[]) { const t = stageTableAt(tables, k, date); out[k] = t ? { version: t.version, stages: t.stages } : { version: 0, stages: DEFAULT_STAGE_TABLES[k] }; }
    return out;
  }

  /* a stage reached: measured by the table in force on its date, then proposed to the schedule */
  async recordMark(ctx: RequestContext, projectId: string, b: StageMarkBody, actor: string): Promise<{ id: string; percent: number; outcome: string }> {
    await this.record(ctx, projectId, 'project-controls.progress.update');
    return this.mark(ctx, projectId, b, actor, 'stages');
  }

  /* the procurement module's stage of an order linked to an activity (event; nothing for a company without a schedule) */
  async markFromModule(ctx: RequestContext, p: { projectId: string; activityId: string; stage: string; date: string; reference?: string | null; kind?: ProgressStageKind }, actor: string, source: ProgressSource): Promise<void> {
    await this.mark(ctx, p.projectId, { activityId: p.activityId, kind: p.kind ?? 'procurement', stageKey: p.stage, reachedOn: p.date, reference: p.reference ?? null }, actor, source).catch((e) => {
      /* a stage the project's table does not know, or an activity no longer in the schedule: nothing proposed */
      if (e instanceof ProblemException && (e.getStatus() === 422 || e.getStatus() === 404)) return;
      throw e;
    });
  }

  private async mark(ctx: RequestContext, projectId: string, b: StageMarkBody, actor: string, source: ProgressSource): Promise<{ id: string; percent: number; outcome: string }> {
    const db = this.db(ctx);
    const prepared = await db.transaction().execute(async (trx) => {
      const { acts } = await this.schedules.activitiesOf(trx, projectId);
      const a = acts.find((x) => x.id === b.activityId);
      if (!a || acts.some((x) => x.parentId === a.id)) throw new ProblemException(422, 'unknown-activity', 'Not an activity of this project\'s schedule');
      let tables = (await this.tablesOf(trx, projectId)).filter((t) => t.kind === b.kind);
      if (!tables.length) {
        await trx.insertInto('pc_stage_tables').values({ id: toBin(uuidv7()), project_id: toBin(projectId), kind: b.kind, number: 1, effective_from: FIRST_DAY, stages: JSON.stringify(DEFAULT_STAGE_TABLES[b.kind]), note: 'default', created_by: toBin(actor), updated_by: toBin(actor) }).execute();
        tables = [{ kind: b.kind, version: 1, effectiveFrom: FIRST_DAY, stages: DEFAULT_STAGE_TABLES[b.kind], note: 'default', createdAt: null }];
      }
      const m = stagePercent(tables, b.kind, b.stageKey, b.reachedOn);
      if (!m) throw new ProblemException(422, 'unknown-stage', 'The stage is not in the table in force on that date', {}, [{ path: 'stageKey', message: b.stageKey }]);
      const first = await trx.selectFrom('pc_stage_marks').select('reached_on').where('project_id', '=', toBin(projectId)).where('activity_id', '=', toBin(a.id)).orderBy('reached_on').executeTakeFirst();
      const id = uuidv7();
      await trx.insertInto('pc_stage_marks').values({ id: toBin(id), project_id: toBin(projectId), activity_id: toBin(a.id), kind: b.kind, stage_key: b.stageKey, reached_on: b.reachedOn, reference: b.reference ?? null, table_number: m.version, percent: m.pct, source, outcome: 'recorded', created_by: toBin(actor), updated_by: toBin(actor) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.stages.reached', objectModule: 'project-controls', objectType: 'stage-mark', objectId: id, projectId, changes: { activity: a.code, kind: b.kind, stage: b.stageKey, reachedOn: b.reachedOn, table: m.version, percent: m.pct, source } });
      const stage = tables.find((t) => t.version === m.version)!.stages.find((s) => s.key === b.stageKey)!;
      const start = a.actualStart ?? (first ? day(first.reached_on)! < b.reachedOn ? day(first.reached_on)! : b.reachedOn : b.reachedOn);
      return { id, pct: m.pct, version: m.version, stage, start };
    });
    const outcome = await this.schedules.proposeProgress(ctx, projectId, b.reachedOn, [{ activityId: b.activityId, percent: prepared.pct, actualStart: prepared.start, actualFinish: prepared.pct >= 100 ? b.reachedOn : null,
      detail: { kind: b.kind, stage: b.stageKey, stageName: prepared.stage.name, percent: prepared.pct, table: prepared.version, reference: b.reference ?? null } }], actor, source, b.reference ?? `${b.kind}:${prepared.stage.name}`);
    await db.updateTable('pc_stage_marks').set({ outcome }).where('id', '=', toBin(prepared.id)).execute();
    return { id: prepared.id, percent: prepared.pct, outcome };
  }
}
