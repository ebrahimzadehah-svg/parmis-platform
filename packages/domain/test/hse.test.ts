import { describe, expect, it } from 'vitest';
import { checkIncident, hoursByDay, hseStats, incidentCategory, isLti, isRecordable, needsInvestigation, type StatIncident } from '../src/hse';

const lead = { toolbox: 0, toolboxPeople: 0, inspections: 0, trainingHours: 0 };
const inc = (x: Partial<StatIncident> & { occurredOn: string }): StatIncident => ({ id: x.occurredOn, kind: 'injury', potential: 'medium', status: 'reported', ...x });

describe('classification (OSHA 1904.7)', () => {
  it('first aid is not recordable; medical, restricted, lost time and death are; lost time and death are LTI', () => {
    expect(isRecordable('first-aid')).toBe(false);
    expect(['medical', 'restricted', 'lost-time', 'fatality'].every((c) => isRecordable(c as never))).toBe(true);
    expect(isLti('restricted')).toBe(false);
    expect(isLti('lost-time') && isLti('fatality')).toBe(true);
  });
  it('a high-potential near miss is investigated; a first-aid case is not', () => {
    expect(needsInvestigation({ kind: 'near-miss', potential: 'high' })).toBe(true);
    expect(needsInvestigation({ kind: 'injury', potential: 'low', injuryClass: 'first-aid' })).toBe(false);
  });
});

describe('categories by what happened', () => {
  it('1 death or permanent harm, 2 lost time, 3 restricted or medical, 4 first aid, 5 assets or environment only, 6 near miss', () => {
    expect(incidentCategory({ kind: 'injury', injuryClass: 'fatality' })).toBe(1);
    expect(incidentCategory({ kind: 'injury', injuryClass: 'restricted', permanent: true })).toBe(1);
    expect(incidentCategory({ kind: 'injury', injuryClass: 'lost-time' })).toBe(2);
    expect(incidentCategory({ kind: 'injury', injuryClass: 'medical' })).toBe(3);
    expect(incidentCategory({ kind: 'injury', injuryClass: 'first-aid' })).toBe(4);
    expect([incidentCategory({ kind: 'property' }), incidentCategory({ kind: 'environment' }), incidentCategory({ kind: 'near-miss' })]).toEqual([5, 5, 6]);
  });
  it('a permanent harm is investigated even after first aid; it belongs to injuries only', () => {
    expect(needsInvestigation({ kind: 'injury', potential: 'low', injuryClass: 'first-aid', permanent: true })).toBe(true);
    expect(checkIncident({ kind: 'property', occurredOn: '2026-11-20', potential: 'low', title: 'Crane hit', permanent: true }, '2026-11-27').map((i) => i.code)).toContain('class');
  });
});

describe('incident checks', () => {
  const ok = { kind: 'injury' as const, occurredOn: '2026-11-20', potential: 'medium' as const, title: 'Cut hand', injuryClass: 'lost-time' as const, daysAway: 3, person: 'A. B.' };
  it('accepts a complete injury', () => expect(checkIncident(ok, '2026-11-27')).toEqual([]));
  it('refuses a future day, missing person and class, days beyond 180 and days that do not fit the class', () => {
    const codes = (x: object) => checkIncident({ ...ok, ...x }, '2026-11-27').map((i) => `${i.path}:${i.code}`);
    expect(codes({ occurredOn: '2026-11-28' })).toContain('occurredOn:future');
    expect(codes({ person: '', injuryClass: null })).toEqual(expect.arrayContaining(['person:required', 'injuryClass:required']));
    expect(codes({ daysAway: 181 })).toContain('daysAway:range');
    expect(codes({ injuryClass: 'medical' })).toContain('daysAway:days');
    expect(codes({ kind: 'near-miss' })).toContain('injuryClass:class');
  });
});

describe('man-hours of each day', () => {
  it('a manual figure replaces the reported hours of its days, spread evenly, never added (H-D4)', () => {
    const h = hoursByDay([{ date: '2026-11-01', hours: 100 }, { date: '2026-11-02', hours: 100 }, { date: '2026-11-03', hours: 100 }], [{ from: '2026-11-02', to: '2026-11-03', hours: 500 }]);
    expect([h.get('2026-11-01'), h.get('2026-11-02'), h.get('2026-11-03')]).toEqual([100, 250, 250]);
  });
});

describe('statistics of a period (legacy drHseData, corrected)', () => {
  const hours = new Map<string, number>([['2026-10-01', 100_000], ['2026-11-01', 100_000]]);
  const base = { from: '2026-11-01', to: '2026-11-30', hours, observations: [], actions: [], lead, today: '2026-11-27' };
  it('one injury with days on several reports is one LTI case (H-D1); TRIR counts recordable cases only (H-D2)', () => {
    const s = hseStats({ ...base, incidents: [inc({ occurredOn: '2026-11-05', injuryClass: 'lost-time', daysAway: 12 }), inc({ occurredOn: '2026-11-06', injuryClass: 'first-aid' }), inc({ occurredOn: '2026-11-07', kind: 'near-miss', potential: 'high' })] });
    expect([s.lti, s.recordable, s.firstAid, s.nearMisses, s.seriousNearMisses]).toEqual([1, 1, 1, 1, 1]);
    expect(s.ltifr).toBe(10);
    expect(s.trir).toBe(2);
    expect(s.severity).toBe(24);
    expect([s.byCategory[2], s.byCategory[4], s.byCategory[6], s.byCategory[1]]).toEqual([1, 1, 1, 0]);
  });
  it('days without LTI run to the end of the period, from the last LTI before it (H-D3)', () => {
    const s = hseStats({ ...base, incidents: [inc({ occurredOn: '2026-10-10', injuryClass: 'lost-time', daysAway: 2 })] });
    expect(s.lti).toBe(0);
    expect(s.lastLti).toBe('2026-10-10');
    expect(s.daysWithoutLti).toBe(51);
  });
  it('without any LTI, the days run from the first day worked; voided records never count', () => {
    const s = hseStats({ ...base, incidents: [inc({ occurredOn: '2026-11-05', injuryClass: 'fatality', status: 'void' })] });
    expect([s.lti, s.fatalities, s.lastLti, s.daysWithoutLti]).toEqual([0, 0, null, 60]);
  });
  it('the close rate of observations never passes 100%, positive ones aside; overdue actions are open past their date', () => {
    const s = hseStats({ ...base, incidents: [], observations: [
      { createdOn: '2026-11-02', kind: 'unsafe-act', status: 'closed' }, { createdOn: '2026-11-03', kind: 'unsafe-condition', status: 'open' }, { createdOn: '2026-11-04', kind: 'positive', status: 'closed' },
    ], actions: [{ dueOn: '2026-11-20', status: 'open' }, { dueOn: '2026-11-20', status: 'done' }, { dueOn: '2026-12-20', status: 'open' }, { dueOn: '2026-11-01', status: 'verified' }] });
    expect([s.unsafe, s.closedUnsafe, s.closeRate, s.positive]).toEqual([2, 1, 50, 1]);
    expect([s.openActions, s.overdueActions]).toEqual([3, 1]);
  });
});
