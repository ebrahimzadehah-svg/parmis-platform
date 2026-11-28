/* Quality control of execution (docs/modules/QUALITY_DESIGN.md, step Q-1). An inspection and test plan (ITP) lists the
   points of a work in order: hold (H: work stops until it is released), witness (W: the other party is invited), review
   of records (R) and internal inspection (I). An inspection request (IR) names its points by id; its result is accepted,
   accepted with comments, or rejected (then a new request, round + 1). A hold point not yet released stops any later
   point of the same work from being requested. A nonconformity (NCR) is contained, given a disposition that someone
   other than its author approves (use as is and repair also need the client's agreement), its corrective actions are
   followed in the action register, and it is closed only when the disposition is verified and the actions closed. A
   punch item is closed by someone other than its owner. The dossier of a work is ready only when every point passed,
   no NCR is open and no category A punch item is open. Pure rules, no I/O. */

export const POINT_TYPES = ['H', 'W', 'R', 'I'] as const;
export type PointType = (typeof POINT_TYPES)[number];
export const INSPECTION_RESULTS = ['accepted', 'accepted-with-comments', 'rejected'] as const;
export type InspectionResult = (typeof INSPECTION_RESULTS)[number];
export type InspectionState = 'requested' | 'inspected' | 'cancelled';
export interface ItpPoint { id: string; seq: number; type: PointType; title: string; active: boolean }
export interface InspectionFacts { id: string; pointIds: string[]; state: InspectionState; result: InspectionResult | null; round: number; requestedAt: string; inspectedAt: string | null }

export type PointStatus = 'pending' | 'requested' | 'passed' | 'failed';
/* the state of each point from the requests that name it: the latest decides */
export function pointStatus(point: Pick<ItpPoint, 'id'>, inspections: readonly InspectionFacts[]): PointStatus {
  const mine = inspections.filter((i) => i.state !== 'cancelled' && i.pointIds.includes(point.id)).sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
  const last = mine[0];
  if (!last) return 'pending';
  if (last.state === 'requested') return 'requested';
  return last.result === 'rejected' ? 'failed' : 'passed';
}
/* the hold points before these points that are not released (passed): a request for them waits */
export function blockingHolds(points: readonly ItpPoint[], wanted: readonly string[], inspections: readonly InspectionFacts[]): ItpPoint[] {
  const active = points.filter((p) => p.active);
  const first = Math.min(...active.filter((p) => wanted.includes(p.id)).map((p) => p.seq));
  if (!Number.isFinite(first)) return [];
  return active.filter((p) => p.type === 'H' && p.seq < first && !wanted.includes(p.id) && pointStatus(p, inspections) !== 'passed');
}

/* ---------------------------------------------------------------- nonconformity */
export const NCR_SEVERITIES = ['minor', 'major', 'critical'] as const;
export type NcrSeverity = (typeof NCR_SEVERITIES)[number];
export const NCR_SOURCES = ['inspection', 'site', 'supplier', 'client', 'audit', 'internal'] as const;
export type NcrSource = (typeof NCR_SOURCES)[number];
export const DISPOSITIONS = ['rework', 'repair', 'use-as-is', 'reject', 'regrade'] as const;
export type Disposition = (typeof DISPOSITIONS)[number];
/* the client agrees before a nonconforming work is kept as it is or repaired instead of made to the requirement */
export const needsClient = (d: Disposition) => d === 'use-as-is' || d === 'repair';
export const NCR_STATES = ['open', 'proposed', 'approved', 'implemented', 'verified', 'closed', 'void'] as const;
export type NcrState = (typeof NCR_STATES)[number];
export type NcrStep = 'propose' | 'approve' | 'reject-proposal' | 'implement' | 'verify' | 'close' | 'reopen' | 'void';
export interface NcrFacts {
  state: NcrState; author: boolean; manage: boolean; request: boolean; independent: boolean;
  disposition: Disposition | null; clientApproval: string | null; openActions: number; hasCause: boolean;
}
export type NcrIssue = 'not-allowed' | 'state' | 'disposition' | 'client' | 'self-approval' | 'actions' | 'cause';

export function checkNcrStep(step: NcrStep, f: NcrFacts): NcrIssue | null {
  switch (step) {
    case 'propose':
      if (!(f.manage || f.request)) return 'not-allowed';
      if (f.state !== 'open') return 'state';
      return f.disposition ? null : 'disposition';
    case 'reject-proposal': return !f.manage ? 'not-allowed' : f.state !== 'proposed' ? 'state' : null;
    case 'approve':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'proposed') return 'state';
      if (f.independent && f.author) return 'self-approval';
      if (!f.disposition) return 'disposition';
      return needsClient(f.disposition) && !f.clientApproval?.trim() ? 'client' : null;
    case 'implement': return !(f.manage || f.request) ? 'not-allowed' : f.state !== 'approved' ? 'state' : null;
    case 'verify':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'implemented') return 'state';
      return f.independent && f.author ? 'self-approval' : null;
    case 'close':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'verified') return 'state';
      if (!f.hasCause) return 'cause';
      return f.openActions > 0 ? 'actions' : null;
    case 'reopen': return !f.manage ? 'not-allowed' : ['implemented', 'verified', 'closed'].includes(f.state) ? null : 'state';
    case 'void': return !f.manage ? 'not-allowed' : ['open', 'proposed'].includes(f.state) ? null : 'state';
  }
}
export function ncrTarget(step: NcrStep): NcrState {
  return ({ propose: 'proposed', 'reject-proposal': 'open', approve: 'approved', implement: 'implemented', verify: 'verified', close: 'closed', reopen: 'open', void: 'void' } as const)[step];
}
export const ncrOpen = (s: NcrState) => s !== 'closed' && s !== 'void';

