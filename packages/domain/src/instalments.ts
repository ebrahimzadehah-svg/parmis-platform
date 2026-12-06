/* F-9d (TR-22, TR-25): loans and their instalments — a bank loan or facility the company borrows, a loan it lends (to
   an employee) or a sale paid in instalments. One engine makes the schedule: a principal, a yearly rate, a number of
   instalments every N months from a first due date in the book's calendar, by one of three methods —
     annuity: equal instalments, interest on the balance still owed (the banks' formula);
     equal-principal: the same principal each time, interest on the balance, so instalments decrease;
     flat: interest on the whole principal for the whole term, spread evenly (common for staff loans).
   Amounts are rounded to the book's decimals; the last instalment takes what rounding left, so the principals add up
   exactly. Paying an instalment books principal, interest and any late penalty in one voucher. Pure rules, no I/O. */
import Decimal from 'decimal.js';
import type { PostTo, TreasuryLine } from './treasury';
import { firstDue, nextDue, type TemplateCalendar } from './voucher-template';
import { dn2iso, dn2j, dn2ymd, iso2dn } from './legacy/dates.js';

export type LoanDirection = 'borrowed' | 'lent';
export type LoanKind = 'bank' | 'employee' | 'sales' | 'other';
export type LoanMethod = 'annuity' | 'equal-principal' | 'flat';
export interface LoanScheduleInput { principal: string; ratePct: string; count: number; everyMonths: number; firstDue: string; method: LoanMethod; decimals: number; calendar: TemplateCalendar }
export interface Instalment { seq: number; dueOn: string; principal: string; interest: string; total: string; balance: string }

export type LoanScheduleIssue = 'principal' | 'rate' | 'count' | 'every' | 'date';
export function scheduleIssue(s: LoanScheduleInput): LoanScheduleIssue | null {
  try { if (new Decimal(s.principal).lte(0) || new Decimal(s.principal).decimalPlaces() > s.decimals) return 'principal'; } catch { return 'principal'; }
  try { const r = new Decimal(s.ratePct); if (r.lt(0) || r.gt(100)) return 'rate'; } catch { return 'rate'; }
  if (!Number.isInteger(s.count) || s.count < 1 || s.count > 600) return 'count';
  if (!Number.isInteger(s.everyMonths) || s.everyMonths < 1 || s.everyMonths > 12) return 'every';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.firstDue) || iso2dn(s.firstDue) === null || dn2iso(iso2dn(s.firstDue)!) !== s.firstDue) return 'date';
  return null;
}

/* the day of the month of a date in the book's calendar (the instalments fall on it, or the month's last day) */
const dayOf = (iso: string, cal: TemplateCalendar) => (cal === 'persian' ? dn2j(iso2dn(iso)!) : dn2ymd(iso2dn(iso)!))[2] as number;

export function loanSchedule(s: LoanScheduleInput): Instalment[] {
  const P = new Decimal(s.principal);
  const n = s.count;
  const i = new Decimal(s.ratePct).div(100).times(s.everyMonths).div(12);
  const rd = (x: Decimal) => x.toDecimalPlaces(s.decimals, Decimal.ROUND_HALF_UP);
  const rec = { everyMonths: s.everyMonths, day: dayOf(s.firstDue, s.calendar) };
  const dates: string[] = [firstDue(s.firstDue, rec, s.calendar)];
  for (let k = 1; k < n; k++) dates.push(nextDue(dates[k - 1]!, rec, s.calendar));
  /* the equal payment of an annuity (no rate: the principal split evenly) */
  const annuity = i.isZero() ? P.div(n) : P.times(i).div(new Decimal(1).minus(new Decimal(1).plus(i).pow(-n)));
  const flatInterest = rd(P.times(i).times(n));
  let bal = P; let flatLeft = flatInterest;
  const out: Instalment[] = [];
  for (let k = 0; k < n; k++) {
    const last = k === n - 1;
    let interest: Decimal; let principal: Decimal;
    if (s.method === 'flat') {
      interest = last ? flatLeft : rd(flatInterest.div(n));
      principal = last ? bal : rd(P.div(n));
      flatLeft = flatLeft.minus(interest);
    } else {
      interest = rd(bal.times(i));
      principal = last ? bal : s.method === 'annuity' ? rd(annuity).minus(interest) : rd(P.div(n));
    }
    if (principal.gt(bal)) principal = bal;
    if (principal.lt(0)) principal = new Decimal(0);
    bal = bal.minus(principal);
    out.push({ seq: k + 1, dueOn: dates[k]!, principal: principal.toFixed(s.decimals), interest: interest.toFixed(s.decimals), total: principal.plus(interest).toFixed(s.decimals), balance: bal.toFixed(s.decimals) });
  }
  return out;
}

