/* Contracts (F-11a, ADR-090): the pure rules of a progress certificate, in either direction (with the client: revenue;
   with a subcontractor: cost). A certificate is cumulative: each line carries the quantity done to date, and only the
   difference from the previous certificate is booked. The deductions are cumulative too: each is computed on the
   cumulative gross, capped, rounded once to the book's decimals, and the difference from what was deducted before is
   this certificate's part (no drift from rounding each period). Nothing here touches a database. */
import Decimal from 'decimal.js';
import type { PostingRole } from './posting-roles';

export type ContractDirection = 'client' | 'subcontract';
export type ContractKind = 'unit-price' | 'lump-sum' | 'price-list' | 'cost-plus';
/* retention: good performance; insurance: social insurance deposit (Iran, art. 38); advance: recovery of the advance;
   wht: tax withheld; vat: added on top; other: penalties, materials supplied, lodging… (deducted) */
export type DeductionKind = 'retention' | 'insurance' | 'advance' | 'wht' | 'vat' | 'other';

export interface ContractItem { code: string; unit: string; quantity: string; unitPrice: string; lumpSum?: boolean }
/* a line of a certificate: the quantity done to date (a lump-sum item: the percentage done to date, 0..100) */
export interface CertificateLine { code: string; done: string; /* F-11b: the counterparty's claim (C) and the reason to certify beyond the site */ claimed?: string | null; reason?: string | null }
export interface DeductionRule { code: string; kind: DeductionKind; ratePct: string; cap?: string | null }

export interface LineResult { code: string; done: string; amount: string; previous: string; current: string; over: boolean }
export interface DeductionResult { code: string; kind: DeductionKind; cumulative: string; previous: string; current: string }
export interface CertificateResult {
  lines: LineResult[];
  gross: { cumulative: string; previous: string; current: string };
  deductions: DeductionResult[];
  /* what this certificate adds to the receivable (client) or payable (subcontract): current gross + VAT − deductions;
     negative when a correction lowers the work to date */
  net: string;
}
export type CertificateIssue = 'unknown-item' | 'quantity' | 'over-quantity' | 'over-ceiling' | 'rule';

const D = (v: string | number | null | undefined) => new Decimal(v ?? 0);
const round = (x: Decimal, dp: number) => x.toDecimalPlaces(dp, Decimal.ROUND_HALF_UP);

/* the amount to date of one line */
export function lineAmount(item: ContractItem, done: string, dp: number): Decimal {
  const total = D(item.quantity).times(item.unitPrice);
  return round(item.lumpSum ? total.times(done).div(100) : D(done).times(item.unitPrice), dp);
}

/* a deduction to date: rate × cumulative gross, never beyond its cap (the advance: never more than was advanced) */
export function deductionToDate(rule: DeductionRule, cumulativeGross: Decimal, dp: number): Decimal {
  const raw = round(cumulativeGross.times(rule.ratePct).div(100), dp);
  return rule.cap !== null && rule.cap !== undefined && raw.gt(rule.cap) ? round(D(rule.cap), dp) : raw;
}

export function ruleIssue(r: DeductionRule): boolean {
  try { return D(r.ratePct).lt(0) || D(r.ratePct).gt(100) || (r.cap !== null && r.cap !== undefined && D(r.cap).lt(0)); } catch { return true; }
}

/* the certificate: lines to date against the contract items, the previous certificate's line amounts and deductions
   to date, the rules and the ceiling (the contract amount plus approved revisions) */
