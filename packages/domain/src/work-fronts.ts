/* Work fronts, WF-1 (docs/research/rnd/WORK-FRONTS.md §2-4, §8, §9.6-9.7): the work package of the technical office,
   its scope cells (work item × part × place or tag, the same key as the measurement, ADR-093), its readiness and its
   release. A package only plans: progress and money still come from the measurement, so nothing is counted twice.
   Pure rules: no I/O. */
import type { RncReason, WeeklyPlan } from './lookahead';

/* a scope cell: one work item, one part of it, one place or tag */
export interface ScopeCell { workItemId: string; componentId: string | null; key: string }
export const scopeCellKey = (c: ScopeCell) => `${c.workItemId}|${c.componentId ?? '-'}|${c.key}`;

/* the states a package moves through; scope is exclusive while a package is released or in progress */
/* (WF1-UI §9) suspended is a separate flag, so the stage is never lost */
export type PackageState = 'draft' | 'preparing' | 'risk-pending' | 'released' | 'in-progress' | 'closed' | 'cancelled';
export const HOLDS_SCOPE: readonly PackageState[] = ['released', 'in-progress'];

/* E3: no cell in two packages that hold scope at once. Returns the cells of `mine` already held by another package. */
export function scopeClashes(mine: readonly ScopeCell[], held: readonly { packageId: string; cell: ScopeCell }[], myId: string | null): { cell: ScopeCell; packageId: string }[] {
  const by = new Map(held.filter((h) => h.packageId !== myId).map((h) => [scopeCellKey(h.cell), h.packageId]));
  return mine.filter((c) => by.has(scopeCellKey(c))).map((c) => ({ cell: c, packageId: by.get(scopeCellKey(c))! }));
}

/* §4.1: a constraint, its source and the day it must be green by (relative to the package start) */
export type WfConstraintKind = 'drawings' | 'materials-list' | 'materials' | 'tools' | 'scaffold' | 'permit' | 'predecessor' | 'method' | 'crew' | 'other';
export const DEFAULT_LEAD_DAYS: Readonly<Record<WfConstraintKind, number>> = { drawings: 14, 'materials-list': 14, materials: 7, tools: 3, scaffold: 1, permit: 0, predecessor: 3, method: 7, crew: 3, other: 0 };
/* a constraint's state (WF1-UI §8, UW-16): one with no source starts manual-unconfirmed, never green; materials without a
   reservation are at best 'pending' (amber), never green */
