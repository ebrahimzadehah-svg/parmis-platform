/* Work fronts, WF-1 (docs/research/rnd/WORK-FRONTS.md §2-4, §8, §9.6-9.7): the work package of the technical office,
   its scope cells (work item × part × place or tag, the same key as the measurement, ADR-093), its readiness and its
   release. A package only plans: progress and money still come from the measurement, so nothing is counted twice.
   Pure rules: no I/O. */

/* a scope cell: one work item, one part of it, one place or tag */
export interface ScopeCell { workItemId: string; componentId: string | null; key: string }
export const scopeCellKey = (c: ScopeCell) => `${c.workItemId}|${c.componentId ?? '-'}|${c.key}`;

/* the states a package moves through; scope is exclusive while a package is released or in progress */
export type PackageState = 'draft' | 'preparing' | 'released' | 'in-progress' | 'suspended' | 'done' | 'cancelled';
export const HOLDS_SCOPE: readonly PackageState[] = ['released', 'in-progress', 'suspended'];

/* E3: no cell in two packages that hold scope at once. Returns the cells of `mine` already held by another package. */
export function scopeClashes(mine: readonly ScopeCell[], held: readonly { packageId: string; cell: ScopeCell }[], myId: string | null): { cell: ScopeCell; packageId: string }[] {
  const by = new Map(held.filter((h) => h.packageId !== myId).map((h) => [scopeCellKey(h.cell), h.packageId]));
  return mine.filter((c) => by.has(scopeCellKey(c))).map((c) => ({ cell: c, packageId: by.get(scopeCellKey(c))! }));
}

/* §4.1: a constraint, its source and the day it must be green by (relative to the package start) */
export type WfConstraintKind = 'drawings' | 'materials-list' | 'materials' | 'tools' | 'scaffold' | 'permit' | 'predecessor' | 'method' | 'crew' | 'other';
export const DEFAULT_LEAD_DAYS: Readonly<Record<WfConstraintKind, number>> = { drawings: 14, 'materials-list': 14, materials: 7, tools: 3, scaffold: 1, permit: 0, predecessor: 3, method: 7, crew: 3, other: 0 };
export interface WfConstraint { id: string; kind: WfConstraintKind; mandatory: boolean; green: boolean; leadDays?: number | null; cells?: readonly string[] | null }

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/* each constraint's due day and whether it is late (red past its due day) */
export function packageReadiness(constraints: readonly WfConstraint[], start: string, today: string, lead: Partial<Record<WfConstraintKind, number>> = {}) {
  const rows = constraints.map((c) => {
    const days = c.leadDays ?? lead[c.kind] ?? DEFAULT_LEAD_DAYS[c.kind];
    const due = addDays(start, -days);
    return { ...c, due, late: !c.green && today > due };
  });
  const blocking = rows.filter((r) => r.mandatory && !r.green);
  return { rows, ready: blocking.length === 0, blocking, late: rows.filter((r) => r.late) };
}

/* §4.2 decision 1: release only when every mandatory constraint is green; at risk only with a reason and a second person */
export function releaseIssue(x: { constraints: readonly WfConstraint[]; atRisk?: { reason: string | null; approver: string | null } | null; actor: string }): null | 'blocked' | 'reason' | 'second-person' {
  const blocked = x.constraints.some((c) => c.mandatory && !c.green);
  if (!blocked) return null;
  if (!x.atRisk) return 'blocked';
  if ((x.atRisk.reason?.trim().length ?? 0) < 10) return 'reason';
  if (!x.atRisk.approver || x.atRisk.approver === x.actor) return 'second-person';
  return null;
}

/* §4.2: a released package whose mandatory constraint turns red is suspended (E4) */
export const mustSuspend = (state: PackageState, constraints: readonly WfConstraint[]) => (state === 'released' || state === 'in-progress') && constraints.some((c) => c.mandatory && !c.green);

/* §4.2 / §9.7: split off the cells a red constraint names; the rest may go on */
export function splitBlocked(cells: readonly ScopeCell[], constraints: readonly WfConstraint[]): { free: ScopeCell[]; blocked: ScopeCell[] } {
  const named = new Set(constraints.filter((c) => c.mandatory && !c.green).flatMap((c) => c.cells ?? []));
  const whole = constraints.some((c) => c.mandatory && !c.green && !(c.cells?.length));
  if (whole) return { free: [], blocked: [...cells] };
  return { free: cells.filter((c) => !named.has(scopeCellKey(c))), blocked: cells.filter((c) => named.has(scopeCellKey(c))) };
}

/* §9.7: the weekly percent plan complete on packages, with the reasons of those not done */
export function packagePpc(committed: readonly { id: string; done: boolean; reason?: string | null }[]): { percent: number | null; reasons: Record<string, number> } {
  if (!committed.length) return { percent: null, reasons: {} };
  const reasons: Record<string, number> = {};
  for (const c of committed) if (!c.done) reasons[c.reason?.trim() || 'unstated'] = (reasons[c.reason?.trim() || 'unstated'] ?? 0) + 1;
  return { percent: Math.round((committed.filter((c) => c.done).length / committed.length) * 1000) / 10, reasons };
}

/* E11 / §9.6: a day whose earned hours (quantity × norm) pass 1.5 × the crew's hours present is flagged before approval */
export function unreasonableDay(lines: readonly { qty: number; norm: number }[], presentHours: number, factor = 1.5): { earned: number; limit: number; flag: boolean } {
  const earned = Math.round(lines.reduce((t, l) => t + l.qty * l.norm, 0) * 100) / 100;
  const limit = Math.round(presentHours * factor * 100) / 100;
  return { earned, limit, flag: presentHours >= 0 && earned > limit };
}

/* §7 / §9.6: productivity of a package or a crew week: earned ÷ actual hours; below 0.85 yellow, above 1.3 "check the data" */
export function productivity(earned: number, actual: number): { factor: number | null; band: 'low' | 'ok' | 'check' | null } {
  if (!(actual > 0)) return { factor: null, band: null };
  const factor = Math.round((earned / actual) * 100) / 100;
  return { factor, band: factor < 0.85 ? 'low' : factor > 1.3 ? 'check' : 'ok' };
}
