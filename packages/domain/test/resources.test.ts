/* Resources, cost and levelling (PC-6; legacy rl2.js) */
import { describe, expect, it } from 'vitest';
import { activityCosts, calculateSchedule, costByDay, dailyDemand, levelResources, overStats, resourceSummary, workCalendar, type LoadInput, type ResourceDef, type ScheduleInput } from '../src/index';

const cal = { mode: 'all' as const, holidays: [] as string[] };
const R: ResourceDef[] = [
  { id: 'r1', code: 'L1', name: 'Mason', kind: 'labor', unit: 'person-day', unitPrice: 100, currency: 'EUR', capacity: 4 },
  { id: 'r2', code: 'M1', name: 'Concrete', kind: 'material', unit: 'm3', unitPrice: 80, currency: 'EUR', capacity: null },
  { id: 'r3', code: 'E1', name: 'Crane', kind: 'equipment', unit: 'machine-day', unitPrice: null, currency: 'EUR', capacity: 1 },
];
const load = (acts: LoadInput['activities'], overheads: LoadInput['overheads'] = []): LoadInput => ({ calendar: cal, projectStart: '2026-01-01', projectFinish: '2026-01-31', activities: acts, overheads });

describe('resource loading', () => {
  it('working calendar skips Fridays and holidays', () => {
    const c = workCalendar({ mode: 'fri', holidays: ['2026-01-05'] });
    const d = Math.round(Date.parse('2026-01-01T00:00:00Z') / 86_400_000); // Thursday
    expect(c.between(d, d + 6)).toBe(5); // Fri 2nd and Mon 5th off
    expect(c.addWork(d, 3)).toBe(d + 3); // Thu, Sat, Sun (Fri off)
  });

  it('labor is spread per working day over the internal duration, material evenly over the activity', () => {
    const L = load([
      { id: 'a', start: '2026-01-01', durationDays: 5, internalDays: 4, assignments: [{ resourceId: 'r1', unitsPerDay: 3 }, { resourceId: 'r2', quantity: 40 }] },
    ]);
    const lab = dailyDemand(L, (id) => id === 'r1');
    expect([...lab.values()]).toEqual([3, 3, 3, 3]);
    const mat = dailyDemand(L, (id) => id === 'r2');
    expect([...mat.values()]).toEqual([10, 10, 10, 10]);
    const sum = resourceSummary(L, R);
    expect(sum[0]).toMatchObject({ quantity: 12, cost: 1200 });
    expect(sum[1]).toMatchObject({ quantity: 40, cost: 3200 });
  });

  it('overhead adds a number per working day over its range; over-capacity days are counted', () => {
    const L = load([{ id: 'a', start: '2026-01-02', durationDays: 3, assignments: [{ resourceId: 'r1', unitsPerDay: 3 }] }], [{ resourceId: 'r1', unitsPerDay: 2, from: '2026-01-01', to: '2026-01-05' }]);
    const st = overStats(dailyDemand(L, (id) => id === 'r1'), 4);
    expect(st).toMatchObject({ days: 3, peak: 5, first: '2026-01-02', total: 3 * 3 + 2 * 5 });
  });

  it('activity costs by currency, unpriced resources counted apart; cost by day sums to the total', () => {
    const L = load([{ id: 'a', start: '2026-01-01', durationDays: 2, assignments: [{ resourceId: 'r1', unitsPerDay: 2 }, { resourceId: 'r3', unitsPerDay: 1 }] }]);
    expect(activityCosts(L, R).get('a')).toEqual({ byCurrency: { EUR: 400 }, unpriced: 1 });
    expect([...costByDay(L, R).get('EUR')!.values()].reduce((a, b) => a + b, 0)).toBe(400);
  });
});

describe('levelling within float', () => {
  /* A (5 d) and B (3 d) in parallel, both need 3 masons, capacity 4; C (10 d) sets the finish, so B has float */
  const sched: ScheduleInput = {
    start: '2026-01-01', calendar: cal,
    activities: [
      { id: 'A', name: 'A', parentId: null, durationDays: 5, predecessors: [] },
      { id: 'B', name: 'B', parentId: null, durationDays: 3, predecessors: [] },
      { id: 'C', name: 'C', parentId: null, durationDays: 10, predecessors: [] },
    ],
  };
  const extra = { assignments: { A: [{ resourceId: 'r1', unitsPerDay: 3 }], B: [{ resourceId: 'r1', unitsPerDay: 3 }] }, internalDays: {}, overheads: [] };

  it('delays the activity with float until the demand fits, without moving the finish', () => {
    const r = levelResources(sched, extra, [R[0]!])!;
    expect(r.perResource[0]!.before.days).toBe(3);
    expect(r.perResource[0]!.after.days).toBe(0);
    expect(r.finishAfter).toBe(r.finishBefore);
    expect(r.moves).toEqual([{ id: 'B', from: '2026-01-01', to: '2026-01-06', days: 5 }]);
  });

  it('does not move an activity beyond its float: the over-allocation stays and is reported', () => {
    const tight: ScheduleInput = { ...sched, activities: sched.activities.filter((a) => a.id !== 'C') };
    const r = levelResources(tight, extra, [R[0]!])!;
    const base = calculateSchedule(tight);
    expect(base.ok && r.finishAfter === base.projectFinish).toBe(true);
    expect(r.perResource[0]!.after.days).toBeGreaterThan(0);
    expect(r.moves.length).toBe(0);
  });

  it('with a data date, the remaining work is levelled against the forecast without moving the forecast finish', () => {
    const late: ScheduleInput = { ...sched, dataDate: '2026-01-03' };
    const r = levelResources(late, extra, [R[0]!])!;
    expect(r.finishAfter).toBe(r.finishBefore);
    expect(r.perResource[0]!.after.days).toBe(0);
    expect(r.moves.map((m) => m.id)).toEqual(['B']);
  });

  it('started activities and activities with a constraint stay where they are', () => {
    const started: ScheduleInput = { ...sched, dataDate: '2026-01-02', activities: sched.activities.map((a) => (a.id === 'B' ? { ...a, actualStart: '2026-01-01', progress: 0.3 } : a)) };
    expect(levelResources(started, extra, [R[0]!])!.moves.map((m) => m.id)).not.toContain('B');
  });
});
