/* F-071: rotation work 22/8 and 26/4 */
import { describe, expect, it } from 'vitest';
import { rotationCalendar, rotationOn, rotationWorks, validRotation } from '../src/rotation';
import { isWorkday } from '../src/calendar';
import { attendanceDay, monthSummary } from '../src/attendance';
import { periodDates } from '../src/pay-period';

const cal = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3], hours: [{ start: '08:00', end: '16:00' }], holidays: ['2026-12-25'], extraWorkdays: [] as string[] };
const r22: { from: string; to: string | null; workDays: number; restDays: number } = { from: '2026-11-22', to: null, workDays: 22, restDays: 8 };

describe('rotation (F-071)', () => {
  it('22/8 from 1 Azar: days 1-22 are worked, 23-30 rest, then the cycle starts again', () => {
    expect(rotationWorks(r22, '2026-11-22')).toBe(true);
    expect(rotationWorks(r22, '2026-12-13')).toBe(true);   /* day 22 */
    expect(rotationWorks(r22, '2026-12-14')).toBe(false);  /* day 23 */
    expect(rotationWorks(r22, '2026-12-21')).toBe(false);  /* day 30 */
    expect(rotationWorks(r22, '2026-12-22')).toBe(true);   /* day 31: a new cycle */
    expect(rotationWorks(r22, '2026-11-21')).toBe(false);  /* the day before: rest of the previous cycle */
    expect(validRotation({ workDays: 22, restDays: 8 })).toBe(true);
    expect(validRotation({ workDays: 22, restDays: 0 })).toBe(false);
  });
  it('the person\'s calendar follows the cycle: Fridays and holidays of the cycle are worked, its rest days are off', () => {
    const dates = periodDates('P1405-09');
    const c = rotationCalendar(cal, [r22], dates);
    expect(isWorkday('2026-11-27', c)).toBe(true);   /* a Friday inside the work days */
    expect(isWorkday('2026-12-14', c)).toBe(false);  /* a Monday inside the rest days */
    expect(rotationOn([r22, { ...r22, from: '2026-12-01', workDays: 26, restDays: 4 }], '2026-12-02')?.workDays).toBe(26);
    /* an ended rotation no longer applies: the company calendar is back */
    expect(rotationOn([{ ...r22, to: '2026-11-30' }], '2026-12-01')).toBeNull();
  });
  it('a full Azar on 22/8 with every work day present is 30 paid days: 22 worked, 8 off, nothing unrecorded; an absence counts only on a work day', () => {
    const dates = periodDates('P1405-09');
    const c = rotationCalendar(cal, [r22], dates);
    const present = { kind: 'present' as const, hours: 11, source: 'group-entry' as const };
    const days = dates.map((d) => attendanceDay(d, c, isWorkday(d, c) ? [present] : [], false, false));
    const s = monthSummary(days);
    expect([s.worked, s.off, s.unrecorded, s.absent]).toEqual([22, 8, 0, 0]);
    const absentOnRest = dates.map((d) => attendanceDay(d, c, d === '2026-12-15' ? [{ kind: 'absent', hours: null, source: 'group-entry' }] : isWorkday(d, c) ? [present] : [], false, false));
    expect(monthSummary(absentOnRest).absent).toBe(0);
    const absentOnWork = dates.map((d) => attendanceDay(d, c, d === '2026-11-25' ? [{ kind: 'absent', hours: null, source: 'group-entry' }] : isWorkday(d, c) ? [present] : [], false, false));
    expect(monthSummary(absentOnWork).absent).toBe(1);
  });
});
