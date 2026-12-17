import { describe, expect, it } from 'vitest';
import { boltDeviation, boltEvidence, boltPositions, jointsOpen, type BoltReading } from '../src/flange-joints';

/* AUD-RD #26 synthetic fixture (arbitrary test units, not a tightening value): target 100, limits 95-105, positions A-D */
const rule = { quantity: 'torque' as const, target: 100, low: 95, high: 105 };
const P = ['A', 'B', 'C', 'D'];
const rd = (id: string, position: string, value: number, extra: Partial<BoltReading> = {}): BoltReading => ({ id, position, pass: 3, quantity: 'torque', value, ...extra });

describe('flange joint evidence (AUD-RD #26)', () => {
  it('the issue fixture: A 99, B 105, C 106, D missing: coverage 75 %, 2 within, 1 outside, 1 missing, not complete', () => {
    const e = boltEvidence(P, [rd('1', 'A', 99), rd('2', 'B', 105), rd('3', 'C', 106)], rule, 3);
    expect(e.coverage).toBe(75);
    expect(e.within).toEqual(['A', 'B']);
    expect(e.outside).toEqual(['C']);
    expect(e.missing).toEqual(['D']);
    expect(e.complete).toBe(false);
    expect(e.rows.map((r) => r.deviation)).toEqual([-1, 5, 6, null]);
  });
  it('a correction of C to 103 supersedes, D still missing; D 100 makes it complete', () => {
    const base = [rd('1', 'A', 99), rd('2', 'B', 105), rd('3', 'C', 106)];
    const c = boltEvidence(P, [...base, rd('4', 'C', 103, { correctionOf: '3' })], rule, 3);
    expect(c.outside).toEqual([]);
    expect(c.missing).toEqual(['D']);
    expect(c.complete).toBe(false);
    const d = boltEvidence(P, [...base, rd('4', 'C', 103, { correctionOf: '3' }), rd('5', 'D', 100)], rule, 3);
    expect(d.complete).toBe(true);
    expect(d.coverage).toBe(100);
  });
  it('earlier passes do not count; another quantity kind or an unknown position is never compared', () => {
    const e = boltEvidence(P, [rd('1', 'A', 50, { pass: 1 }), rd('2', 'A', 100, { quantity: 'tension' }), rd('3', 'E', 100)], rule, 3);
    expect(e.missing).toEqual(P);
    expect(e.foreign).toEqual(['2', '3']);
  });
  it('deviation: percent of a positive target, plain difference for a zero target; positions from the count', () => {
    expect(boltDeviation(106, 100)).toBe(6);
    expect(boltDeviation(0.2, 0)).toBe(0.2);
    expect(boltPositions(4)).toEqual(['1', '2', '3', '4']);
    expect(boltEvidence([], [], rule, 3).complete).toBe(false);
  });
  it('a pack releases only with every joint final and accepted', () => {
    expect(jointsOpen([{ ref: 'J-1', config: 'final', accepted: true }, { ref: 'J-2', config: 'temporary', accepted: true }, { ref: 'J-3', config: 'final', accepted: false }, { ref: 'J-4', config: null, accepted: false }])).toEqual(['J-2', 'J-3', 'J-4']);
  });
});
