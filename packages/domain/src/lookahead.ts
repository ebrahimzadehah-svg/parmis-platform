/* Look-ahead and weekly work plan (PHASE6_PLAN 6.1 step PC-9; legacy look-ahead with PPC; Last Planner System as in
   Touchplan and similar tools): the work of the next weeks from the forecast, whether each activity is ready (its
   predecessors are done or will be before it starts), the weekly commitments, PPC (percent plan complete) and the reasons
   for non-completion. Pure functions. */
import type { ScheduledActivity } from './scheduling';

export const RNC_REASONS = ['predecessor', 'materials', 'labor', 'equipment', 'design', 'client', 'weather', 'permit', 'subcontractor', 'other'] as const;
export type RncReason = (typeof RNC_REASONS)[number];

export interface LookaheadActivity { id: string; code: string; name: string; summary: boolean; milestone: boolean; done: boolean; predecessors: string[]; result: ScheduledActivity }
export interface LookaheadRow { id: string; week: number; start: string; finish: string; ready: boolean; blockers: string[]; critical: boolean; float: number | null }

const DAY = 86_400_000;
const dn = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);

/* activities not finished that start or are in progress in [from, from + weeks); week = 0-based week of the window;
   ready (Last Planner "make ready") = every predecessor is actually finished; the unfinished ones are its blockers */
export function lookahead(acts: LookaheadActivity[], from: string, weeks: number): LookaheadRow[] {
  const end = dn(from) + weeks * 7 - 1;
  const by = new Map(acts.map((a) => [a.id, a]));
  return acts
    .filter((a) => !a.summary && !a.done && dn(a.result.forecastStart) <= end && dn(a.result.forecastFinish) >= dn(from))
    .map((a) => {
      const start = a.result.forecastStart;
      const blockers = a.predecessors.filter((p) => { const x = by.get(p); return x && !x.done; });
      return { id: a.id, week: Math.max(0, Math.floor((dn(start) - dn(from)) / 7)), start, finish: a.result.forecastFinish, ready: blockers.length === 0, blockers, critical: a.result.critical || a.result.forecastCritical, float: a.result.forecastFloat ?? a.result.totalFloat };
    })
    .sort((a, b) => a.start.localeCompare(b.start) || (a.float ?? 0) - (b.float ?? 0));
}

export interface PlanItem { activityId: string; done: boolean | null; reason: RncReason | null }
export interface WeeklyPlan { weekStart: string; closed: boolean; items: PlanItem[] }
/* PPC of a week: commitments done ÷ commitments (only closed weeks count in the average) */
export function ppc(plans: WeeklyPlan[]) {
  const weeks = plans.filter((p) => p.closed && p.items.length).sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    .map((p) => ({ weekStart: p.weekStart, committed: p.items.length, done: p.items.filter((i) => i.done).length, ppc: p.items.filter((i) => i.done).length / p.items.length }));
  const committed = weeks.reduce((n, w) => n + w.committed, 0); const done = weeks.reduce((n, w) => n + w.done, 0);
  const reasons = new Map<RncReason, number>();
  for (const p of plans.filter((x) => x.closed)) for (const i of p.items) if (i.done === false) { const r = i.reason ?? 'other'; reasons.set(r, (reasons.get(r) ?? 0) + 1); }
  return {
    weeks, average: committed ? done / committed : null, last: weeks.length ? weeks[weeks.length - 1]!.ppc : null,
    /* Pareto of the reasons for non-completion, the most frequent first */
    reasons: [...reasons.entries()].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count),
  };
}
