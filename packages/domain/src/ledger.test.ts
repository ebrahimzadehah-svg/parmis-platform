import { describe, expect, it } from 'vitest';
import { checkChart, checkVoucher, checkVoucherStep, closingLines, fiscalPeriods, kindOf, levelOf, natureOf, parentOf, postable, reverseLines, statements, trialBalance, type Account, type PostedLine } from './ledger';
import { IR_CHART } from './finance-chart-ir';
import { dn2iso, j2dn, jMonthLen } from './legacy/dates.js';

const accounts = new Map<string, Account>(IR_CHART.map(([code, name]) => [code, { code, name, active: true }]));
accounts.set('111001', { code: '111001', name: 'Bank', active: true, details: ['optional', 'optional', 'none', 'none'] });
accounts.set('211001', { code: '211001', name: 'Payables', active: true, details: ['required', 'optional', 'optional', 'optional'] });
const ctx = { accounts, standard: 'ir' as const, bookCurrency: 'IRR', decimals: 0 };

describe('chart of accounts', () => {
  it('the Iranian chart of the earlier version is a valid tree', () => {
    expect(checkChart(IR_CHART.map(([code]) => ({ code })), 'ir')).toEqual([]);
    expect(IR_CHART.length).toBeGreaterThan(300);
  });
  it('levels, parents, nature and kind by code', () => {
    expect(levelOf('111001', 'ir')).toBe(3);
    expect(parentOf('111001', 'ir')).toBe('1110');
    expect(postable('1110', 'ir')).toBe(false);
    expect(natureOf('211001', 'ir')).toBe('credit');
    expect(kindOf('511101', 'ir')).toBe('result');
    expect(kindOf('911201', 'ir')).toBe('memo');
    expect(levelOf('401000', 'fr')).toBe(3);
    expect(natureOf('607000', 'fr')).toBe('debit');
    expect(checkChart([{ code: '11' }, { code: '111001' }], 'ir')).toEqual([{ code: '111001', issue: 'parent' }]);
  });
  it('twelve Persian periods for 1405', () => {
    const p = fiscalPeriods(1405, 'persian', { j2iso: (y, m, d) => dn2iso(j2dn(y, m, d)), jMonthLen });
    expect(p[0]).toEqual({ no: 1, from: '2026-03-21', to: '2026-04-20' });
    expect(p[11]!.to).toBe('2027-03-20');
    expect(fiscalPeriods(2026, 'gregorian', { j2iso: () => '', jMonthLen: () => 0 })[1]).toEqual({ no: 2, from: '2026-02-01', to: '2026-02-28' });
  });
});

describe('vouchers', () => {
  it('balances exactly, on postable active accounts, with the details each account asks', () => {
    const ok = checkVoucher([{ account: '511101', details: [], debit: '1000000', credit: '0' }, { account: '211001', details: ['p:1'], debit: '0', credit: '1000000' }], ctx);
    expect(ok).toMatchObject({ balanced: true, lines: [], enough: true, debit: '1000000' });
    const bad = checkVoucher([{ account: '5111', details: [], debit: '1000000.5', credit: '0' }, { account: '211001', details: [], debit: '0', credit: '1000000' }], ctx);
    expect(bad.balanced).toBe(false);
    expect(bad.lines.map((x) => x.issue)).toEqual(['not-postable', 'precision', 'detail-required']);
  });
  it('A-09: a hand-keyed line on an account kept in a foreign currency is in that currency', () => {
    const acc = new Map(accounts); acc.set('111002', { code: '111002', name: 'USD bank', active: true, currency: 'USD' });
    const c = { ...ctx, accounts: acc, currencies: true };
    const other = { account: '211001', details: ['x'], debit: '0', credit: '1000000' };
    expect(checkVoucher([{ account: '111002', details: [], debit: '1000000', credit: '0' }, other], c).lines.map((x) => x.issue)).toEqual(['currency']);
    expect(checkVoucher([{ account: '111002', details: [], debit: '1000000', credit: '0', currency: 'EUR', fxAmount: '1', rate: '1000000' }, other], c).lines.map((x) => x.issue)).toEqual(['currency']);
    expect(checkVoucher([{ account: '111002', details: [], debit: '1000000', credit: '0', currency: 'USD', fxAmount: '1', rate: '1000000' }, other], c).lines).toEqual([]);
    /* a system voucher (the revaluation's book-only adjustment) is not asked */
    expect(checkVoucher([{ account: '111002', details: [], debit: '1000000', credit: '0' }, other], { ...ctx, accounts: acc }).lines).toEqual([]);
  });
  it('a foreign-currency line keeps its amount and the rate of its date', () => {
    const l = { account: '111001', details: [], debit: '1300000000', credit: '0', currency: 'EUR', fxAmount: '1000', rate: '1300000' };
    expect(checkVoucher([l, { account: '211001', details: ['x'], debit: '0', credit: '1300000000' }], ctx).lines).toEqual([]);
    expect(checkVoucher([{ ...l, rate: null }, { account: '211001', details: ['x'], debit: '0', credit: '1300000000' }], ctx).lines.map((x) => x.issue)).toEqual(['rate']);
    expect(checkVoucher([{ ...l, debit: '1200000000' }, { account: '211001', details: ['x'], debit: '0', credit: '1200000000' }], ctx).lines.map((x) => x.issue)).toEqual(['fx-amount']);
  });
  it('is posted by someone other than its author, in an open period; a posted voucher is reversed, never voided', () => {
    const f = { state: 'checked' as const, author: true, post: true, write: true, independent: true, periodOpen: true, valid: true, system: false };
    expect(checkVoucherStep('post', f)).toBe('self-posting');
    expect(checkVoucherStep('post', { ...f, author: false })).toBeNull();
    expect(checkVoucherStep('post', { ...f, author: false, periodOpen: false })).toBe('period');
    expect(checkVoucherStep('void', { ...f, state: 'posted' })).toBe('state');
    expect(checkVoucherStep('reverse', { ...f, state: 'posted' })).toBeNull();
    expect(reverseLines([{ account: 'a', details: [], debit: '5', credit: '0' }])[0]).toMatchObject({ debit: '0', credit: '5' });
  });
});

