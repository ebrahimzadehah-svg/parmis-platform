import { describe, expect, it } from 'vitest';
import {
  compileAccess, covers, evaluate, filterMatches, scopeFilter, viewOf,
  type AssignmentInput, type EngineInput, type OrgModel, type OverrideInput, type Principal, type RecordScope, type Scope,
} from '../src/modules/company-core/application/authz-engine';

const now = new Date('2026-12-01T10:00:00Z');
const ago = (d: number) => new Date(now.getTime() - d * 86_400_000);
const later = (d: number) => new Date(now.getTime() + d * 86_400_000);

/* LE1: units N (north) > N1 (site office); LE2: unit S. Projects A (N1), B (S), C (N) */
const org: OrgModel = {
  unitParent: new Map([['N', null], ['N1', 'N'], ['S', null]]),
  unitLegalEntity: new Map([['N', 'LE1'], ['N1', 'LE1'], ['S', 'LE2']]),
  projects: new Map([['A', { orgUnitId: 'N1', legalEntityId: 'LE1' }], ['B', { orgUnitId: 'S', legalEntityId: 'LE2' }], ['C', { orgUnitId: 'N', legalEntityId: 'LE1' }]]),
};
const me: Principal = { membershipId: 'm1', userId: 'u1', personId: 'p1', businessPartnerId: 'bp1', projectIds: ['A'] };
const PERMS = new Set([
  'site.daily-report.view', 'site.daily-report.edit', 'site.daily-report.approve',
  'finance.voucher.view', 'finance.voucher.post', 'finance.voucher.create',
  'company-core.role.view', 'company-core.role.manage',
]);
const SENSITIVE = new Set(['site.daily-report.approve', 'finance.voucher.post']);
const roles = new Map([
  ['pm', [{ key: 'site.daily-report.approve', conditions: [] }, { key: 'site.daily-report.edit', conditions: [] }]],
  ['fin', [{ key: 'finance.voucher.post', conditions: [] }, { key: 'finance.voucher.create', conditions: [] }]],
  ['writer', [{ key: 'site.daily-report.edit', conditions: ['status-in:draft,returned', 'own'] }]],
]);
const assign = (roleId: string, scope: Scope, extra: Partial<AssignmentInput> = {}): AssignmentInput =>
  ({ roleId, scope, binding: 'fixed', validFrom: ago(10), validTo: null, revoked: false, ...extra });
const build = (assignments: AssignmentInput[], overrides: OverrideInput[] = [], extra: Partial<EngineInput> = {}) =>
  compileAccess({ principal: me, assignments, roles, overrides, activePermissions: PERMS, sensitive: SENSITIVE, now, ...extra });
const can = (a: ReturnType<typeof build>, key: string, r?: RecordScope) => evaluate(a, key, me, org, r).allowed;

describe('scenario 8: several roles, no widening of scope (P-3, umEff regression)', () => {
  const access = build([assign('pm', { type: 'project', id: 'A' }), assign('fin', { type: 'company', id: null })]);
  it('project-manager rights stay on project A; finance rights cover the company', () => {
    expect(can(access, 'site.daily-report.approve', { projectId: 'A' })).toBe(true);
    expect(can(access, 'site.daily-report.approve', { projectId: 'B' })).toBe(false);
    expect(evaluate(access, 'site.daily-report.approve', me, org, { projectId: 'B' }).reason).toBe('out-of-scope');
    expect(can(access, 'finance.voucher.post', { legalEntityId: 'LE2' })).toBe(true);
  });
  it('without a record: "may this user do it anywhere?"', () => {
    expect(can(access, 'site.daily-report.approve')).toBe(true);
    expect(can(access, 'company-core.role.manage')).toBe(false);
  });
});

