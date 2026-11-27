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

describe('progress at the data date (PC-3: C-32..C-37, D-03)', () => {
  const base = (over: Record<string, Partial<import('../src').ScheduleActivity>> = {}, dataDate: string | null = '2026-01-20') => calculateSchedule({
    start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, dataDate,
    activities: [
      { id: 'A', name: 'A', parentId: null, durationDays: 10, predecessors: [], ...over.A },
      { id: 'B', name: 'B', parentId: null, durationDays: 10, predecessors: [{ id: 'A', type: 'FS', lagDays: 0 }], ...over.B },
      { id: 'C', name: 'C', parentId: null, durationDays: 20, predecessors: [{ id: 'B', type: 'FS', lagDays: 0 }], ...over.C },
    ],
  });
  it('without progress the totals are zero and the forecast equals the plan', () => {
    const r = base({}, null);
    if (!r.ok) throw new Error('invalid');
    expect(r.totals.actualPct).toBe(0);
    expect(r.totals.forecastFinish).toBe(r.projectFinish);
    expect(r.activities.every((a) => a.status === 'not-started')).toBe(true);
  });
  it('an actual finish makes an activity done (100 %); progress is weighted by duration', () => {
    const r = base({ A: { actualStart: '2026-01-03', actualFinish: '2026-01-12' }, B: { actualStart: '2026-01-13', progress: 0.5 } });
    if (!r.ok) throw new Error('invalid');
    const by = new Map(r.activities.map((a) => [a.id, a]));
    expect(by.get('A')!.actualPct).toBe(1);
    expect(by.get('A')!.status).toBe('done');
    expect(by.get('B')!.status).toBe('in-progress');
    expect(r.totals.actualPct).toBeCloseTo((10 * 1 + 10 * 0.5) / 40, 5);
    expect(r.totals.plannedPct).toBeGreaterThan(0);
  });
  it('D-03: 100 % without an actual finish is reported, not silently "done"', () => {
    const r = base({ A: { actualStart: '2026-01-03', progress: 1 } });
    if (!r.ok) throw new Error('invalid');
    expect(r.activities.find((a) => a.id === 'A')!.status).toBe('complete-no-finish');
  });
  it('an activity not started after its planned start is a late start and pushes the forecast', () => {
    const r = base({}, '2026-01-20');
    if (!r.ok) throw new Error('invalid');
    const a = r.activities.find((x) => x.id === 'A')!;
    expect(a.status).toBe('late-start');
    expect(a.forecastStart > a.earlyStart).toBe(true);
    expect(r.totals.forecastFinish > r.projectFinish).toBe(true);
  });
  it('the planned S-curve rises from 0 to 1', () => {
    const r = base();
    if (!r.ok) throw new Error('invalid');
    const v = r.totals.curve.map((p) => p.planned);
    expect(v[0]).toBe(0);
    expect(v[v.length - 1]).toBe(1);
    expect(v.every((x, i) => i === 0 || x >= v[i - 1]!)).toBe(true);
  });
});

describe('baseline and variance (PC-4, C-35)', () => {
  const acts = (durA: number) => [
    { id: 'W', name: 'W', parentId: null, durationDays: 0, predecessors: [] },
    { id: 'A', name: 'A', parentId: 'W', durationDays: durA, predecessors: [] },
    { id: 'B', name: 'B', parentId: 'W', durationDays: 5, predecessors: [{ id: 'A', type: 'FS' as const, lagDays: 0 }] },
  ];
  const plan = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, activities: acts(5) });
  if (!plan.ok) throw new Error('invalid');
  const baseline = Object.fromEntries(plan.activities.filter((a) => !a.summary).map((a) => [a.id, { start: a.earlyStart, finish: a.earlyFinish }]));
  it('without changes the variance is zero and the baseline finish is the plan finish', () => {
    const r = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, activities: acts(5), baseline });
    if (!r.ok) throw new Error('invalid');
    expect(r.activities.every((a) => a.finishVariance === 0)).toBe(true);
    expect(r.totals.baselineFinish).toBe(plan.projectFinish);
    expect(r.totals.finishVariance).toBe(0);
  });
  it('a longer activity shows its delay against the baseline, and its successor and summary inherit it', () => {
    const r = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, activities: acts(8), baseline });
    if (!r.ok) throw new Error('invalid');
    const by = new Map(r.activities.map((a) => [a.id, a]));
    expect(by.get('A')!.finishVariance).toBe(3);
    expect(by.get('B')!.startVariance).toBe(3);
    expect(by.get('W')!.baselineFinish).toBe(baseline.B!.finish);
    expect(r.totals.finishVariance).toBe(3);
  });
  it('an activity added after the baseline has no baseline dates', () => {
    const r = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, activities: [...acts(5), { id: 'C', name: 'C', parentId: null, durationDays: 2, predecessors: [] }], baseline });
    if (!r.ok) throw new Error('invalid');
    expect(r.activities.find((a) => a.id === 'C')!.finishVariance).toBeNull();
  });
  it('the planned percentage follows the baseline dates, not the current plan', () => {
    const late = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, activities: acts(8), baseline, dataDate: '2026-01-07' });
    const noBase = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'all', holidays: [] }, activities: acts(8), dataDate: '2026-01-07' });
    if (!late.ok || !noBase.ok) throw new Error('invalid');
    expect(late.activities.find((a) => a.id === 'A')!.plannedPct).toBe(1);
    expect(noBase.activities.find((a) => a.id === 'A')!.plannedPct).toBeLessThan(1);
  });
});

