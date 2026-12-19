/* F-078: the organisation chart of a day */
import { describe, expect, it } from 'vitest';
import { orgChart, reportsToLoop, type ChartHolder, type ChartPosition } from '../src/org-chart';

const pos = (id: string, reportsToId: string | null, o: Partial<ChartPosition> = {}): ChartPosition => ({ id, code: id.toUpperCase(), title: `T-${id}`, reportsToId, headcount: 1, validFrom: '2026-01-01', validTo: null, projectId: 'p1', ...o });
const hold = (positionId: string, name: string, o: Partial<ChartHolder> = {}): ChartHolder => ({ positionId, employeeId: `e-${name}`, name, kind: 'primary', validFrom: '2026-01-01', validTo: null, state: 'approved', ...o });

describe('organisation chart (F-078)', () => {
  const P = [pos('pm', null), pos('site', 'pm'), pos('hse', 'pm'), pos('weld', 'site', { headcount: 3 }), pos('other', null, { projectId: 'p2' }), pos('old', 'pm', { validTo: '2026-06-30' })];
  const H = [hold('pm', 'Ali'), hold('site', 'Reza', { validTo: '2026-11-30' }), hold('site', 'Sara', { validFrom: '2026-12-01' }), hold('weld', 'W1'), hold('weld', 'W2'),
    hold('hse', 'Acting', { kind: 'acting' }), hold('weld', 'Draft', { state: 'draft' })];
  it('builds the tree of the day: holders in force, acting shown but not taking a seat, vacant seats, ended positions gone', () => {
    const c = orgChart(P, H, '2026-12-19', 'p1');
    expect(c.roots.map((r) => r.id)).toEqual(['pm']);
    const pm = c.roots[0]!;
    expect(pm.children.map((x) => x.id)).toEqual(['hse', 'site']);
    const site = pm.children.find((x) => x.id === 'site')!;
    expect(site.holders.map((h) => h.name)).toEqual(['Sara']);
    expect(site.children[0]!.vacant).toBe(1);
    expect(site.children[0]!.depth).toBe(2);
    const hse = pm.children.find((x) => x.id === 'hse')!;
    expect(hse.holders.map((h) => h.kind)).toEqual(['acting']);
    expect(hse.vacant).toBe(1);
    expect(c.totals).toEqual({ positions: 4, seats: 6, filled: 4, vacant: 2 });
  });
  it('another day shows who held it then; a position whose superior is not in the chart is a root', () => {
    expect(orgChart(P, H, '2026-11-15', 'p1').roots[0]!.children.find((x) => x.id === 'site')!.holders.map((h) => h.name)).toEqual(['Reza']);
    expect(orgChart(P, H, '2026-03-01', 'p1').roots[0]!.children.map((x) => x.id)).toEqual(['hse', 'old', 'site']);
    const only = orgChart([pos('a', 'x', { projectId: 'p1' }), pos('x', null, { projectId: 'p2' })], [], '2026-12-19', 'p1');
    expect(only.roots.map((r) => r.id)).toEqual(['a']);
    expect(orgChart(P, H, '2026-12-19').roots.map((r) => r.id)).toEqual(['other', 'pm']);
    /* more holders than seats (data from before the checks): filled never exceeds the seats */
    expect(orgChart([pos('a', null)], [hold('a', 'X'), hold('a', 'Y')], '2026-12-19').totals).toEqual({ positions: 1, seats: 1, filled: 1, vacant: 0 });
  });
  it('refuses a superior that would close a loop, and a loop already in the data does not hang the chart', () => {
    expect(reportsToLoop(P, 'pm', 'weld')).toBe(true);
    expect(reportsToLoop(P, 'site', 'site')).toBe(true);
    expect(reportsToLoop(P, 'weld', 'hse')).toBe(false);
    expect(reportsToLoop(P, 'pm', null)).toBe(false);
    const loop = [pos('a', 'b'), pos('b', 'a')];
    const c = orgChart(loop, [], '2026-12-19');
    expect(c.totals.positions).toBe(2);
    expect(c.roots.length + c.roots.reduce((s, r) => s + r.children.length, 0)).toBe(2);
  });
});
