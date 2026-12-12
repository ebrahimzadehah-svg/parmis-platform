import { describe, expect, it } from 'vitest';
import { answerChange, receivedLater, sendDateIssues, sentLate } from '../src/engineering';

const A = (o: Partial<Parameters<typeof answerChange>[0]>) => answerChange({ existing: null, next: '1', deemed: false, documentCancelled: false, clientSigned: false, reason: null, ...o });

describe('internal audit E2-01..03 (DEF-130..132)', () => {
  it('DEF-130: an answer is given once; another code is a correction with a reason, never over the client\'s own signature', () => {
    expect(A({})).toBe('new');
    expect(A({ existing: '1', next: '1' })).toBe('same');
    expect(A({ existing: '4', next: '1' })).toBe('answer:reason');
    expect(A({ existing: '4', next: '1', reason: 'too short' })).toBe('answer:reason');
    expect(A({ existing: '4', next: '1', reason: 'Client letter CL-12 corrects its code' })).toBe('correct');
    expect(A({ existing: '4', next: '1', reason: 'Client letter CL-12 corrects its code', clientSigned: true })).toBe('answer:client-signed');
    /* the client's own same code again is no change, signed or not */
    expect(A({ existing: '4', next: '4', clientSigned: true })).toBe('same');
    expect(A({ deemed: true })).toBe('deemed:answered');
    expect(A({ documentCancelled: true, existing: '1', next: '1' })).toBe('answer:cancelled');
  });
  it('DEF-131: sent not later than today; due on or after sent; with deemed approval, never before the contract\'s delay', () => {
    const base = { sentOn: '2026-12-01', dueOn: '2026-12-15', today: '2026-12-11', contractualDue: '2026-12-15', deemedOn: true, lateReason: 'E-mailed earlier, registered late', lateEvidence: 1 };
    expect(sendDateIssues(base)).toEqual([]);
    expect(sendDateIssues({ ...base, sentOn: '2026-12-12', dueOn: '2026-12-26', contractualDue: '2026-12-26' })).toEqual(['sent-future']);
    expect(sendDateIssues({ ...base, dueOn: '2026-11-30' })).toEqual(['due-before-sent']);
    expect(sendDateIssues({ ...base, dueOn: '2026-12-01' })).toEqual(['due-before-contract']);
    expect(sendDateIssues({ ...base, dueOn: '2026-12-01', deemedOn: false })).toEqual([]);
    expect(sendDateIssues({ ...base, dueOn: '2026-12-20' })).toEqual([]);
    expect(sendDateIssues({ ...base, dueOn: null })).toEqual([]);
    expect(sendDateIssues({ ...base, sentOn: '2026-12-11', dueOn: '2026-12-25', contractualDue: '2026-12-25' })).toEqual([]);
  });
  it('DEF-131 recheck: registered late with deemed approval on needs a reason and the sending evidence', () => {
    const late = { sentOn: '2026-11-11', dueOn: null, today: '2026-12-11', contractualDue: '2026-11-25', deemedOn: true };
    expect(sendDateIssues(late)).toEqual(['sent-late:reason', 'sent-late:evidence']);
    expect(sendDateIssues({ ...late, lateReason: 'E-mailed on 11/11, registered late' })).toEqual(['sent-late:evidence']);
    expect(sendDateIssues({ ...late, lateEvidence: 1 })).toEqual(['sent-late:reason']);
    expect(sendDateIssues({ ...late, lateReason: 'E-mailed on 11/11, registered late', lateEvidence: 1 })).toEqual([]);
    /* deemed approval off: a late registration opens nothing, so nothing is asked */
    expect(sendDateIssues({ ...late, deemedOn: false })).toEqual([]);
    /* three days back is not late; four is */
    expect(sentLate('2026-12-08', '2026-12-11')).toBe(false);
    expect(sentLate('2026-12-07', '2026-12-11')).toBe(true);
  });
  it('DEF-132: the revision received later is the newer, whatever order they are accepted in', () => {
    const r01 = { receivedOn: '2026-05-01', createdAt: '2026-05-12 10:00:00' }; const r02 = { receivedOn: '2026-05-10', createdAt: '2026-05-11 10:00:00' };
    expect(receivedLater(r02, r01)).toBe(true);
    expect(receivedLater(r01, r02)).toBe(false);
    /* the same day: the one registered later */
    expect(receivedLater({ receivedOn: '2026-05-10', createdAt: '2026-05-10 12:00:00' }, { receivedOn: '2026-05-10', createdAt: '2026-05-10 09:00:00' })).toBe(true);
    /* an own revision has no day received: any received one is later */
    expect(receivedLater({ receivedOn: '2026-01-01', createdAt: 'a' }, { receivedOn: null, createdAt: 'z' })).toBe(true);
  });
});
