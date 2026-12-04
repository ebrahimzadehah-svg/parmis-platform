/* Fixed assets and their depreciation, step F-6c (ADR-073; FINANCE_DESIGN.md). Depreciation is booked per period of the
   book, from the period the asset enters service (or the next one, as the asset says). Straight line: (cost - residual)
   over the life in months, rounded to the book's decimals, the last period taking the remainder. Declining balance: a
   yearly rate on what is left (cost - depreciated), a twelfth each period, never below the residual value. Disposal:
   the cost and the accumulated depreciation leave the books, the proceeds come in, the difference is a gain or a loss.
   Pure rules, exact decimals. */
import Decimal from 'decimal.js';

export type DepreciationMethod = 'straight' | 'declining';
export interface AssetTerms { cost: string; residual: string; method: DepreciationMethod; lifeMonths: number | null; rate: string | null }
export interface AssetLine { account: string; details: (string | null)[]; debit: string; credit: string; description: string | null }

/* the amount of depreciation of the next period, given what is already depreciated (0 when nothing is left) */
export function nextDepreciation(a: AssetTerms, index: number, depreciated: string, decimals: number): string {
  const base = new Decimal(a.cost).minus(a.residual);
  const done = new Decimal(depreciated);
  const left = base.minus(done);
  if (left.lte(0)) return new Decimal(0).toFixed(decimals);
  let v: Decimal;
  if (a.method === 'straight') {
    const life = a.lifeMonths ?? 0;
    if (life < 1) return new Decimal(0).toFixed(decimals);
    v = index >= life - 1 ? left : base.div(life).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  } else {
    const rate = new Decimal(a.rate ?? 0);
    if (rate.lte(0)) return new Decimal(0).toFixed(decimals);
    v = new Decimal(a.cost).minus(done).times(rate).div(1200).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  }
  return Decimal.min(v, left).toFixed(decimals);
}

/* the depreciation lines of one asset for one period: the expense (with its details) debited, the accumulated credited */
export function depreciationLines(amount: string, expense: { account: string; details: readonly (string | null)[] }, accumulated: string, description: string | null): AssetLine[] {
  if (new Decimal(amount).isZero()) return [];
  return [
    { account: expense.account, details: [0, 1, 2, 3].map((i) => expense.details[i] ?? null), debit: amount, credit: '0', description },
    { account: accumulated, details: [null, null, null, null], debit: '0', credit: amount, description },
  ];
}

/* the disposal voucher: cost out, accumulated depreciation out, proceeds in, gain or loss for the difference */
export function disposalLines(d: { cost: string; accumulated: string; proceeds: string; assetAccount: string; accumulatedAccount: string; proceedsAccount: string | null; gainAccount: string; lossAccount: string }, decimals: number, description: string | null): { lines: AssetLine[]; result: string } {
  const none = [null, null, null, null];
  const cost = new Decimal(d.cost); const acc = new Decimal(d.accumulated); const proceeds = new Decimal(d.proceeds);
  const result = proceeds.minus(cost.minus(acc));
  const f = (x: Decimal) => x.toFixed(decimals);
  const lines: AssetLine[] = [];
  if (!acc.isZero()) lines.push({ account: d.accumulatedAccount, details: none, debit: f(acc), credit: '0', description });
  if (!proceeds.isZero() && d.proceedsAccount) lines.push({ account: d.proceedsAccount, details: none, debit: f(proceeds), credit: '0', description });
  lines.push({ account: d.assetAccount, details: none, debit: '0', credit: f(cost), description });
  if (result.gt(0)) lines.push({ account: d.gainAccount, details: none, debit: '0', credit: f(result), description });
  if (result.lt(0)) lines.push({ account: d.lossAccount, details: none, debit: f(result.neg()), credit: '0', description });
  return { lines, result: f(result) };
}