export function certificate(input: {
  items: ContractItem[]; lines: CertificateLine[]; previousLines: Record<string, string>; previousDeductions: Record<string, string>;
  rules: DeductionRule[]; ceiling: string; decimals: number; quantityAllowancePct?: string;
}): { result: CertificateResult } | { issue: CertificateIssue; code?: string } {
  const dp = input.decimals;
  const byCode = new Map(input.items.map((i) => [i.code, i]));
  const lines: LineResult[] = [];
  for (const l of input.lines) {
    const item = byCode.get(l.code);
    if (!item) return { issue: 'unknown-item', code: l.code };
    let done: Decimal;
    try { done = D(l.done); } catch { return { issue: 'quantity', code: l.code }; }
    if (done.lt(0) || (item.lumpSum && done.gt(100))) return { issue: 'quantity', code: l.code };
    const allowed = item.lumpSum ? D(100) : D(item.quantity).times(D(100).plus(input.quantityAllowancePct ?? 0)).div(100);
    const over = done.gt(allowed);
    const amount = lineAmount(item, done.toString(), dp);
    const previous = round(D(input.previousLines[l.code]), dp);
    lines.push({ code: l.code, done: done.toString(), amount: amount.toString(), previous: previous.toString(), current: amount.minus(previous).toString(), over });
  }
  /* an item of the previous certificate left out keeps its amount to date (nothing is undone by omission) */
  for (const [code, prev] of Object.entries(input.previousLines)) {
    if (input.lines.some((l) => l.code === code)) continue;
    lines.push({ code, done: '', amount: round(D(prev), dp).toString(), previous: round(D(prev), dp).toString(), current: '0', over: false });
  }
  const over = lines.find((l) => l.over);
  if (over) return { issue: 'over-quantity', code: over.code };
  const cumulative = lines.reduce((t, l) => t.plus(l.amount), new Decimal(0));
  if (cumulative.gt(input.ceiling)) return { issue: 'over-ceiling' };
  const previous = lines.reduce((t, l) => t.plus(l.previous), new Decimal(0));
  if (input.rules.some(ruleIssue)) return { issue: 'rule' };
  const deductions = input.rules.map((r) => {
    const cum = deductionToDate(r, cumulative, dp);
    const prev = round(D(input.previousDeductions[r.code]), dp);
    return { code: r.code, kind: r.kind, cumulative: cum.toString(), previous: prev.toString(), current: cum.minus(prev).toString() };
  });
  const current = cumulative.minus(previous);
  const net = deductions.reduce((t, d) => (d.kind === 'vat' ? t.plus(d.current) : t.minus(d.current)), current);
  return { result: { lines, gross: { cumulative: cumulative.toString(), previous: previous.toString(), current: current.toString() }, deductions, net: net.toString() } };
}

/* the ceiling: the contract amount plus the approved revisions (an amendment may lower it) */
export const contractCeiling = (initial: string, approvedRevisions: string[]) => approvedRevisions.reduce((t, r) => t.plus(r), D(initial)).toString();

/* ------------------------------------------------------------------ posting by role (requestPosting, AUD-009 §5.2) */
export type { PostingRole } from './posting-roles';
export interface RoleLine { role: PostingRole; debit: string; credit: string }

const ROLE_OF: Record<ContractDirection, Record<DeductionKind, PostingRole>> = {
  /* with the client: a deduction is something the client keeps (an asset of ours), except the advance (it lowers what
     we received in advance) and VAT (owed to the state) */
  client: { retention: 'retention-receivable', insurance: 'insurance-receivable', advance: 'advance-received', wht: 'wht-receivable', vat: 'vat-output', other: 'other-deduction-receivable' },
  /* with a subcontractor: a deduction is something we keep (owed to them later or to the state), the advance lowers what
     we paid in advance, VAT is recoverable */
  subcontract: { retention: 'retention-payable', insurance: 'insurance-payable', advance: 'advance-paid', wht: 'wht-payable', vat: 'vat-input', other: 'other-deduction-payable' },
};

/* the lines of a certificate by role. Client: Dr receivable (net) and the deductions kept by the client, Cr revenue
   (gross) and VAT. Subcontract: Dr cost (gross) and VAT, Cr payable (net) and the deductions we keep. A negative
   amount (a correction) goes to the other side. */
