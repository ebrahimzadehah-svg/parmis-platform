/* Authorization service (PERMISSION_MODEL sections 3, 4 and 10; PR-04, MP-02).
   - Compiles a member's access with the pure engine, caches it per process under
     (tenant, membership, company generation, member version); one small query per request checks both numbers,
     so revoking a role takes effect on the next request (MP-05). Never fails open.
   - Modules use only: check (non-throwing), assert (throws 403 or 404), explain, scopeFilter and applyScope. */
import { Inject, Injectable } from '@nestjs/common';
import type { ExpressionBuilder, Kysely, SelectQueryBuilder, Transaction } from 'kysely';
import { fromBin, toBin } from '@pax/db';
import { hasEntitlement, type RequestContext } from '@pax/shared';
import { Database } from '../../../kernel/db';
import { ProblemException } from '../../../kernel/problem';
import {
  ENTITLEMENT_SOURCE, PERMISSION_CATALOGUE, type AuthorizeResult, type EntitlementSource, type PermissionCatalogue, type PermissionEngine,
} from '../../../kernel/tokens';
import {
  compileAccess, evaluate, scopeFilter, type CompiledAccess, type Decision, type OrgModel, type Principal, type RecordScope, type ScopeFilter, type ScopeType,
} from './authz-engine';

/* ent: the version of the company's entitlement snapshot the access was compiled with (DEF-038: a module granted or
   withdrawn changes what a member may do at once, not after a restart) */
interface Loaded { access: CompiledAccess; principal: Principal; org: OrgModel; gen: number; ver: number; ent: number }
const CACHE_LIMIT = 2_000;
const parseInstant = (v: string | Date | null): Date | null => (v === null ? null : v instanceof Date ? v : new Date(`${v.replace(' ', 'T')}Z`));
const json = <T>(v: unknown): T => (typeof v === 'string' ? JSON.parse(v) : v) as T;

export interface Member { membershipId: string; userId: string; status: string; memberType: string }

/* The company structure the engine needs (org units, projects, operational units): one loader for every caller */
export async function loadOrgModel(db: Kysely<any>): Promise<OrgModel> {
  const [units, projects, opUnits] = await Promise.all([
    db.selectFrom('core_org_units').select(['id', 'parent_id', 'legal_entity_id']).execute(),
    db.selectFrom('core_projects').select(['id', 'responsible_org_unit_id', 'legal_entity_id', 'operational_unit_id']).execute(),
    db.selectFrom('core_operational_units').select(['id', 'parent_id', 'legal_entity_id', 'org_unit_id']).execute(),
  ]);
  return {
    unitParent: new Map(units.map((u) => [fromBin(u.id), u.parent_id ? fromBin(u.parent_id) : null])),
    unitLegalEntity: new Map(units.map((u) => [fromBin(u.id), fromBin(u.legal_entity_id)])),
    projects: new Map(projects.map((p) => [fromBin(p.id), {
      orgUnitId: p.responsible_org_unit_id ? fromBin(p.responsible_org_unit_id) : null, legalEntityId: fromBin(p.legal_entity_id),
      operationalUnitId: p.operational_unit_id ? fromBin(p.operational_unit_id) : null,
    }])),
    operationalUnits: new Map(opUnits.map((u) => [fromBin(u.id), {
      parentId: u.parent_id ? fromBin(u.parent_id) : null, legalEntityId: fromBin(u.legal_entity_id), orgUnitId: u.org_unit_id ? fromBin(u.org_unit_id) : null,
    }])),
  };
}

@Injectable()
export class AuthzService implements PermissionEngine {
  private readonly cache = new Map<string, Loaded>();

  constructor(
    @Inject(Database) private readonly database: Database,
    @Inject(ENTITLEMENT_SOURCE) private readonly entitlements: EntitlementSource,
    @Inject(PERMISSION_CATALOGUE) private readonly catalogue: PermissionCatalogue,
  ) {}

  /* ---------- loading ---------- */

