/* Look-ahead and PPC (PC-9) */
import { describe, expect, it } from 'vitest';
import { calculateSchedule, lookahead, ppc, type LookaheadActivity } from '../src/index';

describe('look-ahead', () => {
  const r = calculateSchedule({ start: '2026-01-01', calendar: { mode: 'all', holidays: [] }, dataDate: '2026-01-08', activities: [
    { id: 'A', name: 'A', parentId: null, durationDays: 10, predecessors: [], progress: 0.5, actualStart: '2026-01-01' },
    { id: 'B', name: 'B', parentId: null, durationDays: 3, predecessors: [{ id: 'A', type: 'FS', lagDays: 0 }] },
    { id: 'C', name: 'C', parentId: null, durationDays: 2, predecessors: [] },
    { id: 'D', name: 'D', parentId: null, durationDays: 2, predecessors: [{ id: 'B', type: 'FS', lagDays: 20 }] },
  ] });
  if (!r.ok) throw new Error('schedule');
  const acts: LookaheadActivity[] = r.activities.map((x) => ({ id: x.id, code: x.id, name: x.id, summary: x.summary, milestone: false, done: false, predecessors: x.id === 'B' ? ['A'] : x.id === 'D' ? ['B'] : [], result: x }));
  it('the work of the window, by week, with what blocks it', () => {
    const rows = lookahead(acts, '2026-01-08', 2);
    expect(rows.map((x) => x.id).sort()).toEqual(['A', 'B', 'C']);
    const b = rows.find((x) => x.id === 'B')!;
    expect(b.ready).toBe(false);
    expect(b.blockers).toEqual(['A']);
    expect(rows.find((x) => x.id === 'C')!.ready).toBe(true);
  });
});

describe('PPC', () => {
  it('done over committed for closed weeks, with the reasons for non-completion', () => {
    const r = ppc([
      { weekStart: '2026-01-03', closed: true, items: [{ activityId: 'A', done: true, reason: null }, { activityId: 'B', done: false, reason: 'materials' }] },
      { weekStart: '2026-01-10', closed: true, items: [{ activityId: 'C', done: true, reason: null }, { activityId: 'D', done: true, reason: null }, { activityId: 'E', done: false, reason: 'materials' }, { activityId: 'F', done: false, reason: 'weather' }] },
      { weekStart: '2026-01-17', closed: false, items: [{ activityId: 'G', done: null, reason: null }] },
    ]);
    expect(r.weeks.map((w) => w.ppc)).toEqual([0.5, 0.5]);
    expect(r.average).toBeCloseTo(3 / 6);
    expect(r.reasons).toEqual([{ reason: 'materials', count: 2 }, { reason: 'weather', count: 1 }]);
  });
});
