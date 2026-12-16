import { describe, expect, it } from 'vitest';
import { drawingsVerdict, holdPointsVerdict, predecessorsVerdict, scopeCellKey, mustSuspend, packagePlans, productivity, packageReadiness, releaseIssue, scopeClashes, splitBlocked, unreasonableDay, type WfConstraint, type ScopeCell } from '../src/work-fronts';

const cable = (n: number): ScopeCell => ({ workItemId: 'wi-cable', componentId: 'pull', key: `C${n}` });

describe('work fronts WF-1 (WORK-FRONTS.md)', () => {
  it('E3: a cell held by another released package clashes; its own cells do not', () => {
    const held = [{ packageId: 'P1', cell: cable(1) }, { packageId: 'P1', cell: cable(2) }, { packageId: 'P2', cell: cable(3) }];
    expect(scopeClashes([cable(2), cable(4)], held, 'P2').map((x) => x.packageId)).toEqual(['P1']);
    expect(scopeClashes([cable(3)], held, 'P2')).toEqual([]);
  });

  it('readiness: each constraint due by its lead before the start; late when red past it', () => {
    const cs: WfConstraint[] = [{ id: 'd', kind: 'drawings', mandatory: true, green: false }, { id: 'p', kind: 'permit', mandatory: true, green: true }];
    const r = packageReadiness(cs, '2026-12-28', '2026-12-15');
    expect(r.rows.find((x) => x.id === 'd')!.due).toBe('2026-12-14');
    expect(r.late.map((x) => x.id)).toEqual(['d']);
    expect(r.ready).toBe(false);
  });

  it('release (decision 1, UW-02): blocked with a red mandatory constraint; at risk only with a reason and a second person', () => {
    const red: WfConstraint[] = [{ id: 's', kind: 'predecessor', mandatory: true, green: false }];
    expect(releaseIssue({ constraints: red, actor: 'u1' })).toBe('blocked');
    expect(releaseIssue({ constraints: red, atRisk: { reason: 'short', approver: 'u2' }, actor: 'u1' })).toBe('reason');
    expect(releaseIssue({ constraints: red, atRisk: { reason: 'Tray finished tomorrow morning on route 3', approver: 'u1' }, actor: 'u1' })).toBe('second-person');
    expect(releaseIssue({ constraints: red, atRisk: { reason: 'Tray finished tomorrow morning on route 3', approver: 'u2' }, actor: 'u1' })).toBeNull();
    expect(releaseIssue({ constraints: [{ id: 'o', kind: 'other', mandatory: false, green: false }], actor: 'u1' })).toBeNull();
  });

  it('E4: a released package suspends when a mandatory constraint turns red', () => {
    expect(mustSuspend('released', [{ id: 'p', kind: 'permit', mandatory: true, green: false }])).toBe(true);
    expect(mustSuspend('preparing', [{ id: 'p', kind: 'permit', mandatory: true, green: false }])).toBe(false);
  });

  it('§9.7: a 20-cable package with tray missing on 2 routes splits into 18 free and 2 blocked', () => {
    const cells = Array.from({ length: 20 }, (_, i) => cable(i + 1));
    const r = splitBlocked(cells, [{ id: 't', kind: 'predecessor', mandatory: true, green: false, cells: [scopeCellKey(cable(7)), scopeCellKey(cable(15))] }]);
    expect([r.free.length, r.blocked.length]).toEqual([18, 2]);
    /* a red constraint naming no cells blocks the whole package */
    expect(splitBlocked(cells, [{ id: 'm', kind: 'materials', mandatory: true, green: false }]).free.length).toBe(0);
  });

  it('§9.7 PPC on packages: 5 committed, 4 closed complete in the week → 80%, the fifth "materials"; an open week does not count; closing after the week is not done', async () => {
    const { ppc } = await import('../src/lookahead');
    const W = '2026-11-28';
    const ok = (id: string) => ({ id, weekStart: W, closedOn: '2026-12-02', complete: true, missReason: null });
    const plans = packagePlans([ok('a'), ok('b'), ok('c'), ok('d'), { id: 'e', weekStart: W, closedOn: '2026-12-03', complete: false, missReason: 'materials' as const },
      { id: 'f', weekStart: '2026-12-05', closedOn: null, complete: false, missReason: null }], '2026-12-06');
    expect(plans.map((p) => p.closed)).toEqual([true, false]);
    expect(plans[1]!.items[0]!.done).toBeNull();
    const r = ppc(plans);
    expect(r.last).toBe(0.8);
    expect(r.reasons).toEqual([{ reason: 'materials', count: 1 }]);
    const late = packagePlans([{ id: 'g', weekStart: W, closedOn: '2026-12-05', complete: true, missReason: null }, { id: 'h', weekStart: W, closedOn: null, complete: false, missReason: null }], '2026-12-05');
    expect(late[0]!.items.map((i) => [i.done, i.reason])).toEqual([[false, 'other'], [false, 'other']]);
    expect(packagePlans([ok('a')], '2026-12-04')[0]!.items[0]!.done).toBe(true);
  });

  it('§9.6 E11: 8 cables × 14 h in a day of 50 h present is flagged (112 > 75); productivity 224 ÷ 260 = 0.86', () => {
    expect(unreasonableDay([{ qty: 8, norm: 14 }], 50)).toEqual({ earned: 112, limit: 75, flag: true });
    expect(unreasonableDay([{ qty: 5, norm: 14 }], 50).flag).toBe(false);
    expect(productivity(224, 260)).toEqual({ factor: 0.86, band: 'ok' });
    expect(productivity(100, 200).band).toBe('low');
    expect(productivity(300, 200).band).toBe('check');
  });
});