  private async versions(db: Kysely<any>, userId: string) {
    return db.selectFrom('core_memberships as m').innerJoin('core_company_profiles as c', 'c.tenant_id', 'm.tenant_id')
      .select(['m.id', 'm.status', 'm.valid_to', 'm.authz_version', 'c.authz_generation'])
      .where('m.user_id', '=', toBin(userId)).executeTakeFirst();
  }

  /* null = no active membership in the context's tenant */
  private async load(ctx: RequestContext): Promise<Loaded | null> {
    if (!ctx.tenantId || ctx.actor.kind !== 'user') return null;
    const db = this.database.tenant(ctx);
    const v = await this.versions(db, ctx.actor.userId);
    const validTo = v ? parseInstant(v.valid_to) : null;
    if (!v || v.status !== 'active' || (validTo && validTo <= new Date())) return null;
    const key = `${ctx.tenantId}:${fromBin(v.id)}`;
    const gen = Number(v.authz_generation); const ver = Number(v.authz_version);
    const hit = this.cache.get(key);
    const ent = Number((await this.entitlements.snapshot(ctx.tenantId) as { version?: number } | null)?.version ?? 0);
    if (hit && hit.gen === gen && hit.ver === ver && hit.ent === ent && (!hit.access.validUntil || hit.access.validUntil > new Date())) return hit;

    const loaded = await this.compile(db, ctx.tenantId, fromBin(v.id), ctx.actor.userId, gen, ver);
    if (this.cache.size >= CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value!);
    this.cache.set(key, loaded);
    return loaded;
  }

  private async compile(db: Kysely<any>, tenantId: string, membershipId: string, userId: string, gen: number, ver: number): Promise<Loaded> {
    const mid = toBin(membershipId); const now = new Date();
    const [member, assignments, overrides, teams, org] = await Promise.all([
      db.selectFrom('core_memberships').select(['person_id', 'business_partner_id']).where('id', '=', mid).executeTakeFirstOrThrow(),
      db.selectFrom('core_role_assignments').select(['role_id', 'scope_type', 'scope_id', 'include_descendants', 'binding', 'valid_from', 'valid_to', 'revoked_at'])
        .where('membership_id', '=', mid).where('revoked_at', 'is', null).execute(),
      db.selectFrom('core_access_overrides').select(['permission_key', 'effect', 'scope_type', 'scope_id', 'include_descendants', 'valid_from', 'valid_to', 'revoked_at'])
        .where('membership_id', '=', mid).where('revoked_at', 'is', null).execute(),
      db.selectFrom('core_project_members').select(['project_id', 'valid_from', 'valid_to']).where('membership_id', '=', mid).execute(),
      loadOrgModel(db),
    ]);
    const roleIds = [...new Set(assignments.map((a) => fromBin(a.role_id)))];
    const perms = roleIds.length
      ? await db.selectFrom('core_role_permissions as p').innerJoin('core_roles as r', 'r.id', 'p.role_id')
        .select(['p.role_id', 'p.permission_key', 'p.conditions']).where('r.status', '=', 'active').where('p.role_id', 'in', roleIds.map(toBin)).execute()
      : [];
    const roles = new Map<string, { key: string; conditions: string[] }[]>();
    for (const p of perms) {
      const id = fromBin(p.role_id);
      roles.set(id, [...(roles.get(id) ?? []), { key: p.permission_key, conditions: json<string[]>(p.conditions) }]);
    }

    /* Permissions of modules that pass the entitlement checks; base modules always do (S-1) */
    const snapshot = await this.entitlements.snapshot(tenantId);
    const active = new Set(this.catalogue.all.filter((k) => snapshot !== null && (hasEntitlement(snapshot, k.split('.')[0]!))));

    const principal: Principal = {
      membershipId, userId,
      personId: member.person_id ? fromBin(member.person_id) : null,
      businessPartnerId: member.business_partner_id ? fromBin(member.business_partner_id) : null,
      projectIds: teams.filter((t) => parseInstant(t.valid_from)! <= now && (!t.valid_to || now < parseInstant(t.valid_to)!)).map((t) => fromBin(t.project_id)),
    };
    const scopeOf = (t: string, id: Buffer | null, deep: unknown) => ({ type: t as ScopeType, id: id ? fromBin(id) : null, includeDescendants: Boolean(deep) });
    const access = compileAccess({
      principal, roles, now, activePermissions: active, sensitive: this.catalogue.sensitive,
      assignments: assignments.map((a) => ({
        roleId: fromBin(a.role_id), scope: scopeOf(a.scope_type, a.scope_id, a.include_descendants), binding: a.binding,
        validFrom: parseInstant(a.valid_from)!, validTo: parseInstant(a.valid_to), revoked: a.revoked_at !== null,
      })),
      overrides: overrides.map((o) => ({
        key: o.permission_key, effect: o.effect, scope: scopeOf(o.scope_type, o.scope_id, o.include_descendants),
        validFrom: parseInstant(o.valid_from)!, validTo: parseInstant(o.valid_to), revoked: o.revoked_at !== null,
      })),
    });
    return { access, principal, org, gen, ver, ent: Number((snapshot as { version?: number } | null)?.version ?? 0) };
  }