export function certificateRoles(direction: ContractDirection, r: CertificateResult): RoleLine[] {
  const out: RoleLine[] = [];
  const put = (role: PostingRole, amount: Decimal, debitSide: boolean) => {
    if (amount.isZero()) return;
    const dr = debitSide === amount.gt(0);
    out.push({ role, debit: dr ? amount.abs().toString() : '0', credit: dr ? '0' : amount.abs().toString() });
  };
  const client = direction === 'client';
  put(client ? 'contract-receivable' : 'contract-payable', D(r.net), client);
  put(client ? 'contract-revenue' : 'contract-cost', D(r.gross.current), !client);
  for (const d of r.deductions) {
    const role = ROLE_OF[direction][d.kind];
    /* VAT sits with the gross (client: credit; subcontract: debit); the other deductions with the net */
    put(role, D(d.current), d.kind === 'vat' ? !client : client);
  }
  return out;
}

/* R-6 (F-11bc-refinements.md): the invoice an approved certificate (or the client's correction of it) is in finance.
   It is the certificate's own voucher seen as an invoice, so payment requests, allocation, aging and the tax invoice
   (F-12) work on certificates; it makes no voucher of its own. Its amounts are the frozen result's current amounts:
   one line (the work of the period), VAT as its tax, the other deductions by amount, payable = net. A negative net
   (a correction lowering the work) is a credit note of the same amounts turned positive; a zero net is no invoice. */
export interface CertificateInvoice {
  kind: 'sales' | 'purchase';
  credit: boolean;
  lines: { description: string; quantity: string; unitPrice: string; account: string; taxes: string[] }[];
  totals: { lines: { net: string }[]; net: string; taxes: { code: string; base: string; amount: string }[]; gross: string; deductions: { code: string; base: string; amount: string }[]; payable: string };
  payable: string;
}
export function certificateInvoice(direction: ContractDirection, r: CertificateResult, description: string, account: string): CertificateInvoice | null {
  const net = D(r.net);
  if (net.isZero()) return null;
  const s = net.isNegative() ? -1 : 1;
  const f = (v: Decimal | string) => D(v as string).times(s).toString();
  const gross = D(r.gross.current);
  const vat = r.deductions.filter((d) => d.kind === 'vat' && !D(d.current).isZero());
  const other = r.deductions.filter((d) => d.kind !== 'vat' && !D(d.current).isZero());
  const vatSum = vat.reduce((t, d) => t.plus(d.current), new Decimal(0));
  return {
    kind: direction === 'client' ? 'sales' : 'purchase',
    credit: s < 0,
    lines: [{ description: description.slice(0, 200), quantity: '1', unitPrice: f(gross), account, taxes: [] }],
    totals: {
      lines: [{ net: f(gross) }], net: f(gross),
      taxes: vat.map((d) => ({ code: d.code, base: f(gross), amount: f(d.current) })),
      gross: f(gross.plus(vatSum)),
      deductions: other.map((d) => ({ code: d.code, base: f(gross), amount: f(d.current) })),
      payable: f(net),
    },
    payable: f(net),
  };
}

/* R-3 and C-07 (F-11bc-refinements.md §3.1): an advance is paid or received in installments, each an invoice in finance
   (the same link as a certificate's, R-6). Its recovery on the certificates never goes beyond what was actually paid by
   the period's end: the advance rule's effective cap is the smaller of its own cap and that. When no installment is
   recorded in PAX (the advance was paid before, outside it), the rule's own cap stands. */
export function advanceCap(ruleCap: string | null | undefined, paidToDate: string | null): string | null {
  if (paidToDate === null) return ruleCap ?? null;
  if (ruleCap === null || ruleCap === undefined) return D(paidToDate).toString();
  return Decimal.min(D(ruleCap), D(paidToDate)).toString();
}
/* an installment's voucher by role: the client's advance is owed to us and held as received in advance; a
   subcontractor's is owed to them and held as paid in advance (both recovered by the certificates' advance deduction) */
