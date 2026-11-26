import { describe, expect, it } from 'vitest';
import {
  accessModeOf, aiEnabled, checkAccess, diffSnapshots, hasEntitlement, limitOf, overlappingModules, resolveEntitlements,
  type ModuleInfo, type ResolverInput, type SubscriptionItemInput,
} from '../src/entitlements';

const now = new Date('2026-12-01T00:00:00Z');
const day = (n: number) => new Date(now.getTime() + n * 86_400_000);

const modules: ModuleInfo[] = [
  { key: 'platform', kind: 'platform', availability: 'ga', requires: [], sold: false },
  { key: 'company-core', kind: 'platform', availability: 'ga', requires: [], sold: false },
  { key: 'workflow', kind: 'shared-service', availability: 'ga', requires: [], sold: false },
  { key: 'ai', kind: 'shared-service', availability: 'coming-soon', requires: ['company-core'], sold: true },
  { key: 'finance', kind: 'business', availability: 'ga', requires: ['company-core'], sold: true },
  { key: 'procurement', kind: 'business', availability: 'ga', requires: ['company-core'], sold: true },
  { key: 'hse-quality', kind: 'business', availability: 'ga', requires: ['company-core'], sold: true },
  { key: 'equipment', kind: 'business', availability: 'coming-soon', requires: ['company-core'], sold: true },
  { key: 'payroll-x', kind: 'business', availability: 'ga', requires: ['finance'], sold: true },
];
const features = [
  { key: 'finance:multi-currency', availability: 'ga' as const },
  { key: 'ai:search', availability: 'coming-soon' as const },
  { key: 'risk:hazop', availability: 'ga' as const },
  { key: 'risk:lopa', availability: 'ga' as const },
  { key: 'risk:qra', availability: 'planned' as const },
];
modules.push({ key: 'risk', kind: 'business', availability: 'ga', requires: ['company-core'], sold: true });
modules.push({ key: 'inventory', kind: 'business', availability: 'planned', requires: ['company-core'], sold: true });
const item = (code: string, kind: SubscriptionItemInput['kind'], content: SubscriptionItemInput['content'], from = day(-30), to: Date | null = null, quantity = 1): SubscriptionItemInput =>
  ({ code, kind, content, quantity, effectiveFrom: from, effectiveTo: to });
const resolve = (over: Partial<ResolverInput> = {}) => resolveEntitlements({
  tenantStatus: 'active', subscriptionStatus: 'active', items: [], overrides: [], modules, features, enabledFlags: [], now, ...over,
});

