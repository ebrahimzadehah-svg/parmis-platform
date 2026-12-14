import { describe, expect, it } from 'vitest';
import { scopeCellKey, mustSuspend, packagePpc, productivity, packageReadiness, releaseIssue, scopeClashes, splitBlocked, unreasonableDay, type WfConstraint, type ScopeCell } from '../src/work-fronts';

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
    expect(releaseIssue({ constraints: red, atRisk: { reason: 'Tray finished tomorrow morning', approver: 'u1' }, actor: 'u1' })).toBe('second-person');
    expect(releaseIssue({ constraints: red, atRisk: { reason: 'Tray finished tomorrow morning', approver: 'u2' }, actor: 'u1' })).toBeNull();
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

  it('§9.7 PPC: 5 committed, 4 done is 80%, the fifth for materials', () => {
    const r = packagePpc([{ id: 'a', done: true }, { id: 'b', done: true }, { id: 'c', done: true }, { id: 'd', done: true }, { id: 'e', done: false, reason: 'materials' }]);
    expect(r.percent).toBe(80);
    expect(r.reasons).toEqual({ materials: 1 });
  });

  it('§9.6 E11: 8 cables × 14 h in a day of 50 h present is flagged (112 > 75); productivity 224 ÷ 260 = 0.86', () => {
    expect(unreasonableDay([{ qty: 8, norm: 14 }], 50)).toEqual({ earned: 112, limit: 75, flag: true });
    expect(unreasonableDay([{ qty: 5, norm: 14 }], 50).flag).toBe(false);
    expect(productivity(224, 260)).toEqual({ factor: 0.86, band: 'ok' });
    expect(productivity(100, 200).band).toBe('low');
    expect(productivity(300, 200).band).toBe('check');
  });
});