describe('deny overrides and defaults', () => {
  it('a scoped deny wins over a company-wide role in its scope only (BL-060)', () => {
    const access = build([assign('fin', { type: 'company', id: null })], [{ key: 'finance.voucher.post', effect: 'deny', scope: { type: 'legal-entity', id: 'LE1' }, validFrom: ago(1), validTo: null, revoked: false }]);
    expect(can(access, 'finance.voucher.post', { legalEntityId: 'LE1' })).toBe(false);
    expect(can(access, 'finance.voucher.post', { projectId: 'A' })).toBe(false);
    expect(can(access, 'finance.voucher.post', { legalEntityId: 'LE2' })).toBe(true);
  });
  it('unknown permissions and permissions of inactive modules are denied (P-5, 4-2 step 2)', () => {
    const access = build([assign('fin', { type: 'company', id: null })], [], { activePermissions: new Set(['site.daily-report.view']) });
    expect(can(access, 'finance.voucher.post')).toBe(false);
    expect(can(access, 'no.such.permission')).toBe(false);
  });
});

describe('implied view and sensitive actions (P-6)', () => {
  it('edit implies view in the same scope and with the same conditions; a sensitive action implies nothing', () => {
    const access = build([assign('writer', { type: 'project', id: 'A' })]);
    expect(can(access, 'site.daily-report.view', { projectId: 'A', status: 'draft', ownerIds: ['m1'] })).toBe(true);
    expect(can(access, 'site.daily-report.view', { projectId: 'A', status: 'approved', ownerIds: ['m1'] })).toBe(false);
    expect(can(access, 'site.daily-report.view', { projectId: 'B', status: 'draft', ownerIds: ['m1'] })).toBe(false);
    const pm = build([assign('pm', { type: 'project', id: 'A' })]);
    expect(can(pm, 'site.daily-report.view', { projectId: 'A' })).toBe(true);
    const onlyApprove = compileAccess({ principal: me, assignments: [assign('x', { type: 'company', id: null })], roles: new Map([['x', [{ key: 'finance.voucher.post', conditions: [] }]]]), overrides: [], activePermissions: PERMS, sensitive: SENSITIVE, now });
    expect(can(onlyApprove, 'finance.voucher.view')).toBe(false);
    expect(viewOf('a.b.edit')).toBe('a.b.view');
  });
});

describe('conditions and bindings', () => {
  it('status-in and own conditions are checked against the record', () => {
    const access = build([assign('writer', { type: 'project', id: 'A' })]);
    expect(can(access, 'site.daily-report.edit', { projectId: 'A', status: 'draft', ownerIds: ['m1'] })).toBe(true);
    expect(evaluate(access, 'site.daily-report.edit', me, org, { projectId: 'A', status: 'approved', ownerIds: ['m1'] }).reason).toBe('condition-failed');
    expect(can(access, 'site.daily-report.edit', { projectId: 'A', status: 'draft', ownerIds: ['someone-else'] })).toBe(false);
  });
  it('member-of follows the project team', () => {
    const access = build([assign('pm', { type: 'project', id: null }, { binding: 'member-of' })]);
    expect(can(access, 'site.daily-report.approve', { projectId: 'A' })).toBe(true);
    expect(can(access, 'site.daily-report.approve', { projectId: 'C' })).toBe(false);
  });
  it('org-unit with descendants covers sub-units and their projects; legal entity covers its units and projects', () => {
    expect(covers({ type: 'org-unit', id: 'N', includeDescendants: true }, { projectId: 'A' }, org, me)).toBe(true);
    expect(covers({ type: 'org-unit', id: 'N', includeDescendants: false }, { projectId: 'A' }, org, me)).toBe(false);
    expect(covers({ type: 'legal-entity', id: 'LE1' }, { orgUnitId: 'N1' }, org, me)).toBe(true);
    expect(covers({ type: 'legal-entity', id: 'LE1' }, { projectId: 'B' }, org, me)).toBe(false);
  });
});

