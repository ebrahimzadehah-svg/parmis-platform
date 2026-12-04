/* Prepaid expenses and deferred income spread over periods, step F-4c (ADR-069; FINANCE_DESIGN.md). Equal amounts per
   period, rounded to the book's decimals; the last period takes the remainder, so the parts add up to the total
   exactly. Each due period makes one voucher: an expense debits the expense and credits the prepayment; an income
   debits the deferred income and credits the revenue. Pure rules, exact decimals. */
import Decimal from 'decimal.js';
import type { PostTo, TreasuryLine } from './treasury';

export function amortizationPlan(total: string, periods: number, decimals: number): string[] {
  if (!Number.isInteger(periods) || periods < 1) return [];
  const t = new Decimal(total);
  const part = t.div(periods).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  const out = Array.from({ length: periods - 1 }, () => part);
  out.push(t.minus(part.times(periods - 1)));
  return out.map((x) => x.toFixed(decimals));
}
export type AmortizationKind = 'expense' | 'income';
export function amortizationLines(kind: AmortizationKind, amount: string, balance: PostTo, result: PostTo, description: string | null): TreasuryLine[] {
  const l = (to: PostTo, d: string, c: string) => ({ account: to.account, details: [0, 1, 2, 3].map((i) => to.details[i] ?? null), debit: d, credit: c, description });
  return kind === 'expense' ? [l(result, amount, '0'), l(balance, '0', amount)] : [l(balance, amount, '0'), l(result, '0', amount)];
}
