import { describe, expect, it } from 'vitest';
import { asOf, between, checkAssignment, checkSplits, daysIncl, lifeOf, type DatedAssignment } from '../src/assignments';

const A = (id: string, positionId: string, kind: DatedAssignment['kind'], validFrom: string, validTo: string | null, allocationPct = 100, state: DatedAssignment['state'] = 'approved'): DatedAssignment =>
  ({ id, employeeId: 'E', positionId, kind, allocationPct, validFrom, validTo, state });
const POS = { validFrom: '2020-01-01', validTo: null, headcount: 1 };

/* The owner's acceptance case (AUD-006, 2026-12-04): a planning engineer (JOB-PC-001) promoted on July 1 to planning
   manager; a temporary duty in August; history reopened on June 30 and July 1 */
const history = [
  A('pe', 'POS-PE', 'primary', '2026-01-01', '2026-06-30'),
  A('pm', 'POS-PM', 'primary', '2026-07-01', null),
  A('tmp', 'POS-X', 'temporary', '2026-08-01', '2026-08-31', 0),
  A('old', 'POS-PE', 'primary', '2026-01-01', null, 100, 'superseded'), /* the first record, corrected when the promotion was decided */
  A('idea', 'POS-Y', 'additional', '2026-09-01', null, 10, 'draft'),
];

describe('assignments as of a date (ADR-087)', () => {
  it('rebuilds June 30 and July 1 exactly; a superseded or draft row never counts', () => {
    expect(asOf(history, '2026-06-30').map((r) => r.id)).toEqual(['pe']);
    expect(asOf(history, '2026-07-01').map((r) => r.id)).toEqual(['pm']);
    expect(asOf(history, '2026-08-15').map((r) => r.id)).toEqual(['pm', 'tmp']);
    /* the temporary duty ends on its own; the permanent one is untouched */
    expect(asOf(history, '2026-09-01').map((r) => r.id)).toEqual(['pm']);
  });
  it('gives a period as clipped segments with their days (payroll prorates within the month)', () => {
    const s = between(history, '2026-06-15', '2026-07-14');
    expect(s.map((x) => [x.item.id, x.from, x.to, x.days])).toEqual([['pe', '2026-06-15', '2026-06-30', 16], ['pm', '2026-07-01', '2026-07-14', 14]]);
    expect(s.reduce((n, x) => n + x.days, 0)).toBe(daysIncl('2026-06-15', '2026-07-14'));
    expect(between(history, '2026-08-01', '2026-08-31').map((x) => [x.item.id, x.days])).toEqual([['pm', 31], ['tmp', 31]]);
  });
  it('names the state of a row on a day', () => {
    expect(lifeOf(history[0]!, '2026-12-05')).toBe('ended');
    expect(lifeOf(history[1]!, '2026-12-05')).toBe('effective');
    expect(lifeOf(history[1]!, '2026-06-01')).toBe('planned');
    expect(lifeOf(history[3]!, '2026-03-01')).toBe('superseded');
  });
});

