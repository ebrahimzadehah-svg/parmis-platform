/* The general ledger, step F-1 (docs/modules/FINANCE_DESIGN.md; ADR-050). The chart of accounts of a legal entity is a
   tree by code (Iran: group 2 digits, general ledger 4, sub-ledger 6; France: class 1, account 3, sub-account 6); only
   leaf accounts of the last level take postings, each line with up to four floating details whose use each account rules.
   A voucher goes note → draft → checked → posted (permanent): a posted voucher never changes, it is corrected by its
   reversal. Debits equal credits exactly, in the book currency's minor units; a foreign-currency line keeps its amount
   and the rate of the transaction date. A closed period takes no posting. Balances, the trial balance and the financial
   statements are computed from posted lines only. Exact decimals (decimal.js), never JavaScript numbers for amounts.
   Pure rules, no I/O. Corrections of the earlier version: F1 to F18 (accounting_and_currency.md). */
import Decimal from 'decimal.js';
import { decimalsOf } from './money';

const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
type Dec = InstanceType<typeof D>;
const dec = (v: string | number | null | undefined) => new D(v === null || v === undefined || v === '' ? 0 : v);

/* ---------------------------------------------------------------- the chart */
export const CHART_STANDARDS = ['ir', 'fr'] as const;
export type ChartStandard = (typeof CHART_STANDARDS)[number];
/* the digits of each level's code */
export const LEVEL_LENGTHS: Record<ChartStandard, readonly number[]> = { ir: [2, 4, 6], fr: [1, 3, 6] };
export type Nature = 'debit' | 'credit' | 'either';
export type AccountKind = 'balance' | 'result' | 'memo';
export type DetailUse = 'required' | 'optional' | 'none';

export function levelOf(code: string, standard: ChartStandard): number {
  const i = LEVEL_LENGTHS[standard].indexOf(code.length);
  return i < 0 ? -1 : i + 1;
}
export function parentOf(code: string, standard: ChartStandard): string | null {
  const l = levelOf(code, standard);
  return l <= 1 ? null : code.slice(0, LEVEL_LENGTHS[standard][l - 2]);
}
/* the usual nature and kind of an account from its class; the company may set its own */
export function natureOf(code: string, standard: ChartStandard): Nature {
  const c = code[0];
  if (standard === 'ir') return c === '1' || c === '5' || c === '6' || c === '7' || c === '8' ? 'debit' : c === '9' ? 'either' : 'credit';
  return c === '2' || c === '3' || c === '5' || c === '6' ? 'debit' : c === '1' || c === '7' ? 'credit' : 'either';
}
export function kindOf(code: string, standard: ChartStandard): AccountKind {
  const c = Number(code[0]);
  if (standard === 'ir') return c <= 3 ? 'balance' : c === 9 ? 'memo' : 'result';
  return c <= 5 ? 'balance' : c <= 7 ? 'result' : 'memo';
}
export interface Account { code: string; name: string; nature?: Nature; kind?: AccountKind; active: boolean; details?: readonly DetailUse[]; currency?: string | null }
export type ChartIssue = { code: string; issue: 'length' | 'parent' | 'duplicate' };
export function checkChart(accounts: readonly Pick<Account, 'code'>[], standard: ChartStandard): ChartIssue[] {
  const out: ChartIssue[] = [];
  const seen = new Set<string>();
  for (const a of accounts) {
    if (!/^\d+$/.test(a.code) || levelOf(a.code, standard) < 0) { out.push({ code: a.code, issue: 'length' }); continue; }
    if (seen.has(a.code)) out.push({ code: a.code, issue: 'duplicate' });
    seen.add(a.code);
  }
  for (const a of accounts) { const p = parentOf(a.code, standard); if (p && !seen.has(p)) out.push({ code: a.code, issue: 'parent' }); }
  return out;
}
/* postings go to the accounts of the last level only */
export const postable = (code: string, standard: ChartStandard) => levelOf(code, standard) === LEVEL_LENGTHS[standard].length;

