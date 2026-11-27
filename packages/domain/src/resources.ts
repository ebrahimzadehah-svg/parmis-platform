/* Resources, cost and levelling for the project-controls module (PHASE6_PLAN 6.1 step PC-6; legacy rl2.js, res.js).
   - Five kinds, as in P6 and in a tender estimate: labor and equipment (a number per working day: crews, machines),
     material, subcontract and other costs (a total quantity spread evenly over the activity). Each resource has a unit
     and a unit price in its currency, so the schedule is cost-loaded (the base of EVM in PC-7 and of a tender estimate).
   - Each activity may carry resources and an internal estimated duration: the resources
     are spread over the internal duration from the activity's start; the schedule given to the client is not changed.
   - Overhead resources (project manager, site supervisor, guard…) are not assigned to activities: a number per working
     day over a date range (the whole project when empty).
   - Capacity is the most units of a resource available on one day; a day above it is over-allocated.
   - Levelling (legacy rlLevel / rlLevelAll): activities that have not started, are not milestones and carry no
     constraint are delayed, in order of start then float, by whole working days and only within their total float, until
     the demand fits the capacity. The project finish never moves: a move that would move it is not made. Nothing is
     saved here; the caller turns the moves into "start no earlier than" constraints if the user accepts them.
   Pure functions, no I/O; the same code runs in the browser and on the server. */
import { calculateSchedule, type CalendarMode, type ScheduleInput, type ScheduledActivity } from './scheduling';

export type ResourceKind = 'labor' | 'equipment' | 'material' | 'subcontract' | 'other';
export const RESOURCE_KINDS: readonly ResourceKind[] = ['labor', 'equipment', 'material', 'subcontract', 'other'];
/* labor and equipment are counted per working day; the others by total quantity */
export const isRateKind = (k: ResourceKind) => k === 'labor' || k === 'equipment';
export interface ResourceDef { id: string; code: string; name: string; kind: ResourceKind; unit?: string; unitPrice?: number | null; currency?: string; capacity: number | null }
/* rate: units per working day (labor, equipment); total: a quantity for the whole activity (material, subcontract, other) */
export interface Assignment { resourceId: string; unitsPerDay?: number | null; quantity?: number | null }
export interface Overhead { resourceId: string; unitsPerDay: number; from: string | null; to: string | null }
export interface LoadActivity {
  id: string; start: string; durationDays: number; internalDays?: number | null; milestone?: boolean; summary?: boolean;
  actualStart?: string | null; actualFinish?: string | null; assignments: Assignment[];
}
export interface LoadInput {
  calendar: { mode: CalendarMode; holidays: string[] };
  projectStart: string; projectFinish: string;
  activities: LoadActivity[]; overheads: Overhead[];
}
export interface OverStats { days: number; peak: number; first: string | null; total: number }

const DAY = 86_400_000;
/* units per working day of one assignment over a window of `days` working days */
export const dailyUnits = (a: Assignment, days: number) => (a.unitsPerDay ?? 0) + (a.quantity ? a.quantity / Math.max(1, days) : 0);
/* total quantity of one assignment over a window of `days` working days */
export const assignmentQuantity = (a: Assignment, days: number) => (a.unitsPerDay ?? 0) * days + (a.quantity ?? 0);
const dn = (iso: string) => Math.round(Date.parse(`${iso.slice(0, 10)}T00:00:00Z`) / DAY);
const iso = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);

export function workCalendar(c: { mode: CalendarMode; holidays: string[] }) {
  const hol = new Set(c.holidays);
  const isWork = (d: number) => {
    const wd = new Date(d * DAY).getUTCDay();
    if (c.mode === 'fri' && wd === 5) return false;
    if (c.mode === 'thufri' && (wd === 4 || wd === 5)) return false;
    return !hol.has(iso(d));
  };
  /* the last day of k working days starting at d (d itself counts when it is a working day) */
  const addWork = (d: number, k: number) => { let x = d; while (!isWork(x) && x < d + 400) x++; let n = 1; while (n < Math.max(1, k) && x < d + 20000) { x++; if (isWork(x)) n++; } return x; };
  const shift = (d: number, k: number) => { let x = d; let n = 0; while (n < k && x < d + 20000) { x++; if (isWork(x)) n++; } return x; };
  const between = (a: number, b: number) => { let n = 0; for (let d = a; d <= b && d < a + 20000; d++) if (isWork(d)) n++; return n; };
  return { isWork, addWork, shift, between };
}

