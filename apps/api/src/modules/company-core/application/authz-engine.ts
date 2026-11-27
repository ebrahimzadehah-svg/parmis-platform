/* Permission engine (PERMISSION_MODEL sections 2 to 4). Pure: compiled from assignments, role contents and overrides;
   evaluated against a record's scope attributes. No I/O, so the rules are unit-tested against a naive reference.
     P-3  effective access = union of (permission, scope) pairs; a role never widens another role's scope
     P-4  individual deny overrides, scoped, win over every grant they overlap (BL-060)
     P-5  deny by default; an unknown permission is denied
     P-6  sensitive actions are never implied by view or edit
     8-4  validity windows are applied at evaluation time (no cron)
   Implied view: any non-sensitive action on a resource also grants <module>.<resource>.view in the same scope. */

/* operational-unit (ADR-043): a site, factory, power plant, warehouse… with its sub-units and the projects attached to it */
export type ScopeType = 'company' | 'legal-entity' | 'org-unit' | 'operational-unit' | 'project' | 'own';
export interface Scope { type: ScopeType; id: string | null; includeDescendants?: boolean }

export interface RecordScope {
  legalEntityId?: string | null;
  orgUnitId?: string | null;
  operationalUnitId?: string | null;
  projectId?: string | null;
  /* member ids, user ids or person ids found in the record's declared ownership columns */
  ownerIds?: readonly string[];
  status?: string | null;
  businessPartnerId?: string | null;
}

export interface OrgModel {
  /* org unit -> parent (null for a root) */
  unitParent: ReadonlyMap<string, string | null>;
  /* org unit -> legal entity */
  unitLegalEntity: ReadonlyMap<string, string>;
  /* project -> responsible org unit and legal entity (ADR-006 project register) */
  projects: ReadonlyMap<string, { orgUnitId: string | null; legalEntityId: string | null; operationalUnitId?: string | null }>;
  /* operational unit -> parent unit, owning legal entity and responsible org unit (ADR-043); absent = none defined */
  operationalUnits?: ReadonlyMap<string, { parentId: string | null; legalEntityId: string; orgUnitId: string | null }>;
}

export interface Principal {
  membershipId: string;
  userId: string;
  personId?: string | null;
  businessPartnerId?: string | null;
  /* projects whose team the member belongs to (binding member-of) */
  projectIds: readonly string[];
}

export interface AssignmentInput {
  roleId: string; scope: Scope; binding: 'fixed' | 'member-of';
  validFrom: Date; validTo: Date | null; revoked: boolean;
}
export interface RolePermission { key: string; conditions: readonly string[] }
export interface OverrideInput { key: string; effect: 'allow' | 'deny'; scope: Scope; validFrom: Date; validTo: Date | null; revoked: boolean }

export interface Grant { scope: Scope; conditions: readonly string[]; source: string }
export interface CompiledAccess {
  grants: ReadonlyMap<string, readonly Grant[]>;
  denies: ReadonlyMap<string, readonly Scope[]>;
  /* earliest future validity boundary: rebuild when now passes it */
  validUntil: Date | null;
}

export interface EngineInput {
  principal: Principal;
  assignments: readonly AssignmentInput[];
  roles: ReadonlyMap<string, readonly RolePermission[]>;
  overrides: readonly OverrideInput[];
  /* permissions of modules that pass the entitlement checks (3 and 4); others have no effect (4-2 step 2) */
  activePermissions: ReadonlySet<string>;
  sensitive: ReadonlySet<string>;
  now: Date;
}

const live = (from: Date, to: Date | null, revoked: boolean, now: Date) => !revoked && from <= now && (to === null || now < to);
export const viewOf = (key: string) => { const p = key.split('.'); return p.length === 3 ? `${p[0]}.${p[1]}.view` : null; };

