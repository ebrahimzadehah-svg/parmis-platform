/* Scheduling for the project-controls module (PHASE6_PLAN 6.1; docs/modules/project-controls.md). A typed façade over
   the verified CPM engine (cpm.ts and legacy/progress.js, golden master 03): the module stores activities in its own
   tables and calls this function; the engine itself is not changed.
   Corrections applied here (LOGIC_OWNERSHIP):
     D-01  a dependency cycle is REJECTED with the activities involved, instead of computing a partial schedule;
     D-02  zero duration is only for milestones: a non-milestone activity with duration 0 is rejected;
     D-05  FSM (finish-to-start plus calendar months) stays a relationship type; XER export converts it later.
   Other validation: unknown predecessor, predecessor on itself, parent unknown, duplicate ids. Nothing here touches I/O. */
import { dn2iso, iso2dn } from './legacy/dates.js';
import { compute } from './legacy/progress.js';
import type { ConstraintType, RelType } from './cpm';

export type CalendarMode = 'all' | 'fri' | 'thufri';
export interface ScheduleActivity {
  id: string; name: string; parentId: string | null; durationDays: number; milestone?: boolean; milestoneKind?: 'start' | 'finish';
  predecessors: { id: string; type: RelType; lagDays: number }[];
  constraint?: { type: ConstraintType; date: string | null } | null;
  calendarId?: string | null;
}
export interface ScheduleInput {
  start: string; calendar: { mode: CalendarMode; holidays: string[] };
  calendars?: { id: string; mode: CalendarMode; holidays: string[] }[];
  deadline?: string | null;
  /* parent before children, siblings in display order */
  activities: ScheduleActivity[];
}
export type IssueCode = 'cycle' | 'zero-duration' | 'unknown-predecessor' | 'self-predecessor' | 'unknown-parent' | 'duplicate-id' | 'parent-after-child';
export interface ScheduleIssue { code: IssueCode; activityIds: string[] }
export interface ScheduledActivity {
  id: string; wbs: string; summary: boolean; milestone: boolean; durationDays: number;
  earlyStart: string; earlyFinish: string; lateStart: string | null; lateFinish: string | null;
  totalFloat: number | null; freeFloat: number | null; critical: boolean; nearCritical: boolean; longestPath: boolean;
}
export type ScheduleResult = { ok: true; projectFinish: string; activities: ScheduledActivity[] } | { ok: false; issues: ScheduleIssue[] };

/* Structural checks, including cycles through summaries (an activity depending on its own summary is a cycle) */
export function validateSchedule(input: ScheduleInput): ScheduleIssue[] {
  const issues: ScheduleIssue[] = [];
  const acts = input.activities;
  const pos = new Map<string, number>();
  acts.forEach((a, i) => { if (pos.has(a.id)) issues.push({ code: 'duplicate-id', activityIds: [a.id] }); else pos.set(a.id, i); });
  const kids = new Map<string, string[]>();
  for (const a of acts) {
    if (a.parentId !== null) {
      if (!pos.has(a.parentId)) issues.push({ code: 'unknown-parent', activityIds: [a.id] });
      else if (pos.get(a.parentId)! > pos.get(a.id)!) issues.push({ code: 'parent-after-child', activityIds: [a.id] });
      kids.set(a.parentId, [...(kids.get(a.parentId) ?? []), a.id]);
    }
  }
  for (const a of acts) {
    const summary = kids.has(a.id);
    if (!summary && !a.milestone && !(a.durationDays > 0)) issues.push({ code: 'zero-duration', activityIds: [a.id] });
    for (const p of a.predecessors) {
      if (p.id === a.id) issues.push({ code: 'self-predecessor', activityIds: [a.id] });
      else if (!pos.has(p.id)) issues.push({ code: 'unknown-predecessor', activityIds: [a.id, p.id] });
    }
  }
  /* dependency graph as the engine sees it: a summary waits for its children, an activity for its predecessors */
  const deps = new Map<string, string[]>(acts.map((a) => [a.id, kids.has(a.id) ? kids.get(a.id)! : a.predecessors.map((p) => p.id).filter((id) => pos.has(id) && id !== a.id)]));
  for (const cycle of stronglyConnected(acts.map((a) => a.id), deps)) issues.push({ code: 'cycle', activityIds: cycle });
  return issues;
}

