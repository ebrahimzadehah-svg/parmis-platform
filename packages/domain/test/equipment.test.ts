import { describe, expect, it } from 'vitest';
import { assignBlocked, assignmentsOverlap, certState, currentCerts, doubleBooking, fuelAnomaly, hireCharge, indicators, machineStatus, meterIssue, pmState } from '../src/equipment';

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
    expect(assignBlocked([{ kind: 'lift', validUntil: '2027-01-05' }], '2027-01-06', false)).toBe(true);
    expect(assignBlocked([{ kind: 'lift', validUntil: '2027-01-05' }], '2027-01-06', true)).toBe(false);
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

describe('equipment: internal audit EQP-01, 04, 05, 08, 09', () => {
  it('EQP-01: a renewed certificate of the same kind supersedes the expired one', () => {
    const certs = [{ kind: 'Lift inspection', validUntil: '2026-01-15' }, { kind: 'lift inspection', validUntil: '2027-12-31' }, { kind: 'Insurance', validUntil: '2026-06-01' }];
    expect(currentCerts(certs).map((c) => c.validUntil).sort()).toEqual(['2026-06-01', '2027-12-31']);
    expect(assignBlocked(certs.slice(0, 2), '2026-12-12', false)).toBe(false);
    expect(assignBlocked(certs, '2026-12-12', false)).toBe(true);
  });
  it('EQP-04, 05: the status from the facts; assignments never overlap in dates', () => {
    expect(machineStatus({ openCorrective: true, assignments: [{ from: '2026-12-01', to: null }], today: '2026-12-12' })).toBe('down');
    expect(machineStatus({ openCorrective: false, assignments: [{ from: '2026-12-01', to: '2026-12-31' }], today: '2026-12-12' })).toBe('assigned');
    expect(machineStatus({ openCorrective: false, assignments: [{ from: '2026-12-01', to: '2026-12-10' }], today: '2026-12-12' })).toBe('available');
    expect(assignmentsOverlap({ from: '2026-12-01', to: '2026-12-20' }, { from: '2026-12-15', to: null })).toBe(true);
    expect(assignmentsOverlap({ from: '2026-12-01', to: '2026-12-10' }, { from: '2026-12-11', to: null })).toBe(false);
  });
  it('EQP-08, 09: a minimum is the larger of the two, in the rate\'s own unit; usage before the first band is counted apart', () => {
    const days = [1, 2, 3].map((d) => ({ day: `2026-12-0${d}`, work: 10, idle: 0 }));
    expect(hireCharge(days, [{ from: '2026-12-01', rate: 1000, idlePct: 0 }], { minimumUnits: 5, unit: 'hour' }).amount).toBe(30000);
    expect(hireCharge(days, [{ from: '2026-12-01', rate: 1000, idlePct: 0 }], { minimumUnits: 50, unit: 'hour' }).amount).toBe(50000);
    expect(hireCharge(days, [{ from: '2026-12-02', rate: 1000, idlePct: 0 }], { unit: 'hour' }).unrated).toBe(10);
  });
});

describe('equipment: the operator daily check (E-07)', () => {
  const items = [{ id: 'brakes', text: 'Brakes', critical: true }, { id: 'lights', text: 'Lights', critical: false }, { id: 'horn', text: 'Horn', critical: false }];
  it('passes when every item is fine; a failed minor item is a defect; a failed critical item stops the machine', async () => {
    const { inspectionResult } = await import('../src/equipment');
    expect(inspectionResult(items, items.map((i) => ({ itemId: i.id, ok: true }))).result).toBe('pass');
    expect(inspectionResult(items, [{ itemId: 'brakes', ok: true }, { itemId: 'lights', ok: false, note: 'left lamp out' }, { itemId: 'horn', ok: true }]).result).toBe('defect');
    expect(inspectionResult(items, [{ itemId: 'brakes', ok: false, note: 'soft pedal' }, { itemId: 'lights', ok: true }, { itemId: 'horn', ok: true }]).result).toBe('critical');
  });
  it('every item answered, a failed one says why, no item of another list', async () => {
    const { inspectionResult } = await import('../src/equipment');
    const r = inspectionResult(items, [{ itemId: 'brakes', ok: false }, { itemId: 'tyres', ok: true }]);
    expect(r.missing).toEqual(['lights', 'horn']); expect(r.noteMissing).toEqual(['brakes']); expect(r.unknown).toEqual(['tyres']);
  });
});

