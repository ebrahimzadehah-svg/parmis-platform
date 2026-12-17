import { describe, expect, it } from 'vitest';
import { attendanceDay, monthDates } from '../src/attendance';

const cal = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3], hours: [{ start: '08:00', end: '16:00' }], holidays: ['2027-03-21'], extraWorkdays: [] };
const site = (hours: number | null = 8) => ({ kind: 'present' as const, hours, source: 'site-report' as const });
const group = (kind: 'present' | 'absent' | 'sick', hours: number | null = 8) => ({ kind, hours, source: 'group-entry' as const });

describe('daily attendance (ADR-058)', () => {
  it('a working day without a fact is unrecorded; a day off is off', () => {
    expect(attendanceDay('2027-03-20', cal, [], false, false).status).toBe('unrecorded'); /* Saturday, worked */
    expect(attendanceDay('2027-03-19', cal, [], false, false).status).toBe('off'); /* Friday */
    expect(attendanceDay('2027-03-21', cal, [], false, false).status).toBe('off'); /* holiday */
  });
  it('leave and trip orders come from their registers', () => {
    expect(attendanceDay('2027-03-20', cal, [], true, false)).toMatchObject({ status: 'leave', conflict: null });
    expect(attendanceDay('2027-03-20', cal, [], false, true)).toMatchObject({ status: 'mission', conflict: null });
  });
  it('hours (AUD-006): the same day seen twice is not doubled; reports add up; a difference is a conflict', () => {
    /* (1) the same 8-hour day from the entry and a report: 8 h, no conflict */
    expect(attendanceDay('2027-03-20', cal, [site(8), group('present', 8)], false, false)).toMatchObject({ status: 'present', hours: 8, conflict: null });
    /* (2) entry 8 h, report 7 h: the difference is shown, 8 h is not certified */
    expect(attendanceDay('2027-03-20', cal, [site(7), group('present', 8)], false, false)).toMatchObject({ status: 'present', conflict: 'hours-differ' });
    /* (3) two approved reports (two assignments) of 4 h: 8 h */
    expect(attendanceDay('2027-03-20', cal, [site(4), site(4)], false, false)).toMatchObject({ status: 'present', hours: 8, conflict: null });
    expect(attendanceDay('2027-03-20', cal, [site(4), site(4), group('present', 8)], false, false).conflict).toBeNull();
    /* a quarter of an hour apart or less is the same day */
    expect(attendanceDay('2027-03-20', cal, [site(8), group('present', 8.2)], false, false).conflict).toBeNull();
  });
  it('two sources that do not agree make a conflict; nothing is picked', () => {
    expect(attendanceDay('2027-03-20', cal, [site()], true, false).conflict).toBe('present-on-leave');
    expect(attendanceDay('2027-03-20', cal, [site()], false, true).conflict).toBe('present-on-mission');
    const c = attendanceDay('2027-03-20', cal, [site(), group('absent')], false, false);
    expect(c).toMatchObject({ status: 'present', conflict: 'absent-but-reported' });
    expect(attendanceDay('2027-03-20', cal, [site(), group('sick')], false, false).conflict).toBe('sick-but-reported');
  });
  it('an exception of the group entry stands when no report says otherwise', () => {
    expect(attendanceDay('2027-03-20', cal, [group('absent')], false, false)).toMatchObject({ status: 'absent', hours: null, conflict: null });
    expect(attendanceDay('2027-03-20', cal, [group('sick')], false, false).status).toBe('sick');
  });
  it('work on a day off is present on a rest day', () => {
    expect(attendanceDay('2027-03-19', cal, [site(4)], false, false)).toMatchObject({ status: 'present', restDay: true, hours: 4 });
  });
  it('the days of a month', () => {
    expect(monthDates('2027-02')).toHaveLength(28);
    expect(monthDates('2028-02')).toHaveLength(29);
    expect(monthDates('2027-12').at(-1)).toBe('2027-12-31');
  });
});

