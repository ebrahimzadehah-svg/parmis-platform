/* Entitlement resolver (SUBSCRIPTION_MODEL section 3-1). Pure: no I/O, so every rule is unit-tested.
   Entitlement = "has bought"; a feature flag = "is released". The effective result needs both, and a flag
   never opens a module that was not bought (rule 8). Anything unknown resolves to "not allowed". */

export type TenantStatus = 'provisioning' | 'active' | 'locked' | 'offboarding' | 'deleted';
export type SubscriptionStatus = 'trialing' | 'active' | 'past_due' | 'grace' | 'suspended' | 'cancelled';
export type AccessMode = 'full' | 'restricted' | 'read_only' | 'export_only' | 'none';
/* planned: on the roadmap, no code; coming-soon: in development; beta and ga: released (ADR-029) */
export type Availability = 'ga' | 'beta' | 'coming-soon' | 'planned' | 'retired';
export type ModuleState = 'enabled' | 'read_only' | 'hidden' | 'blocked_dependency';
export type Operation = 'read' | 'write' | 'expand' | 'export';

export interface CatalogContent {
  modules?: string[];
  /* <module>:<feature>, or <module>:* for every released feature of the module, future ones included (ADR-029) */
  features?: string[];
  /* Plan limits: number, or null for unlimited. A limit no item defines is 0 (fail closed). */
  limits?: Record<string, number | null>;
  /* Add-on increments, multiplied by the item quantity */
  limitIncrements?: Record<string, number>;
  /* Full Suite: every generally available business module and every released feature, including future ones */
  includesFutureModules?: boolean;
  /* Default trial length when the item is given as a trial (ADR-029) */
  trialDays?: number;
}

export interface SubscriptionItemInput {
  code: string;
  kind: 'plan' | 'bundle' | 'module' | 'addon';
  content: CatalogContent;
  quantity: number;
  effectiveFrom: Date;
  effectiveTo: Date | null;
  /* A trial item: its source reads trial:<code> */
  trial?: boolean;
}

export interface OverrideInput { kind: 'grant' | 'revoke' | 'set_limit'; key: string; value?: number | null; expiresAt: Date | null }
export interface ModuleInfo { key: string; kind: 'platform' | 'shared-service' | 'business'; availability: Availability; requires: string[]; sold: boolean }
export interface FeatureInfo { key: string; availability: Availability }

export interface ResolverInput {
  tenantStatus: TenantStatus;
  subscriptionStatus: SubscriptionStatus | null;
  items: SubscriptionItemInput[];
  overrides: OverrideInput[];
  modules: ModuleInfo[];
  features: FeatureInfo[];
  /* Flags already evaluated for this tenant (rules applied) */
  enabledFlags: string[];
  now: Date;
  /* Days a module stays read-only after its entitlement ends, then hidden (section 3-5, [M1]) */
  readOnlyDays?: number;
}

export interface EntitlementSnapshot {
  accessMode: AccessMode;
  modules: Record<string, { state: ModuleState; source: string }>;
  features: string[];
  limits: Record<string, number | null>;
  flags: string[];
}

const DAY = 86_400_000;
const isLive = (a: Availability) => a === 'ga' || a === 'beta';
const active = (from: Date, to: Date | null, now: Date) => from <= now && (to === null || now < to);

export function accessModeOf(tenant: TenantStatus, sub: SubscriptionStatus | null): AccessMode {
  if (tenant === 'offboarding') return 'export_only';
  if (tenant !== 'active') return 'none';
  switch (sub) {
    case 'trialing': case 'active': case 'past_due': return 'full';
    case 'grace': return 'restricted';
    case 'suspended': return 'read_only';
    case 'cancelled': return 'export_only';
    default: return 'none';
  }
}

