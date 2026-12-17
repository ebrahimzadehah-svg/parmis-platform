/* Iranian tax and statutory rules, step F-12 (docs/research/rnd/F-12-iran-tax.md; ADR-088; ADR-098). Pure, exact
   decimals, no I/O. Every legal number and deadline comes in as dated data (the library's legal rules, each with its
   source and whether it is a draft), never a constant here: this file only says how a rule is read and applied.
   PAX gives no tax advice and sends nothing: these rules prepare records, drafts and files for people to check.
   Contents: legal rules by date; dated rates; the identifiers of the tax system (national ID, legal ID, postal code,
   goods or service ID) checked before issue; the unique tax number; the chain of e-invoice records (original,
   correction, cancellation, return) and their receipts; the purchase inbox matched with the books and the input credit
   it gives; the quarterly VAT return; the quarterly transactions file of article 169 (AUD-008's four classes); the
   legal reserve and the tax provision of the year end; the statutory journal in pages; the tax calendar. */
import Decimal from 'decimal.js';
import { dn2iso, dn2j, iso2dn, j2dn, jMonthLen } from './legacy/dates.js';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
type Dec = InstanceType<typeof D>;
const dec = (v: string | number | null | undefined) => { try { return new D(v ?? 0); } catch { return new D(0); } };
const fix = (v: Dec, decimals: number) => v.toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals);
const addDays = (iso: string, n: number) => dn2iso(iso2dn(iso)! + n);

/* ---------------------------------------------------------------- legal rules (dated data) */
export type TaxRuleUnit = 'percent' | 'days' | 'months' | 'fraction' | 'date' | 'code';
export type TaxRuleStatus = 'source-read' | 'draft';
/* one rule of the register (docs/research/rnd/LEGAL-REGISTER-1405.md): a new circular is a new row from its date, never
   an edit; `period` makes a row apply to one tax period only (an extension of a deadline, for example) */
export interface TaxRule {
  id: string; key: string; value: string; unit: TaxRuleUnit; from: string; to: string | null; period?: string | null;
  source: string; url: string | null; confidence: 'high' | 'medium' | 'low'; status: TaxRuleStatus; note: string | null;
}
/* the keys F-12 reads; a missing key is "no rule", never a value made up here */
export const IR_TAX_RULE_KEYS = ['ir.vat-rate', 'ir.einvoice-send-days', 'ir.einvoice-followup-days', 'ir.inbox-reply-days', 'ir.vat-return-due-months', 'ir.vat-return-due', 'ir.ttms-due-days', 'ir.ttms-due', 'ir.corporate-tax-rate', 'ir.legal-reserve-fraction', 'ir.legal-reserve-cap'] as const;
export type IrTaxRuleKey = (typeof IR_TAX_RULE_KEYS)[number];

/* the rule of a key on a date: a row for this period first, else the dated row in force (the latest that began by then) */
export function ruleAt(rules: readonly TaxRule[], key: string, date: string, period?: string | null): TaxRule | null {
  const own = rules.filter((r) => r.key === key);
  if (period) { const p = own.find((r) => r.period === period); if (p) return p; }
  const live = own.filter((r) => !r.period && r.from <= date && (r.to === null || date <= r.to)).sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  return live[live.length - 1] ?? null;
}
/* the dated periods of one rule key, for a rate table */
export const rulePeriods = (rules: readonly TaxRule[], key: string): TaxRule[] => rules.filter((r) => r.key === key && !r.period).sort((a, b) => (a.from < b.from ? -1 : 1));

/* ---------------------------------------------------------------- dated rates (T-01) */
export interface RatePeriod { rate: string; from: string; to: string | null; origin: 'library' | 'company'; ref: string }
/* the rate of a date: among the periods in force that day, the one that began last; the company's own row wins a tie
   with the library's. null: no rate covers the date (issue refused, "no-rate-for-date") */
export function rateAt(periods: readonly RatePeriod[], date: string): RatePeriod | null {
  const live = periods.filter((p) => p.from <= date && (p.to === null || date <= p.to));
  live.sort((a, b) => (a.from !== b.from ? (a.from < b.from ? -1 : 1) : a.origin === b.origin ? 0 : a.origin === 'library' ? -1 : 1));
  return live[live.length - 1] ?? null;
}

/* ---------------------------------------------------------------- identifiers checked before issue (T-02) */
const FA = '۰۱۲۳۴۵۶۷۸۹'; const AR = '٠١٢٣٤٥٦٧٨٩';
/* Persian and Arabic-Indic digits are the same values as Latin ones; spaces and dashes are left out */
export const idDigits = (s: string | null | undefined): string => String(s ?? '').replace(/[۰-۹]/g, (c) => String(FA.indexOf(c))).replace(/[٠-٩]/g, (c) => String(AR.indexOf(c))).replace(/[\s\-‌]/g, '');