describe('calendars with chosen working days (D-04)', () => {
  const acts = [{ id: 'A', name: 'A', parentId: null, durationDays: 5, predecessors: [] }, { id: 'B', name: 'B', parentId: null, durationDays: 3, predecessors: [{ id: 'A', type: 'FS' as const, lagDays: 0 }], calendarId: 'c247' }];
  it('the legacy modes as working days give the same dates', async () => {
    const { calculateSchedule } = await import('../src/index');
    const a = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'thufri', holidays: ['2026-01-05'] }, activities: acts.map((x) => ({ ...x, calendarId: undefined })) });
    const b = calculateSchedule({ start: '2026-01-03', calendar: { mode: 'all', holidays: ['2026-01-05'], workdays: [1, 2, 3, 6, 7] }, activities: acts.map((x) => ({ ...x, calendarId: undefined })) });
    expect(a.ok && b.ok && JSON.stringify(a.activities) === JSON.stringify(b.activities)).toBe(true);
  });
  it('a Monday-to-Friday week, an extra working Saturday and an activity calendar of its own', async () => {
    const { calculateSchedule } = await import('../src/index');
    /* 2026-01-05 is a Monday */
    const r = calculateSchedule({ start: '2026-01-05', calendar: { mode: 'all', holidays: [], workdays: [1, 2, 3, 4, 5], extraWorkdays: ['2026-01-10'] }, calendars: [{ id: 'c247', mode: 'all', holidays: [] }], activities: acts });
    if (!r.ok) throw new Error('schedule');
    const A = r.activities.find((x) => x.id === 'A')!; const B = r.activities.find((x) => x.id === 'B')!;
    expect([A.earlyStart, A.earlyFinish]).toEqual(['2026-01-05', '2026-01-09']);
    /* B works every day on its own calendar: Saturday 10 to Monday 12 */
    expect([B.earlyStart, B.earlyFinish]).toEqual(['2026-01-10', '2026-01-12']);
    const r2 = calculateSchedule({ start: '2026-01-05', calendar: { mode: 'all', holidays: [], workdays: [1, 2, 3, 4, 5], extraWorkdays: ['2026-01-10'] }, activities: acts.map((x) => ({ ...x, calendarId: undefined })) });
    if (!r2.ok) throw new Error('schedule');
    /* on the project calendar B uses the extra Saturday, then Monday and Tuesday */
    expect(r2.activities.find((x) => x.id === 'B')!.earlyFinish).toBe('2026-01-13');
  });
});

describe('progress weights (PC-9)', () => {
  it('manual weights decide the project progress and the summaries; without weights the duration does', async () => {
    const { calculateSchedule } = await import('../src/index');
    const acts = [
      { id: 'W', name: 'W', parentId: null, durationDays: 0, predecessors: [] },
      { id: 'A', name: 'A', parentId: 'W', durationDays: 10, predecessors: [], progress: 1, actualStart: '2026-01-01', actualFinish: '2026-01-10' },
      { id: 'B', name: 'B', parentId: 'W', durationDays: 30, predecessors: [] },
    ];
    const plain = calculateSchedule({ start: '2026-01-01', calendar: { mode: 'all', holidays: [] }, dataDate: '2026-01-10', activities: acts });
    const w = calculateSchedule({ start: '2026-01-01', calendar: { mode: 'all', holidays: [] }, dataDate: '2026-01-10', activities: acts, weights: { A: 3, B: 1 } });
    if (!plain.ok || !w.ok) throw new Error('schedule');
    expect(plain.totals.actualPct).toBeCloseTo(10 / 40);
    expect(w.totals.actualPct).toBeCloseTo(3 / 4);
    expect(w.activities.find((x) => x.id === 'W')!.actualPct).toBeCloseTo(3 / 4);
  });
});