describe('temporary access (8-4) and revocation', () => {
  it('expires at evaluation time without a job; future grants do not apply yet; validUntil is the next boundary', () => {
    const access = build([
      assign('pm', { type: 'project', id: 'A' }, { validTo: ago(1) }),
      assign('fin', { type: 'company', id: null }, { validFrom: later(2) }),
      assign('writer', { type: 'project', id: 'A' }, { validTo: later(5) }),
      assign('fin', { type: 'project', id: 'B' }, { revoked: true }),
    ]);
    expect(can(access, 'site.daily-report.approve', { projectId: 'A' })).toBe(false);
    expect(can(access, 'finance.voucher.post', { projectId: 'B' })).toBe(false);
    expect(access.validUntil?.toISOString()).toBe(later(2).toISOString());
  });
});

/* ---------- T-06: random assignments; engine = naive reference = list filter ---------- */
function rng(seed: number) { return () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }; }

describe('T-06 property test against a naive reference', () => {
  const scopes: Scope[] = [
    { type: 'company', id: null }, { type: 'legal-entity', id: 'LE1' }, { type: 'legal-entity', id: 'LE2' },
    { type: 'org-unit', id: 'N', includeDescendants: true }, { type: 'org-unit', id: 'N', includeDescendants: false },
    { type: 'org-unit', id: 'S' }, { type: 'project', id: 'A' }, { type: 'project', id: 'B' }, { type: 'project', id: 'C' }, { type: 'own', id: null },
  ];
  const records: RecordScope[] = [
    { projectId: 'A' }, { projectId: 'B' }, { projectId: 'C' }, { orgUnitId: 'N1' }, { orgUnitId: 'S' }, { legalEntityId: 'LE1' },
    { legalEntityId: 'LE2' }, { ownerIds: ['m1'] }, { projectId: 'B', ownerIds: ['u1'] }, {},
  ];
  const key = 'finance.voucher.create';

  /* Reference: straight from the inputs, no compilation */
  const reference = (as: AssignmentInput[], os: OverrideInput[], r: RecordScope) => {
    const liveA = as.filter((a) => !a.revoked && a.validFrom <= now && (!a.validTo || now < a.validTo));
    const liveO = os.filter((o) => !o.revoked && o.validFrom <= now && (!o.validTo || now < o.validTo));
    const granted = liveA.some((a) => covers(a.scope, r, org, me)) || liveO.some((o) => o.effect === 'allow' && covers(o.scope, r, org, me));
    const denied = liveO.some((o) => o.effect === 'deny' && covers(o.scope, r, org, me));
    return granted && !denied;
  };

  it('agrees on 500 random cases', () => {
    const rand = rng(42); const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)]!;
    const oneRole = new Map([['r', [{ key, conditions: [] as string[] }]]]);
    for (let i = 0; i < 500; i++) {
      const as = Array.from({ length: 1 + Math.floor(rand() * 3) }, () => assign('r', pick(scopes), {
        validTo: rand() < 0.2 ? ago(1) : null, revoked: rand() < 0.1,
      }));
      const os: OverrideInput[] = Array.from({ length: Math.floor(rand() * 3) }, () => ({
        key, effect: rand() < 0.6 ? 'deny' : 'allow', scope: pick(scopes), validFrom: ago(1), validTo: rand() < 0.2 ? ago(0.5) : null, revoked: false,
      }));
      const access = compileAccess({ principal: me, assignments: as, roles: oneRole, overrides: os, activePermissions: new Set([key]), sensitive: new Set(), now });
      const filter = scopeFilter(access, key, org);
      for (const r of records) {
        const expected = reference(as, os, r);
        expect(evaluate(access, key, me, org, r).allowed, `case ${i} ${JSON.stringify(r)}`).toBe(expected);
        expect(filterMatches(filter, r, me), `filter case ${i} ${JSON.stringify(r)}`).toBe(expected);
      }
    }
  });
});

