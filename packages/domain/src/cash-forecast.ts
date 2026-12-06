/* F-9e (TR-21, TR-19): the cash forecast and the due calendar. From today's cash (banks and cash boxes, in the book's
   currency) and the dated money still to come in or go out — cheques received and issued, loan instalments, open
   invoices, approved payment requests, card receipts awaiting settlement — the forecast adds each period's ins and outs
   and carries the balance forward, so the first period that would go below zero shows. What is already past due is
   kept apart (it may still come or go any day), counted in the first period. Pure rules: amounts are decimal strings,
   positive in, negative out. */
import Decimal from 'decimal.js';
import { dn2iso, dn2j, dn2ymd, iso2dn, j2dn, ymd2dn } from './legacy/dates.js';
import type { TemplateCalendar } from './voucher-template';

export type CashKind = 'cheque-in' | 'cheque-out' | 'instalment-in' | 'instalment-out' | 'invoice-in' | 'invoice-out' | 'payment' | 'card';
export const CASH_KINDS: readonly CashKind[] = ['cheque-in', 'cheque-out', 'instalment-in', 'instalment-out', 'invoice-in', 'invoice-out', 'payment', 'card'];
export interface CashEvent { date: string; amount: string; kind: CashKind }
export type Bucket = 'day' | 'week' | 'month';
export interface ForecastRow { from: string; to: string; in: string; out: string; net: string; balance: string; byKind: Partial<Record<CashKind, string>> }
export interface Forecast { opening: string; overdue: { in: string; out: string; count: number }; rows: ForecastRow[]; closing: string; firstShort: string | null; lowest: { date: string; balance: string } }

const addDays = (iso: string, n: number) => dn2iso(iso2dn(iso)! + n);
/* the start of the next month after `iso` in the book's calendar */
function nextMonthStart(iso: string, cal: TemplateCalendar): string {
  const [y, m] = (cal === 'persian' ? dn2j(iso2dn(iso)!) : dn2ymd(iso2dn(iso)!)) as [number, number, number];
  const ny = m === 12 ? y + 1 : y; const nm = m === 12 ? 1 : m + 1;
  return dn2iso(cal === 'persian' ? j2dn(ny, nm, 1) : ymd2dn(ny, nm, 1));
}

/* the periods from `from` to `to` (both included): days, weeks of seven days from `from`, or the calendar's months */
export function forecastPeriods(from: string, to: string, bucket: Bucket, cal: TemplateCalendar): { from: string; to: string }[] {
  const out: { from: string; to: string }[] = [];
  let a = from;
  for (let guard = 0; a <= to && guard < 1000; guard++) {
    const next = bucket === 'day' ? addDays(a, 1) : bucket === 'week' ? addDays(a, 7) : nextMonthStart(a, cal);
    const b = addDays(next, -1);
    out.push({ from: a, to: b < to ? b : to });
    a = next;
  }
  return out;
}

export function cashForecast(opening: string, events: CashEvent[], from: string, to: string, bucket: Bucket, cal: TemplateCalendar, kinds: readonly CashKind[] = CASH_KINDS): Forecast {
  const on = new Set(kinds);
  const ev = events.filter((e) => on.has(e.kind) && e.date <= to);
  const late = ev.filter((e) => e.date < from);
  const z = new Decimal(0);
  const overdue = { in: late.filter((e) => new Decimal(e.amount).gt(0)).reduce((a, e) => a.plus(e.amount), z), out: late.filter((e) => new Decimal(e.amount).lt(0)).reduce((a, e) => a.plus(e.amount), z) };
  let bal = new Decimal(opening);
  let firstShort: string | null = null;
  let lowest = { date: from, balance: bal };
  const rows = forecastPeriods(from, to, bucket, cal).map((p, k) => {
    /* what is past due is counted in the first period */
    const mine = ev.filter((e) => (e.date >= p.from && e.date <= p.to) || (k === 0 && e.date < from));
    const inn = mine.filter((e) => new Decimal(e.amount).gt(0)).reduce((a, e) => a.plus(e.amount), z);
    const out = mine.filter((e) => new Decimal(e.amount).lt(0)).reduce((a, e) => a.plus(e.amount), z);
    const byKind: Partial<Record<CashKind, string>> = {};
    for (const e of mine) byKind[e.kind] = new Decimal(byKind[e.kind] ?? 0).plus(e.amount).toString();
    bal = bal.plus(inn).plus(out);
    if (bal.lt(0) && !firstShort) firstShort = p.from;
    if (bal.lt(lowest.balance)) lowest = { date: p.to, balance: bal };
    return { from: p.from, to: p.to, in: inn.toString(), out: out.neg().toString(), net: inn.plus(out).toString(), balance: bal.toString(), byKind };
  });
  return { opening: new Decimal(opening).toString(), overdue: { in: overdue.in.toString(), out: overdue.out.neg().toString(), count: late.length }, rows, closing: bal.toString(), firstShort, lowest: { date: lowest.date, balance: lowest.balance.toString() } };
}