/* the working window of an activity's resources: actual dates when it has them, else its start for the internal
   duration (the planned duration when no internal estimate is given) */
export function windowOf(a: LoadActivity, cal: ReturnType<typeof workCalendar>): { s: number; f: number; days: number } {
  const len = Math.max(1, Math.round(a.internalDays && a.internalDays > 0 ? a.internalDays : a.durationDays));
  const s = dn(a.actualStart ?? a.start);
  const f = a.actualFinish ? dn(a.actualFinish) : cal.addWork(s, len);
  return { s, f, days: cal.between(s, f) };
}

/* daily demand of one resource (or every resource of a kind): date number -> units */
export function dailyDemand(input: LoadInput, want: (resourceId: string) => boolean): Map<number, number> {
  const cal = workCalendar(input.calendar);
  const use = new Map<number, number>();
  const put = (s: number, f: number, n: number) => { for (let d = s; d <= f; d++) if (cal.isWork(d)) use.set(d, (use.get(d) ?? 0) + n); };
  for (const a of input.activities) {
    if (a.summary || a.milestone) continue;
    const mine = a.assignments.filter((x) => want(x.resourceId));
    if (!mine.length) continue;
    const w = windowOf(a, cal); const n = mine.reduce((t, x) => t + dailyUnits(x, w.days), 0);
    if (n) put(w.s, w.f, n);
  }
  for (const o of input.overheads) if (want(o.resourceId)) put(dn(o.from ?? input.projectStart), dn(o.to ?? input.projectFinish), o.unitsPerDay);
  return use;
}

export function overStats(use: Map<number, number>, capacity: number | null): OverStats {
  let days = 0; let peak = 0; let first: number | null = null; let total = 0;
  for (const d of [...use.keys()].sort((a, b) => a - b)) {
    const v = use.get(d)!; total += v; if (v > peak) peak = v;
    if (capacity && v > capacity + 1e-9) { days++; if (first === null) first = d; }
  }
  return { days, peak, first: first === null ? null : iso(first), total };
}

/* per resource: units-days from activities and from overhead, peak and over-capacity days */
export function resourceSummary(input: LoadInput, resources: ResourceDef[]) {
  const cal = workCalendar(input.calendar);
  return resources.map((r) => {
    let fromActivities = 0; let fromOverhead = 0;
    for (const a of input.activities) {
      if (a.summary || a.milestone) continue;
      const mine = a.assignments.filter((x) => x.resourceId === r.id);
      if (mine.length) { const days = windowOf(a, cal).days; fromActivities += mine.reduce((t, x) => t + assignmentQuantity(x, days), 0); }
    }
    for (const o of input.overheads) if (o.resourceId === r.id) fromOverhead += o.unitsPerDay * cal.between(dn(o.from ?? input.projectStart), dn(o.to ?? input.projectFinish));
    const st = overStats(dailyDemand(input, (id) => id === r.id), r.capacity);
    const quantity = fromActivities + fromOverhead;
    return { resource: r, fromActivities, fromOverhead, quantity, cost: r.unitPrice === null || r.unitPrice === undefined ? null : quantity * r.unitPrice, peak: st.peak, overDays: st.days, firstOver: st.first };
  });
}

