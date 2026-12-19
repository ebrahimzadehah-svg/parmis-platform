/* Project risk management (F-012; legacy menu "changes and risk", legacy Monte Carlo P50/P80 of finish and cost).
   Pure rules shared by the server and the browser:
   - the 5 × 5 matrix: score = probability × impact (1..5 each), the level from fixed bands (ISO 31000 practice, written in
     every cell); the impact of a risk is the largest of its schedule, cost and other impacts;
   - expected monetary value (EMV) = probability of occurrence × mean of the three-point cost impact;
   - Monte Carlo (quantitative schedule and cost risk analysis): every iteration draws each leaf activity's duration from a
     triangular range (the project's default range around the planned duration, or the activity's own three points), lets
     each open quantified risk occur with its probability, adds its drawn days to its linked activities (or to the project
     finish when it names none) and its drawn cost, and runs one forward pass of the verified engine from the data date.
     A seeded generator makes every run repeatable (the same register gives the same P50/P80 on the server and in the
     browser). Cost per iteration = base cost × drawn cost factor + occurred risk costs + time-related cost × days of
     delay against the deterministic finish.
   Nothing here touches I/O. */
import { simulationNet, type ScheduleInput } from './scheduling';

export type RiskKind = 'threat' | 'opportunity';
export type RiskStatus = 'open' | 'monitoring' | 'occurred' | 'closed';
export type RiskResponse = 'avoid' | 'mitigate' | 'transfer' | 'accept' | 'exploit' | 'enhance' | 'share' | 'escalate';
export type RiskCategory = 'technical' | 'design' | 'procurement' | 'construction' | 'commercial' | 'contractual' | 'hse' | 'regulatory' | 'external' | 'organisational';
export type RiskLevel = 'low' | 'medium' | 'high' | 'critical';
export const RISK_KINDS: readonly RiskKind[] = ['threat', 'opportunity'];
export const RISK_STATUSES: readonly RiskStatus[] = ['open', 'monitoring', 'occurred', 'closed'];
export const RISK_CATEGORIES: readonly RiskCategory[] = ['technical', 'design', 'procurement', 'construction', 'commercial', 'contractual', 'hse', 'regulatory', 'external', 'organisational'];
/* the responses that fit each kind (PMBOK 7 / ISO 31000 treatment options) */
export const RISK_RESPONSES: Record<RiskKind, readonly RiskResponse[]> = { threat: ['avoid', 'mitigate', 'transfer', 'accept', 'escalate'], opportunity: ['exploit', 'enhance', 'share', 'accept', 'escalate'] };

export interface ThreePoint { min: number; ml: number; max: number }

/* ---------- qualitative assessment ---------- */
export const riskScore = (probability: number, impact: number) => clampScale(probability) * clampScale(impact);
const clampScale = (v: number) => Math.min(5, Math.max(1, Math.round(v)));
/* bands of the 25 scores: 1–4 low, 5–9 medium, 10–14 high, 15–25 critical */
export function riskLevel(score: number): RiskLevel { return score >= 15 ? 'critical' : score >= 10 ? 'high' : score >= 5 ? 'medium' : 'low'; }
export const RISK_LEVEL_ORDER: Record<RiskLevel, number> = { low: 0, medium: 1, high: 2, critical: 3 };

export interface RiskAssessment { probability: number; impactSchedule: number | null; impactCost: number | null; impactOther: number | null }
export function riskImpact(a: RiskAssessment): number { return Math.max(1, a.impactSchedule ?? 1, a.impactCost ?? 1, a.impactOther ?? 1); }

/* counts per cell, rows from probability 5 (top) to 1, columns impact 1..5 */
export function riskMatrix<T extends { id: string } & RiskAssessment>(risks: readonly T[]): string[][][] {
  const m: string[][][] = Array.from({ length: 5 }, () => Array.from({ length: 5 }, () => []));
  for (const r of risks) m[5 - clampScale(r.probability)]![clampScale(riskImpact(r)) - 1]!.push(r.id);
  return m;
}

