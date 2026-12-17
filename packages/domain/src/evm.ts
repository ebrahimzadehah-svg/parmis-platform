/* Cost control and earned value for the project-controls module (PHASE6_PLAN 6.1 step PC-7; legacy evm.js, cbs.js).
   - Everything is in the project's base currency; other currencies are converted with the project's rates, and an amount
     whose currency has no rate is left out and reported (never silently mixed).
   - BAC: the budget of the cost accounts (with approved changes), or a manual BAC.
   - PV(t): the cost-loaded plan on the baseline dates (the current plan without a baseline), scaled to BAC; without any
     priced resource, BAC times the planned progress curve of the schedule (legacy: physical progress × BAC).
   - EV: each activity's budget times its actual progress, scaled to BAC (legacy: BAC × physical progress).
   - AC: costs recorded up to the date; advance payments are left out unless the project says otherwise (legacy).
   - Earned Schedule: ES is the time at which PV reached today's EV; SPI(t) = ES / AT; forecast finish = start + PD / SPI(t).
   - EAC by four methods (legacy EVM_EAC) and bottom-up from the cost accounts; ETC, VAC and TCPI.
   - Cost accounts (CBS): budget, committed, actual, remaining commitment, ETC, EAC and variance per account.
   Pure functions, no I/O. */
import { activityCosts, costByDay, resourceSummary, type Assignment, type LoadInput, type Overhead, type ResourceDef } from './resources';
import type { CalendarDef, ScheduledActivity, ScheduleTotals } from './scheduling';

export type EacMethod = 'cpi' | 'cpispi' | 'bac' | 'mgmt' | 'cbs';
export const EAC_METHODS: readonly EacMethod[] = ['cpispi', 'cpi', 'bac', 'mgmt', 'cbs'];

export interface Amount { amount: number; currency: string }
/* rates: units of the base currency for one unit of each currency; the base itself is 1 */
export function toBase(m: Amount, base: string, rates: Record<string, number>): number | null {
  if (m.currency === base) return m.amount;
  const r = rates[m.currency];
  return r && r > 0 ? m.amount * r : null;
}

export interface CostAccount { id: string; code: string; name: string; budget: number; etcManual: number | null }
export interface Commitment { id: string; accountId: string | null; amount: number; status: 'open' | 'closed' | 'cancelled' }
export interface ActualCost { date: string; amount: number; accountId: string | null; commitmentId: string | null; advance: boolean }
export interface CbsRow {
  account: CostAccount; budget: number; committed: number; actual: number; remainingCommitment: number;
  uncommitted: number; etc: number; eac: number; variance: number;
}
export interface CbsReport { rows: CbsRow[]; totals: Omit<CbsRow, 'account' | 'uncommitted'>; unallocated: number; paidByCommitment: Record<string, number> }

/* legacy cbsCalc: ETC = what is still owed on open commitments + the budget not yet committed or spent outside them
   (or a manual ETC for the uncommitted part); EAC = actual + ETC */
