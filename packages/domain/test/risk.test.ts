import { describe, expect, test } from 'vitest';
import { calculateSchedule, DEFAULT_SIMULATION, percentile, riskEmv, riskImpact, riskLevel, riskMatrix, riskScore, riskSummary, seededRandom, simulateRisk, simulationNet, triangular, type RiskEntry, type ScheduleInput } from '../src';

const chain = (n: number, d = 10): ScheduleInput => ({
  start: '2026-01-05', calendar: { mode: 'all', holidays: [] },
  activities: [{ id: 'g', name: 'G', parentId: null, durationDays: 0, predecessors: [] },
    ...Array.from({ length: n }, (_, k) => ({ id: `a${k}`, name: `A${k}`, parentId: 'g', durationDays: d, predecessors: k ? [{ id: `a${k - 1}`, type: 'FS' as const, lagDays: 0 }] : [] }))],
});

describe('qualitative assessment (F-012)', () => {
  test('score is probability × impact; the bands are 1–4, 5–9, 10–14, 15–25', () => {
    expect(riskScore(3, 4)).toBe(12);
    expect([1, 4, 5, 9, 10, 14, 15, 25].map(riskLevel)).toEqual(['low', 'low', 'medium', 'medium', 'high', 'high', 'critical', 'critical']);
    expect(riskScore(9, 0)).toBe(5); /* clamped to the scale */
  });
  test('the impact is the largest of schedule, cost and other', () => {
    expect(riskImpact({ probability: 2, impactSchedule: 2, impactCost: 4, impactOther: null })).toBe(4);
    expect(riskImpact({ probability: 2, impactSchedule: null, impactCost: null, impactOther: null })).toBe(1);
    expect(riskImpact({ probability: 2, impactSchedule: 1, impactCost: 2, impactOther: 5 })).toBe(5);
  });
  test('the matrix puts probability 5 in the top row and impact 5 in the last column', () => {
    const m = riskMatrix([{ id: 'r1', probability: 5, impactSchedule: 5, impactCost: null, impactOther: null }, { id: 'r2', probability: 1, impactSchedule: 1, impactCost: 2, impactOther: null }]);
    expect(m[0]![4]).toEqual(['r1']);
    expect(m[4]![1]).toEqual(['r2']);
  });
  test('EMV: chance × mean cost; an opportunity is negative; summary counts only open and monitored risks', () => {
    const r = (over: Partial<RiskEntry>): RiskEntry => ({ id: 'x', kind: 'threat', status: 'open', probability: 4, impactSchedule: 4, impactCost: null, impactOther: null, chance: 50, days: { min: 5, ml: 10, max: 15 }, cost: { min: 100, ml: 200, max: 300 }, activityIds: [], residual: null, ...over });
    expect(riskEmv(r({}))).toBe(100);
    expect(riskEmv(r({ kind: 'opportunity' }))).toBe(-100);
    const s = riskSummary([r({}), r({ kind: 'opportunity', probability: 1, impactSchedule: 1 }), { ...r({ status: 'closed' }) }, { ...r({}), actionDue: '2026-01-01' }], '2026-02-01');
    expect(s).toMatchObject({ total: 4, active: 3, threatsEmv: 200, opportunitiesEmv: -100, expectedDays: 5, overdueActions: 1 });
    expect(s.byLevel).toEqual({ low: 1, medium: 0, high: 0, critical: 2 }); /* 4 × 4 = 16 */
  });
});