/* Cost of each activity by currency (prices unknown are left out and counted in `unpriced`) */
export function activityCosts(input: LoadInput, resources: ResourceDef[]): Map<string, { byCurrency: Record<string, number>; unpriced: number }> {
  const cal = workCalendar(input.calendar);
  const res = new Map(resources.map((r) => [r.id, r]));
  const out = new Map<string, { byCurrency: Record<string, number>; unpriced: number }>();
  for (const a of input.activities) {
    if (a.summary || a.milestone || !a.assignments.length) continue;
    const days = windowOf(a, cal).days; const o = { byCurrency: {} as Record<string, number>, unpriced: 0 };
    for (const x of a.assignments) {
      const r = res.get(x.resourceId); if (!r) continue;
      if (r.unitPrice === null || r.unitPrice === undefined) { o.unpriced++; continue; }
      const c = r.currency ?? ''; o.byCurrency[c] = (o.byCurrency[c] ?? 0) + assignmentQuantity(x, days) * r.unitPrice;
    }
    out.set(a.id, o);
  }
  return out;
}

/* Planned cost by date and currency (activities and overhead), for the cost S-curve and cash-flow views */
export function costByDay(input: LoadInput, resources: ResourceDef[]): Map<string, Map<number, number>> {
  const out = new Map<string, Map<number, number>>();
  for (const r of resources) {
    if (r.unitPrice === null || r.unitPrice === undefined || !r.unitPrice) continue;
    const c = r.currency ?? ''; const m = out.get(c) ?? new Map<number, number>(); out.set(c, m);
    for (const [d, v] of dailyDemand(input, (id) => id === r.id)) m.set(d, (m.get(d) ?? 0) + v * r.unitPrice);
  }
  return out;
}

export interface LevelMove { id: string; from: string; to: string; days: number }
export interface LevelResult {
  moves: LevelMove[];
  perResource: { resourceId: string; before: OverStats; after: OverStats }[];
  finishBefore: string; finishAfter: string;
}

/* Levels the given resources one after the other (the moves made for one are kept for the next). The schedule input
   must be valid; assignments and internal durations are by activity id. */
