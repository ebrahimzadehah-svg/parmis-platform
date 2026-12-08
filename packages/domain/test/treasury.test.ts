import { describe, expect, it } from 'vitest';
import { chequeFinal, chequeNext, chequeOpenLines, chequeStepLines, chequeSteps, treasuryLines, type ChequeAccounts, type ChequeMove } from '../src/treasury';

const bank = { account: '111001', details: ['B01'] };
const cash = { account: '111003', details: ['C01'] };
const party = { account: '111201', details: ['P07'] };
const supplier = { account: '211001', details: ['S03'] };
const acc: ChequeAccounts = { receivable: { account: '111202', details: ['P07'] }, inCollection: { account: '111204', details: ['B01'] }, payable: { account: '211002', details: ['S03'] } };
const sum = (ls: { debit: string; credit: string }[], k: 'debit' | 'credit') => ls.reduce((a, l) => a + Number(l[k]), 0);

describe('treasury (ADR-064)', () => {
  it('a receipt debits the bank, a payment credits it, a transfer moves between two; each balanced', () => {
    const r = treasuryLines('receipt', '1500000', bank, party, 'Advance');
    expect(r.map((l) => [l.account, l.debit, l.credit])).toEqual([['111001', '1500000', '0'], ['111201', '0', '1500000']]);
    expect(r[0]!.details).toEqual(['B01', null, null, null]);
    const p = treasuryLines('payment', '200', bank, supplier, null);
    expect(p.map((l) => [l.account, l.debit, l.credit])).toEqual([['211001', '200', '0'], ['111001', '0', '200']]);
    const t = treasuryLines('transfer', '50', bank, cash, null);
    expect(t.map((l) => [l.account, l.debit, l.credit])).toEqual([['111003', '50', '0'], ['111001', '0', '50']]);
    for (const ls of [r, p, t]) expect(sum(ls, 'debit')).toBe(sum(ls, 'credit'));
  });
});

describe('cheques (ADR-064)', () => {
  const rc: ChequeMove = { direction: 'received', amount: '9000000', party, bank, endorsee: null };
  it('the allowed steps of each state; a final state takes none', () => {
    expect(chequeSteps('in-hand')).toEqual(['deposit', 'clear', 'return', 'endorse', 'replace']);
    expect(chequeNext('in-collection', 'bounce')).toBe('bounced');
    expect(chequeNext('bounced', 'clear')).toBeNull();
    expect(chequeNext('bounced', 'deposit')).toBe('in-collection');
    expect(chequeNext('issued', 'deposit')).toBeNull();
    expect(chequeFinal('cleared') && chequeFinal('returned') && chequeFinal('cancelled') && chequeFinal('replaced')).toBe(true);
    /* F-9g: an endorsed cheque can come back from the supplier */
    expect(chequeFinal('endorsed')).toBe(false); expect(chequeSteps('endorsed')).toEqual(['unendorse']);
  });
  it('received: in hand, deposited, bounced, deposited again, cleared: each step balanced, receivable back to zero', () => {
    const open = chequeOpenLines(rc, acc, null);
    expect(open.map((l) => [l.account, l.debit, l.credit])).toEqual([['111202', '9000000', '0'], ['111201', '0', '9000000']]);
    const steps: [Parameters<typeof chequeStepLines>[0], Parameters<typeof chequeStepLines>[1]][] = [['in-hand', 'deposit'], ['in-collection', 'bounce'], ['bounced', 'deposit'], ['in-collection', 'clear']];
    const bal = new Map<string, number>();
    for (const l of open) bal.set(l.account, (bal.get(l.account) ?? 0) + Number(l.debit) - Number(l.credit));
    for (const [s, st] of steps) {
      const r = chequeStepLines(s, st, rc, acc, null);
      if ('issue' in r) throw new Error(r.issue);
      expect(sum(r.lines, 'debit')).toBe(sum(r.lines, 'credit'));
      for (const l of r.lines) bal.set(l.account, (bal.get(l.account) ?? 0) + Number(l.debit) - Number(l.credit));
    }
    expect(bal.get('111202')).toBe(0);
    expect(bal.get('111204')).toBe(0);
    expect(bal.get('111001')).toBe(9000000);
    expect(bal.get('111201')).toBe(-9000000);
  });
  it('cleared straight from hand; returned; endorsed to a supplier; a missing bank or endorsee is refused', () => {
    const c = chequeStepLines('in-hand', 'clear', rc, acc, null);
    expect('lines' in c && c.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['111001', '9000000', '0'], ['111202', '0', '9000000']]);
    const ret = chequeStepLines('bounced', 'return', rc, acc, null);
    expect('lines' in ret && ret.lines.map((l) => l.account)).toEqual(['111201', '111202']);
    expect(chequeStepLines('in-hand', 'endorse', rc, acc, null)).toEqual({ issue: 'endorsee' });
    const e = chequeStepLines('in-hand', 'endorse', { ...rc, endorsee: supplier }, acc, null);
    expect('lines' in e && e.lines.map((l) => l.account)).toEqual(['211001', '111202']);
    expect(chequeStepLines('in-hand', 'clear', { ...rc, bank: null }, acc, null)).toEqual({ issue: 'bank' });
    expect(chequeStepLines('cleared', 'bounce', rc, acc, null)).toEqual({ issue: 'step' });
  });
  it('issued: cleared from the bank, or cancelled back to the supplier', () => {
    const ic: ChequeMove = { direction: 'issued', amount: '400', party: supplier, bank, endorsee: null };
    expect(chequeOpenLines(ic, acc, null).map((l) => [l.account, l.debit, l.credit])).toEqual([['211001', '400', '0'], ['211002', '0', '400']]);
    const cl = chequeStepLines('issued', 'clear', ic, acc, null);
    expect('lines' in cl && cl.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['211002', '400', '0'], ['111001', '0', '400']]);
    const ca = chequeStepLines('issued', 'cancel', ic, acc, null);
    expect('lines' in ca && ca.lines.map((l) => l.account)).toEqual(['211002', '211001']);
    expect(chequeStepLines('issued', 'bounce', ic, acc, null)).toEqual({ issue: 'step' });
  });
});

