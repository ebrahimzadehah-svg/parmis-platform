import { describe, expect, it } from 'vitest';
import { IR_PART_B, IR_T12, IR_T14, IR_T15, IR_T16, IR_T9 } from '../src/ir-tax-return';
import { computeTable, type AccountBalance } from '../src/statutory';

/* a small contractor's year (Iranian chart; debit positive): capital 10,000,000 in cash at the start; contract revenue
   4,000,000 and an advance of 1,000,000 received; project costs: wages 1,200,000, subcontractor 900,000, other site
   cost 300,000; office depreciation 100,000; exchange gain 50,000; a memo account that never shows */
const B = (account: string, opening: string, movement: string): AccountBalance => ({ account, opening, movement, closing: String(Number(opening) + Number(movement)) });
const books: AccountBalance[] = [
  B('111001', '10000000', '2650000'), B('311001', '-10000000', '0'),
  B('411001', '0', '-4000000'), B('211201', '0', '-1000000'),
  B('511101', '0', '1200000'), B('511103', '0', '900000'), B('511110', '0', '300000'),
  B('611306', '0', '100000'), B('121106', '0', '-100000'), B('621101', '0', '-50000'),
  B('911001', '0', '500000'), B('921001', '0', '-500000'),
];
const v = (r: ReturnType<typeof computeTable>, key: string, m = 'movement') => r.lines.find((l) => l.key === key)!.values[m];

describe('statutory engine and the 1404 Iranian declaration (ADR-077)', () => {
  it('table 12: each account on the line with its longest prefix; formulas; nothing counted twice', () => {
    const t = computeTable(IR_T12, books, 0);
    expect([v(t, 'wages'), v(t, 'subcontractors'), v(t, 'other'), v(t, 'period-total'), v(t, 'total')]).toEqual(['1200000', '900000', '300000', '2400000', '2400000']);
    expect(t.lines.find((l) => l.key === 'other')!.accounts).toEqual(['511110']);
    expect(t.uncovered).toEqual([]);
  });
  it('table 14: revenue positive, the cost of services, operating and pre-tax result equal the books\' result (1,550,000)', () => {
    const t = computeTable(IR_T14, books, 0);
    expect([v(t, 'revenue'), v(t, 'cost'), v(t, 'gross'), v(t, 'other-sga'), v(t, 'operating'), v(t, 'fx'), v(t, 'pre-tax'), v(t, 'after-tax')]).toEqual(['4000000', '2400000', '1600000', '100000', '1500000', '50000', '1550000', '1550000']);
  });
  it('table 16: start and end of the year balance; the year\'s result sits in the retained earnings; memo accounts never show', () => {
    const t = computeTable(IR_T16, books, 0);
    expect([v(t, 'total-assets', 'opening'), v(t, 'total-equity-liabilities', 'opening')]).toEqual(['10000000', '10000000']);
    expect([v(t, 'cash', 'closing'), v(t, 'ppe', 'closing'), v(t, 'retained', 'closing'), v(t, 'advances', 'closing')]).toEqual(['12650000', '-100000', '1550000', '1000000']);
    expect(v(t, 'total-assets', 'closing')).toBe(v(t, 'total-equity-liabilities', 'closing'));
    expect(t.uncovered).toEqual([]);
  });
  it('a company\'s mapping replaces the default; an unmapped account with a balance is reported; an adjustment overrides and formulas follow', () => {
    const t = computeTable(IR_T14, [...books, B('611401', '0', '30000')], 0, { prefixes: { marketing: [], rent: ['6114'] }, adjustments: { tax: { movement: '300000' } } });
    expect(v(t, 'rent')).toBe('30000');
    expect(v(t, 'marketing')).toBe('0');
    expect(v(t, 'after-tax')).toBe('1220000');
    expect(t.lines.find((l) => l.key === 'tax')!.adjusted).toBe(true);
    const gap = computeTable(IR_T14, [...books, B('411001', '0', '0'), B('699999', '0', '70000')], 0, { prefixes: { 'other-sga': ['6112', '6115'] } });
    expect(gap.uncovered.map((x) => x.account)).toEqual(['611306', '699999']);
  });
  const refsOf = (t: ReturnType<typeof computeTable>, key: string) => Object.fromEntries(t.lines.map((l) => [`${key}.${l.key}`, l.values]));
  it('part B: the pre-tax result from table 14, adjustments with their reasons, 25% by default on the taxable income, less what was prepaid', () => {
    const t14 = computeTable(IR_T14, books, 0);
    const b = computeTable(IR_PART_B, books, 0, { refs: refsOf(t14, 't14'), adjustments: { 'non-deductible': { movement: '100000' }, prepaid: { movement: '100000' } } });
    expect([v(b, 'pre-tax'), v(b, 'taxable'), v(b, 'rate'), v(b, 'tax'), v(b, 'payable')]).toEqual(['1550000', '1650000', '25', '412500', '312500']);
    const rated = computeTable(IR_PART_B, books, 0, { refs: refsOf(t14, 't14'), adjustments: { rate: { movement: '18.75' } } });
    expect(v(rated, 'tax')).toBe('290625');
    const loss = computeTable(IR_PART_B, books, 0, { refs: { 't14.pre-tax': { movement: '-500000' } } });
    expect([v(loss, 'taxable'), v(loss, 'tax')]).toEqual(['-500000', '0']);
  });
  it('table 15: the year\'s result, the retained earnings at the start (a balance in a table of movements), dividends; the end matches the balance sheet', () => {
    const withRetained = [...books.filter((b) => b.account !== '311001'), B('311001', '-9000000', '0'), B('311301', '-1000000', '0')];
    const t14 = computeTable(IR_T14, withRetained, 0);
    const t15 = computeTable(IR_T15, withRetained, 0, { refs: refsOf(t14, 't14') });
    expect([v(t15, 'after-tax'), v(t15, 'opening'), v(t15, 'closing')]).toEqual(['1550000', '1000000', '2550000']);
    expect(v(t15, 'closing')).toBe(v(computeTable(IR_T16, withRetained, 0), 'retained', 'closing'));
    expect(v(computeTable(IR_T15, withRetained, 0, { refs: refsOf(t14, 't14'), adjustments: { dividends: { movement: '400000' } } }), 'closing')).toBe('2150000');
  });
  it('table 9: sales by kind less returns and discounts; equals the operating revenue of table 14', () => {
    const sales = [...books, B('411002', '0', '-600000'), B('411004', '0', '150000'), B('411010', '0', '-2000000')];
    const t9 = computeTable(IR_T9, sales, 0);
    expect([v(t9, 'domestic'), v(t9, 'foreign'), v(t9, 'contracts'), v(t9, 'gross'), v(t9, 'returns'), v(t9, 'net')]).toEqual(['4000000', '600000', '2000000', '6600000', '150000', '6450000']);
    expect(v(t9, 'net')).toBe(v(computeTable(IR_T14, sales, 0), 'revenue'));
    expect(t9.uncovered).toEqual([]);
  });
});