export function advanceRoles(direction: ContractDirection, amount: string): RoleLine[] {
  const a = D(amount).abs().toString();
  return direction === 'client'
    ? [{ role: 'contract-receivable', debit: a, credit: '0' }, { role: 'advance-received', debit: '0', credit: a }]
    : [{ role: 'advance-paid', debit: a, credit: '0' }, { role: 'contract-payable', debit: '0', credit: a }];
}
/* its invoice in finance: one line, no tax or deduction, payable its amount */
export function advanceInvoice(direction: ContractDirection, amount: string, description: string, account: string): CertificateInvoice {
  const a = D(amount).toString();
  return { kind: direction === 'client' ? 'sales' : 'purchase', credit: false,
    lines: [{ description: description.slice(0, 200), quantity: '1', unitPrice: a, account, taxes: [] }],
    totals: { lines: [{ net: a }], net: a, taxes: [], gross: a, deductions: [], payable: a }, payable: a };
}

/* R-3 (F-11bc-refinements.md §3.1): the advance's guarantees. What the active guarantees linked to the installments still
   cover, against the advance outstanding (paid and not yet recovered): above it, a suggestion to reduce them to the
   outstanding (never automatic); nothing outstanding, they may be released; below it, what is short; one expiring within
   30 days (or expired) while something is outstanding, a reminder to extend it. Only the advance's own guarantees. */
export interface AdvanceGuarantee { current: string; expiresOn: string | null; state: 'active' | 'released' | 'forfeited' }
export interface AdvanceGuaranteeAdvice { cover: string; reduceTo: string | null; releasable: boolean; short: string | null; expiring: boolean }
export function advanceGuaranteeAdvice(outstanding: string, guarantees: readonly AdvanceGuarantee[], today: string): AdvanceGuaranteeAdvice {
  const out = Decimal.max(0, D(outstanding));
  const active = guarantees.filter((g) => g.state === 'active');
  const cover = active.reduce((t, g) => t.plus(g.current), new Decimal(0));
  const soon = new Date(Date.parse(`${today}T00:00:00Z`)); soon.setUTCDate(soon.getUTCDate() + 30);
  const limit = soon.toISOString().slice(0, 10);
  return {
    cover: cover.toString(),
    reduceTo: out.gt(0) && cover.gt(out) ? out.toString() : null,
    releasable: out.isZero() && cover.gt(0),
    short: cover.lt(out) ? out.minus(cover).toString() : null,
    expiring: out.gt(0) && active.some((g) => !!g.expiresOn && g.expiresOn <= limit),
  };
}
/* the guarantee that may back a contract's advance: of the same company, for an advance, given to the client or received
   from the subcontractor, still active and in the name of the contract's party */
export function advanceGuaranteeIssue(direction: ContractDirection, g: { purpose: string; direction: 'given' | 'received'; state: string; partyDetails: readonly (string | null)[] }, partyCode: string): 'purpose' | 'direction' | 'state' | 'party' | null {
  if (g.purpose !== 'advance') return 'purpose';
  if (g.direction !== (direction === 'client' ? 'given' : 'received')) return 'direction';
  if (g.state !== 'active') return 'state';
  if (!g.partyDetails.includes(partyCode)) return 'party';
  return null;
}

/* C-08 (F-11bc-refinements.md §3.2): the deposits held (retention, insurance) and their release. What is held of a
   kind is the sum of its deductions as booked (the approved certificates and the client's corrections, from their frozen
   results), less what was released; no separate balance table. A release is never above what is held. Its voucher moves
   the deposit back to the party's account (no second revenue or cost, AUD-008): with a subcontractor Dr the deposit
   payable / Cr the contract payable; with the client Dr the contract receivable / Cr the deposit receivable. */
