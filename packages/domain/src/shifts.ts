/* Shifts and allocation (ADR-063, H-2b part 4), pure rules. A shift is a planned start, end (a night shift ends the next
   day) and break; a person's assignment (shift, project, cost centre) holds from its effective date until the next one.
   The hours of a month are allocated: the hours of an approved daily site report go to that report's project; what a
   day has beyond them goes to the person's assignment of that day (its project, or its cost centre); with no
   assignment, to "unassigned". Site and project stay optional: a company without them allocates to cost centres. */

const HM = /^([01]\d|2[0-3]):[0-5]\d$/;
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

export interface ShiftDef { start: string; end: string; breakMinutes: number }
/* the planned hours of a shift; an end at or before its start is the next day */
export function shiftHours(s: ShiftDef): number {
  if (!HM.test(s.start) || !HM.test(s.end)) return 0;
  let span = minutes(s.end) - minutes(s.start);
  if (span <= 0) span += 24 * 60;
  return Math.max(0, Math.round(((span - Math.max(0, s.breakMinutes)) / 60) * 100) / 100);
}
export function validShift(s: ShiftDef): boolean {
  return HM.test(s.start) && HM.test(s.end) && Number.isInteger(s.breakMinutes) && s.breakMinutes >= 0 && shiftHours(s) > 0 && shiftHours(s) <= 16;
}

export interface ShiftAssignment { from: string; shift: (ShiftDef & { code: string }) | null; projectId: string | null; costCenter: string | null }
/* the assignment in force on a date: the latest one starting on or before it */
export function assignmentOn(list: readonly ShiftAssignment[], date: string): ShiftAssignment | null {
  let best: ShiftAssignment | null = null;
  for (const a of list) if (a.from <= date && (!best || a.from > best.from)) best = a;
  return best;
}

export const UNASSIGNED = 'unassigned';
/* an allocation key: "project:<id>", "cc:<code>" or "unassigned" */
export function assignmentKey(a: ShiftAssignment | null): string {
  if (a?.projectId) return `project:${a.projectId}`;
  if (a?.costCenter) return `cc:${a.costCenter}`;
  return UNASSIGNED;
}

export interface AllocDay { date: string; workday: boolean; present: boolean; hours: number | null; siteByProject: Readonly<Record<string, number>> }
export interface Allocation { planned: number; actual: number; lines: { key: string; hours: number }[] }
/* a person's month: planned hours (their shift on each working day), actual hours, and the hours by allocation key */
export function allocateMonth(days: readonly AllocDay[], assignments: readonly ShiftAssignment[]): Allocation {
  const by = new Map<string, number>();
  const add = (k: string, h: number) => { if (h > 0) by.set(k, (by.get(k) ?? 0) + h); };
  let planned = 0; let actual = 0;
  for (const d of days) {
    const a = assignmentOn(assignments, d.date);
    if (d.workday && a?.shift) planned += shiftHours(a.shift);
    if (!d.present || !d.hours) continue;
    actual += d.hours;
    let site = 0;
    for (const [p, h] of Object.entries(d.siteByProject)) { const take = Math.min(h, d.hours - site); if (take > 0) { add(`project:${p}`, take); site += take; } }
    add(assignmentKey(a), d.hours - site);
  }
  const r2 = (n: number) => Math.round(n * 100) / 100;
  return { planned: r2(planned), actual: r2(actual), lines: [...by.entries()].map(([key, hours]) => ({ key, hours: r2(hours) })).sort((x, y) => y.hours - x.hours || x.key.localeCompare(y.key)) };
}
