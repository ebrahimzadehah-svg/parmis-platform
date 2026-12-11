/* Bank reconciliation, step F-2b (ADR-065; FINANCE_DESIGN.md). A bank statement (CSV) is read with a mapping; its lines
   are matched one to one with the posted lines of the bank's ledger account and detail: the same amount, at most seven
   days apart, the same reference first, then the nearest date. What stays open on either side explains the difference
   between the book balance and the statement's. Pure rules; amounts are exact decimal strings. */
import Decimal from 'decimal.js';
import { parseClockDate, splitCsv, type ClockDateFormat } from './clock';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });

export interface StatementMapping {
  delimiter: ',' | ';' | '\t'; header: boolean; dateColumn: number; dateFormat: ClockDateFormat;
  /* one signed amount column (+ in, − out), or two columns for money in and money out */
  amountColumn: number | null; inColumn: number | null; outColumn: number | null;
  descriptionColumn: number | null; referenceColumn: number | null;
  /* the decimal separator of the file */
  decimalComma: boolean;
}
export interface StatementLine { line: number; date: string; amount: string; description: string | null; reference: string | null; key: string }
export interface StatementReject { line: number; raw: string; reason: 'columns' | 'date' | 'amount' }

const DIGITS: Record<string, string> = { '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
/* an amount of a bank file: thousands separators, a minus or a trailing minus, brackets for negatives, Persian digits */
export function parseBankAmount(s: string, decimalComma: boolean): string | null {
  let t = s.trim().replace(/[۰-۹٠-٩]/g, (d) => DIGITS[d]!).replace(/\s|'/g, '').replace(/[٬]/g, ',');
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (t.endsWith('-')) { neg = true; t = t.slice(0, -1); }
  if (t.startsWith('-')) { neg = !neg; t = t.slice(1); } else if (t.startsWith('+')) t = t.slice(1);
  t = decimalComma ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const v = new D(t);
  return (neg ? v.neg() : v).toString();
}

/* read a statement: lines (each with a key stable across re-imports: date, amount, reference, description and the
   occurrence of that same line in the file) and the rejected rows */
export function readStatement(text: string, m: StatementMapping): { lines: StatementLine[]; rejects: StatementReject[] } {
  const rows = splitCsv(text.replace(/^﻿/, ''), m.delimiter);
  const lines: StatementLine[] = []; const rejects: StatementReject[] = [];
  const seen = new Map<string, number>();
  const need = Math.max(m.dateColumn, m.amountColumn ?? 0, m.inColumn ?? 0, m.outColumn ?? 0);
  rows.forEach((r, i) => {
    const line = i + 1;
    if (m.header && i === 0) return;
    if (r.every((c) => c.trim() === '')) return;
    const raw = r.join(m.delimiter === '\t' ? ' ' : m.delimiter).slice(0, 300);
    if (r.length < need) { rejects.push({ line, raw, reason: 'columns' }); return; }
    const date = parseClockDate((r[m.dateColumn - 1] ?? '').trim().split(/[ T]/)[0] ?? '', m.dateFormat);
    if (!date) { rejects.push({ line, raw, reason: 'date' }); return; }
    let amount: string | null;
    if (m.amountColumn) amount = parseBankAmount(r[m.amountColumn - 1] ?? '', m.decimalComma);
    else {
      const inn = (r[(m.inColumn ?? 0) - 1] ?? '').trim(); const out = (r[(m.outColumn ?? 0) - 1] ?? '').trim();
      const a = inn ? parseBankAmount(inn, m.decimalComma) : '0'; const b = out ? parseBankAmount(out, m.decimalComma) : '0';
      amount = a === null || b === null ? null : new D(a).abs().minus(new D(b).abs()).toString();
    }
    if (amount === null || new D(amount).isZero()) { rejects.push({ line, raw, reason: 'amount' }); return; }
    const description = m.descriptionColumn ? (r[m.descriptionColumn - 1] ?? '').trim().slice(0, 300) || null : null;
    const reference = m.referenceColumn ? (r[m.referenceColumn - 1] ?? '').trim().slice(0, 120) || null : null;
    const base = `${date}|${amount}|${reference ?? ''}|${description ?? ''}`;
    const n = (seen.get(base) ?? 0) + 1; seen.set(base, n);
    lines.push({ line, date, amount, description, reference, key: `${base}|${n}` });
  });
  return { lines, rejects };
}

export interface MatchSide { id: string; date: string; amount: string; reference: string | null }
export const MATCH_WINDOW_DAYS = 7;
const days = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000;
const norm = (r: string | null) => (r ?? '').trim().toLowerCase().replace(/\s+/g, '');

/* one-to-one automatic matching: same amount, at most MATCH_WINDOW_DAYS apart; for each statement line (in date order)
   the open book line with the same reference first, then the nearest date, then the earliest; deterministic */
export function autoMatch(statement: readonly MatchSide[], book: readonly MatchSide[]): { statementId: string; bookId: string }[] {
  const used = new Set<string>();
  const out: { statementId: string; bookId: string }[] = [];
  const st = [...statement].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
  for (const s of st) {
    const amt = new D(s.amount);
    const cands = book.filter((b) => !used.has(b.id) && new D(b.amount).eq(amt) && days(b.date, s.date) <= MATCH_WINDOW_DAYS);
    if (!cands.length) continue;
    cands.sort((a, b) => {
      const ra = norm(a.reference) && norm(a.reference) === norm(s.reference) ? 0 : 1; const rb = norm(b.reference) && norm(b.reference) === norm(s.reference) ? 0 : 1;
      return ra - rb || days(a.date, s.date) - days(b.date, s.date) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
    });
    used.add(cands[0]!.id);
    out.push({ statementId: s.id, bookId: cands[0]!.id });
  }
  return out;
}

/* the reconciliation at a date: book balance − open book items + open statement items = the bank's balance it implies */
export function reconcile(bookBalance: string, openBook: readonly { amount: string }[], openStatement: readonly { amount: string }[], statementBalance: string | null): { implied: string; difference: string | null } {
  const sum = (xs: readonly { amount: string }[]) => xs.reduce((a, x) => a.plus(x.amount), new D(0));
  const implied = new D(bookBalance).minus(sum(openBook)).plus(sum(openStatement));
  return { implied: implied.toString(), difference: statementBalance === null ? null : new D(statementBalance).minus(implied).toString() };
}

/* ---------------------------------------------------------------- F-9i (TR-15) */
export type GroupIssue = 'sides' | 'amounts';
/* many statement lines with many book lines: at least one of each, and the same total to the last decimal */
export function groupMatchIssue(statement: readonly string[], book: readonly string[]): GroupIssue | null {
  if (!statement.length || !book.length) return 'sides';
  const sum = (xs: readonly string[]) => xs.reduce((a, x) => a.plus(x), new D(0));
  return sum(statement).eq(sum(book)) ? null : 'amounts';
}

/* booking a statement line the books do not have (a bank fee, interest): money in debits the bank and credits the
   account given; money out debits the account and credits the bank */
export function statementBookingLines(amount: string, bank: { account: string; details: (string | null)[] }, other: { account: string; details: (string | null)[] }, description: string | null): { account: string; details: (string | null)[]; debit: string; credit: string; description: string | null }[] | null {
  const a = new D(amount);
  if (a.isZero()) return null;
  const abs = a.abs().toString();
  const d4 = (d: (string | null)[]) => [0, 1, 2, 3].map((i) => d[i] ?? null);
  return a.gt(0)
    ? [{ account: bank.account, details: d4(bank.details), debit: abs, credit: '0', description }, { account: other.account, details: d4(other.details), debit: '0', credit: abs, description }]
    : [{ account: other.account, details: d4(other.details), debit: abs, credit: '0', description }, { account: bank.account, details: d4(bank.details), debit: '0', credit: abs, description }];
}

export interface RecItem { id: string; date: string; amount: string }
export interface RecGroup { items: RecItem[]; total: string }
/* the reconciliation statement: the book balance, less deposits the bank has not yet credited, plus payments (cheques)
   it has not yet paid, plus what the bank credited and the books do not have, less what it debited: the bank balance */
export function reconciliationGroups(openBook: readonly RecItem[], openStatement: readonly RecItem[]): { inTransit: RecGroup; outstanding: RecGroup; bankIn: RecGroup; bankOut: RecGroup } {
  const g = (xs: readonly RecItem[]): RecGroup => ({ items: [...xs], total: xs.reduce((a, x) => a.plus(x.amount), new D(0)).toString() });
  return {
    inTransit: g(openBook.filter((x) => new D(x.amount).gt(0))), outstanding: g(openBook.filter((x) => new D(x.amount).lt(0))),
    bankIn: g(openStatement.filter((x) => new D(x.amount).gt(0))), bankOut: g(openStatement.filter((x) => new D(x.amount).lt(0))),
  };
}