export const triangularMean = (t: ThreePoint) => (t.min + t.ml + t.max) / 3;
/* a three-point estimate is valid when min ≤ most likely ≤ max */
export const validThreePoint = (t: ThreePoint | null | undefined) => !t || (Number.isFinite(t.min) && Number.isFinite(t.ml) && Number.isFinite(t.max) && t.min <= t.ml && t.ml <= t.max);

export interface RiskEntry extends RiskAssessment {
  id: string; kind: RiskKind; status: RiskStatus;
  /* quantification for the simulation: chance of occurrence 0..100 and three-point impacts (days, money in the base currency) */
  chance: number | null; days: ThreePoint | null; cost: ThreePoint | null; activityIds: string[];
  residual: RiskAssessment | null;
}
/* EMV: a threat costs, an opportunity saves (negative) */
export function riskEmv(r: Pick<RiskEntry, 'kind' | 'chance' | 'cost'>): number {
  if (!r.cost || r.chance === null) return 0;
  const v = (r.chance / 100) * triangularMean(r.cost);
  return r.kind === 'opportunity' ? -Math.abs(v) : Math.abs(v);
}
export const riskActive = (r: Pick<RiskEntry, 'status'>) => r.status === 'open' || r.status === 'monitoring';

export interface RiskSummary { total: number; active: number; byLevel: Record<RiskLevel, number>; threatsEmv: number; opportunitiesEmv: number; expectedDays: number; overdueActions: number }
export function riskSummary(risks: readonly (Pick<RiskEntry, 'kind' | 'status' | 'chance' | 'days' | 'cost' | keyof RiskAssessment> & { actionDue?: string | null })[], today: string): RiskSummary {
  const byLevel: Record<RiskLevel, number> = { low: 0, medium: 0, high: 0, critical: 0 };
  let threatsEmv = 0, opportunitiesEmv = 0, expectedDays = 0, active = 0, overdueActions = 0;
  for (const r of risks) {
    if (!riskActive(r)) continue;
    active++;
    byLevel[riskLevel(riskScore(r.probability, riskImpact(r)))]++;
    const e = riskEmv(r); if (e >= 0) threatsEmv += e; else opportunitiesEmv += e;
    if (r.days && r.chance !== null) expectedDays += (r.kind === 'opportunity' ? -1 : 1) * Math.abs((r.chance / 100) * triangularMean(r.days));
    if (r.actionDue && r.actionDue < today) overdueActions++;
  }
  return { total: risks.length, active, byLevel, threatsEmv, opportunitiesEmv, expectedDays, overdueActions };
}

/* ---------- Monte Carlo ---------- */
/* mulberry32: a small, well-mixed 32-bit generator; repeatable from its seed */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/* inverse of the triangular distribution's cumulative function */
export function triangular(u: number, t: ThreePoint): number {
  const { min: a, ml: c, max: b } = t;
  if (b <= a) return c;
  const f = (c - a) / (b - a);
  return u < f ? a + Math.sqrt(u * (b - a) * (c - a)) : b - Math.sqrt((1 - u) * (b - a) * (b - c));
}
/* nearest-rank percentile of sorted values */
export function percentile(sorted: readonly number[], p: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1))]!;
}

export interface SimulationSettings {
  iterations: number; seed: number;
  /* the default duration range of every activity, in percent of its planned duration (e.g. 90 / 100 / 125) */
  durationMinPct: number; durationMlPct: number; durationMaxPct: number;
  /* the cost of the work: the base (EAC, or BAC without progress) and its range in percent */
  costBase: number | null; costMinPct: number; costMaxPct: number;
  /* time-related cost (site overheads, equipment standing) per calendar day of delay against the deterministic finish */
  costPerDay: number;
  /* activity's own three-point durations in working days */
  ranges: Record<string, ThreePoint>;
}
export const DEFAULT_SIMULATION: SimulationSettings = { iterations: 1000, seed: 1405, durationMinPct: 90, durationMlPct: 100, durationMaxPct: 125, costBase: null, costMinPct: 95, costMaxPct: 115, costPerDay: 0, ranges: {} };

