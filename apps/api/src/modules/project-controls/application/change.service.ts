/* Change management (PHASE6_PLAN 6.1 step PC-8b; legacy chg.js). Trends and change requests of a project, the client's
   decision and the implementation of an approved change: its cost into the budget of cost accounts (as approved
   changes), its days into the schedule and a new baseline revision with only this change — all in one transaction.
   Recording and deciding need project-controls.change.manage; implementing also needs cost.manage for the budget and
   schedule.manage with baseline.manage for the schedule. Money is shown only with cost.view. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely, Transaction } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import { canMove, type ChangeStatus } from '@pax/domain';
import type { ApplyChangeBody, ChangeBody, ChangeTransitionBody, CreateChangeBody, RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService, CompanyService } from '../../company-core/public-api';
import { OutboxService } from '../../jobs/public-api';
import { ScheduleService } from './schedule.service';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const day = (v: unknown) => (v === null || v === undefined ? null : String(v).slice(0, 10));
const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;
const notFound = () => new ProblemException(404, 'not-found', 'Not found');

export interface ChangeView {
  id: string; number: string; trendNumber: string | null; status: ChangeStatus; title: string; source: string; identifiedOn: string; description: string | null; probability: number | null; currency: string;
  est: { revenue: number | null; cost: number | null; days: number }; activities: string[]; costSplit: { accountId: string; amount: number | null }[];
  submittedOn: string | null; submittedRef: string | null; decidedOn: string | null; decisionRef: string | null;
  approved: { revenue: number | null; cost: number | null; days: number } | null;
  applied: null | { at: string; budget: { accountId: string; amount: number }[] | null; schedule: { mode: 'new' | 'extend'; activityId: string | null; baselineNumber: number } | null;
    /* F-011: the revision proposed in the contracts module for the approved contract amount (its own API, its own approval) */
    contract?: { contractId: string; contractCode: string; revisionId: string; number: number; at: string } | null };
  version: number; createdAt: string;
}

