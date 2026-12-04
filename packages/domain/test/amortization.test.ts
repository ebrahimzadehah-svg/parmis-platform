import { describe, expect, it } from 'vitest';
import { amortizationLines, amortizationPlan } from '../src/amortization';

describe('amortization (ADR-069)', () => {
  it('equal parts; the last takes the remainder; the parts add up to the total exactly', () => {
    expect(amortizationPlan('12000000', 12, 0)).toEqual(Array(12).fill('1000000'));
    const p = amortizationPlan('1000', 3, 0);
    expect(p).toEqual(['333', '333', '334']);
    const e = amortizationPlan('100.00', 3, 2);
    expect(e).toEqual(['33.33', '33.33', '33.34']);
    expect(amortizationPlan('10', 0, 0)).toEqual([]);
  });
  it('an expense debits the expense and credits the prepayment; an income the other way', () => {
    const bal = { account: '111504', details: [] }; const res = { account: '611109', details: ['P-A'] };
    expect(amortizationLines('expense', '1000', bal, res, null).map((l) => [l.account, l.debit, l.credit, l.details[0]])).toEqual([['611109', '1000', '0', 'P-A'], ['111504', '0', '1000', null]]);
    expect(amortizationLines('income', '1000', { account: '211209', details: [] }, { account: '411003', details: [] }, null).map((l) => [l.account, l.debit, l.credit])).toEqual([['211209', '1000', '0'], ['411003', '0', '1000']]);
  });
});