/* Tarjan: components of more than one node are cycles */
function stronglyConnected(nodes: string[], deps: Map<string, string[]>): string[][] {
  let index = 0; const idx = new Map<string, number>(); const low = new Map<string, number>(); const stack: string[] = []; const on = new Set<string>(); const out: string[][] = [];
  const visit = (v: string) => {
    idx.set(v, index); low.set(v, index); index++; stack.push(v); on.add(v);
    for (const w of deps.get(v) ?? []) {
      if (!idx.has(w)) { visit(w); low.set(v, Math.min(low.get(v)!, low.get(w)!)); }
      else if (on.has(w)) low.set(v, Math.min(low.get(v)!, idx.get(w)!));
    }
    if (low.get(v) === idx.get(v)) {
      const comp: string[] = []; let w: string;
      do { w = stack.pop()!; on.delete(w); comp.push(w); } while (w !== v);
      if (comp.length > 1) out.push(comp.reverse());
    }
  };
  for (const v of nodes) if (!idx.has(v)) visit(v);
  return out;
}

/* What the engine computes per row (legacy/progress.js compute(): R.C) */
interface EngineRow { wbs: string; sum: boolean; dur: number; es: number; ef: number; ls: number | null; lf: number | null; tf: number | null; ff: number | null; crit: boolean; near: boolean; lp: boolean }

export function calculateSchedule(input: ScheduleInput): ScheduleResult {
  const issues = validateSchedule(input);
  if (issues.length) return { ok: false, issues };
  const level = new Map<string, number>();
  for (const a of input.activities) level.set(a.id, a.parentId === null ? 1 : level.get(a.parentId)! + 1);
  const P = {
    info: { start: input.start, cal: input.calendar.mode, holidays: input.calendar.holidays, cpmV: 2, ...(input.deadline ? { mfb: input.deadline } : {}) },
    fin: { margin: 0 }, items: [], baseline: null,
    cals: (input.calendars ?? []).map((c) => ({ id: c.id, mode: c.mode, hol: c.holidays })),
    tasks: input.activities.map((a) => ({
      id: a.id, lvl: level.get(a.id)!, name: a.name, ms: Boolean(a.milestone), mk: a.milestoneKind === 'start' ? 's' : a.milestoneKind === 'finish' ? 'f' : undefined,
      d: a.milestone ? 0 : a.durationDays, pr: a.predecessors.map((p) => ({ id: p.id, t: p.type, lag: p.lagDays })),
      ct: a.constraint?.type, cs: a.constraint?.date ?? null, cal: a.calendarId ?? undefined, it: '', pct: 0, as: null, af: null,
    })),
  };
  const R = compute(P, iso2dn(input.start));
  const iso = (v: number | null | undefined) => (v === null || v === undefined ? null : dn2iso(v) as string);
  return {
    ok: true,
    projectFinish: iso(R.projEnd)!,
    activities: R.T.map((t: { id: string; ms?: boolean }, i: number) => {
      const c = R.C[i] as unknown as EngineRow;
      return {
        id: t.id, wbs: c.wbs, summary: Boolean(c.sum), milestone: Boolean(t.ms), durationDays: c.dur,
        earlyStart: iso(c.es)!, earlyFinish: iso(c.ef)!, lateStart: iso(c.ls), lateFinish: iso(c.lf),
        totalFloat: c.tf ?? null, freeFloat: c.ff ?? null, critical: Boolean(c.crit), nearCritical: Boolean(c.near), longestPath: Boolean(c.lp),
      };
    }),
  };
}
