/* Project costs into the books, step F-5a (ADR-070; FINANCE_DESIGN.md). A cost recorded on a project (project-controls)
   becomes one system voucher of the legal entity that owns the project: the rule of the most specific mapping
   (project and cost account, then project, then cost account, then the default) gives the debit account (or the advance
   account for an advance) and the credit account; the project's detail goes on the debit line. What was booked is kept;
   when the cost changes or is removed afterwards, the correction is the difference between what is booked and what
   should be, netted per account and details. Pure rules, exact decimals. */
import Decimal from 'decimal.js';
import type { TreasuryLine } from './treasury';

export interface CostRule { projectId: string | null; costCode: string | null; debitAccount: string; advanceAccount: string | null; creditAccount: string; projectDetail: boolean }
export interface FedCost { id: string; projectId: string; projectCode: string; date: string; amount: string; currency: string; costCode: string | null; description: string; vendor: string | null; reference: string | null; advance: boolean }

/* the most specific active rule: project and code, project, code, default */
export function costRuleFor<R extends CostRule>(rules: readonly R[], projectId: string, costCode: string | null): R | null {
  const rank = (r: R) => {
    if (r.projectId !== null && r.projectId !== projectId) return -1;
    if (r.costCode !== null && r.costCode !== costCode) return -1;
    return (r.projectId !== null ? 2 : 0) + (r.costCode !== null ? 1 : 0);
  };
  let best: R | null = null; let score = -1;
  for (const r of rules) { const s = rank(r); if (s > score) { best = r; score = s; } }
  return best;
}

export const projectDetailCode = (projectCode: string) => `PRJ-${projectCode}`.slice(0, 20);

/* what a cost is booked as: the expense (or advance) debited, the credit account credited */
export function costVoucherLines(cost: FedCost, rule: CostRule, decimals: number): TreasuryLine[] | null {
  const amount = new Decimal(cost.amount);
  if (amount.isZero() || amount.decimalPlaces() > decimals) return null;
  const debit = cost.advance ? rule.advanceAccount : rule.debitAccount;
  if (!debit) return null;
  const text = [cost.description, cost.vendor, cost.reference].filter(Boolean).join(' · ').slice(0, 500) || null;
  const d = rule.projectDetail ? [projectDetailCode(cost.projectCode), null, null, null] : [null, null, null, null];
  const a = amount.abs().toFixed(decimals);
  const pos = amount.gt(0);
  return [
    { account: debit, details: d, debit: pos ? a : '0', credit: pos ? '0' : a, description: text },
    { account: rule.creditAccount, details: [null, null, null, null], debit: pos ? '0' : a, credit: pos ? a : '0', description: text },
  ];
}

/* the fingerprint of a cost as booked: a change of any of these asks for a correction */
export const costSignature = (c: FedCost) => [c.date, new Decimal(c.amount).toString(), c.currency, c.costCode ?? '', c.advance ? 1 : 0, c.projectId].join('|');

/* the correction from what is booked to what should be (empty when they agree), netted per account and details */
export function costCorrectionLines(booked: readonly TreasuryLine[], should: readonly TreasuryLine[], decimals: number, description: string | null): TreasuryLine[] {
  const net = new Map<string, { account: string; details: (string | null)[]; v: Decimal }>();
  const add = (l: TreasuryLine, sign: 1 | -1) => {
    const k = `${l.account}|${l.details.join('|')}`;
    const cur = net.get(k) ?? { account: l.account, details: [...l.details], v: new Decimal(0) };
    cur.v = cur.v.plus(new Decimal(l.debit).minus(l.credit).times(sign));
    net.set(k, cur);
  };
  booked.forEach((l) => add(l, -1));
  should.forEach((l) => add(l, 1));
  return [...net.values()].filter((x) => !x.v.isZero()).map((x) => ({ account: x.account, details: x.details, debit: x.v.gt(0) ? x.v.toFixed(decimals) : '0', credit: x.v.lt(0) ? x.v.abs().toFixed(decimals) : '0', description }));
}

export type CostState = 'ready' | 'booked' | 'changed' | 'removed' | 'no-rule' | 'currency' | 'invalid';
