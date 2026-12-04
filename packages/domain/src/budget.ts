/* Budgets and budget against actual, step F-7b (ADR-076; FINANCE_DESIGN.md). A budget line is an account of the result
   (and, when given, a project detail) with one amount per period of the fiscal year; a yearly amount is spread evenly,
   the last period taking the remainder. Against the actual of the posted lines, through a date: the budget of every
   period started by then (a period counts whole once it has begun), the actual, the difference and the share used. An
   expense above its budget, or an income below it, is unfavourable. Pure rules, exact decimals. */
import Decimal from 'decimal.js';
import { amortizationPlan } from './amortization';
import { kindOf, natureOf, type ChartStandard } from './ledger';

export interface BudgetLine { account: string; project: string | null; amounts: string[] }
export interface ActualLine { account: string; details: readonly (string | null)[]; debit: string; credit: string; date: string }
export interface BudgetRow { account: string; project: string | null; side: 'income' | 'expense'; annual: string; budget: string; actual: string; difference: string; used: number | null; unfavourable: boolean }

export const spreadBudget = (annual: string, periods: number, decimals: number) => amortizationPlan(annual, periods, decimals);

/* periods: the starts of the year's periods in order; through: the date of the comparison */
export function budgetVsActual(lines: readonly BudgetLine[], actual: readonly ActualLine[], periodStarts: readonly string[], through: string, projects: ReadonlySet<string>, standard: ChartStandard, decimals: number): { rows: BudgetRow[]; outside: { account: string; project: string | null; actual: string }[] } {
  const started = periodStarts.filter((s) => s <= through).length;
  const key = (a: string, p: string | null) => `${a}|${p ?? ''}`;
  const sideOf = (a: string): 'income' | 'expense' => (natureOf(a, standard) === 'credit' ? 'income' : 'expense');
  /* the actual per account and project (in the side's own sign: income positive, expense positive) */
  const act = new Map<string, Decimal>();
  for (const l of actual) {
    if (l.date > through || kindOf(l.account, standard) !== 'result') continue;
    const project = l.details.find((d) => d !== null && projects.has(d)) ?? null;
    const v = new Decimal(l.debit).minus(l.credit);
    const signed = sideOf(l.account) === 'income' ? v.neg() : v;
    /* once under its project, and (when it has one) once more under the account's "all projects" total */
    const keys = project ? [key(l.account, project), key(l.account, null) + '|all'] : [key(l.account, null)];
    for (const k of keys) act.set(k, (act.get(k) ?? new Decimal(0)).plus(signed));
  }
  const f = (x: Decimal) => x.toFixed(decimals);
  const used = new Set<string>();
  const rows = lines.map((b) => {
    const k = b.project === null ? key(b.account, null) : key(b.account, b.project);
    /* a line without a project compares with everything on the account (with or without a project) */
    const a = b.project === null ? (act.get(k) ?? new Decimal(0)).plus(act.get(k + '|all') ?? 0) : (act.get(k) ?? new Decimal(0));
    used.add(b.account + '|' + (b.project ?? '*'));
    const budget = b.amounts.slice(0, started).reduce((s, x) => s.plus(x), new Decimal(0));
    const annual = b.amounts.reduce((s, x) => s.plus(x), new Decimal(0));
    const side = sideOf(b.account);
    const diff = a.minus(budget);
    return { account: b.account, project: b.project, side, annual: f(annual), budget: f(budget), actual: f(a), difference: f(diff), used: budget.isZero() ? null : Number(a.div(budget).times(100).toFixed(1)), unfavourable: side === 'expense' ? diff.gt(0) : diff.lt(0) };
  });
  /* actual on accounts no budget line covers */
  const outside: { account: string; project: string | null; actual: string }[] = [];
  for (const [k, v] of act) {
    if (k.endsWith('|all') || v.isZero()) continue;
    const [account, p] = k.split('|') as [string, string];
    const project = p || null;
    if (used.has(account + '|*') || used.has(account + '|' + (project ?? '*'))) continue;
    outside.push({ account, project, actual: f(v) });
  }
  return { rows, outside: outside.sort((x, y) => x.account.localeCompare(y.account)) };
}
