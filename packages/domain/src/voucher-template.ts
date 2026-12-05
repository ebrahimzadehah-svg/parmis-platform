/* GL-16 (F-8): voucher templates and recurring vouchers. A recurring template is due on a day of the month in the
   book's own calendar (Persian or Gregorian), every N months; a day past the month's end falls on its last day (the 31st
   of a 30-day month is the 30th). Nothing is made on its own: the due templates are listed and a person makes the
   voucher, which then goes through the usual steps. */
import { dn2iso, dn2j, dn2ymd, gMonthLen, iso2dn, j2dn, jMonthLen, ymd2dn } from './legacy/dates.js';

export type TemplateCalendar = 'persian' | 'gregorian';
export interface Recurrence { everyMonths: number; day: number }

const parts = (iso: string, cal: TemplateCalendar): [number, number, number] => (cal === 'persian' ? dn2j(iso2dn(iso)!) : dn2ymd(iso2dn(iso)!)) as [number, number, number];
const make = (y: number, m: number, d: number, cal: TemplateCalendar) => dn2iso(cal === 'persian' ? j2dn(y, m, d) : ymd2dn(y, m, d));
const len = (y: number, m: number, cal: TemplateCalendar) => (cal === 'persian' ? jMonthLen(y, m) : gMonthLen(y, m));

/* the day `day` of the month `add` months after the month of `iso` */
function dayOfMonth(iso: string, add: number, day: number, cal: TemplateCalendar): string {
  const [y0, m0] = parts(iso, cal);
  const k = y0 * 12 + (m0 - 1) + add;
  const y = Math.floor(k / 12); const m = (k % 12) + 1;
  return make(y, m, Math.min(day, len(y, m, cal)), cal);
}

/* the first due date on or after `from` */
export function firstDue(from: string, r: Recurrence, cal: TemplateCalendar): string {
  const here = dayOfMonth(from, 0, r.day, cal);
  return here >= from ? here : dayOfMonth(from, 1, r.day, cal);
}

/* the due date after `due` */
export function nextDue(due: string, r: Recurrence, cal: TemplateCalendar): string {
  return dayOfMonth(due, Math.max(1, r.everyMonths), r.day, cal);
}

export function validRecurrence(r: Recurrence | null): boolean {
  return r === null || (Number.isInteger(r.everyMonths) && r.everyMonths >= 1 && r.everyMonths <= 12 && Number.isInteger(r.day) && r.day >= 1 && r.day <= 31);
}
