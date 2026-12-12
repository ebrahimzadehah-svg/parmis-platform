import { describe, expect, it } from 'vitest';
import { parseOpeningPaste } from '../src/opening-balances';

describe('opening balances pasted from a sheet (GL-20)', () => {
  it('reads tab-separated rows with a header, details and Persian digits', () => {
    const r = parseOpeningPaste('حساب\tتفصیلی\tبدهکار\tبستانکار\n۱۱۱۰۰۱\tB01\t۵٬۰۰۰٬۰۰۰\t\n211001\tS-001/P-A\t\t1,200,000\n');
    expect(r.issues).toEqual([]);
    expect(r.lines).toEqual([
      { account: '111001', details: ['B01', null, null, null], debit: '5000000', credit: '0' },
      { account: '211001', details: ['S-001', 'P-A', null, null], debit: '0', credit: '1200000' },
    ]);
  });
  it('reads three columns separated by semicolons; skips empty and zero rows', () => {
    expect(parseOpeningPaste('311001;0;700\n\n411001;0;0').lines).toEqual([{ account: '311001', details: [null, null, null, null], debit: '0', credit: '700' }]);
  });
  it('reports what it cannot read, by row, and keeps the rest', () => {
    const r = parseOpeningPaste('111001\t10\t5\nabc\t1\t0\n111002\tx\t0\n111003\t1\t2\t3\t4\t5\n111004\t7\t0');
    expect(r.issues).toEqual([{ row: 1, issue: 'both-sides' }, { row: 2, issue: 'account' }, { row: 3, issue: 'amount' }, { row: 4, issue: 'columns' }]);
    expect(r.lines.map((l) => l.account)).toEqual(['111004']);
  });
  /* audit A-05: a French paste was read 100 times too large */
  it('reads a French book with a decimal comma and space thousands, and reports a dot as ambiguous', () => {
    const r = parseOpeningPaste('411000;1234,56;0\n101000;0;1234,56\n512000\t1\u00a0234,5\t\n401000;1.234;0', 'fr');
    expect(r.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['411000', '1234.56', '0'], ['101000', '0', '1234.56'], ['512000', '1234.5', '0']]);
    expect(r.issues).toEqual([{ row: 4, issue: 'amount' }]);
  });
  it('in an Iranian book a comma followed by one or two digits at the end is reported, not read as thousands', () => {
    const r = parseOpeningPaste('411000;1234,56;0\n101000;0;1,234,567', 'ir');
    expect(r.issues).toEqual([{ row: 1, issue: 'amount' }]);
    expect(r.lines.map((l) => l.credit)).toEqual(['1234567']);
  });
  it('reads Persian separators in an Iranian book: ۱٬۲۳۴٫۵ is 1234.5', () => {
    const r = parseOpeningPaste('411000\t۱٬۲۳۴٫۵\t0', 'ir');
    expect(r.issues).toEqual([]);
    expect(r.lines[0]!.debit).toBe('1234.5');
  });
});
