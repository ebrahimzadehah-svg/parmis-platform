import { describe, expect, it } from 'vitest';
import { childQuality, cutLedger, endGap, heatKey, qualityMove, releaseBlockers, toMm, traceCoverage, tubeMassKg, type EndTrace } from '../src/material-trace';

/* AUD-RD #20 synthetic fixtures (invented for software testing) */
describe('material traceability (AUD-RD #20)', () => {
  it('a cut keeps every millimetre: 12000 = 4500 + 3500 + 3990 + 10; 12001 refused, never rounded', () => {
    expect(cutLedger(12000, { children: [4500, 3500], remnant: 3990, kerf: 10 })).toEqual({ ok: true, issues: [], total: 12000, diff: 0 });
    expect(cutLedger(12000, { children: [4500, 3500], remnant: 3991, kerf: 10 }).issues).toEqual(['ledger:+1']);
    expect(cutLedger(12000, { children: [4500, 3500], remnant: 3989, kerf: 10 }).issues).toEqual(['ledger:-1']);
    expect(cutLedger(12000, { children: [4500.5, 3500], remnant: 3989.5, kerf: 10 }).issues).toContain('child-length:0');
    expect(cutLedger(12000, { children: [] }).issues).toContain('no-children');
    expect(cutLedger(12000, { children: [12000], kerf: -1 }).issues).toContain('kerf-length');
    expect(cutLedger(12000, { children: [11990], scrap: 10 }).ok).toBe(true);
    expect(cutLedger(0, { children: [1] }).issues).toContain('parent-length');
  });
  it('lengths in whole mm from the item unit; a count unit or a part of a mm is not a length', () => {
    expect(toMm(12, 'm')).toBe(12000);
    expect(toMm(12.0005, 'm')).toBeNull();
    expect(toMm(4.5, 'M')).toBe(4500);
    expect(toMm(350, 'cm')).toBe(3500);
    expect(toMm(3, 'pcs')).toBeNull();
  });
  it('a heat is the maker with its number; no maker is quarantine; no number no identity', () => {
    expect(heatKey(' Acme  Steel ', 'h-123')).toEqual({ key: 'ACME STEEL|H-123', maker: 'ACME STEEL', heat: 'H-123', quarantine: false });
    expect(heatKey('acme steel', 'H-123').key).toBe(heatKey('ACME STEEL', ' h-123 ').key);
    expect(heatKey('', 'H-123')).toEqual({ key: '?|H-123', maker: null, heat: 'H-123', quarantine: true });
    expect(heatKey('Other mill', 'H-123').key).not.toBe(heatKey('Acme Steel', 'H-123').key);
    expect(heatKey('Acme', null).key).toBeNull();
  });
  it('release needs a known heat and maker, a certificate in force and a verified mark', () => {
    const ok = { heatKnown: true, makerKnown: true, activeCertificates: 1, markVerified: true, state: 'pending' as const };
    expect(releaseBlockers(ok)).toEqual([]);
    expect(releaseBlockers({ ...ok, activeCertificates: 0 })).toEqual(['certificate-missing']);
    expect(releaseBlockers({ ...ok, makerKnown: false })).toEqual(['maker-unknown']);
    expect(releaseBlockers({ ...ok, heatKnown: false, activeCertificates: 0 })).toEqual(['heat-unknown']);
    expect(releaseBlockers({ ...ok, markVerified: false })).toEqual(['mark-unverified']);
    expect(releaseBlockers({ ...ok, markVerified: null })).toEqual([]);
    expect(releaseBlockers({ ...ok, state: 'rejected' })).toEqual(['rejected']);
  });
  it('quality moves: rejected is final; the same state is no move; a child keeps the parent quality unless its mark is unverified', () => {
    expect(qualityMove('pending', 'released')).toBe(true);
    expect(qualityMove('hold', 'released')).toBe(true);
    expect(qualityMove('released', 'hold')).toBe(true);
    expect(qualityMove('rejected', 'released')).toBe(false);
    expect(qualityMove('hold', 'hold')).toBe(false);
    expect(qualityMove('released', 'pending')).toBe(false);
    expect(childQuality('released', true)).toBe('released');
    expect(childQuality('released', false)).toBe('hold');
    expect(childQuality('pending', true)).toBe('pending');
    expect(childQuality('rejected', true)).toBe('rejected');
  });
  it('coverage 18 of 20 = 90 %; each gap named; none applicable gives no figure', () => {
    const good: EndTrace = { quality: 'released', heatKnown: true, makerKnown: true, certified: true };
    const joints = Array.from({ length: 20 }, (_, i) => ({ id: `W${i + 1}`, ends: [good, good] as (EndTrace | null)[] }));
    joints[3]!.ends = [good, null];
    joints[7]!.ends = [{ ...good, quality: 'hold' }, { ...good, certified: false }];
    const c = traceCoverage(joints);
    expect([c.applicable, c.covered, c.percent]).toEqual([20, 18, 90]);
    expect(c.gaps).toEqual([{ id: 'W4', gaps: ['end-missing'] }, { id: 'W8', gaps: ['end-unreleased', 'end-uncertified'] }]);
    expect(traceCoverage([]).percent).toBeNull();
    expect(endGap({ ...good, makerKnown: false })).toBe('end-heat');
    expect(endGap(good)).toBeNull();
    expect(traceCoverage([{ id: 'X', ends: [] }]).gaps).toEqual([{ id: 'X', gaps: ['end-missing'] }]);
  });
  it('theoretical tube mass 114.3 x 6 x 12000 at 7850 = 192.3 kg; impossible geometry gives none', () => {
    expect(tubeMassKg(114.3, 6, 12000, 7850)).toBe(192.3);
    expect(tubeMassKg(10, 5, 1000, 7850)).toBeNull();
    expect(tubeMassKg(114.3, 0, 1000, 7850)).toBeNull();
  });
});