/* national ID of a natural person: 10 digits, the last a check digit (weights 10…2, modulo 11) */
export function nationalIdValid(raw: string | null | undefined): boolean {
  const s = idDigits(raw);
  if (!/^\d{10}$/.test(s) || /^(\d)\1{9}$/.test(s)) return false;
  const sum = [...s.slice(0, 9)].reduce((a, c, i) => a + Number(c) * (10 - i), 0);
  const r = sum % 11; const check = Number(s[9]);
  return r < 2 ? check === r : check === 11 - r;
}
/* national ID of a legal person (شناسه‌ی ملی): 11 digits, the last a check digit over the first ten, each raised by the
   tenth digit plus two and weighted 29, 27, 23, 19, 17 (twice), modulo 11 (10 reads as 0) */
export function legalIdValid(raw: string | null | undefined): boolean {
  const s = idDigits(raw);
  if (!/^\d{11}$/.test(s) || s.slice(3, 9) === '000000') return false;
  const k = Number(s[9]) + 2; const w = [29, 27, 23, 19, 17, 29, 27, 23, 19, 17];
  let r = [...s.slice(0, 10)].reduce((a, c, i) => a + (Number(c) + k) * w[i]!, 0) % 11;
  if (r === 10) r = 0;
  return r === Number(s[10]);
}
/* postal code: 10 digits (not one digit ten times); the tax system checks the rest against its own register */
export const postalCodeValid = (raw: string | null | undefined) => { const s = idDigits(raw); return /^\d{10}$/.test(s) && !/^(\d)\1{9}$/.test(s); };
/* goods or service ID of the tax system's list: 13 digits */
export const itemIdValid = (raw: string | null | undefined) => /^\d{13}$/.test(idDigits(raw));
/* the tax memory ID given to the taxpayer: six letters or digits */
export const memoryIdValid = (raw: string | null | undefined) => /^[A-Z0-9]{6}$/.test(String(raw ?? '').trim().toUpperCase());

export const BUYER_TYPES = ['natural', 'legal', 'civil-partnership', 'foreign', 'final-consumer'] as const;
export type BuyerType = (typeof BUYER_TYPES)[number];
export interface BuyerFacts { type: BuyerType | null; nationalId: string | null; postalCode: string | null }
export type TaxDocIssue = 'buyer-type' | 'buyer-id-missing' | 'national-id-checksum' | 'legal-id-checksum' | 'postal-code' | 'item-id' | 'no-rate-for-date';
export interface PreIssue { type: 1 | 2; issues: { path: string; issue: TaxDocIssue }[]; notes: 'no-credit-for-buyer'[] }
/* what a sales invoice needs before it is issued to the tax system: a final consumer without a valid national ID gets a
   type-2 invoice (it gives the buyer no tax credit); everyone else a type-1 one, with the buyer's valid ID and postal
   code; every line its goods or service ID */
export function preIssueCheck(buyer: BuyerFacts, lines: readonly { itemId?: string | null }[]): PreIssue {
  const issues: PreIssue['issues'] = []; const notes: PreIssue['notes'] = [];
  const id = idDigits(buyer.nationalId);
  let type: 1 | 2 = 1;
  if (buyer.type === 'final-consumer' && !nationalIdValid(id)) { type = 2; notes.push('no-credit-for-buyer'); }
  else if (!buyer.type) issues.push({ path: 'buyer.type', issue: 'buyer-type' });
  else if (!id) issues.push({ path: 'buyer.nationalId', issue: 'buyer-id-missing' });
  else if ((buyer.type === 'natural' || buyer.type === 'final-consumer') && !nationalIdValid(id)) issues.push({ path: 'buyer.nationalId', issue: 'national-id-checksum' });
  else if ((buyer.type === 'legal' || buyer.type === 'civil-partnership') && !legalIdValid(id)) issues.push({ path: 'buyer.nationalId', issue: 'legal-id-checksum' });
  if (type === 1 && buyer.type !== 'foreign' && !postalCodeValid(buyer.postalCode)) issues.push({ path: 'buyer.postalCode', issue: 'postal-code' });
  if (type === 2 && buyer.postalCode && !postalCodeValid(buyer.postalCode)) issues.push({ path: 'buyer.postalCode', issue: 'postal-code' });
  lines.forEach((l, i) => { if (!itemIdValid(l.itemId)) issues.push({ path: `lines.${i}.itemId`, issue: 'item-id' }); });
  return { type, issues, notes };
}