/* ---------------------------------------------------------------- fiscal years and periods */
export type FiscalCalendar = 'persian' | 'gregorian';
export interface Period { no: number; from: string; to: string }
/* twelve monthly periods from the first day of the year, in the legal entity's calendar */
export function fiscalPeriods(year: number, calendar: FiscalCalendar, dates: { j2iso: (y: number, m: number, d: number) => string; jMonthLen: (y: number, m: number) => number }): Period[] {
  const out: Period[] = [];
  for (let m = 1; m <= 12; m++) {
    if (calendar === 'persian') out.push({ no: m, from: dates.j2iso(year, m, 1), to: dates.j2iso(year, m, dates.jMonthLen(year, m)) });
    else { const last = new Date(Date.UTC(year, m, 0)).getUTCDate(); out.push({ no: m, from: `${year}-${String(m).padStart(2, '0')}-01`, to: `${year}-${String(m).padStart(2, '0')}-${String(last).padStart(2, '0')}` }); }
  }
  return out;
}
export const periodOf = (date: string, periods: readonly Period[]) => periods.find((p) => p.from <= date && date <= p.to) ?? null;

/* ---------------------------------------------------------------- vouchers */
export const VOUCHER_STATES = ['note', 'draft', 'checked', 'posted', 'void'] as const;
export type VoucherState = (typeof VOUCHER_STATES)[number];
export interface VoucherLine {
  account: string; details: readonly (string | null)[];
  debit: string; credit: string; description?: string | null;
  /* a foreign-currency line: its own amount and the rate of the transaction date (book units per unit) */
  currency?: string | null; fxAmount?: string | null; rate?: string | null;
  /* GL-05: a tracking number and date (a cheque, a bill of lading, an instalment) to follow one matter across vouchers */
  followNo?: string | null; followDate?: string | null;
}
export type LineIssue = 'account' | 'not-postable' | 'inactive' | 'detail-required' | 'detail-forbidden' | 'both-sides' | 'empty' | 'negative' | 'precision' | 'rate' | 'fx-amount' | 'currency';
export interface VoucherCheck { lines: { index: number; issue: LineIssue; level?: number }[]; balanced: boolean; debit: string; credit: string; difference: string; enough: boolean }

/* A-09: `currencies` (vouchers keyed by hand) asks every line on an account the chart keeps in a foreign currency to be in
   that currency, with its amount and rate, so the revaluation reads its true position; system vouchers (the
   revaluation's own adjustment, in book currency only) leave it off */
export function checkVoucher(lines: readonly VoucherLine[], ctx: { accounts: ReadonlyMap<string, Account>; standard: ChartStandard; bookCurrency: string; decimals?: number; currencies?: boolean }): VoucherCheck {
  const places = ctx.decimals ?? decimalsOf(ctx.bookCurrency);
  const out: VoucherCheck['lines'] = [];
  let dr = new D(0); let cr = new D(0);
  lines.forEach((l, index) => {
    const a = ctx.accounts.get(l.account);
    if (!a) out.push({ index, issue: 'account' });
    else {
      if (!postable(l.account, ctx.standard)) out.push({ index, issue: 'not-postable' });
      if (!a.active) out.push({ index, issue: 'inactive' });
      (a.details ?? []).forEach((use, i) => {
        const v = l.details[i];
        if (use === 'required' && !v) out.push({ index, issue: 'detail-required', level: i + 1 });
        if (use === 'none' && v) out.push({ index, issue: 'detail-forbidden', level: i + 1 });
      });
      if (ctx.currencies && a.currency && a.currency !== ctx.bookCurrency && (l.currency ?? ctx.bookCurrency) !== a.currency) out.push({ index, issue: 'currency' });
    }
    const d = dec(l.debit); const c = dec(l.credit);
    if (d.isNeg() || c.isNeg()) out.push({ index, issue: 'negative' });
    if (!d.isZero() && !c.isZero()) out.push({ index, issue: 'both-sides' });
    if (d.isZero() && c.isZero()) out.push({ index, issue: 'empty' });
    if (d.decimalPlaces() > places || c.decimalPlaces() > places) out.push({ index, issue: 'precision' });
    if (l.currency && l.currency !== ctx.bookCurrency) {
      if (!l.rate || !dec(l.rate).gt(0)) out.push({ index, issue: 'rate' });
      else if (!l.fxAmount || !dec(l.fxAmount).times(dec(l.rate)).toDecimalPlaces(places).eq(d.plus(c))) out.push({ index, issue: 'fx-amount' });
    }
    dr = dr.plus(d); cr = cr.plus(c);
  });
  return { lines: out, balanced: dr.eq(cr) && dr.gt(0), debit: dr.toFixed(places), credit: cr.toFixed(places), difference: dr.minus(cr).toFixed(places), enough: lines.length >= 2 };
}

