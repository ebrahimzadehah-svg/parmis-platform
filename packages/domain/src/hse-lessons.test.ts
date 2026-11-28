import { describe, expect, it } from 'vitest';
import { ackSummary, checkLessonStep, defaultAckDays, lessonTarget, normaliseTags, personalDataHints, sharesTag, type LessonFacts } from './hse-lessons';
import { followUpFor, mocBlocks } from './actions';

const F: LessonFacts = { state: 'draft', author: true, manage: false, hasAudience: true, anonymised: false, independent: true };

describe('lessons learned and safety alerts', () => {
  it('goes draft, review, published, withdrawn', () => {
    expect(checkLessonStep('submit', F)).toBeNull();
    expect(lessonTarget('submit')).toBe('review');
    expect(checkLessonStep('submit', { ...F, hasAudience: false })).toBe('audience');
    expect(checkLessonStep('publish', { ...F, state: 'review' })).toBe('not-allowed');
    expect(checkLessonStep('publish', { ...F, state: 'review', manage: true })).toBe('self-approval');
    expect(checkLessonStep('publish', { ...F, state: 'review', manage: true, author: false })).toBe('anonymise');
    expect(checkLessonStep('publish', { ...F, state: 'review', manage: true, author: false, anonymised: true })).toBeNull();
    expect(checkLessonStep('publish', { ...F, state: 'review', manage: true, independent: false, anonymised: true })).toBeNull();
    expect(checkLessonStep('return', { ...F, state: 'review', manage: true })).toBeNull();
    expect(checkLessonStep('withdraw', { ...F, state: 'review', manage: true })).toBe('state');
    expect(checkLessonStep('withdraw', { ...F, state: 'published', manage: true })).toBeNull();
    expect(lessonTarget('withdraw')).toBe('withdrawn');
  });
  it('gives an alert less time to be read than a lesson', () => {
    expect(defaultAckDays('alert', 'critical')).toBe(1);
    expect(defaultAckDays('lesson', 'routine')).toBe(14);
  });
  it('counts who read it, late and pending', () => {
    const s = ackSummary(['a', 'b', 'c', 'd'], [{ userId: 'a', at: '2026-11-02T10:00:00Z' }, { userId: 'b', at: '2026-11-05T10:00:00Z' }, { userId: 'x', at: '2026-11-01T10:00:00Z' }], '2026-11-03', '2026-11-06');
    expect(s).toEqual({ total: 4, acknowledged: 2, pending: 2, late: 1, rate: 50, overdue: true });
    expect(ackSummary([], [], null, '2026-11-06').rate).toBeNull();
  });
  it('points at e-mail addresses and phone numbers, not at dates', () => {
    expect(personalDataHints('Call Ali on +33 6 12 34 56 78 or ali@example.com')).toEqual(['email', 'phone']);
    expect(personalDataHints('On 2026-11-02 a pipe burst at 14:30')).toEqual([]);
  });
  it('compares tags without case', () => {
    expect(normaliseTags([' Hot work', 'hot work', ''])).toEqual(['hot work']);
    expect(sharesTag(['Scaffolding'], ['scaffolding ', 'lifting'])).toBe(true);
  });
});

describe('follow-up of action due dates', () => {
  const open = { state: 'assigned' as const, dueOn: '2026-11-20', effectivenessDue: null, hasCriteria: false };
  it('reminds, notices, then escalates every week', () => {
    expect(followUpFor(open, '2026-11-10', null)).toBeNull();
    expect(followUpFor(open, '2026-11-17', null)?.stage).toBe('soon');
    expect(followUpFor(open, '2026-11-18', 'soon:2026-11-20')).toBeNull();
    expect(followUpFor(open, '2026-11-20', 'soon:2026-11-20')?.stage).toBe('due');
    expect(followUpFor(open, '2026-11-22', 'due:2026-11-20')).toMatchObject({ stage: 'overdue', daysLate: 2 });
    expect(followUpFor(open, '2026-11-25', 'overdue:2026-11-20')).toBeNull();
    expect(followUpFor(open, '2026-11-27', 'overdue:2026-11-20')).toMatchObject({ stage: 'escalated', key: 'escalated:2026-11-20:0' });
    expect(followUpFor(open, '2026-12-03', 'escalated:2026-11-20:0')).toBeNull();
    expect(followUpFor(open, '2026-12-04', 'escalated:2026-11-20:0')?.key).toBe('escalated:2026-11-20:1');
  });
  it('starts again after more time is given', () => {
    expect(followUpFor({ ...open, dueOn: '2026-12-15' }, '2026-12-12', 'escalated:2026-11-20:1')?.key).toBe('soon:2026-12-15');
  });
  it('does not chase an implemented action, and follows the effectiveness review of a verified one', () => {
    expect(followUpFor({ ...open, state: 'implemented' }, '2026-12-30', null)).toBeNull();
    const v = { state: 'verified' as const, dueOn: '2026-11-20', effectivenessDue: '2027-01-10', hasCriteria: true };
    expect(followUpFor(v, '2027-01-08', null)?.stage).toBe('review-soon');
    expect(followUpFor(v, '2027-01-11', 'review-soon:2027-01-10')?.stage).toBe('review-due');
  });
  it('keeps an action that needs management of change from being implemented before its change record', () => {
    expect(mocBlocks({ mocRequired: true, mocReference: ' ' })).toBe(true);
    expect(mocBlocks({ mocRequired: true, mocReference: 'MOC-0042' })).toBe(false);
    expect(mocBlocks({ mocRequired: false, mocReference: null })).toBe(false);
  });
});

import { ackFollowUp } from './hse-lessons';
describe('follow-up of reading', () => {
  it('reminds on the date, then once more three days later', () => {
    expect(ackFollowUp('2026-11-10', '2026-11-09', null)).toBeNull();
    expect(ackFollowUp('2026-11-10', '2026-11-10', null)?.stage).toBe('due');
    expect(ackFollowUp('2026-11-10', '2026-11-11', 'due:2026-11-10')).toBeNull();
    expect(ackFollowUp('2026-11-10', '2026-11-13', 'due:2026-11-10')?.stage).toBe('late');
    expect(ackFollowUp('2026-11-10', '2026-11-20', 'late:2026-11-10')).toBeNull();
  });
});
