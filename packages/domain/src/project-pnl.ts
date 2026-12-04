/* Profit and loss per project, step F-7a (ADR-075; FINANCE_DESIGN.md). From the posted lines of the result accounts in a
   range: a line belongs to the project whose detail it carries (at any of the four levels); the others are "without a
   project", so the projects and that row add up to the company's result exactly. Income is what the credit-nature
   accounts earn (credit - debit), expense what the debit-nature accounts cost (debit - credit). Pure rules, exact
   decimals. */
import Decimal from 'decimal.js';
import { kindOf, natureOf, type ChartStandard } from './ledger';

export interface PnlLine { account: string; details: readonly (string | null)[]; debit: string; credit: string }
export interface PnlRow { project: string | null; income: string; expense: string; result: string; margin: number | null; accounts: { account: string; income: string; expense: string }[] }

export function projectPnl(lines: readonly PnlLine[], projects: ReadonlySet<string>, standard: ChartStandard, decimals: number): { rows: PnlRow[]; total: { income: string; expense: string; result: string } } {
  const m = new Map<string | null, { income: Decimal; expense: Decimal; acc: Map<string, { income: Decimal; expense: Decimal }> }>();
  for (const l of lines) {
    if (kindOf(l.account, standard) !== 'result') continue;
    const project = l.details.find((d) => d !== null && projects.has(d)) ?? null;
    const row = m.get(project) ?? { income: new Decimal(0), expense: new Decimal(0), acc: new Map() };
    const a = row.acc.get(l.account) ?? { income: new Decimal(0), expense: new Decimal(0) };
    const net = new Decimal(l.debit).minus(l.credit);
    if (natureOf(l.account, standard) === 'credit') { row.income = row.income.minus(net); a.income = a.income.minus(net); }
    else { row.expense = row.expense.plus(net); a.expense = a.expense.plus(net); }
    row.acc.set(l.account, a); m.set(project, row);
  }
  const f = (x: Decimal) => x.toFixed(decimals);
  let ti = new Decimal(0); let te = new Decimal(0);
  const rows = [...m.entries()].map(([project, r]) => {
    ti = ti.plus(r.income); te = te.plus(r.expense);
    const result = r.income.minus(r.expense);
    return { project, income: f(r.income), expense: f(r.expense), result: f(result), margin: r.income.isZero() ? null : Number(result.div(r.income).times(100).toFixed(1)),
      accounts: [...r.acc.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([account, v]) => ({ account, income: f(v.income), expense: f(v.expense) })) };
  }).sort((a, b) => (a.project === null ? 1 : b.project === null ? -1 : a.project.localeCompare(b.project)));
  return { rows, total: { income: f(ti), expense: f(te), result: f(ti.minus(te)) } };
}
