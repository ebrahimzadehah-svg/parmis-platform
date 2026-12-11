import { describe, expect, it } from 'vitest';
import { repeatedQuantities, todaysActivities } from '../src/site';

describe('site S-3a: today\'s activities', () => {
  const acts = [
    { id: '1', code: 'A-130', name: 'Slab', start: '2026-06-10', finish: '2026-06-20', progress: 0, ready: false, blockedBy: ['A-120'] },
    { id: '2', code: 'A-120', name: 'Columns', start: '2026-06-08', finish: '2026-06-12', progress: 40, ready: true, blockedBy: [] },
    { id: '3', code: 'A-100', name: 'Footings', start: '2026-05-01', finish: '2026-05-20', progress: 100, ready: true, blockedBy: [] },
    { id: '4', code: 'A-200', name: 'Roof', start: '2026-07-30', finish: '2026-08-10', progress: 0, ready: true, blockedBy: [] },
    { id: '5', code: 'A-110', name: 'Walls', start: '2026-06-11', finish: '2026-06-15', progress: 0, ready: true, blockedBy: [] },
  ];
  it('shows the unfinished work of the coming week, the ready ones first, then by start; a finished or far one is left out', () => {
    expect(todaysActivities(acts, '2026-06-10').map((a) => a.code)).toEqual(['A-120', 'A-110', 'A-130']);
  });
  it('an activity without a planned start is kept (unscheduled work)', () => {
    expect(todaysActivities([{ id: 'x', code: 'X', name: 'x', start: null, finish: null, progress: 0 }], '2026-06-10')).toHaveLength(1);
  });
});

describe('site S-3a: a quantity repeated exactly', () => {
  it('flags a quantity equal to each of the last two reports; one different day, a zero or a lump sum is not flagged', () => {
    const recent = { w1: [12, 12], w2: [8, 9], w3: [5] };
    expect(repeatedQuantities([{ workItemId: 'w1', quantity: 12 }, { workItemId: 'w2', quantity: 8 }, { workItemId: 'w3', quantity: 5 }, { workItemId: 'w1', quantity: 12 }, { workItemId: null, quantity: 3 }], recent)).toEqual(['w1']);
    expect(repeatedQuantities([{ workItemId: 'w1', quantity: 0 }], { w1: [0, 0] })).toEqual([]);
  });
});
