/* F-9j (TR-07, TR-14): the cash discount on settling an invoice, and the printed cheque.
   - A cash (settlement) discount: part of an invoice's open amount forgiven for prompt payment. Granted on a sales
     invoice: the discount expense is debited and the customer credited; received on a purchase invoice: the supplier is
     debited and the discount income credited. It settles that part of the invoice like a payment. A suggested amount
     follows the invoice's terms (a percentage when paid within some days of its date). VAT is not adjusted here: a change
     of the taxable amount is a credit note.
   - Amounts in words, as a cheque requires them: Persian (Iranian rial, «… ریال») and French (euros and centimes, the
     1990 spelling with hyphens).
   - The printed cheque: each field at its place on the leaf, in millimetres from the top and the start of the leaf, from
     a layout of the bank (a default for the Sayad cheque and one for the older leaf, adjusted by test prints).
   Pure rules, exact decimals. */
import Decimal from 'decimal.js';

/* ---------------------------------------------------------------- cash discount */
export const DISCOUNT_DEFAULTS: Record<'ir' | 'fr', { granted: string; received: string }> = { ir: { granted: '621104', received: '621105' }, fr: { granted: '665000', received: '765000' } };
export type DiscountIssue = 'amount' | 'open';
export function discountIssue(amount: string, open: string, decimals: number): DiscountIssue | null {
  if (!/^\d{1,20}(\.\d{1,4})?$/.test(amount) || new Decimal(amount).lte(0) || new Decimal(amount).decimalPlaces() > decimals) return 'amount';
  return new Decimal(amount).gt(open) ? 'open' : null;
}
/* the suggested discount: the percentage of the open amount when paid within the days of the terms, else nothing */
export function termDiscount(open: string, pct: string | null, days: number | null, invoiceDate: string, payDate: string, decimals: number): string {
  if (!pct || !days || new Decimal(pct).lte(0)) return new Decimal(0).toFixed(decimals);
  const within = (Date.parse(`${payDate}T00:00:00Z`) - Date.parse(`${invoiceDate}T00:00:00Z`)) / 86_400_000 <= days;
  return within ? new Decimal(open).times(pct).div(100).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP).toFixed(decimals) : new Decimal(0).toFixed(decimals);
}
export interface DiscountLine { account: string; details: (string | null)[]; debit: string; credit: string; description: string | null }
export function discountLines(kind: 'sales' | 'purchase', amount: string, party: { account: string; details: (string | null)[] }, account: string, description: string | null): DiscountLine[] {
  const d4 = (d: (string | null)[]) => [0, 1, 2, 3].map((i) => d[i] ?? null);
  return kind === 'sales'
    ? [{ account, details: d4([]), debit: amount, credit: '0', description }, { account: party.account, details: d4(party.details), debit: '0', credit: amount, description }]
    : [{ account: party.account, details: d4(party.details), debit: amount, credit: '0', description }, { account, details: d4([]), debit: '0', credit: amount, description }];
}

/* ---------------------------------------------------------------- amounts in words */
const FA_ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه', 'ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده'];
const FA_TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود'];
const FA_HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد'];
const FA_SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'هزار میلیارد', 'میلیون میلیارد'];
function faBelowThousand(n: number): string {
  const parts: string[] = [];
  const h = Math.floor(n / 100); const r = n % 100;
  if (h) parts.push(FA_HUNDREDS[h]!);
  if (r) {
    if (r < 20) parts.push(FA_ONES[r]!);
    else { parts.push(FA_TENS[Math.floor(r / 10)]!); if (r % 10) parts.push(FA_ONES[r % 10]!); }
  }
  return parts.join(' و ');
}
/* a whole number in Persian words: 1,250,000 → «یک میلیون و دویست و پنجاه هزار» */
export function faWords(whole: string): string {
  const v = BigInt(whole);
  if (v === 0n) return 'صفر';
  const groups: number[] = [];
  for (let x = v; x > 0n; x /= 1000n) groups.push(Number(x % 1000n));
  if (groups.length > FA_SCALES.length) throw new Error('too large');
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) if (groups[i]) parts.push([faBelowThousand(groups[i]!), FA_SCALES[i]].filter(Boolean).join(' '));
  return parts.join(' و ');
}

