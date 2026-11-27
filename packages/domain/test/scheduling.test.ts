/* Project-controls scheduling façade: corrections D-01 and D-02, and the same dates as the verified engine (scenario 03) */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { calculateSchedule, validateSchedule, type ScheduleActivity, type ScheduleInput } from '../src/scheduling';

const act = (id: string, parentId: string | null, d: number, preds: [string, ScheduleActivity['predecessors'][number]['type']?, number?][] = [], o: Partial<ScheduleActivity> = {}): ScheduleActivity =>
  ({ id, name: id, parentId, durationDays: d, predecessors: preds.map(([p, type = 'FS', lag = 0]) => ({ id: p, type, lagDays: lag })), ...o });
const plan = (activities: ScheduleActivity[], o: Partial<ScheduleInput> = {}): ScheduleInput => ({ start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, activities, ...o });

describe('scheduling: validation (D-01, D-02)', () => {
  it('rejects a dependency cycle and names its activities (D-01)', () => {
    const r = calculateSchedule(plan([act('S', null, 0), act('A', 'S', 3, [['C']]), act('B', 'S', 3, [['A']]), act('C', 'S', 3, [['B']]), act('D', 'S', 2)]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues).toEqual([{ code: 'cycle', activityIds: expect.arrayContaining(['A', 'B', 'C']) }]);
  });
  it('an activity depending on its own summary is a cycle', () => {
    const issues = validateSchedule(plan([act('S', null, 0), act('A', 'S', 3, [['S']])]));
    expect(issues.map((i) => i.code)).toContain('cycle');
  });
  it('zero duration is only for milestones (D-02)', () => {
    expect(validateSchedule(plan([act('S', null, 0), act('A', 'S', 0)])).map((i) => i.code)).toEqual(['zero-duration']);
    expect(validateSchedule(plan([act('S', null, 0), act('M', 'S', 0, [], { milestone: true })]))).toEqual([]);
  });
  it('unknown and self predecessors, unknown parents and duplicates are reported', () => {
    const codes = validateSchedule(plan([act('S', null, 0), act('A', 'S', 2, [['NOPE'], ['A']]), act('B', 'X', 1), act('A', 'S', 1)])).map((i) => i.code).sort();
    expect(codes).toEqual(['duplicate-id', 'self-predecessor', 'unknown-parent', 'unknown-predecessor']);
  });
});

describe('scheduling: dates from the verified engine', () => {
  /* golden master 03, project A_basic (calendar days): same expected dates */
  const A = plan([
    act('S', null, 0), act('M0', 'S', 0, [], { milestone: true }), act('A', 'S', 10, [['M0']]), act('B', 'S', 20, [['A']]), act('C', 'S', 7, [['M0']]),
    act('D', 'S', 12, [['B'], ['C']]), act('E', 'S', 3, [['A']]), act('M1', 'S', 0, [['D'], ['E']], { milestone: true }),
  ]);
  it('forward and backward pass, floats and critical path', () => {
    const r = calculateSchedule(A);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const by = Object.fromEntries(r.activities.map((a) => [a.id, a]));
    expect(by.A!.earlyStart).toBe('2026-01-03');
    expect(by.A!.earlyFinish).toBe('2026-01-12');
    expect(by.B!.earlyStart).toBe('2026-01-13');
    expect(by.D!.earlyFinish).toBe('2026-02-13');
    expect(r.projectFinish).toBe('2026-02-13');
    expect(['A', 'B', 'D'].every((k) => by[k]!.critical)).toBe(true);
    expect(by.C!.critical).toBe(false);
    expect(by.C!.totalFloat).toBe(23);
    expect(by.S!.summary).toBe(true);
    expect(by.A!.wbs).toBe('1.2');
  });
  it('every activity matches the recorded legacy result (golden master 03, A_basic)', () => {
    const golden = JSON.parse(readFileSync(resolve(__dirname, '../../../tests/characterization/golden/03_cpm_plan.json'), 'utf8')).outputs.A_basic.tasks as { id: string; wbs: string; es: string; ef: string; tf: number; crit: boolean }[];
    const r = calculateSchedule(A);
    if (!r.ok) throw new Error('not ok');
    expect(r.activities.map((a) => ({ id: a.id, wbs: a.wbs, es: a.earlyStart, ef: a.earlyFinish, tf: a.totalFloat, crit: a.critical })))
      .toEqual(golden.map((g) => ({ id: g.id, wbs: g.wbs, es: g.es, ef: g.ef, tf: g.tf, crit: g.crit })));
  });
  it('a Thursday-Friday weekend and a holiday move the dates (Sat 3, Sun 4, Tue 6, Wed 7, Sat 10)', () => {
    const r = calculateSchedule(plan([act('S', null, 0), act('A', 'S', 5)], { calendar: { mode: 'thufri', holidays: ['2026-01-05'] } }));
    expect(r.ok && r.activities.find((a) => a.id === 'A')!.earlyFinish).toBe('2026-01-10');
  });
});
