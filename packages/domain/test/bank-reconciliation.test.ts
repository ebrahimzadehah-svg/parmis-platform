import { describe, expect, it } from 'vitest';
import { autoMatch, parseBankAmount, readStatement, reconcile, type StatementMapping } from '../src/bank-reconciliation';

const m: StatementMapping = { delimiter: ',', header: true, dateColumn: 1, dateFormat: 'YYYY-MM-DD', amountColumn: 2, inColumn: null, outColumn: null, descriptionColumn: 3, referenceColumn: 4, decimalComma: false };

describe('bank statement (ADR-065)', () => {
  it('amounts: separators, minus, trailing minus, brackets, Persian digits, decimal comma', () => {
    expect(parseBankAmount('1,250,000', false)).toBe('1250000');
    expect(parseBankAmount('-400', false)).toBe('-400');
    expect(parseBankAmount('400-', false)).toBe('-400');
    expect(parseBankAmount('(50.25)', false)).toBe('-50.25');
    expect(parseBankAmount('۱۲۳٬۰۰۰', false)).toBe('123000');
    expect(parseBankAmount('1.234,56', true)).toBe('1234.56');
    expect(parseBankAmount('abc', false)).toBeNull();
  });
  it('lines with a stable key (the same line twice keeps two keys); bad rows rejected with their reason', () => {
    const r = readStatement('date,amount,desc,ref\n2026-05-05,3000000,Transfer,INV-9\n2026-05-10,-50,Fee,\n2026-05-10,-50,Fee,\n2026-13-01,10,x,\n2026-05-11,abc,x,\n2026-05-11,0,x,\n', m);
    expect(r.lines.map((l) => [l.line, l.amount, l.reference])).toEqual([[2, '3000000', 'INV-9'], [3, '-50', null], [4, '-50', null]]);
    expect(r.lines[1]!.key).not.toBe(r.lines[2]!.key);
    expect(r.rejects.map((x) => [x.line, x.reason])).toEqual([[5, 'date'], [6, 'amount'], [7, 'amount']]);
  });
  it('two columns for money in and out', () => {
    const r = readStatement('15/05/2026;;400;Cheque 100245\n16/05/2026;9000000;;CH-77', { ...m, delimiter: ';', header: false, dateFormat: 'DD/MM/YYYY', amountColumn: null, inColumn: 2, outColumn: 3, descriptionColumn: 4, referenceColumn: null });
    expect(r.lines.map((l) => [l.date, l.amount])).toEqual([['2026-05-15', '-400'], ['2026-05-16', '9000000']]);
  });
});

describe('matching and reconciliation (ADR-065)', () => {
  it('same amount within seven days; the same reference first, then the nearest date; one to one', () => {
    const st = [{ id: 's1', date: '2026-05-10', amount: '-400', reference: '100245' }, { id: 's2', date: '2026-05-10', amount: '-400', reference: null }, { id: 's3', date: '2026-05-30', amount: '500', reference: null }];
    const bk = [{ id: 'b1', date: '2026-05-09', amount: '-400', reference: null }, { id: 'b2', date: '2026-05-05', amount: '-400', reference: '100245' }, { id: 'b3', date: '2026-05-10', amount: '500', reference: null }];
    expect(autoMatch(st, bk)).toEqual([{ statementId: 's1', bookId: 'b2' }, { statementId: 's2', bookId: 'b1' }]);
  });
  it('a different amount or more than seven days apart is not matched', () => {
    expect(autoMatch([{ id: 's', date: '2026-05-20', amount: '100', reference: null }], [{ id: 'b', date: '2026-05-12', amount: '100', reference: null }, { id: 'c', date: '2026-05-20', amount: '100.01', reference: null }])).toEqual([]);
  });
  it('book balance less open book items plus open statement items gives the bank balance; the difference against the statement', () => {
    expect(reconcile('11100000', [{ amount: '-400000' }], [{ amount: '-50000' }], '11450000')).toEqual({ implied: '11450000', difference: '0' });
    expect(reconcile('100', [], [], '90')).toEqual({ implied: '100', difference: '-10' });
    expect(reconcile('100', [], [], null).difference).toBeNull();
  });
});