describe('entitlement resolver', () => {
  it('always includes core and shared services, never sells them (S-1), and leaves ai out of the base (AM-05)', () => {
    const s = resolve();
    expect(Object.keys(s.modules).sort()).toEqual(['company-core', 'platform', 'workflow']);
    expect(s.modules.ai).toBeUndefined();
  });

  it('scenario 1: a single module', () => {
    const s = resolve({ items: [item('hse', 'module', { modules: ['hse-quality'] })] });
    expect(s.modules['hse-quality']).toEqual({ state: 'enabled', source: 'module:hse' });
    expect(checkAccess(s, 'finance', 'read')).toBe('module-not-entitled');
    expect(checkAccess(s, 'hse-quality', 'write')).toBeNull();
  });

  it('scenario 3: Full Suite includes every GA business module, not coming-soon ones', () => {
    const s = resolve({ items: [item('suite', 'bundle', { includesFutureModules: true })] });
    expect(s.modules.finance?.state).toBe('enabled');
    expect(s.modules.equipment).toBeUndefined();
    expect(s.features).toEqual(['finance:multi-currency', 'risk:hazop', 'risk:lopa']);
  });

  it('ignores items not yet effective or already ended, and keeps ended modules read-only then hidden (S-5)', () => {
    const s = resolve({ items: [
      item('fin', 'module', { modules: ['finance'] }, day(1)),
      item('prc', 'module', { modules: ['procurement'] }, day(-60), day(-10)),
      item('hse', 'module', { modules: ['hse-quality'] }, day(-400), day(-200)),
    ] });
    expect(s.modules.finance).toBeUndefined();
    expect(s.modules.procurement?.state).toBe('read_only');
    expect(s.modules['hse-quality']?.state).toBe('hidden');
    expect(checkAccess(s, 'procurement', 'read')).toBeNull();
    expect(checkAccess(s, 'procurement', 'write')).toBe('module-not-entitled');
    expect(checkAccess(s, 'hse-quality', 'read')).toBe('module-not-entitled');
  });

  it('blocks a module whose required dependency is missing', () => {
    const s = resolve({ items: [item('px', 'module', { modules: ['payroll-x'] })] });
    expect(s.modules['payroll-x']?.state).toBe('blocked_dependency');
    expect(hasEntitlement(s, 'payroll-x')).toBe(false);
  });

  it('features count only with their module enabled and when released', () => {
    const s1 = resolve({ items: [item('fx', 'addon', { features: ['finance:multi-currency', 'ai:search'] })] });
    expect(s1.features).toEqual([]);
    const s2 = resolve({ items: [item('fin', 'module', { modules: ['finance'] }), item('fx', 'addon', { features: ['finance:multi-currency'] })] });
    expect(s2.features).toEqual(['finance:multi-currency']);
  });

  it('limits: plans take the maximum, add-ons add per quantity, null means unlimited, missing means zero', () => {
    const s = resolve({ items: [
      item('starter', 'plan', { limits: { users_full: 10, storage_bytes: 100 } }),
      item('business', 'plan', { limits: { users_full: 25, active_projects: null } }),
      item('users10', 'addon', { limitIncrements: { users_full: 10 } }, day(-1), null, 2),
    ] });
    expect(s.limits).toEqual({ users_full: 45, storage_bytes: 100, active_projects: null });
    expect(s.limits.legal_entities).toBeUndefined();
    expect(limitOf(s, 'legal_entities')).toBe(0);
    expect(limitOf(s, 'active_projects')).toBeNull();
    expect(limitOf(s, 'users_full')).toBe(45);
  });

  it('owner overrides win and expire', () => {
    const s = resolve({
      items: [item('fin', 'module', { modules: ['finance'] }), item('p', 'plan', { limits: { users_full: 5 } })],
      overrides: [
        { kind: 'revoke', key: 'finance', expiresAt: null },
        { kind: 'grant', key: 'procurement', expiresAt: day(5) },
        { kind: 'grant', key: 'hse-quality', expiresAt: day(-1) },
        { kind: 'set_limit', key: 'users_full', value: 50, expiresAt: null },
        { kind: 'revoke', key: 'company-core', expiresAt: null },
      ],
    });
    expect(s.modules.finance).toBeUndefined();
    expect(s.modules.procurement?.source).toBe('override');
    expect(s.modules['hse-quality']).toBeUndefined();
    expect(s.limits.users_full).toBe(50);
    expect(s.modules['company-core']?.state).toBe('enabled');
  });

  it('a flag never opens a module that was not bought; AI needs entitlement and the released flag (PR-11)', () => {
    const s = resolve({ enabledFlags: ['ai.enabled', 'site.offline-mode'] });
    expect(s.flags).toContain('ai.enabled');
    expect(aiEnabled(s)).toBe(false);
    const noFlag = resolve({ items: [item('ai', 'addon', { modules: ['ai'] })] });
    expect(aiEnabled(noFlag)).toBe(false);
  });
});

