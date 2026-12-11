/* F-9h (TR-06, TR-10, TR-16, TR-20): working with many cheques at once. Pure rules, exact decimals.
   - A series of cheques (TR-06): a first number and a count, a first due date and the months between, one amount each
     or a total split evenly (the last takes the rounding), as one receives or issues instalment cheques.
   - The average due date (TR-16, «راس‌گیری»): each cheque's days from a base day weighted by its amount; the day that
     carries the same weight. Used to agree one date for many cheques.
   - The cheque report (TR-20): received cheques in hand (and bounced back into hand), at the bank for collection, and
     the company's own cheques not yet cleared, each split into due (on or before a day) and not yet due. */
import Decimal from 'decimal.js';
import { nextDue, type TemplateCalendar } from './voucher-template';
import { dn2j, dn2ymd, iso2dn } from './legacy/dates.js';

export interface SeriesInput { firstNumber: string; count: number; firstDue: string; everyMonths: number; amount?: string | null; total?: string | null }
export interface SeriesRow { number: string; dueDate: string; amount: string }
export type SeriesIssue = 'number' | 'count' | 'date' | 'months' | 'amount';

/* the next number of a leaf, keeping its leading zeros (000981 → 000982) */
export function nextNumber(n: string, by: number): string {
  const v = (BigInt(n) + BigInt(by)).toString();
  return v.length >= n.length ? v : v.padStart(n.length, '0');
}
/* a day some months later, on the same day of the month or the month's last day */
function plusMonths(iso: string, months: number): string {
  const [y, m, d] = iso.split('-').map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  return `${first.getUTCFullYear()}-${String(first.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}
/* F-9m (audit AU-H1): the months are the book's: an Iranian series steps in Persian months (10 Shahrivar → 10 Mehr …,
   31 Shahrivar → 30 Mehr), a French one in Gregorian months */
export function chequeSeries(s: SeriesInput, decimals: number, calendar: TemplateCalendar = 'gregorian'): { rows: SeriesRow[] } | { issue: SeriesIssue } {
  if (!/^\d{1,20}$/.test(s.firstNumber)) return { issue: 'number' };
  if (!Number.isInteger(s.count) || s.count < 1 || s.count > 120) return { issue: 'count' };
  /* a real day: read back the same (2026-02-30 is not one) */
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s.firstDue) || Number.isNaN(Date.parse(`${s.firstDue}T00:00:00Z`)) || new Date(`${s.firstDue}T00:00:00Z`).toISOString().slice(0, 10) !== s.firstDue) return { issue: 'date' };
  if (!Number.isInteger(s.everyMonths) || s.everyMonths < 0 || s.everyMonths > 24 || (s.count > 1 && s.everyMonths === 0)) return { issue: 'months' };
  const ok = (v: string | null | undefined) => !!v && /^\d{1,20}(\.\d{1,4})?$/.test(v) && new Decimal(v).gt(0) && new Decimal(v).decimalPlaces() <= decimals;
  let amounts: Decimal[];
  if (s.amount) {
    if (!ok(s.amount)) return { issue: 'amount' };
    amounts = Array.from({ length: s.count }, () => new Decimal(s.amount!));
  } else {
    if (!ok(s.total)) return { issue: 'amount' };
    const total = new Decimal(s.total!);
    const each = total.div(s.count).toDecimalPlaces(decimals, Decimal.ROUND_DOWN);
    if (each.lte(0)) return { issue: 'amount' };
    amounts = Array.from({ length: s.count }, (_, i) => (i === s.count - 1 ? total.minus(each.times(s.count - 1)) : each));
  }
  const day = (calendar === 'persian' ? dn2j(iso2dn(s.firstDue)!) : dn2ymd(iso2dn(s.firstDue)!))[2] as number;
  const dates: string[] = [s.firstDue];
  for (let i = 1; i < s.count; i++) dates.push(calendar === 'persian' ? nextDue(dates[i - 1]!, { everyMonths: s.everyMonths, day }, calendar) : plusMonths(s.firstDue, i * s.everyMonths));
  return { rows: amounts.map((a, i) => ({ number: nextNumber(s.firstNumber, i), dueDate: dates[i]!, amount: a.toFixed(decimals) })) };
}

/* the average due date of cheques, weighted by amount, to the nearest day (half a day rounds up); null for none */
export function averageDue(items: readonly { dueDate: string; amount: string }[]): string | null {
  const total = items.reduce((t, x) => t.plus(x.amount), new Decimal(0));
  if (!items.length || total.lte(0)) return null;
  const dayOf = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);
  const base = Math.min(...items.map((x) => dayOf(x.dueDate)));
  const w = items.reduce((t, x) => t.plus(new Decimal(x.amount).times(dayOf(x.dueDate) - base)), new Decimal(0));
  const days = w.div(total).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  return new Date((base + days) * 86_400_000).toISOString().slice(0, 10);
}

export type ReportGroup = 'in-hand' | 'at-bank' | 'payable';
export interface ReportCell { count: number; amount: string }
export interface ChequeReportRow { group: ReportGroup; due: ReportCell; notDue: ReportCell; total: ReportCell; averageDue: string | null }
/* the cheques still held or owed, by where they are and whether they are due on the given day */
export function chequeReport(items: readonly { direction: 'received' | 'issued'; state: string; dueDate: string; amount: string }[], day: string, decimals: number): ChequeReportRow[] {
  const groupOf = (x: { direction: string; state: string }): ReportGroup | null =>
    x.direction === 'received' ? (x.state === 'in-hand' || x.state === 'bounced' ? 'in-hand' : x.state === 'in-collection' ? 'at-bank' : null) : x.state === 'issued' ? 'payable' : null;
  const cell = (xs: readonly { amount: string }[]): ReportCell => ({ count: xs.length, amount: xs.reduce((t, x) => t.plus(x.amount), new Decimal(0)).toFixed(decimals) });
  return (['in-hand', 'at-bank', 'payable'] as ReportGroup[]).map((g) => {
    const mine = items.filter((x) => groupOf(x) === g);
    return { group: g, due: cell(mine.filter((x) => x.dueDate <= day)), notDue: cell(mine.filter((x) => x.dueDate > day)), total: cell(mine), averageDue: averageDue(mine) };
  });
}

/* the exact sum of amounts (decimal strings), at the book's decimals */
export const sumAmounts = (xs: readonly string[], decimals: number): string => xs.reduce((t, x) => t.plus(x || 0), new Decimal(0)).toFixed(decimals);