import { monthSummary } from '../src/attendance';
describe('monthly time records (ADR-059)', () => {
  it('sums a month: worked days and hours, rest-day hours apart, each kind of absence, conflicts', () => {
    const d = (status: string, hours: number | null = null, extra = {}) => ({ status, hours, conflict: null, restDay: false, sources: [], ...extra }) as never;
    const s = monthSummary([d('present', 8), d('present', 7.5), d('present', 4, { restDay: true }), d('absent'), d('sick'), d('leave'), d('mission'), d('off'), d('unrecorded'), d('present', 8, { conflict: 'absent-but-reported' })]);
    expect(s).toEqual({ worked: 4, hours: 27.5, restDayHours: 4, absent: 1, sick: 1, leave: 1, mission: 1, off: 1, unrecorded: 1, conflicts: 1 });
  });
});

describe('exceptions (ADR-061)', () => {
  const cal = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3], hours: [{ start: '08:00', end: '16:00' }], holidays: [], extraWorkdays: [] };
  const site = (hours: number | null = 8) => ({ kind: 'present' as const, hours, source: 'site-report' as const });
  const group = (kind: 'present' | 'absent' | 'sick', hours: number | null = 8) => ({ kind, hours, source: 'group-entry' as const });
  it('every reason of a day at once, the first kept for the grid', async () => {
    const { attendanceDay } = await import('../src/attendance');
    const v = attendanceDay('2027-03-20', cal, [site(6), group('present', 8)], true, false);
    expect(v.conflicts).toEqual(['present-on-leave', 'hours-differ']);
    expect(v.conflict).toBe('present-on-leave');
  });
  it('a decision on exactly these sources settles the day with its status and hours', async () => {
    const { attendanceDay, daySignature } = await import('../src/attendance');
    const facts = [site(6), group('present', 8)];
    const v = attendanceDay('2027-03-20', cal, facts, false, false, { status: 'present', hours: 7, signature: daySignature(facts, false, false) });
    expect(v).toMatchObject({ status: 'present', hours: 7, conflict: null, conflicts: [], resolved: true, stale: false });
    const off = attendanceDay('2027-03-20', cal, facts, false, false, { status: 'absent', hours: 5, signature: daySignature(facts, false, false) });
    expect(off).toMatchObject({ status: 'absent', hours: null, resolved: true });
  });
  it('the order of the sources does not change the fingerprint; the leave register does', async () => {
    const { daySignature } = await import('../src/attendance');
    expect(daySignature([site(6), group('present', 8)], false, false)).toBe(daySignature([group('present', 8), site(6)], false, false));
    expect(daySignature([site(6)], true, false)).not.toBe(daySignature([site(6)], false, false));
  });
  it('a source changed after the decision: it no longer applies and the day is an exception again', async () => {
    const { attendanceDay, daySignature } = await import('../src/attendance');
    const sig = daySignature([site(6), group('present', 8)], false, false);
    const v = attendanceDay('2027-03-20', cal, [site(6), site(2), group('present', 8)], false, false, { status: 'present', hours: 7, signature: sig });
    expect(v).toMatchObject({ resolved: false, stale: true, hours: 8 });
    expect(v.conflicts).toEqual(['changed-after-decision']);
  });
});

/* DEF-223 (ADR-097, HR-3): a day outside the employment is "not employed", counted apart, never unrecorded; a month
   without such a day keeps the summary it had (approved summaries compare equal) */
import { employedOn as employedOnX, monthSummary as monthSummaryX, NOT_EMPLOYED as NOT_EMPLOYED_X, monthDates as monthDatesX } from '../src/attendance';
describe('not employed (DEF-223)', () => {
  it('days after the end are not employed, counted apart; the key is absent when there are none', () => {
    expect(employedOnX('2026-12-06', '2024-01-01', '2026-12-06')).toBe(true);
    expect(employedOnX('2026-12-07', '2024-01-01', '2026-12-06')).toBe(false);
    expect(employedOnX('2023-12-31', '2024-01-01', null)).toBe(false);
    const s = monthSummaryX([NOT_EMPLOYED_X, NOT_EMPLOYED_X]);
    expect(s.notEmployed).toBe(2);
    expect(s.unrecorded).toBe(0);
    expect('notEmployed' in monthSummaryX([])).toBe(false);
    expect(monthDatesX('P1405-09')).toHaveLength(30);
    expect(monthDatesX('2026-02')).toHaveLength(28);
  });
});