describe('a cheque the supplier gives back (F-9g, AUD-008 TR-11)', () => {
  const party = { account: '111201', details: ['C-1'] }; const bank = { account: '111001', details: ['B01'] }; const supplier = { account: '211001', details: ['S-1'] };
  const rc: ChequeMove = { direction: 'received', amount: '100', party, bank, endorsee: null };
  it('received 100 from C, endorsed to S, given back by S: the supplier is owed again, the customer untouched; then returned to C', () => {
    const e = chequeStepLines('in-hand', 'endorse', { ...rc, endorsee: supplier }, acc, null);
    const u = chequeStepLines('endorsed', 'unendorse', { ...rc, endorsee: supplier }, acc, null);
    if ('issue' in e || 'issue' in u) throw new Error('issue');
    expect(u.to).toBe('in-hand');
    /* exactly the inverse of the endorsement, on the same supplier and details */
    const key = (x: (string | null)[]) => x.join(':');
    expect(u.lines.map((l) => key([l.account, l.details[0] ?? null, l.debit, l.credit])).sort()).toEqual(e.lines.map((l) => key([l.account, l.details[0] ?? null, l.credit, l.debit])).sort());
    expect(u.lines.some((l) => l.account === party.account)).toBe(false);
    const back = chequeStepLines(u.to, 'return', rc, acc, null);
    if ('issue' in back) throw new Error('issue');
    expect(back.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['111201', '100', '0'], ['111202', '0', '100']]);
  });
  it('only an endorsed cheque comes back, and only with the supplier it was endorsed to', () => {
    expect(chequeStepLines('in-hand', 'unendorse', { ...rc, endorsee: supplier }, acc, null)).toEqual({ issue: 'step' });
    expect(chequeStepLines('endorsed', 'unendorse', rc, acc, null)).toEqual({ issue: 'endorsee' });
    expect(chequeStepLines('endorsed', 'deposit', rc, acc, null)).toEqual({ issue: 'step' });
  });
});
