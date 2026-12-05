import { describe, expect, it } from 'vitest';
import { ballInCourt, changeSource, proposesChange, queryDue, queryIssues, queryOverdue, queryStats, queryTarget, type QueryFacts } from '../src/engineering-query';

describe('a technical query\'s steps (E-2b, ADR-089)', () => {
  it('draft → open → answered → closed; an insufficient answer reopens it; only a draft or an open query is voided', () => {
    expect(queryTarget('send', 'draft')).toBe('open');
    expect(queryTarget('answer', 'open')).toBe('answered');
    expect(queryTarget('answer', 'draft')).toBeNull();
    expect(queryTarget('close', 'answered')).toBe('closed');
    expect(queryTarget('close', 'open')).toBeNull();
    expect(queryTarget('reopen', 'answered')).toBe('open');
    expect(queryTarget('reopen', 'closed')).toBe('open');
    expect(queryTarget('void', 'open')).toBe('void');
    expect(queryTarget('void', 'answered')).toBeNull();
  });
  it('the ball is with the side asked while open, with the asker once answered, with nobody when closed', () => {
    expect(ballInCourt('outgoing', 'open')).toBe('them');
    expect(ballInCourt('outgoing', 'answered')).toBe('us');
    expect(ballInCourt('incoming', 'open')).toBe('us');
    expect(ballInCourt('incoming', 'answered')).toBe('them');
    expect(ballInCourt('internal', 'open')).toBe('us');
    expect(ballInCourt('internal', 'closed')).toBe('none');
    expect(ballInCourt('outgoing', 'draft')).toBe('none');
  });
  it('the answer is due when the asker needs it, else n days after it was raised (calendar or working)', () => {
    expect(queryDue('2026-03-02', '2026-03-04', 7, null)).toBe('2026-03-04');
    expect(queryDue('2026-03-02', null, 7, null)).toBe('2026-03-09');
    expect(queryDue('2026-03-02', null, 5, { timeZone: 'UTC', workDays: [1, 2, 3, 4, 5], hours: [{ start: '08:00', end: '17:00' }], holidays: [] })).toBe('2026-03-09');
  });
});

describe('what a query needs (E-2b)', () => {
  const Q = { direction: 'outgoing' as const, subject: 'Pipe rack height', question: 'Clearance at axis 4?', party: 'Client', packageId: null, requiredBy: null, raisedOn: '2026-03-02', scheduleImpact: 'none' as const, scheduleDays: null };
  it('subject, question and the other party; an internal query names no party', () => {
    expect(queryIssues(Q)).toEqual([]);
    expect(queryIssues({ ...Q, subject: ' ', question: '' })).toEqual(['subject', 'question']);
    expect(queryIssues({ ...Q, party: null })).toEqual(['party']);
    expect(queryIssues({ ...Q, direction: 'internal', party: null })).toEqual([]);
  });
  it('a vendor\'s query comes for its package; the required date is not before it is raised; a schedule impact has its days', () => {
    expect(queryIssues({ ...Q, direction: 'incoming', senderIsVendor: true })).toEqual(['package']);
    expect(queryIssues({ ...Q, direction: 'incoming', senderIsVendor: true, packageId: 'p1' })).toEqual([]);
    expect(queryIssues({ ...Q, requiredBy: '2026-03-01' })).toEqual(['required-by']);
    expect(queryIssues({ ...Q, scheduleImpact: 'yes' })).toEqual(['schedule-days']);
    expect(queryIssues({ ...Q, scheduleImpact: 'yes', scheduleDays: 4 })).toEqual([]);
    expect(queryIssues({ ...Q, scheduleImpact: 'tbd' })).toEqual([]);
  });
  it('a cost or schedule impact proposes a change, its source following who asked', () => {
    expect(proposesChange({ costImpact: 'yes', scheduleImpact: 'none' })).toBe(true);
    expect(proposesChange({ costImpact: 'tbd', scheduleImpact: 'none' })).toBe(false);
    expect(changeSource('outgoing')).toBe('employer');
    expect(changeSource('incoming')).toBe('contractor');
    expect(changeSource('internal')).toBe('design');
  });
});

describe('the register\'s figures (E-2b)', () => {
  const F = (x: Partial<QueryFacts>): QueryFacts => ({ direction: 'outgoing', state: 'open', raisedOn: '2026-03-01', dueOn: '2026-03-10', answeredOn: null, ...x });
  it('open, on us, on them, overdue and the mean days to an answer', () => {
    const qs = [F({}), F({ dueOn: '2026-03-05' }), F({ direction: 'internal' }), F({ state: 'answered', answeredOn: '2026-03-05' }), F({ state: 'closed', answeredOn: '2026-03-09' }), F({ state: 'void', dueOn: '2026-03-01' })];
    expect(queryStats(qs, '2026-03-08')).toEqual({ open: 4, onUs: 2, onThem: 2, overdue: 1, answerDays: 6 });
    expect(queryOverdue(F({ state: 'answered', dueOn: '2026-03-01' }), '2026-03-08')).toBe(false);
    expect(queryStats([], '2026-03-08').answerDays).toBeNull();
  });
});
