import { describe, expect, it } from 'vitest';
import { groupMatchIssue, reconcile, reconciliationGroups, statementBookingLines } from '../src/bank-reconciliation';

describe('bank reconciliation, many to many (F-9i, TR-15)', () => {
  it('a group needs one line of each side at least and the same total to the last decimal', () => {
    /* one bank deposit of three receipts */
    expect(groupMatchIssue(['1500.10'], ['1000', '400.05', '100.05'])).toBeNull();
    expect(groupMatchIssue(['1500.10'], ['1000', '400.05', '100.04'])).toBe('amounts');
    expect(groupMatchIssue([], ['1'])).toBe('sides');
    expect(groupMatchIssue(['1'], [])).toBe('sides');
    /* a payment split by the bank in two */
    expect(groupMatchIssue(['-300', '-200'], ['-500'])).toBeNull();
  });
  it('a statement line booked: a fee out debits the fee and credits the bank; interest in debits the bank', () => {
    const bank = { account: '111001', details: ['B01'] }; const fee = { account: '621002', details: [] };
    expect(statementBookingLines('-25000', bank, fee, 'fee')!.map((l) => [l.account, l.details[0], l.debit, l.credit])).toEqual([['621002', null, '25000', '0'], ['111001', 'B01', '0', '25000']]);
    expect(statementBookingLines('1200.5', bank, { account: '621109', details: [] }, null)!.map((l) => [l.account, l.debit, l.credit])).toEqual([['111001', '1200.5', '0'], ['621109', '0', '1200.5']]);
    expect(statementBookingLines('0', bank, fee, null)).toBeNull();
  });
  it('the reconciliation statement: deposits in transit, cheques not yet paid, what the bank has and the books do not; it adds up to the bank balance', () => {
    const openBook = [{ id: 'b1', date: '2026-06-30', amount: '500' }, { id: 'b2', date: '2026-06-29', amount: '-200' }, { id: 'b3', date: '2026-06-28', amount: '-50' }];
    const openStatement = [{ id: 's1', date: '2026-06-30', amount: '30' }, { id: 's2', date: '2026-06-30', amount: '-12' }];
    const g = reconciliationGroups(openBook, openStatement);
    expect([g.inTransit.total, g.outstanding.total, g.bankIn.total, g.bankOut.total]).toEqual(['500', '-250', '30', '-12']);
    expect(g.outstanding.items.map((x) => x.id)).toEqual(['b2', 'b3']);
    /* book 10,000: 10,000 − 500 + 250 + 30 − 12 = 9,768, the bank's balance */
    const { implied } = reconcile('10000', openBook, openStatement, null);
    expect(implied).toBe('9768');
    expect(Number('10000') - Number(g.inTransit.total) - Number(g.outstanding.total) + Number(g.bankIn.total) + Number(g.bankOut.total)).toBe(9768);
  });
});
