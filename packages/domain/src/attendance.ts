/* Daily attendance (ADR-058, H-2), pure rules. Only facts are stored: presence from approved daily site reports and the
   group entry of the administration (present by default; absent or sick as exceptions). The status of a person's day
   is computed from them, the company's calendar, the leave register and approved trip orders. When two sources do not
   agree the day is a conflict for a person to settle: nothing picks one by itself. */
import { isWorkday, type WorkCalendar } from './calendar';
import { periodDates } from './pay-period';

export type AttendanceFactKind = 'present' | 'absent' | 'sick';
export type AttendanceSource = 'site-report' | 'group-entry' | 'device';
/* incomplete: a time-clock punch that could not be paired (ADR-060): the person was there, the hours are unknown */
export interface AttendanceFact { kind: AttendanceFactKind; hours: number | null; source: AttendanceSource; incomplete?: boolean }
/* not-employed (ADR-097, HR-3): a day before the person's hire or after their end, neither unrecorded nor absent */
export type DayStatus = 'present' | 'absent' | 'sick' | 'leave' | 'mission' | 'off' | 'unrecorded' | 'not-employed';
export type DayConflict = 'present-on-leave' | 'present-on-mission' | 'absent-but-reported' | 'sick-but-reported' | 'absent-but-clocked' | 'hours-differ' | 'clock-incomplete' | 'changed-after-decision';
/* two sources that both say present differ by at least this many hours: a conflict, never silently certified (AUD-006) */
export const HOURS_TOLERANCE = 0.25;
/* conflict: the first reason (kept for the grid); conflicts: every reason of the day at once (ADR-061). resolved: a
   decision with a reason settled the day; stale: a decision exists but a source changed after it, so it no longer
   applies and the day is an exception again */
export interface DayView { status: DayStatus; hours: number | null; conflict: DayConflict | null; conflicts: DayConflict[]; restDay: boolean; sources: AttendanceSource[]; resolved: boolean; stale: boolean;
  /* F-073 (HR-2): what the day holds beyond its normal hours (work-hours.ts), set by the attendance service when known */
  overtime?: number; night?: number }
/* ADR-061: the decision of a line manager or HR on a day, bound to the sources it was taken on */
export type ResolvedStatus = 'present' | 'absent' | 'sick' | 'leave' | 'mission' | 'off';
export interface DayResolution { status: ResolvedStatus; hours: number | null; signature: string }

/* the fingerprint of what a day's sources say (order-free): a decision taken on it holds while it stays the same */
export function daySignature(facts: readonly AttendanceFact[], onLeave: boolean, onMission: boolean): string {
  const f = facts.map((x) => `${x.source}:${x.kind}:${x.hours ?? '-'}:${x.incomplete ? 'i' : ''}`).sort();
  return `${f.join('|')}#L${onLeave ? 1 : 0}M${onMission ? 1 : 0}`;
}

