import { describe, expect, it } from 'vitest';
import { dayBefore, nettingIssue, nettingLines, posFee, posPick, posSettlementLines, posTotals, reversalLines } from '../src';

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

describe('card settlement controls (F-9f, AUD-008 TR-03)', () => {
  it('the dialog totals are exact decimals, never floating point (POS-04)', () => {
    expect(posTotals(['9007199254740993', '1'], '0', null, null, 0)).toMatchObject({ gross: '9007199254740994', fee: '0', net: '9007199254740994', issue: null });
    expect(posTotals(['0.10', '0.20'], null, null, null, 2)).toMatchObject({ gross: '0.30', fee: '0.00', net: '0.30' });
    /* by rate: 1% of 100,000,000 capped at 400,000 */
    expect(posTotals(['60000000', '40000000'], null, '1', '400000', 0)).toMatchObject({ gross: '100000000', fee: '400000', net: '99600000' });
    expect(posTotals(['100'], '100', null, null, 0).issue).toBe('fee');
    expect(posTotals(['100'], '0.5', null, null, 0).issue).toBe('fee');
    expect(posTotals([], null, null, null, 0).issue).toBe('amount');
  });
  it('a cutoff picks the receipts on or before it; by default the day before the settlement (POS-03)', () => {
    const rs = [{ id: 'a', date: '2026-12-04' }, { id: 'b', date: '2026-12-05' }, { id: 'c', date: '2026-12-06' }];
    expect(dayBefore('2026-12-06')).toBe('2026-12-05');
    expect(dayBefore('2027-03-01')).toBe('2027-02-28');
    expect(posPick(rs, dayBefore('2026-12-06')).map((r) => r.id)).toEqual(['a', 'b']);
    expect(posPick(rs, '2026-12-06').map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
  it('a reversal swaps every line: bank 98 and fee 2 against clearing 100 become clearing 100 against bank 98 and fee 2 (POS-06)', () => {
    const res = posSettlementLines({ gross: '100', fee: '2', clearing: { account: '111006', details: ['T01'] }, bank: { account: '111002', details: ['B1'] }, feeAccount: { account: '621002', details: [] } }, null);
    if ('issue' in res) throw new Error('issue');
    const back = reversalLines(res.lines);
    expect(back.map((l) => [l.account, l.details[0], l.debit, l.credit])).toEqual([['111002', 'B1', '0', '98'], ['621002', null, '0', '2'], ['111006', 'T01', '100', '0']]);
    expect(reversalLines(back)).toEqual(res.lines);
  });
});
