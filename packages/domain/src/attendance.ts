/* Daily attendance (ADR-058, H-2), pure rules. Only facts are stored: presence from approved daily site reports and the
   group entry of the administration (present by default; absent or sick as exceptions). The status of a person's day
   is computed from them, the company's calendar, the leave register and approved trip orders. When two sources do not
   agree the day is a conflict for a person to settle: nothing picks one by itself. */
import { isWorkday, type WorkCalendar } from './calendar';

export type AttendanceFactKind = 'present' | 'absent' | 'sick';
export type AttendanceSource = 'site-report' | 'group-entry';
export interface AttendanceFact { kind: AttendanceFactKind; hours: number | null; source: AttendanceSource }
export type DayStatus = 'present' | 'absent' | 'sick' | 'leave' | 'mission' | 'off' | 'unrecorded';
export type DayConflict = 'present-on-leave' | 'present-on-mission' | 'absent-but-reported' | 'sick-but-reported';
export interface DayView { status: DayStatus; hours: number | null; conflict: DayConflict | null; restDay: boolean; sources: AttendanceSource[] }

export function attendanceDay(date: string, cal: WorkCalendar | null, facts: readonly AttendanceFact[], onLeave: boolean, onMission: boolean): DayView {
  const workday = cal ? isWorkday(date, cal) : true;
  const sources = [...new Set(facts.map((f) => f.source))];
  const present = facts.filter((f) => f.kind === 'present');
  const reported = present.some((f) => f.source === 'site-report');
  const absent = facts.find((f) => f.kind === 'absent' || f.kind === 'sick');
  /* hours: the largest any source gives, never the sum (one day is not counted twice) */
  const hours = present.length ? Math.max(0, ...present.map((f) => f.hours ?? 0)) || null : null;
  let conflict: DayConflict | null = null;
  if (present.length && onLeave) conflict = 'present-on-leave';
  else if (present.length && onMission) conflict = 'present-on-mission';
  else if (absent && reported) conflict = absent.kind === 'sick' ? 'sick-but-reported' : 'absent-but-reported';
  let status: DayStatus;
  if (present.length && !(absent && !reported)) status = 'present';
  else if (absent) status = absent.kind;
  else if (onLeave) status = 'leave';
  else if (onMission) status = 'mission';
  else status = workday ? 'unrecorded' : 'off';
  return { status, hours: status === 'present' ? hours : null, conflict, restDay: status === 'present' && !workday, sources };
}

/* the dates of a month (YYYY-MM), for the monthly sheet */
export function monthDates(month: string): string[] {
  if (!/^\d{4}-\d{2}$/.test(month)) return [];
  const [y, m] = month.split('-').map(Number) as [number, number];
  const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

/* ADR-059 (H-3): the summary of a person's month, from their days */
export interface MonthSummary { worked: number; hours: number; restDayHours: number; absent: number; sick: number; leave: number; mission: number; off: number; unrecorded: number; conflicts: number }
export function monthSummary(days: readonly DayView[]): MonthSummary {
  const s: MonthSummary = { worked: 0, hours: 0, restDayHours: 0, absent: 0, sick: 0, leave: 0, mission: 0, off: 0, unrecorded: 0, conflicts: 0 };
  for (const d of days) {
    if (d.conflict) s.conflicts++;
    if (d.status === 'present') { s.worked++; s.hours += d.hours ?? 0; if (d.restDay) s.restDayHours += d.hours ?? 0; }
    else if (d.status === 'absent') s.absent++;
    else if (d.status === 'sick') s.sick++;
    else if (d.status === 'leave') s.leave++;
    else if (d.status === 'mission') s.mission++;
    else if (d.status === 'off') s.off++;
    else s.unrecorded++;
  }
  s.hours = Math.round(s.hours * 10) / 10; s.restDayHours = Math.round(s.restDayHours * 10) / 10;
  return s;
}
