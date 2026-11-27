import { describe, expect, it } from 'vitest';
import { actionSteps, actionTarget, checkActionStep, fromLegacy, legacyOf, type CapaFacts, type CapaPolicy } from '../src';

const safety: CapaPolicy = { verification: true, independent: true, evidenceRequired: true };
const minutes: CapaPolicy = { verification: false, independent: false, evidenceRequired: false };
const f = (x: Partial<CapaFacts> = {}): CapaFacts => ({ state: 'assigned', priority: 'medium', hasCriteria: false, hasEvidence: false, owner: true, manage: false, ...x });

describe('shared actions', () => {
  it('the owner implements; someone else verifies; with criteria the effectiveness is reviewed later', () => {
    expect(checkActionStep('implement', f(), safety)).toBeNull();
    expect(actionTarget('implement', f())).toBe('implemented');
    expect(checkActionStep('verify', f({ state: 'implemented', manage: true }), safety)).toBe('self-verification');
    expect(checkActionStep('verify', f({ state: 'implemented', owner: false, manage: true }), safety)).toBeNull();
    expect(actionTarget('verify', f({ hasCriteria: false }))).toBe('effective');
    expect(actionTarget('verify', f({ hasCriteria: true }))).toBe('verified');
    expect(checkActionStep('review', f({ state: 'verified', owner: false, manage: true }), safety)).toBe('outcome');
    expect(actionTarget('review', f(), 'ineffective')).toBe('assigned');
  });
  it('a high or critical action needs its evidence before it is implemented', () => {
    expect(checkActionStep('implement', f({ priority: 'critical' }), safety)).toBe('evidence');
    expect(checkActionStep('implement', f({ priority: 'critical', hasEvidence: true }), safety)).toBeNull();
  });
  it('a follow-up item of a meeting is completed by its owner, without verification', () => {
    expect(checkActionStep('complete', f(), minutes)).toBeNull();
    expect(checkActionStep('implement', f(), minutes)).toBe('state');
    expect(actionSteps(f(), minutes)).toEqual(['start', 'complete']);
  });
  it('earlier states are carried over and still read', () => {
    expect(fromLegacy('done', true)).toBe('implemented');
    expect(fromLegacy('done', false)).toBe('completed');
    expect(legacyOf('verified')).toBe('done');
    expect(legacyOf('superseded')).toBe('verified');
  });
});
