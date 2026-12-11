/* Contracts (F-11a, ADR-090): the pure rules of a progress certificate, in either direction (with the client: revenue;
   with a subcontractor: cost). A certificate is cumulative: each line carries the quantity done to date, and only the
   difference from the previous certificate is booked. The deductions are cumulative too: each is computed on the
   cumulative gross, capped, rounded once to the book's decimals, and the difference from what was deducted before is
   this certificate's part (no drift from rounding each period). Nothing here touches a database. */
import Decimal from 'decimal.js';

export type ContractDirection = 'client' | 'subcontract';
export type ContractKind = 'unit-price' | 'lump-sum' | 'price-list' | 'cost-plus';
/* retention: good performance; insurance: social insurance deposit (Iran, art. 38); advance: recovery of the advance;
   wht: tax withheld; vat: added on top; other: penalties, materials supplied, lodging… (deducted) */
export type DeductionKind = 'retention' | 'insurance' | 'advance' | 'wht' | 'vat' | 'other';

export interface ContractItem { code: string; unit: string; quantity: string; unitPrice: string; lumpSum?: boolean }
/* a line of a certificate: the quantity done to date (a lump-sum item: the percentage done to date, 0..100) */
export interface CertificateLine { code: string; done: string }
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
export type PostingRole =
  | 'contract-receivable' | 'contract-revenue' | 'contract-payable' | 'contract-cost'
  | 'retention-receivable' | 'retention-payable' | 'insurance-receivable' | 'insurance-payable'
  | 'advance-received' | 'advance-paid' | 'wht-receivable' | 'wht-payable' | 'vat-output' | 'vat-input'
  | 'other-deduction-receivable' | 'other-deduction-payable';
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

/* the default account of each role by the book's standard (a company changes them in its posting rules) */
export const DEFAULT_ROLE_ACCOUNTS: Record<'ir' | 'fr', Record<PostingRole, string>> = {
  ir: {
    'contract-receivable': '111205', 'contract-revenue': '411010', 'contract-payable': '211001', 'contract-cost': '511103',
    'retention-receivable': '111206', 'retention-payable': '211106', 'insurance-receivable': '111207', 'insurance-payable': '211109',
    'advance-received': '211202', 'advance-paid': '111502', 'wht-receivable': '111503', 'wht-payable': '211108',
    'vat-output': '211105', 'vat-input': '111305', 'other-deduction-receivable': '111301', 'other-deduction-payable': '211110',
  },
  /* France: the accounts of the present chart; retenue, avances and autoliquidation get their own accounts with the French
     posting rules (F-14) */
  fr: {
    'contract-receivable': '411000', 'contract-revenue': '704000', 'contract-payable': '401000', 'contract-cost': '604000',
    'retention-receivable': '467000', 'retention-payable': '467000', 'insurance-receivable': '467000', 'insurance-payable': '467000',
    'advance-received': '467000', 'advance-paid': '467000', 'wht-receivable': '467000', 'wht-payable': '467000',
    'vat-output': '445710', 'vat-input': '445660', 'other-deduction-receivable': '467000', 'other-deduction-payable': '467000',
  },
};
