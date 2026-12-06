import { describe, expect, it } from 'vitest';
import { CODE_PRESETS } from '../src/engineering';
import { decisiveCode, forwardIssues, toReturn } from '../src/engineering-vendor';

const pax = CODE_PRESETS.pax; const abcde = CODE_PRESETS.abcde;
const F = (o: Partial<Parameters<typeof forwardIssues>[0]> = {}) => ({ vendor: true, clientReview: true, state: 'approved' as const, ourCode: '1', forwarded: false, ...o });

describe('a vendor document on to the client (E-2g)', () => {
  it('once our code lets the work proceed, if the client reviews it', () => {
    expect(forwardIssues(F(), pax)).toEqual([]);
    expect(forwardIssues(F({ ourCode: '2' }), pax)).toEqual([]);
    /* already returned to the vendor: still goes on */
    expect(forwardIssues(F({ state: 'issued' }), pax)).toEqual([]);
    expect(forwardIssues(F({ ourCode: '3' }), pax)).toEqual(['not-proceed']);
    expect(forwardIssues(F({ ourCode: '4' }), pax)).toEqual(['not-proceed']);
    /* B of the A-E set proceeds although it asks for a new revision */
    expect(forwardIssues(F({ ourCode: 'B' }), abcde)).toEqual([]);
    expect(forwardIssues(F({ ourCode: 'C' }), abcde)).toEqual(['not-proceed']);
  });
  it('not our own document, not before our review, not a superseded revision, not twice, not where the client does not review', () => {
    expect(forwardIssues(F({ vendor: false }), pax)).toEqual(['not-vendor']);
    expect(forwardIssues(F({ state: 'in-review', ourCode: null }), pax)).toEqual(['not-reviewed']);
    expect(forwardIssues(F({ ourCode: null }), pax)).toEqual(['not-reviewed']);
    expect(forwardIssues(F({ state: 'superseded' }), pax)).toEqual(['superseded']);
    expect(forwardIssues(F({ state: 'cancelled' }), pax)).toEqual(['superseded']);
    expect(forwardIssues(F({ forwarded: true }), pax)).toEqual(['forwarded']);
    expect(forwardIssues(F({ clientReview: false }), pax)).toEqual(['no-client-review']);
  });
});

describe('back to the vendor: our code, then the client\'s answer (E-2g)', () => {
  const R = (o: Partial<Parameters<typeof toReturn>[0]> = {}) => ({ state: 'approved' as const, ourCode: '2', clientCode: null, returnedOn: null, clientPassedOn: null, ...o });
  it('our code once', () => {
    expect(toReturn(R())).toBe('ours');
    /* forwarded to the client first: our code still goes back */
    expect(toReturn(R({ state: 'issued' }))).toBe('ours');
    expect(toReturn(R({ returnedOn: '2026-12-01' }))).toBeNull();
    expect(toReturn(R({ state: 'in-review', ourCode: null }))).toBeNull();
  });
  it('then the client\'s answer once it came, and never for a superseded revision', () => {
    expect(toReturn(R({ state: 'issued', returnedOn: '2026-12-01', clientCode: '3' }))).toBe('client');
    expect(toReturn(R({ state: 'issued', returnedOn: '2026-12-01', clientCode: '3', clientPassedOn: '2026-12-05' }))).toBeNull();
    expect(toReturn(R({ state: 'superseded', returnedOn: '2026-12-01', clientCode: '3' }))).toBeNull();
    /* the client answered before our return: one return carries the deciding code */
    const x = R({ state: 'issued', clientCode: '3' });
    expect(toReturn(x)).toBe('ours');
    expect(decisiveCode(x.clientCode, x.ourCode)).toBe('3');
  });
});