describe('balances and statements', () => {
  const L: PostedLine[] = [
    { account: '111001', date: '2026-03-25', debit: '5000000', credit: '0' }, { account: '311001', date: '2026-03-25', debit: '0', credit: '5000000' },
    { account: '511101', date: '2026-04-10', debit: '1200000', credit: '0' }, { account: '211001', date: '2026-04-10', debit: '0', credit: '1200000' },
    { account: '111001', date: '2026-05-02', debit: '3000000', credit: '0' }, { account: '411001', date: '2026-05-02', debit: '0', credit: '3000000' },
  ];
  it('trial balance: opening, turnover and closing at every level; debits equal credits', () => {
    const tb = trialBalance(L, 'ir', '2026-04-01', '2026-05-31', { decimals: 0 });
    const bank = tb.find((r) => r.account === '111001')!;
    expect(bank).toMatchObject({ openingDebit: '5000000', debit: '3000000', closingDebit: '8000000' });
    expect(tb.find((r) => r.account === '11')!.closingDebit).toBe('8000000');
    const leaves = tb.filter((r) => r.level === 3);
    const sum = (k: 'closingDebit' | 'closingCredit') => leaves.reduce((n, r) => n + Number(r[k]), 0);
    expect(sum('closingDebit')).toBe(sum('closingCredit'));
  });
  it('the balance sheet balances with the result of the year', () => {
    const s = statements(L, 'ir', '2026-03-21', '2026-06-01', 0);
    expect(s).toMatchObject({ income: '3000000', expense: '1200000', result: '1800000', assets: '8000000', liabilitiesAndEquity: '8000000', balanced: true });
  });
  it('A-12: a French balance sheet does not net customers against suppliers, nor an overdraft against cash', () => {
    const F: PostedLine[] = [
      { account: '411000', date: '2026-02-01', debit: '500', credit: '0' }, { account: '101000', date: '2026-02-01', debit: '0', credit: '500' },
      { account: '601000', date: '2026-02-02', debit: '400', credit: '0' }, { account: '401000', date: '2026-02-02', debit: '0', credit: '400' },
      { account: '531000', date: '2026-02-03', debit: '300', credit: '0' }, { account: '101000', date: '2026-02-03', debit: '0', credit: '300' },
      { account: '601000', date: '2026-02-04', debit: '200', credit: '0' }, { account: '512000', date: '2026-02-04', debit: '0', credit: '200' },
    ];
    const s = statements(F, 'fr', '2026-01-01', '2026-12-31', 0);
    expect(s).toMatchObject({ assets: '800', liabilitiesAndEquity: '800', balanced: true });
  });
  it('the closing voucher brings every result account to zero against retained earnings', () => {
    const c = closingLines([{ account: '411001', balance: '-3000000' }, { account: '511101', balance: '1200000' }, { account: '111001', balance: '8000000' }], 'ir', '311301');
    expect(c).toEqual([
      { account: '411001', details: [], debit: '3000000', credit: '0', description: null },
      { account: '511101', details: [], debit: '0', credit: '1200000', description: null },
      { account: '311301', details: [], debit: '0', credit: '1800000', description: null },
    ]);
  });
});

import { FR_CHART } from './finance-chart-fr';
describe('the French starting chart', () => {
  it('is a valid tree of classes, accounts and sub-accounts', () => {
    expect(checkChart(FR_CHART.map(([code]) => ({ code })), 'fr')).toEqual([]);
  });
});
