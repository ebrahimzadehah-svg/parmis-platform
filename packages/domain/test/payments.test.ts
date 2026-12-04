import { describe, expect, it } from 'vitest';
import { bankFile, batchIssue, mayApprovePayment, mayPayBatch, splitOverInvoices } from '../src/payments';

describe('payment requests and batches (ADR-068)', () => {
  it('the requester does not approve; an approver does not pay', () => {
    expect(mayApprovePayment('u1', 'u1')).toBe(false);
    expect(mayApprovePayment('u1', 'u2')).toBe(true);
    expect(mayPayBatch(['u2', 'u3'], 'u2')).toBe(false);
    expect(mayPayBatch(['u2'], 'u4')).toBe(true);
  });
  it('only an approved request to a payee with an approved IBAN and no bank change waiting goes into a batch', () => {
    expect(batchIssue({ state: 'approved' }, { iban: 'IR82', pendingIban: null })).toBeNull();
    expect(batchIssue({ state: 'submitted' }, { iban: 'IR82', pendingIban: null })).toBe('state');
    expect(batchIssue({ state: 'approved' }, { iban: 'IR82', pendingIban: 'IR06' })).toBe('bank-change-pending');
    expect(batchIssue({ state: 'approved' }, { iban: null, pendingIban: null })).toBe('no-iban');
  });
  it('a payment is split over its invoices in order, each up to its open amount', () => {
    expect(splitOverInvoices('1000', [{ id: 'a', open: '600' }, { id: 'b', open: '900' }])).toEqual([{ id: 'a', amount: '600' }, { id: 'b', amount: '400' }]);
    expect(splitOverInvoices('300', [{ id: 'a', open: '0' }, { id: 'b', open: '900' }])).toEqual([{ id: 'b', amount: '300' }]);
  });
  it('the bank file: payee, IBAN, amount, reference, and the total', () => {
    expect(bankFile([{ payee: 'Steel, Co', iban: 'IR820540102680020817909002', amount: '1200000', reference: 'PR-1' }, { payee: 'Paint', iban: 'IR060120000000000000000001', amount: '300000', reference: 'PR-2' }], 0))
      .toBe('payee,iban,amount,reference\n"Steel, Co",IR820540102680020817909002,1200000,PR-1\nPaint,IR060120000000000000000001,300000,PR-2\nTOTAL,,1500000,2\n');
  });
});