export type VoucherStep = 'draft' | 'check' | 'uncheck' | 'post' | 'reverse' | 'void';
export interface VoucherFacts { state: VoucherState; author: boolean; post: boolean; write: boolean; independent: boolean; periodOpen: boolean; valid: boolean; system: boolean }
export type VoucherIssue = 'not-allowed' | 'state' | 'period' | 'invalid' | 'self-posting' | 'system';
/* a note is turned into a draft; a draft is checked; a checked voucher is posted by someone with the right to post (not its
   author where the profile asks); a posted voucher is never edited or deleted, it is reversed; a note or draft may be void */
export function checkVoucherStep(step: VoucherStep, f: VoucherFacts): VoucherIssue | null {
  switch (step) {
    case 'draft': return !f.write ? 'not-allowed' : f.state !== 'note' ? 'state' : !f.valid ? 'invalid' : null;
    case 'check': return !f.write ? 'not-allowed' : f.state !== 'draft' ? 'state' : !f.valid ? 'invalid' : !f.periodOpen ? 'period' : null;
    case 'uncheck': return !(f.write || f.post) ? 'not-allowed' : f.state !== 'checked' ? 'state' : null;
    case 'post':
      if (!f.post) return 'not-allowed';
      if (f.state !== 'checked') return 'state';
      if (!f.valid) return 'invalid';
      if (!f.periodOpen) return 'period';
      return f.independent && f.author ? 'self-posting' : null;
    case 'reverse': return !f.post ? 'not-allowed' : f.state !== 'posted' ? 'state' : !f.periodOpen ? 'period' : null;
    case 'void': return !f.write ? 'not-allowed' : f.state === 'note' || f.state === 'draft' ? (f.system ? 'system' : null) : 'state';
  }
}
export const voucherTarget = (s: VoucherStep): VoucherState => (s === 'draft' ? 'draft' : s === 'check' ? 'checked' : s === 'uncheck' ? 'draft' : s === 'post' ? 'posted' : s === 'void' ? 'void' : 'posted');
/* the reversal of a posted voucher: the same lines, sides swapped */
export const reverseLines = (lines: readonly VoucherLine[]): VoucherLine[] => lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));

/* ---------------------------------------------------------------- balances and the trial balance */
export interface PostedLine { account: string; date: string; debit: string; credit: string; details?: readonly (string | null)[] }
export interface TrialRow { account: string; level: number; openingDebit: string; openingCredit: string; debit: string; credit: string; closingDebit: string; closingCredit: string }

/* the trial balance of [from, to]: opening (before from), turnover (in the period) and closing, per account at every level
   (a parent adds its children); with details, one row per account and detail of the level asked */
export function trialBalance(lines: readonly PostedLine[], standard: ChartStandard, from: string, to: string, o: { level?: number; decimals: number; detailLevel?: number }): TrialRow[] {
  const lens = LEVEL_LENGTHS[standard];
  const level = o.level ?? lens.length;
  const acc = new Map<string, { o: Dec; d: Dec; c: Dec }>();
  for (const l of lines) {
    if (l.date > to) continue;
    const det = o.detailLevel ? l.details?.[o.detailLevel - 1] ?? '' : null;
    for (let i = 0; i < level; i++) {
      const code = l.account.slice(0, lens[i]);
      const key = det !== null && i === level - 1 ? `${code}|${det}` : code;
      const r = acc.get(key) ?? { o: new D(0), d: new D(0), c: new D(0) };
      if (l.date < from) r.o = r.o.plus(dec(l.debit)).minus(dec(l.credit));
      else { r.d = r.d.plus(dec(l.debit)); r.c = r.c.plus(dec(l.credit)); }
      acc.set(key, r);
    }
  }
  const f = (x: Dec) => x.toFixed(o.decimals);
  return [...acc.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([key, r]) => {
    const code = key.split('|')[0]!;
    const close = r.o.plus(r.d).minus(r.c);
    return { account: key, level: levelOf(code, standard), openingDebit: f(D.max(r.o, 0)), openingCredit: f(D.max(r.o.neg(), 0)), debit: f(r.d), credit: f(r.c), closingDebit: f(D.max(close, 0)), closingCredit: f(D.max(close.neg(), 0)) };
  });
}