export function compileAccess(input: EngineInput): CompiledAccess {
  const { now, principal } = input;
  const grants = new Map<string, Grant[]>();
  const denies = new Map<string, Scope[]>();
  let validUntil: Date | null = null;
  const boundary = (from: Date, to: Date | null) => {
    for (const d of [from, to]) if (d && d > now && (!validUntil || d < validUntil)) validUntil = d;
  };
  const add = (key: string, g: Grant) => {
    if (!input.activePermissions.has(key)) return;
    const list = grants.get(key) ?? [];
    list.push(g); grants.set(key, list);
    const v = viewOf(key);
    if (v && v !== key && !input.sensitive.has(key) && input.activePermissions.has(v)) {
      const vl = grants.get(v) ?? []; vl.push({ ...g, source: `${g.source} (implied by ${key})` }); grants.set(v, vl);
    }
  };

  for (const a of input.assignments) {
    boundary(a.validFrom, a.validTo);
    if (!live(a.validFrom, a.validTo, a.revoked, now)) continue;
    const scopes: Scope[] = a.binding === 'member-of' && a.scope.type === 'project'
      ? principal.projectIds.map((id) => ({ type: 'project', id }))
      : [a.scope];
    for (const rp of input.roles.get(a.roleId) ?? []) {
      for (const scope of scopes) add(rp.key, { scope, conditions: rp.conditions, source: `role:${a.roleId}` });
    }
  }
  for (const o of input.overrides) {
    boundary(o.validFrom, o.validTo);
    if (!live(o.validFrom, o.validTo, o.revoked, now)) continue;
    if (o.effect === 'allow') add(o.key, { scope: o.scope, conditions: [], source: 'override:allow' });
    else { const l = denies.get(o.key) ?? []; l.push(o.scope); denies.set(o.key, l); }
  }
  return { grants, denies, validUntil };
}

/* ---------- scope coverage ---------- */

function unitInSubtree(unit: string | null | undefined, root: string, org: OrgModel): boolean {
  for (let u = unit ?? null, guard = 0; u && guard < 64; u = org.unitParent.get(u) ?? null, guard++) if (u === root) return true;
  return false;
}

function opInSubtree(unit: string | null | undefined, root: string, org: OrgModel): boolean {
  for (let u = unit ?? null, guard = 0; u && guard < 64; u = org.operationalUnits?.get(u)?.parentId ?? null, guard++) if (u === root) return true;
  return false;
}

/* a unit without a responsible org unit takes its parent's (a production line belongs to its factory's department) */
function opOrgUnit(unit: string, org: OrgModel): string | null {
  for (let u: string | null = unit, guard = 0; u && guard < 64; guard++) {
    const o: { parentId: string | null; orgUnitId: string | null } | undefined = org.operationalUnits?.get(u);
    if (!o) return null;
    if (o.orgUnitId) return o.orgUnitId;
    u = o.parentId;
  }
  return null;
}

export function covers(scope: Scope, r: RecordScope, org: OrgModel, p: Principal): boolean {
  const project = r.projectId ? org.projects.get(r.projectId) : undefined;
  /* the operational units the record belongs to: its own, and the one its project is attached to */
  const ops = [r.operationalUnitId, project?.operationalUnitId].filter((u): u is string => !!u);
  const opInfo = ops.filter((u) => org.operationalUnits?.has(u)).map((u) => ({ ...org.operationalUnits!.get(u)!, orgUnitId: opOrgUnit(u, org) }));
  switch (scope.type) {
    case 'company': return true;
    case 'legal-entity': {
      const le = scope.id;
      if (r.legalEntityId === le) return true;
      if (project?.legalEntityId === le) return true;
      if (opInfo.some((o) => o!.legalEntityId === le)) return true;
      return [r.orgUnitId, project?.orgUnitId, ...opInfo.map((o) => o!.orgUnitId)].some((u) => !!u && org.unitLegalEntity.get(u) === le);
    }
    case 'org-unit': {
      const root = scope.id!;
      const match = (u: string | null | undefined) => (scope.includeDescendants ? unitInSubtree(u, root, org) : u === root);
      return match(r.orgUnitId) || match(project?.orgUnitId) || opInfo.some((o) => match(o!.orgUnitId));
    }
    case 'operational-unit': {
      const root = scope.id!;
      return ops.some((u) => (scope.includeDescendants ? opInSubtree(u, root, org) : u === root));
    }
    case 'project': return !!r.projectId && r.projectId === scope.id;
    case 'own': return (r.ownerIds ?? []).some((id) => id === p.membershipId || id === p.userId || (p.personId != null && id === p.personId));
  }
}

