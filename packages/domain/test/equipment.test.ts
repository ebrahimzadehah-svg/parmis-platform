import { describe, expect, it } from 'vitest';
import { assignBlocked, certState, doubleBooking, fuelAnomaly, hireCharge, indicators, meterIssue, pmState } from '../src/equipment';

describe('equipment (EQUIPMENT.md scenarios)', () => {
  it('A: 70 + 10 idle at 2.0 then 80 + 10 idle at 2.4 (idle 50%) is 150 + 204 = 354', () => {
    const first = { day: '2026-11-22', work: 70, idle: 10 };
    const second = { day: '2026-12-07', work: 80, idle: 10 };
    const r = hireCharge([first, second], [{ from: '2026-11-22', rate: 2.0, idlePct: 50 }, { from: '2026-12-07', rate: 2.4, idlePct: 50 }], { dp: 2 });
    expect(r.lines.map((l) => l.amount)).toEqual([150, 204]);
    expect(r.amount).toBe(354);
  });
  it('F: a hired loader at 25 a day with a minimum of 20 days, worked 18, costs 500', () => {
    const days = [...Array(18)].map((_, i) => ({ day: `2026-12-${String(i + 1).padStart(2, '0')}`, work: 1, idle: 0 }));
    expect(hireCharge(days, [{ from: '2026-12-01', rate: 25, idlePct: 0 }], { minimumUnits: 20 }).amount).toBe(500);
    expect(hireCharge([...days, { day: '2026-12-19', work: 1, idle: 0 }, { day: '2026-12-20', work: 1, idle: 0 }, { day: '2026-12-21', work: 1, idle: 0 }], [{ from: '2026-12-01', rate: 25, idlePct: 0 }], { minimumUnits: 20 }).amount).toBe(525);
  });
  it('C: a meter never goes back unless replaced; service every 250 h or 90 days, whichever first', () => {
    expect(meterIssue(1240, 1230)).toBe('backwards');
    expect(meterIssue(1240, 1230, true)).toBeNull();
    expect(meterIssue(null, -1)).toBe('negative');
    const base = { everyHours: 250, everyDays: 90, lastHours: 1000, lastDay: '2026-08-23' };
    expect(pmState({ ...base, nowHours: 1240, today: '2026-09-10' }).state).toBe('due-soon');
    expect(pmState({ ...base, nowHours: 1250, today: '2026-09-10' }).state).toBe('due');
    expect(pmState({ ...base, nowHours: 1120, today: '2026-11-21' }).state).toBe('due');
    expect(pmState({ ...base, nowHours: 1100, today: '2026-09-10' }).state).toBe('ok');
  });
  it('E: a certificate warns 30 and 7 days before, expires after; an expired one blocks unless a safety permission is recorded', () => {
    expect(certState('2027-01-05', '2026-12-06')).toBe('warn-30');
    expect(certState('2027-01-05', '2026-12-30')).toBe('warn-7');
    expect(certState('2027-01-05', '2027-01-06')).toBe('expired');
    expect(certState('2027-03-05', '2026-12-06')).toBe('valid');
    expect(assignBlocked([{ validUntil: '2027-01-05' }], '2027-01-06', false)).toBe(true);
    expect(assignBlocked([{ validUntil: '2027-01-05' }], '2027-01-06', true)).toBe(false);
  });
  it('G: the same machine the same day on a second site is refused unless split; never more than 24 hours', () => {
    expect(doubleBooking([{ day: '2026-12-10', hours: 9 }], { day: '2026-12-10', hours: 4 }, false)).toBe('double-booked');
    expect(doubleBooking([{ day: '2026-12-10', hours: 9 }], { day: '2026-12-10', hours: 4 }, true)).toBeNull();
    expect(doubleBooking([{ day: '2026-12-10', hours: 20 }], { day: '2026-12-10', hours: 5 }, true)).toBe('over-day');
    expect(doubleBooking([], { day: '2026-12-10', hours: 8 }, false)).toBeNull();
  });
  it('D, H: utilisation 57.7%, availability 88.5%, MTBF 50, MTTR 10; 26 l/h against 18 is an anomaly at 30%', () => {
    const k = indicators({ available: 260, work: 150, breakdownHours: 30, breakdowns: 3 });
    expect(k.utilisation).toBeCloseTo(0.577, 3);
    expect(k.availability).toBeCloseTo(0.885, 3);
    expect([k.mtbf, k.mttr]).toEqual([50, 10]);
    expect(fuelAnomaly(260, 10, 18)).toBe(true);
    expect(fuelAnomaly(220, 10, 18)).toBe(false);
  });
});
