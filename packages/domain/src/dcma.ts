/* DCMA 14-point schedule assessment (PHASE6_PLAN 6.1 step PC-8; legacy final.js dcmaCalc). Thresholds as in the legacy app
   and the DCMA guide: logic 5 %, leads 0, lags 5 %, non-FS relationships 10 %, hard constraints 5 %, high float (> 44
   working days) 5 %, negative float 0, high duration (> 44 days) 5 %, invalid dates 0, resources (information only), missed
   activities 5 %, critical path test, CPLI ≥ 0.95 and BEI ≥ 0.95.
   Improvements over the legacy app (registered as C-140 to C-143 in CALCULATION_REGISTER):
   - check 7 counts incomplete activities with negative float (forecast float with a data date), not only critical ones
     when the forecast is after the baseline;
   - check 12 really tests the critical path: one incomplete critical activity is lengthened by 100 days on a copy and
     the finish must move by the same amount (the legacy app only looked for a Monte Carlo result);
   - check 13 CPLI = (baseline finish − data date) ÷ (forecast finish − data date), as the legacy app;
   - check 14 BEI = activities finished ÷ activities whose baseline finish is on or before the data date (the legacy app
     divided all finished activities by the due ones).
   Pure functions; the same code runs live in the schedule workspace and in the monthly report. */
import { calculateSchedule, type ScheduleInput, type ScheduleResult } from './scheduling';
import type { Assignment } from './resources';

export type DcmaKind = 'ratio' | 'count' | 'index' | 'test' | 'info';
export interface DcmaCheck {
  n: number; key: 'logic' | 'leads' | 'lags' | 'relTypes' | 'hardConstraints' | 'highFloat' | 'negativeFloat' | 'highDuration' | 'invalidDates' | 'resources' | 'missed' | 'criticalPath' | 'cpli' | 'bei';
  kind: DcmaKind; value: number | null; threshold: number | null;
  /* true pass, false fail, null not applicable (no data date, no baseline, information only) */
  pass: boolean | null;
  /* activity ids behind the figure (up to all) */
  activities: string[];
}

const HARD = new Set(['SO', 'FO', 'MS', 'MF', 'SNLT', 'FNLT']);

