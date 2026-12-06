import { describe, expect, it } from 'vitest';
import { currentPortion, instalmentLines, loanAccounts, loanOpenLines, loanSchedule, scheduleIssue, type LoanScheduleInput } from '../src';

const base: LoanScheduleInput = { principal: '1000000', ratePct: '18', count: 12, everyMonths: 1, firstDue: '2026-04-20', method: 'annuity', decimals: 0, calendar: 'gregorian' };
const sum = (xs: readonly object[], k: string) => xs.reduce((a: number, x) => a + Number((x as Record<string, unknown>)[k]), 0);

describe('loan schedule (TR-22)', () => {
  it('annuity: equal instalments of the bank formula, interest on the balance, the principals add up exactly', () => {
    const s = loanSchedule(base);
    expect(s).toHaveLength(12);
    expect(s[0]).toMatchObject({ seq: 1, dueOn: '2026-04-20', interest: '15000', total: '91680', principal: '76680' });
    for (const x of s.slice(0, 11)) expect(x.total).toBe('91680');
    expect(sum(s, 'principal')).toBe(1000000);
    expect(s[11]!.balance).toBe('0');
    expect(Math.abs(Number(s[11]!.total) - 91680)).toBeLessThanOrEqual(12);
  });
  it('equal-principal: the same principal, decreasing instalments; flat: interest on the whole principal spread evenly', () => {
    const e = loanSchedule({ ...base, method: 'equal-principal' });
    expect(e[0]).toMatchObject({ principal: '83333', interest: '15000' });
    expect(Number(e[1]!.total)).toBeLessThan(Number(e[0]!.total));
    expect(sum(e, 'principal')).toBe(1000000);
    const f = loanSchedule({ ...base, method: 'flat' });
    expect(sum(f, 'interest')).toBe(180000);
    expect(f[0]!.interest).toBe('15000');
    expect(sum(f, 'principal')).toBe(1000000);
  });
  it('no rate: the principal split evenly, no interest; every 3 months; the Persian calendar keeps the day, or the month end', () => {
    const z = loanSchedule({ ...base, ratePct: '0', count: 3 });
    expect(z.map((x) => [x.principal, x.interest])).toEqual([['333333', '0'], ['333333', '0'], ['333334', '0']]);
    const q = loanSchedule({ ...base, everyMonths: 3, count: 3 });
    expect(q.map((x) => x.dueOn)).toEqual(['2026-04-20', '2026-07-20', '2026-10-20']);
    /* 31 Shahrivar 1405 (2026-09-22): Mehr has 30 days, so its 30th; then 31 Farvardin… */
    const p = loanSchedule({ ...base, calendar: 'persian', firstDue: '2026-09-22', count: 2 });
    expect(p.map((x) => x.dueOn)).toEqual(['2026-09-22', '2026-10-22']);
  });
  it('refuses a zero principal, a rate above 100, no instalment, a step of 13 months, a bad date', () => {
    expect(scheduleIssue(base)).toBeNull();
    expect(scheduleIssue({ ...base, principal: '0' })).toBe('principal');
    expect(scheduleIssue({ ...base, principal: '1.5' })).toBe('principal');
    expect(scheduleIssue({ ...base, ratePct: '101' })).toBe('rate');
    expect(scheduleIssue({ ...base, count: 0 })).toBe('count');
    expect(scheduleIssue({ ...base, everyMonths: 13 })).toBe('every');
    expect(scheduleIssue({ ...base, firstDue: '2026-02-30' })).toBe('date');
  });
  it('the current portion: the principal due within twelve months', () => {
    const s = loanSchedule({ ...base, count: 24 });
    expect(Number(currentPortion(s, '2026-04-01'))).toBe(sum(s.slice(0, 12), 'principal'));
  });
});

describe('loan vouchers (TR-25)', () => {
  const acc = { loan: { account: '221101', details: ['L-1'] }, interest: { account: '621001', details: [] }, penalty: { account: '621003', details: [] }, bank: { account: '111001', details: ['B01'] } };
  it('borrowed: the bank takes the loan; an instalment pays principal, interest and penalty out of the bank', () => {
    expect(loanOpenLines('borrowed', '1000000', acc.loan, acc.bank, null).map((l) => [l.account, l.debit, l.credit])).toEqual([['111001', '1000000', '0'], ['221101', '0', '1000000']]);
    const r = instalmentLines('borrowed', { principal: '76680', interest: '15000', penalty: '2000' }, acc, null);
    if ('issue' in r) throw new Error(r.issue);
    expect(r.total).toBe('93680');
    expect(r.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['221101', '76680', '0'], ['621001', '15000', '0'], ['621003', '2000', '0'], ['111001', '0', '93680']]);
  });
  it('lent: the bank pays the loan out; a collection comes into the bank; no penalty, no penalty line', () => {
    expect(loanOpenLines('lent', '500', acc.loan, acc.bank, null).map((l) => l.account)).toEqual(['221101', '111001']);
    const r = instalmentLines('lent', { principal: '100', interest: '5', penalty: '0' }, acc, null);
    expect('lines' in r && r.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['111001', '105', '0'], ['221101', '0', '100'], ['621001', '0', '5']]);
    expect(instalmentLines('lent', { principal: '0', interest: '0', penalty: '0' }, acc, null)).toEqual({ issue: 'amount' });
    expect(instalmentLines('lent', { principal: '-1', interest: '5', penalty: '0' }, acc, null)).toEqual({ issue: 'amount' });
  });
  it('the default accounts: Iranian bank loans 221101, staff loans 111302; France borrows on 164000 and picks the receivable', () => {
    expect(loanAccounts('borrowed', 'bank', 'ir')).toEqual({ principal: '221101', interest: '621001', penalty: '621003' });
    expect(loanAccounts('lent', 'employee', 'ir').principal).toBe('111302');
    expect(loanAccounts('lent', 'employee', 'fr').principal).toBeNull();
  });
});
