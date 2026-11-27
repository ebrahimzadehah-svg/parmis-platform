/* Management profiles (ADR-046; docs/architecture/MANAGEMENT_PROFILES_ARCHITECTURE.md). The company sets a profile per
   module and level; the engine in @pax/shared (profiles.ts) resolves it for a place and says which controls are on.
   Modules ask effective() and enforce their controls; nobody can set a profile below what a level above locked or below
   the risk floor of the place, and mandatory controls are on whatever is set. Every change is audited with its reason. */
import { Inject, Injectable } from '@nestjs/common';
import type { Kysely } from 'kysely';
import { fromBin, toBin, uuidv7 } from '@pax/db';
import {
  CONTROLS, PROFILED_MODULES, controlState, minimumFor, rankOf, resolveProfile,
  type ManagementProfile, type OperationalUnitType, type ProfileChain, type ProfileLevel, type ProfileSetting, type ProfileSettingBody, type RequestContext, type ResolvedProfile,
} from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import { AuditService } from '../../audit/public-api';
import { AuthzService } from './authz.service';
import { CompanyService } from './company.service';

const ZERO = '00000000-0000-0000-0000-000000000000';
const COMPANY = { projectId: null, legalEntityId: null, orgUnitId: null };
export interface EffectiveProfile extends ResolvedProfile {
  module: string; unitTypes: OperationalUnitType[];
  controls: { id: string; active: boolean; why: 'mandatory' | 'high-risk' | 'profile' | 'off' }[];
  active: (controlId: string) => boolean;
}
export interface Place { projectId?: string | null; unitId?: string | null; legalEntityId?: string | null }