export function dcma(input: ScheduleInput, result: ScheduleResult, extra: { assignments?: Record<string, Assignment[]> } = {}): DcmaCheck[] {
  if (!result.ok) return [];
  const parents = new Set(input.activities.map((a) => a.parentId).filter(Boolean) as string[]);
  const byId = new Map(input.activities.map((a) => [a.id, a]));
  const res = new Map(result.activities.map((r) => [r.id, r]));
  const leaves = input.activities.filter((a) => !parents.has(a.id));
  const done = (id: string) => Boolean(byId.get(id)!.actualFinish);
  const incomplete = leaves.filter((a) => !done(a.id) && !a.milestone);
  const succ = new Map<string, number>();
  for (const a of leaves) for (const p of a.predecessors) succ.set(p.id, (succ.get(p.id) ?? 0) + 1);
  const rels = leaves.flatMap((a) => a.predecessors.map((p) => ({ ...p, to: a.id })));
  const dataDate = input.dataDate ?? null;
  const progressed = Boolean(dataDate);
  const floatOf = (id: string) => { const r = res.get(id)!; return (progressed ? r.forecastFloat : r.totalFloat) ?? 0; };
  const ratio = (a: number, b: number) => (b ? a / b : 0);

  /* 1. logic: an activity other than the project's first and last without a predecessor or a successor */
  /* the project's start (no predecessor, earliest) and finish (no successor, latest) may have an open end */
  const first = leaves.filter((a) => !a.predecessors.length).sort((a, b) => res.get(a.id)!.earlyStart.localeCompare(res.get(b.id)!.earlyStart))[0]?.id;
  const last = leaves.filter((a) => !succ.get(a.id)).sort((a, b) => res.get(b.id)!.earlyFinish.localeCompare(res.get(a.id)!.earlyFinish))[0]?.id;
  const noLogic = incomplete.concat(leaves.filter((a) => a.milestone && !done(a.id))).filter((a) => a.id !== first && a.id !== last && (!a.predecessors.length || !succ.get(a.id))).map((a) => a.id);
  const openLeaves = leaves.filter((a) => !done(a.id));
  const leads = rels.filter((r) => r.lagDays < 0);
  const lags = rels.filter((r) => r.lagDays > 0);
  const nonFs = rels.filter((r) => r.type !== 'FS');
  const hard = openLeaves.filter((a) => a.constraint && HARD.has(a.constraint.type)).map((a) => a.id);
  const highFloat = incomplete.filter((a) => floatOf(a.id) > 44).map((a) => a.id);
  const negative = openLeaves.filter((a) => floatOf(a.id) < 0).map((a) => a.id);
  const highDuration = incomplete.filter((a) => a.durationDays > 44).map((a) => a.id);
  const invalid = dataDate ? leaves.filter((a) => (a.actualStart && a.actualStart > dataDate) || (a.actualFinish && a.actualFinish > dataDate)).map((a) => a.id) : [];
  const noResources = extra.assignments ? incomplete.filter((a) => !(extra.assignments![a.id] ?? []).length).map((a) => a.id) : [];
  /* 11 and 14: against the baseline finish (the current plan without a baseline) */
  const finishOf = (id: string) => res.get(id)!.baselineFinish ?? res.get(id)!.earlyFinish;
  const due = dataDate ? leaves.filter((a) => !a.milestone && finishOf(a.id) <= dataDate) : [];
  const missed = due.filter((a) => !done(a.id)).map((a) => a.id);
  const finishedOnTime = due.filter((a) => done(a.id));

  /* 12. critical path test on a copy */
  let cpTest: boolean | null = null;
  /* the critical or longest path (with a deadline after the finish nothing is critical on float alone) */
  /* an activity not started yet: one in progress only adds its remaining duration */
  const fresh = incomplete.filter((a) => !a.actualStart && !(a.progress ?? 0));
  const crit = fresh.find((a) => res.get(a.id)!.critical || (progressed && res.get(a.id)!.forecastCritical)) ?? fresh.find((a) => res.get(a.id)!.longestPath);
  if (crit) {
    const longer = calculateSchedule({ ...input, activities: input.activities.map((a) => (a.id === crit.id ? { ...a, durationDays: a.durationDays + 100 } : a)) });
    const fin = (r: ScheduleResult) => (r.ok ? (progressed ? r.totals.forecastFinish : r.projectFinish) : null);
    const f0 = fin(result); const f1 = fin(longer);
    /* 100 working days are at least 100 calendar days */
    cpTest = Boolean(f0 && f1 && (Date.parse(f1) - Date.parse(f0)) / 86_400_000 >= 100);
  }
  /* 13. CPLI */
  const baseFinish = result.totals.baselineFinish;
  const fcFinish = result.totals.forecastFinish;
  let cpli: number | null = null;
  if (dataDate && baseFinish && fcFinish > dataDate) cpli = (Date.parse(baseFinish) - Date.parse(dataDate)) / (Date.parse(fcFinish) - Date.parse(dataDate));
  const bei = due.length ? finishedOnTime.length / due.length : null;

  const C = (n: number, key: DcmaCheck['key'], kind: DcmaKind, value: number | null, threshold: number | null, activities: string[]): DcmaCheck => {
    let pass: boolean | null = null;
    if (value !== null && kind !== 'info') pass = kind === 'index' || kind === 'test' ? value >= threshold! - 1e-9 : value <= threshold! + 1e-9;
    return { n, key, kind, value, threshold, pass, activities };
  };
  return [
    C(1, 'logic', 'ratio', ratio(noLogic.length, openLeaves.length), 0.05, noLogic),
    C(2, 'leads', 'count', leads.length, 0, leads.map((r) => r.to)),
    C(3, 'lags', 'ratio', ratio(lags.length, rels.length), 0.05, lags.map((r) => r.to)),
    C(4, 'relTypes', 'ratio', ratio(nonFs.length, rels.length), 0.1, nonFs.map((r) => r.to)),
    C(5, 'hardConstraints', 'ratio', ratio(hard.length, openLeaves.length), 0.05, hard),
    C(6, 'highFloat', 'ratio', ratio(highFloat.length, incomplete.length), 0.05, highFloat),
    C(7, 'negativeFloat', 'count', negative.length, 0, negative),
    C(8, 'highDuration', 'ratio', ratio(highDuration.length, incomplete.length), 0.05, highDuration),
    C(9, 'invalidDates', 'count', dataDate ? invalid.length : null, 0, invalid),
    C(10, 'resources', 'info', extra.assignments ? ratio(noResources.length, incomplete.length) : null, null, noResources),
    C(11, 'missed', 'ratio', dataDate && due.length ? ratio(missed.length, due.length) : null, 0.05, missed),
    C(12, 'criticalPath', 'test', cpTest === null ? null : cpTest ? 1 : 0, 1, crit ? [crit.id] : []),
    C(13, 'cpli', 'index', cpli, 0.95, []),
    C(14, 'bei', 'index', bei, 0.95, missed),
  ];
}
