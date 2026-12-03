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
