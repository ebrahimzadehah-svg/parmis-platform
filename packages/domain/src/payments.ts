/* Payment requests and batches, step F-4b (ADR-068; FINANCE_DESIGN.md). A request is approved by someone other than its
   requester; a batch of approved requests for one bank is paid by someone other than their approver; a payee with a
   bank change waiting is not paid. The bank file is CSV; nothing moves money by itself. Pure rules, exact decimals. */
import Decimal from 'decimal.js';

export type PaymentRequestState = 'submitted' | 'approved' | 'rejected' | 'batched' | 'paid';
export type BatchState = 'open' | 'exported' | 'paid';

/* who may do the next step (segregation of duties, FINANCE_DESIGN §9) */
export function mayApprovePayment(requester: string, me: string): boolean { return !!me && requester !== me; }
export function mayPayBatch(approvers: readonly string[], me: string): boolean { return !!me && !approvers.includes(me); }

export type PayeeIssue = 'no-iban' | 'bank-change-pending' | 'state';
/* a request goes into a batch only when approved, not yet batched, and its payee has an approved IBAN */
export function batchIssue(r: { state: PaymentRequestState }, payee: { iban: string | null; pendingIban: string | null }): PayeeIssue | null {
  if (r.state !== 'approved') return 'state';
  if (payee.pendingIban !== null && payee.pendingIban !== undefined) return 'bank-change-pending';
  if (!payee.iban) return 'no-iban';
  return null;
}

/* split a payment over its invoices in order, each up to its open amount */
export function splitOverInvoices(amount: string, invoices: readonly { id: string; open: string }[]): { id: string; amount: string }[] {
  let left = new Decimal(amount);
  const out: { id: string; amount: string }[] = [];
  for (const i of invoices) {
    if (left.lte(0)) break;
    const take = Decimal.min(left, new Decimal(i.open));
    if (take.gt(0)) { out.push({ id: i.id, amount: take.toString() }); left = left.minus(take); }
  }
  return out;
}

const q = (v: string) => (/[",\n;]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/* the bank file: one line per payment (payee, IBAN, amount, reference), and the total */
export function bankFile(lines: readonly { payee: string; iban: string; amount: string; reference: string }[], decimals: number): string {
  const total = lines.reduce((a, l) => a.plus(l.amount), new Decimal(0));
  const out = ['payee,iban,amount,reference', ...lines.map((l) => [q(l.payee), l.iban, new Decimal(l.amount).toFixed(decimals), q(l.reference)].join(',')), `TOTAL,,${total.toFixed(decimals)},${lines.length}`];
  return `${out.join('\n')}\n`;
}

/* ---------------------------------------------------------------- F-9k (TR-28): paid in stages */
/* what is left of a request to put in a batch: its amount less what is paid and what waits in batches not yet paid */
export function requestRemaining(amount: string, paid: string, reserved: string): string {
  return Decimal.max(new Decimal(amount).minus(paid || 0).minus(reserved || 0), 0).toString();
}
export type StageIssue = 'held' | 'amount' | 'over';
/* one instalment of a request in a batch: positive, in the book's decimals, at most what is left, never while held */
export function stageIssue(r: { held: boolean }, amount: string, remaining: string, decimals: number): StageIssue | null {
  if (r.held) return 'held';
  if (!/^\d{1,20}(\.\d{1,4})?$/.test(amount) || new Decimal(amount).lte(0) || new Decimal(amount).decimalPlaces() > decimals) return 'amount';
  return new Decimal(amount).gt(remaining) ? 'over' : null;
}
/* the bank's balance against what this batch and the batches not yet paid will take: the shortfall, or null */
export function fundsShortfall(balance: string, reserved: string, batch: string): string | null {
  const left = new Decimal(balance).minus(reserved || 0).minus(batch);
  return left.lt(0) ? left.neg().toString() : null;
}
