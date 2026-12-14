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
});