/* ---------------------------------------------------------------- the unique tax number */
const VD = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 2, 3, 4, 0, 6, 7, 8, 9, 5], [2, 3, 4, 0, 1, 7, 8, 9, 5, 6], [3, 4, 0, 1, 2, 8, 9, 5, 6, 7], [4, 0, 1, 2, 3, 9, 5, 6, 7, 8], [5, 9, 8, 7, 6, 0, 4, 3, 2, 1], [6, 5, 9, 8, 7, 1, 0, 4, 3, 2], [7, 6, 5, 9, 8, 2, 1, 0, 4, 3], [8, 7, 6, 5, 9, 3, 2, 1, 0, 4], [9, 8, 7, 6, 5, 4, 3, 2, 1, 0]];
const VP = [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 5, 7, 6, 2, 8, 3, 0, 9, 4], [5, 8, 0, 3, 7, 9, 6, 1, 4, 2], [8, 9, 1, 6, 0, 4, 3, 5, 2, 7], [9, 4, 5, 3, 1, 2, 6, 8, 7, 0], [4, 2, 8, 6, 5, 7, 3, 9, 0, 1], [2, 7, 9, 3, 8, 0, 6, 4, 1, 5], [7, 0, 4, 6, 9, 1, 3, 2, 5, 8]];
const VI = [0, 4, 3, 2, 1, 5, 6, 7, 8, 9];
/* the Verhoeff check digit of a string of digits */
export function verhoeffDigit(digits: string): number {
  let c = 0;
  [...digits].reverse().forEach((ch, i) => { c = VD[c]![VP[(i + 1) % 8]![Number(ch)]!]!; });
  return VI[c]!;
}
export const verhoeffValid = (digits: string) => { let c = 0; [...digits].reverse().forEach((ch, i) => { c = VD[c]![VP[i % 8]![Number(ch)]!]!; }); return c === 0; };
/* the 22-character unique tax number, made once when the record is made and never changed: the memory ID (6), the day
   since 1970-01-01 in hexadecimal (5), the serial in hexadecimal (10) and a Verhoeff check digit over the decimal form
   (each letter of the memory ID by its character code, the day on 6 digits, the serial on 12). As the published
   technical guide describes it; checked against the guide again before any direct sending is switched on (ADR-088). */
export function taxNumber(memoryId: string, isoDate: string, serial: number): string {
  const mem = memoryId.trim().toUpperCase();
  if (!memoryIdValid(mem)) throw new Error('memory-id');
  if (!Number.isInteger(serial) || serial < 1 || serial > 0xffffffffff) throw new Error('serial');
  const day = Math.floor(Date.UTC(Number(isoDate.slice(0, 4)), Number(isoDate.slice(5, 7)) - 1, Number(isoDate.slice(8, 10))) / 86_400_000);
  const decimal = [...mem].map((c) => (/\d/.test(c) ? c : String(c.charCodeAt(0)))).join('') + String(day).padStart(6, '0') + String(serial).padStart(12, '0');
  return `${mem}${day.toString(16).padStart(5, '0')}${serial.toString(16).padStart(10, '0')}${verhoeffDigit(decimal)}`.toUpperCase();
}
/* the tax number in readable groups (memory, day, serial, check) */
export const taxNumberGroups = (t: string) => (t.length === 22 ? [t.slice(0, 6), t.slice(6, 11), t.slice(11, 21), t.slice(21)] : [t]);

/* ---------------------------------------------------------------- e-invoice records and their chain (T-03, T-04) */
export const EDOC_SUBJECTS = ['original', 'correction', 'cancellation', 'return'] as const;
export type EdocSubject = (typeof EDOC_SUBJECTS)[number];
export const EDOC_STATES = ['ready', 'sent', 'accepted', 'rejected', 'withdrawn'] as const;
export type EdocState = (typeof EDOC_STATES)[number];
export type EdocFollowUp = { subject: EdocSubject | null; withdraw: boolean } | { refused: 'original-not-accepted' | 'awaiting-receipt' | 'original-withdrawn' };
/* what a credit note of an invoice becomes in the tax system. A correction, cancellation or return refers to an original
   the system has accepted. An original never sent (ready) or refused by the system (rejected) is not there to correct:
   a full credit withdraws it (nothing is sent for it), a partial one waits for the original to be accepted. An original
   sent and waiting for its receipt waits for the receipt first. */
export function followUpOf(original: EdocState, full: boolean, asked: 'correction' | 'return' | null): EdocFollowUp {
  if (original === 'withdrawn') return { refused: 'original-withdrawn' };
  if (original === 'sent') return { refused: 'awaiting-receipt' };
  if (original === 'accepted') return { subject: full ? (asked === 'return' ? 'return' : 'cancellation') : (asked ?? 'correction'), withdraw: false };
  return full ? { subject: null, withdraw: true } : { refused: 'original-not-accepted' };
}
export type EdocAction = 'export' | 'unexport' | 'receipt' | 'prepare-again';
/* the actions each state allows (a record with open issues is not exported) */
export function edocCan(state: EdocState, action: EdocAction, hasIssues = false): boolean {
  if (action === 'export') return state === 'ready' && !hasIssues;
  if (action === 'unexport') return state === 'sent';
  if (action === 'receipt') return state === 'sent' || state === 'ready' || state === 'accepted' || state === 'rejected';
  return state === 'rejected';
}
export interface Receipt { status: 'accepted' | 'rejected'; reference: string | null; reason: string | null }
/* a receipt of the tax system on a record: the same receipt again changes nothing; an accepted record never turns
   rejected (a different answer is a conflict for a person to look at); a rejected record accepted later is accepted */
