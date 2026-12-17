/* Invoices, taxes and deductions, aging, step F-3a (ADR-066; FINANCE_DESIGN.md). Pure rules, exact decimals.
   An invoice's lines carry their tax codes; deductions (retention, insurance, withholding) apply to the invoice. The
   amounts: net = Σ quantity × unit price (each line rounded to the book's decimals); each tax = rate × the net of the
   lines that carry it; gross = net + taxes; each deduction = rate × net (or × gross, as its code says); payable =
   gross − deductions. Issuing makes one voucher: a sales invoice debits the party (payable) and the deduction accounts,
   credits the revenue lines and the output tax; a purchase invoice the other way; a credit note reverses its sides.
   The country values are a draft for a specialist to confirm; nothing here is tax advice. */
import Decimal from 'decimal.js';
import type { PostTo, TreasuryLine } from './treasury';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
type Dec = InstanceType<typeof D>;

export type TaxKind = 'tax' | 'deduction';
export interface TaxCode { code: string; kind: TaxKind; rate: string; salesAccount: string; purchaseAccount: string; base: 'net' | 'gross' }
/* F-12 T-01/T-02 (lineSchema 2, all optional so earlier lines stay valid): a discount on the line (the tax is on the
   amount after it), the goods or service ID of the tax system and its unit, and a line exempt from the tax or outside its
   scope (it carries no tax code) */
export interface InvoiceLineIn { description: string; quantity: string; unitPrice: string; account: string; details?: (string | null)[]; taxes: string[]; discount?: string | null; itemId?: string | null; unit?: string | null; exempt?: 'exempt' | 'out-of-scope' | null }
export type InvoiceKind = 'sales' | 'purchase';

export interface InvoiceTotals {
  lines: { net: string }[];
  net: string;
  taxes: { code: string; base: string; amount: string }[];
  gross: string;
  deductions: { code: string; base: string; amount: string }[];
  payable: string;
}
export type InvoiceIssue = { path: string; issue: 'quantity' | 'price' | 'tax-code' | 'deduction-code' | 'empty' | 'negative' | 'discount' | 'exempt-taxed' };

const money = (v: Dec, decimals: number) => v.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
const num = (v: string) => { try { return new D(v); } catch { return null; } };

export function invoiceTotals(lines: readonly InvoiceLineIn[], deductions: readonly string[], codes: readonly TaxCode[], decimals: number): { totals: InvoiceTotals; issues: InvoiceIssue[] } {
  const issues: InvoiceIssue[] = [];
  const byCode = new Map(codes.map((c) => [c.code, c]));
  if (!lines.length) issues.push({ path: 'lines', issue: 'empty' });
  const nets: Dec[] = lines.map((l, i) => {
    const q = num(l.quantity); const p = num(l.unitPrice);
    if (!q || q.lte(0)) { issues.push({ path: `lines.${i}.quantity`, issue: 'quantity' }); return new D(0); }
    if (!p || p.lt(0)) { issues.push({ path: `lines.${i}.unitPrice`, issue: 'price' }); return new D(0); }
    for (const t of l.taxes) { const c = byCode.get(t); if (!c || c.kind !== 'tax') issues.push({ path: `lines.${i}.taxes`, issue: 'tax-code' }); }
    if (l.exempt && l.taxes.length) issues.push({ path: `lines.${i}.exempt`, issue: 'exempt-taxed' });
    const gross = money(q.times(p), decimals);
    const dis = l.discount ? num(l.discount) : new D(0);
    if (!dis || dis.lt(0) || dis.gt(gross) || dis.decimalPlaces() > decimals) { issues.push({ path: `lines.${i}.discount`, issue: 'discount' }); return gross; }
    return gross.minus(dis);
  });
  const net = nets.reduce((a, b) => a.plus(b), new D(0));
  const taxCodes = [...new Set(lines.flatMap((l) => l.taxes))].filter((t) => byCode.get(t)?.kind === 'tax').sort();
  const taxes = taxCodes.map((code) => {
    const base = lines.reduce((a, l, i) => (l.taxes.includes(code) ? a.plus(nets[i]!) : a), new D(0));
    return { code, base, amount: money(base.times(byCode.get(code)!.rate).div(100), decimals) };
  });
  const gross = net.plus(taxes.reduce((a, t) => a.plus(t.amount), new D(0)));
  const ded = [...new Set(deductions)].map((code) => {
    const c = byCode.get(code);
    if (!c || c.kind !== 'deduction') { issues.push({ path: 'deductions', issue: 'deduction-code' }); return null; }
    const base = c.base === 'gross' ? gross : net;
    return { code, base, amount: money(base.times(c.rate).div(100), decimals) };
  }).filter((x): x is { code: string; base: Dec; amount: Dec } => !!x);
  const payable = gross.minus(ded.reduce((a, d) => a.plus(d.amount), new D(0)));
  if (payable.lt(0)) issues.push({ path: 'deductions', issue: 'negative' });
  const f = (v: Dec) => v.toFixed(decimals);
  return {
    totals: { lines: nets.map((n) => ({ net: f(n) })), net: f(net), taxes: taxes.map((t) => ({ code: t.code, base: f(t.base), amount: f(t.amount) })), gross: f(gross), deductions: ded.map((d) => ({ code: d.code, base: f(d.base), amount: f(d.amount) })), payable: f(payable) },
    issues,
  };
}

const ln = (to: PostTo, debit: string, credit: string, description: string | null): TreasuryLine => ({ account: to.account, details: [0, 1, 2, 3].map((i) => to.details[i] ?? null), debit, credit, description });

