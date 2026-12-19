/* Change management for the project-controls module (PHASE6_PLAN 6.1 step PC-8b; legacy chg.js).
   Trend (a possible change, with a probability) → change request (CR) → submitted to the client → approved (VO) or
   rejected, or withdrawn → implemented. Implementing an approved change:
   - adds its approved cost to the budget of cost accounts (as approved changes);
   - extends the schedule by its approved days, either as a new activity after the affected activities (the default) or
     by lengthening them;
   - makes a new baseline revision that carries ONLY this change: everything after the point of the change moves by the
     approved days in the current baseline, so the project's other delays do not enter the baseline (legacy chgSchedule).
   The contract revenue of a change is kept here until the contracts module exists. Pure functions, no I/O. */

export type ChangeStatus = 'trend' | 'draft' | 'submitted' | 'approved' | 'rejected' | 'withdrawn' | 'implemented';
export const CHANGE_FLOW: Record<ChangeStatus, ChangeStatus[]> = {
  trend: ['draft', 'withdrawn'], draft: ['submitted', 'withdrawn'], submitted: ['approved', 'rejected', 'withdrawn'],
  approved: ['implemented'], rejected: [], withdrawn: [], implemented: [],
};
export const canMove = (from: ChangeStatus, to: ChangeStatus) => CHANGE_FLOW[from].includes(to);

export interface ChangeFigures { status: ChangeStatus; probability: number | null; est: { revenue: number; cost: number; days: number }; approved: { revenue: number; cost: number; days: number } | null }
export interface ChangeStats {
  trends: number; trendCostRisk: number; trendDaysRisk: number;
  open: number; openRevenue: number; openCost: number; openDays: number;
  approvedRevenue: number; approvedCost: number; approvedDays: number; rejected: number;
}

/* legacy chgStats: trend risk = impact × probability; open = draft and submitted; approved = approved and implemented */
export function changeStats(list: ChangeFigures[]): ChangeStats {
  const o: ChangeStats = { trends: 0, trendCostRisk: 0, trendDaysRisk: 0, open: 0, openRevenue: 0, openCost: 0, openDays: 0, approvedRevenue: 0, approvedCost: 0, approvedDays: 0, rejected: 0 };
  for (const c of list) {
    if (c.status === 'trend') { const p = Math.min(100, Math.max(0, c.probability ?? 0)) / 100; o.trends++; o.trendCostRisk += c.est.cost * p; o.trendDaysRisk += c.est.days * p; }
    else if (c.status === 'draft' || c.status === 'submitted') { o.open++; o.openRevenue += c.est.revenue; o.openCost += c.est.cost; o.openDays += c.est.days; }
    else if ((c.status === 'approved' || c.status === 'implemented') && c.approved) { o.approvedRevenue += c.approved.revenue; o.approvedCost += c.approved.cost; o.approvedDays += c.approved.days; }
    else if (c.status === 'rejected') o.rejected++;
  }
  return o;
}

/* ---------------------------------------------------------------- the schedule part of an approved change */

export interface PlanActivity {
  id: string; parentId: string | null; code: string; name: string; durationDays: number; milestone: boolean;
  predecessors: { id: string; type: string; lagDays: number }[];
}
export interface VariationInput {
  activities: PlanActivity[]; days: number; mode: 'new' | 'extend'; affected: string[];
  newActivity: { id: string; code: string; name: string };
}
/* the changed activity list: a new activity after the affected ones (their successors now also wait for it), or the
   affected activities lengthened. Without affected activities the new activity goes at the end, after the last one. */
export function applyVariation(x: VariationInput): PlanActivity[] {
  const parents = new Set(x.activities.map((a) => a.parentId).filter(Boolean) as string[]);
  const affected = x.affected.filter((id) => x.activities.some((a) => a.id === id && !parents.has(id)));
  if (x.mode === 'extend' && affected.length) return x.activities.map((a) => (affected.includes(a.id) && !a.milestone ? { ...a, durationDays: a.durationDays + x.days } : a));
  const leaves = x.activities.filter((a) => !parents.has(a.id));
  const after = affected.length ? affected : leaves.filter((a) => !x.activities.some((b) => b.predecessors.some((p) => p.id === a.id))).map((a) => a.id).slice(-1);
  const anchor = x.activities.findIndex((a) => a.id === after[after.length - 1]);
  const parentId = anchor >= 0 ? x.activities[anchor]!.parentId : null;
  const added: PlanActivity = { id: x.newActivity.id, parentId, code: x.newActivity.code, name: x.newActivity.name, durationDays: x.days, milestone: false, predecessors: after.map((id) => ({ id, type: 'FS', lagDays: 0 })) };
  const set = new Set(after);
  const out = x.activities.map((a) => (a.predecessors.some((p) => set.has(p.id) && p.type === 'FS') && !set.has(a.id) ? { ...a, predecessors: [...a.predecessors, { id: added.id, type: 'FS', lagDays: 0 }] } : a));
  /* right after the anchor (a leaf), so the new activity sits with the work it follows */
  out.splice(anchor < 0 ? out.length : anchor + 1, 0, added);
  return out;
}

export interface BaselineEntry { id: string; code: string; name: string; start: string; finish: string; duration: number; milestone: boolean; summary: boolean; parentId: string | null;
  /* F-005: the predecessors, so two revisions' relationships compare (older revisions have none) */
  preds?: { id: string; type: string; lagDays: number }[] }
const DAY = 86_400_000;
const add = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);

/* the next baseline revision with only this change (legacy chgSchedule): the point of the change is the latest baseline
   finish of the affected activities (the baseline finish without them); what starts after it moves by the days, what
   spans it finishes later; a new activity gets its own baseline right after the point. Calendar days, as the legacy
   app. Summaries are recomputed from their children. */
export function variationBaseline(current: BaselineEntry[], x: { days: number; mode: 'new' | 'extend'; affected: string[]; added: { id: string; code: string; name: string; parentId: string | null } | null }): BaselineEntry[] {
  const leaves = current.filter((b) => !b.summary);
  const aff = leaves.filter((b) => x.affected.includes(b.id));
  const anchor = (aff.length ? aff : leaves).reduce((m, b) => (b.finish > m ? b.finish : m), '0000-00-00');
  const out = current.map((b) => {
    if (b.summary) return b;
    if (x.mode === 'extend' && x.affected.includes(b.id)) return { ...b, finish: add(b.finish, x.days), duration: b.duration + x.days };
    if (b.start > anchor) return { ...b, start: add(b.start, x.days), finish: add(b.finish, x.days) };
    if (b.finish > anchor) return { ...b, finish: add(b.finish, x.days) };
    return b;
  });
  if (x.added) out.push({ id: x.added.id, code: x.added.code, name: x.added.name, start: add(anchor, 1), finish: add(anchor, x.days), duration: x.days, milestone: false, summary: false, parentId: x.added.parentId });
  /* summaries span their children */
  const kids = (id: string): BaselineEntry[] => out.filter((b) => b.parentId === id).flatMap((b) => (b.summary ? [b, ...kids(b.id)] : [b]));
  return out.map((b) => {
    if (!b.summary) return b;
    const k = kids(b.id).filter((c) => !c.summary);
    return k.length ? { ...b, start: k.reduce((m, c) => (c.start < m ? c.start : m), k[0]!.start), finish: k.reduce((m, c) => (c.finish > m ? c.finish : m), k[0]!.finish) } : b;
  });
}
