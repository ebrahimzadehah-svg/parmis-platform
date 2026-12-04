/* Petty cash and its settlement, step F-4a (ADR-067; FINANCE_DESIGN.md). A custodian's expense claim: each line an
   expense (account, detail, amount, receipt); the claim never exceeds what the fund holds; accounting accepts or
   rejects each line with a reason; the accepted lines make one voucher: the expenses debited, the fund credited. Pure
   rules, exact decimals. */
import Decimal from 'decimal.js';
import type { PostTo, TreasuryLine } from './treasury';

export interface ClaimLine { date: string; description: string; amount: string; account: string; details?: (string | null)[]; receipt?: string | null; decision?: 'accepted' | 'rejected' | null; reason?: string | null }
export type ClaimIssue = { index: number; issue: 'amount' | 'description' | 'account' | 'date' | 'reason' };

const ISO = /^\d{4}-\d{2}-\d{2}$/;
/* the lines of a claim as written by the custodian */
export function claimIssues(lines: readonly ClaimLine[], decimals: number): ClaimIssue[] {
  const out: ClaimIssue[] = [];
  lines.forEach((l, i) => {
    let a: Decimal | null = null; try { a = new Decimal(l.amount); } catch { a = null; }
    if (!a || a.lte(0) || a.decimalPlaces() > decimals) out.push({ index: i, issue: 'amount' });
    if (!l.description.trim()) out.push({ index: i, issue: 'description' });
    if (!/^\d{2,20}$/.test(l.account)) out.push({ index: i, issue: 'account' });
    if (!ISO.test(l.date)) out.push({ index: i, issue: 'date' });
  });
  return out;
}
export const claimTotal = (lines: readonly ClaimLine[], only?: 'accepted') => lines.filter((l) => !only || l.decision === 'accepted').reduce((a, l) => a.plus(l.amount), new Decimal(0)).toString();

/* the review: every line decided, a rejected line with its reason */
export function reviewIssues(lines: readonly ClaimLine[]): ClaimIssue[] {
  const out: ClaimIssue[] = [];
  lines.forEach((l, i) => { if (l.decision !== 'accepted' && l.decision !== 'rejected') out.push({ index: i, issue: 'reason' }); else if (l.decision === 'rejected' && !(l.reason ?? '').trim()) out.push({ index: i, issue: 'reason' }); });
  return out;
}

/* the voucher of the accepted lines: each expense debited, the fund credited with their total */
export function claimVoucherLines(lines: readonly ClaimLine[], fund: PostTo, description: string | null): TreasuryLine[] {
  const acc = lines.filter((l) => l.decision === 'accepted');
  const total = claimTotal(acc);
  if (new Decimal(total).isZero()) return [];
  return [
    ...acc.map((l) => ({ account: l.account, details: [0, 1, 2, 3].map((i) => l.details?.[i] ?? null), debit: new Decimal(l.amount).toString(), credit: '0', description: `${l.description}${l.receipt ? ` · ${l.receipt}` : ''}`.slice(0, 500) })),
    { account: fund.account, details: [0, 1, 2, 3].map((i) => fund.details[i] ?? null), debit: '0', credit: total, description },
  ];
}

/* a fund under a fifth of its ceiling asks to be topped up */
export const needsTopUp = (balance: string, ceiling: string | null) => !!ceiling && new Decimal(ceiling).gt(0) && new Decimal(balance).lt(new Decimal(ceiling).div(5));
