import { describe, expect, it } from 'vitest';
import { averageDue, chequeReport, chequeSeries, nextNumber } from '../src/cheque-ops';
import { chequeStepLines, chequeSteps, type ChequeAccounts } from '../src/treasury';

describe('many cheques at once (F-9h)', () => {
  it('a series: numbers keep their zeros, due dates a month apart (the month\'s last day when shorter), one amount each (TR-06)', () => {
    const r = chequeSeries({ firstNumber: '000998', count: 4, firstDue: '2026-01-31', everyMonths: 1, amount: '2500000' }, 0);
    if ('issue' in r) throw new Error(r.issue);
    expect(r.rows.map((x) => x.number)).toEqual(['000998', '000999', '001000', '001001']);
    expect(r.rows.map((x) => x.dueDate)).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(new Set(r.rows.map((x) => x.amount))).toEqual(new Set(['2500000']));
    expect(nextNumber('9', 1)).toBe('10');
  });
  it('a total split evenly, the last taking the rounding; every three months; what is refused', () => {
    const r = chequeSeries({ firstNumber: '100', count: 3, firstDue: '2026-05-15', everyMonths: 3, total: '1000000' }, 0);
    if ('issue' in r) throw new Error(r.issue);
    expect(r.rows.map((x) => [x.dueDate, x.amount])).toEqual([['2026-05-15', '333333'], ['2026-08-15', '333333'], ['2026-11-15', '333334']]);
    expect(chequeSeries({ firstNumber: '100', count: 2, firstDue: '2026-05-15', everyMonths: 1, total: '0.10' }, 2)).toMatchObject({ rows: [{ amount: '0.05' }, { amount: '0.05' }] });
    expect(chequeSeries({ firstNumber: 'A1', count: 2, firstDue: '2026-05-15', everyMonths: 1, amount: '1' }, 0)).toEqual({ issue: 'number' });
    expect(chequeSeries({ firstNumber: '1', count: 0, firstDue: '2026-05-15', everyMonths: 1, amount: '1' }, 0)).toEqual({ issue: 'count' });
    expect(chequeSeries({ firstNumber: '1', count: 121, firstDue: '2026-05-15', everyMonths: 1, amount: '1' }, 0)).toEqual({ issue: 'count' });
    expect(chequeSeries({ firstNumber: '1', count: 2, firstDue: '2026-05-15', everyMonths: 0, amount: '1' }, 0)).toEqual({ issue: 'months' });
    expect(chequeSeries({ firstNumber: '1', count: 2, firstDue: '2026-02-30', everyMonths: 1, amount: '1' }, 0)).toEqual({ issue: 'date' });
    expect(chequeSeries({ firstNumber: '1', count: 2, firstDue: '2026-13-01', everyMonths: 1, amount: '1' }, 0)).toEqual({ issue: 'date' });
    expect(chequeSeries({ firstNumber: '1', count: 2, firstDue: '2026-05-15', everyMonths: 1, amount: '1.5' }, 0)).toEqual({ issue: 'amount' });
    expect(chequeSeries({ firstNumber: '1', count: 3, firstDue: '2026-05-15', everyMonths: 1, total: '2' }, 0)).toEqual({ issue: 'amount' });
  });
  it('the average due date weighs each cheque by its amount (TR-16)', () => {
    /* 100 due on day 0 and 300 due on day 40: (0×100 + 40×300) / 400 = 30 days */
    expect(averageDue([{ dueDate: '2026-01-01', amount: '100' }, { dueDate: '2026-02-10', amount: '300' }])).toBe('2026-01-31');
    expect(averageDue([{ dueDate: '2026-03-01', amount: '5' }])).toBe('2026-03-01');
    /* 1.5 days rounds up to 2 */
    expect(averageDue([{ dueDate: '2026-01-01', amount: '1' }, { dueDate: '2026-01-04', amount: '1' }])).toBe('2026-01-03');
    expect(averageDue([])).toBeNull();
  });
  it('the report: in hand (with bounced), at the bank, payable; due on the day or not; cleared and returned left out (TR-20)', () => {
    const r = chequeReport([
      { direction: 'received', state: 'in-hand', dueDate: '2026-06-01', amount: '100' },
      { direction: 'received', state: 'bounced', dueDate: '2026-07-01', amount: '50' },
      { direction: 'received', state: 'in-collection', dueDate: '2026-06-10', amount: '70' },
      { direction: 'received', state: 'cleared', dueDate: '2026-05-01', amount: '999' },
      { direction: 'issued', state: 'issued', dueDate: '2026-06-15', amount: '40' },
      { direction: 'issued', state: 'returned', dueDate: '2026-06-15', amount: '999' },
    ], '2026-06-15', 0);
    expect(r.map((x) => [x.group, x.due.count, x.due.amount, x.notDue.count, x.notDue.amount, x.total.amount])).toEqual([
      ['in-hand', 1, '100', 1, '50', '150'], ['at-bank', 1, '70', 0, '0', '70'], ['payable', 1, '40', 0, '0', '40']]);
  });
  it('an issued cheque the payee gives back: the debt to the payee comes back (TR-13)', () => {
    const acc: ChequeAccounts = { receivable: { account: '111202', details: [] }, inCollection: { account: '111204', details: [] }, payable: { account: '211002', details: ['S-1'] } };
    expect(chequeSteps('issued')).toContain('return');
    const r = chequeStepLines('issued', 'return', { direction: 'issued', amount: '400', party: { account: '211001', details: ['S-1'] }, bank: null, endorsee: null }, acc, null);
    if ('issue' in r) throw new Error(r.issue);
    expect(r.to).toBe('returned');
    expect(r.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['211002', '400', '0'], ['211001', '0', '400']]);
  });
});

describe('a series in the Persian calendar (F-9m, audit AU-H1)', () => {
  /* the Gregorian date of a Persian day */
  const jIso = async (y: number, m: number, d: number) => { const L = await import('../src/legacy/dates.js') as unknown as { j2dn: (y: number, m: number, d: number) => number; dn2iso: (n: number) => string; dn2j: (n: number) => number[]; iso2dn: (s: string) => number }; return L.dn2iso(L.j2dn(y, m, d)); };
  const jOf = async (iso: string) => { const L = await import('../src/legacy/dates.js') as unknown as { dn2j: (n: number) => number[]; iso2dn: (s: string) => number }; return L.dn2j(L.iso2dn(iso)).slice(0, 3).join('/'); };
  it('10 Shahrivar every month stays on the 10th for a year', async () => {
    const r = chequeSeries({ firstNumber: '1', count: 12, firstDue: await jIso(1405, 6, 10), everyMonths: 1, amount: '1' }, 0, 'persian');
    if ('issue' in r) throw new Error(r.issue);
    const days = await Promise.all(r.rows.map((x) => jOf(x.dueDate)));
    expect(days).toEqual(['1405/6/10', '1405/7/10', '1405/8/10', '1405/9/10', '1405/10/10', '1405/11/10', '1405/12/10', '1406/1/10', '1406/2/10', '1406/3/10', '1406/4/10', '1406/5/10']);
  });
  it('31 Shahrivar falls on the last day of a shorter month and comes back to the 31st', async () => {
    const r = chequeSeries({ firstNumber: '1', count: 8, firstDue: await jIso(1405, 6, 31), everyMonths: 1, amount: '1' }, 0, 'persian');
    if ('issue' in r) throw new Error(r.issue);
    const days = await Promise.all(r.rows.map((x) => jOf(x.dueDate)));
    expect(days.slice(0, 2)).toEqual(['1405/6/31', '1405/7/30']);
    expect(days[7]).toBe('1406/1/31');
  });
});
