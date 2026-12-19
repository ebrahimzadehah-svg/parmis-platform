/* Scheduling for the project-controls module (PHASE6_PLAN 6.1; docs/modules/project-controls.md). A typed façade over
   the verified CPM engine (cpm.ts and legacy/progress.js, golden master 03): the module stores activities in its own
   tables and calls this function; the engine itself is not changed.
   Corrections applied here (LOGIC_OWNERSHIP):
     D-01  a dependency cycle is REJECTED with the activities involved, instead of computing a partial schedule;
     D-02  zero duration is only for milestones: a non-milestone activity with duration 0 is rejected;
     D-05  FSM (finish-to-start plus calendar months) stays a relationship type; XER export converts it later.
   Other validation: unknown predecessor, predecessor on itself, parent unknown, duplicate ids. Nothing here touches I/O. */
import { dn2iso, iso2dn } from './legacy/dates.js';
import { compute, cpmProg, planFrac } from './legacy/progress.js';
import { cpmFwd, type ConstraintType, type FwdOptions, type Net, type Progress, type RelType } from './cpm';

export type CalendarMode = 'all' | 'fri' | 'thufri';
export interface ScheduleActivity {
  id: string; name: string; parentId: string | null; durationDays: number; milestone?: boolean; milestoneKind?: 'start' | 'finish';
  predecessors: { id: string; type: RelType; lagDays: number }[];
  constraint?: { type: ConstraintType; date: string | null } | null;
  calendarId?: string | null;
  /* progress (PC-3): 0..1; actual dates ISO. An actual finish means complete (C-32). */
  progress?: number;
  actualStart?: string | null;
  actualFinish?: string | null;
  /* F-001 (legacy activity window): remaining working days of a started activity (instead of duration × (1 − progress)),
     and the date work resumes after a suspension; both only for a started activity, as in the engine */
  remainingDays?: number | null;
  resumeDate?: string | null;
}
/* D-04: working days of the week (ISO 8601, 1 Monday … 7 Sunday) override the mode; extra working dates override the
   week and the holidays */
export interface CalendarDef { mode: CalendarMode; holidays: string[]; workdays?: number[] | null; extraWorkdays?: string[] | null }
export interface ScheduleInput {
  start: string; calendar: CalendarDef;
  /* activity calendars stand on their own (their holidays are not added to the project's) */
  calendars?: ({ id: string } & CalendarDef)[];
  deadline?: string | null;
  /* data date (status date) of the progress; without it the schedule is a plan only */
  dataDate?: string | null;
  /* current baseline (PC-4, C-35): planned percentages are measured against these dates; activities not in it use
     their current dates (added after the baseline) */
  baseline?: Record<string, { start: string; finish: string }> | null;
  /* parent before children, siblings in display order */
  activities: ScheduleActivity[];
  /* PC-9 progress weights by activity id (manual weights or budgets); without them the duration weights the progress
     (legacy). Activities without a weight then count for nothing. */
  weights?: Record<string, number> | null;
}
export type IssueCode = 'cycle' | 'zero-duration' | 'unknown-predecessor' | 'self-predecessor' | 'unknown-parent' | 'duplicate-id' | 'parent-after-child';
export interface ScheduleIssue { code: IssueCode; activityIds: string[] }
export interface ScheduledActivity {
  id: string; wbs: string; summary: boolean; milestone: boolean; durationDays: number;
  earlyStart: string; earlyFinish: string; lateStart: string | null; lateFinish: string | null;
  totalFloat: number | null; freeFloat: number | null; critical: boolean; nearCritical: boolean; longestPath: boolean;
  /* progress at the data date (C-32..C-37); forecast dates from the remaining work (cpmNow) */
  plannedPct: number; actualPct: number; status: ActivityStatus;
  forecastStart: string; forecastFinish: string; forecastFloat: number | null; forecastCritical: boolean;
  /* against the current baseline (null without one): calendar days, positive = later than the baseline */
  baselineStart: string | null; baselineFinish: string | null; startVariance: number | null; finishVariance: number | null;
}
/* D-03: "done" only with an actual finish; 100 % without it is "complete, finish date missing" */
export type ActivityStatus = 'done' | 'complete-no-finish' | 'in-progress' | 'late' | 'late-start' | 'not-started';
export interface ScheduleTotals { plannedPct: number; actualPct: number; forecastFinish: string; curve: { date: string; planned: number }[]; baselineFinish: string | null; finishVariance: number | null }
export type ScheduleResult = { ok: true; projectFinish: string; activities: ScheduledActivity[]; totals: ScheduleTotals } | { ok: false; issues: ScheduleIssue[] };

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
interface EngineRow { wbs: string; sum: boolean; dur: number; es: number; ef: number; ls: number | null; lf: number | null; tf: number | null; ff: number | null; crit: boolean; near: boolean; lp: boolean;
  plan: number; eff: number; st: string; xs: number; xf: number; xtf: number | null; xcrit: boolean; wd: number; bs: number; bf: number }