  /* ---------- the kernel port (guard steps 5 and 6) ---------- */

  async authorize(ctx: RequestContext, permission: string): Promise<AuthorizeResult> {
    const l = await this.load(ctx);
    if (!l) return 'no-membership';
    return evaluate(l.access, permission, l.principal, l.org).allowed ? 'allowed' : 'denied';
  }

  /* ---------- module API ---------- */

  /* Non-throwing (PR-04): for AI tool filtering and UI hints as well as services */
  async check(ctx: RequestContext, permission: string, record?: RecordScope): Promise<Decision> {
    const l = await this.load(ctx);
    if (!l) return { allowed: false, reason: 'no-grant', grants: [], denies: [] };
    return evaluate(l.access, permission, l.principal, l.org, record);
  }

  /* Throws 403 when the user has no such permission anywhere, 404 when the record is outside their scope
     (CONVENTIONS 5: the record's existence is not revealed), 403 when only a condition fails */
  async assert(ctx: RequestContext, permission: string, record?: RecordScope): Promise<void> {
    const d = await this.check(ctx, permission, record);
    if (d.allowed) return;
    if (d.reason === 'no-grant') throw new ProblemException(403, 'permission-denied', 'You do not have this permission');
    if (record && (d.reason === 'out-of-scope' || d.reason === 'denied-by-override')) throw new ProblemException(404, 'not-found', 'Not found');
    if (d.reason === 'condition-failed') throw new ProblemException(409, 'invalid-state', 'Not allowed in the record\'s current state');
    throw new ProblemException(403, 'permission-denied', 'You do not have this permission');
  }

  async explain(ctx: RequestContext, permission: string, record?: RecordScope): Promise<Decision & { generation: number; version: number } | null> {
    const l = await this.load(ctx);
    return l ? { ...evaluate(l.access, permission, l.principal, l.org, record), generation: l.gen, version: l.ver } : null;
  }

  async scopeFilter(ctx: RequestContext, permission: string): Promise<ScopeFilter & { principal: Principal | null }> {
    const l = await this.load(ctx);
    if (!l) return { all: false, legalEntityIds: [], orgUnitIds: [], operationalUnitIds: [], projectIds: [], own: false, none: true, exclude: { all: true, own: false, legalEntityIds: [], orgUnitIds: [], operationalUnitIds: [], projectIds: [] }, principal: null };
    return { ...scopeFilter(l.access, permission, l.org), principal: l.principal };
  }

  /* ---------- effective access of a member (PERMISSION_MODEL 4-2; the viewer shows exactly the engine's result, T-02) ---------- */

  private async loadMember(ctx: RequestContext, membershipId: string): Promise<Loaded | null> {
    if (!ctx.tenantId) return null;
    const db = this.database.tenant(ctx);
    const m = await db.selectFrom('core_memberships as m').innerJoin('core_company_profiles as c', 'c.tenant_id', 'm.tenant_id')
      .select(['m.id', 'm.user_id', 'm.authz_version', 'c.authz_generation']).where('m.id', '=', toBin(membershipId)).executeTakeFirst();
    if (!m) return null;
    return this.compile(db, ctx.tenantId, membershipId, fromBin(m.user_id), Number(m.authz_generation), Number(m.authz_version));
  }