export function applyReceipt(cur: { state: EdocState; reference: string | null }, r: Receipt): { next: EdocState; change: 'applied' | 'duplicate' | 'conflict' } {
  if (cur.state === 'withdrawn') return { next: cur.state, change: 'conflict' };
  if (cur.state === 'accepted') return r.status === 'accepted' && (r.reference ?? null) === (cur.reference ?? null) ? { next: 'accepted', change: 'duplicate' } : { next: 'accepted', change: 'conflict' };
  if (cur.state === 'rejected' && r.status === 'rejected') return { next: 'rejected', change: 'duplicate' };
  return { next: r.status, change: 'applied' };
}
/* the system's reason for a refusal in plain words: which record to correct (the page links to its field) */
export type RejectionHint = 'buyer-postal-code' | 'buyer-id' | 'item-id' | 'tax-number' | 'amount' | 'date' | 'other';
export function rejectionHint(reason: string | null | undefined): RejectionHint {
  const s = String(reason ?? '').toLowerCase();
  if (/کد ?پستی|postal|\bbpc\b/.test(s)) return 'buyer-postal-code';
  if (/شناسه ?(ی )?ملی|کد ?ملی|national|\btinb\b|\bbid\b|economic|اقتصادی/.test(s)) return 'buyer-id';
  if (/شناسه ?(ی )?کالا|خدمت|\bsstid\b|item/.test(s)) return 'item-id';
  if (/taxid|شماره ?(ی )?منحصر|unique/.test(s)) return 'tax-number';
  if (/مبلغ|amount|\btbill\b|\btvam\b|جمع/.test(s)) return 'amount';
  if (/تاریخ|date|\bindatim\b/.test(s)) return 'date';
  return 'other';
}

/* the content of an e-invoice record: what the tax system receives, frozen when the record is made (ADR-066: an issued
   invoice never changes; a correction is a new record) */
export interface EdocLine { itemId: string | null; unit: string | null; description: string; quantity: string; unitPrice: string; amount: string; discount: string; net: string; rate: string; vat: string; exempt: 'exempt' | 'out-of-scope' | null }
export interface EdocContent {
  schema: 'ir-einvoice@1'; type: 1 | 2; pattern: 'sales' | 'contracting'; subject: EdocSubject; issueDate: string; invoiceLabel: string;
  seller: { name: string; legalId: string | null; economicCode: string | null; branch: string | null };
  buyer: { code: string; name: string; type: BuyerType | null; nationalId: string | null; economicCode: string | null; postalCode: string | null; branch: string | null } | null;
  lines: EdocLine[]; totals: { amount: string; discount: string; net: string; vat: string; total: string };
  refTaxNumber: string | null;
}
/* the lines of a record from an invoice's lines and totals: the tax of a line is its share of the invoice's tax at the
   rate of the issue date (the last taxed line takes the rounding rest, so the lines add up to the invoice) */
export function edocLines(lines: readonly { description: string; quantity: string; unitPrice: string; discount?: string | null; itemId?: string | null; unit?: string | null; exempt?: 'exempt' | 'out-of-scope' | null; taxes: string[] }[], nets: readonly string[], vat: { code: string; rate: string; amount: string } | null, decimals: number, sign: 1 | -1 = 1): EdocLine[] {
  const taxed = lines.map((l, i) => (vat && l.taxes.includes(vat.code) ? i : -1)).filter((i) => i >= 0);
  let left = vat ? dec(vat.amount) : new D(0);
  return lines.map((l, i) => {
    const net = dec(nets[i]); const amount = dec(l.quantity).times(dec(l.unitPrice)).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
    let v = new D(0);
    if (vat && taxed.includes(i)) { v = i === taxed[taxed.length - 1] ? left : net.times(vat.rate).div(100).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP); left = left.minus(v); }
    const s = (x: Dec) => fix(x.times(sign), decimals);
    return { itemId: l.itemId ? idDigits(l.itemId) : null, unit: l.unit ?? null, description: l.description, quantity: l.quantity, unitPrice: l.unitPrice, amount: s(amount), discount: s(amount.minus(net)), net: s(net), rate: vat && taxed.includes(i) ? vat.rate : '0', vat: s(v), exempt: l.exempt ?? null };
  });
}
export function edocTotals(lines: readonly EdocLine[], decimals: number): EdocContent['totals'] {
  const sum = (k: 'amount' | 'discount' | 'net' | 'vat') => lines.reduce((a, l) => a.plus(dec(l[k])), new D(0));
  return { amount: fix(sum('amount'), decimals), discount: fix(sum('discount'), decimals), net: fix(sum('net'), decimals), vat: fix(sum('vat'), decimals), total: fix(sum('net').plus(sum('vat')), decimals) };
}
/* the export mapping of the manual adapter, kept apart from the record (ADR-088). DRAFT: the field names follow the tax
   system's published data dictionary as reproduced by public guides; a pattern number not found in a source stays empty
   for the person to choose when uploading (LR-TAX-04) */