/* the balance sheet and the income statement at a date: result accounts from the start of the fiscal year, balance accounts
   since the beginning; the year's result joins equity so that the sheet balances */
export function statements(lines: readonly PostedLine[], standard: ChartStandard, yearStart: string, at: string, decimals: number) {
  let assets = new D(0); let liabilitiesEquity = new D(0); let income = new D(0); let expense = new D(0); let priorResult = new D(0);
  const byClass = new Map<string, Dec>(); const byAccount = new Map<string, Dec>();
  for (const l of lines) {
    if (l.date > at) continue;
    const kind = kindOf(l.account, standard);
    const v = dec(l.debit).minus(dec(l.credit));
    if (kind === 'memo') continue;
    if (kind === 'result') {
      if (l.date < yearStart) { priorResult = priorResult.plus(v); continue; }
      if (natureOf(l.account, standard) === 'credit') income = income.minus(v); else expense = expense.plus(v);
      continue;
    }
    const cls = l.account.slice(0, LEVEL_LENGTHS[standard][0]);
    byClass.set(cls, (byClass.get(cls) ?? new D(0)).plus(v));
    if (standard === 'fr' && (cls === '4' || cls === '5')) byAccount.set(l.account, (byAccount.get(l.account) ?? new D(0)).plus(v));
  }
  /* A-12 (PCG, no netting): French classes 4 and 5 are placed account by account, a debit balance among the assets and a
     credit one among the liabilities, so customers are not netted against suppliers nor a bank overdraft against cash */
  for (const [cls, v] of byClass) {
    if (standard === 'fr' && (cls === '4' || cls === '5')) continue;
    if (natureOf(cls, standard) === 'debit') assets = assets.plus(v);
    else liabilitiesEquity = liabilitiesEquity.minus(v);
  }
  for (const v of byAccount.values()) { if (v.gt(0)) assets = assets.plus(v); else liabilitiesEquity = liabilitiesEquity.minus(v); }
  const result = income.minus(expense);
  const equityResult = result.minus(priorResult);
  const f = (x: Dec) => x.toFixed(decimals);
  return {
    classes: [...byClass.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([cls, v]) => ({ class: cls, balance: f(v) })),
    assets: f(assets), liabilitiesAndEquity: f(liabilitiesEquity.plus(equityResult)), income: f(income), expense: f(expense), result: f(result), priorResult: f(priorResult.neg()),
    balanced: assets.eq(liabilitiesEquity.plus(equityResult)),
  };
}

/* the closing voucher of a fiscal year: every result account brought to zero against the account that keeps the result */
export function closingLines(balances: readonly { account: string; balance: string }[], standard: ChartStandard, resultAccount: string): VoucherLine[] {
  const out: VoucherLine[] = [];
  let total = new D(0);
  for (const b of balances) {
    if (kindOf(b.account, standard) !== 'result') continue;
    const v = dec(b.balance);
    if (v.isZero()) continue;
    out.push({ account: b.account, details: [], debit: v.lt(0) ? v.neg().toString() : '0', credit: v.gt(0) ? v.toString() : '0', description: null });
    total = total.plus(v);
  }
  if (!total.isZero()) out.push({ account: resultAccount, details: [], debit: total.gt(0) ? total.toString() : '0', credit: total.lt(0) ? total.neg().toString() : '0', description: null });
  return out;
}

/* the exact decimal type, for the screens that add amounts as the server does */
export { default as Decimal } from 'decimal.js';
