/* Operational units and basic portfolios (ADR-043; docs/strategy/ENTERPRISE_ARCHITECTURE.md 3 and 4).
   Operational units: a factory, power plant, warehouse, branch… owned by one legal entity, optionally under a responsible
   org unit and a parent unit, with a lifecycle stage of its own. Seeing and managing them follows the 'operational-unit'
   scope (the unit, its sub-units and attached projects), the legal entity and the org unit, like every other record.
   Portfolios: a named group of legal entities, units, projects and other portfolios. Seeing a portfolio never shows a
   member the person may not see (hidden members are only counted), and membership changes neither ownership nor access.
   Totals are counted once per distinct member (no double counting through nested portfolios). */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  LIFECYCLE_STAGE_KEYS, OPERATIONAL_UNIT_TYPE_KEYS, PORTFOLIO_TYPE_KEYS,
  type CreateOperationalUnitBody, type CreatePortfolioBody, type PortfolioMemberKind, type PortfolioMembersBody, type RequestContext,
  type UpdateOperationalUnitBody, type UpdatePortfolioBody,
} from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { OutboxService } from '../../jobs/public-api';
import type { RecordScope } from './authz-engine';
import { applyScope, AuthzService } from './authz.service';

const instant = (d: Date) => d.toISOString().slice(0, 23).replace('T', ' ');
const notFound = () => new ProblemException(404, 'not-found', 'Not found');
const invalid = (title: string, path?: string) => new ProblemException(400, 'validation', title, {}, path ? [{ path, message: title }] : undefined);
const id = (b: Buffer | null | undefined) => (b ? fromBin(b) : null);

export interface OperationalUnitView {
  id: string; code: string; name: string; type: string; legalEntityId: string; orgUnitId: string | null; parentId: string | null;
  lifecycleStage: string; status: string; country: string | null; timezone: string | null; address: string | null; description: string | null; version: number;
}