describe('checks before approval', () => {
  const pm = history.filter((r) => r.state === 'approved');
  it('a duty without time is fine beside a full-time primary; one with time over-allocates the person', () => {
    expect(checkAssignment(A('t2', 'POS-X', 'temporary', '2026-10-01', '2026-10-31', 0), pm, [], POS)).toEqual([]);
    expect(checkAssignment(A('t3', 'POS-X', 'temporary', '2026-10-01', '2026-10-31', 20), pm, [], POS)).toEqual(['over-allocated']);
    /* the same 20% before the promotion is still over: the engineer was full time then too */
    expect(checkAssignment(A('t4', 'POS-X', 'additional', '2026-03-01', '2026-03-31', 20), pm, [], POS)).toEqual(['over-allocated']);
  });
  it('two primary assignments on the same day are refused; back to back is fine', () => {
    expect(checkAssignment(A('p2', 'POS-Z', 'primary', '2026-12-01', null, 50), [A('pm', 'POS-PM', 'primary', '2026-07-01', null, 50)], [], POS)).toEqual(['two-primaries']);
    expect(checkAssignment(A('p3', 'POS-Z', 'primary', '2026-07-01', null), [A('pe', 'POS-PE', 'primary', '2026-01-01', '2026-06-30')], [], POS)).toEqual([]);
  });
  it('a primary assignment needs time; dates and allocation must be sound', () => {
    expect(checkAssignment(A('z', 'POS-Z', 'primary', '2026-01-01', null, 0), [], [], POS)).toEqual(['primary-without-time']);
    expect(checkAssignment(A('z', 'POS-Z', 'primary', '2026-02-01', '2026-01-31'), [], [], POS)).toEqual(['dates']);
    expect(checkAssignment(A('z', 'POS-Z', 'primary', '2026-02-30', null), [], [], POS)).toEqual(['dates']);
    expect(checkAssignment(A('z', 'POS-Z', 'additional', '2026-01-01', null, 100.005), [], [], POS)).toContain('allocation');
  });
  it('a seat holds its headcount; an acting holder covers an absent one and takes no seat', () => {
    const holder = { ...A('h', 'POS-PM', 'primary', '2026-01-01', null), employeeId: 'H' };
    expect(checkAssignment(A('n', 'POS-PM', 'primary', '2026-12-01', null), [], [holder], POS)).toEqual(['over-headcount']);
    expect(checkAssignment(A('n', 'POS-PM', 'acting', '2026-12-01', '2026-12-20', 0), [], [holder], POS)).toEqual([]);
    expect(checkAssignment(A('n', 'POS-PM', 'primary', '2026-12-01', null), [], [holder], { ...POS, headcount: 2 })).toEqual([]);
    /* the previous holder ends the day before: the seat is free */
    expect(checkAssignment(A('n', 'POS-PM', 'primary', '2026-12-01', null), [], [{ ...holder, validTo: '2026-11-30' }], POS)).toEqual([]);
  });
  it('an assignment stays inside its position\'s life', () => {
    expect(checkAssignment(A('n', 'POS-Q', 'primary', '2026-01-01', null), [], [], { validFrom: '2026-02-01', validTo: null, headcount: 1 })).toEqual(['outside-position']);
  });
});

describe('cost splits (where payroll posts the pay)', () => {
  const asg = { validFrom: '2026-07-01', validTo: null };
  it('60/40 over the whole assignment is fine; no split at all is fine (the position\'s cost centre)', () => {
    expect(checkSplits(asg, [])).toEqual([]);
    expect(checkSplits(asg, [{ validFrom: '2026-07-01', validTo: null, costCenter: 'CC-PLAN', projectId: null, pct: 60 }, { validFrom: '2026-07-01', validTo: null, costCenter: null, projectId: 'P1', pct: 40 }])).toEqual([]);
  });
  it('a day not split exactly 100% is refused, whether short, over or uncovered', () => {
    expect(checkSplits(asg, [{ validFrom: '2026-07-01', validTo: null, costCenter: 'CC', projectId: null, pct: 60 }, { validFrom: '2026-07-01', validTo: null, costCenter: null, projectId: 'P1', pct: 30 }])).toEqual(['split-sum']);
    /* project P1 ends in September and nothing takes its 40% from October */
    expect(checkSplits(asg, [{ validFrom: '2026-07-01', validTo: null, costCenter: 'CC', projectId: null, pct: 60 }, { validFrom: '2026-07-01', validTo: '2026-09-30', costCenter: null, projectId: 'P1', pct: 40 }])).toEqual(['split-sum']);
    /* …unless the cost centre takes it whole from October */
    expect(checkSplits(asg, [
      { validFrom: '2026-07-01', validTo: '2026-09-30', costCenter: 'CC', projectId: null, pct: 60 }, { validFrom: '2026-07-01', validTo: '2026-09-30', costCenter: null, projectId: 'P1', pct: 40 },
      { validFrom: '2026-10-01', validTo: null, costCenter: 'CC', projectId: null, pct: 100 },
    ])).toEqual([]);
  });
  it('each split names exactly one target and stays inside the assignment', () => {
    expect(checkSplits(asg, [{ validFrom: '2026-07-01', validTo: null, costCenter: 'CC', projectId: 'P1', pct: 100 }])).toContain('split-target');
    expect(checkSplits(asg, [{ validFrom: '2026-06-01', validTo: null, costCenter: 'CC', projectId: null, pct: 100 }])).toContain('split-outside');
  });
});