export const MOADIAN_MAPPING = { version: 'ir-moadian-draft-1', status: 'draft' as TaxRuleStatus, subject: { original: 1, correction: 2, cancellation: 3, return: 4 } as Record<EdocSubject, number> };
export function moadianRows(doc: { taxNumber: string | null; content: EdocContent }, patternCode: (p: EdocContent['pattern']) => string | null): Record<string, string | number | null>[] {
  const c = doc.content;
  const head = { taxid: doc.taxNumber, indatim: c.issueDate, inty: c.type, inp: patternCode(c.pattern), ins: MOADIAN_MAPPING.subject[c.subject], irtaxid: c.refTaxNumber, inno: c.invoiceLabel, tins: c.seller.legalId, tob: c.buyer?.type ?? null, bid: c.buyer?.nationalId ?? null, tinb: c.buyer?.economicCode ?? c.buyer?.nationalId ?? null, bpc: c.buyer?.postalCode ?? null, bbc: c.buyer?.branch ?? null, tprdis: c.totals.amount, tdis: c.totals.discount, tadis: c.totals.net, tvam: c.totals.vat, tbill: c.totals.total };
  return c.lines.map((l) => ({ ...head, sstid: l.itemId, sstt: l.description, mu: l.unit, am: l.quantity, fee: l.unitPrice, prdis: l.amount, dis: l.discount, adis: l.net, vra: l.rate, vam: l.vat, tsstam: fix(dec(l.net).plus(dec(l.vat)), 0) }));
}
/* the tax system stand-in used by the tests (ADR-088: no real sending): it refuses what the real one would refuse on
   these checks, and accepts the rest */
export function simulateTaxSystem(doc: { taxNumber: string | null; content: EdocContent }, ref: string): Receipt {
  const c = doc.content;
  if (!doc.taxNumber || doc.taxNumber.length !== 22) return { status: 'rejected', reference: null, reason: 'taxid invalid' };
  if (c.type === 1 && c.buyer && c.buyer.type !== 'foreign' && !postalCodeValid(c.buyer.postalCode)) return { status: 'rejected', reference: null, reason: 'کد پستی خریدار نامعتبر است (bpc)' };
  if (c.lines.some((l) => !itemIdValid(l.itemId))) return { status: 'rejected', reference: null, reason: 'شناسه‌ی کالا یا خدمت نامعتبر است (sstid)' };
  return { status: 'accepted', reference: ref, reason: null };
}

/* ---------------------------------------------------------------- the purchase inbox (T-05) */
export interface InboxRow { taxNumber: string; sellerId: string; sellerName: string | null; date: string; net: string; vat: string; type: 1 | 2 | 3 }
export interface PurchaseFacts { id: string; label: string; sellerIds: string[]; reference: string | null; date: string; net: string; vat: string }
export type InboxSuggestion = 'accept' | 'reject-amount' | 'create-draft';
export interface InboxMatch { taxNumber: string; invoiceId: string | null; kind: 'exact' | 'amount-differs' | 'none'; why: ('tax-number' | 'seller' | 'date' | 'amount')[]; suggestion: InboxSuggestion; difference: { net: string; vat: string } | null }
const near = (a: string, b: string, days: number) => Math.abs((iso2dn(a) ?? 0) - (iso2dn(b) ?? 0)) <= days;
/* each inbox invoice with the books' purchase invoice it is: by the tax number written on the purchase invoice, else by
   the seller and a date within three days; exact when the amount and tax agree (suggest accept), else the difference
   (suggest refusing, reason "amount"); not in the books: suggest a draft purchase invoice from its data. Each purchase
   invoice pairs once. The purchase invoices with tax that no inbox invoice is are listed apart (credit waiting). */
export function matchInbox(rows: readonly InboxRow[], purchases: readonly PurchaseFacts[]): { matches: InboxMatch[]; onlyInBooks: PurchaseFacts[] } {
  const used = new Set<string>();
  const norm = (s: string | null) => idDigits(s).toUpperCase();
  const matches = rows.map((r): InboxMatch => {
    const tn = norm(r.taxNumber); const sid = idDigits(r.sellerId);
    let p = purchases.find((x) => !used.has(x.id) && x.reference && norm(x.reference) === tn);
    const why: InboxMatch['why'] = [];
    if (p) why.push('tax-number');
    else {
      const cands = purchases.filter((x) => !used.has(x.id) && x.sellerIds.map(idDigits).includes(sid) && near(x.date, r.date, 3));
      p = cands.find((x) => dec(x.net).eq(dec(r.net))) ?? cands.sort((a, b) => dec(a.net).minus(r.net).abs().cmp(dec(b.net).minus(r.net).abs()))[0];
      if (p) why.push('seller', 'date');
    }
    if (!p) return { taxNumber: r.taxNumber, invoiceId: null, kind: 'none', why: [], suggestion: 'create-draft', difference: null };
    used.add(p.id);
    const same = dec(p.net).eq(dec(r.net)) && dec(p.vat).eq(dec(r.vat));
    if (same) why.push('amount');
    return { taxNumber: r.taxNumber, invoiceId: p.id, kind: same ? 'exact' : 'amount-differs', why, suggestion: same ? 'accept' : 'reject-amount', difference: same ? null : { net: dec(r.net).minus(dec(p.net)).toString(), vat: dec(r.vat).minus(dec(p.vat)).toString() } };
  });
  return { matches, onlyInBooks: purchases.filter((p) => !used.has(p.id) && !dec(p.vat).isZero()) };
}
export type CreditState = 'deductible' | 'pending' | 'not-deductible';
export type CreditReason = 'accepted-type-1' | 'not-in-inbox' | 'undecided' | 'rejected' | 'not-type-1' | 'outside-system' | 'no-tax';
/* the input credit of a purchase invoice: only a type-1 invoice of the seller in the tax system that the company accepted
   in its inbox gives a credit; until then it waits, and a refused or type-2/3 one gives none */
