import { describe, expect, it } from 'vitest';
import { CODE_PRESETS, deemedIssues, deemedOn, deemedRuleIssues } from '../src/engineering';

const pax = CODE_PRESETS.pax;
const rule = { code: '2', clause: 'GC 5.3' };
const L = (o: Partial<Parameters<typeof deemedIssues>[0]> = {}) => ({ rule, kind: 'issue' as const, state: 'sent' as const, purpose: 'IFA' as const, dueOn: '2026-12-10', clientCode: null, ...o });

describe('approval deemed when the client\'s delay passes (owner, 1405/09/16)', () => {
  it('the rule names a code that counts as approval and the contract clause', () => {
    expect(deemedRuleIssues(null, pax)).toEqual([]);
    expect(deemedRuleIssues(rule, pax)).toEqual([]);
    expect(deemedRuleIssues({ code: '1', clause: 'Art. 12' }, pax)).toEqual([]);
    /* noted, resubmit or an unknown code is not an approval */
    expect(deemedRuleIssues({ code: 'I', clause: 'GC 5.3' }, pax)).toEqual(['code']);
    expect(deemedRuleIssues({ code: '3', clause: 'GC 5.3' }, pax)).toEqual(['code']);
    expect(deemedRuleIssues({ code: 'X', clause: 'GC 5.3' }, pax)).toEqual(['code']);
    expect(deemedRuleIssues({ code: '1', clause: ' ' }, pax)).toEqual(['clause']);
    expect(deemedRuleIssues({ code: '1', clause: 'A' }, pax)).toEqual(['clause']);
    expect(deemedRuleIssues({ code: '1', clause: 'A1' }, pax)).toEqual([]);
  });
  it('off unless the project switched it on', () => {
    expect(deemedIssues(L({ rule: null }), '2026-12-20')).toEqual(['off']);
  });
  it('only after the last day of the delay: the due day still belongs to the client', () => {
    expect(deemedIssues(L(), '2026-12-09')).toEqual(['not-due']);
    expect(deemedIssues(L(), '2026-12-10')).toEqual(['not-due']);
    expect(deemedIssues(L(), '2026-12-11')).toEqual([]);
    expect(deemedIssues(L({ dueOn: null }), '2026-12-11')).toEqual(['not-due']);
  });
  it('only an unanswered line of a sent transmittal asking for review or approval', () => {
    expect(deemedIssues(L({ purpose: 'IFR' }), '2026-12-11')).toEqual([]);
    expect(deemedIssues(L({ purpose: 'IFC' }), '2026-12-11')).toEqual(['purpose']);
    expect(deemedIssues(L({ purpose: 'IFI' }), '2026-12-11')).toEqual(['purpose']);
    expect(deemedIssues(L({ kind: 'return' }), '2026-12-11')).toEqual(['kind']);
    expect(deemedIssues(L({ state: 'draft' }), '2026-12-11')).toEqual(['state']);
    expect(deemedIssues(L({ state: 'cancelled' }), '2026-12-11')).toEqual(['state']);
    expect(deemedIssues(L({ state: 'answered' }), '2026-12-11')).toEqual([]);
    expect(deemedIssues(L({ clientCode: '3' }), '2026-12-11')).toEqual(['answered']);
  });
  it('the approval is deemed given the day after the delay', () => {
    expect(deemedOn('2026-12-10')).toBe('2026-12-11');
    expect(deemedOn('2026-12-31')).toBe('2027-01-01');
    expect(deemedOn('2028-02-28')).toBe('2028-02-29');
  });
});