export type WfConstraintState = 'green' | 'pending' | 'red' | 'manual-unconfirmed' | 'not-applicable';
export interface WfConstraint { id: string; kind: WfConstraintKind; mandatory: boolean; green: boolean; state?: WfConstraintState; alwaysBlocking?: boolean; leadDays?: number | null; cells?: readonly string[] | null }
/* green only when its state says so: not-applicable counts as met, everything else (pending, red, unconfirmed) does not */
export const isMet = (c: Pick<WfConstraint, 'green' | 'state'>) => (c.state ? c.state === 'green' || c.state === 'not-applicable' : c.green);
/* a manual constraint's state from its evidence: confirmed with evidence and still valid on the day, else unconfirmed or red */
export function manualState(x: { confirmed: boolean; validUntil?: string | null; notApplicable?: boolean }, today: string): WfConstraintState {
  if (x.notApplicable) return 'not-applicable';
  if (!x.confirmed) return 'manual-unconfirmed';
  if (x.validUntil && x.validUntil < today) return 'red';
  return 'green';
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/* each constraint's due day and whether it is late (red past its due day) */
export function packageReadiness(constraints: readonly WfConstraint[], start: string, today: string, lead: Partial<Record<WfConstraintKind, number>> = {}) {
  const rows = constraints.map((c) => {
    const days = c.leadDays ?? lead[c.kind] ?? DEFAULT_LEAD_DAYS[c.kind];
    const due = addDays(start, -days);
    return { ...c, due, late: !isMet(c) && today > due };
  });
  const blocking = rows.filter((r) => r.mandatory && !isMet(r));
  return { rows, ready: blocking.length === 0, blocking, late: rows.filter((r) => r.late) };
}

/* §4.2 decision 1: release only when every mandatory constraint is green; at risk only with a reason and a second person */
export function releaseIssue(x: { constraints: readonly WfConstraint[]; atRisk?: { reason: string | null; approver: string | null } | null; actor: string }): null | 'blocked' | 'always-blocking' | 'reason' | 'second-person' {
  const open = x.constraints.filter((c) => c.mandatory && !isMet(c));
  if (!open.length) return null;
  if (!x.atRisk) return 'blocked';
  /* (UW-11) an expired or missing permit, a drawing coded 3 or 4: never released, not even at risk */
  if (open.some((c) => c.alwaysBlocking)) return 'always-blocking';
  if ((x.atRisk.reason?.trim().length ?? 0) < 20) return 'reason';
  if (!x.atRisk.approver || x.atRisk.approver === x.actor) return 'second-person';
  return null;
}

/* §4.2: a released package whose mandatory constraint turns red is suspended (E4) */
export const mustSuspend = (state: PackageState, constraints: readonly WfConstraint[]) => (state === 'released' || state === 'in-progress') && constraints.some((c) => c.mandatory && !isMet(c));
/* (WF1-UI §5.3, UW-12) a package suspended automatically resumes by itself once all is green again, except one released at
   risk: its resumption is a click of the technical office, so the risk is seen again */
export const autoResume = (x: { suspended: boolean; cause: 'auto' | 'manual' | null; atRisk: boolean; constraints: readonly WfConstraint[] }) =>
  x.suspended && x.cause === 'auto' && !x.atRisk && !x.constraints.some((c) => c.mandatory && !isMet(c));

/* §4.2 / §9.7: split off the cells a red constraint names; the rest may go on */
export function splitBlocked(cells: readonly ScopeCell[], constraints: readonly WfConstraint[]): { free: ScopeCell[]; blocked: ScopeCell[] } {
  const named = new Set(constraints.filter((c) => c.mandatory && !isMet(c)).flatMap((c) => c.cells ?? []));
  const whole = constraints.some((c) => c.mandatory && !isMet(c) && !(c.cells?.length));
  if (whole) return { free: [], blocked: [...cells] };
  return { free: cells.filter((c) => !named.has(scopeCellKey(c))), blocked: cells.filter((c) => named.has(scopeCellKey(c))) };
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

/* (WF1-UI §3.1, UW-17) a crew-week's load: above 100% amber, above 120% red and saved only with a reason */
export function crewLoad(packagesMh: readonly number[], capacityMh: number): { percent: number | null; band: 'ok' | 'amber' | 'red' | null } {
  if (!(capacityMh > 0)) return { percent: null, band: null };
  const percent = Math.round((packagesMh.reduce((t, x) => t + x, 0) / capacityMh) * 1000) / 10;
  return { percent, band: percent > 120 ? 'red' : percent > 100 ? 'amber' : 'ok' };
}
/* a crew's weekly capacity: members × the week's working hours × availability (default 0.85, §3) */
export const crewCapacity = (members: number, weekHours: number, availability = 0.85) => Math.round(members * weekHours * availability * 10) / 10;

/* ---------------------------------------------------------------- WF-1b: readiness read from other modules
   A constraint with a source is never confirmed by hand: its state is what the source says now (decision 3; UW-16).
   - engineering: every named drawing must be usable for construction (current revision IFC/ABD and, where required,
     approved by the client); a number that does not exist is red, never green.
   - schedule: every schedule activity linked to the package's works must have its predecessors finished (Last Planner
     "make ready"); a package whose works name no activity cannot be judged, and is red until linked. */
export interface WfDrawingFact { number: string; usable: boolean; reason: string | null }
export interface WfSourceVerdict { state: 'green' | 'red'; detail: { key: string; ok: boolean; reason: string | null }[] }
export function drawingsVerdict(numbers: readonly string[], set: readonly WfDrawingFact[]): WfSourceVerdict {
  const by = new Map(set.map((d) => [d.number.trim().toUpperCase(), d]));
  const detail = [...new Set(numbers.map((x) => x.trim()).filter(Boolean))].map((nm) => {
    const d = by.get(nm.toUpperCase());
    return d ? { key: d.number, ok: d.usable, reason: d.usable ? null : d.reason ?? 'not-usable' } : { key: nm, ok: false, reason: 'missing' };
  });
  return { state: detail.length > 0 && detail.every((x) => x.ok) ? 'green' : 'red', detail };
}
export interface WfActivityFact { id: string; code: string; ready: boolean; blockedBy: readonly string[] }
export function predecessorsVerdict(activityIds: readonly string[], acts: readonly WfActivityFact[]): WfSourceVerdict {
  const by = new Map(acts.map((a) => [a.id, a]));
  const detail = [...new Set(activityIds)].map((id) => {
    const a = by.get(id);
    return a ? { key: a.code, ok: a.ready, reason: a.ready ? null : `blocked-by:${a.blockedBy.join(',')}` } : { key: id, ok: false, reason: 'missing' };
  });
  if (!detail.length) return { state: 'red', detail: [{ key: '-', ok: false, reason: 'no-activity' }] };
  return { state: detail.every((x) => x.ok) ? 'green' : 'red', detail };
}

/* §9.7, PPC on the package (Last Planner): a package released for a week is that week's commitment; it is done when it
   was closed complete before the week ended. A week counts once it has ended (today ≥ its start + 7). Not done: the
   reason given at closing, else "other". The result is a WeeklyPlan list, so the PPC is the same rule (ppc) as the
   activities' weekly plan. Weeks are grouped by the week start of the board (the caller gives packages of one alignment). */
export interface WfCommittedPackage { id: string; weekStart: string; closedOn: string | null; complete: boolean; missReason: RncReason | null }
export function packagePlans(pkgs: readonly WfCommittedPackage[], today: string): WeeklyPlan[] {
  const by = new Map<string, WfCommittedPackage[]>();
  for (const p of pkgs) by.set(p.weekStart, [...(by.get(p.weekStart) ?? []), p]);
  return [...by.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([weekStart, ps]) => {
    const end = new Date(Date.parse(`${weekStart}T00:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    const closed = today >= end;
    return {
      weekStart, closed,
      items: ps.map((p) => {
        const done = p.complete && p.closedOn !== null && p.closedOn < end;
        return { activityId: p.id, done: closed || done ? done : null, reason: closed && !done ? p.missReason ?? 'other' : null };
      }),
    };
  });
}

/* WF-1 readiness from quality (WORK-FRONTS.md §4, "hold points"): a cell of a part may start only when every earlier
   part of the same work that is a hold point is accepted on that cell (quality's accepted cells, keyed part|place as
   quality-cells.ts cellKey). A cell with no earlier hold point waits for nothing. Red with the cells and the parts awaited. */
export interface WfPart { id: string; code: string; holdPoint: boolean }
export function holdPointsVerdict(cells: readonly { componentId: string | null; placeId: string; code: string }[], parts: readonly WfPart[], accepted: ReadonlySet<string>): WfSourceVerdict {
  const detail = cells.flatMap((c) => {
    const at = c.componentId ? parts.findIndex((p) => p.id === c.componentId) : -1;
    const holds = at > 0 ? parts.slice(0, at).filter((p) => p.holdPoint) : [];
    if (!holds.length) return [];
    const waiting = holds.filter((h) => !accepted.has(`${h.id}|${c.placeId}`)).map((h) => h.code);
    return [{ key: c.code, ok: waiting.length === 0, reason: waiting.length ? `hold:${waiting.join(',')}` : null }];
  });
  return { state: detail.every((d) => d.ok) ? 'green' : 'red', detail };
}

/* WF-2 §3 / §9.1, the weekly proposal of packages (deterministic): the cells left, in the order given (schedule, then
   place order), are packed into packages up to one crew-week of man-hours. A natural group (a row, a tray route, a
   system) is kept whole when it fits; a group larger than a crew-week is cut by cells. Cells without a constraint come
   first; cells with one go to separate packages, one set per constraint label, so the clean work is never held back. */
export interface WfProposalCell { cell: ScopeCell; mh: number; group?: string | null; blockedBy?: string | null }
export interface WfProposedPackage { cells: ScopeCell[]; mh: number; blockedBy: string | null }
export function proposePackages(cells: readonly WfProposalCell[], capacityMh: number): WfProposedPackage[] {
  if (!(capacityMh > 0)) return [];
  const pack = (list: readonly WfProposalCell[], blockedBy: string | null): WfProposedPackage[] => {
    const out: WfProposedPackage[] = [];
    let cur: WfProposalCell[] = []; let mh = 0;
    const close = () => { if (cur.length) out.push({ cells: cur.map((c) => c.cell), mh: Math.round(mh * 100) / 100, blockedBy }); cur = []; mh = 0; };
    /* the natural groups, in order of first appearance; a cell without a group is a group of its own */
    const groups: WfProposalCell[][] = [];
    const at = new Map<string, number>();
    for (const c of list) {
      if (!c.group) { groups.push([c]); continue; }
      const i = at.get(c.group);
      if (i === undefined) { at.set(c.group, groups.length); groups.push([c]); } else groups[i]!.push(c);
    }
    for (const g of groups) {
      const gmh = g.reduce((t, c) => t + c.mh, 0);
      if (mh + gmh <= capacityMh) { cur.push(...g); mh += gmh; continue; }
      if (gmh <= capacityMh) { close(); cur.push(...g); mh = gmh; continue; }
      for (const c of g) { if (cur.length && mh + c.mh > capacityMh) close(); cur.push(c); mh += c.mh; }
    }
    close();
    return out;
  };
  const free = cells.filter((c) => !c.blockedBy);
  const labels = [...new Set(cells.filter((c) => c.blockedBy).map((c) => c.blockedBy!))];
  return [...pack(free, null), ...labels.flatMap((l) => pack(cells.filter((c) => c.blockedBy === l), l))];
}

/* WF-2 §4.3, the ready backlog of a discipline: man-hours of packages ready or released ÷ the weekly capacity of its
   crews, in weeks; target 2 weeks (below amber, below 1 red). No crew of the discipline: no figure. */
export function readyBacklog(packagesMh: readonly number[], crewsCapacity: readonly number[], target = 2): { weeks: number | null; band: 'ok' | 'amber' | 'red' | null } {
  const cap = crewsCapacity.reduce((t, x) => t + x, 0);
  if (!(cap > 0)) return { weeks: null, band: null };
  const weeks = Math.round((packagesMh.reduce((t, x) => t + x, 0) / cap) * 100) / 100;
  return { weeks, band: weeks >= target ? 'ok' : weeks >= 1 ? 'amber' : 'red' };
}

/* WF-2 §7 / §9.6, productivity of a package from the daily reports: on an approved day, the work lines of a work and
   part give the crew's hours (hours × people; people unset: the foreman and helpers named) and the cells done. The
   package earns its cells × the norm, and takes the day's hours in proportion to its share of the cells. A day whose
   earned hours pass 1.5 × the hours present is flagged (E11). */
export interface WfReportLine { hours: number; people?: number | null; foreman?: string | null; helpers?: readonly string[] | null }
export const lineHours = (l: WfReportLine) => (l.hours > 0 ? l.hours * ((l.people ?? 0) > 0 ? l.people! : (l.foreman ? 1 : 0) + (l.helpers?.length ?? 0)) : 0);
export interface WfDayShare { date: string; lines: readonly WfReportLine[]; cells: number; mine: number }
export function packageProductivity(days: readonly WfDayShare[], mhPerCell: number) {
  const rows = days.filter((d) => d.cells > 0 && d.mine > 0).map((d) => {
    const present = d.lines.reduce((t, l) => t + lineHours(l), 0);
    const day = unreasonableDay([{ qty: d.cells, norm: mhPerCell }], present);
    return { date: d.date, earned: Math.round(d.mine * mhPerCell * 100) / 100, actual: Math.round(present * (d.mine / d.cells) * 100) / 100, flag: present > 0 && day.flag };
  });
  const earned = Math.round(rows.reduce((t, r) => t + r.earned, 0) * 100) / 100;
  const actual = Math.round(rows.reduce((t, r) => t + r.actual, 0) * 100) / 100;
  return { earned, actual, ...productivity(earned, actual), days: rows };
}

/* ---------------------------------------------------------------- WF-4e: a norm learned from closed packages */
/** the man-hours a cell actually took, learned from the project's closed packages of a work and part: each package's
    present hours ÷ its cells done, the packages outside 1.5 × the interquartile range dropped (a day badly reported
    must not teach), then weighted by cells. Fewer than `min` packages teach nothing. The learned figure is a proposal
    next to the current norm; a person adopts it. */
export function learnNorm(samples: readonly { id: string; hours: number; cells: number }[], min = 3) {
  const rates = samples.filter((s) => s.cells > 0 && s.hours > 0).map((s) => ({ ...s, rate: s.hours / s.cells })).sort((a, b) => a.rate - b.rate);
  if (rates.length < min) return { norm: null, used: rates.length, dropped: [] as string[], p25: null, p75: null };
  const q = (p: number) => { const i = (rates.length - 1) * p; const lo = Math.floor(i); const hi = Math.ceil(i); return rates[lo]!.rate + (rates[hi]!.rate - rates[lo]!.rate) * (i - lo); };
  const p25 = q(0.25); const p75 = q(0.75); const k = 1.5 * (p75 - p25);
  const kept = rates.filter((r) => r.rate >= p25 - k - 1e-9 && r.rate <= p75 + k + 1e-9);
  const cells = kept.reduce((t, r) => t + r.cells, 0);
  const norm = Math.round((kept.reduce((t, r) => t + r.hours, 0) / cells) * 100) / 100;
  return { norm, used: kept.length, dropped: rates.filter((r) => !kept.includes(r)).map((r) => r.id), p25: Math.round(p25 * 100) / 100, p75: Math.round(p75 * 100) / 100 };
}