export function creditOf(vat: string, inbox: { decision: 'accept' | 'reject' | null; type: 1 | 2 | 3 } | null, outsideSystem: boolean): { state: CreditState; reason: CreditReason } {
  if (dec(vat).isZero()) return { state: 'not-deductible', reason: 'no-tax' };
  if (!inbox) return outsideSystem ? { state: 'not-deductible', reason: 'outside-system' } : { state: 'pending', reason: 'not-in-inbox' };
  if (inbox.decision === 'reject') return { state: 'not-deductible', reason: 'rejected' };
  if (inbox.type !== 1) return { state: 'not-deductible', reason: 'not-type-1' };
  return inbox.decision === 'accept' ? { state: 'deductible', reason: 'accepted-type-1' } : { state: 'pending', reason: 'undecided' };
}
/* a deadline today: open, near (within `warn` days) or past */
export function deadlineState(due: string | null, today: string, warn = 3): 'open' | 'near' | 'overdue' | 'none' {
  if (!due) return 'none';
  const left = (iso2dn(due) ?? 0) - (iso2dn(today) ?? 0);
  return left < 0 ? 'overdue' : left <= warn ? 'near' : 'open';
}
export const daysAfter = (iso: string, days: string | number | null | undefined) => (days === null || days === undefined || days === '' ? null : addDays(iso, Number(days)));

/* ---------------------------------------------------------------- quarters (Persian year) */
export interface Quarter { key: string; year: number; q: 1 | 2 | 3 | 4; from: string; to: string }
export function quarterOf(iso: string): Quarter { const [jy, jm] = dn2j(iso2dn(iso)!) as [number, number, number]; return quarterByKey(`${jy}-Q${Math.ceil(jm / 3)}`)!; }
export function quarterByKey(key: string): Quarter | null {
  const m = /^(\d{4})-Q([1-4])$/.exec(key); if (!m) return null;
  const year = Number(m[1]); const q = Number(m[2]) as 1 | 2 | 3 | 4; const m0 = (q - 1) * 3 + 1;
  return { key, year, q, from: dn2iso(j2dn(year, m0, 1)), to: dn2iso(j2dn(year, m0 + 2, jMonthLen(year, m0 + 2))) };
}
export const previousQuarter = (key: string) => { const x = quarterByKey(key)!; return x.q === 1 ? `${x.year - 1}-Q4` : `${x.year}-Q${x.q - 1}`; };
/* the end of the Persian month `months` after the quarter's last month */
function monthEndAfter(qt: Quarter, months: number): string { let y = qt.year; let m = qt.q * 3 + months; while (m > 12) { m -= 12; y += 1; } return dn2iso(j2dn(y, m, jMonthLen(y, m))); }
export interface TaxDeadline { kind: 'vat-return' | 'ttms'; period: string; due: string | null; rule: string | null; extended: boolean; status: TaxRuleStatus | null }
/* the deadlines of a quarter from the rules: the VAT return (end of the month N months after the quarter) and the
   transactions file (N days after the quarter), each replaced by a row of that period when a circular extended it */
export function quarterDeadlines(rules: readonly TaxRule[], key: string): TaxDeadline[] {
  const qt = quarterByKey(key)!;
  const vatExt = ruleAt(rules, 'ir.vat-return-due', qt.to, key); const vatM = ruleAt(rules, 'ir.vat-return-due-months', qt.to);
  const ttExt = ruleAt(rules, 'ir.ttms-due', qt.to, key); const ttD = ruleAt(rules, 'ir.ttms-due-days', qt.to);
  return [
    vatExt?.period === key ? { kind: 'vat-return', period: key, due: vatExt.value, rule: vatExt.id, extended: true, status: vatExt.status } : { kind: 'vat-return', period: key, due: vatM ? monthEndAfter(qt, Number(vatM.value)) : null, rule: vatM?.id ?? null, extended: false, status: vatM?.status ?? null },
    ttExt?.period === key ? { kind: 'ttms', period: key, due: ttExt.value, rule: ttExt.id, extended: true, status: ttExt.status } : { kind: 'ttms', period: key, due: ttD ? addDays(qt.to, Number(ttD.value)) : null, rule: ttD?.id ?? null, extended: false, status: ttD?.status ?? null },
  ];
}

