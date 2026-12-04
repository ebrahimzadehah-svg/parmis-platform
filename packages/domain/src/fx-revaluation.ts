/* Revaluation of foreign-currency accounts, step F-6b (ADR-072; FINANCE_DESIGN.md; IAS 21 principle, text not read).
   Only the accounts the chart marks with a foreign currency (bank, cash box, notes and payables in currency: monetary
   items) are revalued. Per account, details and currency: the currency balance times the rate of the date gives what
   the balance should be in the book's currency; the difference with the book balance is the adjustment. A rise of an
   asset or a fall of a liability is a gain, the opposite a loss. The adjustment lines carry no currency (the currency
   balance does not move), so a second run at the same rate finds nothing. Pure rules, exact decimals. */
import Decimal from 'decimal.js';

export interface FxPosition { account: string; details: readonly (string | null)[]; currency: string; fx: string; book: string }
export interface FxAdjustment extends FxPosition { rate: string; target: string; adjustment: string }
export interface FxLine { account: string; details: (string | null)[]; debit: string; credit: string; description: string | null }

/* the signed currency amount of a stored line (its amount is positive, on the line's side) */
export const signedFx = (debit: string, credit: string, fxAmount: string) => (new Decimal(debit).gt(new Decimal(credit)) ? new Decimal(fxAmount) : new Decimal(fxAmount).neg()).toString();

export function fxAdjustments(positions: readonly FxPosition[], rates: Readonly<Record<string, string>>, decimals: number): { items: FxAdjustment[]; missing: string[] } {
  const missing = [...new Set(positions.filter((p) => !rates[p.currency] || !new Decimal(rates[p.currency]!).gt(0)).map((p) => p.currency))].sort();
  if (missing.length) return { items: [], missing };
  const items = positions.map((p) => {
    const rate = rates[p.currency]!;
    const target = new Decimal(p.fx).times(rate).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
    return { ...p, rate, target: target.toFixed(decimals), adjustment: target.minus(p.book).toFixed(decimals) };
  });
  return { items, missing: [] };
}

/* the voucher: each account adjusted with its details; gains and losses on their accounts (netted when they are one) */
export function fxVoucherLines(items: readonly FxAdjustment[], gainAccount: string, lossAccount: string, decimals: number, description: string | null): FxLine[] {
  const out: FxLine[] = [];
  let gain = new Decimal(0); let loss = new Decimal(0);
  for (const a of items) {
    const v = new Decimal(a.adjustment);
    if (v.isZero()) continue;
    out.push({ account: a.account, details: [0, 1, 2, 3].map((i) => a.details[i] ?? null), debit: v.gt(0) ? v.toFixed(decimals) : '0', credit: v.lt(0) ? v.neg().toFixed(decimals) : '0', description });
    if (v.gt(0)) gain = gain.plus(v); else loss = loss.plus(v.neg());
  }
  if (!out.length) return [];
  const none = [null, null, null, null];
  if (gainAccount === lossAccount) {
    const net = gain.minus(loss);
    if (!net.isZero()) out.push({ account: gainAccount, details: none, debit: net.lt(0) ? net.neg().toFixed(decimals) : '0', credit: net.gt(0) ? net.toFixed(decimals) : '0', description });
    else return [];
  } else {
    if (gain.gt(0)) out.push({ account: gainAccount, details: none, debit: '0', credit: gain.toFixed(decimals), description });
    if (loss.gt(0)) out.push({ account: lossAccount, details: none, debit: loss.toFixed(decimals), credit: '0', description });
  }
  return out;
}
