import { describe, expect, it } from 'vitest';
import { projectPnl } from '../src/project-pnl';

const L = (account: string, debit: string, credit: string, ...d: (string | null)[]) => ({ account, details: [d[0] ?? null, d[1] ?? null, d[2] ?? null, d[3] ?? null], debit, credit });
const P = new Set(['PRJ-A', 'PRJ-B']);

describe('profit and loss per project (ADR-075)', () => {
  /* Iranian chart: 4 income (credit), 5 and 6 expense (debit), 1-3 balance (left out) */
  const lines = [
    L('411001', '0', '5000000', 'PRJ-A'), L('111001', '5000000', '0'),
    L('511101', '3000000', '0', 'PRJ-A'), L('511103', '500000', '0', null, 'PRJ-A'),
    L('511101', '1200000', '0', 'PRJ-B'),
    L('411001', '0', '800000'), L('611101', '300000', '0', 'S-001'),
    L('511101', '0', '200000', 'PRJ-A'),
  ];
  const r = projectPnl(lines, P, 'ir', 0);
  it('each project with its income, expense, result and margin; a detail at any level counts; a credit on an expense lowers it', () => {
    const a = r.rows.find((x) => x.project === 'PRJ-A')!;
    expect([a.income, a.expense, a.result, a.margin]).toEqual(['5000000', '3300000', '1700000', 34]);
    expect(a.accounts).toEqual([{ account: '411001', income: '5000000', expense: '0' }, { account: '511101', income: '0', expense: '2800000' }, { account: '511103', income: '0', expense: '500000' }]);
    const b = r.rows.find((x) => x.project === 'PRJ-B')!;
    expect([b.income, b.result, b.margin]).toEqual(['0', '-1200000', null]);
  });
  it('the rest is "without a project", last; all rows add up to the company\'s result; balance accounts are left out', () => {
    expect(r.rows.map((x) => x.project)).toEqual(['PRJ-A', 'PRJ-B', null]);
    expect(r.rows.at(-1)!.result).toBe('500000');
    expect(r.total).toEqual({ income: '5800000', expense: '4800000', result: '1000000' });
    expect(projectPnl([L('111001', '10', '0', 'PRJ-A')], P, 'ir', 0).rows).toEqual([]);
  });
});