/* ---------------------------------------------------------------- punch list */
export const PUNCH_CATEGORIES = ['A', 'B', 'C'] as const;
export type PunchCategory = (typeof PUNCH_CATEGORIES)[number];
export type PunchState = 'open' | 'ready' | 'closed' | 'void';
export type PunchStep = 'ready' | 'close' | 'return' | 'void';
export function checkPunchStep(step: PunchStep, f: { state: PunchState; owner: boolean; manage: boolean; request: boolean; independent: boolean }): 'not-allowed' | 'state' | 'self-close' | null {
  switch (step) {
    case 'ready': return !(f.owner || f.manage || f.request) ? 'not-allowed' : f.state !== 'open' ? 'state' : null;
    case 'close':
      if (!f.manage) return 'not-allowed';
      if (f.state !== 'ready') return 'state';
      return f.independent && f.owner ? 'self-close' : null;
    case 'return': return !f.manage ? 'not-allowed' : f.state !== 'ready' && f.state !== 'closed' ? 'state' : null;
    case 'void': return !f.manage ? 'not-allowed' : f.state === 'open' || f.state === 'ready' ? null : 'state';
  }
}
export const punchTarget = (s: PunchStep): PunchState => (s === 'ready' ? 'ready' : s === 'close' ? 'closed' : s === 'return' ? 'open' : 'void');

/* ---------------------------------------------------------------- dossier and indicators */
export interface Dossier {
  points: number; passed: number; failed: number; requested: number; holdsOpen: number;
  ncrOpen: number; punchOpen: Record<PunchCategory, number>; ready: boolean; missing: ('points' | 'ncr' | 'punch-a')[];
}
export function dossier(points: readonly ItpPoint[], inspections: readonly InspectionFacts[], ncrs: readonly { state: NcrState }[], punch: readonly { category: PunchCategory; state: PunchState }[]): Dossier {
  const active = points.filter((p) => p.active);
  const st = active.map((p) => ({ p, s: pointStatus(p, inspections) }));
  const punchOpen = { A: 0, B: 0, C: 0 } as Record<PunchCategory, number>;
  for (const x of punch) if (x.state === 'open' || x.state === 'ready') punchOpen[x.category]++;
  const passed = st.filter((x) => x.s === 'passed').length;
  const ncrOpenN = ncrs.filter((n) => ncrOpen(n.state)).length;
  const missing: Dossier['missing'] = [];
  if (active.length === 0 || passed < active.length) missing.push('points');
  if (ncrOpenN > 0) missing.push('ncr');
  if (punchOpen.A > 0) missing.push('punch-a');
  return {
    points: active.length, passed, failed: st.filter((x) => x.s === 'failed').length, requested: st.filter((x) => x.s === 'requested').length,
    holdsOpen: st.filter((x) => x.p.type === 'H' && x.s !== 'passed').length, ncrOpen: ncrOpenN, punchOpen, ready: missing.length === 0, missing,
  };
}

/* first-time pass: of the requests of the first round inspected, the share accepted (with or without comments) */
export function firstTimePass(inspections: readonly InspectionFacts[]): number | null {
  const first = inspections.filter((i) => i.round === 1 && i.state === 'inspected');
  if (!first.length) return null;
  return Math.round((first.filter((i) => i.result !== 'rejected').length / first.length) * 1000) / 10;
}
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2); return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
const days = (a: string, b: string) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000));
export function qualityIndicators(x: { inspections: readonly InspectionFacts[]; ncrs: readonly { state: NcrState; severity: NcrSeverity; raisedAt: string; closedAt: string | null }[]; punch: readonly { category: PunchCategory; state: PunchState; createdAt: string }[]; now: string }) {
  const openNcr = x.ncrs.filter((n) => ncrOpen(n.state));
  const bySeverity = Object.fromEntries(NCR_SEVERITIES.map((s) => [s, openNcr.filter((n) => n.severity === s).length])) as Record<NcrSeverity, number>;
  const openPunch = x.punch.filter((p) => p.state === 'open' || p.state === 'ready');
  return {
    firstTimePass: firstTimePass(x.inspections), inspections: x.inspections.filter((i) => i.state !== 'cancelled').length, awaiting: x.inspections.filter((i) => i.state === 'requested').length,
    ncrOpen: openNcr.length, ncrBySeverity: bySeverity, ncrClosed: x.ncrs.filter((n) => n.state === 'closed').length,
    ncrMedianDaysOpen: median(openNcr.map((n) => days(n.raisedAt, x.now))), ncrMedianDaysToClose: median(x.ncrs.filter((n) => n.closedAt).map((n) => days(n.raisedAt, n.closedAt!))),
    punchOpen: Object.fromEntries(PUNCH_CATEGORIES.map((c) => [c, openPunch.filter((p) => p.category === c).length])) as Record<PunchCategory, number>,
    punchOldestDays: openPunch.length ? Math.max(...openPunch.map((p) => days(p.createdAt, x.now))) : null,
  };
}
