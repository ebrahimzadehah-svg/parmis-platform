/* Work fronts WF-3d (docs/research/rnd/WORK-FRONTS.md §6.7, §9.5; E9, E10): from pulling to the test. The steps of a
   cable are the parts of its work measured by tag (ADR-093), in their order; the daily report ticks them. The insulation
   test is one of the parts: its acceptance limit is the project's data (its specification or the contract's standard,
   never a number in the code), its readings are recorded, and the lowest decides: below the limit it fails by itself.
   The test part is credited only for a cable that is cut, whose earlier parts are done, and whose latest test passed.
   Pure rules, no I/O. */

/** the project's insulation acceptance: the least resistance in megaohms and the least test voltage in volts */
export interface InsulationRule { minMOhm: number; voltage: number }
export interface InsulationReading { voltage: number; readings: readonly number[] }
export type TestIssue = 'no-rule' | 'no-reading' | 'voltage';

/** the verdict of an insulation test: the lowest reading against the limit; a test at less than the required voltage,
    or without readings, is not a test (refused, never passed) */
export function insulationVerdict(rule: InsulationRule | null, t: InsulationReading): { issue: TestIssue | null; pass: boolean; lowest: number | null } {
  if (!rule || !(rule.minMOhm > 0)) return { issue: 'no-rule', pass: false, lowest: null };
  const vals = t.readings.filter((x) => Number.isFinite(x) && x >= 0);
  if (!vals.length || vals.length !== t.readings.length) return { issue: 'no-reading', pass: false, lowest: null };
  if (!(t.voltage >= rule.voltage)) return { issue: 'voltage', pass: false, lowest: Math.min(...vals) };
  const lowest = Math.min(...vals);
  return { issue: null, pass: lowest >= rule.minMOhm, lowest };
}

export interface CableStep { id: string; seq: number }
/** the steps before a step, by their order (equal orders are not before one another) */
export function stepsBefore(steps: readonly CableStep[], stepId: string): string[] {
  const me = steps.find((s) => s.id === stepId);
  if (!me) return [];
  return [...steps].filter((s) => s.seq < me.seq).sort((a, b) => a.seq - b.seq).map((s) => s.id);
}

export type TestGate = 'not-cut' | 'steps' | 'no-test' | 'test-failed';
/** may the test part be ticked for this cable? Only when it is cut, every earlier part is done, and its latest test passed
    (E10: a test before the termination is blocked; E9: a failed test earns nothing) */
export function testGate(f: { cut: boolean; missing: readonly string[]; latest: 'pass' | 'fail' | null }): TestGate | null {
  if (!f.cut) return 'not-cut';
  if (f.missing.length) return 'steps';
  if (f.latest === null) return 'no-test';
  if (f.latest === 'fail') return 'test-failed';
  return null;
}

/** recording a test needs the cable cut and its earlier parts done (submitted or approved): a test of a cable not yet
    terminated is a step skipped */
export function testRecordGate(f: { cut: boolean; missing: readonly string[] }): 'not-cut' | 'steps' | null {
  if (!f.cut) return 'not-cut';
  return f.missing.length ? 'steps' : null;
}
