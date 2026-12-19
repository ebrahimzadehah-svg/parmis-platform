/* Exchange model for schedule import and export (PHASE6_PLAN 6.1 step PC-2; legacy: p6.js, xlsimp.js, exp.js).
   Every format reads into and writes from this one shape, so the workspace imports P6, MS Project, Excel and CSV the
   same way. Summaries (WBS nodes) are activities with children; dates are ISO; durations are working days. */
import type { IoCalendar } from './calendars';
export type { IoCalendar } from './calendars';
export type IoRel = 'FS' | 'SS' | 'FF' | 'SF' | 'FSM';
export type IoConstraint = 'SNET' | 'SNLT' | 'SO' | 'FNET' | 'FNLT' | 'FO' | 'MS' | 'MF' | 'ALAP';

export interface IoActivity {
  key: string;                 // unique within the file (row id, task UID, task_id)
  parentKey: string | null;    // summary above it
  code: string;                // activity id shown to people
  name: string;
  durationDays: number;
  milestone: boolean;
  milestoneKind?: 'start' | 'finish';
  constraint?: { type: IoConstraint; date: string | null } | null;
  predecessors: { key: string; type: IoRel; lagDays: number }[];
  /* F-014: the activity's own calendar (a key of IoSchedule.calendars); none = the project calendar */
  calendarKey?: string | null;
}

export interface IoSchedule {
  name?: string;
  start?: string;
  calendar?: 'all' | 'fri' | 'thufri';
  holidays?: string[];
  /* F-014: the project week as ISO days (overrides calendar) and the named activity calendars */
  workdays?: number[] | null;
  calendars?: IoCalendar[];
  activities: IoActivity[];   // parents before children, siblings in display order
  warnings: IoWarning[];
}

export type IoWarning =
  | { code: 'calendar-not-imported' }
  | { code: 'progress-ignored'; count: number }
  | { code: 'resources-ignored'; count: number }
  | { code: 'unknown-predecessor'; activity: string; reference: string }
  | { code: 'duplicate-code'; value: string }
  | { code: 'zero-duration-made-milestone'; activity: string }
  | { code: 'lag-rounded'; activity: string }
  | { code: 'relationship-on-summary'; activity: string }
  | { code: 'empty-row'; row: number };

/* Codes must be unique; repeats get a suffix and a warning */
export function uniqueCodes(acts: IoActivity[], warnings: IoWarning[]): void {
  const seen = new Set<string>();
  for (const a of acts) {
    let c = a.code.trim() || a.key; const base = c; let n = 2;
    if (seen.has(c.toLowerCase())) { while (seen.has(`${base}-${n}`.toLowerCase())) n++; c = `${base}-${n}`; warnings.push({ code: 'duplicate-code', value: base }); }
    seen.add(c.toLowerCase()); a.code = c;
  }
}

/* An imported non-milestone with zero duration becomes a milestone (correction D-02 applied at import) */
export function zeroToMilestone(acts: IoActivity[], warnings: IoWarning[]): void {
  const parents = new Set(acts.map((a) => a.parentKey).filter(Boolean));
  for (const a of acts) {
    if (!parents.has(a.key) && !a.milestone && !(a.durationDays > 0)) { a.milestone = true; a.milestoneKind = 'finish'; warnings.push({ code: 'zero-duration-made-milestone', activity: a.code }); }
  }
}

/* Relationships on summaries are moved away (the engine computes summaries from their children) */
export function dropSummaryLinks(acts: IoActivity[], warnings: IoWarning[]): void {
  const parents = new Set(acts.map((a) => a.parentKey).filter(Boolean));
  for (const a of acts) {
    if (parents.has(a.key) && a.predecessors.length) { warnings.push({ code: 'relationship-on-summary', activity: a.code }); a.predecessors = []; }
    a.predecessors = a.predecessors.filter((p) => !parents.has(p.key) || (warnings.push({ code: 'relationship-on-summary', activity: a.code }), false));
  }
}

export const isoDate = (v: string | undefined | null): string | null => {
  if (!v) return null;
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(v);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
};
