/* Money: numeric reference cases (D-10, D-11, D-12). Expected values are worked out by hand and given with their reasoning. */
import { describe, expect, it } from 'vitest';
import { allocate, convert, decimalsOf, Money, percentOf, sum } from '../src/money';

const s = (m: Money[]) => m.map((x) => x.amount.toString());

describe('exact arithmetic (D-10)', () => {
  it('0.1 + 0.2 is exactly 0.3', () => {
    expect(Money.of('0.1', 'EUR').plus(Money.of('0.2', 'EUR')).equals(Money.of('0.3', 'EUR'))).toBe(true);
  });
  it('large rial amounts keep every digit (beyond 2^53)', () => {
    const a = Money.of('987654321987654321', 'IRR');
    expect(a.plus(Money.of(1, 'IRR')).amount.toString()).toBe('987654321987654322');
  });
  it('never mixes currencies', () => {
    expect(() => Money.of(1, 'EUR').plus(Money.of(1, 'USD'))).toThrow(/currency mismatch/);
    expect(() => Money.of(1, 'eur')).toThrow(/invalid currency/);
  });
  it('decimals from ISO 4217, overridable per company', () => {
    expect(decimalsOf('EUR')).toBe(2);
    expect(decimalsOf('KWD')).toBe(3);
    expect(decimalsOf('IRR')).toBe(2);
    expect(decimalsOf('IRR', { decimals: { IRR: 0 } })).toBe(0);
    expect(Money.fromMinor(12345n, 'EUR').amount.toString()).toBe('123.45');
  });
});

describe('rounding policy (D-12)', () => {
  it('half-up rounds .5 away from zero; half-even to the even neighbour', () => {
    expect(Money.of('2.345', 'EUR').round().amount.toString()).toBe('2.35');
    expect(Money.of('-2.345', 'EUR').round().amount.toString()).toBe('-2.35');
    expect(Money.of('2.345', 'EUR').round({ rounding: 'half-even' }).amount.toString()).toBe('2.34');
    expect(Money.of('2.355', 'EUR').round({ rounding: 'half-even' }).amount.toString()).toBe('2.36');
    expect(Money.of('1234.5', 'IRR').round({ decimals: { IRR: 0 } }).amount.toString()).toBe('1235');
  });
  it('minor units only from rounded amounts', () => {
    expect(Money.of('10.05', 'EUR').toMinor()).toBe(1005n);
    expect(() => Money.of('10.055', 'EUR').toMinor()).toThrow(/not rounded/);
    expect(Money.of('10.055', 'EUR').toStorage()).toBe('10.0550');
  });
});

describe('largest-remainder allocation (D-11)', () => {
  it('the legacy case: a contract line of 9,000,000 rial over 13 equal activities adds up exactly', () => {
    /* 9,000,000 / 13 = 692,307.69...: 13 x 692,307 = 8,999,991; 9 units left -> the first 9 shares get +1 */
    const shares = allocate(Money.of(9_000_000, 'IRR'), Array(13).fill(1), { decimals: { IRR: 0 } });
    expect(s(shares)).toEqual([...Array(9).fill('692308'), ...Array(4).fill('692307')]);
    expect(sum(shares, 'IRR').amount.toString()).toBe('9000000');
  });
  it('100 EUR in three: 33.34, 33.33, 33.33', () => {
    expect(s(allocate(Money.of(100, 'EUR'), [1, 1, 1]))).toEqual(['33.34', '33.33', '33.33']);
  });
  it('unequal weights: the largest fractions get the leftover cents', () => {
    /* 10.00 over 1:2:3 = 1.666.., 3.333.., 5.000 -> 1.66, 3.33, 5.00 = 9.99; the cent goes to 1.666 (largest fraction) */
    expect(s(allocate(Money.of(10, 'EUR'), ['1', '2', '3']))).toEqual(['1.67', '3.33', '5']);
  });
  it('negative totals and zero weights', () => {
    expect(s(allocate(Money.of(-100, 'EUR'), [1, 1, 1]))).toEqual(['-33.34', '-33.33', '-33.33']);
    expect(s(allocate(Money.of(1, 'EUR'), [0, 1, 1]))).toEqual(['0', '0.5', '0.5']);
    expect(() => allocate(Money.of(1, 'EUR'), [0, 0])).toThrow(/zero/);
    expect(() => allocate(Money.of(1, 'EUR'), [1, -1])).toThrow(/negative/);
  });
  it('always adds up, on many random cases', () => {
    let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 300; i++) {
      const total = Money.of((rnd() * 1e7).toFixed(2), 'EUR');
      const weights = Array.from({ length: 1 + Math.floor(rnd() * 12) }, () => (rnd() * 1000).toFixed(3));
      if (weights.every((w) => Number(w) === 0)) continue;
      expect(sum(allocate(total, weights), 'EUR').equals(total.round())).toBe(true);
    }
  });
});

describe('percentages and conversion', () => {
  it('retention of 5% (0.05) on 12,345.67 EUR = 617.28 (617.2835 half-up)', () => {
    expect(percentOf(Money.of('12345.67', 'EUR'), '0.05').amount.toString()).toBe('617.28');
  });
  it('converts with the stored rate and rounds in the target currency', () => {
    expect(convert(Money.of(100, 'USD'), '1.0850000000', 'EUR').amount.toString()).toBe('108.5');
    expect(convert(Money.of(1, 'EUR'), '612345.6789', 'IRR', { decimals: { IRR: 0 } }).amount.toString()).toBe('612346');
  });
});