@Injectable()
export class ChangeService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
    @Inject(ScheduleService) private readonly schedules: ScheduleService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private async record(ctx: RequestContext, projectId: string) {
    const p = await this.company.getProject(ctx, projectId);
    return { projectId, legalEntityId: p.legalEntityId, orgUnitId: p.orgUnitId };
  }
  private async can(ctx: RequestContext, permission: string, record: { projectId: string }) { return (await this.authz.check(ctx, permission, record)).allowed; }

  private static view(r: Record<string, any>, money: boolean): ChangeView {
    const m = (v: unknown) => (money ? num(v) : null);
    return {
      id: fromBin(r.id), number: r.number, trendNumber: r.trend_number ?? null, status: r.status, title: r.title, source: r.source, identifiedOn: day(r.identified_on)!, description: r.description ?? null,
      probability: num(r.probability), currency: r.currency, est: { revenue: m(r.est_revenue), cost: m(r.est_cost), days: Number(r.est_days) }, activities: json<string[]>(r.activities),
      costSplit: json<{ accountId: string; amount: number }[]>(r.cost_split).map((x) => ({ accountId: x.accountId, amount: money ? x.amount : null })),
      submittedOn: day(r.submitted_on), submittedRef: r.submitted_ref ?? null, decidedOn: day(r.decided_on), decisionRef: r.decision_ref ?? null,
      approved: r.apr_days === null || r.apr_days === undefined ? null : { revenue: m(r.apr_revenue), cost: m(r.apr_cost), days: Number(r.apr_days) },
      applied: r.applied ? json<ChangeView['applied']>(r.applied) : null, version: Number(r.version), createdAt: `${String(r.created_at).replace(' ', 'T')}Z`,
    };
  }

  async list(ctx: RequestContext, projectId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.schedule.view', rec);
    const canCost = await this.can(ctx, 'project-controls.cost.view', rec);
    const rows = await this.db(ctx).selectFrom('pc_changes').selectAll().where('project_id', '=', toBin(projectId)).orderBy('number').execute();
    return {
      items: rows.map((r) => ChangeService.view(r, canCost)), canCost,
      canManage: await this.can(ctx, 'project-controls.change.manage', rec),
      canApplyBudget: await this.can(ctx, 'project-controls.cost.manage', rec),
      canApplySchedule: (await this.can(ctx, 'project-controls.schedule.manage', rec)) && (await this.can(ctx, 'project-controls.baseline.manage', rec)),
    };
  }

  private async nextNumber(trx: Transaction<any>, projectId: string, prefix: 'TR' | 'CR') {
    const rows = await trx.selectFrom('pc_changes').select(['number', 'trend_number']).where('project_id', '=', toBin(projectId)).forUpdate().execute();
    const used = rows.flatMap((r) => [r.number, r.trend_number]).filter((x): x is string => Boolean(x) && x.startsWith(`${prefix}-`)).map((x) => Number(x.split('-')[1]) || 0);
    return `${prefix}-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
  }

  private async checkRefs(trx: Transaction<any>, projectId: string, b: ChangeBody) {
    const acc = (b.costSplit ?? []).map((x) => x.accountId);
    if (acc.length) {
      const known = new Set((await trx.selectFrom('pc_cost_accounts').select('id').where('project_id', '=', toBin(projectId)).where('id', 'in', acc.map(toBin)).execute()).map((r) => fromBin(r.id)));
      if (acc.some((a) => !known.has(a))) throw new ProblemException(422, 'unknown-account', 'A cost account is not one of this project\'s');
    }
    if (b.activities.length) {
      const known = new Set((await trx.selectFrom('pc_activities').select('id').where('project_id', '=', toBin(projectId)).where('id', 'in', b.activities.map(toBin)).execute()).map((r) => fromBin(r.id)));
      if (b.activities.some((a) => !known.has(a))) throw new ProblemException(422, 'unknown-activity', 'An activity is not one of this project\'s');
    }
  }

  private static values(b: ChangeBody, money: boolean) {
    return {
      title: b.title, source: b.source, identified_on: b.identifiedOn, description: b.description ?? null, probability: b.probability ?? null, currency: b.currency, est_days: b.estDays,
      activities: JSON.stringify(b.activities),
      ...(money ? { est_revenue: b.estRevenue ?? 0, est_cost: b.estCost ?? 0, cost_split: JSON.stringify(b.costSplit ?? []) } : {}),
    };
  }

  /* ADR-089 E-2b: a change another module proposes (an engineering technical query whose answer has a cost or schedule
     impact) arrives as a trend: a potential change project controls weighs, submits or drops like any other. Once per
     source reference; its currency is the project's base currency. No permission of this module is asked: the
     proposing module checked its own. */
  async proposeTrend(ctx: RequestContext, projectId: string, p: { ref: string; title: string; source: 'employer' | 'design' | 'site' | 'regulatory' | 'contractor'; identifiedOn: string; description: string | null; estDays: number }, actorUserId: string): Promise<'created' | 'exists'> {
    return this.db(ctx).transaction().execute(async (trx) => {
      const had = await trx.selectFrom('pc_changes').select('id').where('project_id', '=', toBin(projectId)).where('source_ref', '=', p.ref).executeTakeFirst();
      if (had) return 'exists';
      const cs = await trx.selectFrom('pc_cost_settings').select('base_currency').where('project_id', '=', toBin(projectId)).executeTakeFirst();
      const number = await this.nextNumber(trx, projectId, 'TR');
      const id = uuidv7();
      await trx.insertInto('pc_changes').values({ id: toBin(id), project_id: toBin(projectId), number, status: 'trend', title: p.title.slice(0, 300), source: p.source, identified_on: p.identifiedOn, description: p.description?.slice(0, 4000) ?? null,
        probability: null, currency: cs?.base_currency ?? 'IRR', est_days: p.estDays, activities: '[]', cost_split: '[]', source_ref: p.ref.slice(0, 80), created_by: toBin(actorUserId) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.change.created', objectModule: 'project-controls', objectType: 'change', objectId: id, projectId, changes: { number, kind: 'trend', title: p.title, ref: p.ref } });
      return 'created';
    });
  }

  async create(ctx: RequestContext, projectId: string, b: CreateChangeBody, actorUserId: string): Promise<{ id: string; number: string }> {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.change.manage', rec);
    const money = await this.can(ctx, 'project-controls.cost.view', rec);
    return this.db(ctx).transaction().execute(async (trx) => {
      await this.checkRefs(trx, projectId, b);
      const number = await this.nextNumber(trx, projectId, b.kind === 'trend' ? 'TR' : 'CR');
      const id = uuidv7();
      await trx.insertInto('pc_changes').values({ id: toBin(id), project_id: toBin(projectId), number, status: b.kind === 'trend' ? 'trend' : 'draft', cost_split: '[]', ...ChangeService.values(b, money), created_by: toBin(actorUserId) }).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.change.created', objectModule: 'project-controls', objectType: 'change', objectId: id, projectId, changes: { number, kind: b.kind, title: b.title } });
      return { id, number };
    });
  }

  private async row(trx: Transaction<any>, projectId: string, id: string) {
    const r = await trx.selectFrom('pc_changes').selectAll().where('id', '=', toBin(id)).where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
    if (!r) throw notFound();
    return r;
  }

  async update(ctx: RequestContext, projectId: string, id: string, b: ChangeBody, version: number, actorUserId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.change.manage', rec);
    const money = await this.can(ctx, 'project-controls.cost.view', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.row(trx, projectId, id);
      if (Number(r.version) !== version) throw new ProblemException(409, 'conflict', 'The change was edited by someone else; reload it');
      /* the content is fixed once the change has left the contractor (submitted to the client) */
      if (!['trend', 'draft'].includes(r.status)) throw new ProblemException(409, 'invalid-state', 'Only a trend or a draft request can be edited');
      await this.checkRefs(trx, projectId, b);
      await trx.updateTable('pc_changes').set({ ...ChangeService.values(b, money), version: version + 1, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.change.updated', objectModule: 'project-controls', objectType: 'change', objectId: id, projectId, changes: { number: r.number, ...b } });
    });
  }

  async transition(ctx: RequestContext, projectId: string, id: string, b: ChangeTransitionBody, actorUserId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.change.manage', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.row(trx, projectId, id);
      if (!canMove(r.status, b.to)) throw new ProblemException(409, 'invalid-state', `A change in state ${r.status} cannot become ${b.to}`);
      const set: Record<string, unknown> = { status: b.to, version: Number(r.version) + 1, updated_at: instant(new Date()), updated_by: toBin(actorUserId) };
      /* a trend that becomes a formal request takes a CR number and keeps its trend number */
      if (r.status === 'trend' && b.to === 'draft') { set.trend_number = r.number; set.number = await this.nextNumber(trx, projectId, 'CR'); }
      if (b.to === 'submitted') { set.submitted_on = b.date; set.submitted_ref = b.reference ?? null; }
      if (b.to === 'approved' || b.to === 'rejected') { set.decided_on = b.date; set.decision_ref = b.reference ?? null; }
      if (b.to === 'approved') {
        const a = b.approved ?? { revenue: Number(r.est_revenue), cost: Number(r.est_cost), days: Number(r.est_days) };
        Object.assign(set, { apr_revenue: a.revenue, apr_cost: a.cost, apr_days: a.days });
      }
      await trx.updateTable('pc_changes').set(set).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: `project-controls.change.${b.to}`, objectModule: 'project-controls', objectType: 'change', objectId: id, projectId, changes: { number: set.number ?? r.number, from: r.status, to: b.to, date: b.date, reference: b.reference ?? null, approved: b.approved ?? null } });
      if (b.to === 'approved' || b.to === 'rejected') await this.outbox.publish(trx, ctx, { type: 'project-controls.change.decided', aggregateType: 'project', aggregateId: projectId, payload: { projectId, changeId: id, number: r.number, decision: b.to, approved: b.to === 'approved' ? { revenue: set.apr_revenue, cost: set.apr_cost, days: set.apr_days } : null } });
    });
  }

  /* an approved change into the budget, the schedule and a baseline revision; a part can be applied later */
  async apply(ctx: RequestContext, projectId: string, id: string, b: ApplyChangeBody, actorUserId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.change.manage', rec);
    if (b.budget) await this.authz.assert(ctx, 'project-controls.cost.manage', rec);
    if (b.schedule) { await this.authz.assert(ctx, 'project-controls.schedule.manage', rec); await this.authz.assert(ctx, 'project-controls.baseline.manage', rec); }
    return this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.row(trx, projectId, id);
      if (r.status !== 'approved' && r.status !== 'implemented') throw new ProblemException(409, 'invalid-state', 'Only an approved change can be applied');
      const applied = (r.applied ? json<NonNullable<ChangeView['applied']>>(r.applied) : { at: '', budget: null, schedule: null });
      if (b.budget && applied.budget) throw new ProblemException(409, 'invalid-state', 'The budget part is already applied');
      if (b.schedule && applied.schedule) throw new ProblemException(409, 'invalid-state', 'The schedule part is already applied');
      const cost = Number(r.apr_cost ?? 0); const days = Number(r.apr_days ?? 0);
      if (b.budget && cost) {
        const split = json<{ accountId: string; amount: number }[]>(r.cost_split).filter((x) => x.amount);
        const lines = split.length ? split : b.accountId ? [{ accountId: b.accountId, amount: cost }] : [];
        if (!lines.length) throw new ProblemException(422, 'unknown-account', 'Choose the cost account the approved cost goes to');
        /* the split was estimated; the approved cost is shared in the same proportions */
        const total = lines.reduce((n, x) => n + x.amount, 0);
        const parts = lines.map((x) => ({ accountId: x.accountId, amount: Math.round((total ? (x.amount / total) * cost : cost / lines.length) * 100) / 100 }));
        for (const x of parts) {
          const a = await trx.selectFrom('pc_cost_accounts').select(['id', 'budget_changes']).where('id', '=', toBin(x.accountId)).where('project_id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
          if (!a) throw new ProblemException(422, 'unknown-account', 'A cost account is not one of this project\'s');
          await trx.updateTable('pc_cost_accounts').set({ budget_changes: Number(a.budget_changes) + x.amount, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', a.id).execute();
        }
        applied.budget = parts;
      }
      if (b.schedule && days) {
        const v = await this.schedules.variationIn(trx, ctx, projectId, { days, mode: b.schedule.mode, affected: json<string[]>(r.activities), number: r.number, title: r.title, reference: r.decision_ref ?? null }, actorUserId);
        applied.schedule = { mode: b.schedule.mode, activityId: v.activityId, baselineNumber: v.baselineNumber };
      }
      applied.at = new Date().toISOString();
      await trx.updateTable('pc_changes').set({ status: 'implemented', applied: JSON.stringify(applied), version: Number(r.version) + 1, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.change.implemented', objectModule: 'project-controls', objectType: 'change', objectId: id, projectId, changes: { number: r.number, budget: applied.budget, schedule: applied.schedule } });
      await this.outbox.publish(trx, ctx, { type: 'project-controls.change.implemented', aggregateType: 'project', aggregateId: projectId, payload: { projectId, changeId: id, number: r.number, revenue: num(r.apr_revenue), cost, days, baselineNumber: applied.schedule?.baselineNumber ?? null } });
      return { applied };
    });
  }

  /* F-011: the contract revision the browser proposed through the contracts module for this approved change, kept with
     the change (project controls never writes contracts; contracts never writes project controls) */
  async linkContractRevision(ctx: RequestContext, projectId: string, id: string, b: { contractId: string; contractCode: string; revisionId: string; number: number }, actorUserId: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.change.manage', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.row(trx, projectId, id);
      if (r.status !== 'approved' && r.status !== 'implemented') throw new ProblemException(409, 'invalid-state', 'Only an approved change goes to the contract');
      const applied = (r.applied ? json<NonNullable<ChangeView['applied']>>(r.applied) : { at: '', budget: null, schedule: null });
      if (applied.contract) throw new ProblemException(409, 'invalid-state', 'A contract revision is already linked');
      applied.contract = { ...b, at: new Date().toISOString() };
      await trx.updateTable('pc_changes').set({ applied: JSON.stringify(applied), version: Number(r.version) + 1, updated_at: instant(new Date()), updated_by: toBin(actorUserId) }).where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.change.contract-revision', objectModule: 'project-controls', objectType: 'change', objectId: id, projectId, changes: { change: r.number, contractId: b.contractId, contractCode: b.contractCode, revisionId: b.revisionId, revision: b.number } });
    });
  }

  async remove(ctx: RequestContext, projectId: string, id: string) {
    const rec = await this.record(ctx, projectId);
    await this.authz.assert(ctx, 'project-controls.change.manage', rec);
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await this.row(trx, projectId, id);
      /* what the client has seen or decided stays in the register */
      if (!['trend', 'draft', 'withdrawn'].includes(r.status)) throw new ProblemException(409, 'invalid-state', 'A submitted, decided or applied change stays in the register');
      await trx.deleteFrom('pc_changes').where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'project-controls.change.deleted', objectModule: 'project-controls', objectType: 'change', objectId: id, projectId, changes: { number: r.number, title: r.title, status: r.status } });
    });
  }
}