/* the voucher lines of an invoice (credit: a credit note, every side reversed); zero amounts are left out */
export function invoiceVoucherLines(kind: InvoiceKind, credit: boolean, party: PostTo, lines: readonly InvoiceLineIn[], totals: InvoiceTotals, codes: readonly TaxCode[], description: string | null): TreasuryLine[] {
  const byCode = new Map(codes.map((c) => [c.code, c]));
  /* "debit side" of a sales invoice; a purchase invoice and a credit note swap it */
  const flip = (kind === 'purchase') !== credit;
  const side = (to: PostTo, amount: string, onDebit: boolean) => (new D(amount).isZero() ? null : ((onDebit !== flip) ? ln(to, amount, '0', description) : ln(to, '0', amount, description)));
  const acc = (c: TaxCode) => (kind === 'sales' ? c.salesAccount : c.purchaseAccount);
  const out: (TreasuryLine | null)[] = [
    side(party, totals.payable, true),
    ...totals.deductions.map((d) => side({ account: acc(byCode.get(d.code)!), details: party.details }, d.amount, true)),
    ...lines.map((l, i) => side({ account: l.account, details: l.details ?? [] }, totals.lines[i]!.net, false)),
    ...totals.taxes.map((t) => side({ account: acc(byCode.get(t.code)!), details: [] }, t.amount, false)),
  ];
  return out.filter((x): x is TreasuryLine => !!x);
}

/* ---------------------------------------------------------------- settlement and aging */
/* an allocation of a receipt or payment to invoices: each within the invoice's open amount, the total within the
   payment */
export function allocationIssue(paymentAmount: string, alreadyAllocated: string, parts: readonly { open: string; amount: string }[]): 'amount' | 'over-invoice' | 'over-payment' | null {
  let total = new D(0);
  for (const p of parts) {
    const a = num(p.amount);
    if (!a || a.lte(0)) return 'amount';
    if (a.gt(p.open)) return 'over-invoice';
    total = total.plus(a);
  }
  return total.plus(alreadyAllocated).gt(paymentAmount) ? 'over-payment' : null;
}

export const AGING_BUCKETS = ['current', '1-30', '31-60', '61-90', '90+'] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];
export function agingBucket(dueDate: string, at: string): AgingBucket {
  const late = Math.floor((Date.parse(`${at}T00:00:00Z`) - Date.parse(`${dueDate}T00:00:00Z`)) / 86_400_000);
  return late <= 0 ? 'current' : late <= 30 ? '1-30' : late <= 60 ? '31-60' : late <= 90 ? '61-90' : '90+';
}
/* the open amounts of each party by bucket, and their totals */
export function aging(items: readonly { party: string; dueDate: string; open: string }[], at: string): { parties: { party: string; buckets: Record<AgingBucket, string>; total: string }[]; totals: Record<AgingBucket, string>; total: string } {
  const zero = () => Object.fromEntries(AGING_BUCKETS.map((b) => [b, new D(0)])) as Record<AgingBucket, Dec>;
  const by = new Map<string, Record<AgingBucket, Dec>>(); const tot = zero();
  for (const it of items) {
    if (new D(it.open).isZero()) continue;
    const b = agingBucket(it.dueDate, at);
    const row = by.get(it.party) ?? zero(); row[b] = row[b].plus(it.open); by.set(it.party, row); tot[b] = tot[b].plus(it.open);
  }
  const str = (r: Record<AgingBucket, Dec>) => Object.fromEntries(AGING_BUCKETS.map((b) => [b, r[b].toString()])) as Record<AgingBucket, string>;
  const sum = (r: Record<AgingBucket, Dec>) => AGING_BUCKETS.reduce((a, b) => a.plus(r[b]), new D(0)).toString();
  return { parties: [...by.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([party, r]) => ({ party, buckets: str(r), total: sum(r) })), totals: str(tot), total: sum(tot) };
}

/* draft starting codes by standard (the company edits them). R&D legal register LR-TAX-05 (1405/09/21): the 3 % "tax on
   account" withheld from contractors has no legal basis since art. 104 of the Direct Taxes Law was deleted (amendment of
   1394/04/31, in force 1395/01/01); the code is kept for contracts that say so, switched off by default. */
export const DEFAULT_TAX_CODES: Readonly<Record<'ir' | 'fr', readonly (TaxCode & { name: string; active?: boolean })[]>> = {
  ir: [
    { code: 'VAT', name: 'مالیات و عوارض ارزش افزوده', kind: 'tax', rate: '10', salesAccount: '211105', purchaseAccount: '111305', base: 'net' },
    { code: 'RET', name: 'سپرده‌ی حسن انجام کار', kind: 'deduction', rate: '10', salesAccount: '111206', purchaseAccount: '211106', base: 'net' },
    { code: 'INS', name: 'کسر بیمه', kind: 'deduction', rate: '5', salesAccount: '111207', purchaseAccount: '211109', base: 'net' },
    { code: 'WHT', name: 'علی‌الحساب مالیات (فقط اگر قرارداد بگوید؛ مبنای قانونی ندارد)', kind: 'deduction', rate: '3', salesAccount: '111503', purchaseAccount: '211108', base: 'net', active: false },
  ],
  fr: [
    { code: 'TVA20', name: 'TVA 20 %', kind: 'tax', rate: '20', salesAccount: '445710', purchaseAccount: '445660', base: 'net' },
    { code: 'TVA10', name: 'TVA 10 %', kind: 'tax', rate: '10', salesAccount: '445710', purchaseAccount: '445660', base: 'net' },
    { code: 'TVA55', name: 'TVA 5,5 %', kind: 'tax', rate: '5.5', salesAccount: '445710', purchaseAccount: '445660', base: 'net' },
  ],
};
