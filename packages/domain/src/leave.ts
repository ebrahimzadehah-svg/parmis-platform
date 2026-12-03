/* Leave balance (ADR-057, H-1), pure rules.
   A balance is a ledger: the opening balance HR enters, the leave taken (deducted when approved, given back when the
   form is voided) and adjustments with a reason. What a person earns is not written by a nightly job: it follows from
   the company's rule and the start date, so it is computed when read (the same answer every time).
   The country values below are a starting point marked "draft, not reviewed by a specialist": the company edits them,
   and nothing here is legal advice or the text of a law. */
import { isWorkday, type WorkCalendar } from './calendar';

export type LeaveAccrual = 'monthly' | 'yearly';
export interface LeavePolicy {
  type: string;
  /* days earned in a full year */
  annualDays: number;
  /* monthly: earned at the end of each full month; yearly: at the start of each year (the first year in proportion) */
  accrual: LeaveAccrual;
  /* true: every calendar day of a leave counts; false: only the working days of the company's calendar */
  countHolidays: boolean;
  /* warn: a request beyond the balance is shown as such; block: it cannot be sent */
  enforce: 'warn' | 'block';
}

/* draft starting values by country (company edits them; a specialist confirms) */
export const LEAVE_PACKS: Readonly<Record<string, readonly LeavePolicy[]>> = {
  IR: [{ type: 'annual', annualDays: 26, accrual: 'monthly', countHolidays: false, enforce: 'warn' }],
  FR: [{ type: 'annual', annualDays: 25, accrual: 'monthly', countHolidays: false, enforce: 'warn' }],
};
export const DEFAULT_LEAVE_PACK: readonly LeavePolicy[] = [{ type: 'annual', annualDays: 20, accrual: 'monthly', countHolidays: false, enforce: 'warn' }];

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const addDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

/* the days a leave from…to (inclusive) takes from the balance */
export function leaveDays(from: string, to: string | null, cal: WorkCalendar | null, countHolidays: boolean): number {
  if (!ISO.test(from)) return 0;
  const end = to && ISO.test(to) && to >= from ? to : from;
  let n = 0;
  for (let d = from, guard = 0; d <= end && guard < 400; d = addDay(d), guard++) if (countHolidays || !cal || isWorkday(d, cal)) n++;
  return n;
}

/* months between two dates, counting only full months (a month started on the 1st and ended) */
function fullMonths(start: string, asOf: string): number {
  const [sy, sm, sd] = start.split('-').map(Number) as [number, number, number];
  const [ay, am, ad] = asOf.split('-').map(Number) as [number, number, number];
  let m = (ay - sy) * 12 + (am - sm);
  if (ad < sd) m -= 1;
  return Math.max(0, m);
}

/* what a person has earned by asOf, from max(hire date, rule start) */
export function leaveEarned(p: Pick<LeavePolicy, 'annualDays' | 'accrual'>, start: string, asOf: string): number {
  if (!ISO.test(start) || !ISO.test(asOf) || asOf < start) return 0;
  if (p.accrual === 'monthly') return round2((p.annualDays / 12) * fullMonths(start, asOf));
  /* yearly: the first year in proportion to the months left, each later year in full */
  const sy = Number(start.slice(0, 4)); const ay = Number(asOf.slice(0, 4)); const sm = Number(start.slice(5, 7));
  const first = (p.annualDays * (12 - sm + 1)) / 12;
  return round2(first + p.annualDays * (ay - sy));
}

export interface LedgerLine { days: number }
/* balance = earned + every ledger line (opening +, taken −, returned +, adjustments ±) */
export function leaveBalance(p: Pick<LeavePolicy, 'annualDays' | 'accrual'>, start: string | null, asOf: string, ledger: readonly LedgerLine[]): { earned: number; ledger: number; balance: number } {
  const earned = start ? leaveEarned(p, start, asOf) : 0;
  const l = round2(ledger.reduce((s, x) => s + x.days, 0));
  return { earned, ledger: l, balance: round2(earned + l) };
}