export function resolveEntitlements(input: ResolverInput): EntitlementSnapshot {
  const { now } = input;
  const info = new Map(input.modules.map((m) => [m.key, m]));
  const featureInfo = new Map(input.features.map((f) => [f.key, f]));
  const modules: EntitlementSnapshot['modules'] = {};
  const features = new Set<string>();
  const limits: Record<string, number | null> = {};
  const increments: Record<string, number> = {};

  /* 1. Base: platform and shared services that are not sold (S-1). ai is sold (AM-05), so not base. */
  for (const m of input.modules) if (m.kind !== 'business' && !m.sold) modules[m.key] = { state: 'enabled', source: 'base' };

  const grantModule = (key: string, source: string) => {
    const m = info.get(key);
    if (!m || !isLive(m.availability) || (m.kind !== 'business' && !m.sold)) return;
    if (!modules[key]) modules[key] = { state: 'enabled', source };
  };

  /* 2. Active subscription items */
  const live = input.items.filter((i) => active(i.effectiveFrom, i.effectiveTo, now));
  for (const item of live) {
    const source = `${item.trial ? 'trial' : item.kind}:${item.code}`;
    for (const key of item.content.modules ?? []) grantModule(key, source);
    if (item.content.includesFutureModules) {
      for (const m of input.modules) if (m.kind === 'business' && m.availability === 'ga') grantModule(m.key, source);
      for (const fi of input.features) if (info.get(fi.key.split(':')[0]!)?.kind === 'business') features.add(fi.key);
    }
    for (const f of item.content.features ?? []) {
      if (f.endsWith(':*')) { const mod = f.slice(0, -1); for (const fi of input.features) if (fi.key.startsWith(mod)) features.add(fi.key); }
      else features.add(f);
    }
    for (const [k, v] of Object.entries(item.content.limits ?? {})) {
      const cur = limits[k];
      limits[k] = cur === null || v === null ? null : Math.max(cur ?? 0, v);
    }
    for (const [k, v] of Object.entries(item.content.limitIncrements ?? {})) increments[k] = (increments[k] ?? 0) + v * item.quantity;
  }
  for (const [k, v] of Object.entries(increments)) if (limits[k] !== null) limits[k] = (limits[k] ?? 0) + v;

  /* 3. Owner overrides (always win; expired ones ignored) */
  for (const o of input.overrides.filter((x) => x.expiresAt === null || now < x.expiresAt)) {
    const isFeature = o.key.includes(':');
    if (o.kind === 'grant') { if (isFeature) features.add(o.key); else grantModule(o.key, 'override'); }
    else if (o.kind === 'revoke') { if (isFeature) features.delete(o.key); else if (modules[o.key]?.source !== 'base') delete modules[o.key]; }
    else if (o.kind === 'set_limit') limits[o.key] = o.value ?? null;
  }

  /* 5. Required dependencies must be enabled (fixed point: blocking one can block another) */
  for (let changed = true; changed;) {
    changed = false;
    for (const [key, entry] of Object.entries(modules)) {
      if (entry.state !== 'enabled') continue;
      const missing = (info.get(key)?.requires ?? []).filter((d) => modules[d]?.state !== 'enabled');
      if (missing.length) { modules[key] = { state: 'blocked_dependency', source: entry.source }; changed = true; }
    }
  }

  /* 4. A feature counts only if its module is enabled and the feature itself is released */
  const validFeatures = [...features].filter((f) => {
    const fi = featureInfo.get(f);
    return modules[f.split(':')[0]!]?.state === 'enabled' && fi !== undefined && isLive(fi.availability);
  });

  /* 6. Modules whose items ended: read-only for readOnlyDays, then hidden; data is never deleted (S-5) */
  const keep = (input.readOnlyDays ?? 90) * DAY;
  for (const item of input.items.filter((i) => i.effectiveTo !== null && i.effectiveTo <= now)) {
    const ended = item.effectiveTo!.getTime();
    const keys = item.content.includesFutureModules ? input.modules.filter((m) => m.kind === 'business').map((m) => m.key) : item.content.modules ?? [];
    for (const key of keys) {
      if (modules[key]) continue;
      const state: ModuleState = now.getTime() - ended < keep ? 'read_only' : 'hidden';
      modules[key] = { state, source: `ended:${item.code}` };
    }
  }

  return {
    accessMode: accessModeOf(input.tenantStatus, input.subscriptionStatus),
    modules,
    features: validFeatures.sort(),
    limits,
    flags: [...input.enabledFlags].sort(),
  };
}