function conditionsHold(conditions: readonly string[], r: RecordScope | undefined, p: Principal): boolean {
  for (const c of conditions) {
    if (c.startsWith('status-in:')) { if (!r || !c.slice(10).split(',').includes(r.status ?? '')) return false; }
    else if (c === 'own') { if (!r || !(r.ownerIds ?? []).some((id) => id === p.membershipId || id === p.userId || id === p.personId)) return false; }
    else if (c === 'partner-bound') { if (!r || !p.businessPartnerId || r.businessPartnerId !== p.businessPartnerId) return false; }
    else return false; // unknown condition: fail closed
  }
  return true;
}

export interface Decision { allowed: boolean; reason: 'granted' | 'no-grant' | 'out-of-scope' | 'denied-by-override' | 'condition-failed'; grants: Grant[]; denies: Scope[] }

/* With a record: some grant covers it with its conditions, and no deny covers it.
   Without a record ("may this user do this at all?"): some grant exists, and not every grant is cancelled by a
   company-wide deny. Conditions without a record are checked later against the record. */
export function evaluate(access: CompiledAccess, key: string, p: Principal, org: OrgModel, record?: RecordScope): Decision {
  const gs = [...(access.grants.get(key) ?? [])];
  const ds = [...(access.denies.get(key) ?? [])];
  if (!gs.length) return { allowed: false, reason: 'no-grant', grants: [], denies: ds };
  if (!record) {
    const companyDeny = ds.some((d) => d.type === 'company');
    return companyDeny ? { allowed: false, reason: 'denied-by-override', grants: gs, denies: ds } : { allowed: true, reason: 'granted', grants: gs, denies: ds };
  }
  if (ds.some((d) => covers(d, record, org, p))) return { allowed: false, reason: 'denied-by-override', grants: gs, denies: ds };
  const inScope = gs.filter((g) => covers(g.scope, record, org, p));
  if (!inScope.length) return { allowed: false, reason: 'out-of-scope', grants: gs, denies: ds };
  const ok = inScope.filter((g) => conditionsHold(g.conditions, record, p));
  return ok.length ? { allowed: true, reason: 'granted', grants: ok, denies: ds } : { allowed: false, reason: 'condition-failed', grants: inScope, denies: ds };
}

/* ---------- list filtering (section 10: snapshot translated into a SQL predicate) ---------- */

export interface ScopeFilter {
  all: boolean;
  legalEntityIds: string[];
  orgUnitIds: string[];   // descendants already expanded
  operationalUnitIds: string[];
  projectIds: string[];
  own: boolean;
  /* records matching any of these are excluded (deny overrides) */
  exclude: { legalEntityIds: string[]; orgUnitIds: string[]; operationalUnitIds: string[]; projectIds: string[]; all: boolean; own: boolean };
  none: boolean;
}

function expandUnits(root: string, deep: boolean | undefined, org: OrgModel): string[] {
  if (!deep) return [root];
  return [...org.unitParent.keys()].filter((u) => unitInSubtree(u, root, org));
}

