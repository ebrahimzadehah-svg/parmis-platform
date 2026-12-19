/* F-073 (HR-2): normal hours, overtime, night and rest-day work from the attendance (F-13-refinements.md HR-2 acceptance) */
import { describe, expect, it } from 'vitest';
import { dayBeyond, normalHours, shiftNightHours } from '../src/work-hours';
import { monthSummary, type DayView } from '../src/attendance';

const cal = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3, 4], hours: [{ start: '08:00', end: '16:00' }], holidays: ['2026-12-25'], dayHours: { 4: [{ start: '08:00', end: '13:00' }] } };
const day = (o: Partial<DayView>): DayView => ({ status: 'present', hours: 8, conflict: null, conflicts: [], restDay: false, sources: ['group-entry'], resolved: false, stale: false, ...o });

describe('work hours (F-073, HR-2)', () => {
  it('normal hours: 8 on a working day, 5 on the half-day Thursday, 0 on Friday and on a holiday; the shift wins', () => {
    expect(normalHours('2026-12-19', cal, null)).toBe(8);      /* Saturday */
    expect(normalHours('2026-12-24', cal, null)).toBe(5);      /* Thursday */
    expect(normalHours('2026-12-18', cal, null)).toBe(0);      /* Friday */
    expect(normalHours('2026-12-25', cal, null)).toBe(0);      /* holiday */
    expect(normalHours('2026-12-19', cal, { start: '07:00', end: '17:00', breakMinutes: 60 })).toBe(9);
  });
  it('HR-2 acceptance: 8 hours on the half-day Thursday is 3 hours of overtime; on a rest day it is rest-day work, not overtime', () => {
    expect(dayBeyond(8, normalHours('2026-12-24', cal, null), false, null)).toEqual({ overtime: 3, night: 0 });
    expect(dayBeyond(8, 0, true, null)).toEqual({ overtime: 0, night: 0 });
    expect(dayBeyond(6, 8, false, null)).toEqual({ overtime: 0, night: 0 });
  });
  it('night hours are the part of the shift between 22:00 and 06:00, never more than the hours worked', () => {
    expect(shiftNightHours({ start: '22:00', end: '06:00', breakMinutes: 0 })).toBe(8);
    expect(shiftNightHours({ start: '18:00', end: '02:00', breakMinutes: 0 })).toBe(4);
    expect(shiftNightHours({ start: '08:00', end: '16:00', breakMinutes: 30 })).toBe(0);
    expect(shiftNightHours({ start: '20:00', end: '04:00', breakMinutes: 60 })).toBe(5.25);
    expect(dayBeyond(3, 8, false, { start: '22:00', end: '06:00', breakMinutes: 0 })).toEqual({ overtime: 0, night: 3 });
  });
  it('the month adds them up; a month without any keeps its summary as before', () => {
    const s = monthSummary([day({ overtime: 3 }), day({ overtime: 1.5, night: 2 }), day({})]);
    expect(s.overtimeHours).toBe(4.5);
    expect(s.nightHours).toBe(2);
    const plain = monthSummary([day({}), day({})]);
    expect('overtimeHours' in plain || 'nightHours' in plain).toBe(false);
  });
});