export function cbsReport(accounts: CostAccount[], commitments: Commitment[], costs: ActualCost[], opts: { advancesInAc: boolean; asOf?: string | null } = { advancesInAc: false }): CbsReport {
  const live = commitments.filter((c) => c.status !== 'cancelled');
  const byId = new Map(live.map((c) => [c.id, c]));
  const paid: Record<string, number> = {};
  const counted = costs.filter((c) => (!opts.asOf || c.date <= opts.asOf) && (opts.advancesInAc || !c.advance));
  for (const c of counted) if (c.commitmentId) paid[c.commitmentId] = (paid[c.commitmentId] ?? 0) + c.amount;
  const acc = new Map(accounts.map((a) => [a.id, { account: a, budget: a.budget, committed: 0, actual: 0, actualOutside: 0, remainingCommitment: 0 }]));
  for (const c of live) {
    const g = c.accountId ? acc.get(c.accountId) : undefined; if (!g) continue;
    g.committed += c.amount;
    if (c.status === 'open') g.remainingCommitment += Math.max(0, c.amount - (paid[c.id] ?? 0));
  }
  let unallocated = 0;
  for (const c of counted) {
    const accountId = c.accountId ?? (c.commitmentId ? byId.get(c.commitmentId)?.accountId ?? null : null);
    const g = accountId ? acc.get(accountId) : undefined;
    if (!g) { unallocated += c.amount; continue; }
    g.actual += c.amount;
    if (!c.commitmentId || !byId.has(c.commitmentId)) g.actualOutside += c.amount;
  }
  const rows: CbsRow[] = [...acc.values()].map((g) => {
    const uncommitted = Math.max(0, g.budget - g.committed - g.actualOutside);
    const etc = g.remainingCommitment + (g.account.etcManual ?? uncommitted);
    const eac = g.actual + etc;
    return { account: g.account, budget: g.budget, committed: g.committed, actual: g.actual, remainingCommitment: g.remainingCommitment, uncommitted, etc, eac, variance: g.budget - eac };
  });
  const sum = (k: 'budget' | 'committed' | 'actual' | 'remainingCommitment' | 'etc' | 'eac' | 'variance') => rows.reduce((n, r) => n + r[k], 0);
  return {
    rows, unallocated, paidByCommitment: paid,
    totals: { budget: sum('budget'), committed: sum('committed'), actual: sum('actual') + unallocated, remainingCommitment: sum('remainingCommitment'), etc: sum('etc'), eac: sum('eac') + unallocated, variance: sum('variance') - unallocated },
  };
}

/* cumulative actual cost by date (the AC curve) */
export function actualCostAt(costs: ActualCost[], iso: string, advancesInAc: boolean): number {
  return costs.reduce((n, c) => n + (c.date <= iso && (advancesInAc || !c.advance) ? c.amount : 0), 0);
}

export interface EvmInput {
  bac: number;
  /* cumulative planned value by date, ascending, ending at BAC (already scaled) */
  pv: { date: string; value: number }[];
  ev: number; ac: number; dataDate: string;
  method: EacMethod; etcManual: number | null; cbsEac: number | null;
}
export interface EvmResult {
  BAC: number; PV: number; EV: number; AC: number; SV: number; CV: number; SPI: number | null; CPI: number | null;
  ES: number | null; AT: number; PD: number; SPIt: number | null; start: string; plannedFinish: string; forecastFinish: string | null; finishDelay: number | null;
  EACs: Record<EacMethod, number | null>; EAC: number | null; ETC: number | null; VAC: number | null; TCPI: number | null;
  plannedPct: number | null; earnedPct: number | null;
}

const DAY = 86_400_000;
const dn = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const isoOf = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

/* PV on a date from the cumulative curve (linear between points, 0 before the start, BAC after the end) */
export function pvAt(pv: { date: string; value: number }[], iso: string): number {
  if (!pv.length || iso < pv[0]!.date) return 0;
  const last = pv[pv.length - 1]!; if (iso >= last.date) return last.value;
  const i = pv.findIndex((p) => p.date >= iso);
  const a = pv[i - 1]!; const b = pv[i]!;
  if (b.date === iso) return b.value;
  return a.value + (b.value - a.value) * ((dn(iso) - dn(a.date)) / Math.max(1, dn(b.date) - dn(a.date)));
}