  async effectiveOf(ctx: RequestContext, membershipId: string) {
    const l = await this.loadMember(ctx, membershipId);
    if (!l) return null;
    const keys = [...new Set([...l.access.grants.keys(), ...l.access.denies.keys()])].sort();
    return {
      membershipId, projectIds: [...l.principal.projectIds], validUntil: l.access.validUntil?.toISOString() ?? null,
      permissions: keys.map((key) => ({
        key, allowed: evaluate(l.access, key, l.principal, l.org).allowed,
        grants: (l.access.grants.get(key) ?? []).map((g) => ({ scope: g.scope, conditions: [...g.conditions], source: g.source })),
        denies: [...(l.access.denies.get(key) ?? [])],
      })),
    };
  }

  /* "May this member do this here?" with the reason (granted, no-grant, out-of-scope, denied-by-override, condition-failed) */
  async explainFor(ctx: RequestContext, membershipId: string, permission: string, record?: RecordScope): Promise<Decision | null> {
    const l = await this.loadMember(ctx, membershipId);
    return l ? evaluate(l.access, permission, l.principal, l.org, record) : null;
  }

  /* Summary for the web app (GET /company-core/me/access): not a security control (PERMISSION_MODEL 3) */
  async summary(ctx: RequestContext): Promise<{ membershipId: string; permissions: string[] } | null> {
    const l = await this.load(ctx);
    if (!l) return null;
    return { membershipId: l.principal.membershipId, permissions: [...l.access.grants.keys()].filter((k) => evaluate(l.access, k, l.principal, l.org).allowed).sort() };
  }

  /* ---------- invalidation (in the same transaction as the change) ---------- */

  static async bumpMember(trx: Kysely<any> | Transaction<any>, membershipId: string): Promise<void> {
    await trx.updateTable('core_memberships').set((eb: ExpressionBuilder<any, any>) => ({ authz_version: eb('authz_version', '+', 1) })).where('id', '=', toBin(membershipId)).execute();
  }

  static async bumpTenant(trx: Kysely<any> | Transaction<any>): Promise<void> {
    await trx.updateTable('core_company_profiles').set((eb: ExpressionBuilder<any, any>) => ({ authz_generation: eb('authz_generation', '+', 1) })).execute();
  }
}

/* Applies a scope filter to a list query. cols names the record's scope columns in this query (DATA_MODEL "S"). */
export function applyScope<QB extends SelectQueryBuilder<any, any, any>>(
  qb: QB, f: ScopeFilter & { principal: Principal | null },
  cols: { legalEntity?: string; orgUnit?: string; operationalUnit?: string; project?: string; owners?: string[] },
): QB {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return qb.where((eb: any) => {
    if (f.none || !f.principal) return eb.lit(false);
    const p = f.principal;
    const ownerValues = [p.membershipId, p.userId, ...(p.personId ? [p.personId] : [])].map(toBin);
    const inList = (col: string | undefined, ids: string[]) => (col && ids.length ? [eb(eb.ref(col), 'in', ids.map(toBin))] : []);
    const owned = (cols.owners ?? []).map((c) => eb(eb.ref(c), 'in', ownerValues));
    const include = f.all ? [eb.lit(true)] : [
      ...inList(cols.legalEntity, f.legalEntityIds), ...inList(cols.orgUnit, f.orgUnitIds), ...inList(cols.operationalUnit, f.operationalUnitIds), ...inList(cols.project, f.projectIds),
      ...(f.own ? owned : []),
    ];
    if (!include.length) return eb.lit(false);
    const exclude = [
      ...inList(cols.legalEntity, f.exclude.legalEntityIds), ...inList(cols.orgUnit, f.exclude.orgUnitIds), ...inList(cols.operationalUnit, f.exclude.operationalUnitIds), ...inList(cols.project, f.exclude.projectIds),
      ...(f.exclude.own ? owned : []),
    ];
    const inc = eb.or(include);
    return exclude.length ? eb.and([inc, eb.not(eb.or(exclude))]) : inc;
  }) as QB;
}