/* ---------------------------------------------------------------- the quarterly VAT return (T-06) */
export const IR_VAT_FORM = 'ir-vat-quarter';
export const VAT_ADJUSTABLE = ['output-vat', 'input-deductible', 'carried'] as const;
export interface VatReturnIn {
  sales: readonly { id: string; label: string; net: string; vat: string; registered: boolean }[];
  purchases: readonly { id: string; label: string; party: string; net: string; vat: string; credit: CreditState; reason: CreditReason }[];
  carried: string; ledger: { output: string; input: string }; adjustments: Readonly<Record<string, string>>; decimals: number;
}
/* output tax from the quarter's issued sales (credit notes negative); input tax only from the purchases whose credit is
   deductible; the credit carried from the quarter before; payable = output − deductible input − carried, or a credit to
   carry when negative. An adjusted line (with its reason, kept by the service) replaces its computed figure. The
   difference with the books: the input tax account against the deductible input, with the invoices still waiting. */
export function vatReturn(x: VatReturnIn) {
  const f = (v: Dec) => fix(v, x.decimals);
  const sum = <T>(a: readonly T[], g: (t: T) => string) => a.reduce((s, t) => s.plus(dec(g(t))), new D(0));
  const pick = (k: string, v: Dec) => (x.adjustments[k] !== undefined ? dec(x.adjustments[k]) : v);
  const computed = { 'sales-net': sum(x.sales, (s) => s.net), 'output-vat': sum(x.sales, (s) => s.vat), 'purchases-net': sum(x.purchases, (p) => p.net), 'input-total': sum(x.purchases, (p) => p.vat),
    'input-deductible': sum(x.purchases.filter((p) => p.credit === 'deductible'), (p) => p.vat), 'input-pending': sum(x.purchases.filter((p) => p.credit === 'pending'), (p) => p.vat), carried: dec(x.carried) };
  const output = pick('output-vat', computed['output-vat']); const input = pick('input-deductible', computed['input-deductible']); const carried = pick('carried', computed.carried);
  const net = output.minus(input).minus(carried);
  const values: Record<string, string> = { ...Object.fromEntries(Object.entries(computed).map(([k, v]) => [k, f(v)])), 'output-vat': f(output), 'input-deductible': f(input), carried: f(carried), payable: f(D.max(net, 0)), 'credit-next': f(D.max(net.neg(), 0)) };
  const pending = x.purchases.filter((p) => p.credit !== 'deductible' && !dec(p.vat).isZero());
  return {
    values, computed: Object.fromEntries(Object.entries(computed).map(([k, v]) => [k, f(v)])) as Record<string, string>, adjusted: Object.keys(x.adjustments),
    unregistered: x.sales.filter((s) => !s.registered).map((s) => ({ id: s.id, label: s.label, vat: s.vat })),
    difference: {
      input: { ledger: f(dec(x.ledger.input)), deductible: f(input), gap: f(dec(x.ledger.input).minus(input)), waiting: pending.map((p) => ({ id: p.id, label: p.label, party: p.party, vat: p.vat, credit: p.credit, reason: p.reason })) },
      output: { ledger: f(dec(x.ledger.output)), declared: f(output), gap: f(dec(x.ledger.output).minus(output)) },
    },
  };
}

/* ---------------------------------------------------------------- the quarterly transactions file, article 169 (T-07) */
export const IR_TTMS_FORM = 'ir-ttms-quarter';
export const TTMS_CLASSES = ['registered', 'reportable', 'out-of-scope', 'unresolved'] as const;
export type TtmsClass = (typeof TTMS_CLASSES)[number];
export interface TtmsItem {
  id: string; label: string; side: 'sales' | 'purchase'; date: string; net: string; vat: string;
  party: { code: string; name: string; nationalId: string | null; postalCode: string | null; type: BuyerType | null };
  scope: 'system' | 'outside' | 'excluded'; edoc: EdocState | null; inbox: 'accept' | 'reject' | 'undecided' | null;
}
/* AUD-008: each transaction of the quarter in one class. Registered in the tax system (a sale with an accepted record; a
   purchase in the inbox not refused): never reported again (art. 7 of the taxpayers' system law). Outside the system:
   reportable in the file, once. Excluded by the company (with its reason): out of scope. Anything else (refused, not
   sent, not yet in the inbox): unresolved, waiting for review. A reportable row without the party's ID blocks the file. */
export function ttmsClassify(items: readonly TtmsItem[], decimals: number) {
  const cls = (i: TtmsItem): TtmsClass => {
    if (i.scope === 'excluded') return 'out-of-scope';
    if (i.side === 'sales') return i.edoc === 'accepted' ? 'registered' : i.scope === 'outside' ? 'reportable' : 'unresolved';
    if (i.inbox === 'accept' || i.inbox === 'undecided') return 'registered';
    return i.scope === 'outside' && i.inbox !== 'reject' ? 'reportable' : 'unresolved';
  };
  const rows = items.map((i) => {
    const c = cls(i);
    const issues: ('party-id-missing' | 'postal-code-missing')[] = [];
    if (c === 'reportable' && !idDigits(i.party.nationalId)) issues.push('party-id-missing');
    if (c === 'reportable' && !idDigits(i.party.postalCode)) issues.push('postal-code-missing');
    return { ...i, cls: c, issues };
  });
  const totals = Object.fromEntries(TTMS_CLASSES.map((k) => [k, fix(rows.filter((r) => r.cls === k).reduce((a, r) => a.plus(dec(r.net)), new D(0)), decimals)])) as Record<TtmsClass, string>;
  const counts = Object.fromEntries(TTMS_CLASSES.map((k) => [k, rows.filter((r) => r.cls === k).length])) as Record<TtmsClass, number>;
  const file = rows.filter((r) => r.cls === 'reportable');
  return { rows, totals, counts, total: fix(rows.reduce((a, r) => a.plus(dec(r.net)), new D(0)), decimals), file, blocking: file.filter((r) => r.issues.includes('party-id-missing')).length };
}