describe('work fronts WF-1, after the R&D UI pass (WF1-UI)', () => {
  it('UW-16: a sourceless constraint starts unconfirmed, never green; materials pending are not met; not-applicable is', async () => {
    const { isMet, manualState } = await import('../src/work-fronts');
    expect(manualState({ confirmed: false }, '2026-12-14')).toBe('manual-unconfirmed');
    expect(manualState({ confirmed: true, validUntil: '2026-12-13' }, '2026-12-14')).toBe('red');
    expect(manualState({ confirmed: true, validUntil: '2026-12-31' }, '2026-12-14')).toBe('green');
    expect(isMet({ green: false, state: 'pending' })).toBe(false);
    expect(isMet({ green: false, state: 'not-applicable' })).toBe(true);
  });
  it('UW-11: an always-blocking constraint is never released, not even at risk', () => {
    expect(releaseIssue({ constraints: [{ id: 'p', kind: 'permit', mandatory: true, green: false, state: 'red', alwaysBlocking: true }], atRisk: { reason: 'Permit renewal booked for Saturday', approver: 'u2' }, actor: 'u1' })).toBe('always-blocking');
  });
  it('UW-12: auto-suspended resumes by itself when all is green, unless released at risk', async () => {
    const { autoResume } = await import('../src/work-fronts');
    const green = [{ id: 'p', kind: 'permit' as const, mandatory: true, green: true }];
    expect(autoResume({ suspended: true, cause: 'auto', atRisk: false, constraints: green })).toBe(true);
    expect(autoResume({ suspended: true, cause: 'auto', atRisk: true, constraints: green })).toBe(false);
    expect(autoResume({ suspended: true, cause: 'manual', atRisk: false, constraints: green })).toBe(false);
  });
  it('UW-17 and capacity: 6 people × 44 h × 0.85 = 224.4; 270 mh is 120.3%, red', async () => {
    const { crewCapacity, crewLoad } = await import('../src/work-fronts');
    expect(crewCapacity(6, 44)).toBe(224.4);
    expect(crewLoad([224], 224.4).band).toBe('ok');
    expect(crewLoad([240], 224.4).band).toBe('amber');
    expect(crewLoad([270], 224.4)).toEqual({ percent: 120.3, band: 'red' });
  });
});

