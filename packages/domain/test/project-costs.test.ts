import { describe, expect, it } from 'vitest';
import { costCorrectionLines, costRuleFor, costSignature, costVoucherLines, projectDetailCode, type CostRule, type FedCost } from '../src/project-costs';

const rule = (projectId: string | null, costCode: string | null, debitAccount: string): CostRule => ({ projectId, costCode, debitAccount, advanceAccount: '113001', creditAccount: '211101', projectDetail: true });
const cost = (over: Partial<FedCost> = {}): FedCost => ({ id: 'c1', projectId: 'p1', projectCode: 'A1', date: '2026-11-10', amount: '1000', currency: 'IRR', costCode: '01', description: 'Cement', vendor: 'V', reference: 'R-1', advance: false, ...over });

describe('project costs into the books (ADR-070)', () => {
  it('the most specific rule wins: project and code, project, code, default', () => {
    const rules = [rule(null, null, 'D'), rule(null, '01', 'C'), rule('p1', null, 'P'), rule('p1', '01', 'PC'), rule('p2', '01', 'X')];
    expect(costRuleFor(rules, 'p1', '01')?.debitAccount).toBe('PC');
    expect(costRuleFor(rules, 'p1', '02')?.debitAccount).toBe('P');
    expect(costRuleFor(rules, 'p3', '01')?.debitAccount).toBe('C');
    expect(costRuleFor(rules, 'p3', null)?.debitAccount).toBe('D');
    expect(costRuleFor([rule(null, '01', 'C'), rule('p1', null, 'P')], 'p1', '01')?.debitAccount).toBe('P');
    expect(costRuleFor([rule('p2', null, 'X')], 'p1', null)).toBeNull();
  });
  it('a cost debits the expense with the project detail and credits the credit account; an advance debits the advance account', () => {
    const l = costVoucherLines(cost(), rule(null, null, '611101'), 0)!;
    expect(l.map((x) => [x.account, x.debit, x.credit, x.details[0]])).toEqual([['611101', '1000', '0', projectDetailCode('A1')], ['211101', '0', '1000', null]]);
    expect(costVoucherLines(cost({ advance: true }), rule(null, null, '611101'), 0)![0]!.account).toBe('113001');
    expect(costVoucherLines(cost({ advance: true }), { ...rule(null, null, '611101'), advanceAccount: null }, 0)).toBeNull();
    expect(costVoucherLines(cost({ amount: '10.5' }), rule(null, null, '611101'), 0)).toBeNull();
    const neg = costVoucherLines(cost({ amount: '-200' }), rule(null, null, '611101'), 0)!;
    expect(neg.map((x) => [x.debit, x.credit])).toEqual([['0', '200'], ['200', '0']]);
  });
  it('the correction is the netted difference; none when nothing changed', () => {
    const r = rule(null, null, '611101');
    const booked = costVoucherLines(cost(), r, 0)!;
    expect(costCorrectionLines(booked, booked, 0, null)).toEqual([]);
    const up = costCorrectionLines(booked, costVoucherLines(cost({ amount: '1500' }), r, 0)!, 0, null);
    expect(up.map((x) => [x.account, x.debit, x.credit])).toEqual([['611101', '500', '0'], ['211101', '0', '500']]);
    const gone = costCorrectionLines(booked, [], 0, null);
    expect(gone.map((x) => [x.account, x.debit, x.credit])).toEqual([['611101', '0', '1000'], ['211101', '1000', '0']]);
    const moved = costCorrectionLines(booked, costVoucherLines(cost(), rule(null, null, '611102'), 0)!, 0, null);
    expect(moved.map((x) => [x.account, x.debit, x.credit])).toEqual([['611101', '0', '1000'], ['611102', '1000', '0']]);
    expect(costSignature(cost())).not.toBe(costSignature(cost({ amount: '1000.01' })));
    expect(costSignature(cost())).toBe(costSignature(cost({ amount: '1000.00' })));
  });
});