const FR_UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const FR_TENS = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
/* 0–99 (1990 spelling: hyphens everywhere, «et» before un and onze except after quatre-vingt) */
function frBelowHundred(n: number): string {
  if (n < 20) return FR_UNITS[n]!;
  const t = Math.floor(n / 10); let u = n % 10;
  if (t === 7 || t === 9) u += 10;
  const head = FR_TENS[t]!;
  if (u === 0) return t === 8 ? 'quatre-vingts' : head;
  if ((u === 1 || u === 11) && t !== 8 && t !== 9) return `${head}-et-${FR_UNITS[u]!}`;
  return `${head}-${FR_UNITS[u]!}`;
}
/* 0–999; «cents» takes its s only at the end of the number */
function frBelowThousand(n: number, last: boolean): string {
  const h = Math.floor(n / 100); const r = n % 100;
  const parts: string[] = [];
  if (h) parts.push(h === 1 ? 'cent' : `${FR_UNITS[h]!}-cent${r === 0 && last ? 's' : ''}`);
  if (r) parts.push(frBelowHundred(r));
  let s = parts.join('-');
  /* quatre-vingts loses its s when something follows (mille, not a noun) */
  if (!last) s = s.replace(/quatre-vingts$/, 'quatre-vingt');
  return s;
}
/* a whole number in French words: 1 980 021 → « un-million-neuf-cent-quatre-vingt-mille-vingt-et-un » */
export function frWords(whole: string): string {
  const v = BigInt(whole);
  if (v === 0n) return 'zéro';
  const groups: number[] = [];
  for (let x = v; x > 0n; x /= 1000n) groups.push(Number(x % 1000n));
  const names = ['', 'mille', 'million', 'milliard', 'billion'];
  if (groups.length > names.length) throw new Error('too large');
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i]!; if (!g) continue;
    if (i === 0) parts.push(frBelowThousand(g, true));
    else if (i === 1) parts.push(g === 1 ? 'mille' : `${frBelowThousand(g, false)}-mille`);
    else parts.push(`${g === 1 ? 'un' : frBelowThousand(g, true)}-${names[i]}${g > 1 ? 's' : ''}`);
  }
  return parts.join('-');
}

/* an amount in words with its currency: Iranian rial in Persian; euros and centimes in French */
export function amountInWords(amount: string, currency: string, lang: 'fa' | 'fr' | 'en'): string {
  /* rounded to the cent first, so 0.999 reads one, not zero and a hundred centimes (AU-18) */
  const a = new Decimal(amount).toDecimalPlaces(2, Decimal.ROUND_HALF_UP);
  const whole = a.trunc().toFixed(0); const cents = a.minus(a.trunc()).times(100).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();
  if (lang === 'fa') return `${faWords(whole)} ${currency === 'IRR' ? 'ریال' : currency}`;
  const unit = currency === 'EUR' ? (BigInt(whole) > 1n ? 'euros' : 'euro') : currency;
  const w = frWords(whole);
  /* « un million d'euros »: de before the currency right after million or milliard */
  const main = /(millions?|milliards?)$/.test(w) ? `${w} ${/^[aeioué]/.test(unit) ? `d'${unit}` : `de ${unit}`}` : `${w} ${unit}`;
  return cents ? `${main} et ${frBelowHundred(cents)} centime${cents > 1 ? 's' : ''}` : main;
}

/* ---------------------------------------------------------------- the printed cheque */
export type ChequeField = 'date' | 'amount' | 'words' | 'payee' | 'sayad' | 'note';
export interface ChequeLayout { width: number; height: number; fields: Record<ChequeField, { top: number; start: number; width: number } | null> }
/* starting points (millimetres) for the Iranian Sayad cheque leaf and the older leaf; each bank adjusts them */
export const CHEQUE_LAYOUTS: Record<'sayad' | 'legacy', ChequeLayout> = {
  sayad: { width: 180, height: 80, fields: { date: { top: 14, start: 130, width: 40 }, sayad: { top: 8, start: 8, width: 60 }, words: { top: 30, start: 20, width: 150 }, payee: { top: 40, start: 20, width: 110 }, amount: { top: 40, start: 135, width: 40 }, note: { top: 52, start: 20, width: 110 } } },
  legacy: { width: 175, height: 80, fields: { date: { top: 12, start: 130, width: 40 }, sayad: null, words: { top: 28, start: 25, width: 145 }, payee: { top: 38, start: 25, width: 105 }, amount: { top: 38, start: 132, width: 40 }, note: null } },
};
/* a layout given by a bank: every field inside the leaf, the leaf between 100×50 and 250×120 mm */
export function layoutIssue(l: ChequeLayout): string | null {
  if (!(l.width >= 100 && l.width <= 250 && l.height >= 50 && l.height <= 120)) return 'size';
  for (const [k, f] of Object.entries(l.fields)) if (f && !(f.top >= 0 && f.start >= 0 && f.width > 0 && f.top <= l.height - 3 && f.start + f.width <= l.width)) return k;
  return null;
}
