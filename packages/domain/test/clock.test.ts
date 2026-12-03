import { describe, expect, it } from 'vitest';
import { attendanceDay } from '../src/attendance';
import { clockHours, pairPunches, parseClockDate, parseClockTime, readClockFile, splitCsv, zonedInstant, type ClockMapping } from '../src/clock';

const base: ClockMapping = { delimiter: ',', header: true, badgeColumn: 1, dateColumn: 2, timeColumn: 3, directionColumn: 4, dateFormat: 'YYYY-MM-DD', inCode: 'I', outCode: 'O', timeZone: 'Asia/Tehran' };
const iso = (at: number) => new Date(at).toISOString();

describe('time-clock file (ADR-060): reading', () => {
  it('splits quoted cells, doubled quotes, CRLF and a final line without a break', () => {
    expect(splitCsv('a,"b,c","d ""e"""\r\nf,g', ',')).toEqual([['a', 'b,c', 'd "e"'], ['f', 'g']]);
    expect(splitCsv('x;y\n', ';')).toEqual([['x', 'y']]);
  });
  it('dates in each format, impossible dates refused', () => {
    expect(parseClockDate('2027-3-5', 'YYYY-MM-DD')).toBe('2027-03-05');
    expect(parseClockDate('05/03/2027', 'DD/MM/YYYY')).toBe('2027-03-05');
    expect(parseClockDate('03/05/2027', 'MM/DD/YYYY')).toBe('2027-03-05');
    expect(parseClockDate('05.03.2027', 'DD.MM.YYYY')).toBe('2027-03-05');
    expect(parseClockDate('2027/03/05', 'YYYY/MM/DD')).toBe('2027-03-05');
    expect(parseClockDate('2027-02-30', 'YYYY-MM-DD')).toBeNull();
    expect(parseClockDate('2028-02-29', 'YYYY-MM-DD')).toBe('2028-02-29');
    expect(parseClockTime('7:05')).toBe('07:05:00');
    expect(parseClockTime('24:00')).toBeNull();
  });
  it('every bad row is rejected with its line and reason; good rows become punches; a BOM and blank lines are ignored', () => {
    const text = '﻿badge,date,time,dir\n101,2027-03-20,08:00,I\n\n101,2027-03-20,16:30,O\n102,2027-13-01,08:00,I\n103,2027-03-20,8h,I\n104,2027-03-20,08:00,X\n,2027-03-20,08:00,I\n105,2027-03-20\n';
    const r = readClockFile(text, base);
    expect(r.punches.map((p) => [p.line, p.badge, p.local, p.direction])).toEqual([[2, '101', '2027-03-20T08:00:00', 'in'], [4, '101', '2027-03-20T16:30:00', 'out']]);
    expect(r.rejects.map((x) => [x.line, x.reason])).toEqual([[5, 'date'], [6, 'time'], [7, 'direction'], [8, 'badge'], [9, 'columns']]);
  });
  it('date and time in one column; no direction column; semicolons', () => {
    const m: ClockMapping = { ...base, delimiter: ';', header: false, dateColumn: 2, timeColumn: 2, directionColumn: null, dateFormat: 'DD/MM/YYYY', timeZone: 'Europe/Paris' };
    const r = readClockFile('A7;20/03/2027 08:00\nA7;20/03/2027 17:00', m);
    expect(r.rejects).toEqual([]);
    expect(r.punches.map((p) => [p.local, p.direction])).toEqual([['2027-03-20T08:00:00', null], ['2027-03-20T17:00:00', null]]);
    expect(iso(r.punches[0]!.at)).toBe('2027-03-20T07:00:00.000Z');
  });
});

describe('time-clock file (ADR-060): time zone and daylight saving', () => {
  it('a wall-clock time of the device becomes the right instant', () => {
    expect(iso(zonedInstant('2027-03-20T08:00:00', 'Asia/Tehran'))).toBe('2027-03-20T04:30:00.000Z');
    expect(iso(zonedInstant('2027-07-01T08:00:00', 'Europe/Paris'))).toBe('2027-07-01T06:00:00.000Z');
  });
  it('the clock going forward (Paris, 28 March 2027): a skipped time is moved forward by the gap; a night shift lasts 7 h, not 8', () => {
    expect(iso(zonedInstant('2027-03-28T02:30:00', 'Europe/Paris'))).toBe('2027-03-28T01:30:00.000Z');
    const p = [
      { badge: 'N', local: '2027-03-27T22:00:00', at: zonedInstant('2027-03-27T22:00:00', 'Europe/Paris'), direction: 'in' as const },
      { badge: 'N', local: '2027-03-28T06:00:00', at: zonedInstant('2027-03-28T06:00:00', 'Europe/Paris'), direction: 'out' as const },
    ];
    expect(pairPunches(p).intervals).toEqual([{ badge: 'N', workDate: '2027-03-27', inLocal: '2027-03-27T22:00:00', outLocal: '2027-03-28T06:00:00', minutes: 420 }]);
  });
  it('the clock going back (Paris, 31 October 2027): a repeated time is its first occurrence; the night lasts 9 h', () => {
    expect(iso(zonedInstant('2027-10-31T02:30:00', 'Europe/Paris'))).toBe('2027-10-31T00:30:00.000Z');
    const at = (l: string) => zonedInstant(l, 'Europe/Paris');
    const r = pairPunches([{ badge: 'N', local: '2027-10-30T22:00:00', at: at('2027-10-30T22:00:00'), direction: 'in' }, { badge: 'N', local: '2027-10-31T06:00:00', at: at('2027-10-31T06:00:00'), direction: 'out' }]);
    expect(r.intervals[0]!.minutes).toBe(540);
  });
});

