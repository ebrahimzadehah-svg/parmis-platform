/* Risk management (F-012; ADR in DECISION_LOG "project risk register"). The project risk register (numbered R-001 …),
   its assessment before and after the response, the response and its action, links to activities and cost accounts, and
   the Monte Carlo analysis of finish and cost (@pax/domain simulateRisk) run on the stored schedule and kept as a run.
   Reading needs project-controls.schedule.view on THIS project; recording and running need project-controls.risk.manage.
   Money (cost impacts, EMV, cost percentiles, the cost settings) only with project-controls.cost.view, like changes. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { DEFAULT_SIMULATION, simulateRisk, type SimulationResult, type SimulationSettings, type ThreePoint } from '@pax/domain';
import type { RequestContext, RiskBody, RiskSettingsBody } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { ScheduleService } from './schedule.service';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const stamp = (v: unknown) => `${String(v).replace(' ', 'T')}Z`;

interface Assessment { probability: number; impactSchedule: number | null; impactCost: number | null; impactOther: number | null }
export interface RiskView extends Assessment {
  id: string; number: string; title: string; kind: 'threat' | 'opportunity'; category: string; status: 'open' | 'monitoring' | 'occurred' | 'closed';
  description: string | null; trigger: string | null; identifiedOn: string; ownerUserId: string | null; ownerName: string | null;
  response: string | null; responsePlan: string | null; actionOwner: string | null; actionDue: string | null; residual: Assessment | null;
  chance: number | null; days: ThreePoint | null; cost: ThreePoint | null; currency: string | null; activities: string[]; costAccounts: string[];
  closedOn: string | null; version: number; updatedAt: string;
}
export interface RiskRunView { id: string; at: string; dataDate: string | null; iterations: number; risks: number; deterministicFinish: string; p50Finish: string; p80Finish: string; currency: string | null; deterministicCost: number | null; p50Cost: number | null; p80Cost: number | null; onTime: number }

@Injectable()
export class RiskService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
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

  private static view(r: Record<string, any>, money: boolean): RiskView {
    return {
      id: fromBin(r.id), number: r.number, title: r.title, kind: r.kind, category: r.category, status: r.status, description: r.description ?? null, trigger: r.trigger_text ?? null,
      identifiedOn: day(r.identified_on)!, ownerUserId: r.owner_user_id ? fromBin(r.owner_user_id) : null, ownerName: r.owner_name ?? null,
      probability: Number(r.probability), impactSchedule: num(r.impact_schedule), impactCost: num(r.impact_cost), impactOther: num(r.impact_other),
      response: r.response ?? null, responsePlan: r.response_plan ?? null, actionOwner: r.action_owner ?? null, actionDue: day(r.action_due),
      residual: r.residual ? json<Assessment>(r.residual) : null, chance: num(r.chance), days: r.days ? json<ThreePoint>(r.days) : null,
      cost: money && r.cost ? json<ThreePoint>(r.cost) : null, currency: money ? r.currency ?? null : null,
      activities: json<string[]>(r.activities), costAccounts: json<string[]>(r.cost_accounts), closedOn: day(r.closed_on), version: Number(r.version), updatedAt: stamp(r.updated_at),
    };
  }
  private static runView(r: Record<string, any>, money: boolean): RiskRunView {
    return {
      id: fromBin(r.id), at: stamp(r.created_at), dataDate: day(r.data_date), iterations: Number(r.iterations), risks: Number(r.risks), deterministicFinish: day(r.deterministic_finish)!, p50Finish: day(r.p50_finish)!, p80Finish: day(r.p80_finish)!,
      currency: money ? r.currency ?? null : null, deterministicCost: money ? num(r.deterministic_cost) : null, p50Cost: money ? num(r.p50_cost) : null, p80Cost: money ? num(r.p80_cost) : null, onTime: Number(r.on_time),
    };
  }

  private async settingsOf(db: Kysely<any> | Transaction<any>, projectId: string): Promise<SimulationSettings & { saved: boolean; costBaseManual: number | null }> {
    const s = await db.selectFrom('pc_risk_settings').selectAll().where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return { ...DEFAULT_SIMULATION, saved: false, costBaseManual: null };
    const v = json<Partial<SimulationSettings> & { costBase?: number | null }>(s.settings);
    return { ...DEFAULT_SIMULATION, ...v, costBase: v.costBase ?? null, ranges: json<Record<string, ThreePoint>>(s.ranges), saved: true, costBaseManual: v.costBase ?? null };
  }
  /* the project's base currency (cost settings), else the currency most of its resources use */
  private async baseCurrency(db: Kysely<any> | Transaction<any>, projectId: string): Promise<string> {
    const cs = await db.selectFrom('pc_cost_settings').select('base_currency').where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (cs) return cs.base_currency;
    const cur = await db.selectFrom('pc_resources').select('currency').where('project_id', '=', toBin(projectId)).execute();
    const n = new Map<string, number>(); cur.forEach((r) => n.set(r.currency, (n.get(r.currency) ?? 0) + 1));
    return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'IRR';
  }
  /* without a manual base: the EAC of the latest progress point, else its BAC */
  private async latestEac(db: Kysely<any> | Transaction<any>, projectId: string): Promise<number | null> {
    const s = await db.selectFrom('pc_schedules').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst();
    if (!s) return null;
    const p = await db.selectFrom('pc_progress_points').select(['eac', 'bac']).where('schedule_id', '=', s.id).where('bac', 'is not', null).orderBy('data_date', 'desc').executeTakeFirst();
    return p ? num(p.eac) ?? num(p.bac) : null;
  }

  async get(ctx: RequestContext, projectId: string) {
    const rec = await this.record(ctx, projectId, 'project-controls.schedule.view');
    const money = await this.can(ctx, 'project-controls.cost.view', rec);
    const canManage = await this.can(ctx, 'project-controls.risk.manage', rec);
    const db = this.db(ctx);
    const rows = await db.selectFrom('pc_risks').selectAll().where('project_id', '=', toBin(projectId)).orderBy('seq').execute();
    const runs = await db.selectFrom('pc_risk_runs').select(['id', 'created_at', 'data_date', 'iterations', 'risks', 'deterministic_finish', 'p50_finish', 'p80_finish', 'currency', 'deterministic_cost', 'p50_cost', 'p80_cost', 'on_time'])
      .where('project_id', '=', toBin(projectId)).orderBy('created_at', 'desc').limit(60).execute();
    const latest = runs[0] ? await db.selectFrom('pc_risk_runs').select('result').where('id', '=', runs[0].id).executeTakeFirst() : null;
    const st = await this.settingsOf(db, projectId);
    const result = latest ? json<SimulationResult>(latest.result) : null;
    const settings = { iterations: st.iterations, seed: st.seed, durationMinPct: st.durationMinPct, durationMlPct: st.durationMlPct, durationMaxPct: st.durationMaxPct, ranges: st.ranges, saved: st.saved,
      ...(money ? { costBase: st.costBaseManual, costMinPct: st.costMinPct, costMaxPct: st.costMaxPct, costPerDay: st.costPerDay } : { costBase: null, costMinPct: null, costMaxPct: null, costPerDay: null }) };
    return {
      items: rows.map((r) => RiskService.view(r, money)), settings, currency: money ? await this.baseCurrency(db, projectId) : null,
      latest: result ? { ...RiskService.runView(runs[0]!, money), result: money ? result : { ...result, cost: null, deterministic: { ...result.deterministic, cost: null }, drivers: result.drivers.map((d) => ({ ...d, cost: 0 })) } } : null,
      runs: runs.map((r) => RiskService.runView(r, money)).reverse(),
      canManage, canCost: money,
    };
  }

  private async checkLinks(trx: Transaction<any>, projectId: string, b: RiskBody) {
    if (b.activities.length) {
      const s = await trx.selectFrom('pc_schedules').select('id').where('project_id', '=', toBin(projectId)).executeTakeFirst();
      const found = s ? await trx.selectFrom('pc_activities').select('id').where('schedule_id', '=', s.id).where('id', 'in', b.activities.map(toBin)).execute() : [];
      if (found.length !== new Set(b.activities).size) throw new ProblemException(422, 'unknown-activity', 'An activity is not one of this project\'s schedule');
    }
    if (b.costAccounts?.length) {
      const found = await trx.selectFrom('pc_cost_accounts').select('id').where('project_id', '=', toBin(projectId)).where('id', 'in', b.costAccounts.map(toBin)).execute();
      if (found.length !== new Set(b.costAccounts).size) throw new ProblemException(422, 'unknown-account', 'A cost account is not one of this project\'s');
    }
    if (b.ownerUserId) {
      const m = await trx.selectFrom('core_memberships').select('id').where('user_id', '=', toBin(b.ownerUserId)).where('status', '=', 'active').executeTakeFirst();
      if (!m) throw new ProblemException(422, 'unknown-owner', 'The risk owner is not a member of this company');
    }
    if (b.response && !(b.kind === 'threat' ? ['avoid', 'mitigate', 'transfer', 'accept', 'escalate'] : ['exploit', 'enhance', 'share', 'accept', 'escalate']).includes(b.response))
      throw new ProblemException(422, 'response-kind', 'This response does not fit the kind of risk', {}, [{ path: 'response', message: `${b.kind}:${b.response}` }]);
  }

  private values(b: RiskBody, money: boolean, currency: string) {
    return {
      title: b.title, kind: b.kind, category: b.category, status: b.status, description: b.description ?? null, trigger_text: b.trigger ?? null, identified_on: b.identifiedOn,
      owner_user_id: b.ownerUserId ? toBin(b.ownerUserId) : null, owner_name: b.ownerName ?? null,
      probability: b.probability, impact_schedule: b.impactSchedule, impact_cost: b.impactCost, impact_other: b.impactOther,
      response: b.response ?? null, response_plan: b.responsePlan ?? null, action_owner: b.actionOwner ?? null, action_due: b.actionDue ?? null,
      residual: b.residual ? JSON.stringify(b.residual) : null, chance: b.chance ?? null, days: b.days ? JSON.stringify(b.days) : null,
      ...(money && b.cost !== undefined ? { cost: b.cost ? JSON.stringify(b.cost) : null, currency: b.cost ? currency : null } : {}),
      activities: JSON.stringify([...new Set(b.activities)]), cost_accounts: JSON.stringify([...new Set(b.costAccounts ?? [])]),
    };
  }

  async create(ctx: RequestContext, projectId: string, b: RiskBody, actorUserId: string): Promise<{ id: string; number: string }> {
    const rec = await this.record(ctx, projectId, 'project-controls.risk.manage');
    const money = await this.can(ctx, 'project-controls.cost.view', rec);
    return this.db(ctx).transaction().execute(async (trx) => {
      await this.checkLinks(trx, projectId, b);
      const last = await trx.selectFrom('pc_risks').select('seq').where('project_id', '=', toBin(projectId)).orderBy('seq', 'desc').forUpdate().executeTakeFirst();
      const seq = Number(last?.seq ?? 0) + 1;
      const number = `R-${String(seq).padStart(3, '0')}`;
      const id = uuidv7();
      await trx.insertInto('pc_risks').values({ id: toBin(id), project_id: toBin(projectId), seq, number, ...this.values(b, money, await this.baseCurrency(trx, projectId)), closed_on: b.status === 'closed' ? b.identifiedOn : null, created_by: toBin(actorUserId) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.risk.created', objectModule: 'project-controls', objectType: 'risk', objectId: id, projectId, changes: { number, ...b } });
      return { id, number };
    });
  }

  async update(ctx: RequestContext, projectId: string, id: string, version: number, b: RiskBody, actorUserId: string): Promise<void> {
    const rec = await this.record(ctx, projectId, 'project-controls.risk.manage');
    const money = await this.can(ctx, 'project-controls.cost.view', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await trx.selectFrom('pc_risks').selectAll().where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      if (Number(r.version) !== version) throw new ProblemException(409, 'version-conflict', 'Changed meanwhile');
      await this.checkLinks(trx, projectId, b);
      const closedOn = b.status === 'closed' ? day(r.closed_on) ?? new Date().toISOString().slice(0, 10) : null;
      await trx.updateTable('pc_risks').set({ ...this.values(b, money, r.currency ?? await this.baseCurrency(trx, projectId)), closed_on: closedOn, version: version + 1, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', r.id).execute();
      const before = RiskService.view(r, true);
      await this.audit.record(trx, ctx, { action: 'project-controls.risk.updated', objectModule: 'project-controls', objectType: 'risk', objectId: id, projectId,
        changes: { number: r.number, from: { status: before.status, probability: before.probability, impactSchedule: before.impactSchedule, impactCost: before.impactCost, impactOther: before.impactOther, chance: before.chance }, to: b } });
    });
  }

  async remove(ctx: RequestContext, projectId: string, id: string): Promise<void> {
    await this.record(ctx, projectId, 'project-controls.risk.manage');
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await trx.selectFrom('pc_risks').selectAll().where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).executeTakeFirst();
      if (!r) throw notFound();
      /* a risk that occurred is history: it is closed, not removed */
      if (r.status === 'occurred') throw new ProblemException(409, 'risk-occurred', 'A risk that occurred stays in the register; close it instead');
      await trx.deleteFrom('pc_risks').where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.risk.deleted', objectModule: 'project-controls', objectType: 'risk', objectId: id, projectId, changes: { number: r.number, title: r.title } });
    });
  }

  async saveSettings(ctx: RequestContext, projectId: string, b: RiskSettingsBody, actorUserId: string): Promise<void> {
    const rec = await this.record(ctx, projectId, 'project-controls.risk.manage');
    const money = await this.can(ctx, 'project-controls.cost.view', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const old = await this.settingsOf(trx, projectId);
      const v = {
        iterations: b.iterations, seed: b.seed, durationMinPct: b.durationMinPct, durationMlPct: b.durationMlPct, durationMaxPct: b.durationMaxPct,
        /* someone without cost.view keeps the stored cost settings */
        costBase: money && b.costBase !== undefined ? b.costBase : old.costBaseManual, costMinPct: money && b.costMinPct !== undefined ? b.costMinPct : old.costMinPct,
        costMaxPct: money && b.costMaxPct !== undefined ? b.costMaxPct : old.costMaxPct, costPerDay: money && b.costPerDay !== undefined ? b.costPerDay : old.costPerDay,
      };
      const row = await trx.selectFrom('pc_risk_settings').select('id').where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      const vals = { settings: JSON.stringify(v), ranges: JSON.stringify(b.ranges), updated_at: instant(new Date()), updated_by: toBin(actorUserId) };
      if (row) await trx.updateTable('pc_risk_settings').set(vals).where('id', '=', row.id).execute();
      else await trx.insertInto('pc_risk_settings').values({ id: toBin(uuidv7()), project_id: toBin(projectId), ...vals, created_by: toBin(actorUserId) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.risk.settings-saved', objectModule: 'project-controls', objectType: 'risk-settings', objectId: projectId, projectId, changes: { ...v, ranges: Object.keys(b.ranges).length } });
    });
  }

  /* one Monte Carlo analysis of the stored schedule and the open quantified risks, kept as a run */
  async simulate(ctx: RequestContext, projectId: string, actorUserId: string): Promise<RiskRunView & { result: SimulationResult }> {
    const rec = await this.record(ctx, projectId, 'project-controls.risk.manage');
    const money = await this.can(ctx, 'project-controls.cost.view', rec);
    return this.db(ctx).transaction().execute(async (trx) => {
      const sched = await this.schedules.engineInputOf(trx, projectId);
      if (!sched) throw new ProblemException(409, 'no-schedule', 'The project has no schedule to analyse');
      const st = await this.settingsOf(trx, projectId);
      const costBase = st.costBaseManual ?? await this.latestEac(trx, projectId);
      const rows = await trx.selectFrom('pc_risks').selectAll().where('project_id', '=', toBin(projectId)).where('status', 'in', ['open', 'monitoring']).execute();
      const risks = rows.map((r) => RiskService.view(r, true)).filter((r) => r.chance !== null && r.chance > 0 && (r.days || r.cost))
        .map((r) => ({ id: r.id, kind: r.kind, chance: r.chance!, days: r.days, cost: costBase === null ? null : r.cost, activityIds: r.activities }));
      const result = simulateRisk(sched.input, risks, { ...st, costBase });
      if (!result) throw new ProblemException(422, 'schedule-invalid', 'The schedule is not valid');
      const id = uuidv7();
      const currency = costBase === null ? null : await this.baseCurrency(trx, projectId);
      await trx.insertInto('pc_risk_runs').values({
        id: toBin(id), project_id: toBin(projectId), data_date: sched.input.dataDate ?? null, iterations: result.iterations, risks: risks.length,
        deterministic_finish: result.deterministic.finish, p50_finish: result.finish.p50, p80_finish: result.finish.p80, currency,
        deterministic_cost: result.deterministic.cost, p50_cost: result.cost?.p50 ?? null, p80_cost: result.cost?.p80 ?? null, on_time: Math.round(result.onTime.probability * 10000) / 10000,
        result: JSON.stringify(result), created_by: toBin(actorUserId),
      }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.risk.simulated', objectModule: 'project-controls', objectType: 'risk-run', objectId: id, projectId,
        changes: { iterations: result.iterations, seed: result.seed, risks: risks.length, p50Finish: result.finish.p50, p80Finish: result.finish.p80, p50Cost: result.cost?.p50 ?? null, p80Cost: result.cost?.p80 ?? null } });
      const row = await trx.selectFrom('pc_risk_runs').selectAll().where('id', '=', toBin(id)).executeTakeFirstOrThrow();
      return { ...RiskService.runView(row, money), result: money ? result : { ...result, cost: null, deterministic: { ...result.deterministic, cost: null }, drivers: result.drivers.map((d) => ({ ...d, cost: 0 })) } };
    });
  }
}