export function attendanceDay(date: string, cal: WorkCalendar | null, facts: readonly AttendanceFact[], onLeave: boolean, onMission: boolean, resolution: DayResolution | null = null): DayView {
  const workday = cal ? isWorkday(date, cal) : true;
  const sources = [...new Set(facts.map((f) => f.source))];
  const present = facts.filter((f) => f.kind === 'present');
  const reported = present.some((f) => f.source === 'site-report');
  const device = present.filter((f) => f.source === 'device');
  const clocked = device.length > 0;
  const absent = facts.find((f) => f.kind === 'absent' || f.kind === 'sick');
  /* hours (AUD-006): each approved daily report is its own assignment, so reports add up; the group entry is another
     observation of the same day, so it is compared with them, never added: when both say present and differ, it is a
     conflict for a person to settle; nothing is certified silently. The time clock (ADR-060) is a third observation:
     its hours stand when there is no report, and it is compared with the group entry, never added */
  const siteHours = present.filter((f) => f.source === 'site-report').reduce((a, f) => a + (f.hours ?? 0), 0);
  const deviceHours = device.reduce((a, f) => a + (f.hours ?? 0), 0);
  const group = present.find((f) => f.source === 'group-entry');
  const hasSite = reported;
  const hours = !present.length ? null : hasSite ? (siteHours || null) : clocked ? (deviceHours || null) : (group?.hours ?? null);
  const far = (a: number, b: number) => Math.abs(a - b) >= HOURS_TOLERANCE;
  const groupHours = group && group.hours !== null ? group.hours : null;
  const differ = groupHours !== null && ((hasSite && far(groupHours, siteHours)) || (clocked && !device.some((f) => f.incomplete) && far(groupHours, deviceHours)));
  const conflicts: DayConflict[] = [];
  if (present.length && onLeave) conflicts.push('present-on-leave');
  if (present.length && onMission) conflicts.push('present-on-mission');
  if (absent && reported) conflicts.push(absent.kind === 'sick' ? 'sick-but-reported' : 'absent-but-reported');
  if (absent && clocked) conflicts.push('absent-but-clocked');
  if (device.some((f) => f.incomplete)) conflicts.push('clock-incomplete');
  if (differ) conflicts.push('hours-differ');
  /* ADR-061: a decision taken on exactly these sources settles the day; once a source changes it no longer applies */
  if (resolution) {
    if (resolution.signature === daySignature(facts, onLeave, onMission)) {
      const st = resolution.status;
      return { status: st, hours: st === 'present' ? resolution.hours : null, conflict: null, conflicts: [], restDay: st === 'present' && !workday, sources, resolved: true, stale: false };
    }
  }
  const stale = !!resolution;
  if (stale) conflicts.push('changed-after-decision');
  const conflict: DayConflict | null = conflicts[0] ?? null;
  let status: DayStatus;
  if (present.length && !(absent && !reported && !clocked)) status = 'present';
  /* F-071: an absence on a day that is not worked (a rotation's rest day, a weekly rest) is a day off, never an absence;
     sick leave stays sick leave (social security pays it) */
  else if (absent) status = absent.kind === 'absent' && !workday ? 'off' : absent.kind;
  else if (onLeave) status = 'leave';
  else if (onMission) status = 'mission';
  else status = workday ? 'unrecorded' : 'off';
  /* a stale decision makes the day an exception again, even when the sources alone would not conflict */
  return { status, hours: status === 'present' ? hours : null, conflict, conflicts, restDay: status === 'present' && !workday, sources, resolved: false, stale };
}

/* the dates of a month, for the monthly sheet: a Gregorian `YYYY-MM` or a Persian `P1405-09` (ADR-097, HR-1) */
export function monthDates(month: string): string[] { return periodDates(month); }

/* ADR-097 (HR-3): the day of a person outside their employment (before the hire, after the end) */
export const NOT_EMPLOYED: DayView = { status: 'not-employed', hours: null, conflict: null, conflicts: [], restDay: false, sources: [], resolved: false, stale: false };
export const employedOn = (d: string, hire: string | null, end: string | null): boolean => (!hire || hire <= d) && (!end || d <= end);

/* ADR-059 (H-3): the summary of a person's month, from their days */
/* notEmployed (HR-3), overtimeHours and nightHours (F-073) are present only when above zero, so the summaries approved
   before them keep comparing equal */
export interface MonthSummary { worked: number; hours: number; restDayHours: number; absent: number; sick: number; leave: number; mission: number; off: number; unrecorded: number; conflicts: number; notEmployed?: number; overtimeHours?: number; nightHours?: number }
export function monthSummary(days: readonly DayView[]): MonthSummary {
  const s: MonthSummary = { worked: 0, hours: 0, restDayHours: 0, absent: 0, sick: 0, leave: 0, mission: 0, off: 0, unrecorded: 0, conflicts: 0 };
  for (const d of days) {
    if (d.conflict) s.conflicts++;
    if (d.status === 'present') {
      s.worked++; s.hours += d.hours ?? 0; if (d.restDay) s.restDayHours += d.hours ?? 0;
      if (d.overtime) s.overtimeHours = (s.overtimeHours ?? 0) + d.overtime;
      if (d.night) s.nightHours = (s.nightHours ?? 0) + d.night;
    }
    else if (d.status === 'absent') s.absent++;
    else if (d.status === 'sick') s.sick++;
    else if (d.status === 'leave') s.leave++;
    else if (d.status === 'mission') s.mission++;
    else if (d.status === 'off') s.off++;
    else if (d.status === 'not-employed') s.notEmployed = (s.notEmployed ?? 0) + 1;
    else s.unrecorded++;
  }
  s.hours = Math.round(s.hours * 10) / 10; s.restDayHours = Math.round(s.restDayHours * 10) / 10;
  if (s.overtimeHours) s.overtimeHours = Math.round(s.overtimeHours * 10) / 10;
  if (s.nightHours) s.nightHours = Math.round(s.nightHours * 10) / 10;
  return s;
}
