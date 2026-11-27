/* Change management (PC-8b; legacy chg.js) */
import { describe, expect, it } from 'vitest';
import { applyVariation, canMove, changeStats, variationBaseline, type BaselineEntry, type PlanActivity } from '../src/index';

describe('change flow and figures', () => {
  it('only the legacy transitions are allowed', () => {
    expect(canMove('trend', 'draft')).toBe(true);
    expect(canMove('draft', 'approved')).toBe(false);
    expect(canMove('submitted', 'approved')).toBe(true);
    expect(canMove('approved', 'implemented')).toBe(true);
    expect(canMove('implemented', 'draft')).toBe(false);
  });
  it('trend risk is impact × probability; open and approved totals', () => {
    const s = changeStats([
      { status: 'trend', probability: 50, est: { revenue: 0, cost: 1000, days: 10 }, approved: null },
      { status: 'submitted', probability: null, est: { revenue: 500, cost: 300, days: 5 }, approved: null },
      { status: 'implemented', probability: null, est: { revenue: 900, cost: 600, days: 7 }, approved: { revenue: 800, cost: 550, days: 6 } },
      { status: 'rejected', probability: null, est: { revenue: 1, cost: 1, days: 1 }, approved: null },
    ]);
    expect(s).toMatchObject({ trends: 1, trendCostRisk: 500, trendDaysRisk: 5, open: 1, openRevenue: 500, approvedRevenue: 800, approvedCost: 550, approvedDays: 6, rejected: 1 });
  });
});

const acts: PlanActivity[] = [
  { id: 'W', parentId: null, code: 'W', name: 'Works', durationDays: 0, milestone: false, predecessors: [] },
  { id: 'A', parentId: 'W', code: 'A', name: 'A', durationDays: 5, milestone: false, predecessors: [] },
  { id: 'B', parentId: 'W', code: 'B', name: 'B', durationDays: 5, milestone: false, predecessors: [{ id: 'A', type: 'FS', lagDays: 0 }] },
  { id: 'M', parentId: null, code: 'M', name: 'Handover', durationDays: 0, milestone: true, predecessors: [{ id: 'B', type: 'FS', lagDays: 0 }] },
];
describe('the schedule part of a change', () => {
  it('a new activity after the affected one, its successors also wait for it', () => {
    const r = applyVariation({ activities: acts, days: 10, mode: 'new', affected: ['A'], newActivity: { id: 'N', code: 'VO-1', name: 'Change' } });
    expect(r.map((a) => a.id)).toEqual(['W', 'A', 'N', 'B', 'M']);
    expect(r.find((a) => a.id === 'N')).toMatchObject({ parentId: 'W', durationDays: 10, predecessors: [{ id: 'A', type: 'FS', lagDays: 0 }] });
    expect(r.find((a) => a.id === 'B')!.predecessors.map((p) => p.id)).toEqual(['A', 'N']);
  });
  it('lengthening the affected activities', () => {
    const r = applyVariation({ activities: acts, days: 3, mode: 'extend', affected: ['B'], newActivity: { id: 'N', code: 'x', name: 'x' } });
    expect(r.find((a) => a.id === 'B')!.durationDays).toBe(8);
    expect(r).toHaveLength(4);
  });
  it('the variation baseline moves only what comes after the point of the change', () => {
    const cur: BaselineEntry[] = [
      { id: 'W', code: 'W', name: 'W', start: '2026-01-01', finish: '2026-01-10', duration: 10, milestone: false, summary: true, parentId: null },
      { id: 'A', code: 'A', name: 'A', start: '2026-01-01', finish: '2026-01-05', duration: 5, milestone: false, summary: false, parentId: 'W' },
      { id: 'B', code: 'B', name: 'B', start: '2026-01-06', finish: '2026-01-10', duration: 5, milestone: false, summary: false, parentId: 'W' },
      { id: 'M', code: 'M', name: 'M', start: '2026-01-10', finish: '2026-01-10', duration: 0, milestone: true, summary: false, parentId: null },
    ];
    const r = variationBaseline(cur, { days: 10, mode: 'new', affected: ['A'], added: { id: 'N', code: 'VO-1', name: 'Change', parentId: 'W' } });
    const by = (id: string) => r.find((b) => b.id === id)!;
    expect(by('A').finish).toBe('2026-01-05');
    expect(by('N')).toMatchObject({ start: '2026-01-06', finish: '2026-01-15' });
    expect(by('B')).toMatchObject({ start: '2026-01-16', finish: '2026-01-20' });
    expect(by('M').finish).toBe('2026-01-20');
    expect(by('W')).toMatchObject({ start: '2026-01-01', finish: '2026-01-20' });
  });
});
