import { describe, expect, it } from 'vitest';
import { CODE_PRESETS } from '../src/engineering';
import { afterIntake, decisiveCode, intakeIssues, lateDays, originatorOf, packageStatus, resubmitDue, type VdrlLine } from '../src/engineering-vendor';

const pax = CODE_PRESETS.pax;

describe('the holding area (E-2a, ADR-089)', () => {
  it('a line enters the register only with a code in form, not used yet, with its file', () => {
    expect(intakeIssues({ code: '001', files: 1, knownDocument: true, usedCodes: [] })).toEqual([]);
    expect(intakeIssues({ code: '00a', files: 1, knownDocument: true, usedCodes: [] })).toEqual([]);
    expect(intakeIssues({ code: 'B-1', files: 1, knownDocument: true, usedCodes: [] })).toEqual(['format']);
    expect(intakeIssues({ code: 'A', files: 1, knownDocument: true, usedCodes: ['A'] })).toEqual(['duplicate']);
    expect(intakeIssues({ code: 'A', files: 0, knownDocument: true, usedCodes: [] })).toEqual(['no-file']);
  });
  it('a document new to the register needs its number and title; the same code twice on one transmittal is refused', () => {
    expect(intakeIssues({ code: 'A', files: 1, knownDocument: false, number: ' ', title: '', usedCodes: [] })).toEqual(['number', 'title']);
    expect(intakeIssues({ code: 'A', files: 1, knownDocument: false, number: 'V-1', title: 'Pump GA', usedCodes: [] })).toEqual([]);
    expect(intakeIssues({ code: 'a', files: 1, knownDocument: true, usedCodes: [] }, [{ key: 'd1', code: 'A' }], 'd1')).toEqual(['twice']);
    expect(intakeIssues({ code: 'a', files: 1, knownDocument: true, usedCodes: [] }, [{ key: 'd2', code: 'A' }], 'd1')).toEqual([]);
  });
  it('a vendor\'s or subcontractor\'s document goes to our review; the client\'s, or one for information, is received as it is', () => {
    expect(afterIntake('vendor', 'IFA')).toBe('review');
    expect(afterIntake('subcontractor', 'IFC')).toBe('review');
    expect(afterIntake('vendor', 'IFI')).toBe('received');
    expect(afterIntake('client', 'IFC')).toBe('received');
    expect(afterIntake('consultant', 'IFA')).toBe('received');
    expect(originatorOf('consultant')).toBe('client');
    expect(originatorOf('vendor')).toBe('vendor');
  });
});

describe('our answer to the vendor (E-2a)', () => {
  it('the client\'s code decides when there is one, else ours', () => {
    expect(decisiveCode(null, '2')).toBe('2');
    expect(decisiveCode('1', '3')).toBe('1');
    expect(decisiveCode(null, null)).toBeNull();
  });
  it('a resubmission is due only for a code that asks for one, in calendar or working days', () => {
    expect(resubmitDue('3', pax, '2026-03-02', 10, null)).toBe('2026-03-12');
    expect(resubmitDue('1', pax, '2026-03-02', 10, null)).toBeNull();
    expect(resubmitDue('3', pax, '2026-03-02', null, null)).toBeNull();
    /* Monday 2 March 2026, five working days Monday to Friday: Monday 9 March */
    expect(resubmitDue('4', pax, '2026-03-02', 5, { timeZone: 'UTC', workDays: [1, 2, 3, 4, 5], hours: [{ start: '08:00', end: '17:00' }], holidays: [] })).toBe('2026-03-09');
  });
});

describe('a package\'s lateness (E-2a)', () => {
  const L = (x: Partial<VdrlLine>): VdrlLine => ({ plannedOn: null, firstReceivedOn: null, cancelled: false, holding: false, inReview: false, resubmitDueOn: null, resubmitted: false, ...x });
  it('late days: received after the expected date, or still missing after it', () => {
    expect(lateDays(L({ plannedOn: '2026-03-01' }), '2026-03-11')).toBe(10);
    expect(lateDays(L({ plannedOn: '2026-03-01', firstReceivedOn: '2026-03-04' }), '2026-03-30')).toBe(3);
    expect(lateDays(L({ plannedOn: '2026-03-01', firstReceivedOn: '2026-02-20' }), '2026-03-30')).toBe(0);
    expect(lateDays(L({ plannedOn: '2026-03-20' }), '2026-03-11')).toBe(0);
    expect(lateDays(L({ plannedOn: '2026-03-01', cancelled: true }), '2026-03-11')).toBe(0);
  });
  it('the package counts what is required, received, late, waiting and overdue; a cancelled document counts nowhere', () => {
    const s = packageStatus([
      L({ plannedOn: '2026-03-01' }),
      L({ plannedOn: '2026-03-01', firstReceivedOn: '2026-03-05', inReview: true }),
      L({ plannedOn: '2026-04-01', firstReceivedOn: '2026-03-05', holding: true }),
      L({ plannedOn: '2026-02-01', firstReceivedOn: '2026-02-01', resubmitDueOn: '2026-03-05' }),
      L({ plannedOn: '2026-02-01', firstReceivedOn: '2026-02-01', resubmitDueOn: '2026-03-05', resubmitted: true }),
      L({ plannedOn: '2026-01-01', cancelled: true }),
    ], '2026-03-10');
    expect(s).toEqual({ required: 5, received: 4, missingLate: 1, receivedLate: 1, holding: 1, inReview: 1, resubmitOverdue: 1 });
  });
});
