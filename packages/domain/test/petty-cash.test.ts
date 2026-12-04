import { describe, expect, it } from 'vitest';
import { claimIssues, claimTotal, claimVoucherLines, needsTopUp, reviewIssues, type ClaimLine } from '../src/petty-cash';

const L = (amount: string, extra: Partial<ClaimLine> = {}): ClaimLine => ({ date: '2026-05-10', description: 'Cement bags', amount, account: '511108', details: ['P-A'], receipt: 'R-12', ...extra });

describe('petty cash (ADR-067)', () => {
  it('lines: a positive amount in the book decimals, a description, an account, a date', () => {
    expect(claimIssues([L('1200000'), L('0'), L('10.5'), L('5', { description: ' ' }), L('5', { account: 'x' }), L('5', { date: '10/05' })], 0).map((x) => [x.index, x.issue]))
      .toEqual([[1, 'amount'], [2, 'amount'], [3, 'description'], [4, 'account'], [5, 'date']]);
  });
  it('the review decides every line; a rejected line needs its reason', () => {
    expect(reviewIssues([L('1', { decision: 'accepted' }), L('2', { decision: 'rejected', reason: 'No receipt' })])).toEqual([]);
    expect(reviewIssues([L('1'), L('2', { decision: 'rejected', reason: ' ' })]).map((x) => x.index)).toEqual([0, 1]);
  });
  it('the voucher: accepted expenses debited with their details and receipt, the fund credited with their total; balanced', () => {
    const lines = [L('1200000', { decision: 'accepted' }), L('300000', { decision: 'rejected', reason: 'Personal', description: 'Lunch' }), L('450000', { decision: 'accepted', account: '511101', description: 'Nails' })];
    const v = claimVoucherLines(lines, { account: '111005', details: ['T01'] }, 'Claim 3');
    expect(v.map((l) => [l.account, l.debit, l.credit, l.details[0]])).toEqual([['511108', '1200000', '0', 'P-A'], ['511101', '450000', '0', 'P-A'], ['111005', '0', '1650000', 'T01']]);
    expect(v[0]!.description).toBe('Cement bags · R-12');
    expect(claimTotal(lines)).toBe('1950000');
    expect(claimTotal(lines, 'accepted')).toBe('1650000');
    expect(claimVoucherLines([L('1', { decision: 'rejected', reason: 'x' })], { account: '111005', details: [] }, null)).toEqual([]);
  });
  it('a fund under a fifth of its ceiling asks to be topped up', () => {
    expect(needsTopUp('1999999', '10000000')).toBe(true);
    expect(needsTopUp('2000000', '10000000')).toBe(false);
    expect(needsTopUp('0', null)).toBe(false);
  });
});