@Injectable()
export class StructureService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(AuditService) private readonly audit: AuditService,
    @Inject(OutboxService) private readonly outbox: OutboxService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }
  private me(ctx: RequestContext) { return ctx.actor.kind === 'user' ? ctx.actor.userId : null; }

  /* ---------------------------------------------------------------- operational units */

  private static unit(r: Record<string, any>): OperationalUnitView {
    return {
      id: fromBin(r.id), code: r.code, name: r.name, type: r.unit_type, legalEntityId: fromBin(r.legal_entity_id), orgUnitId: id(r.org_unit_id), parentId: id(r.parent_id),
      lifecycleStage: r.lifecycle_stage, status: r.status, country: r.country ?? null, timezone: r.timezone ?? null, address: r.address ?? null, description: r.description ?? null, version: Number(r.version),
    };
  }
  private static unitScope(u: { id: string; legalEntityId: string; orgUnitId: string | null }): RecordScope {
    return { operationalUnitId: u.id, legalEntityId: u.legalEntityId, orgUnitId: u.orgUnitId };
  }

  async listUnits(ctx: RequestContext) {
    const f = await this.authz.scopeFilter(ctx, 'company-core.operational-unit.view');
    const rows = await applyScope(this.db(ctx).selectFrom('core_operational_units').selectAll(), f, { legalEntity: 'legal_entity_id', orgUnit: 'org_unit_id', operationalUnit: 'id' })
      .orderBy('code').execute();
    const items = rows.map(StructureService.unit);
    /* projects attached to each unit, among those the person sees */
    const pf = await this.authz.scopeFilter(ctx, 'company-core.project.view');
    const projects = await applyScope(this.db(ctx).selectFrom('core_projects').select(['id', 'operational_unit_id']).where('operational_unit_id', 'is not', null), pf,
      { legalEntity: 'legal_entity_id', orgUnit: 'responsible_org_unit_id', operationalUnit: 'operational_unit_id', project: 'id' }).execute();
    const count = new Map<string, number>();
    for (const p of projects) { const u = fromBin(p.operational_unit_id); count.set(u, (count.get(u) ?? 0) + 1); }
    return {
      items: items.map((u) => ({ ...u, projects: count.get(u.id) ?? 0 })),
      canCreate: (await this.authz.check(ctx, 'company-core.operational-unit.manage')).allowed,
    };
  }

  /* identity and scope of a unit for other modules (forms…), after checking the person may see it */
  /* permission: what the caller needs on the unit (forms ask for forms.entry.create there, not for seeing the register of units) */
  async unitRecord(ctx: RequestContext, unitId: string, permission = 'company-core.operational-unit.view'): Promise<{ id: string; code: string; name: string; legalEntityId: string; orgUnitId: string | null }> {
    const r = await this.db(ctx).selectFrom('core_operational_units').select(['id', 'code', 'name', 'legal_entity_id', 'org_unit_id']).where('id', '=', toBin(unitId)).executeTakeFirst();
    if (!r) throw notFound();
    const u = { id: unitId, code: r.code as string, name: r.name as string, legalEntityId: fromBin(r.legal_entity_id), orgUnitId: id(r.org_unit_id) };
    await this.authz.assert(ctx, permission, StructureService.unitScope(u));
    return u;
  }

  async getUnit(ctx: RequestContext, unitId: string) {
    const r = await this.db(ctx).selectFrom('core_operational_units').selectAll().where('id', '=', toBin(unitId)).executeTakeFirst();
    if (!r) throw notFound();
    const u = StructureService.unit(r);
    await this.authz.assert(ctx, 'company-core.operational-unit.view', StructureService.unitScope(u));
    const pf = await this.authz.scopeFilter(ctx, 'company-core.project.view');
    const projects = await applyScope(this.db(ctx).selectFrom('core_projects').select(['id', 'code', 'name', 'status', 'start_date', 'end_date']).where('operational_unit_id', '=', toBin(unitId)), pf,
      { legalEntity: 'legal_entity_id', orgUnit: 'responsible_org_unit_id', operationalUnit: 'operational_unit_id', project: 'id' }).orderBy('code').execute();
    const children = (await this.listUnits(ctx)).items.filter((c) => c.parentId === unitId);
    const portfolios = await this.portfoliosOf(ctx, 'operational-unit', unitId);
    return {
      ...u, children, portfolios,
      projects: projects.map((p) => ({ id: fromBin(p.id), code: p.code, name: p.name, status: p.status, startDate: p.start_date ? String(p.start_date).slice(0, 10) : null, endDate: p.end_date ? String(p.end_date).slice(0, 10) : null })),
      canManage: (await this.authz.check(ctx, 'company-core.operational-unit.manage', StructureService.unitScope(u))).allowed,
    };
  }

  /* parent in the same legal entity, never itself or one of its own sub-units */
  private async checkPlacement(trx: Kysely<any>, unitId: string | null, legalEntityId: string, parentId: string | null | undefined, orgUnitId: string | null | undefined) {
    if (orgUnitId) {
      const o = await trx.selectFrom('core_org_units').select('legal_entity_id').where('id', '=', toBin(orgUnitId)).executeTakeFirst();
      if (!o) throw notFound();
      if (fromBin(o.legal_entity_id) !== legalEntityId) throw invalid('The responsible unit must belong to the same legal entity', 'orgUnitId');
    }
    if (!parentId) return;
    const all = await trx.selectFrom('core_operational_units').select(['id', 'parent_id', 'legal_entity_id']).execute();
    const map = new Map(all.map((x) => [fromBin(x.id), { parent: id(x.parent_id), le: fromBin(x.legal_entity_id) }]));
    const parent = map.get(parentId);
    if (!parent) throw notFound();
    if (parent.le !== legalEntityId) throw invalid('A sub-unit belongs to the legal entity of its parent', 'parentId');
    for (let p: string | null = parentId, guard = 0; p && guard < 64; p = map.get(p)?.parent ?? null, guard++) {
      if (p === unitId) throw invalid('A unit cannot be placed under itself or one of its sub-units', 'parentId');
    }
  }

  async createUnit(ctx: RequestContext, b: CreateOperationalUnitBody) {
    if (!OPERATIONAL_UNIT_TYPE_KEYS.includes(b.type as never)) throw invalid('Unknown kind of unit', 'type');
    await this.authz.assert(ctx, 'company-core.operational-unit.manage', { legalEntityId: b.legalEntityId, orgUnitId: b.orgUnitId ?? null, operationalUnitId: b.parentId ?? null });
    const uid = uuidv7();
    await this.db(ctx).transaction().execute(async (trx) => {
      if (!(await trx.selectFrom('core_legal_entities').select('id').where('id', '=', toBin(b.legalEntityId)).executeTakeFirst())) throw notFound();
      await this.checkPlacement(trx, null, b.legalEntityId, b.parentId, b.orgUnitId);
      try {
        await trx.insertInto('core_operational_units').values({
          id: toBin(uid), code: b.code, name: b.name, unit_type: b.type, legal_entity_id: toBin(b.legalEntityId), org_unit_id: b.orgUnitId ? toBin(b.orgUnitId) : null,
          parent_id: b.parentId ? toBin(b.parentId) : null, lifecycle_stage: b.lifecycleStage ?? 'operation', status: b.status ?? 'active', country: b.country ?? null,
          timezone: b.timezone ?? null, address: b.address ?? null, description: b.description ?? null, created_by: this.me(ctx) && toBin(this.me(ctx)!),
        }).execute();
      } catch (e) {
        if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'A unit with this code already exists');
        throw e;
      }
      /* the unit tree feeds everyone's scope coverage */
      await AuthzService.bumpTenant(trx);
      await this.audit.record(trx, ctx, { action: 'company-core.operational-unit.created', objectModule: 'company-core', objectType: 'operational-unit', objectId: uid, changes: { code: b.code, name: b.name, type: b.type } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.operational-unit.created', aggregateType: 'operational-unit', aggregateId: uid, payload: { code: b.code, type: b.type } });
    });
    return { id: uid };
  }

  async updateUnit(ctx: RequestContext, unitId: string, b: UpdateOperationalUnitBody) {
    if (!OPERATIONAL_UNIT_TYPE_KEYS.includes(b.type as never)) throw invalid('Unknown kind of unit', 'type');
    if (b.lifecycleStage && !LIFECYCLE_STAGE_KEYS.includes(b.lifecycleStage as never)) throw invalid('Unknown lifecycle stage', 'lifecycleStage');
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await trx.selectFrom('core_operational_units').selectAll().where('id', '=', toBin(unitId)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      const u = StructureService.unit(r);
      await this.authz.assert(ctx, 'company-core.operational-unit.manage', StructureService.unitScope(u));
      if (u.version !== b.expectedVersion) throw new ProblemException(409, 'stale-version', 'The unit was changed meanwhile; reload');
      await this.checkPlacement(trx, unitId, u.legalEntityId, b.parentId, b.orgUnitId);
      const moved = (b.parentId ?? null) !== u.parentId || (b.orgUnitId ?? null) !== u.orgUnitId;
      await trx.updateTable('core_operational_units').set((eb) => ({
        name: b.name, unit_type: b.type, org_unit_id: b.orgUnitId ? toBin(b.orgUnitId) : null, parent_id: b.parentId ? toBin(b.parentId) : null,
        lifecycle_stage: b.lifecycleStage ?? u.lifecycleStage, status: b.status ?? u.status, country: b.country ?? null, timezone: b.timezone ?? null,
        address: b.address ?? null, description: b.description ?? null, updated_at: instant(new Date()), updated_by: this.me(ctx) && toBin(this.me(ctx)!), version: eb('version', '+', 1),
      })).where('id', '=', toBin(unitId)).execute();
      if (moved) await AuthzService.bumpTenant(trx);
      await this.audit.record(trx, ctx, { action: 'company-core.operational-unit.updated', objectModule: 'company-core', objectType: 'operational-unit', objectId: unitId,
        changes: { name: b.name, type: b.type, lifecycleStage: b.lifecycleStage ?? u.lifecycleStage, status: b.status ?? u.status, parentId: b.parentId ?? null, orgUnitId: b.orgUnitId ?? null } });
      if ((b.status ?? u.status) === 'archived' && u.status !== 'archived') {
        await this.outbox.publish(trx, ctx, { type: 'company-core.operational-unit.archived', aggregateType: 'operational-unit', aggregateId: unitId, payload: {} });
      }
    });
  }

  /* a project builds or changes a unit; the unit outlives the project (amendment 14) */
  async setProjectUnit(ctx: RequestContext, projectId: string, unitId: string | null) {
    await this.db(ctx).transaction().execute(async (trx) => {
      const p = await trx.selectFrom('core_projects').select(['legal_entity_id', 'responsible_org_unit_id', 'operational_unit_id']).where('id', '=', toBin(projectId)).forUpdate().executeTakeFirst();
      if (!p) throw notFound();
      const scope: RecordScope = { projectId, legalEntityId: fromBin(p.legal_entity_id), orgUnitId: id(p.responsible_org_unit_id) };
      await this.authz.assert(ctx, 'company-core.project.manage', scope);
      if (unitId) {
        const u = await trx.selectFrom('core_operational_units').select(['legal_entity_id', 'org_unit_id']).where('id', '=', toBin(unitId)).executeTakeFirst();
        if (!u) throw notFound();
        await this.authz.assert(ctx, 'company-core.operational-unit.view', { operationalUnitId: unitId, legalEntityId: fromBin(u.legal_entity_id), orgUnitId: id(u.org_unit_id) });
      }
      if ((id(p.operational_unit_id)) === unitId) return;
      await trx.updateTable('core_projects').set({ operational_unit_id: unitId ? toBin(unitId) : null, updated_at: instant(new Date()) }).where('id', '=', toBin(projectId)).execute();
      await AuthzService.bumpTenant(trx);
      await this.audit.record(trx, ctx, { action: 'company-core.project.unit-changed', objectModule: 'company-core', objectType: 'project', objectId: projectId, projectId, changes: { from: id(p.operational_unit_id), to: unitId } });
    });
  }

  /* ---------------------------------------------------------------- portfolios */

  private static portfolioScope(r: Record<string, any>): RecordScope {
    return { legalEntityId: id(r.legal_entity_id), ownerIds: r.manager_user_id ? [fromBin(r.manager_user_id)] : [] };
  }

  /* the manager of a portfolio always sees it (its members stay filtered by his own access); others need the permission */
  private async mayViewPortfolio(ctx: RequestContext, r: Record<string, any>): Promise<boolean> {
    if (r.manager_user_id && this.me(ctx) && fromBin(r.manager_user_id) === this.me(ctx)) return true;
    return (await this.authz.check(ctx, 'company-core.portfolio.view', StructureService.portfolioScope(r))).allowed;
  }

  private async portfoliosOf(ctx: RequestContext, kind: PortfolioMemberKind, memberId: string) {
    const rows = await this.db(ctx).selectFrom('core_portfolio_members as m').innerJoin('core_portfolios as p', 'p.id', 'm.portfolio_id')
      .select(['p.id', 'p.code', 'p.name', 'p.portfolio_type', 'p.legal_entity_id', 'p.manager_user_id']).where('m.member_kind', '=', kind).where('m.member_id', '=', toBin(memberId)).execute();
    const out = [];
    for (const r of rows) if (await this.mayViewPortfolio(ctx, r)) out.push({ id: fromBin(r.id), code: r.code, name: r.name, type: r.portfolio_type });
    return out;
  }

  /* may the person see this member? (portfolio membership never widens access) */
  private async memberVisible(ctx: RequestContext, db: Kysely<any>, kind: PortfolioMemberKind, memberId: string): Promise<{ visible: boolean; code?: string; name?: string; extra?: Record<string, unknown> }> {
    const b = toBin(memberId);
    if (kind === 'legal-entity') {
      const r = await db.selectFrom('core_legal_entities').select(['name', 'country']).where('id', '=', b).executeTakeFirst();
      if (!r) return { visible: false };
      return { visible: (await this.authz.check(ctx, 'company-core.legal-entity.view', { legalEntityId: memberId })).allowed, name: r.name, extra: { country: r.country } };
    }
    if (kind === 'operational-unit') {
      const r = await db.selectFrom('core_operational_units').select(['code', 'name', 'unit_type', 'legal_entity_id', 'org_unit_id', 'lifecycle_stage', 'status']).where('id', '=', b).executeTakeFirst();
      if (!r) return { visible: false };
      const ok = (await this.authz.check(ctx, 'company-core.operational-unit.view', { operationalUnitId: memberId, legalEntityId: fromBin(r.legal_entity_id), orgUnitId: id(r.org_unit_id) })).allowed;
      return { visible: ok, code: r.code, name: r.name, extra: { type: r.unit_type, lifecycleStage: r.lifecycle_stage, status: r.status } };
    }
    if (kind === 'project') {
      const r = await db.selectFrom('core_projects').select(['code', 'name', 'legal_entity_id', 'responsible_org_unit_id', 'status', 'start_date', 'end_date']).where('id', '=', b).executeTakeFirst();
      if (!r) return { visible: false };
      const ok = (await this.authz.check(ctx, 'company-core.project.view', { projectId: memberId, legalEntityId: fromBin(r.legal_entity_id), orgUnitId: id(r.responsible_org_unit_id) })).allowed;
      return { visible: ok, code: r.code, name: r.name, extra: { status: r.status, startDate: r.start_date ? String(r.start_date).slice(0, 10) : null, endDate: r.end_date ? String(r.end_date).slice(0, 10) : null } };
    }
    const r = await db.selectFrom('core_portfolios').select(['code', 'name', 'portfolio_type', 'legal_entity_id', 'manager_user_id']).where('id', '=', b).executeTakeFirst();
    if (!r) return { visible: false };
    return { visible: await this.mayViewPortfolio(ctx, r), code: r.code, name: r.name, extra: { type: r.portfolio_type } };
  }

  /* distinct leaf members through nested portfolios (each counted once), cycle-safe */
  private async leaves(db: Kysely<any>, portfolioId: string): Promise<{ kind: PortfolioMemberKind; id: string }[]> {
    const all = await db.selectFrom('core_portfolio_members').select(['portfolio_id', 'member_kind', 'member_id']).execute();
    const by = new Map<string, { kind: PortfolioMemberKind; id: string }[]>();
    for (const m of all) { const k = fromBin(m.portfolio_id); by.set(k, [...(by.get(k) ?? []), { kind: m.member_kind as PortfolioMemberKind, id: fromBin(m.member_id) }]); }
    const seen = new Set<string>([portfolioId]); const out = new Map<string, { kind: PortfolioMemberKind; id: string }>();
    const walk = (p: string) => {
      for (const m of by.get(p) ?? []) {
        if (m.kind === 'portfolio') { if (!seen.has(m.id)) { seen.add(m.id); walk(m.id); } }
        else out.set(`${m.kind}:${m.id}`, m);
      }
    };
    walk(portfolioId);
    return [...out.values()];
  }

  async listPortfolios(ctx: RequestContext) {
    const db = this.db(ctx);
    const rows = await db.selectFrom('core_portfolios').selectAll().orderBy('code').execute();
    const counts = await db.selectFrom('core_portfolio_members').select(['portfolio_id', (eb) => eb.fn.countAll().as('n')]).groupBy('portfolio_id').execute();
    const n = new Map(counts.map((c) => [fromBin(c.portfolio_id), Number(c.n)]));
    const items = [];
    for (const r of rows) {
      if (!(await this.mayViewPortfolio(ctx, r))) continue;
      items.push({ id: fromBin(r.id), code: r.code, name: r.name, type: r.portfolio_type, legalEntityId: id(r.legal_entity_id), managerUserId: id(r.manager_user_id), description: r.description ?? null, status: r.status, members: n.get(fromBin(r.id)) ?? 0, version: Number(r.version) });
    }
    return { items, canCreate: (await this.authz.check(ctx, 'company-core.portfolio.manage')).allowed };
  }

  async getPortfolio(ctx: RequestContext, portfolioId: string) {
    const db = this.db(ctx);
    const r = await db.selectFrom('core_portfolios').selectAll().where('id', '=', toBin(portfolioId)).executeTakeFirst();
    if (!r || !(await this.mayViewPortfolio(ctx, r))) throw notFound();
    const direct = await db.selectFrom('core_portfolio_members').select(['member_kind', 'member_id', 'added_at']).where('portfolio_id', '=', toBin(portfolioId)).execute();
    const members = []; let hidden = 0;
    for (const m of direct) {
      const kind = m.member_kind as PortfolioMemberKind; const mid = fromBin(m.member_id);
      const v = await this.memberVisible(ctx, db, kind, mid);
      if (!v.visible) { hidden++; continue; }
      members.push({ kind, id: mid, code: v.code ?? null, name: v.name ?? null, ...v.extra, addedAt: m.added_at });
    }
    /* totals over distinct visible leaf members (nested portfolios counted once) */
    const leaves = await this.leaves(db, portfolioId);
    const totals = { projects: 0, units: 0, legalEntities: 0, hidden: 0, byUnitType: {} as Record<string, number>, byProjectStatus: {} as Record<string, number> };
    for (const l of leaves) {
      const v = await this.memberVisible(ctx, db, l.kind, l.id);
      if (!v.visible) { totals.hidden++; continue; }
      if (l.kind === 'project') { totals.projects++; const s = String(v.extra?.status); totals.byProjectStatus[s] = (totals.byProjectStatus[s] ?? 0) + 1; }
      else if (l.kind === 'operational-unit') { totals.units++; const t = String(v.extra?.type); totals.byUnitType[t] = (totals.byUnitType[t] ?? 0) + 1; }
      else totals.legalEntities++;
    }
    return {
      id: portfolioId, code: r.code, name: r.name, type: r.portfolio_type, legalEntityId: id(r.legal_entity_id), managerUserId: id(r.manager_user_id), description: r.description ?? null,
      status: r.status, version: Number(r.version), members, hiddenMembers: hidden, totals,
      canManage: (await this.authz.check(ctx, 'company-core.portfolio.manage', StructureService.portfolioScope(r))).allowed,
    };
  }

  async createPortfolio(ctx: RequestContext, b: CreatePortfolioBody) {
    if (!PORTFOLIO_TYPE_KEYS.includes(b.type as never)) throw invalid('Unknown kind of portfolio', 'type');
    await this.authz.assert(ctx, 'company-core.portfolio.manage', { legalEntityId: b.legalEntityId ?? null });
    const pid = uuidv7();
    await this.db(ctx).transaction().execute(async (trx) => {
      if (b.legalEntityId && !(await trx.selectFrom('core_legal_entities').select('id').where('id', '=', toBin(b.legalEntityId)).executeTakeFirst())) throw notFound();
      try {
        await trx.insertInto('core_portfolios').values({
          id: toBin(pid), code: b.code, name: b.name, portfolio_type: b.type, legal_entity_id: b.legalEntityId ? toBin(b.legalEntityId) : null,
          manager_user_id: b.managerUserId ? toBin(b.managerUserId) : null, description: b.description ?? null, created_by: this.me(ctx) && toBin(this.me(ctx)!),
        }).execute();
      } catch (e) {
        if ((e as { code?: string }).code === 'ER_DUP_ENTRY') throw new ProblemException(409, 'conflict', 'A portfolio with this code already exists');
        throw e;
      }
      await this.audit.record(trx, ctx, { action: 'company-core.portfolio.created', objectModule: 'company-core', objectType: 'portfolio', objectId: pid, changes: { code: b.code, name: b.name, type: b.type } });
      await this.outbox.publish(trx, ctx, { type: 'company-core.portfolio.created', aggregateType: 'portfolio', aggregateId: pid, payload: { code: b.code, type: b.type } });
    });
    return { id: pid };
  }

  async updatePortfolio(ctx: RequestContext, portfolioId: string, b: UpdatePortfolioBody) {
    if (!PORTFOLIO_TYPE_KEYS.includes(b.type as never)) throw invalid('Unknown kind of portfolio', 'type');
    await this.db(ctx).transaction().execute(async (trx) => {
      const r = await trx.selectFrom('core_portfolios').selectAll().where('id', '=', toBin(portfolioId)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      await this.authz.assert(ctx, 'company-core.portfolio.manage', StructureService.portfolioScope(r));
      if (Number(r.version) !== b.expectedVersion) throw new ProblemException(409, 'stale-version', 'The portfolio was changed meanwhile; reload');
      if ((b.legalEntityId ?? null) !== id(r.legal_entity_id)) await this.authz.assert(ctx, 'company-core.portfolio.manage', { legalEntityId: b.legalEntityId ?? null });
      await trx.updateTable('core_portfolios').set((eb) => ({
        name: b.name, portfolio_type: b.type, legal_entity_id: b.legalEntityId ? toBin(b.legalEntityId) : null, manager_user_id: b.managerUserId ? toBin(b.managerUserId) : null,
        description: b.description ?? null, status: b.status ?? r.status, updated_at: instant(new Date()), updated_by: this.me(ctx) && toBin(this.me(ctx)!), version: eb('version', '+', 1),
      })).where('id', '=', toBin(portfolioId)).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.portfolio.updated', objectModule: 'company-core', objectType: 'portfolio', objectId: portfolioId, changes: { name: b.name, type: b.type, status: b.status ?? r.status } });
      if ((b.status ?? r.status) === 'archived' && r.status !== 'archived') await this.outbox.publish(trx, ctx, { type: 'company-core.portfolio.archived', aggregateType: 'portfolio', aggregateId: portfolioId, payload: {} });
    });
  }

  /* adding a member needs managing the portfolio AND seeing the member: a portfolio is never a way around access */
  async changeMembers(ctx: RequestContext, portfolioId: string, b: PortfolioMembersBody) {
    const db = this.db(ctx);
    await db.transaction().execute(async (trx) => {
      const r = await trx.selectFrom('core_portfolios').selectAll().where('id', '=', toBin(portfolioId)).forUpdate().executeTakeFirst();
      if (!r) throw notFound();
      await this.authz.assert(ctx, 'company-core.portfolio.manage', StructureService.portfolioScope(r));
      for (const m of b.add) {
        if (m.kind === 'portfolio' && m.id === portfolioId) throw invalid('A portfolio cannot contain itself', 'add');
        const v = await this.memberVisible(ctx, trx, m.kind, m.id);
        if (!v.visible) throw notFound();
        if (m.kind === 'portfolio' && (await this.leavesContainPortfolio(trx, m.id, portfolioId))) throw invalid('This would put the portfolio inside itself', 'add');
        await trx.insertInto('core_portfolio_members').values({ id: toBin(uuidv7()), portfolio_id: toBin(portfolioId), member_kind: m.kind, member_id: toBin(m.id), added_by: this.me(ctx) && toBin(this.me(ctx)!) })
          .onDuplicateKeyUpdate({ member_kind: m.kind }).execute();
      }
      for (const m of b.remove) {
        await trx.deleteFrom('core_portfolio_members').where('portfolio_id', '=', toBin(portfolioId)).where('member_kind', '=', m.kind).where('member_id', '=', toBin(m.id)).execute();
      }
      if (b.add.length || b.remove.length) {
        await this.audit.record(trx, ctx, { action: 'company-core.portfolio.members-changed', objectModule: 'company-core', objectType: 'portfolio', objectId: portfolioId, changes: { add: b.add, remove: b.remove } });
      }
    });
  }

  /* does portfolio `from` contain `target`, directly or through nested portfolios? */
  private async leavesContainPortfolio(db: Kysely<any>, from: string, target: string): Promise<boolean> {
    const all = await db.selectFrom('core_portfolio_members').select(['portfolio_id', 'member_id']).where('member_kind', '=', 'portfolio').execute();
    const by = new Map<string, string[]>();
    for (const m of all) { const k = fromBin(m.portfolio_id); by.set(k, [...(by.get(k) ?? []), fromBin(m.member_id)]); }
    const seen = new Set<string>(); const stack = [from];
    while (stack.length) { const p = stack.pop()!; if (p === target) return true; if (seen.has(p)) continue; seen.add(p); stack.push(...(by.get(p) ?? [])); }
    return false;
  }
}
