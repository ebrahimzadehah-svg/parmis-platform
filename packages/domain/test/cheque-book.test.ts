import { describe, expect, it } from 'vitest';
import { bookLeaves, leafCheck, normalizeSayad, validSayad } from '../src/cheque-book';
import { chequeReplaceLines, chequeSteps } from '../src/treasury';

const book = { id: 'b1', firstNo: 1001, leaves: 25, state: 'active' as const };
const acc = { receivable: { account: '111202', details: [] }, inCollection: { account: '111204', details: [] }, payable: { account: '211002', details: [] } };
const party = { account: '111201', details: ['C-01'] };

describe('cheque books (TR-02)', () => {
  it('a leaf of an open book is accepted once; used, spoiled or outside every book is refused', () => {
    expect(leafCheck('1003', [book], new Set(), new Set())).toEqual({ bookId: 'b1' });
    expect(leafCheck('۱۰۰۳', [book], new Set(['1003']), new Set())).toEqual({ issue: 'used' });
    expect(leafCheck('1004', [book], new Set(), new Set(['1004']))).toEqual({ issue: 'spoiled' });
    expect(leafCheck('1026', [book], new Set(), new Set())).toEqual({ issue: 'no-book' });
    expect(leafCheck('1003', [{ ...book, state: 'closed' }], new Set(), new Set())).toEqual({ issue: 'closed' });
  });
  it('a bank account without books has nothing to check', () => {
    expect(leafCheck('A-77', [], new Set(), new Set())).toEqual({ bookId: null });
  });
  it('counts the leaves and gives the next free one', () => {
    expect(bookLeaves(book, new Set(['1001', '1002']), new Set(['1003']))).toEqual({ used: 2, spoiled: 1, free: 22, nextFree: '1004' });
  });
});

describe('Sayad identifier (TR-05)', () => {
  it('sixteen digits, Persian digits and spaces read', () => {
    expect(normalizeSayad('۱۲۳۴ ۵۶۷۸ ۹۰۱۲ ۳۴۵۶')).toBe('1234567890123456');
    expect(validSayad('1234567890123456')).toBe(true);
    expect(validSayad('123456789012345')).toBe(false);
    expect(validSayad(null)).toBe(true);
  });
});

describe('cheque replacement (TR-12)', () => {
  it('a received cheque in hand or bounced is replaced: the old leaves, the new enters, in one voucher', () => {
    expect(chequeSteps('in-hand')).toContain('replace');
    expect(chequeSteps('in-collection')).not.toContain('replace');
    const lines = chequeReplaceLines('bounced', { direction: 'received', amount: '100', party, bank: null, endorsee: null }, { direction: 'received', amount: '120', party, bank: null, endorsee: null }, acc, null)!;
    expect(lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['111201', '100', '0'], ['111202', '0', '100'], ['111202', '120', '0'], ['111201', '0', '120']]);
  });
  it('an issued cheque is replaced through the payable notes; not after clearing', () => {
    const lines = chequeReplaceLines('issued', { direction: 'issued', amount: '50', party, bank: null, endorsee: null }, { direction: 'issued', amount: '50', party, bank: null, endorsee: null }, acc, null)!;
    expect(lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['211002', '50', '0'], ['111201', '0', '50'], ['111201', '50', '0'], ['211002', '0', '50']]);
    expect(chequeReplaceLines('cleared', { direction: 'issued', amount: '50', party, bank: null, endorsee: null }, { direction: 'issued', amount: '50', party, bank: null, endorsee: null }, acc, null)).toBeNull();
  });
});