/* the principal of open instalments falling due within `months` of a date: the current portion of a loan */
export function currentPortion(open: { dueOn: string; principal: string }[], at: string, months = 12): string {
  const lim = new Date(Date.parse(`${at}T00:00:00Z`)); lim.setUTCMonth(lim.getUTCMonth() + months);
  const l = lim.toISOString().slice(0, 10);
  return open.filter((x) => x.dueOn <= l).reduce((a, x) => a.plus(x.principal), new Decimal(0)).toString();
}

/* the default accounts of each chart (principal, interest, late penalty); France has no loan-receivable account in our
   base chart, the company picks one */
export function loanAccounts(direction: LoanDirection, kind: LoanKind, standard: 'ir' | 'fr'): { principal: string | null; interest: string; penalty: string } {
  if (standard === 'fr') return direction === 'borrowed' ? { principal: '164000', interest: '661100', penalty: '661100' } : { principal: null, interest: '661100', penalty: '661100' };
  if (direction === 'borrowed') return { principal: '221101', interest: '621001', penalty: '621003' };
  return { principal: kind === 'employee' ? '111302' : kind === 'sales' ? '111201' : '111302', interest: '621109', penalty: '621109' };
}

const ln = (p: PostTo, debit: string, credit: string, d: string | null): TreasuryLine => ({ account: p.account, details: [0, 1, 2, 3].map((i) => p.details[i] ?? null), debit, credit, description: d });

/* the money paid out (lent) or received (borrowed) at the start */
export function loanOpenLines(direction: LoanDirection, amount: string, loan: PostTo, bank: PostTo, d: string | null): TreasuryLine[] {
  return direction === 'borrowed' ? [ln(bank, amount, '0', d), ln(loan, '0', amount, d)] : [ln(loan, amount, '0', d), ln(bank, '0', amount, d)];
}

export interface InstalmentPay { principal: string; interest: string; penalty: string }
/* an instalment paid (borrowed: principal, interest and penalty out of the bank) or collected (lent: into the bank) */
export function instalmentLines(direction: LoanDirection, p: InstalmentPay, acc: { loan: PostTo; interest: PostTo; penalty: PostTo; bank: PostTo }, d: string | null): { lines: TreasuryLine[]; total: string } | { issue: 'amount' } {
  const parts: [PostTo, Decimal][] = [[acc.loan, new Decimal(p.principal || 0)], [acc.interest, new Decimal(p.interest || 0)], [acc.penalty, new Decimal(p.penalty || 0)]];
  if (parts.some(([, a]) => a.lt(0))) return { issue: 'amount' };
  const total = parts.reduce((a, [, x]) => a.plus(x), new Decimal(0));
  if (total.lte(0)) return { issue: 'amount' };
  const nz = parts.filter(([, a]) => a.gt(0));
  const lines = direction === 'borrowed'
    ? [...nz.map(([to, a]) => ln(to, a.toString(), '0', d)), ln(acc.bank, '0', total.toString(), d)]
    : [ln(acc.bank, total.toString(), '0', d), ...nz.map(([to, a]) => ln(to, '0', a.toString(), d))];
  return { lines, total: total.toString() };
}
