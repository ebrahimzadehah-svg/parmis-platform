import { describe, expect, it } from 'vitest';
import {
  ACTION_CLASSES, MODULE_CATALOGUE, MODULE_IDS, assertAiChannelConsistency, moduleManifestSchema, tighten,
} from '../src';

const base = { id: 'finance', version: '0.1.0', kind: 'business', tablePrefix: 'fin_', entitlement: 'finance' } as const;

describe('module catalogue', () => {
  it('has unique table prefixes', () => {
    const prefixes = Object.values(MODULE_CATALOGUE).map((e) => e.prefix);
    expect(new Set(prefixes).size).toBe(prefixes.length);
  });
  it('lists the 24 business modules of CONVENTIONS section 1 (risk added by ADR-025, five reserved by ADR-029, five by ADR-043, quality by ADR-049)', () => {
    expect(MODULE_IDS.filter((id) => MODULE_CATALOGUE[id].kind === 'business')).toHaveLength(24);
  });
});

describe('module manifest schema', () => {
  it('accepts a minimal manifest and fills defaults, with an empty reserved AI section', () => {
    const m = moduleManifestSchema.parse(base);
    expect(m.dependsOn).toEqual({ required: [], optional: [] });
    expect(m.ai.tools).toEqual([]);
  });
  it('rejects ids outside the catalogue', () => {
    expect(moduleManifestSchema.safeParse({ ...base, id: 'payments' }).success).toBe(false);
  });
  it('rejects a prefix or kind that differs from the catalogue', () => {
    expect(moduleManifestSchema.safeParse({ ...base, tablePrefix: 'fn_' }).success).toBe(false);
    expect(moduleManifestSchema.safeParse({ ...base, kind: 'shared-service' }).success).toBe(false);
  });
  it('rejects permissions and events of another module', () => {
    expect(moduleManifestSchema.safeParse({ ...base, permissions: ['hr.payroll.finalize'] }).success).toBe(false);
    expect(moduleManifestSchema.safeParse({ ...base, events: { emits: ['site.report.approved'] } }).success).toBe(false);
  });
  it('requires an entitlement for business modules', () => {
    expect(moduleManifestSchema.safeParse({ ...base, entitlement: null }).success).toBe(false);
  });
  it('rejects self dependency and a module listed as both required and optional', () => {
    expect(moduleManifestSchema.safeParse({ ...base, dependsOn: { required: ['finance'] } }).success).toBe(false);
    expect(moduleManifestSchema.safeParse({ ...base, dependsOn: { required: ['company-core'], optional: ['company-core'] } }).success).toBe(false);
  });
  it('rejects unknown keys (strict)', () => {
    expect(moduleManifestSchema.safeParse({ ...base, routes: [] }).success).toBe(false);
  });
  it('accepts an AI tool only with a known action class and a permission the module declares', () => {
    const tool = { id: 'finance.voucher.list@1', actionClass: 'read', permission: 'finance.voucher.view', description: 'List vouchers' };
    expect(moduleManifestSchema.safeParse({ ...base, permissions: ['finance.voucher.view'], ai: { tools: [tool] } }).success).toBe(true);
    expect(moduleManifestSchema.safeParse({ ...base, ai: { tools: [tool] } }).success).toBe(false);
    expect(moduleManifestSchema.safeParse({ ...base, permissions: ['finance.voucher.view'], ai: { tools: [{ ...tool, actionClass: 'approve' }] } }).success).toBe(false);
    expect(moduleManifestSchema.safeParse({ ...base, permissions: ['finance.voucher.view'], ai: { tools: [{ ...tool, id: 'finance.voucher.list' }] } }).success).toBe(false);
  });
});

describe('AI action classes', () => {
  it('has the eight classes of AI_ACTION_POLICY in order', () => {
    expect(ACTION_CLASSES).toEqual(['read', 'analysis', 'draft', 'create', 'update', 'workflow', 'high-risk', 'prohibited']);
  });
  it('a policy can tighten but never loosen a declared class (F-10)', () => {
    expect(tighten('update', 'high-risk')).toBe('high-risk');
    expect(tighten('prohibited', 'read')).toBe('prohibited');
    expect(tighten('high-risk', 'draft')).toBe('high-risk');
  });
});

describe('request context', () => {
  it('allows aiInteractionId only on the ai channel', () => {
    expect(() => assertAiChannelConsistency({ kind: 'user', userId: 'u', channel: 'ui', aiInteractionId: 'x' })).toThrow();
    expect(() => assertAiChannelConsistency({ kind: 'user', userId: 'u', channel: 'ai', aiInteractionId: 'x' })).not.toThrow();
  });
});
