/* F-073 (HR-2): the normal hours of a person's day and what lies beyond them, so overtime, night work and work on rest
   days come from the attendance itself instead of being typed. The normal hours of a working day are those of the
   person's shift of that day (ADR-063) when they have one, else the company calendar's hours for that weekday (a
   half-day Thursday is the calendar's own hours for weekday 4), else its usual hours. Overtime is what a present working
   day holds beyond them; work on a rest day stays apart (restDayHours). Night hours are the part of the shift between
   22:00 and 06:00 (Labour Code art. 53), never more than the hours worked that day. Pure. */
import { isWorkday, type WorkCalendar } from './calendar';
import { shiftHours, type ShiftDef } from './shifts';

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const weekdayOf = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();
const segHours = (segs: readonly { start: string; end: string }[]) => segs.reduce((a, s) => a + Math.max(0, (s.end === '24:00' ? 1440 : minutes(s.end)) - minutes(s.start)) / 60, 0);

/** the normal hours of a date for a person: 0 on a rest day; the shift's hours; the calendar's hours of the weekday */
export function normalHours(date: string, cal: (WorkCalendar & { dayHours?: Partial<Record<number, readonly { start: string; end: string }[]>> }) | null, shift: ShiftDef | null): number {
  if (cal && !isWorkday(date, cal)) return 0;
  if (shift) return shiftHours(shift);
  if (!cal) return 8;
  const own = cal.dayHours?.[weekdayOf(date)];
  return Math.round(segHours(own ?? cal.hours) * 100) / 100;
}

/** the hours of a shift between 22:00 and 06:00 (a shift ending after midnight included), less its break pro rata */
export function shiftNightHours(s: ShiftDef): number {
  const a = minutes(s.start); let b = minutes(s.end); if (b <= a) b += 1440;
  const night = [[0, 360], [1320, 1800], [2760, 3240]] as const;
  let m = 0;
  for (const [x, y] of night) m += Math.max(0, Math.min(b, y) - Math.max(a, x));
  const span = b - a;
  const worked = Math.max(0, span - Math.max(0, s.breakMinutes));
  return span > 0 ? Math.round((m * worked / span / 60) * 100) / 100 : 0;
}

/** what a present day holds beyond its normal hours, and its night hours, from the hours worked */
export function dayBeyond(hours: number | null, normal: number, restDay: boolean, shift: ShiftDef | null): { overtime: number; night: number } {
  const h = Math.max(0, hours ?? 0);
  return { overtime: restDay ? 0 : Math.max(0, Math.round((h - normal) * 100) / 100), night: shift ? Math.min(h, shiftNightHours(shift)) : 0 };
}
