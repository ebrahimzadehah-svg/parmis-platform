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
