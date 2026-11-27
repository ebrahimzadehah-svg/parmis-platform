/* Work calendars and deadline arithmetic (ADR-047 phase 2; docs/architecture/SLA_AND_DEADLINE_ENGINE.md). Every instant
   is UTC milliseconds; calendars speak in the local time of a place (IANA time zone), so working days, working hours,
   holidays and "same time N days later" follow that place, daylight-saving changes included. Pure: no clock is read.
   Statutory rules use their own trigger and unit (for example 48 calendar hours from the employer's awareness); a
   company's internal procedure never changes them. */

export type DurationUnit = 'minutes' | 'calendar-hours' | 'calendar-days' | 'working-hours' | 'working-days';
export const DURATION_UNITS: readonly DurationUnit[] = ['minutes', 'calendar-hours', 'calendar-days', 'working-hours', 'working-days'];

export interface WorkCalendar {
  timeZone: string;
  /* days of the week that are worked, in local time: 0 Sunday … 6 Saturday */
  workDays: readonly number[];
  /* working periods of a working day, local "HH:MM" (end after start, no overlap) */
  hours: readonly { start: string; end: string }[];
  /* local dates off work, and local dates worked although their weekday is not */
  holidays: readonly string[];
  extraWorkdays?: readonly string[];
}
/* a 24/7 calendar in UTC: calendar time is all that counts */
export const ALWAYS: WorkCalendar = { timeZone: 'UTC', workDays: [0, 1, 2, 3, 4, 5, 6], hours: [{ start: '00:00', end: '24:00' }], holidays: [] };

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY_MS = 24 * HOUR;
const fmts = new Map<string, Intl.DateTimeFormat>();
function fmt(tz: string): Intl.DateTimeFormat {
  let f = fmts.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', weekday: 'short' });
    fmts.set(tz, f);
  }
  return f;
}
export const isTimeZone = (tz: string) => { try { fmt(tz); return true; } catch { return false; } };

export interface LocalParts { y: number; m: number; d: number; h: number; mi: number; s: number; weekday: number; date: string }
const WD: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
/* the wall-clock reading of an instant at a place */
export function localParts(t: number, tz: string): LocalParts {
  const p: Record<string, string> = {};
  for (const x of fmt(tz).formatToParts(new Date(t))) p[x.type] = x.value;
  const y = Number(p.year), m = Number(p.month), d = Number(p.day);
  return { y, m, d, h: Number(p.hour), mi: Number(p.minute), s: Number(p.second), weekday: WD[p.weekday!] ?? 0, date: `${p.year}-${p.month}-${p.day}` };
}
/* the offset of a place from UTC at an instant, in ms (Paris in summer: +2 h) */
export function offsetAt(t: number, tz: string): number {
  const l = localParts(t, tz);
  return Date.UTC(l.y, l.m - 1, l.d, l.h, l.mi, l.s) - Math.floor(t / 1000) * 1000;
}
/* the instant a wall-clock time happens at a place; a time skipped by a daylight-saving change moves forward by the
   gap, a time that happens twice takes the first occurrence */
export function zonedTime(date: string, hhmm: string, tz: string): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, mi] = hhmm.split(':').map(Number) as [number, number];
  if (h === 24) return zonedTime(addDays(date, 1), '00:00', tz);
  const wall = Date.UTC(y, m - 1, d, h, mi);
  const o1 = offsetAt(wall - 14 * HOUR, tz); const o2 = offsetAt(wall + 14 * HOUR, tz);
  const a = wall - o1; const b = wall - o2;
  const fits = (t: number) => { const l = localParts(t, tz); return l.date === date.slice(0, 10) && l.h === h && l.mi === mi; };
  if (fits(a) && fits(b)) return Math.min(a, b);
  if (fits(a)) return a;
  if (fits(b)) return b;
  /* skipped (spring forward): the same distance after the change */
  return wall - Math.min(o1, o2);
}

export const addDays = (date: string, n: number) => new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) + n)).toISOString().slice(0, 10);
const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
export function isWorkday(date: string, cal: WorkCalendar): boolean {
  if (cal.extraWorkdays?.includes(date)) return true;
  if (cal.holidays.includes(date)) return false;
  return cal.workDays.includes(weekdayOf(date));
}
const toMin = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number) as [number, number]; return h * 60 + m; };
/* the working periods of a local date as instants, in order */
function periodsOf(date: string, cal: WorkCalendar): [number, number][] {
  if (!isWorkday(date, cal)) return [];
  return [...cal.hours].sort((a, b) => toMin(a.start) - toMin(b.start)).map((p) => [zonedTime(date, p.start, cal.timeZone), zonedTime(date, p.end, cal.timeZone)] as [number, number]).filter(([a, b]) => b > a);
}

export type CalendarIssue = { path: string; code: 'time-zone' | 'weekday' | 'hours' | 'overlap' | 'date' | 'no-work' };
export function checkCalendar(cal: WorkCalendar): CalendarIssue[] {
  const out: CalendarIssue[] = [];
  if (!isTimeZone(cal.timeZone)) out.push({ path: 'timeZone', code: 'time-zone' });
  if (cal.workDays.some((d) => !Number.isInteger(d) || d < 0 || d > 6)) out.push({ path: 'workDays', code: 'weekday' });
  const ok = (s: string) => /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(s);
  const hs = [...cal.hours].sort((a, b) => toMin(a.start) - toMin(b.start));
  hs.forEach((p, i) => {
    if (!ok(p.start) || !ok(p.end) || toMin(p.end) <= toMin(p.start)) out.push({ path: `hours.${i}`, code: 'hours' });
    else if (i > 0 && toMin(p.start) < toMin(hs[i - 1]!.end)) out.push({ path: `hours.${i}`, code: 'overlap' });
  });
  for (const k of ['holidays', 'extraWorkdays'] as const) (cal[k] ?? []).forEach((d, i) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) out.push({ path: `${k}.${i}`, code: 'date' }); });
  if (!cal.workDays.length && !(cal.extraWorkdays ?? []).length) out.push({ path: 'workDays', code: 'no-work' });
  if (!cal.hours.length) out.push({ path: 'hours', code: 'no-work' });
  return out;
}