describe('time-clock file (ADR-060): pairing and quarantine', () => {
  const P = (badge: string, local: string, direction: 'in' | 'out' | null) => ({ badge, local, at: zonedInstant(local, 'Asia/Tehran'), direction });
  it('a night shift belongs to the day it started', () => {
    const r = pairPunches([P('1', '2027-03-20T22:00:00', 'in'), P('1', '2027-03-21T06:00:00', 'out')]);
    expect(r.intervals).toEqual([{ badge: '1', workDate: '2027-03-20', inLocal: '2027-03-20T22:00:00', outLocal: '2027-03-21T06:00:00', minutes: 480 }]);
    expect(r.loose).toEqual([]);
  });
  it('two in a row, an out without an in, a last in without an out: quarantined, never guessed', () => {
    const r = pairPunches([P('1', '2027-03-20T08:00:00', 'in'), P('1', '2027-03-20T08:05:00', 'in'), P('1', '2027-03-20T12:00:00', 'out'), P('1', '2027-03-20T13:00:00', 'out'), P('1', '2027-03-21T08:00:00', 'in')]);
    expect(r.intervals.map((i) => [i.inLocal, i.minutes])).toEqual([['2027-03-20T08:05:00', 235]]);
    expect(r.loose.map((l) => [l.local, l.reason])).toEqual([['2027-03-20T08:00:00', 'in-without-out'], ['2027-03-20T13:00:00', 'out-without-in'], ['2027-03-21T08:00:00', 'in-without-out']]);
  });
  it('a pair further apart than 16 h is not a shift', () => {
    const r = pairPunches([P('1', '2027-03-20T08:00:00', 'in'), P('1', '2027-03-21T09:00:00', 'out')]);
    expect(r.intervals).toEqual([]);
    expect(r.loose.map((l) => l.reason)).toEqual(['shift-too-long', 'shift-too-long']);
  });
  it('without directions, punches alternate; a too-long gap restarts the pairing', () => {
    const r = pairPunches([P('1', '2027-03-20T08:00:00', null), P('1', '2027-03-20T12:00:00', null), P('1', '2027-03-20T13:00:00', null), P('1', '2027-03-20T17:00:00', null)]);
    expect(r.intervals.map((i) => i.minutes)).toEqual([240, 240]);
    const g = pairPunches([P('2', '2027-03-19T08:00:00', null), P('2', '2027-03-20T08:00:00', null), P('2', '2027-03-20T16:00:00', null)]);
    expect(g.intervals.map((i) => [i.workDate, i.minutes])).toEqual([['2027-03-20', 480]]);
    expect(g.loose.map((l) => [l.workDate, l.reason])).toEqual([['2027-03-19', 'shift-too-long']]);
  });
  it('the same punch twice (a file imported again) counts once', () => {
    const a = P('1', '2027-03-20T08:00:00', 'in'); const b = P('1', '2027-03-20T16:00:00', 'out');
    expect(pairPunches([a, b, { ...a }, { ...b }]).intervals.map((i) => i.minutes)).toEqual([480]);
  });
  it('hours to the tenth', () => { expect(clockHours([235, 240])).toBe(7.9); expect(clockHours([])).toBe(0); });
});

describe('time-clock hours in the day (ADR-060)', () => {
  const cal = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3], hours: [{ start: '08:00', end: '16:00' }], holidays: [], extraWorkdays: [] };
  const dev = (hours: number | null, incomplete = false) => ({ kind: 'present' as const, hours, source: 'device' as const, incomplete });
  const group = (kind: 'present' | 'absent', hours: number | null = 8) => ({ kind, hours, source: 'group-entry' as const });
  it('the clock alone: present with its hours', () => {
    expect(attendanceDay('2027-03-20', cal, [dev(7.9)], false, false)).toMatchObject({ status: 'present', hours: 7.9, conflict: null });
  });
  it('compared with the group entry, never added', () => {
    expect(attendanceDay('2027-03-20', cal, [dev(8), group('present', 8)], false, false)).toMatchObject({ hours: 8, conflict: null });
    expect(attendanceDay('2027-03-20', cal, [dev(6.5), group('present', 8)], false, false)).toMatchObject({ conflict: 'hours-differ' });
  });
  it('absent in the entry but clocked in: a conflict', () => {
    expect(attendanceDay('2027-03-20', cal, [dev(8), group('absent', null)], false, false)).toMatchObject({ status: 'present', conflict: 'absent-but-clocked' });
  });
  it('an unpaired punch: present, hours unknown, a conflict that holds the month', () => {
    expect(attendanceDay('2027-03-20', cal, [dev(null, true)], false, false)).toMatchObject({ status: 'present', conflict: 'clock-incomplete' });
    expect(attendanceDay('2027-03-20', cal, [dev(4), dev(null, true), group('present', 8)], false, false).conflict).toBe('clock-incomplete');
  });
});
