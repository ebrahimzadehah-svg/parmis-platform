import { describe, expect, it } from 'vitest';
import { assetTag, nextDepreciation, openingIssue, parseAssetPaste } from '../src';

describe('asset register (FA-02, FA-03, FA-10)', () => {
  it('a tag is the class prefix and the next number on four digits', () => {
    expect(assetTag('VEH', 7)).toBe('VEH-0007');
    expect(assetTag('IT', 12345)).toBe('IT-12345');
  });
  it('an opening asset: accumulated within what is depreciable, months used within the life; land carries none', () => {
    const base = { cost: '1000', residual: '100', accumulated: '300', monthsUsed: 20, lifeMonths: 60, depreciable: true };
    expect(openingIssue(base)).toBeNull();
    expect(openingIssue({ ...base, accumulated: '901' })).toBe('accumulated');
    expect(openingIssue({ ...base, monthsUsed: 61 })).toBe('months');
    expect(openingIssue({ ...base, depreciable: false, accumulated: '0', lifeMonths: null })).toBeNull();
    expect(openingIssue({ ...base, depreciable: false, accumulated: '5', lifeMonths: null })).toBe('accumulated');
  });
  it('an opening asset goes on from the months used: the straight line keeps its amount, the last month takes what is left', () => {
    const terms = { cost: '6000', residual: '0', method: 'straight' as const, lifeMonths: 60, rate: null };
    expect(nextDepreciation(terms, 20, '2000', 0)).toBe('100');
    expect(nextDepreciation(terms, 59, '5850', 0)).toBe('150');
  });
  it('a pasted sheet: titles skipped, Persian digits and thousands separators read, each bad row named', () => {
    const text = [
      'Code\tName\tClass\tCost\tAccumulated\tMonths\tIn service\tCustodian\tLocation',
      'V-1\tPickup truck\tVEH\t۱٬۲۰۰٬۰۰۰\t300,000\t15\t2025-03-21\tReza A.\tSite 4',
      'V-2\tCrane\tMAC\t5000\t\t\t2024-01-01',
      'V-1\tAgain\tVEH\t10\t0\t0\t2025-01-01',
      'X\t\tVEH\t10\t0\t0\t2025-01-01',
      'L-1\tLand plot\tLAND\t9000\t10000\t0\t2020-01-01',
      'Short\trow',
      'C-1\tLaptop\tIT\t500\t0\t0\t21/03/2025',
    ].join('\n');
    const r = parseAssetPaste(text);
    expect(r.rows.map((x) => [x.code, x.cost, x.accumulated, x.monthsUsed, x.custodian])).toEqual([['V-1', '1200000', '300000', 15, 'Reza A.'], ['V-2', '5000', '0', 0, null]]);
    expect(r.issues).toEqual([{ row: 4, issue: 'duplicate' }, { row: 5, issue: 'name' }, { row: 6, issue: 'accumulated' }, { row: 7, issue: 'columns' }, { row: 8, issue: 'date' }]);
  });
});
