import { describe, expect, it } from 'vitest';
import { allocateMonth, assignmentKey, assignmentOn, shiftHours, validShift, type ShiftAssignment } from '../src/shifts';

const day = { code: 'D', start: '08:00', end: '16:30', breakMinutes: 30 };
const night = { code: 'N', start: '22:00', end: '06:00', breakMinutes: 0 };

describe('shifts (ADR-063)', () => {
  it('planned hours, a night shift ending the next day, invalid shifts refused', () => {
    expect(shiftHours(day)).toBe(8);
    expect(shiftHours(night)).toBe(8);
    expect(shiftHours({ start: '07:00', end: '07:00', breakMinutes: 60 })).toBe(23);
    expect(validShift({ start: '07:00', end: '07:00', breakMinutes: 60 })).toBe(false);
    expect(validShift({ start: '25:00', end: '07:00', breakMinutes: 0 })).toBe(false);
    expect(validShift({ start: '08:00', end: '09:00', breakMinutes: 60 })).toBe(false);
    expect(validShift(day)).toBe(true);
  });
  it('the assignment in force: the latest one starting on or before the date', () => {
    const list: ShiftAssignment[] = [{ from: '2027-03-15', shift: night, projectId: 'P2', costCenter: null }, { from: '2027-01-01', shift: day, projectId: 'P1', costCenter: null }];
    expect(assignmentOn(list, '2026-12-31')).toBeNull();
    expect(assignmentOn(list, '2027-03-14')?.projectId).toBe('P1');
    expect(assignmentOn(list, '2027-03-15')?.projectId).toBe('P2');
    expect(assignmentKey({ from: 'x', shift: null, projectId: null, costCenter: 'ADM' })).toBe('cc:ADM');
    expect(assignmentKey(null)).toBe('unassigned');
  });
});

describe('allocation of a month (ADR-063)', () => {
  const list: ShiftAssignment[] = [{ from: '2027-03-01', shift: day, projectId: null, costCenter: 'WS' }, { from: '2027-03-03', shift: day, projectId: 'P1', costCenter: null }];
  const d = (date: string, hours: number | null, site: Record<string, number> = {}, workday = true, present = true) => ({ date, workday, present, hours, siteByProject: site });
  it('report hours to the report\'s project, the rest of the day to the assignment of that day', () => {
    const a = allocateMonth([d('2027-03-01', 8), d('2027-03-02', 9, { P7: 6 }), d('2027-03-03', 8), d('2027-03-04', null, {}, true, false), d('2027-03-05', 4, {}, false)], list);
    expect(a.planned).toBe(32);
    expect(a.actual).toBe(29);
    expect(a.lines).toEqual([{ key: 'project:P1', hours: 12 }, { key: 'cc:WS', hours: 11 }, { key: 'project:P7', hours: 6 }]);
  });
  it('reports never allocate more than the day counted; with no assignment the rest is unassigned', () => {
    const a = allocateMonth([d('2027-02-27', 8, { P7: 6, P8: 6 })], list);
    expect(a.lines).toEqual([{ key: 'project:P7', hours: 6 }, { key: 'project:P8', hours: 2 }]);
    expect(allocateMonth([d('2027-02-26', 7)], list).lines).toEqual([{ key: 'unassigned', hours: 7 }]);
    expect(allocateMonth([d('2027-02-26', 7)], list).planned).toBe(0);
  });
});
