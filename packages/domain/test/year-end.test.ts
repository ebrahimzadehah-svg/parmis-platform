import { describe, expect, it } from 'vitest';
import { keyedBalances, yearEndPlan } from '../src/year-end';

const T = { result: 'R', closing: 'C', opening: 'O' };
const L = (account: string, debit: string, credit: string, d1: string | null = null) => ({ account, details: [d1, null, null, null], debit, credit });

describe('year end (ADR-071)', () => {
  /* Iranian chart: 1-3 balance, 4-8 result, 9 memo. Sales 1,000 on credit; cost 600 paid in cash on project P1 and 100 on P2 */
  const lines = [
    L('111001', '1000', '0'), L('411001', '0', '1000'),
    L('511101', '600', '0', 'P1'), L('511101', '100', '0', 'P2'), L('111001', '0', '700'),
    L('911001', '50', '0'), L('921001', '0', '50'),
  ];
  const plan = yearEndPlan(keyedBalances(lines), 'ir', '311001', 0, T);
  it('the result accounts close per account and details into the result account: profit 300', () => {
    expect(plan.result).toBe('300');
    expect(plan.resultLines.map((l) => [l.account, l.details[0], l.debit, l.credit])).toEqual([['411001', null, '1000', '0'], ['511101', 'P1', '0', '600'], ['511101', 'P2', '0', '100'], ['311001', null, '0', '300']]);
  });
  it('the closing voucher zeroes every balance and memo account, the result included; the opening is its mirror', () => {
    expect(plan.closingLines.map((l) => [l.account, l.debit, l.credit])).toEqual([['111001', '0', '300'], ['311001', '300', '0'], ['911001', '0', '50'], ['921001', '50', '0']]);
    expect(plan.openingLines.map((l) => [l.account, l.debit, l.credit, l.description])).toEqual([['111001', '300', '0', 'O'], ['311001', '0', '300', 'O'], ['911001', '50', '0', 'O'], ['921001', '0', '50', 'O']]);
    expect(plan.balanced).toBe(true);
  });
  it('after posting the result and closing vouchers every balance is zero', () => {
    const toPosted = (ls: typeof plan.resultLines) => ls.map((l) => ({ account: l.account, details: l.details, debit: l.debit, credit: l.credit }));
    expect(keyedBalances([...lines, ...toPosted(plan.resultLines), ...toPosted(plan.closingLines)])).toEqual([]);
  });
  it('a loss lands on the debit side; no result, no result line; an unbalanced book is told', () => {
    const loss = yearEndPlan(keyedBalances([L('511101', '400', '0'), L('111001', '0', '400')]), 'ir', '311001', 0, T);
    expect(loss.result).toBe('-400');
    expect(loss.resultLines.at(-1)).toMatchObject({ account: '311001', debit: '400', credit: '0' });
    expect(yearEndPlan(keyedBalances([L('111001', '10', '0'), L('211001', '0', '10')]), 'ir', '311001', 0, T).resultLines).toEqual([]);
    expect(yearEndPlan(keyedBalances([L('111001', '10', '0')]), 'ir', '311001', 0, T).balanced).toBe(false);
  });
});