/* ADR-043: operational units (factory F1 under unit N with line F1a; plant P2 of LE2) and projects attached to them */
describe('operational units (ADR-043)', () => {
  const org2: OrgModel = {
    ...org,
    projects: new Map([...org.projects, ['D', { orgUnitId: null, legalEntityId: 'LE1', operationalUnitId: 'F1a' }], ['E', { orgUnitId: null, legalEntityId: 'LE2', operationalUnitId: 'P2' }]]),
    operationalUnits: new Map([['F1', { parentId: null, legalEntityId: 'LE1', orgUnitId: 'N' }], ['F1a', { parentId: 'F1', legalEntityId: 'LE1', orgUnitId: null }], ['P2', { parentId: null, legalEntityId: 'LE2', orgUnitId: null }]]),
  };
  const key = 'finance.voucher.create';
  const one = new Map([['r', [{ key, conditions: [] as string[] }]]]);
  const access = (scope: Scope) => compileAccess({ principal: me, assignments: [assign('r', scope)], roles: one, overrides: [], activePermissions: new Set([key]), sensitive: new Set(), now });
  it('a role on a factory covers its lines and the projects attached to them, nothing else', () => {
    const a = access({ type: 'operational-unit', id: 'F1', includeDescendants: true });
    expect(evaluate(a, key, me, org2, { operationalUnitId: 'F1a' }).allowed).toBe(true);
    expect(evaluate(a, key, me, org2, { projectId: 'D' }).allowed).toBe(true);
    expect(evaluate(a, key, me, org2, { operationalUnitId: 'P2' }).allowed).toBe(false);
    expect(evaluate(a, key, me, org2, { projectId: 'A' }).allowed).toBe(false);
    expect(evaluate(access({ type: 'operational-unit', id: 'F1', includeDescendants: false }), key, me, org2, { operationalUnitId: 'F1a' }).allowed).toBe(false);
  });
  it('the owning legal entity and the responsible org unit (inherited by sub-units) cover the units', () => {
    expect(evaluate(access({ type: 'legal-entity', id: 'LE2' }), key, me, org2, { operationalUnitId: 'P2' }).allowed).toBe(true);
    expect(evaluate(access({ type: 'org-unit', id: 'N', includeDescendants: true }), key, me, org2, { operationalUnitId: 'F1a' }).allowed).toBe(true);
    expect(evaluate(access({ type: 'org-unit', id: 'S' }), key, me, org2, { projectId: 'E' }).allowed).toBe(false);
  });
  it('the list filter agrees with the decision for every scope and record', () => {
    const scopes: Scope[] = [
      { type: 'company', id: null }, { type: 'legal-entity', id: 'LE1' }, { type: 'legal-entity', id: 'LE2' }, { type: 'org-unit', id: 'N', includeDescendants: true },
      { type: 'org-unit', id: 'N', includeDescendants: false }, { type: 'operational-unit', id: 'F1', includeDescendants: true }, { type: 'operational-unit', id: 'F1', includeDescendants: false },
      { type: 'operational-unit', id: 'F1a' }, { type: 'operational-unit', id: 'P2' }, { type: 'project', id: 'D' },
    ];
    const records: RecordScope[] = [{ operationalUnitId: 'F1' }, { operationalUnitId: 'F1a' }, { operationalUnitId: 'P2' }, { projectId: 'D' }, { projectId: 'E' }, { projectId: 'A' }, { legalEntityId: 'LE1' }, {}];
    for (const g of scopes) for (const d of [null, ...scopes]) {
      const a = compileAccess({ principal: me, assignments: [assign('r', g)], roles: one, activePermissions: new Set([key]), sensitive: new Set(), now,
        overrides: d ? [{ key, effect: 'deny', scope: d, validFrom: ago(1), validTo: null, revoked: false }] : [] });
      const f = scopeFilter(a, key, org2);
      for (const r of records) expect(filterMatches(f, r, me), `${JSON.stringify(g)} deny ${JSON.stringify(d)} ${JSON.stringify(r)}`).toBe(evaluate(a, key, me, org2, r).allowed);
    }
  });
});