export function scopeFilter(access: CompiledAccess, key: string, org: OrgModel): ScopeFilter {
  const f: ScopeFilter = { all: false, legalEntityIds: [], orgUnitIds: [], operationalUnitIds: [], projectIds: [], own: false, none: false, exclude: { legalEntityIds: [], orgUnitIds: [], operationalUnitIds: [], projectIds: [], all: false, own: false } };
  const gs = access.grants.get(key) ?? [];
  if (!gs.length) return { ...f, none: true };
  const collect = (s: Scope, into: { legalEntityIds: string[]; orgUnitIds: string[]; operationalUnitIds: string[]; projectIds: string[] }, setAll: () => void, setOwn: () => void) => {
    if (s.type === 'company') setAll();
    else if (s.type === 'legal-entity') into.legalEntityIds.push(s.id!);
    else if (s.type === 'org-unit') into.orgUnitIds.push(...expandUnits(s.id!, s.includeDescendants, org));
    else if (s.type === 'operational-unit') into.operationalUnitIds.push(...(s.includeDescendants ? [...(org.operationalUnits?.keys() ?? [])].filter((u) => opInSubtree(u, s.id!, org)) : [s.id!]));
    else if (s.type === 'project') into.projectIds.push(s.id!);
    else setOwn();
  };
  for (const g of gs) collect(g.scope, f, () => { f.all = true; }, () => { f.own = true; });
  for (const d of access.denies.get(key) ?? []) collect(d, f.exclude, () => { f.exclude.all = true; }, () => { f.exclude.own = true; });
  if (f.exclude.all) return { ...f, none: true };
  /* project-derived coverage: projects whose responsible unit or legal entity is granted */
  for (const [pid, pr] of org.projects) {
    if ((pr.orgUnitId && f.orgUnitIds.includes(pr.orgUnitId)) || (pr.legalEntityId && f.legalEntityIds.includes(pr.legalEntityId))) f.projectIds.push(pid);
    if ((pr.orgUnitId && f.exclude.orgUnitIds.includes(pr.orgUnitId)) || (pr.legalEntityId && f.exclude.legalEntityIds.includes(pr.legalEntityId))) f.exclude.projectIds.push(pid);
  }
  for (const [u, le] of org.unitLegalEntity) {
    if (f.legalEntityIds.includes(le)) f.orgUnitIds.push(u);
    if (f.exclude.legalEntityIds.includes(le)) f.exclude.orgUnitIds.push(u);
  }
  /* operational units owned by a granted legal entity or under a granted org unit, and the projects attached to granted units */
  for (const [u, o] of org.operationalUnits ?? []) {
    const ou = opOrgUnit(u, org);
    if (f.legalEntityIds.includes(o.legalEntityId) || (ou && f.orgUnitIds.includes(ou))) f.operationalUnitIds.push(u);
    if (f.exclude.legalEntityIds.includes(o.legalEntityId) || (ou && f.exclude.orgUnitIds.includes(ou))) f.exclude.operationalUnitIds.push(u);
  }
  for (const [pid, pr] of org.projects) {
    if (pr.operationalUnitId && f.operationalUnitIds.includes(pr.operationalUnitId)) f.projectIds.push(pid);
    if (pr.operationalUnitId && f.exclude.operationalUnitIds.includes(pr.operationalUnitId)) f.exclude.projectIds.push(pid);
  }
  const uniq = (a: string[]) => [...new Set(a)];
  return {
    ...f, legalEntityIds: uniq(f.legalEntityIds), orgUnitIds: uniq(f.orgUnitIds), operationalUnitIds: uniq(f.operationalUnitIds), projectIds: uniq(f.projectIds),
    exclude: { all: false, own: f.exclude.own, legalEntityIds: uniq(f.exclude.legalEntityIds), orgUnitIds: uniq(f.exclude.orgUnitIds), operationalUnitIds: uniq(f.exclude.operationalUnitIds), projectIds: uniq(f.exclude.projectIds) },
  };
}

/* The same filter applied to one record, to prove the SQL translation and evaluate() agree (T-06) */
export function filterMatches(f: ScopeFilter, r: RecordScope, p: Principal): boolean {
  if (f.none) return false;
  const hit = (s: { legalEntityIds: string[]; orgUnitIds: string[]; operationalUnitIds: string[]; projectIds: string[] }) =>
    (!!r.legalEntityId && s.legalEntityIds.includes(r.legalEntityId)) || (!!r.orgUnitId && s.orgUnitIds.includes(r.orgUnitId))
    || (!!r.operationalUnitId && s.operationalUnitIds.includes(r.operationalUnitId)) || (!!r.projectId && s.projectIds.includes(r.projectId));
  const owned = (r.ownerIds ?? []).some((id) => id === p.membershipId || id === p.userId || id === p.personId);
  if (hit(f.exclude) || (f.exclude.own && owned)) return false;
  const own = f.own && owned;
  return f.all || own || hit(f);
}
