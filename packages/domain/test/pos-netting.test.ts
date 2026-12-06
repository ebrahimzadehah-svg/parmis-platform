import { describe, expect, it } from 'vitest';
import { nettingIssue, nettingLines, posFee, posSettlementLines } from '../src';

const sum = (ls: { debit: string; credit: string }[], k: 'debit' | 'credit') => ls.reduce((a, l) => a + Number(l[k]), 0);

describe('card terminals (TR-03)', () => {
  it('the fee: a rate in percent, rounded half-up, never above the cap; no rate, no fee', () => {
    expect(posFee('1000000', '0.5', null, 0)).toBe('5000');
    expect(posFee('333', '1.5', null, 0)).toBe('5');
    expect(posFee('333', '1.5', null, 2)).toBe('5.00');
    expect(posFee('100000000', '0.5', '200000', 0)).toBe('200000');
    expect(posFee('1000', null, null, 0)).toBe('0');
  });
  it('a settlement: bank takes the net, the fee is an expense, the clearing account is emptied by the gross', () => {
    const r = posSettlementLines({ gross: '1000000', fee: '5000', clearing: { account: '111006', details: ['T01'] }, bank: { account: '111001', details: ['B01'] }, feeAccount: { account: '621002', details: [] } }, null);
    if ('issue' in r) throw new Error(r.issue);
    expect(r.net).toBe('995000');
    expect(r.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['111001', '995000', '0'], ['621002', '5000', '0'], ['111006', '0', '1000000']]);
    expect(r.lines[2]!.details).toEqual(['T01', null, null, null]);
    expect(sum(r.lines, 'debit')).toBe(sum(r.lines, 'credit'));
  });
  it('no fee, no fee line; a fee as large as the gross or a zero gross is refused', () => {
    const base = { clearing: { account: '111006', details: [] }, bank: { account: '111001', details: [] }, feeAccount: { account: '621002', details: [] } };
    const r = posSettlementLines({ ...base, gross: '10', fee: '0' }, null);
    expect('lines' in r && r.lines.length).toBe(2);
    expect(posSettlementLines({ ...base, gross: '10', fee: '10' }, null)).toEqual({ issue: 'fee' });
    expect(posSettlementLines({ ...base, gross: '10', fee: '-1' }, null)).toEqual({ issue: 'fee' });
    expect(posSettlementLines({ ...base, gross: '0', fee: '0' }, null)).toEqual({ issue: 'amount' });
  });
});

describe('party netting (TR-17)', () => {
  const ok = { amount: '700', receivableOpen: '1000', payableOpen: '700', sales: [{ id: 's1', open: '400', amount: '400' }, { id: 's2', open: '600', amount: '300' }], purchases: [{ id: 'p1', open: '700', amount: '700' }] };
  it('many sales invoices against many purchase invoices, within the amount and each open amount', () => {
    expect(nettingIssue(ok)).toBeNull();
    expect(nettingIssue({ ...ok, sales: [], purchases: [] })).toBeNull();
  });
  it('never more than either side holds, nor an invoice its open amount, nor a side more than the amount', () => {
    expect(nettingIssue({ ...ok, amount: '0' })).toBe('amount');
    expect(nettingIssue({ ...ok, amount: '1001' })).toBe('over-receivable');
    expect(nettingIssue({ ...ok, amount: '701' })).toBe('over-payable');
    expect(nettingIssue({ ...ok, sales: [{ id: 's1', open: '400', amount: '401' }] })).toBe('over-invoice');
    expect(nettingIssue({ ...ok, sales: [{ id: 's1', open: '400', amount: '400' }, { id: 's2', open: '600', amount: '301' }] })).toBe('over-amount');
    expect(nettingIssue({ ...ok, purchases: [{ id: 'p1', open: '700', amount: '0' }] })).toBe('amount');
  });
  it('the payable is debited, the receivable credited, both under the party', () => {
    const l = nettingLines('700', { account: '111201', details: ['P07'] }, { account: '211001', details: ['P07'] }, 'net');
    expect(l.map((x) => [x.account, x.details[0], x.debit, x.credit])).toEqual([['211001', 'P07', '700', '0'], ['111201', 'P07', '0', '700']]);
  });
});
