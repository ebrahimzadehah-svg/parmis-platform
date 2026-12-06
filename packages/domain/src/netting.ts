/* F-9c (TR-17): netting a party's receivable against its payable (a party that both buys from and sells to the
   company). One amount closes both sides: the payable is debited, the receivable credited, never more than either
   side still holds. It may also settle invoices on both sides — many sales invoices against many purchase invoices —
   each part within the invoice's open amount and the parts of a side within the netted amount. Pure rules. */
import Decimal from 'decimal.js';
import type { PostTo, TreasuryLine } from './treasury';

const ln = (p: PostTo, debit: string, credit: string, d: string | null): TreasuryLine => ({ account: p.account, details: [0, 1, 2, 3].map((i) => p.details[i] ?? null), debit, credit, description: d });

export interface NettingPart { id: string; open: string; amount: string }
export interface NettingInput { amount: string; receivableOpen: string; payableOpen: string; sales: NettingPart[]; purchases: NettingPart[] }
export type NettingIssue = 'amount' | 'over-receivable' | 'over-payable' | 'over-invoice' | 'over-amount';

/* why a netting cannot be made, or null. receivableOpen is the debit balance of the party on the receivable account,
   payableOpen the credit balance on the payable account. */
export function nettingIssue(n: NettingInput): NettingIssue | null {
  let a: Decimal;
  try { a = new Decimal(n.amount); } catch { return 'amount'; }
  if (a.lte(0)) return 'amount';
  if (a.gt(n.receivableOpen)) return 'over-receivable';
  if (a.gt(n.payableOpen)) return 'over-payable';
  for (const side of [n.sales, n.purchases]) {
    let sum = new Decimal(0);
    for (const p of side) {
      const x = new Decimal(p.amount || 0);
      if (x.lte(0)) return 'amount';
      if (x.gt(p.open)) return 'over-invoice';
      sum = sum.plus(x);
    }
    if (sum.gt(a)) return 'over-amount';
  }
  return null;
}

/* the voucher lines: payable debited, receivable credited, both under the party */
export function nettingLines(amount: string, receivable: PostTo, payable: PostTo, d: string | null): TreasuryLine[] {
  return [ln(payable, amount, '0', d), ln(receivable, '0', amount, d)];
}