describe('equipment: fuel, fill to fill (E-10)', () => {
  it('rates each fill by the hours since the previous; flags one above the norm', async () => {
    const { fuelRates } = await import('../src/equipment');
    const r = fuelRates([{ day: '2026-12-01', litres: 150, meter: 1000 }, { day: '2026-12-03', litres: 160, meter: 1010 }, { day: '2026-12-05', litres: 300, meter: 1020 }], 18);
    expect(r.map((x) => x.rate)).toEqual([null, 16, 30]);
    expect(r.map((x) => x.anomaly)).toEqual([false, false, true]);
    expect(fuelRates([{ day: '2026-12-01', litres: 100, meter: 50 }, { day: '2026-12-02', litres: 80, meter: 60 }], null).at(-1)!.anomaly).toBe(false);
  });
});

describe('equipment: fuel audit FUEL-01..03', () => {
  it('a replaced meter starts a new segment; a late fill fits by day; partial fills add to the next full one', async () => {
    const { fuelRates, fuelFits, meterSegment } = await import('../src/equipment');
    expect(meterSegment(['2026-12-04'], '2026-12-03')).toBe(0); expect(meterSegment(['2026-12-04'], '2026-12-05')).toBe(1);
    const fills = [{ day: '2026-12-01', litres: 100, meter: 5290, segment: 0 }, { day: '2026-12-05', litres: 90, meter: 12, segment: 1 }];
    expect(fuelFits(fills, { day: '2026-12-06', litres: 50, meter: 20, segment: 1 })).toBe(true);
    expect(fuelFits([{ day: '2026-12-07', litres: 80, meter: 120 }], { day: '2026-12-05', litres: 60, meter: 100 })).toBe(true);
    expect(fuelFits([{ day: '2026-12-07', litres: 80, meter: 120 }], { day: '2026-12-05', litres: 60, meter: 130 })).toBe(false);
    const r = fuelRates([{ day: '2026-12-01', litres: 150, meter: 1000 }, { day: '2026-12-02', litres: 60, meter: 1004, full: false }, { day: '2026-12-03', litres: 100, meter: 1010 }], 18);
    expect(r.map((x) => x.rate)).toEqual([null, null, 16]);
    expect(r.every((x) => !x.anomaly)).toBe(true);
  });
});

describe('equipment: kinds no safety permission covers (AUD #32, gas detectors)', () => {
  const certs = [{ kind: 'Calibration', validUntil: '2027-01-05' }, { kind: 'Inspection', validUntil: '2027-06-01' }];
  it('an expired calibration blocks even under a permission when the company lists it; others stay coverable', () => {
    expect(assignBlocked(certs, '2027-01-06', true)).toBe(false);
    expect(assignBlocked(certs, '2027-01-06', true, ['calibration'])).toBe(true); /* any case */
    expect(assignBlocked(certs, '2027-01-06', true, [' CALIBRATION '])).toBe(true); /* the listed spelling, trimmed, any case */
    expect(assignBlocked(certs, '2027-01-06', false, ['calibration'])).toBe(true);
    expect(assignBlocked(certs, '2027-01-04', true, ['calibration'])).toBe(false); /* still valid */
    expect(assignBlocked(certs, '2027-01-06', true, ['inspection'])).toBe(false); /* the listed kind is valid */
    expect(assignBlocked(certs, '2027-06-02', true, ['inspection'])).toBe(true);
  });
  it('only a renewed certificate restores it (the latest of the kind decides)', () => {
    const renewed = [...certs, { kind: 'calibration', validUntil: '2027-07-05' }];
    expect(assignBlocked(renewed, '2027-01-06', false, ['Calibration'])).toBe(false);
  });
});
