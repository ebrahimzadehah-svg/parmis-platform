import { describe, expect, it } from 'vitest';
import { addDuration, checkCalendar, clock, deadlineFor, endOfLocalDay, localParts, nextWorkingInstant, offsetAt, workingBetween, zonedTime, type WorkCalendar } from '../src';

const H = 3_600_000;
const iso = (t: number) => new Date(t).toISOString();
const paris: WorkCalendar = { timeZone: 'Europe/Paris', workDays: [1, 2, 3, 4, 5], hours: [{ start: '08:00', end: '12:00' }, { start: '13:00', end: '17:00' }], holidays: ['2026-12-25'] };
const tehran: WorkCalendar = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3], hours: [{ start: '07:30', end: '16:30' }], holidays: [] };

describe('time zones', () => {
  it('reads the wall clock and the offset of a place, daylight saving included', () => {
    expect(offsetAt(Date.parse('2026-07-01T12:00:00Z'), 'Europe/Paris')).toBe(2 * H);
    expect(offsetAt(Date.parse('2026-01-15T12:00:00Z'), 'Europe/Paris')).toBe(1 * H);
    expect(offsetAt(Date.parse('2026-07-01T12:00:00Z'), 'Asia/Tehran')).toBe(3.5 * H);
    expect(localParts(Date.parse('2026-03-29T00:30:00Z'), 'Europe/Paris').h).toBe(1);
  });
  it('finds the instant of a local time; a skipped time moves forward, a repeated one takes the first', () => {
    expect(iso(zonedTime('2026-07-01', '09:00', 'Europe/Paris'))).toBe('2026-07-01T07:00:00.000Z');
    /* 29 March 2026, Paris: 02:00 → 03:00 */
    expect(iso(zonedTime('2026-03-29', '02:30', 'Europe/Paris'))).toBe('2026-03-29T01:30:00.000Z');
    /* 25 October 2026, Paris: 02:30 happens twice; the first is still summer time */
    expect(iso(zonedTime('2026-10-25', '02:30', 'Europe/Paris'))).toBe('2026-10-25T00:30:00.000Z');
    expect(iso(zonedTime('2026-11-01', '01:30', 'America/New_York'))).toBe('2026-11-01T05:30:00.000Z');
  });
});

describe('durations', () => {
  it('calendar hours are elapsed time across a daylight-saving change', () => {
    const s = Date.parse('2026-03-28T20:00:00Z');
    expect(iso(addDuration(s, 24, 'calendar-hours', paris))).toBe('2026-03-29T20:00:00.000Z');
  });
  it('calendar days keep the local time across a daylight-saving change', () => {
    const s = zonedTime('2026-03-28', '21:00', 'Europe/Paris');
    expect(localParts(addDuration(s, 1, 'calendar-days', paris), 'Europe/Paris').h).toBe(21);
    expect(addDuration(s, 1, 'calendar-days', paris) - s).toBe(23 * H);
  });
  it('working days skip weekends and holidays and keep the local time', () => {
    const fri = zonedTime('2026-12-18', '10:00', 'Europe/Paris');
    expect(iso(addDuration(fri, 1, 'working-days', paris))).toBe(iso(zonedTime('2026-12-21', '10:00', 'Europe/Paris')));
    const thu = zonedTime('2026-12-24', '10:00', 'Europe/Paris');
    expect(iso(addDuration(thu, 1, 'working-days', paris))).toBe(iso(zonedTime('2026-12-28', '10:00', 'Europe/Paris')));
  });
  it('working hours count only working periods; a start after hours waits for the next period', () => {
    const fri4pm = zonedTime('2026-12-18', '16:00', 'Europe/Paris');
    expect(iso(addDuration(fri4pm, 2, 'working-hours', paris))).toBe(iso(zonedTime('2026-12-21', '09:00', 'Europe/Paris')));
    const lunch = zonedTime('2026-12-21', '12:30', 'Europe/Paris');
    expect(iso(addDuration(lunch, 1, 'working-hours', paris))).toBe(iso(zonedTime('2026-12-21', '14:00', 'Europe/Paris')));
    const night = zonedTime('2026-12-21', '22:00', 'Europe/Paris');
    expect(iso(nextWorkingInstant(night, paris))).toBe(iso(zonedTime('2026-12-22', '08:00', 'Europe/Paris')));
  });
  it('follows the week of the place (Tehran: Friday and Thursday off here)', () => {
    const wed = zonedTime('2026-12-16', '15:30', 'Asia/Tehran');
    expect(iso(addDuration(wed, 2, 'working-hours', tehran))).toBe(iso(zonedTime('2026-12-19', '08:30', 'Asia/Tehran')));
  });
  it('measures working time between two instants', () => {
    expect(workingBetween(zonedTime('2026-12-21', '07:00', 'Europe/Paris'), zonedTime('2026-12-21', '18:00', 'Europe/Paris'), paris)).toBe(8 * H);
  });
  it('a statutory rule in calendar time ignores the working calendar; end of day is the last moment of the local day', () => {
    const fri = zonedTime('2026-12-18', '16:00', 'Europe/Paris');
    expect(iso(deadlineFor({ amount: 48, unit: 'calendar-hours', trigger: 'employer-awareness', calendar: 'none' }, fri, paris))).toBe(iso(fri + 48 * H));
    expect(deadlineFor({ amount: 1, unit: 'working-days', trigger: 'occurrence', endOfDay: true }, fri, paris)).toBe(endOfLocalDay(zonedTime('2026-12-21', '12:00', 'Europe/Paris'), 'Europe/Paris') - 1);
  });
});

describe('calendars and clocks', () => {
  it('a calendar must name a real time zone, sane hours and some working time', () => {
    expect(checkCalendar(paris)).toEqual([]);
    expect(checkCalendar({ ...paris, timeZone: 'Mars/Olympus', hours: [{ start: '12:00', end: '09:00' }], workDays: [] }).map((i) => i.code).sort()).toEqual(['hours', 'no-work', 'time-zone']);
    expect(checkCalendar({ ...paris, hours: [{ start: '08:00', end: '12:00' }, { start: '11:00', end: '17:00' }] }).map((i) => i.code)).toEqual(['overlap']);
  });
  it('a clock shows time left or time overdue, and whether it was met', () => {
    expect(clock(1000, 400)).toEqual({ state: 'running', ms: 600 });
    expect(clock(1000, 1600)).toEqual({ state: 'overdue', ms: 600 });
    expect(clock(1000, 5000, 1200).state).toBe('done-late');
  });
});
