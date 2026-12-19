import { describe, expect, test } from 'vitest';
import { checkStageTable, DEFAULT_STAGE_TABLES, DEFAULT_WEIGHT_SET, physicalWeights, stagePercent, stageTableAt, type StageTable, type WeightActivity } from '../src';

const A = (id: string, parentId: string | null, over: Partial<WeightActivity> = {}): WeightActivity => ({ id, parentId, name: id.toUpperCase(), phase: null, milestone: false, durationDays: 10, cost: null, responsible: null, ...over });
/* two units (U1, U2) at level 1; sections on the activities */
const plant = [
  A('u1', null), A('e1', 'u1', { phase: 'E', durationDays: 20 }), A('p1', 'u1', { phase: 'P', durationDays: 30 }), A('c1', 'u1', { phase: 'C', durationDays: 10 }), A('c2', 'u1', { phase: 'C', durationDays: 30 }),
  A('u2', null), A('c3', 'u2', { phase: 'C', durationDays: 40 }), A('m', 'u2', { phase: 'C', milestone: true, durationDays: 0 }),
];
const sum = (w: Record<string, number>) => Object.values(w).reduce((n, v) => n + v, 0);

describe('three-level physical weights (F-006)', () => {
  test('the default 5/10/50/35 is shared by the sections present (G has nothing): E 10/95, P 50/95, C 35/95', () => {
    const r = physicalWeights(plant, DEFAULT_WEIGHT_SET);
    expect(sum(r.weights)).toBeCloseTo(1, 10);
    expect(r.weights.e1).toBeCloseTo(10 / 95);
    expect(r.weights.p1).toBeCloseTo(50 / 95);
    /* C: units by planned days U1 40 / U2 40 → half each; inside U1 by days 10/30 */
    expect(r.weights.c1).toBeCloseTo((35 / 95) * 0.5 * 0.25);
    expect(r.weights.c2).toBeCloseTo((35 / 95) * 0.5 * 0.75);
    expect(r.weights.c3).toBeCloseTo((35 / 95) * 0.5);
    expect(r.weights.m).toBeUndefined();
    expect(r.phases.find((p) => p.phase === 'G')!.weight).toBe(0);
    expect(r.issues).toEqual([]);
  });
  test('equal shares and manual unit shares', () => {
    const eq = physicalWeights(plant, { ...DEFAULT_WEIGHT_SET, activityMethod: 'equal', unitMethod: 'equal' });
    expect(eq.weights.c1).toBeCloseTo(eq.weights.c2!);
    const man = physicalWeights(plant, { ...DEFAULT_WEIGHT_SET, unitMethod: 'manual', unitManual: { 'C:u1': 3, 'C:u2': 1 } });
    expect(man.weights.c3).toBeCloseTo((35 / 95) * 0.25);
    const miss = physicalWeights(plant, { ...DEFAULT_WEIGHT_SET, unitMethod: 'manual', unitManual: { 'C:u1': 3 } });
    expect(miss.issues).toContain('manual-missing');
    expect(miss.weights.c3).toBeUndefined();
  });
  test('cost shares; out of scope and done by others weigh nothing; a section inherited from the summary', () => {
    const acts = [A('u', null, { phase: 'C' }), A('a', 'u', { cost: 300 }), A('b', 'u', { cost: 100 }), A('c', 'u', { cost: 999, responsible: 'employer' }), A('e', null, { phase: 'E' })];
    const r = physicalWeights(acts, { ...DEFAULT_WEIGHT_SET, activityMethod: 'cost' }, ['C', 'P']);
    expect(r.weights).toEqual({ a: 0.75, b: 0.25 });
    expect(r.byOthers).toEqual(['c']);
    expect(r.outOfScope).toEqual(['e']);
  });
  test('the units at level 2 under section summaries', () => {
    const acts = [A('C', null, { phase: 'C' }), A('u1', 'C'), A('x', 'u1', { durationDays: 10 }), A('u2', 'C'), A('y', 'u2', { durationDays: 10 }), A('z', 'u2', { durationDays: 30 })];
    const r = physicalWeights(acts, { ...DEFAULT_WEIGHT_SET, unitLevel: 2, unitMethod: 'equal' });
    expect(r.weights.x).toBeCloseTo(0.5);
    expect(r.weights.z).toBeCloseTo(0.375);
    expect(r.phases.find((p) => p.phase === 'C')!.units.map((u) => u.name)).toEqual(['U1', 'U2']);
  });
  test('issues: sections not adding to 100, activities with no section', () => {
    const r = physicalWeights([A('a', null, { phase: null }), A('b', null, { phase: 'C' })], { ...DEFAULT_WEIGHT_SET, phaseWeights: { G: 5, E: 10, P: 50, C: 30 } });
    expect(r.issues).toEqual(expect.arrayContaining(['no-phase', 'phases-sum']));
    expect(r.noPhase).toEqual(['a']);
    expect(r.weights).toEqual({ b: 1 });
  });
});

describe('versioned stage percentages (F-006)', () => {
  const v1: StageTable = { kind: 'procurement', version: 1, effectiveFrom: '2026-01-01', stages: DEFAULT_STAGE_TABLES.procurement };
  const v2: StageTable = { kind: 'procurement', version: 2, effectiveFrom: '2026-06-01', stages: DEFAULT_STAGE_TABLES.procurement.map((s) => (s.key === 'po' ? { ...s, pct: 30 } : s)) };
  test('the default tables are valid; a broken table says why', () => {
    for (const s of Object.values(DEFAULT_STAGE_TABLES)) expect(checkStageTable(s)).toEqual([]);
    expect(checkStageTable([{ key: 'a', name: 'A', pct: 50 }, { key: 'a', name: 'B', pct: 40 }])).toEqual(expect.arrayContaining(['duplicate-key', 'not-increasing', 'last-not-100']));
    expect(checkStageTable([])).toContain('empty');
  });
  test('a stage reached is measured by the version in force on its date; earlier dates keep the earlier version', () => {
    expect(stagePercent([v1, v2], 'procurement', 'po', '2026-03-01')).toEqual({ pct: 25, version: 1 });
    expect(stagePercent([v1, v2], 'procurement', 'po', '2026-06-01')).toEqual({ pct: 30, version: 2 });
    expect(stageTableAt([v1, v2], 'procurement', '2025-12-01')!.version).toBe(1);
    expect(stagePercent([v1], 'permit', 'granted', '2026-03-01')).toBeNull();
    expect(stagePercent([v1], 'procurement', 'nope', '2026-03-01')).toBeNull();
  });
});
