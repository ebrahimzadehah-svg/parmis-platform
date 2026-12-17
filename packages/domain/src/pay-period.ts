/* Month keys of HR and payroll (ADR-097, HR-1): a Gregorian month `YYYY-MM` (kept as it always was) or a Persian month
   `P1405-09`, the payroll month of an Iranian employer (Labour Code art. 37: a 31-day month is paid 31 days). The days
   are always kept as Gregorian ISO dates; only the month that groups them changes. Conversion is the legacy one
   (legacy/dates.js), never a new one. Pure. */
import { dn2iso, dn2j, iso2dn, j2dn, jMonthLen } from './legacy/dates.js';

export type PeriodCalendar = 'persian' | 'gregorian';
export interface PayPeriod { key: string; calendar: PeriodCalendar; year: number; month: number; from: string; to: string; days: number }

const G = /^(\d{4})-(\d{2})$/;
const P = /^P(\d{4})-(\d{2})$/;

/** a month key read into its calendar, bounds and length; null when it is not one */
export function payPeriodOf(key: string): PayPeriod | null {
  let m = G.exec(key);
  if (m) {
    const y = Number(m[1]); const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return null;
    const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
    return { key, calendar: 'gregorian', year: y, month: mo, from: `${key}-01`, to: `${key}-${String(days).padStart(2, '0')}`, days };
  }
  m = P.exec(key);
  if (m) {
    const y = Number(m[1]); const mo = Number(m[2]);
    if (mo < 1 || mo > 12 || y < 1300 || y > 1500) return null;
    const days = jMonthLen(y, mo) as number;
    return { key, calendar: 'persian', year: y, month: mo, from: dn2iso(j2dn(y, mo, 1)) as string, to: dn2iso(j2dn(y, mo, days)) as string, days };
  }
  return null;
}

export const isPeriodKey = (key: string): boolean => payPeriodOf(key) !== null;

/** the dates of a month, oldest first */
export function periodDates(key: string): string[] {
  const p = payPeriodOf(key);
  if (!p) return [];
  const out: string[] = [];
  for (let dn = iso2dn(p.from) as number, end = iso2dn(p.to) as number; dn <= end; dn++) out.push(dn2iso(dn) as string);
  return out;
}

/** the month of a date in a calendar */
export function periodKeyOf(date: string, calendar: PeriodCalendar): string {
  if (calendar === 'gregorian') return date.slice(0, 7);
  const [y, m] = dn2j(iso2dn(date)) as [number, number, number];
  return `P${y}-${String(m).padStart(2, '0')}`;
}

export const periodContains = (key: string, date: string): boolean => { const p = payPeriodOf(key); return !!p && p.from <= date && date <= p.to; };

/** the month before or after (same calendar) */
export function periodShift(key: string, by: number): string | null {
  const p = payPeriodOf(key);
  if (!p) return null;
  const n = p.year * 12 + (p.month - 1) + by;
  const y = Math.floor(n / 12); const mo = (n % 12) + 1;
  return `${p.calendar === 'persian' ? 'P' : ''}${y}-${String(mo).padStart(2, '0')}`;
}

/** the Persian year of a Persian month key (payroll's tax year runs 1 Farvardin to the end of Esfand) */
export const persianYearOf = (key: string): number | null => { const p = payPeriodOf(key); return p?.calendar === 'persian' ? p.year : null; };

/** the bounds of a Persian year */
export function persianYear(y: number): { from: string; to: string; days: number } {
  const from = dn2iso(j2dn(y, 1, 1)) as string; const to = dn2iso(j2dn(y, 12, jMonthLen(y, 12))) as string;
  return { from, to, days: (iso2dn(to) as number) - (iso2dn(from) as number) + 1 };
}