export interface SimulationRisk { id: string; kind: RiskKind; chance: number; days: ThreePoint | null; cost: ThreePoint | null; activityIds: string[] }
export interface SimulationResult {
  iterations: number; seed: number;
  deterministic: { finish: string; cost: number | null };
  finish: { p10: string; p50: string; p80: string; p90: string; mean: string; min: string; max: string; histogram: { date: string; count: number; cumulative: number }[] };
  cost: null | { p10: number; p50: number; p80: number; p90: number; mean: number; min: number; max: number; histogram: { value: number; count: number; cumulative: number }[] };
  /* chance of finishing on or before the date (the deadline when given, else the deterministic finish) */
  onTime: { date: string; probability: number };
  /* share of iterations where the activity drove the finish (criticality index), the activities above 5 % */
  criticality: { activityId: string; index: number }[];
  /* the risks that move the finish and the cost the most: mean with the risk occurring minus mean without (days, money) */
  drivers: { riskId: string; occurred: number; days: number; cost: number }[];
}

export function simulateRisk(schedule: ScheduleInput, risks: readonly SimulationRisk[], s: SimulationSettings): SimulationResult | null {
  const net = simulationNet(schedule);
  if (!net) return null;
  const n = net.ids.length;
  const index = new Map(net.ids.map((id, i) => [id, i]));
  const rnd = seededRandom(s.seed);
  const iterations = Math.min(10_000, Math.max(100, Math.round(s.iterations)));
  /* the three points of each leaf, in working days */
  const tp: (ThreePoint | null)[] = net.ids.map((id, i) => {
    if (net.summary[i] || net.milestone[i] || net.done[i]) return null;
    const own = s.ranges[id];
    if (own && validThreePoint(own)) return own;
    const d = net.remaining[i] ?? net.baseDays[i]!;
    return { min: (d * s.durationMinPct) / 100, ml: (d * s.durationMlPct) / 100, max: (d * s.durationMaxPct) / 100 };
  });
  const live = risks.filter((r) => r.chance > 0 && (r.days || r.cost));
  const detFinish = net.dayOf(net.finish);
  const finishes = new Float64Array(iterations); const costs = new Float64Array(iterations);
  const critical = new Uint32Array(n);
  const occurred = live.map(() => new Uint8Array(iterations));
  const riskCost = live.map(() => new Float64Array(iterations));
  const days = new Array<number>(n).fill(0);
  for (let k = 0; k < iterations; k++) {
    const extra = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const t = tp[i];
      if (!t) { days[i] = net.baseDays[i]!; continue; }
      const v = Math.max(1, Math.round(triangular(rnd(), t)));
      /* a started activity with its own remaining duration: the engine reads that one, the draw moves it */
      if (net.remaining[i] !== null) { days[i] = net.baseDays[i]!; if (v !== net.remaining[i]) extra.set(i, v - net.remaining[i]!); } else days[i] = v;
    }
    let tail = 0; let rc = 0;
    live.forEach((r, j) => {
      const hit = rnd() < r.chance / 100;
      /* the draws are taken either way, so one risk's chance does not shift every later draw */
      const du = rnd(), cu = rnd();
      if (!hit) return;
      occurred[j]![k] = 1;
      const sign = r.kind === 'opportunity' ? -1 : 1;
      if (r.days) {
        const d = Math.round(Math.abs(triangular(du, r.days))) * sign;
        const targets = r.activityIds.map((id) => index.get(id)).filter((i): i is number => i !== undefined && !net.summary[i] && !net.milestone[i] && !net.done[i]);
        if (targets.length) for (const i of targets) extra.set(i, (extra.get(i) ?? 0) + d);
        else tail += d;
      }
      if (r.cost) { const c = Math.abs(triangular(cu, r.cost)) * sign; riskCost[j]![k] = c; rc += c; }
    });
    const res = net.pass((i) => Math.max(1, days[i]!), extra.size ? extra : null);
    const fin = res.finish + tail;
    finishes[k] = fin;
    for (const i of res.path) critical[i]!++;
    if (s.costBase !== null) {
      const factor = triangular(rnd(), { min: s.costMinPct, ml: 100, max: s.costMaxPct }) / 100;
      costs[k] = s.costBase * factor + rc + s.costPerDay * (fin - detFinish);
    }
  }
  const fs = Array.from(finishes).sort((a, b) => a - b);
  const iso = (dn: number) => net.isoOf(Math.round(dn));
  const mean = (a: ArrayLike<number>) => { let t = 0; for (let i = 0; i < a.length; i++) t += a[i]!; return a.length ? t / a.length : 0; };
  const fHist = histogram(fs, 24).map((b) => ({ date: iso(b.value), count: b.count, cumulative: b.cumulative }));
  const deadline = schedule.deadline ?? null;
  const target = deadline ?? net.finish;
  const targetDn = net.dayOf(target);
  const cs = s.costBase !== null ? Array.from(costs).sort((a, b) => a - b) : null;
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    iterations, seed: s.seed,
    deterministic: { finish: net.finish, cost: s.costBase },
    finish: { p10: iso(percentile(fs, 10)), p50: iso(percentile(fs, 50)), p80: iso(percentile(fs, 80)), p90: iso(percentile(fs, 90)), mean: iso(mean(fs)), min: iso(fs[0]!), max: iso(fs[fs.length - 1]!), histogram: fHist },
    cost: cs ? { p10: r2(percentile(cs, 10)), p50: r2(percentile(cs, 50)), p80: r2(percentile(cs, 80)), p90: r2(percentile(cs, 90)), mean: r2(mean(cs)), min: r2(cs[0]!), max: r2(cs[cs.length - 1]!), histogram: histogram(cs, 24).map((b) => ({ value: r2(b.value), count: b.count, cumulative: b.cumulative })) } : null,
    onTime: { date: target, probability: fs.filter((v) => v <= targetDn).length / iterations },
    criticality: net.ids.map((id, i) => ({ activityId: id, index: critical[i]! / iterations })).filter((x) => x.index >= 0.05).sort((a, b) => b.index - a.index),
    drivers: live.map((r, j) => {
      const o = occurred[j]!; let nOn = 0, fOn = 0, fOff = 0, cOn = 0, cOff = 0;
      for (let k = 0; k < iterations; k++) { if (o[k]) { nOn++; fOn += finishes[k]!; cOn += costs[k]!; } else { fOff += finishes[k]!; cOff += costs[k]!; } }
      const nOff = iterations - nOn;
      return { riskId: r.id, occurred: nOn / iterations, days: nOn && nOff ? Math.round(((fOn / nOn) - (fOff / nOff)) * 10) / 10 : 0, cost: s.costBase !== null && nOn && nOff ? r2((cOn / nOn) - (cOff / nOff)) : 0 };
    }).sort((a, b) => Math.abs(b.days) - Math.abs(a.days) || Math.abs(b.cost) - Math.abs(a.cost)),
  };
}

/* equal-width bins of sorted values with the cumulative share at each bin's upper edge */
function histogram(sorted: readonly number[], bins: number): { value: number; count: number; cumulative: number }[] {
  if (!sorted.length) return [];
  const lo = sorted[0]!, hi = sorted[sorted.length - 1]!;
  if (hi === lo) return [{ value: lo, count: sorted.length, cumulative: 1 }];
  const w = (hi - lo) / bins;
  const out = Array.from({ length: bins }, (_, i) => ({ value: lo + w * (i + 1), count: 0, cumulative: 0 }));
  for (const v of sorted) out[Math.min(bins - 1, Math.floor((v - lo) / w))]!.count++;
  let c = 0; for (const b of out) { c += b.count; b.cumulative = c / sorted.length; }
  return out;
}