export function earnedValue(x: EvmInput): EvmResult | null {
  if (!x.pv.length) return null;
  const start = x.pv[0]!.date; const plannedFinish = x.pv[x.pv.length - 1]!.date;
  const PV = pvAt(x.pv, x.dataDate); const EV = x.ev; const AC = x.ac; const BAC = x.bac;
  const SPI = PV > 0 ? EV / PV : null; const CPI = AC > 0 ? EV / AC : null;
  /* Earned Schedule (legacy evmCalc): the day the plan had earned what has been earned now, interpolated in the day */
  let ES: number | null = null;
  if (EV > 0) {
    const s0 = dn(start); const f0 = dn(plannedFinish); let prev = 0;
    for (let d = s0; d <= f0; d++) {
      const p = pvAt(x.pv, isoOf(d));
      if (p >= EV - 1e-9) { ES = d - s0 + (p > prev ? (EV - prev) / (p - prev) : 0); break; }
      prev = p; ES = d - s0 + 1;
    }
  }
  const AT = Math.max(1, dn(x.dataDate) - dn(start) + 1); const PD = dn(plannedFinish) - dn(start) + 1;
  const SPIt = ES !== null ? ES / AT : null;
  const forecastFinish = SPIt && SPIt > 0 ? isoOf(Math.round(dn(start) + PD / SPIt - 1)) : null;
  /* AUD #12: a ratio whose denominator is zero is unavailable, never filled with 1 or 0: an EAC method that needs CPI or
     SPI gives none until they exist, and the chosen method's EAC is then unavailable rather than another method's */
  const EACs: Record<EacMethod, number | null> = {
    cpi: CPI ? BAC / CPI : null,
    cpispi: CPI && SPI ? AC + (BAC - EV) / (CPI * SPI) : null,
    bac: AC + (BAC - EV),
    mgmt: x.etcManual !== null && x.etcManual >= 0 ? AC + x.etcManual : null,
    cbs: x.cbsEac,
  };
  const EAC = EACs[x.method] ?? null;
  return {
    BAC, PV, EV, AC, SV: EV - PV, CV: EV - AC, SPI, CPI, ES, AT, PD, SPIt, start, plannedFinish, forecastFinish,
    finishDelay: forecastFinish ? dn(forecastFinish) - dn(plannedFinish) : null,
    EACs, EAC, ETC: EAC === null ? null : EAC - AC, VAC: EAC === null ? null : BAC - EAC, TCPI: BAC - AC > 0 ? (BAC - EV) / (BAC - AC) : null,
    plannedPct: BAC > 0 ? PV / BAC : null, earnedPct: BAC > 0 ? EV / BAC : null,
  };
}

/* the cumulative curve from daily amounts (date numbers), scaled so that it ends at `total` */
export function cumulativeCurve(daily: Map<number, number>, total: number): { date: string; value: number }[] {
  const days = [...daily.keys()].sort((a, b) => a - b);
  const sum = days.reduce((n, d) => n + daily.get(d)!, 0);
  if (!days.length || sum <= 0) return [];
  const k = total > 0 ? total / sum : 1; let acc = 0;
  return days.map((d) => { acc += daily.get(d)! * k; return { date: isoOf(d), value: acc }; });
}

/* ---------------------------------------------------------------- the project's EVM from its schedule and resources */


export interface ProjectEvmInput {
  calendar: CalendarDef; start: string; dataDate: string | null;
  activities: { result: ScheduledActivity; internalDays: number | null; assignments: Assignment[] }[];
  totals: ScheduleTotals | null;
  overheads: Overhead[]; resources: ResourceDef[];
  base: string; rates: Record<string, number>;
  /* BAC from the cost accounts or a manual figure; null: the cost-loaded schedule itself */
  bac: number | null;
  costs: ActualCost[]; advancesInAc: boolean;
  method: EacMethod; etcManual: number | null; cbsEac: number | null;
}
export interface ProjectEvm {
  evm: EvmResult; curve: { date: string; value: number }[];
  /* false: no priced resource, PV and EV follow the schedule's progress (duration weighted) */
  costWeighted: boolean;
  /* resource currencies without a rate: their costs are not in BAC, PV or EV */
  missingRates: string[];
}

