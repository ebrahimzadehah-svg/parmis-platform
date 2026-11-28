import { describe, expect, it } from 'vitest';
import { blockingHolds, checkNcrStep, checkPunchStep, dossier, firstTimePass, ncrTarget, pointStatus, qualityIndicators, type InspectionFacts, type ItpPoint, type NcrFacts } from './quality';

const P: ItpPoint[] = [
  { id: 'p1', seq: 1, type: 'R', title: 'Material certificates', active: true },
  { id: 'p2', seq: 2, type: 'H', title: 'Rebar before casting', active: true },
  { id: 'p3', seq: 3, type: 'W', title: 'Concrete pour', active: true },
];
const ir = (id: string, pointIds: string[], o: Partial<InspectionFacts> = {}): InspectionFacts => ({ id, pointIds, state: 'inspected', result: 'accepted', round: 1, requestedAt: `2026-11-0${id.length}T08:00:00Z`, inspectedAt: null, ...o });

describe('inspection and test plan', () => {
  it('the latest request of a point decides its state', () => {
    expect(pointStatus(P[1]!, [])).toBe('pending');
    expect(pointStatus(P[1]!, [ir('a', ['p2'], { result: 'rejected', requestedAt: '2026-11-01T08:00:00Z' })])).toBe('failed');
    expect(pointStatus(P[1]!, [ir('a', ['p2'], { result: 'rejected', requestedAt: '2026-11-01T08:00:00Z' }), ir('b', ['p2'], { round: 2, requestedAt: '2026-11-02T08:00:00Z' })])).toBe('passed');
    expect(pointStatus(P[1]!, [ir('a', ['p2'], { state: 'requested', result: null })])).toBe('requested');
  });
  it('a hold point not released stops the later points, linked by id and not by text', () => {
    expect(blockingHolds(P, ['p3'], []).map((p) => p.id)).toEqual(['p2']);
    expect(blockingHolds(P, ['p3'], [ir('a', ['p2'], { result: 'rejected' })]).map((p) => p.id)).toEqual(['p2']);
    expect(blockingHolds(P, ['p3'], [ir('a', ['p2'])])).toEqual([]);
    expect(blockingHolds(P, ['p2', 'p3'], [])).toEqual([]);
    expect(blockingHolds(P, ['p1'], [])).toEqual([]);
  });
  it('first-time pass counts the first round only', () => {
    expect(firstTimePass([ir('a', ['p1']), ir('bb', ['p2'], { result: 'rejected' }), ir('ccc', ['p2'], { round: 2 })])).toBe(50);
    expect(firstTimePass([])).toBeNull();
  });
});

describe('nonconformity', () => {
  const F: NcrFacts = { state: 'open', author: true, manage: true, request: false, independent: true, disposition: 'rework', clientApproval: null, openActions: 0, hasCause: true };
  it('a disposition is proposed, then approved by someone else; keeping or repairing needs the client', () => {
    expect(checkNcrStep('propose', { ...F, disposition: null })).toBe('disposition');
    expect(ncrTarget('propose')).toBe('proposed');
    expect(checkNcrStep('approve', { ...F, state: 'proposed' })).toBe('self-approval');
    expect(checkNcrStep('approve', { ...F, state: 'proposed', author: false })).toBeNull();
    expect(checkNcrStep('approve', { ...F, state: 'proposed', author: false, disposition: 'use-as-is' })).toBe('client');
    expect(checkNcrStep('approve', { ...F, state: 'proposed', author: false, disposition: 'use-as-is', clientApproval: 'Letter C-112' })).toBeNull();
    expect(checkNcrStep('approve', { ...F, state: 'proposed', independent: false })).toBeNull();
  });
  it('is closed only when verified, with its cause, and its actions closed', () => {
    expect(checkNcrStep('close', { ...F, state: 'implemented' })).toBe('state');
    expect(checkNcrStep('close', { ...F, state: 'verified', openActions: 1 })).toBe('actions');
    expect(checkNcrStep('close', { ...F, state: 'verified', hasCause: false })).toBe('cause');
    expect(checkNcrStep('close', { ...F, state: 'verified' })).toBeNull();
    expect(checkNcrStep('void', { ...F, state: 'approved' })).toBe('state');
  });
});

describe('punch list and dossier', () => {
  it('its owner does not close a punch item', () => {
    const f = { state: 'ready' as const, owner: true, manage: true, request: false, independent: true };
    expect(checkPunchStep('close', f)).toBe('self-close');
    expect(checkPunchStep('close', { ...f, owner: false })).toBeNull();
    expect(checkPunchStep('ready', { ...f, state: 'open', manage: false })).toBeNull();
  });
  it('a work is ready only with every point passed, no open NCR and no open A item', () => {
    const passed = [ir('a', ['p1', 'p2', 'p3'])];
    expect(dossier(P, passed, [], []).ready).toBe(true);
    expect(dossier(P, passed, [{ state: 'implemented' }], []).missing).toEqual(['ncr']);
    expect(dossier(P, passed, [{ state: 'closed' }], [{ category: 'A', state: 'ready' }, { category: 'B', state: 'open' }]).missing).toEqual(['punch-a']);
    expect(dossier(P, [], [], []).holdsOpen).toBe(1);
    expect(dossier([], [], [], []).ready).toBe(false);
  });
  it('indicators', () => {
    const q = qualityIndicators({ inspections: [ir('a', ['p1'])], ncrs: [{ state: 'open', severity: 'major', raisedAt: '2026-11-01T00:00:00Z', closedAt: null }, { state: 'closed', severity: 'minor', raisedAt: '2026-11-01T00:00:00Z', closedAt: '2026-11-05T00:00:00Z' }], punch: [{ category: 'A', state: 'open', createdAt: '2026-11-10T00:00:00Z' }], now: '2026-11-21T00:00:00Z' });
    expect(q).toMatchObject({ firstTimePass: 100, ncrOpen: 1, ncrBySeverity: { major: 1 }, ncrMedianDaysOpen: 20, ncrMedianDaysToClose: 4, punchOpen: { A: 1 }, punchOldestDays: 11 });
  });
});