const LIMIT_DAYS = 3660;
/* the instant after a duration from a start:
   - minutes and calendar hours: elapsed time, whatever the clocks do;
   - calendar days: the same local time N days later (a daylight-saving change does not move it by an hour);
   - working days: the same local time on the Nth following working day;
   - working hours: only time inside working periods counts (a start outside them waits for the next period). */
export function addDuration(start: number, amount: number, unit: DurationUnit, cal: WorkCalendar = ALWAYS): number {
  if (!(amount >= 0) || !Number.isFinite(amount)) throw new RangeError('amount');
  if (unit === 'minutes') return start + amount * MIN;
  if (unit === 'calendar-hours') return start + amount * HOUR;
  const l = localParts(start, cal.timeZone);
  const hhmm = `${String(l.h).padStart(2, '0')}:${String(l.mi).padStart(2, '0')}`;
  const sec = l.s * 1000 + (start % 1000 + 1000) % 1000;
  if (unit === 'calendar-days') return zonedTime(addDays(l.date, Math.round(amount)), hhmm, cal.timeZone) + sec;
  if (unit === 'working-days') {
    let date = l.date; let n = 0; let guard = 0;
    while (n < Math.round(amount)) { date = addDays(date, 1); if (isWorkday(date, cal)) n++; if (++guard > LIMIT_DAYS) throw new RangeError('calendar has no working day'); }
    return zonedTime(date, hhmm, cal.timeZone) + sec;
  }
  /* working hours */
  let left = amount * HOUR;
  if (left === 0) return nextWorkingInstant(start, cal);
  let date = addDays(l.date, -1);
  for (let guard = 0; guard < LIMIT_DAYS; guard++, date = addDays(date, 1)) {
    for (const [a, b] of periodsOf(date, cal)) {
      const from = Math.max(a, start);
      if (from >= b) continue;
      if (b - from >= left) return from + left;
      left -= b - from;
    }
  }
  throw new RangeError('calendar has no working time');
}
/* the first instant at or after t inside working time */
export function nextWorkingInstant(t: number, cal: WorkCalendar): number {
  let date = addDays(localParts(t, cal.timeZone).date, -1);
  for (let guard = 0; guard < LIMIT_DAYS; guard++, date = addDays(date, 1)) {
    for (const [a, b] of periodsOf(date, cal)) { if (b > t) return Math.max(a, t); }
  }
  throw new RangeError('calendar has no working time');
}
/* working time between two instants, in ms (for "5 h 40 min of working time left") */
export function workingBetween(from: number, to: number, cal: WorkCalendar): number {
  if (to <= from) return 0;
  let sum = 0; let date = addDays(localParts(from, cal.timeZone).date, -1);
  const last = addDays(localParts(to, cal.timeZone).date, 1);
  for (let guard = 0; guard < LIMIT_DAYS && date <= last; guard++, date = addDays(date, 1)) {
    for (const [a, b] of periodsOf(date, cal)) sum += Math.max(0, Math.min(b, to) - Math.max(a, from));
  }
  return sum;
}
/* the end of the local day of an instant (for "by the end of the day") */
export const endOfLocalDay = (t: number, tz: string) => zonedTime(addDays(localParts(t, tz).date, 1), '00:00', tz);

/* ---------------------------------------------------------------- deadline rules */

export type DeadlineKind = 'internal' | 'statutory' | 'contractual' | 'insurance' | 'investigation' | 'action';
export const DEADLINE_KINDS: readonly DeadlineKind[] = ['internal', 'statutory', 'contractual', 'insurance', 'investigation', 'action'];
/* what starts the clock; a statutory rule names the trigger the law uses */
export const DEADLINE_TRIGGERS = ['occurrence', 'discovery', 'employer-awareness', 'submission', 'classification', 'assignment', 'stage-start', 'previous-stage-done', 'regulatory-trigger', 'capa-approval'] as const;
export type DeadlineTrigger = (typeof DEADLINE_TRIGGERS)[number];
export interface DeadlineRule {
  amount: number; unit: DurationUnit; trigger: DeadlineTrigger;
  /* which calendar counts working time: the place's, the company's, or none (calendar time in UTC) */
  calendar?: 'place' | 'company' | 'none';
  /* move the result to the end of its local day */
  endOfDay?: boolean;
}
export function deadlineFor(rule: DeadlineRule, triggerAt: number, cal: WorkCalendar): number {
  const c = rule.calendar === 'none' ? { ...ALWAYS, timeZone: cal.timeZone } : cal;
  const t = addDuration(triggerAt, rule.amount, rule.unit, c);
  return rule.endOfDay ? endOfLocalDay(t, c.timeZone) - 1 : t;
}

/* what a clock shows: time left, or time overdue, never a percentage of elapsed time */
export function clock(due: number, now: number, doneAt: number | null = null): { state: 'done' | 'done-late' | 'running' | 'overdue'; ms: number } {
  if (doneAt !== null) return doneAt <= due ? { state: 'done', ms: due - doneAt } : { state: 'done-late', ms: doneAt - due };
  return now <= due ? { state: 'running', ms: due - now } : { state: 'overdue', ms: now - due };
}