export function projectEvm(x: ProjectEvmInput): ProjectEvm | null {
  if (!x.dataDate) return null;
  const missing = new Set<string>();
  const defs = x.resources.map((r) => {
    if (r.unitPrice === null || r.unitPrice === undefined) return { ...r, unitPrice: null, currency: x.base };
    const v = toBase({ amount: r.unitPrice, currency: r.currency ?? x.base }, x.base, x.rates);
    if (v === null) { missing.add(r.currency ?? ''); return { ...r, unitPrice: null, currency: x.base }; }
    return { ...r, unitPrice: v, currency: x.base };
  });
  const leaves = x.activities.filter((a) => !a.result.summary);
  /* the plan: baseline dates when there is a baseline, else the current early dates; no actual dates */
  const finish = leaves.reduce((m, a) => ((a.result.baselineFinish ?? a.result.earlyFinish) > m ? (a.result.baselineFinish ?? a.result.earlyFinish) : m), x.start);
  const plan: LoadInput = {
    calendar: x.calendar, projectStart: x.start, projectFinish: finish, overheads: x.overheads,
    activities: leaves.map((a) => ({ id: a.result.id, start: a.result.baselineStart ?? a.result.earlyStart, durationDays: a.result.durationDays, internalDays: a.internalDays, milestone: a.result.milestone, assignments: a.assignments })),
  };
  const daily = costByDay(plan, defs).get(x.base) ?? new Map<number, number>();
  const planTotal = [...daily.values()].reduce((n, v) => n + v, 0);
  const AC = actualCostAt(x.costs, x.dataDate, x.advancesInAc);
  if (planTotal > 0) {
    const bac = x.bac ?? planTotal;
    const curve = cumulativeCurve(daily, bac);
    const k = bac / planTotal;
    /* EV: each activity's budget × its actual progress; overhead (level of effort) earns what it planned */
    const costs = activityCosts(plan, defs);
    let ev = 0; let actTotal = 0;
    for (const a of leaves) { const c = costs.get(a.result.id)?.byCurrency[x.base] ?? 0; actTotal += c; ev += c * Math.min(1, Math.max(0, a.result.actualPct)); }
    const ohDaily = costByDay({ ...plan, activities: [] }, defs).get(x.base) ?? new Map<number, number>();
    const cut = dn(x.dataDate);
    const ohEarned = [...ohDaily.entries()].reduce((n, [d, v]) => n + (d <= cut ? v : 0), 0);
    void actTotal;
    const evm = earnedValue({ bac, pv: curve, ev: (ev + ohEarned) * k, ac: AC, dataDate: x.dataDate, method: x.method, etcManual: x.etcManual, cbsEac: x.cbsEac });
    return evm ? { evm, curve, costWeighted: true, missingRates: [...missing] } : null;
  }
  /* no priced resource: BAC × the schedule's progress (legacy) */
  if (!x.totals || !x.totals.curve.length || !x.bac) return null;
  const curve = x.totals.curve.map((p) => ({ date: p.date, value: p.planned * x.bac! }));
  const evm = earnedValue({ bac: x.bac, pv: curve, ev: x.bac * x.totals.actualPct, ac: AC, dataDate: x.dataDate, method: x.method, etcManual: x.etcManual, cbsEac: x.cbsEac });
  return evm ? { evm, curve, costWeighted: false, missingRates: [...missing] } : null;
}

/* ---------------------------------------------------------------- the whole cost picture of a project */

export interface CostAccountDef { id: string; code: string; name: string; budgetMode: 'resources' | 'manual'; budgetManual: number | null; budgetChanges: number; etcManual: number | null }
export interface CostPictureInput {
  base: string; rates: Record<string, number>;
  method: EacMethod; etcManual: number | null; bacManual: number | null; advancesInAc: boolean;
  accounts: CostAccountDef[];
  resources: (ResourceDef & { accountId?: string | null })[];
  commitments: { id: string; accountId: string | null; amount: number; currency: string; status: Commitment['status'] }[];
  costs: { date: string; amount: number; currency: string; accountId: string | null; commitmentId: string | null; advance: boolean }[];
  schedule: null | { calendar: CalendarDef; start: string; dataDate: string | null; totals: ScheduleTotals | null; overheads: Overhead[]; activities: { result: ScheduledActivity; internalDays: number | null; assignments: Assignment[] }[] };
}
export interface CostPicture {
  /* budget of each account in the base currency (resources linked to it, or the manual figure, plus approved changes) */
  budgets: Record<string, number>;
  /* planned cost of each resource in the base currency */
  resourceCost: Record<string, number>;
  cbs: CbsReport; bac: number | null; evm: ProjectEvm | null;
  /* currencies used without a rate: left out everywhere */
  missingRates: string[];
}