export type ReleaseKind = 'retention' | 'insurance';
export function heldByKind(booked: Record<string, string>, rules: readonly { code: string; kind: DeductionKind }[]): Record<ReleaseKind, string> {
  const out = { retention: new Decimal(0), insurance: new Decimal(0) };
  for (const r of rules) if (r.kind === 'retention' || r.kind === 'insurance') out[r.kind] = out[r.kind].plus(booked[r.code] ?? 0);
  return { retention: out.retention.toString(), insurance: out.insurance.toString() };
}
export function depositReleaseIssue(held: string, released: string, amount: string): 'amount' | 'over-held' | null {
  let a: Decimal; try { a = new Decimal(amount); } catch { return 'amount'; }
  if (!a.isFinite() || a.lte(0)) return 'amount';
  return a.gt(D(held).minus(released)) ? 'over-held' : null;
}
/* how a deposit leaves (§3.2 «روش»): released to the party (paid back to the subcontractor, or claimed from the client);
   set against a debt of the subcontractor to us; forfeited (kept by us, or lost to the client); or, the subcontractor's
   insurance deposit with no clearance, paid to social security for them (note to article 38). Offset and the payment to
   social security are a subcontractor's; that payment is of the insurance deposit only and not once a clearance is
   approved (the deposit then goes back to the subcontractor). */
export type ReleaseMethod = 'release' | 'offset' | 'forfeit' | 'ssa';
export const RELEASE_METHODS: readonly ReleaseMethod[] = ['release', 'offset', 'forfeit', 'ssa'];
export function releaseMethodIssue(direction: ContractDirection, kind: ReleaseKind, method: ReleaseMethod, clearanceApproved: boolean): 'method' | 'method-direction' | 'method-kind' | 'ssa-cleared' | null {
  if (!RELEASE_METHODS.includes(method)) return 'method';
  if ((method === 'offset' || method === 'ssa') && direction !== 'subcontract') return 'method-direction';
  if (method === 'ssa' && kind !== 'insurance') return 'method-kind';
  if (method === 'ssa' && clearanceApproved) return 'ssa-cleared';
  return null;
}
export function releaseRoles(direction: ContractDirection, kind: ReleaseKind, amount: string, method: ReleaseMethod = 'release'): RoleLine[] {
  const a = D(amount).abs().toString();
  if (direction === 'client') {
    const dr: PostingRole = method === 'forfeit' ? 'deposit-forfeit' : 'contract-receivable';
    return [{ role: dr, debit: a, credit: '0' }, { role: ROLE_OF.client[kind], debit: '0', credit: a }];
  }
  const cr: PostingRole = method === 'offset' ? 'deposit-offset' : method === 'forfeit' ? 'deposit-forfeit' : method === 'ssa' ? 'ssa-payable' : 'contract-payable';
  return [{ role: ROLE_OF.subcontract[kind], debit: a, credit: '0' }, { role: cr, debit: '0', credit: a }];
}

/* C-09 (F-11bc-refinements.md §3.3): a subcontractor's final installment is not paid without a valid clearance of the
   same contract (the social-security clearance); its invoice in finance is held until then. Separate from the insurance
   deposit (AUD-008). A year after the contract's end with no clearance, a reminder (note to article 38). */
export function finalHeld(direction: ContractDirection, finalInstallment: boolean, clearanceApproved: boolean): boolean {
  return direction === 'subcontract' && finalInstallment && !clearanceApproved;
}
/* one clearance letter often names several contracts of the same subcontractor (§3.3 «دامنه»): it may cover other
   subcontracts of the same company with the same party, never the contract itself twice */
export function clearanceScopeIssue(main: { id: string; legalEntityId: string; partyCode: string; direction: ContractDirection }, other: { id: string; legalEntityId: string; partyCode: string; direction: ContractDirection }): 'same' | 'direction' | 'entity' | 'party' | null {
  if (other.id === main.id) return 'same';
  if (other.direction !== 'subcontract' || main.direction !== 'subcontract') return 'direction';
  if (other.legalEntityId !== main.legalEntityId) return 'entity';
  if (other.partyCode !== main.partyCode) return 'party';
  return null;
}
export function clearanceOverdue(endsOn: string | null, today: string, clearanceApproved: boolean): boolean {
  if (clearanceApproved || !endsOn) return false;
  const due = new Date(Date.parse(`${endsOn}T00:00:00Z`)); due.setUTCFullYear(due.getUTCFullYear() + 1);
  return today >= due.toISOString().slice(0, 10);
}