/* the engine's project of a valid input (calculateSchedule and the risk simulation build it the same way) */
function engineProject(input: ScheduleInput) {
  const level = new Map<string, number>();
  for (const a of input.activities) level.set(a.id, a.parentId === null ? 1 : level.get(a.parentId)! + 1);
  const P = {
    info: { start: input.start, cal: input.calendar.mode, holidays: input.calendar.holidays, workdays: input.calendar.workdays ?? null, extra: input.calendar.extraWorkdays ?? null, cpmV: 2, ...(input.deadline ? { mfb: input.deadline } : {}) },
    fin: { margin: 0 },
    /* weights through the engine's contract-item weighting: one item per weighted activity, so its weight is its own */
    items: input.weights ? Object.entries(input.weights).filter(([, w]) => w > 0).map(([id, w]) => ({ code: id, amount: w })) : [],
    baseline: input.baseline ? { t: Object.fromEntries(Object.entries(input.baseline).map(([id, b]) => [id, [iso2dn(b.start), iso2dn(b.finish)]])) } : null,
    cals: (input.calendars ?? []).map((c) => ({ id: c.id, mode: c.mode, hol: c.holidays, own: true, workdays: c.workdays ?? null, extra: c.extraWorkdays ?? null })),
    tasks: input.activities.map((a) => ({
      id: a.id, lvl: level.get(a.id)!, name: a.name, ms: Boolean(a.milestone), mk: a.milestoneKind === 'start' ? 's' : a.milestoneKind === 'finish' ? 'f' : undefined,
      d: a.milestone ? 0 : a.durationDays, pr: a.predecessors.map((p) => ({ id: p.id, t: p.type, lag: p.lagDays })),
      ct: a.constraint?.type, cs: a.constraint?.date ?? null, cal: a.calendarId ?? undefined, it: input.weights && (input.weights[a.id] ?? 0) > 0 ? a.id : '',
      pct: Math.min(1, Math.max(0, a.progress ?? 0)), as: a.actualStart ?? null, af: a.actualFinish ?? null,
      ...(a.remainingDays ? { rem: a.remainingDays } : {}), ...(a.resumeDate ? { res: a.resumeDate } : {}),
    })),
  };
  return P;
}

/* F-012: the network of a valid schedule ready for many forward passes (Monte Carlo). Durations are the input's; the
   progress at the data date is the one calculateSchedule uses for its forecast, so a pass with the given durations
   finishes on the forecast finish. */
export interface SimulationNet {
  ids: string[]; summary: boolean[]; milestone: boolean[]; done: boolean[]; started: boolean[]; remaining: (number | null)[];
  baseDays: number[]; finish: string; dayOf: (iso: string) => number; isoOf: (dn: number) => string;
  /* one forward pass: durations by row index (leaves), extra days by row index; the finish and its driving path */
  pass: (days: (i: number) => number, extra: Map<number, number> | null) => { finish: number; path: number[] };
}
export function simulationNet(input: ScheduleInput): SimulationNet | null {
  if (validateSchedule(input).length) return null;
  const P = engineProject(input);
  const R = compute(P, iso2dn(input.dataDate ?? input.start)) as { N: Net; F: { fin: number }; asOf: number; C: { eff?: number }[] };
  const N = R.N;
  const prog = input.dataDate ? cpmProg(R, R.asOf) as Progress : null;
  const run = (o: FwdOptions) => cpmFwd(N, o);
  const ids = N.T.map((t) => String(t.id));
  const base = run({ prog });
  return {
    ids, summary: N.isS.slice(), milestone: N.T.map((t) => Boolean(t.ms)),
    done: N.T.map((_, i) => Boolean(prog && (prog.eff[i] ?? 0) >= 1 - 1e-9)),
    started: N.T.map((t, i) => Boolean(prog && !t.ms && ((prog.eff[i] ?? 0) > 0 || t.as))),
    remaining: N.T.map((t) => (Number(t.rem) > 0 ? Math.round(Number(t.rem)) : null)),
    baseDays: N.T.map((t) => (t.ms ? 0 : Math.max(1, (Number(t.d) | 0) || 1))),
    finish: dn2iso(base.fin) as string, dayOf: (iso) => iso2dn(iso) as number, isoOf: (dn) => dn2iso(dn) as string,
    pass: (days, extra) => {
      const F = run({ prog, dur: days, extra: extra ?? undefined });
      const path: number[] = []; const seen = new Set<number>();
      for (let i = F.last; i >= 0 && !seen.has(i); i = F.drv[i] ?? -1) { seen.add(i); if (!N.isS[i]) path.push(i); }
      return { finish: F.fin, path };
    },
  };
}