export function costPicture(x: CostPictureInput): CostPicture {
  const missing = new Set<string>();
  const conv = (amount: number, currency: string) => { const v = toBase({ amount, currency }, x.base, x.rates); if (v === null) missing.add(currency); return v; };
  /* planned cost per resource on the plan dates (baseline when there is one) */
  const resourceCost: Record<string, number> = {};
  if (x.schedule) {
    const leaves = x.schedule.activities.filter((a) => !a.result.summary);
    const finish = leaves.reduce((m, a) => ((a.result.baselineFinish ?? a.result.earlyFinish) > m ? (a.result.baselineFinish ?? a.result.earlyFinish) : m), x.schedule.start);
    const plan: LoadInput = {
      calendar: x.schedule.calendar, projectStart: x.schedule.start, projectFinish: finish, overheads: x.schedule.overheads,
      activities: leaves.map((a) => ({ id: a.result.id, start: a.result.baselineStart ?? a.result.earlyStart, durationDays: a.result.durationDays, internalDays: a.internalDays, milestone: a.result.milestone, assignments: a.assignments })),
    };
    for (const s of resourceSummary(plan, x.resources)) {
      if (s.cost === null) continue;
      const v = conv(s.cost, s.resource.currency ?? x.base); if (v !== null) resourceCost[s.resource.id] = v;
    }
  }
  const budgets: Record<string, number> = {};
  for (const a of x.accounts) {
    const fromResources = x.resources.filter((r) => r.accountId === a.id).reduce((n, r) => n + (resourceCost[r.id] ?? 0), 0);
    budgets[a.id] = (a.budgetMode === 'manual' ? a.budgetManual ?? 0 : fromResources) + a.budgetChanges;
  }
  const cbs = cbsReport(
    x.accounts.map((a) => ({ id: a.id, code: a.code, name: a.name, budget: budgets[a.id]!, etcManual: a.etcManual })),
    x.commitments.flatMap((c) => { const v = conv(c.amount, c.currency); return v === null ? [] : [{ id: c.id, accountId: c.accountId, amount: v, status: c.status }]; }),
    x.costs.flatMap((c) => { const v = conv(c.amount, c.currency); return v === null ? [] : [{ date: c.date, amount: v, accountId: c.accountId, commitmentId: c.commitmentId, advance: c.advance }]; }),
    { advancesInAc: x.advancesInAc },
  );
  const bac = x.bacManual ?? (x.accounts.length ? Object.values(budgets).reduce((n, v) => n + v, 0) : null);
  const acCosts: ActualCost[] = x.costs.flatMap((c) => { const v = toBase({ amount: c.amount, currency: c.currency }, x.base, x.rates); return v === null ? [] : [{ date: c.date, amount: v, accountId: c.accountId, commitmentId: c.commitmentId, advance: c.advance }]; });
  const evm = x.schedule ? projectEvm({
    calendar: x.schedule.calendar, start: x.schedule.start, dataDate: x.schedule.dataDate, totals: x.schedule.totals, activities: x.schedule.activities,
    overheads: x.schedule.overheads, resources: x.resources, base: x.base, rates: x.rates, bac: bac && bac > 0 ? bac : null,
    costs: acCosts, advancesInAc: x.advancesInAc, method: x.method, etcManual: x.etcManual, cbsEac: x.accounts.length ? cbs.totals.eac : null,
  }) : null;
  for (const m of evm?.missingRates ?? []) missing.add(m);
  return { budgets, resourceCost, cbs, bac, evm, missingRates: [...missing].filter((c) => c !== x.base) };
}
