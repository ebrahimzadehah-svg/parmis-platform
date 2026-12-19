import { describe, expect, test } from 'vitest';
import { dayNumber, estimateAccuracy, matchResource, plannedVsActual } from '../src';

const m = (o: Record<string, number>) => new Map(Object.entries(o).map(([k, v]) => [dayNumber(k), v]));

describe('planned versus actual people and machines (F-010)', () => {
  test('a report\'s role matches a resource by code, then by name, ignoring case and spaces', () => {
    const rs = [{ id: 'w', code: 'L-WELD', name: 'Welder' }, { id: 'h', code: 'L-HELP', name: 'Helper' }];
    expect(matchResource(rs, ' l-weld ')?.id).toBe('w');
    expect(matchResource(rs, 'helper')?.id).toBe('h');
    expect(matchResource(rs, 'Painter')).toBeNull();
  });
  test('per day and per week; no actual after the last reported day', () => {
    const p = m({ '2027-01-04': 5, '2027-01-05': 5, '2027-01-06': 5 });
    const a = m({ '2027-01-04': 4, '2027-01-05': 6 });
    expect(plannedVsActual(p, a, '2027-01-04', '2027-01-06', 'day', '2027-01-05')).toEqual([
      { from: '2027-01-04', to: '2027-01-04', planned: 5, actual: 4 }, { from: '2027-01-05', to: '2027-01-05', planned: 5, actual: 6 }, { from: '2027-01-06', to: '2027-01-06', planned: 5, actual: null }]);
    expect(plannedVsActual(p, a, '2027-01-04', '2027-01-10', 'week', '2027-01-05')).toEqual([{ from: '2027-01-04', to: '2027-01-10', planned: 15, actual: 10 }]);
  });
  test('estimate accuracy: actual ÷ planned to the last reported day; a role not in the plan is listed with no ratio', () => {
    const planned = new Map([['w', m({ '2027-01-04': 4, '2027-01-05': 4, '2027-01-06': 4 })]]);
    const actual = new Map([['Welder', m({ '2027-01-04': 5, '2027-01-05': 5 })], ['Painter', m({ '2027-01-05': 2 })]]);
    const rows = estimateAccuracy(planned, actual, (k) => (k === 'Welder' ? 'w' : null), '2027-01-04', '2027-01-05');
    expect(rows).toEqual([{ key: 'Welder', resourceId: 'w', planned: 8, actual: 10, ratio: 1.25 }, { key: 'Painter', resourceId: null, planned: 0, actual: 2, ratio: null }]);
  });
});