describe('WF-1b readiness from other modules', () => {
  const set = [{ number: 'E-2104', usable: true, reason: null }, { number: 'E-2105', usable: false, reason: 'awaiting-client' }];
  it('drawings: green only when every named drawing is usable for construction; a missing number is red', () => {
    expect(drawingsVerdict(['e-2104'], set).state).toBe('green');
    const r = drawingsVerdict(['E-2104', 'E-2105', 'X-9'], set);
    expect(r.state).toBe('red');
    expect(r.detail.map((d) => d.reason)).toEqual([null, 'awaiting-client', 'missing']);
    expect(drawingsVerdict([], set).state).toBe('red');
  });
  it('predecessors: green only when every linked activity is ready; no linked activity is red', () => {
    const acts = [{ id: 'a', code: 'A10', ready: true, blockedBy: [] }, { id: 'b', code: 'A20', ready: false, blockedBy: ['A15'] }];
    expect(predecessorsVerdict(['a'], acts).state).toBe('green');
    expect(predecessorsVerdict(['a', 'b'], acts)).toMatchObject({ state: 'red', detail: [{ ok: true }, { key: 'A20', reason: 'blocked-by:A15' }] });
    expect(predecessorsVerdict([], acts)).toMatchObject({ state: 'red', detail: [{ reason: 'no-activity' }] });
    expect(predecessorsVerdict(['zz'], acts).state).toBe('red');
  });
  it('quality hold points: panels on T-1/T-2 wait for purlins (a hold point) accepted on the same table; posts (no hold) do not count; a cell of the first part waits for nothing', () => {
    const parts = [{ id: 'post', code: 'PST', holdPoint: false }, { id: 'purl', code: 'PRL', holdPoint: true }, { id: 'pnl', code: 'PNL', holdPoint: false }];
    const acc = new Set(['purl|t1', 'post|t2']);
    const v = holdPointsVerdict([{ componentId: 'pnl', placeId: 't1', code: 'T-1' }, { componentId: 'pnl', placeId: 't2', code: 'T-2' }], parts, acc);
    expect(v).toEqual({ state: 'red', detail: [{ key: 'T-1', ok: true, reason: null }, { key: 'T-2', ok: false, reason: 'hold:PRL' }] });
    expect(holdPointsVerdict([{ componentId: 'pnl', placeId: 't1', code: 'T-1' }], parts, acc).state).toBe('green');
    expect(holdPointsVerdict([{ componentId: 'purl', placeId: 't3', code: 'T-3' }, { componentId: null, placeId: 't3', code: 'T-3' }], parts, acc)).toEqual({ state: 'green', detail: [] });
    const two = [{ id: 'a', code: 'A', holdPoint: true }, { id: 'b', code: 'B', holdPoint: true }, { id: 'c', code: 'C', holdPoint: false }];
    expect(holdPointsVerdict([{ componentId: 'c', placeId: 'x', code: 'X' }], two, new Set(['b|x'])).detail[0]!.reason).toBe('hold:A');
  });
  it('§9.1: 60 cables of 14 mh, tray missing on 12, a crew-week of 224.4 → 3 clean packages of 16 and one of 12 with "tray"; backlog 672 ÷ 224.4 = 2.99 weeks, green', async () => {
    const { proposePackages, readyBacklog, crewCapacity } = await import('../src/work-fronts');
    const cap = crewCapacity(6, 44);
    const cells = Array.from({ length: 60 }, (_, i) => ({ cell: cable(i + 1), mh: 14, blockedBy: i >= 48 ? 'tray' : null }));
    const r = proposePackages(cells, cap);
    expect(r.map((p) => [p.cells.length, p.blockedBy])).toEqual([[16, null], [16, null], [16, null], [12, 'tray']]);
    expect(r[0]!.mh).toBe(224);
    expect(r[1]!.cells[0]).toEqual(cable(17));
    expect(r[3]!.cells.map((c) => c.key)).toEqual(Array.from({ length: 12 }, (_, i) => `C${49 + i}`));
    expect(readyBacklog(r.filter((p) => !p.blockedBy).map((p) => p.mh), [cap])).toEqual({ weeks: 2.99, band: 'ok' });
    expect(readyBacklog([224], [cap]).band).toBe('amber');
    expect(readyBacklog([100], [cap]).band).toBe('red');
    expect(readyBacklog([100], []).weeks).toBeNull();
    expect(readyBacklog([448.8], [cap])).toEqual({ weeks: 2, band: 'ok' });
  });
  it('§3: a natural group is kept whole when it fits; a group above a crew-week is cut by cells', async () => {
    const { proposePackages } = await import('../src/work-fronts');
    const g = (n: number, group: string) => ({ cell: cable(n), mh: 50, group });
    /* rows of 3 × 50 = 150 mh; capacity 224: row A fits, row B would pass 224 → new package (not 4 + 2) */
    const r = proposePackages([g(1, 'A'), g(2, 'A'), g(3, 'A'), g(4, 'B'), g(5, 'B'), g(6, 'B')], 224);
    expect(r.map((p) => p.cells.length)).toEqual([3, 3]);
    const big = proposePackages(Array.from({ length: 6 }, (_, i) => g(i + 1, 'R')), 224);
    expect(big.map((p) => p.cells.length)).toEqual([4, 2]);
    expect(proposePackages([g(1, 'A')], 0)).toEqual([]);
    /* exactly a crew-week: rows of 100 + 100 + 50 fill 250 with no new package */
    expect(proposePackages([{ ...g(1, 'A'), mh: 100 }, { ...g(2, 'B'), mh: 100 }, { ...g(3, 'C'), mh: 50 }], 250).map((p) => p.cells.length)).toEqual([3]);
  });
  it('§9.6: 16 cables of 14 mh earned 224 against 260 hours present → 0.86; a day of 8 cables (112) on 50 hours present is flagged; a shared day takes its share', async () => {
    const { packageProductivity, lineHours } = await import('../src/work-fronts');
    expect(lineHours({ hours: 10, people: 6 })).toBe(60);
    expect(lineHours({ hours: 8, foreman: 'u1', helpers: ['a', 'b'] })).toBe(24);
    expect(lineHours({ hours: 0, people: 6 })).toBe(0);
    const days = [
      { date: '2026-12-01', lines: [{ hours: 10, people: 13 }], cells: 8, mine: 8 },
      { date: '2026-12-02', lines: [{ hours: 13, people: 10 }], cells: 8, mine: 8 },
    ];
    const r = packageProductivity(days, 14);
    expect([r.earned, r.actual, r.factor, r.band]).toEqual([224, 260, 0.86, 'ok']);
    expect(r.days.map((d) => d.flag)).toEqual([false, false]);
    const odd = packageProductivity([{ date: '2026-12-03', lines: [{ hours: 50 / 6, people: 6 }], cells: 8, mine: 8 }], 14);
    expect(odd.days[0]!.flag).toBe(true);
    /* a day of 10 cells of which 4 are this package's: 40 % of its 100 hours */
    const share = packageProductivity([{ date: '2026-12-04', lines: [{ hours: 10, people: 10 }], cells: 10, mine: 4 }, { date: '2026-12-05', lines: [{ hours: 8, people: 4 }], cells: 5, mine: 0 }], 14);
    expect([share.earned, share.actual, share.days.length]).toEqual([56, 40, 1]);
    expect(packageProductivity([], 14).factor).toBeNull();
    /* the day is judged whole (E11): 10 cells (140) on 50 hours present is flagged even if only 2 are this package's */
    expect(packageProductivity([{ date: '2026-12-06', lines: [{ hours: 5, people: 10 }], cells: 10, mine: 2 }], 14).days[0]!.flag).toBe(true);
  });
});

describe('learned norm WF-4e', async () => {
  const { learnNorm } = await import('../src/work-fronts');
  it('present hours ÷ cells done over the closed packages, weighted by cells; an outlier package is dropped; fewer than three teach nothing', () => {
    const s = [{ id: 'a', hours: 140, cells: 10 }, { id: 'b', hours: 150, cells: 10 }, { id: 'c', hours: 130, cells: 10 }, { id: 'd', hours: 75, cells: 5 }, { id: 'x', hours: 200, cells: 4 }];
    const r = learnNorm(s);
    expect(r.dropped).toEqual(['x']);
    expect(r.norm).toBe(14.14);
    expect(r.used).toBe(4);
    expect(learnNorm(s.slice(0, 2))).toMatchObject({ norm: null, used: 2 });
    expect(learnNorm([{ id: 'a', hours: 0, cells: 3 }, { id: 'b', hours: 10, cells: 0 }, { id: 'c', hours: 14, cells: 1 }]).norm).toBeNull();
  });
});
