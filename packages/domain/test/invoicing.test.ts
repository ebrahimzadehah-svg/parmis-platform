import { describe, expect, it } from 'vitest';
import { DEFAULT_TAX_CODES, aging, agingBucket, allocationIssue, invoiceTotals, invoiceVoucherLines } from '../src/invoicing';

const ir = DEFAULT_TAX_CODES.ir;
const party = { account: '111201', details: ['C-010'] };
const sum = (ls: { debit: string; credit: string }[], k: 'debit' | 'credit') => ls.reduce((a, l) => a + Number(l[k]), 0);

describe('invoice totals (ADR-066)', () => {
  it('net, tax on the lines that carry it, deductions on the net, payable', () => {
    const { totals, issues } = invoiceTotals([
      { description: 'Concrete works', quantity: '120', unitPrice: '250000', account: '411003', taxes: ['VAT'] },
      { description: 'Exempt item', quantity: '1', unitPrice: '1000000', account: '411003', taxes: [] },
    ], ['RET', 'INS'], ir, 0);
    expect(issues).toEqual([]);
    expect(totals).toEqual({ lines: [{ net: '30000000' }, { net: '1000000' }], net: '31000000', taxes: [{ code: 'VAT', base: '30000000', amount: '3000000' }], gross: '34000000', deductions: [{ code: 'RET', base: '31000000', amount: '3100000' }, { code: 'INS', base: '31000000', amount: '1550000' }], payable: '29350000' });
  });
  it('rounding to the book decimals, half up, per line and per tax', () => {
    const { totals } = invoiceTotals([{ description: 'x', quantity: '3', unitPrice: '0.335', account: '704000', taxes: ['TVA20'] }], [], DEFAULT_TAX_CODES.fr, 2);
    expect(totals.net).toBe('1.01');
    expect(totals.taxes[0]!.amount).toBe('0.20');
    expect(totals.gross).toBe('1.21');
  });
  it('bad quantities, prices and codes are named; deductions beyond the gross are refused', () => {
    const { issues } = invoiceTotals([{ description: 'x', quantity: '0', unitPrice: '-1', account: '411003', taxes: ['NOPE'] }], ['VAT'], ir, 0);
    expect(issues.map((i) => i.issue)).toEqual(['quantity', 'deduction-code']);
    expect(invoiceTotals([], [], ir, 0).issues[0]!.issue).toBe('empty');
    const big = invoiceTotals([{ description: 'x', quantity: '1', unitPrice: '100', account: '411003', taxes: [] }], ['RET'], [{ ...ir[1]!, rate: '150' }], 0);
    expect(big.issues.map((i) => i.issue)).toEqual(['negative']);
  });
});

describe('invoice voucher (ADR-066)', () => {
  const lines = [{ description: 'Concrete works', quantity: '120', unitPrice: '250000', account: '411003', details: ['P-A'], taxes: ['VAT'] }];
  const t = invoiceTotals(lines, ['RET'], ir, 0).totals;
  it('sales: party and retention debited, revenue and output tax credited, balanced', () => {
    const v = invoiceVoucherLines('sales', false, party, lines, t, ir, null);
    expect(v.map((l) => [l.account, l.debit, l.credit, l.details[0]])).toEqual([['111201', '30000000', '0', 'C-010'], ['111206', '3000000', '0', 'C-010'], ['411003', '0', '30000000', 'P-A'], ['211105', '0', '3000000', null]]);
    expect(sum(v, 'debit')).toBe(sum(v, 'credit'));
  });
  it('purchase: expense and input tax debited, supplier and retention payable credited; a credit note reverses', () => {
    const p = invoiceVoucherLines('purchase', false, { account: '211001', details: ['S-001'] }, [{ ...lines[0]!, account: '511101' }], t, ir, null);
    expect(p.map((l) => [l.account, l.debit, l.credit])).toEqual([['211001', '0', '30000000'], ['211106', '0', '3000000'], ['511101', '30000000', '0'], ['111305', '3000000', '0']]);
    const cn = invoiceVoucherLines('sales', true, party, lines, t, ir, null);
    expect(cn.map((l) => [l.account, l.debit, l.credit])).toEqual([['111201', '0', '30000000'], ['111206', '0', '3000000'], ['411003', '30000000', '0'], ['211105', '3000000', '0']]);
  });
});

describe('settlement and aging (ADR-066)', () => {
  it('allocations within each invoice and within the payment', () => {
    expect(allocationIssue('1000', '0', [{ open: '600', amount: '600' }, { open: '900', amount: '400' }])).toBeNull();
    expect(allocationIssue('1000', '0', [{ open: '600', amount: '700' }])).toBe('over-invoice');
    expect(allocationIssue('1000', '500', [{ open: '600', amount: '600' }])).toBe('over-payment');
    expect(allocationIssue('1000', '0', [{ open: '600', amount: '0' }])).toBe('amount');
  });
  it('buckets by days past due; open amounts by party and in total', () => {
    expect(agingBucket('2026-06-01', '2026-06-01')).toBe('current');
    expect(agingBucket('2026-06-01', '2026-07-01')).toBe('1-30');
    expect(agingBucket('2026-06-01', '2026-07-02')).toBe('31-60');
    expect(agingBucket('2026-01-01', '2026-06-01')).toBe('90+');
    const a = aging([{ party: 'C-010', dueDate: '2026-05-01', open: '100' }, { party: 'C-010', dueDate: '2026-06-30', open: '50' }, { party: 'C-011', dueDate: '2026-03-01', open: '70' }, { party: 'C-012', dueDate: '2026-03-01', open: '0' }], '2026-06-01');
    expect(a.parties.map((p) => [p.party, p.buckets['31-60'], p.buckets.current, p.buckets['90+'], p.total])).toEqual([['C-010', '100', '50', '0', '150'], ['C-011', '0', '0', '70', '70']]);
    expect(a.total).toBe('220');
  });
});