@Injectable()
export class ProfileService {
  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(AuthzService) private readonly authz: AuthzService,
    @Inject(CompanyService) private readonly company: CompanyService,
    @Inject(AuditService) private readonly audit: AuditService,
  ) {}

  private db(ctx: RequestContext): Kysely<any> { return this.database.tenant(ctx); }

  private async settings(db: Kysely<any>): Promise<ProfileSetting[]> {
    return (await db.selectFrom('core_management_profiles').selectAll().execute()).map((r) => ({
      id: fromBin(r.id), module: r.module_key, level: r.scope_type as ProfileLevel, scopeId: r.scope_type === 'company' ? null : fromBin(r.scope_id), profile: r.profile as ManagementProfile, locked: Boolean(r.locked), reason: r.reason ?? null,
    }));
  }

  /* the chain of a place: its legal entity, its operational units from the outermost, its project */
  async chainOf(db: Kysely<any>, place: Place): Promise<ProfileChain> {
    let legalEntityId = place.legalEntityId ?? null; let unitId = place.unitId ?? null; const projectId = place.projectId ?? null;
    if (projectId) {
      const p = await db.selectFrom('core_projects').select(['legal_entity_id', 'operational_unit_id']).where('id', '=', toBin(projectId)).executeTakeFirst();
      if (p) { legalEntityId = fromBin(p.legal_entity_id); unitId = p.operational_unit_id ? fromBin(p.operational_unit_id) : null; }
    }
    const units: { id: string; type: OperationalUnitType }[] = [];
    for (let i = 0; unitId && i < 20; i++) {
      const u = await db.selectFrom('core_operational_units').select(['id', 'unit_type', 'parent_id', 'legal_entity_id']).where('id', '=', toBin(unitId)).executeTakeFirst();
      if (!u) break;
      units.unshift({ id: fromBin(u.id), type: u.unit_type as OperationalUnitType });
      legalEntityId = legalEntityId ?? fromBin(u.legal_entity_id);
      unitId = u.parent_id ? fromBin(u.parent_id) : null;
    }
    return { legalEntityId, units, projectId };
  }

  /* for modules: the profile of a place and the state of the module's controls (db: the caller's tenant handle) */
  async effective(db: Kysely<any>, module: string, place: Place): Promise<EffectiveProfile> {
    const chain = await this.chainOf(db, place);
    const r = resolveProfile(module, await this.settings(db), chain);
    const unitTypes = (chain.units ?? []).map((u) => u.type);
    const controls = CONTROLS.filter((c) => c.module === module).map((c) => ({ id: c.id, ...controlState(c, r.profile, unitTypes) }));
    return { ...r, module, unitTypes, controls, active: (id) => controls.find((c) => c.id === id)?.active ?? true };
  }

  /* for screens: the effective profile of a place the person can see */
  async preview(ctx: RequestContext, module: string, place: Place) {
    if (place.projectId) await this.company.getProject(ctx, place.projectId);
    else if (!(await this.authz.check(ctx, 'company-core.management-profile.view', COMPANY)).allowed && !(await this.authz.check(ctx, 'company-core.operational-unit.view', COMPANY)).allowed) throw new ProblemException(403, 'permission-denied', 'Not allowed');
    const e = await this.effective(this.db(ctx), module, place);
    return { module, profile: e.profile, chosen: e.chosen, floors: e.floors, unitTypes: e.unitTypes, controls: e.controls };
  }

  async list(ctx: RequestContext) {
    if (!(await this.authz.check(ctx, 'company-core.management-profile.view', COMPANY)).allowed) throw new ProblemException(403, 'permission-denied', 'Reading the management profiles needs company-core.management-profile.view');
    const db = this.db(ctx);
    const settings = await this.settings(db);
    const names = new Map<string, string>();
    const ids = (l: ProfileLevel) => settings.filter((s) => s.level === l && s.scopeId).map((s) => toBin(s.scopeId!));
    if (ids('legal-entity').length) for (const x of await db.selectFrom('core_legal_entities').select(['id', 'name']).where('id', 'in', ids('legal-entity')).execute()) names.set(fromBin(x.id), x.name);
    if (ids('operational-unit').length) for (const x of await db.selectFrom('core_operational_units').select(['id', 'code', 'name']).where('id', 'in', ids('operational-unit')).execute()) names.set(fromBin(x.id), `${x.code} — ${x.name}`);
    if (ids('project').length) for (const x of await db.selectFrom('core_projects').select(['id', 'code', 'name']).where('id', 'in', ids('project')).execute()) names.set(fromBin(x.id), `${x.code} — ${x.name}`);
    return {
      settings: settings.map((s) => ({ ...s, scopeName: s.scopeId ? names.get(s.scopeId) ?? null : null })),
      modules: PROFILED_MODULES, can: { manage: (await this.authz.check(ctx, 'company-core.management-profile.manage', COMPANY)).allowed },
    };
  }

  async set(ctx: RequestContext, b: ProfileSettingBody): Promise<{ id: string }> {
    await this.authz.assert(ctx, 'company-core.management-profile.manage', COMPANY);
    if (b.level === 'company' ? b.scopeId : !b.scopeId) throw new ProblemException(400, 'validation', 'The company level has no scope; every other level names one', {}, [{ path: 'scopeId', message: 'scope' }]);
    const db = this.db(ctx);
    const table = { 'legal-entity': 'core_legal_entities', 'operational-unit': 'core_operational_units', project: 'core_projects' } as const;
    if (b.level !== 'company' && !(await db.selectFrom(table[b.level]).select('id').where('id', '=', toBin(b.scopeId!)).executeTakeFirst())) throw new ProblemException(404, 'not-found', 'No such place');
    const place: Place = b.level === 'project' ? { projectId: b.scopeId } : b.level === 'operational-unit' ? { unitId: b.scopeId } : b.level === 'legal-entity' ? { legalEntityId: b.scopeId } : {};
    const settings = await this.settings(db);
    const min = minimumFor(b.module, settings, await this.chainOf(db, place), b.level, b.scopeId ?? null);
    if (rankOf(b.profile) < rankOf(min)) throw new ProblemException(409, 'below-minimum', `This place cannot go below ${min}: a level above locked it, or its activity is high-risk`, { minimum: min });
    const scopeId = b.scopeId ?? ZERO;
    const actor = toBin(ctx.actor.kind === 'user' ? ctx.actor.userId : ZERO);
    const old = settings.find((s) => s.module === b.module && s.level === b.level && (s.scopeId ?? null) === (b.scopeId ?? null));
    const id = old?.id ?? uuidv7();
    await db.transaction().execute(async (trx) => {
      if (old) await trx.updateTable('core_management_profiles').set((eb) => ({ profile: b.profile, locked: b.locked, reason: b.reason, updated_by: actor, updated_at: new Date().toISOString().slice(0, 23).replace('T', ' '), version: eb('version', '+', 1) })).where('id', '=', toBin(id)).execute();
      else await trx.insertInto('core_management_profiles').values({ id: toBin(id), module_key: b.module, scope_type: b.level, scope_id: toBin(scopeId), profile: b.profile, locked: b.locked, reason: b.reason, created_by: actor, updated_by: actor }).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.management-profile.set', objectModule: 'company-core', objectType: 'management-profile', objectId: id, projectId: b.level === 'project' ? b.scopeId ?? null : null,
        changes: { module: b.module, level: b.level, scopeId: b.scopeId ?? null, from: old ? { profile: old.profile, locked: old.locked } : null, to: { profile: b.profile, locked: b.locked }, reason: b.reason } });
    });
    return { id };
  }

  async remove(ctx: RequestContext, id: string): Promise<void> {
    await this.authz.assert(ctx, 'company-core.management-profile.manage', COMPANY);
    const db = this.db(ctx);
    const r = await db.selectFrom('core_management_profiles').selectAll().where('id', '=', toBin(id)).executeTakeFirst();
    if (!r) throw new ProblemException(404, 'not-found', 'Not found');
    await db.transaction().execute(async (trx) => {
      await trx.deleteFrom('core_management_profiles').where('id', '=', r.id).execute();
      await this.audit.record(trx, ctx, { action: 'company-core.management-profile.removed', objectModule: 'company-core', objectType: 'management-profile', objectId: id, projectId: null, changes: { module: r.module_key, level: r.scope_type, profile: r.profile, locked: Boolean(r.locked) } });
    });
  }
}