/* What a change does (console preview, ADR-029): modules gained, lost or changed state, features and limits */
export interface SnapshotDiff {
  accessMode: { from: AccessMode; to: AccessMode } | null;
  modules: { key: string; from: ModuleState | null; to: ModuleState | null }[];
  featuresAdded: string[];
  featuresRemoved: string[];
  limits: { key: string; from: number | null | undefined; to: number | null | undefined }[];
}

export function diffSnapshots(a: EntitlementSnapshot, b: EntitlementSnapshot): SnapshotDiff {
  const keys = [...new Set([...Object.keys(a.modules), ...Object.keys(b.modules)])].sort();
  const limitKeys = [...new Set([...Object.keys(a.limits), ...Object.keys(b.limits)])].sort();
  return {
    accessMode: a.accessMode === b.accessMode ? null : { from: a.accessMode, to: b.accessMode },
    modules: keys.map((key) => ({ key, from: a.modules[key]?.state ?? null, to: b.modules[key]?.state ?? null })).filter((m) => m.from !== m.to),
    featuresAdded: b.features.filter((f) => !a.features.includes(f)),
    featuresRemoved: a.features.filter((f) => !b.features.includes(f)),
    limits: limitKeys.map((key) => ({ key, from: a.limits[key], to: b.limits[key] })).filter((l) => l.from !== l.to),
  };
}

/* Modules that more than one live item names: one access, and billing (Phase 8) must charge them once (ADR-029) */
export function overlappingModules(items: Pick<SubscriptionItemInput, 'code' | 'content' | 'effectiveFrom' | 'effectiveTo'>[], now: Date): Record<string, string[]> {
  const by: Record<string, string[]> = {};
  for (const i of items.filter((x) => active(x.effectiveFrom, x.effectiveTo, now))) for (const m of i.content.modules ?? []) (by[m] ??= []).push(i.code);
  return Object.fromEntries(Object.entries(by).filter(([, codes]) => codes.length > 1));
}

/* Steps 1 to 3 of the access order (SUBSCRIPTION_MODEL 3-3): null = allowed, otherwise the problem type */
export type EntitlementDenial = 'tenant-suspended' | 'subscription-inactive' | 'subscription-read-only' | 'subscription-restricted' | 'module-not-entitled';

const MODE_ALLOWS: Record<AccessMode, readonly Operation[]> = {
  full: ['read', 'write', 'expand', 'export'],
  restricted: ['read', 'write', 'export'],
  read_only: ['read', 'export'],
  export_only: ['export'],
  none: [],
};

export function checkAccess(s: EntitlementSnapshot, moduleKey: string | null, op: Operation): EntitlementDenial | null {
  if (s.accessMode === 'none') return 'tenant-suspended';
  if (!MODE_ALLOWS[s.accessMode].includes(op)) {
    return s.accessMode === 'export_only' ? 'subscription-inactive' : s.accessMode === 'read_only' ? 'subscription-read-only' : 'subscription-restricted';
  }
  if (moduleKey === null) return null;
  const m = s.modules[moduleKey];
  if (m?.state === 'enabled') return null;
  if (m?.state === 'read_only' && (op === 'read' || op === 'export')) return null;
  return 'module-not-entitled';
}

export function hasEntitlement(s: EntitlementSnapshot, key: string): boolean {
  if (s.accessMode === 'none') return false;
  return key.includes(':') ? s.features.includes(key) : s.modules[key]?.state === 'enabled';
}

/* Effective limit: a number, null for unlimited, and 0 when the snapshot does not define it (fail closed) */
export const limitOf = (s: EntitlementSnapshot, key: string): number | null => (Object.hasOwn(s.limits, key) ? s.limits[key]! : 0);

/* Kill switch for PAX Intelligence (PR-11): needs the ai entitlement AND the released flag; default off */
export const aiEnabled = (s: EntitlementSnapshot) => hasEntitlement(s, 'ai') && s.flags.includes('ai.enabled');