export function calculateSchedule(input: ScheduleInput): ScheduleResult {
  const issues = validateSchedule(input);
  if (issues.length) return { ok: false, issues };
  const P = engineProject(input);
  const R = compute(P, iso2dn(input.dataDate ?? input.start));
  const ST: Record<string, ActivityStatus> = { done: 'done', prog: 'in-progress', late: 'late', latestart: 'late-start', notstarted: 'not-started' };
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
        plannedPct: c.plan ?? 0, actualPct: c.eff ?? 0,
        status: c.st === 'done' && !c.sum && !input.activities[i]!.actualFinish ? 'complete-no-finish' : ST[c.st] ?? 'not-started',
        ...baselineOf(c, input, i, iso),
        /* without a data date the schedule is a plan only: the forecast is the plan */
        ...(input.dataDate
          ? { forecastStart: iso(c.xs ?? c.es)!, forecastFinish: iso(c.xf ?? c.ef)!, forecastFloat: c.xtf ?? null, forecastCritical: Boolean(c.xcrit) }
          : { forecastStart: iso(c.es)!, forecastFinish: iso(c.ef)!, forecastFloat: c.tf ?? null, forecastCritical: Boolean(c.crit) }),
      };
    }),
    totals: totalsOf(R as unknown as Parameters<typeof totalsOf>[0], iso, Boolean(input.dataDate), input.baseline ?? null, input.weights ?? null),
  };
}

/* Whole-project figures over the leaves (C-33: weighted by duration while no money weights exist) and the planned
   S-curve sampled between the earliest baseline start and the latest finish (C-34). */
const DAYS = (a: string, b: string) => Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);

/* Baseline dates of a row (summaries span their children, C-35) and the variance of the forecast against them; a done
   activity is measured by its actual finish */
function baselineOf(c: EngineRow, input: ScheduleInput, i: number, iso: (v: number | null | undefined) => string | null) {
  if (!input.baseline) return { baselineStart: null, baselineFinish: null, startVariance: null, finishVariance: null };
  const a = input.activities[i]!;
  const known = c.sum || input.baseline[a.id];
  const bs = known ? iso(c.bs)! : null; const bf = known ? iso(c.bf)! : null;
  const start = a.actualStart ?? iso(input.dataDate ? c.xs ?? c.es : c.es)!;
  const finish = a.actualFinish ?? iso(input.dataDate ? c.xf ?? c.ef : c.ef)!;
  return { baselineStart: bs, baselineFinish: bf, startVariance: bs ? DAYS(start, bs) : null, finishVariance: bf ? DAYS(finish, bf) : null };
}

function totalsOf(R: { C: EngineRow[]; T: { ms?: boolean; id?: string }[]; fcEnd?: number | null; projEnd: number }, iso: (v: number | null | undefined) => string | null, withData: boolean, baseline: Record<string, { start: string; finish: string }> | null, weights: Record<string, number> | null = null): ScheduleTotals {
  const leaves = R.C.map((c, i) => ({ c, ms: Boolean(R.T[i]!.ms), id: String(R.T[i]!.id) })).filter((x) => !x.c.sum);
  const given = weights && leaves.some((x) => (weights[x.id] ?? 0) > 0);
  const base = (x: { c: EngineRow; id: string }) => (given ? Math.max(0, weights![x.id] ?? 0) : x.c.wd || 0);
  const wsum = leaves.reduce((n, x) => n + base(x), 0);
  const weight = (x: { c: EngineRow; id: string }) => (wsum > 0 ? base(x) : 1);
  const total = wsum > 0 ? wsum : leaves.length || 1;
  const at = (d: number) => leaves.reduce((n, x) => n + weight(x) * planFrac(x.c, d, x.ms), 0) / total;
  const actual = leaves.reduce((n, x) => n + weight(x) * (x.c.eff || 0), 0) / total;
  const planned = leaves.reduce((n, x) => n + weight(x) * (x.c.plan || 0), 0) / total;
  const lo = Math.min(...leaves.map((x) => Math.min(x.c.bs, x.c.es))); const hi = Math.max(...leaves.map((x) => Math.max(x.c.bf, x.c.ef)));
  const curve: { date: string; planned: number }[] = [];
  if (leaves.length && Number.isFinite(lo) && Number.isFinite(hi)) {
    const step = Math.max(1, Math.ceil((hi - lo + 2) / 60));
    for (let d = lo - 1; ; d += step) { const dd = Math.min(d, hi); curve.push({ date: iso(dd)!, planned: at(dd) }); if (dd >= hi) break; }
  }
  const forecastFinish = iso(withData ? R.fcEnd ?? R.projEnd : R.projEnd)!;
  const baselineFinish = baseline ? iso(Math.max(...leaves.map((x) => x.c.bf)))! : null;
  return { plannedPct: withData ? planned : 0, actualPct: actual, forecastFinish, curve, baselineFinish, finishVariance: baselineFinish ? DAYS(forecastFinish, baselineFinish) : null };
}
