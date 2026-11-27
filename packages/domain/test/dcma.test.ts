/* DCMA 14-point assessment (PC-8; legacy dcmaCalc) */
import { describe, expect, it } from 'vitest';
import { calculateSchedule, dcma, type ScheduleInput } from '../src/index';

const base: ScheduleInput = {
  start: '2026-01-01', calendar: { mode: 'all', holidays: [] },
  activities: [
    { id: 'S', name: 'Start', parentId: null, durationDays: 0, milestone: true, milestoneKind: 'start', predecessors: [] },
    { id: 'A', name: 'A', parentId: null, durationDays: 10, predecessors: [{ id: 'S', type: 'FS', lagDays: 0 }] },
    { id: 'B', name: 'B', parentId: null, durationDays: 5, predecessors: [{ id: 'A', type: 'SS', lagDays: 2 }] },
    { id: 'C', name: 'C', parentId: null, durationDays: 60, predecessors: [{ id: 'S', type: 'FS', lagDays: 0 }] },
    { id: 'D', name: 'Dangling', parentId: null, durationDays: 3, predecessors: [], constraint: { type: 'MS', date: '2026-01-05' } },
    { id: 'F', name: 'Finish', parentId: null, durationDays: 0, milestone: true, predecessors: [{ id: 'B', type: 'FS', lagDays: 0 }, { id: 'C', type: 'FS', lagDays: 0 }] },
  ],
};
const by = (r: ReturnType<typeof dcma>, k: string) => r.find((x) => x.key === k)!;

describe('DCMA 14 points', () => {
  it('finds missing logic, lags, non-FS links, hard constraints, high duration and high float', () => {
    const c = calculateSchedule(base); const r = dcma(base, c);
    expect(r).toHaveLength(14);
    expect(by(r, 'logic').activities).toEqual(['D']);
    expect(by(r, 'logic').pass).toBe(false);
    expect(by(r, 'leads').pass).toBe(true);
    expect(by(r, 'lags').value).toBeCloseTo(1 / 5);
    expect(by(r, 'relTypes').activities).toEqual(['B']);
    expect(by(r, 'hardConstraints').activities).toEqual(['D']);
    expect(by(r, 'highDuration').activities).toEqual(['C']);
    expect(by(r, 'highFloat').activities).toEqual(expect.arrayContaining(['A', 'B']));
    expect(by(r, 'criticalPath').pass).toBe(true);
    expect(by(r, 'invalidDates').pass).toBeNull(); // no data date
    expect(by(r, 'cpli').pass).toBeNull(); // no baseline
  });

  it('missed activities, BEI and CPLI against the baseline at the data date', () => {
    const plan = calculateSchedule(base); if (!plan.ok) throw new Error('plan');
    const baseline = Object.fromEntries(plan.activities.map((a) => [a.id, { start: a.earlyStart, finish: a.earlyFinish }]));
    const prog: ScheduleInput = { ...base, dataDate: '2026-01-20', baseline, activities: base.activities.map((a) => (a.id === 'A' ? { ...a, progress: 1, actualStart: '2026-01-01', actualFinish: '2026-01-12' } : a.id === 'B' ? { ...a, progress: 0.4, actualStart: '2026-01-03' } : a)) };
    const c = calculateSchedule(prog); const r = dcma(prog, c, { assignments: { C: [{ resourceId: 'x', unitsPerDay: 1 }] } });
    expect(by(r, 'missed').activities).toEqual(expect.arrayContaining(['B', 'D']));
    expect(by(r, 'bei').value).toBeCloseTo(1 / 3); // A finished; A, B and D were due
    expect(by(r, 'cpli').value).not.toBeNull();
    expect(by(r, 'resources').pass).toBeNull(); // information only
    expect(by(r, 'resources').activities).toEqual(expect.arrayContaining(['B', 'D']));
  });

  it('an actual date after the data date is invalid', () => {
    const bad: ScheduleInput = { ...base, dataDate: '2026-01-05', activities: base.activities.map((a) => (a.id === 'A' ? { ...a, progress: 0.2, actualStart: '2026-01-07' } : a)) };
    const r = dcma(bad, calculateSchedule(bad));
    expect(by(r, 'invalidDates').activities).toEqual(['A']);
  });
});
