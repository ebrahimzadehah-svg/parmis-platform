/* GL-14 (F-8): a voucher printed in summary at a higher level of the chart (the general ledger): the lines of the same
   parent account and the same side are added together, in the order they first appear. Debit and credit are never netted,
   so the summary shows the same movement as the voucher and still balances. */
import Decimal from 'decimal.js';

export interface PrintLine { account: string; debit: string; credit: string }
export interface SummaryLine { account: string; debit: string; credit: string; lines: number }

export function summarizeVoucher(lines: readonly PrintLine[], parentOf: (account: string) => string, decimals = 0): SummaryLine[] {
  const out = new Map<string, { account: string; debit: Decimal; credit: Decimal; lines: number }>();
  for (const l of lines) {
    const debit = new Decimal(l.debit || 0); const credit = new Decimal(l.credit || 0);
    const side = debit.gt(0) ? 'd' : 'c';
    const account = parentOf(l.account);
    const key = `${account}|${side}`;
    const cur = out.get(key) ?? { account, debit: new Decimal(0), credit: new Decimal(0), lines: 0 };
    cur.debit = cur.debit.plus(debit); cur.credit = cur.credit.plus(credit); cur.lines += 1;
    out.set(key, cur);
  }
  return [...out.values()].map((x) => ({ account: x.account, debit: x.debit.toFixed(decimals), credit: x.credit.toFixed(decimals), lines: x.lines }));
}
