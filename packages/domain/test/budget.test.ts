import { describe, expect, it } from 'vitest';
import { budgetVsActual, spreadBudget } from '../src/budget';

const starts = ['2026-03-21', '2026-04-21', '2026-05-22', '2026-06-22', '2026-07-23', '2026-08-23', '2026-09-23', '2026-10-23', '2026-11-22', '2026-12-22', '2027-01-21', '2027-02-20'];
const A = (account: string, debit: string, credit: string, date: string, ...d: (string | null)[]) => ({ account, details: [d[0] ?? null, d[1] ?? null, null, null], debit, credit, date });
const P = new Set(['PRJ-A', 'PRJ-B']);

describe('budget against actual (ADR-076)', () => {
  it('a yearly amount is spread evenly, the last period taking the remainder', () => {
    expect(spreadBudget('1000', 12, 0)).toEqual([...Array(11).fill('83'), '87']);
  });
  const lines = [
    { account: '511101', project: 'PRJ-A', amounts: spreadBudget('12000000', 12, 0) },
    { account: '611101', project: null, amounts: spreadBudget('1200000', 12, 0) },
    { account: '411001', project: null, amounts: spreadBudget('24000000', 12, 0) },
  ];
  const actual = [
    A('511101', '3500000', '0', '2026-05-30', 'PRJ-A'), A('511101', '900000', '0', '2026-05-30', 'PRJ-B'),
    A('611101', '100000', '0', '2026-04-02'), A('611101', '50000', '0', '2026-05-01', 'PRJ-A'),
    A('411001', '0', '5000000', '2026-06-01'), A('411001', '0', '1000000', '2026-08-01'),
    A('111001', '9', '0', '2026-04-01'), A('621101', '0', '70000', '2026-05-02'),
  ];
  const r = budgetVsActual(lines, actual, starts, '2026-06-10', P, 'ir', 0);
  it('through a date: the budget of the periods begun, the actual, the difference and the share used; an expense over is unfavourable', () => {
    const prj = r.rows[0]!;
    expect([prj.budget, prj.actual, prj.difference, prj.used, prj.unfavourable]).toEqual(['3000000', '3500000', '500000', 116.7, true]);
    const travel = r.rows[1]!;
    expect([travel.budget, travel.actual, travel.unfavourable]).toEqual(['300000', '150000', false]);
  });
  it('an income below its budget is unfavourable; later actual is left out; the annual stays whole', () => {
    const sales = r.rows[2]!;
    expect([sales.side, sales.budget, sales.actual, sales.difference, sales.unfavourable, sales.annual]).toEqual(['income', '6000000', '5000000', '-1000000', true, '24000000']);
  });
  it('actual no budget line covers is shown apart (another project on a budgeted account, an unbudgeted account); balance accounts never', () => {
    expect(r.outside).toEqual([{ account: '511101', project: 'PRJ-B', actual: '900000' }, { account: '621101', project: null, actual: '-70000' }]);
  });
});
