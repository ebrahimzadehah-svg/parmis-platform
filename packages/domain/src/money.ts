/* Money (D-10, D-11, D-12; CONVENTIONS 2: DECIMAL(24,4) + currency). Exact decimal arithmetic (decimal.js, the approved
   stack), never JavaScript numbers for amounts. One source for every module:
     - each amount carries its currency; mixing currencies throws
     - decimals per currency: ISO 4217 minor unit by default, overridable per company (e.g. IRR with 0)
     - rounding only where a calculation says so, with the company's policy (default half-up, D-12)
     - allocation by largest remainder: shares are whole minor units and always add up to the total (D-11) */
import Decimal from 'decimal.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type DecimalLike = string | number | InstanceType<typeof D>;
export type RoundingMode = 'half-up' | 'half-even' | 'down' | 'up' | 'floor' | 'ceiling';

const MODE: Record<RoundingMode, Decimal.Rounding> = {
  'half-up': D.ROUND_HALF_UP, 'half-even': D.ROUND_HALF_EVEN, down: D.ROUND_DOWN, up: D.ROUND_UP, floor: D.ROUND_FLOOR, ceiling: D.ROUND_CEIL,
};

/* ISO 4217 minor units for the currencies PAX meets first; others default to 2. IRT (toman) is not ISO but used in Iran. */
const ISO_MINOR: Record<string, number> = {
  EUR: 2, USD: 2, GBP: 2, CHF: 2, CAD: 2, AUD: 2, CNY: 2, AED: 2, TRY: 2, SAR: 2, QAR: 2, OMR: 3, KWD: 3, BHD: 3, JPY: 0, KRW: 0,
  IRR: 2, IRT: 0, IQD: 3, AFN: 2, RUB: 2, INR: 2,
};

/* Company settings may override decimals (e.g. { IRR: 0 }) and choose the rounding mode */
export interface MoneyPolicy { decimals?: Readonly<Record<string, number>>; rounding?: RoundingMode }

export function decimalsOf(currency: string, policy?: MoneyPolicy): number {
  if (!/^[A-Z]{3}$/.test(currency)) throw new Error(`invalid currency code ${currency}`);
  return policy?.decimals?.[currency] ?? ISO_MINOR[currency] ?? 2;
}

const dec = (v: DecimalLike) => {
  if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('not a finite number');
  return new D(v);
};

export class Money {
  private constructor(readonly amount: InstanceType<typeof D>, readonly currency: string) {}

  static of(amount: DecimalLike, currency: string): Money { decimalsOf(currency); return new Money(dec(amount), currency); }
  static zero(currency: string): Money { return Money.of(0, currency); }
  static fromMinor(minor: bigint | number, currency: string, policy?: MoneyPolicy): Money {
    return Money.of(new D(String(minor)).div(new D(10).pow(decimalsOf(currency, policy))), currency);
  }

  private same(o: Money) { if (o.currency !== this.currency) throw new Error(`currency mismatch: ${this.currency} and ${o.currency}`); }
  plus(o: Money): Money { this.same(o); return new Money(this.amount.plus(o.amount), this.currency); }
  minus(o: Money): Money { this.same(o); return new Money(this.amount.minus(o.amount), this.currency); }
  /* Unrounded: round explicitly at the point the calculation defines (D-12) */
  times(factor: DecimalLike): Money { return new Money(this.amount.times(dec(factor)), this.currency); }
  div(divisor: DecimalLike): Money { const d = dec(divisor); if (d.isZero()) throw new Error('division by zero'); return new Money(this.amount.div(d), this.currency); }
  negate(): Money { return new Money(this.amount.negated(), this.currency); }
  abs(): Money { return new Money(this.amount.abs(), this.currency); }

  round(policy?: MoneyPolicy, decimals?: number): Money {
    return new Money(this.amount.toDecimalPlaces(decimals ?? decimalsOf(this.currency, policy), MODE[policy?.rounding ?? 'half-up']), this.currency);
  }

  isZero() { return this.amount.isZero(); }
  isNegative() { return this.amount.isNegative() && !this.amount.isZero(); }
  compare(o: Money): -1 | 0 | 1 { this.same(o); return this.amount.comparedTo(o.amount) as -1 | 0 | 1; }
  equals(o: Money): boolean { return o.currency === this.currency && this.amount.equals(o.amount); }

  /* Whole minor units; throws if the amount is not already rounded to them */
  toMinor(policy?: MoneyPolicy): bigint {
    const scaled = this.amount.times(new D(10).pow(decimalsOf(this.currency, policy)));
    if (!scaled.isInteger()) throw new Error(`${this.toString()} is not rounded to ${this.currency} minor units`);
    return BigInt(scaled.toFixed(0));
  }

  /* Database form (DECIMAL(24,4)): 4 decimals, no exponent */
  toStorage(): string { return this.amount.toFixed(4, D.ROUND_HALF_UP); }
  toString(policy?: MoneyPolicy): string { return `${this.amount.toFixed(decimalsOf(this.currency, policy))} ${this.currency}`; }
  toJSON() { return { amount: this.amount.toString(), currency: this.currency }; }
}

export function sum(list: readonly Money[], currency: string): Money {
  return list.reduce((a, b) => a.plus(b), Money.zero(currency));
}

/* Largest remainder (Hamilton) allocation (D-11): every share is a whole minor unit, the shares add up exactly to the
   (rounded) total, the leftover units go to the largest fractional parts, ties to the earlier position.
   Weights may be any non-negative decimals (quantities, percentages, amounts); a zero weight gets nothing. */
export function allocate(total: Money, weights: readonly DecimalLike[], policy?: MoneyPolicy): Money[] {
  const w = weights.map(dec);
  if (!w.length) throw new Error('allocate needs at least one weight');
  if (w.some((x) => x.isNegative())) throw new Error('weights must not be negative');
  const sumW = w.reduce((a, b) => a.plus(b), new D(0));
  if (sumW.isZero()) throw new Error('weights add up to zero');
  const places = decimalsOf(total.currency, policy);
  const unit = new D(10).pow(places);
  const rounded = total.round(policy);
  const sign = rounded.amount.isNegative() ? -1 : 1;
  const units = rounded.amount.abs().times(unit); // integer
  const exact = w.map((x) => units.times(x).div(sumW));
  const base = exact.map((x) => x.floor());
  let left = units.minus(base.reduce((a, b) => a.plus(b), new D(0))).toNumber();
  const order = exact.map((x, i) => ({ i, frac: x.minus(x.floor()) })).sort((a, b) => b.frac.comparedTo(a.frac) || a.i - b.i);
  for (let k = 0; left > 0; k = (k + 1) % order.length) { const j = order[k]!.i; if (!w[j]!.isZero()) { base[j] = base[j]!.plus(1); left--; } }
  return base.map((b) => Money.of(b.div(unit).times(sign), total.currency));
}

/* A percentage given as a fraction (0..1, CONVENTIONS 2), rounded with the policy */
export function percentOf(amount: Money, fraction: DecimalLike, policy?: MoneyPolicy): Money {
  return amount.times(fraction).round(policy);
}

/* Conversion with the stored rate (DECIMAL(24,10), D-60): the rate is never looked up here */
export function convert(amount: Money, rate: DecimalLike, to: string, policy?: MoneyPolicy): Money {
  return Money.of(amount.amount.times(dec(rate)), to).round(policy);
}
