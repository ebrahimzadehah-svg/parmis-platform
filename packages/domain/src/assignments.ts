/* Who holds which position, when (ADR-087, J-0 of JOB_ARCHITECTURE_AND_TALENT). Pure rules over effective-dated rows:
   dates are calendar days 'YYYY-MM-DD', both ends inclusive, an open end is null. Only approved rows count; a draft is
   a proposal, a cancelled or superseded row is history. A correction never edits an approved row: it supersedes it with
   a new one, so any past date can be rebuilt exactly ("as of"). Payroll reads the segments of a period from here and
   keeps no copy. */

export type AssignmentKind = 'primary' | 'additional' | 'acting' | 'temporary';
export type AssignmentState = 'draft' | 'approved' | 'cancelled' | 'superseded';
export interface Dated { validFrom: string; validTo: string | null }
export interface DatedAssignment extends Dated {
  id: string; employeeId: string; positionId: string; kind: AssignmentKind; allocationPct: number; state: AssignmentState;
}
export interface CostSplit extends Dated { costCenter: string | null; projectId: string | null; pct: number }
export type AssignmentIssue =
  | 'dates' | 'allocation' | 'primary-without-time' | 'over-allocated' | 'two-primaries' | 'over-headcount' | 'outside-position';
export type SplitIssue = 'dates' | 'pct' | 'split-target' | 'split-outside' | 'split-sum';

const DAY = 86_400_000;
const t = (d: string) => Date.parse(`${d}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const isDay = (d: unknown): d is string => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && iso(t(d)) === d;
const END = '9999-12-31';
const to = (r: Dated) => r.validTo ?? END;

/* calendar days from a to b, both included */
export function daysIncl(a: string, b: string): number { return Math.round((t(b) - t(a)) / DAY) + 1; }
export function overlaps(a: Dated, b: Dated): boolean { return a.validFrom <= to(b) && b.validFrom <= to(a); }
export function covers(r: Dated, d: string): boolean { return r.validFrom <= d && d <= to(r); }

/* what a row is on a given day, for the screens */
export function lifeOf(r: Dated & { state: AssignmentState }, today: string): 'draft' | 'planned' | 'effective' | 'ended' | 'cancelled' | 'superseded' {
  if (r.state !== 'approved') return r.state;
  return today < r.validFrom ? 'planned' : covers(r, today) ? 'effective' : 'ended';
}

/* the approved rows in force on a day */
export function asOf<T extends Dated & { state?: AssignmentState }>(rows: readonly T[], d: string): T[] {
  return rows.filter((r) => (r.state === undefined || r.state === 'approved') && covers(r, d));
}

/* the approved rows overlapping a period, each clipped to it (payroll prorates within the month) */
export interface Segment<T> { item: T; from: string; to: string; days: number }
export function between<T extends Dated & { state?: AssignmentState }>(rows: readonly T[], from: string, until: string): Segment<T>[] {
  const period = { validFrom: from, validTo: until };
  return rows.filter((r) => (r.state === undefined || r.state === 'approved') && overlaps(r, period))
    .map((r) => { const a = r.validFrom > from ? r.validFrom : from; const b = to(r) < until ? to(r) : until; return { item: r, from: a, to: b, days: daysIncl(a, b) }; })
    .sort((x, y) => x.from.localeCompare(y.from));
}

/* the days on which something can change inside a window: each row's start and the day after each end */
function breakpoints(window: Dated, rows: readonly Dated[]): string[] {
  const s = new Set<string>([window.validFrom]);
  for (const r of rows) {
    if (covers(window, r.validFrom)) s.add(r.validFrom);
    if (r.validTo && r.validTo < to(window)) s.add(iso(t(r.validTo) + DAY));
  }
  return [...s].filter((d) => covers(window, d)).sort();
}

/* Checks an assignment before it is approved, against the employee's other approved assignments and the position's
   approved occupants. Allocation is the share of the person's time (and so of pay and cost): a primary assignment needs
   some; an additional, acting or temporary duty may carry none (a responsibility, not time). */
export function checkAssignment(
  a: Pick<DatedAssignment, 'id' | 'kind' | 'allocationPct' | 'validFrom' | 'validTo'>,
  person: readonly DatedAssignment[], occupants: readonly DatedAssignment[], position: Dated & { headcount: number },
): AssignmentIssue[] {
  const issues: AssignmentIssue[] = [];
  if (!isDay(a.validFrom) || (a.validTo !== null && (!isDay(a.validTo) || a.validTo < a.validFrom))) return ['dates'];
  if (!(a.allocationPct >= 0 && a.allocationPct <= 100) || Math.round(a.allocationPct * 100) !== a.allocationPct * 100) issues.push('allocation');
  if (a.kind === 'primary' && !(a.allocationPct > 0)) issues.push('primary-without-time');
  if (a.validFrom < position.validFrom || to(a) > to(position)) issues.push('outside-position');
  const others = person.filter((p) => p.id !== a.id && p.state === 'approved' && overlaps(p, a));
  for (const d of breakpoints(a, others)) {
    const here = others.filter((p) => covers(p, d));
    if (here.reduce((s, p) => s + p.allocationPct, a.allocationPct) > 100 + 1e-9 && !issues.includes('over-allocated')) issues.push('over-allocated');
    if (a.kind === 'primary' && here.some((p) => p.kind === 'primary') && !issues.includes('two-primaries')) issues.push('two-primaries');
  }
  /* an acting holder covers an absent one, so does not take a seat */
  if (a.kind !== 'acting') {
    const seats = occupants.filter((p) => p.id !== a.id && p.state === 'approved' && p.kind !== 'acting' && overlaps(p, a));
    for (const d of breakpoints(a, seats)) if (seats.filter((p) => covers(p, d)).length + 1 > position.headcount) { issues.push('over-headcount'); break; }
  }
  return issues;
}

/* The cost split of an assignment: where it has splits, every day of the assignment is split exactly 100% (to a cost
   centre or a project); no split at all means the position's own cost centre takes it whole. */
export function checkSplits(assignment: Dated, splits: readonly CostSplit[]): SplitIssue[] {
  const issues = new Set<SplitIssue>();
  for (const s of splits) {
    if (!isDay(s.validFrom) || (s.validTo !== null && (!isDay(s.validTo) || s.validTo < s.validFrom))) issues.add('dates');
    if (!(s.pct > 0 && s.pct <= 100) || Math.round(s.pct * 100) !== s.pct * 100) issues.add('pct');
    if (!s.costCenter === !s.projectId) issues.add('split-target');
    if (s.validFrom < assignment.validFrom || to(s) > to(assignment)) issues.add('split-outside');
  }
  if (issues.has('dates') || !splits.length) return [...issues];
  for (const d of breakpoints(assignment, splits)) {
    const sum = splits.filter((s) => covers(s, d)).reduce((x, s) => x + s.pct, 0);
    if (Math.abs(sum - 100) > 1e-9) { issues.add('split-sum'); break; }
  }
  return [...issues];
}