describe('Monte Carlo (F-012)', () => {
  test('the generator is repeatable and uniform enough', () => {
    const a = seededRandom(7), b = seededRandom(7);
    const xs = Array.from({ length: 10000 }, () => a());
    expect(xs.slice(0, 5)).toEqual(Array.from({ length: 5 }, () => b()));
    expect(Math.abs(xs.reduce((n, v) => n + v, 0) / xs.length - 0.5)).toBeLessThan(0.01);
  });
  test('the triangular inverse returns min, mode and max at 0, f and 1', () => {
    const t = { min: 10, ml: 20, max: 40 };
    expect(triangular(0, t)).toBe(10);
    expect(triangular(1 / 3, t)).toBeCloseTo(20);
    expect(triangular(1, t)).toBe(40);
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 80)).toBe(8);
  });
  test('the simulation net with planned durations finishes on the schedule\'s finish, also with progress', () => {
    const s: ScheduleInput = { ...chain(5), dataDate: '2026-01-20', activities: chain(5).activities.map((a) => (a.id === 'a0' ? { ...a, progress: 1, actualStart: '2026-01-05', actualFinish: '2026-01-16' } : a.id === 'a1' ? { ...a, progress: 0.3, actualStart: '2026-01-17' } : a)) };
    const r = calculateSchedule(s); if (!r.ok) throw new Error('invalid');
    const net = simulationNet(s)!;
    expect(net.finish).toBe(r.totals.forecastFinish);
    expect(net.done).toEqual([false, true, false, false, false, false]);
  });
  test('no spread and no risk: every percentile is the deterministic finish; the whole chain is critical', () => {
    const r = simulateRisk(chain(4), [], { ...DEFAULT_SIMULATION, iterations: 200, durationMinPct: 100, durationMaxPct: 100 })!;
    expect(r.finish.p10).toBe(r.deterministic.finish);
    expect(r.finish.p90).toBe(r.deterministic.finish);
    expect(r.onTime.probability).toBe(1);
    expect(r.criticality.map((c) => c.index)).toEqual([1, 1, 1, 1]);
  });
  test('a certain threat of 10 days on an activity of the chain moves every outcome by 10 days', () => {
    const base = simulateRisk(chain(4), [], { ...DEFAULT_SIMULATION, iterations: 200, durationMinPct: 100, durationMaxPct: 100 })!;
    const r = simulateRisk(chain(4), [{ id: 'r1', kind: 'threat', chance: 100, days: { min: 10, ml: 10, max: 10 }, cost: null, activityIds: ['a2'] }], { ...DEFAULT_SIMULATION, iterations: 200, durationMinPct: 100, durationMaxPct: 100 })!;
    expect(Date.parse(r.finish.p50) - Date.parse(base.finish.p50)).toBe(10 * 86_400_000);
    expect(r.onTime.probability).toBe(0);
  });
  test('a 50 % risk on a parallel branch with float only moves the finish when it uses up the float', () => {
    const s: ScheduleInput = { start: '2026-01-05', calendar: { mode: 'all', holidays: [] }, activities: [
      { id: 'a', name: 'A', parentId: null, durationDays: 20, predecessors: [] },
      { id: 'b', name: 'B', parentId: null, durationDays: 5, predecessors: [] },
      { id: 'm', name: 'End', parentId: null, durationDays: 0, milestone: true, predecessors: [{ id: 'a', type: 'FS', lagDays: 0 }, { id: 'b', type: 'FS', lagDays: 0 }] }] };
    const flat = { ...DEFAULT_SIMULATION, iterations: 1000, durationMinPct: 100, durationMaxPct: 100 };
    const small = simulateRisk(s, [{ id: 'r', kind: 'threat', chance: 50, days: { min: 10, ml: 10, max: 10 }, cost: null, activityIds: ['b'] }], flat)!;
    expect(small.finish.p90).toBe(small.deterministic.finish);
    const big = simulateRisk(s, [{ id: 'r', kind: 'threat', chance: 50, days: { min: 25, ml: 25, max: 25 }, cost: null, activityIds: ['b'] }], flat)!;
    expect(big.finish.p10).toBe(big.deterministic.finish);
    expect(Date.parse(big.finish.p90) - Date.parse(big.deterministic.finish)).toBe(10 * 86_400_000);
    expect(big.onTime.probability).toBeGreaterThan(0.45);
    expect(big.onTime.probability).toBeLessThan(0.55);
    expect(big.drivers[0]).toMatchObject({ riskId: 'r', days: 10 });
  });
  test('cost: base × factor + risk cost + cost per day of delay; P80 above P50; repeatable from the seed', () => {
    const set = { ...DEFAULT_SIMULATION, iterations: 2000, costBase: 1000, costMinPct: 100, costMaxPct: 100, costPerDay: 10, durationMinPct: 100, durationMaxPct: 100 };
    const risks = [{ id: 'r', kind: 'threat' as const, chance: 100, days: { min: 5, ml: 5, max: 5 }, cost: { min: 200, ml: 200, max: 200 }, activityIds: [] }];
    const r = simulateRisk(chain(2), risks, set)!;
    expect(r.cost!.p50).toBe(1000 + 200 + 50);
    const spread = simulateRisk(chain(6), [], { ...set, costMinPct: 90, costMaxPct: 130, durationMaxPct: 140 })!;
    expect(spread.cost!.p80).toBeGreaterThan(spread.cost!.p50);
    expect(spread.finish.p80 >= spread.finish.p50).toBe(true);
    expect(simulateRisk(chain(6), [], { ...set, costMinPct: 90, costMaxPct: 130, durationMaxPct: 140 })).toEqual(spread);
  });
  test('an opportunity shortens; a risk with no linked activity delays the finish itself', () => {
    const flat = { ...DEFAULT_SIMULATION, iterations: 100, durationMinPct: 100, durationMaxPct: 100 };
    const o = simulateRisk(chain(3), [{ id: 'o', kind: 'opportunity', chance: 100, days: { min: 4, ml: 4, max: 4 }, cost: null, activityIds: ['a1'] }], flat)!;
    expect(Date.parse(o.deterministic.finish) - Date.parse(o.finish.p50)).toBe(4 * 86_400_000);
    const t = simulateRisk(chain(3), [{ id: 't', kind: 'threat', chance: 100, days: { min: 7, ml: 7, max: 7 }, cost: null, activityIds: [] }], flat)!;
    expect(Date.parse(t.finish.p50) - Date.parse(t.deterministic.finish)).toBe(7 * 86_400_000);
  });
  test('an invalid schedule gives no simulation', () => {
    const s = chain(2); s.activities[1]!.predecessors = [{ id: 'a1', type: 'FS', lagDays: 0 }];
    s.activities[2]!.predecessors = [{ id: 'a0', type: 'FS', lagDays: 0 }];
    expect(simulateRisk(s, [], DEFAULT_SIMULATION)).toBeNull();
  });
  test('speed: 1000 iterations of a 320-activity schedule stay within a few seconds', () => {
    const acts: ScheduleInput['activities'] = [];
    for (let g = 0; g < 20; g++) { acts.push({ id: `g${g}`, name: 'g', parentId: null, durationDays: 0, predecessors: [] });
      for (let k = 0; k < 15; k++) acts.push({ id: `a${g}-${k}`, name: 'a', parentId: `g${g}`, durationDays: 5 + ((g * 7 + k * 3) % 20), predecessors: k ? [{ id: `a${g}-${k - 1}`, type: 'FS', lagDays: 0 }] : g ? [{ id: `a${g - 1}-3`, type: 'SS', lagDays: 2 }] : [] }); }
    const t0 = performance.now();
    const r = simulateRisk({ start: '2026-01-03', calendar: { mode: 'fri', holidays: [] }, activities: acts }, [], DEFAULT_SIMULATION)!;
    expect(performance.now() - t0).toBeLessThan(4000);
    expect(r.finish.p80 >= r.finish.p50).toBe(true);
  }, 10_000);
});