/* ---------------------------------------------------------------- year end (T-11) */
export type CompanyType = 'private-joint-stock' | 'public-joint-stock' | 'limited' | 'other';
/* the legal reserve of a joint-stock company (Commercial Code amendment, art. 140; LR-TAX-08): a fraction of the year's
   net profit until the reserve reaches a fraction of the capital (both from the rules). No profit, the cap reached, or
   a company type the article does not name: nothing proposed, with the reason. */
export function legalReserve(x: { netProfit: string; capital: string; reserveBefore: string; companyType: CompanyType | null; fraction: string; capFraction: string; decimals: number }): { amount: string; cap: string; rule: 'fraction' | 'cap-reached' | 'loss' | 'ask-company-type' | 'not-joint-stock' } {
  const cap = dec(x.capital).times(dec(x.capFraction)); const f = (v: Dec) => fix(v, x.decimals);
  if (!x.companyType) return { amount: f(new D(0)), cap: f(cap), rule: 'ask-company-type' };
  if (x.companyType !== 'private-joint-stock' && x.companyType !== 'public-joint-stock') return { amount: f(new D(0)), cap: f(cap), rule: 'not-joint-stock' };
  if (dec(x.netProfit).lte(0)) return { amount: f(new D(0)), cap: f(cap), rule: 'loss' };
  const room = D.max(cap.minus(dec(x.reserveBefore)), 0);
  if (room.isZero()) return { amount: f(new D(0)), cap: f(cap), rule: 'cap-reached' };
  return { amount: f(D.min(dec(x.netProfit).times(dec(x.fraction)), room)), cap: f(cap), rule: 'fraction' };
}
/* the tax provision of the year: the draft declaration's tax less what the books already hold as tax expense */
export const taxProvision = (declared: string, booked: string, decimals: number) => fix(D.max(dec(declared).minus(dec(booked)), 0), decimals);

/* ---------------------------------------------------------------- the statutory journal and the electronic books (T-08) */
export interface JournalRow { date: string; voucher: string; account: string; name: string; description: string; debit: string; credit: string }
/* the journal in numbered pages of `perPage` rows, each page with the total brought from the page before, its own total
   and the total carried to the next; the last carried total is the period's debit and credit turnover */
export function journalPages(rows: readonly JournalRow[], perPage: number, decimals: number, firstPage = 1) {
  const pages: { no: number; brought: { debit: string; credit: string }; rows: JournalRow[]; page: { debit: string; credit: string }; carried: { debit: string; credit: string } }[] = [];
  let bd = new D(0); let bc = new D(0);
  for (let i = 0; i < rows.length; i += perPage) {
    const part = rows.slice(i, i + perPage);
    const pd = part.reduce((a, r) => a.plus(dec(r.debit)), new D(0)); const pc = part.reduce((a, r) => a.plus(dec(r.credit)), new D(0));
    pages.push({ no: firstPage + pages.length, brought: { debit: fix(bd, decimals), credit: fix(bc, decimals) }, rows: part, page: { debit: fix(pd, decimals), credit: fix(pc, decimals) }, carried: { debit: fix(bd.plus(pd), decimals), credit: fix(bc.plus(pc), decimals) } });
    bd = bd.plus(pd); bc = bc.plus(pc);
  }
  return { pages, total: { debit: fix(bd, decimals), credit: fix(bc, decimals) } };
}
/* the rows of the electronic books export of a period, in a fixed order and form (the same books give the same file,
   hence the same fingerprint). DRAFT layout until the registry's official sample is published (research §8, item 4). */
export const EBOOKS_LAYOUT = { version: 'ir-ebooks-draft-1', status: 'draft' as TaxRuleStatus, columns: ['date', 'voucher', 'line', 'account', 'detail1', 'detail2', 'debit', 'credit', 'description'] };
export function ebookRows(lines: readonly { date: string; voucher: string; line: number; account: string; details: readonly (string | null)[]; debit: string; credit: string; description: string | null }[], decimals: number): string[][] {
  return [...lines].sort((a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.voucher !== b.voucher ? (Number(a.voucher) - Number(b.voucher) || (a.voucher < b.voucher ? -1 : 1)) : a.line - b.line))
    .map((l) => [l.date, l.voucher, String(l.line), l.account, l.details[0] ?? '', l.details[1] ?? '', fix(dec(l.debit), decimals), fix(dec(l.credit), decimals), (l.description ?? '').replace(/[\r\n\t]+/g, ' ')]);
}
/* an export is stale when a voucher of its period was posted after it */
export const exportStale = (exportedAt: string, postedAts: readonly string[]) => postedAts.some((p) => p > exportedAt);