describe('flexible subscriptions (ADR-029, section 28 scenarios at entitlement level)', () => {
  it('scenario 2: several modules bought one by one', () => {
    const s = resolve({ items: [item('fin', 'module', { modules: ['finance'] }), item('prc', 'module', { modules: ['procurement'] })] });
    expect(['finance', 'procurement'].map((k) => s.modules[k]?.state)).toEqual(['enabled', 'enabled']);
    expect(checkAccess(s, 'hse-quality', 'read')).toBe('module-not-entitled');
  });

  it('scenario 4: adding a module later changes only that module', () => {
    const before = resolve({ items: [item('fin', 'module', { modules: ['finance'] })] });
    const after = resolve({ items: [item('fin', 'module', { modules: ['finance'] }), item('hse', 'module', { modules: ['hse-quality'] }, day(-1))] });
    expect(diffSnapshots(before, after).modules).toEqual([{ key: 'hse-quality', from: null, to: 'enabled' }]);
  });

  it('scenario 5: ending one module keeps its data readable and leaves the others alone', () => {
    const s = resolve({ items: [item('fin', 'module', { modules: ['finance'] }), item('prc', 'module', { modules: ['procurement'] }, day(-60), day(-1))] });
    expect(s.modules.finance?.state).toBe('enabled');
    expect(s.modules.procurement?.state).toBe('read_only');
  });

  it('scenario 6: the end of the subscription leaves export only', () => {
    const s = resolve({ subscriptionStatus: 'cancelled', items: [item('fin', 'module', { modules: ['finance'] })] });
    expect(checkAccess(s, 'finance', 'write')).toBe('subscription-inactive');
    expect(checkAccess(s, 'finance', 'export')).toBeNull();
  });

  it('one specialist study sold alone: HAZOP without the other risk studies', () => {
    const s = resolve({ items: [item('hazop', 'module', { modules: ['risk'], features: ['risk:hazop'] })] });
    expect(hasEntitlement(s, 'risk:hazop')).toBe(true);
    expect(hasEntitlement(s, 'risk:lopa')).toBe(false);
  });

  it('<module>:* gives every released feature of the module, and later ones when released', () => {
    const s = resolve({ items: [item('ps', 'bundle', { modules: ['risk'], features: ['risk:*'] })] });
    expect(s.features).toEqual(['risk:hazop', 'risk:lopa']);
  });

  it('a planned module is never granted, whatever sells it', () => {
    const s = resolve({ items: [item('inv', 'module', { modules: ['inventory'] })], overrides: [{ kind: 'grant', key: 'inventory', expiresAt: null }] });
    expect(s.modules.inventory).toBeUndefined();
  });

  it('overlapping bundles give one access and are reported for billing', () => {
    const items = [item('epc', 'bundle', { modules: ['finance', 'procurement'] }), item('biz', 'bundle', { modules: ['finance'] }), item('old', 'bundle', { modules: ['procurement'] }, day(-60), day(-1))];
    const s = resolve({ items });
    expect(s.modules.finance).toEqual({ state: 'enabled', source: 'bundle:epc' });
    expect(overlappingModules(items, now)).toEqual({ finance: ['epc', 'biz'] });
  });

  it('a trial item is labelled as a trial', () => {
    const s = resolve({ items: [{ ...item('hse', 'module', { modules: ['hse-quality'] }, day(-1), day(13)), trial: true }] });
    expect(s.modules['hse-quality']?.source).toBe('trial:hse');
  });
});

describe('access mode (section 2-2)', () => {
  it('maps tenant and subscription status', () => {
    expect(accessModeOf('active', 'trialing')).toBe('full');
    expect(accessModeOf('active', 'past_due')).toBe('full');
    expect(accessModeOf('active', 'grace')).toBe('restricted');
    expect(accessModeOf('active', 'suspended')).toBe('read_only');
    expect(accessModeOf('active', 'cancelled')).toBe('export_only');
    expect(accessModeOf('active', null)).toBe('none');
    expect(accessModeOf('locked', 'active')).toBe('none');
    expect(accessModeOf('provisioning', 'active')).toBe('none');
    expect(accessModeOf('offboarding', 'cancelled')).toBe('export_only');
  });

  it('checks the operation against the mode', () => {
    const base = resolve({ items: [item('fin', 'module', { modules: ['finance'] })] });
    expect(checkAccess({ ...base, accessMode: 'restricted' }, 'finance', 'expand')).toBe('subscription-restricted');
    expect(checkAccess({ ...base, accessMode: 'restricted' }, 'finance', 'write')).toBeNull();
    expect(checkAccess({ ...base, accessMode: 'read_only' }, 'finance', 'write')).toBe('subscription-read-only');
    expect(checkAccess({ ...base, accessMode: 'export_only' }, 'finance', 'read')).toBe('subscription-inactive');
    expect(checkAccess({ ...base, accessMode: 'export_only' }, null, 'export')).toBeNull();
    expect(checkAccess({ ...base, accessMode: 'none' }, null, 'read')).toBe('tenant-suspended');
    expect(hasEntitlement({ ...base, accessMode: 'none' }, 'finance')).toBe(false);
  });
});