export function levelResources(schedule: ScheduleInput, extra: { assignments: Record<string, Assignment[]>; internalDays: Record<string, number | null>; overheads: Overhead[] }, resources: ResourceDef[]): LevelResult | null {
  const first = calculateSchedule(schedule);
  if (!first.ok) return null;
  const cal = workCalendar(schedule.calendar);
  const parents = new Set(schedule.activities.map((a) => a.parentId).filter(Boolean) as string[]);
  const byId = new Map(schedule.activities.map((a) => [a.id, a]));
  let acts: ScheduleInput['activities'] = schedule.activities.map((a) => ({ ...a }));
  let cur = first;
  const startOf = (r: ScheduledActivity) => r.forecastStart ?? r.earlyStart;
  /* with a data date the remaining work is levelled: forecast dates, forecast float and the forecast finish */
  const progressed = Boolean(schedule.dataDate);
  const floatOf = (r: ScheduledActivity) => (progressed ? r.forecastFloat : r.totalFloat) ?? 0;
  const finishOf = (c: { projectFinish: string; totals: { forecastFinish: string } }) => (progressed ? c.totals.forecastFinish : c.projectFinish);
  const loadInput = (res: ScheduledActivity[], finish: string): LoadInput => ({
    calendar: schedule.calendar, projectStart: schedule.start, projectFinish: finish, overheads: extra.overheads,
    activities: res.filter((r) => !r.summary).map((r) => {
      const a = byId.get(r.id)!;
      return { id: r.id, start: startOf(r), durationDays: r.durationDays, internalDays: extra.internalDays[r.id] ?? null, milestone: r.milestone, actualStart: a.actualStart ?? null, actualFinish: a.actualFinish ?? null, assignments: extra.assignments[r.id] ?? [] };
    }),
  });
  const before = new Map(resources.map((r) => [r.id, overStats(dailyDemand(loadInput(first.activities, first.projectFinish), (id) => id === r.id), r.capacity)]));
  const moved = new Map<string, number>();

  for (const r of resources) {
    if (!r.capacity) continue;
    const want = (id: string) => id === r.id;
    const lenOf = (id: string, dur: number) => Math.max(1, Math.round(extra.internalDays[id] && extra.internalDays[id]! > 0 ? extra.internalDays[id]! : dur));
    const durOf = new Map(cur.activities.map((x) => [x.id, x.durationDays]));
    const units = (id: string) => (extra.assignments[id] ?? []).filter((x) => want(x.resourceId)).reduce((t, x) => t + dailyUnits(x, lenOf(id, durOf.get(id) ?? 1)), 0);
    const res = new Map(cur.activities.map((x) => [x.id, x]));
    const fixed = (id: string) => { const a = byId.get(id)!; return parents.has(id) || Boolean(a.milestone) || Boolean(a.actualStart) || Boolean(a.actualFinish) || (a.progress ?? 0) > 0 || Boolean(acts.find((x) => x.id === id)?.constraint) && !moved.has(id); };
    const items = [...res.values()].filter((x) => !x.summary && units(x.id) > 0);
    if (overStats(dailyDemand(loadInput(cur.activities, cur.projectFinish), want), r.capacity).days === 0) continue;
    const use = new Map<number, number>();
    const put = (s: number, f: number, n: number) => { for (let d = s; d <= f; d++) if (cal.isWork(d)) use.set(d, (use.get(d) ?? 0) + n); };
    const L0 = loadInput(cur.activities, cur.projectFinish);
    for (const o of L0.overheads) if (want(o.resourceId)) put(dn(o.from ?? L0.projectStart), dn(o.to ?? L0.projectFinish), o.unitsPerDay);
    for (const x of items.filter((y) => fixed(y.id))) { const w = windowOf(L0.activities.find((a) => a.id === x.id)!, cal); put(w.s, w.f, units(x.id)); }
    const order = items.filter((y) => !fixed(y.id)).sort((a, b) => startOf(a).localeCompare(startOf(b)) || floatOf(a) - floatOf(b)).map((y) => y.id);
    for (const id of order) {
      const now = cur.activities.find((x) => x.id === id)!;
      const len = Math.max(1, Math.round(extra.internalDays[id] && extra.internalDays[id]! > 0 ? extra.internalDays[id]! : now.durationDays));
      const s0 = dn(startOf(now)); const maxK = Math.max(0, Math.floor(floatOf(now))); const n = units(id);
      let k = 0; let ok = false;
      for (; k <= maxK; k++) {
        const s = cal.shift(s0, k); const f = cal.addWork(s, len); let fit = true;
        for (let d = s; d <= f; d++) if (cal.isWork(d) && (use.get(d) ?? 0) + n > r.capacity + 1e-9) { fit = false; break; }
        if (fit) { ok = true; break; }
      }
      if (!ok) k = 0;
      if (k > 0) {
        const s = cal.shift(s0, k);
        let s1 = s; while (!cal.isWork(s1)) s1++;
        const next = acts.map((a) => (a.id === id ? { ...a, constraint: { type: 'SNET' as const, date: iso(s1) } } : a));
        const calc = calculateSchedule({ ...schedule, activities: next });
        if (calc.ok && finishOf(calc) <= finishOf(first)) { acts = next; cur = calc; moved.set(id, k); }
      }
      const after = cur.activities.find((x) => x.id === id)!;
      const s = dn(startOf(after)); put(s, cal.addWork(s, len), n);
    }
  }
  const startFirst = new Map(first.activities.map((x) => [x.id, startOf(x)]));
  const moves = [...moved.keys()].map((id) => { const to = startOf(cur.activities.find((x) => x.id === id)!); const from = startFirst.get(id)!; return { id, from, to, days: cal.between(dn(from) + 1, dn(to)) }; })
    .filter((m) => m.to !== m.from).sort((a, b) => a.from.localeCompare(b.from));
  const L1 = loadInput(cur.activities, cur.projectFinish);
  return {
    moves,
    perResource: resources.filter((r) => r.capacity).map((r) => ({ resourceId: r.id, before: before.get(r.id)!, after: overStats(dailyDemand(L1, (id) => id === r.id), r.capacity) })),
    finishBefore: finishOf(first), finishAfter: finishOf(cur),
  };
}
