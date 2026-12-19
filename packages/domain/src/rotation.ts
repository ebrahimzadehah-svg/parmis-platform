/* F-071: rotation work (کار اقماری), e.g. 22 days on site and 8 at home, or 26/4. A person's rotation holds from a day
   with its number of work and rest days; the cycle starts on that day with its work days. On a cycle's rest day the
   person is off (paid: the month is paid and insured in full, as the rest is earned by the work days), never
   "unrecorded" nor absent; an absence counts only on a cycle work day. The company calendar's weekly rest and holidays
   do not apply to a person on rotation: their own cycle does. Pure. */
export interface Rotation { from: string; to: string | null; workDays: number; restDays: number }
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);

/** the rotation in force on a day (the latest starting on or before it, not ended) */
export function rotationOn(list: readonly Rotation[], date: string): Rotation | null {
  let best: Rotation | null = null;
  for (const r of list) if (r.from <= date && (!r.to || date <= r.to) && (!best || r.from > best.from)) best = r;
  return best;
}

/** whether a day is a work day of the cycle */
export function rotationWorks(r: Rotation, date: string): boolean {
  const n = Math.round((t(date) - t(r.from)) / 86_400_000);
  const len = r.workDays + r.restDays;
  return ((n % len) + len) % len < r.workDays;
}

export const validRotation = (r: Pick<Rotation, 'workDays' | 'restDays'>) => Number.isInteger(r.workDays) && Number.isInteger(r.restDays) && r.workDays >= 1 && r.restDays >= 1 && r.workDays + r.restDays <= 90;

/** the calendar of a person on rotation for some days: only the cycle's work days are worked */
export function rotationCalendar<C extends { workDays: readonly number[]; holidays: readonly string[]; extraWorkdays?: readonly string[] }>(base: C, list: readonly Rotation[], dates: readonly string[]): C {
  const work: string[] = []; const rest: string[] = [];
  for (const d of dates) { const r = rotationOn(list, d); if (!r) continue; (rotationWorks(r, d) ? work : rest).push(d); }
  if (!work.length && !rest.length) return base;
  /* a day under the rotation follows the cycle; a day outside it keeps the company calendar */
  return { ...base, extraWorkdays: [...(base.extraWorkdays ?? []).filter((d) => !rest.includes(d)), ...work], holidays: [...base.holidays.filter((d) => !work.includes(d)), ...rest] };
}
