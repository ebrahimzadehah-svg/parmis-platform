/* Closing a fiscal year and opening the next, step F-6a (ADR-071; FINANCE_DESIGN.md). From the posted balances through
   the year's last day, per account and details: (1) the result accounts are brought to zero against the account that
   keeps the result; (2) every balance-sheet and memo account, the result included, is brought to zero (the closing
   voucher); (3) the opening voucher of the next year is the closing voucher with its sides swapped. The ledger stays
   cumulative: closing then opening leaves each balance as it was. Pure rules, exact decimals. */
import Decimal from 'decimal.js';
import { kindOf, type ChartStandard } from './ledger';

export interface KeyedBalance { account: string; details: readonly (string | null)[]; balance: string }
export interface YearEndLine { account: string; details: (string | null)[]; debit: string; credit: string; description: string | null }

const key = (account: string, details: readonly (string | null)[]) => `${account}|${[0, 1, 2, 3].map((i) => details[i] ?? '').join('|')}`;

/* posted lines summed per account and details (debit positive) */
export function keyedBalances(lines: readonly { account: string; details: readonly (string | null)[]; debit: string; credit: string }[]): KeyedBalance[] {
  const m = new Map<string, { account: string; details: (string | null)[]; v: Decimal }>();
  for (const l of lines) {
    const k = key(l.account, l.details);
    const cur = m.get(k) ?? { account: l.account, details: [0, 1, 2, 3].map((i) => l.details[i] ?? null), v: new Decimal(0) };
    cur.v = cur.v.plus(new Decimal(l.debit)).minus(new Decimal(l.credit));
    m.set(k, cur);
  }
  return [...m.values()].filter((x) => !x.v.isZero()).sort((a, b) => key(a.account, a.details).localeCompare(key(b.account, b.details))).map((x) => ({ account: x.account, details: x.details, balance: x.v.toString() }));
}

const zeroing = (b: { account: string; details: readonly (string | null)[]; v: Decimal }, decimals: number, description: string | null): YearEndLine => ({
  account: b.account, details: [0, 1, 2, 3].map((i) => b.details[i] ?? null), debit: b.v.lt(0) ? b.v.neg().toFixed(decimals) : '0', credit: b.v.gt(0) ? b.v.toFixed(decimals) : '0', description,
});

export interface YearEndPlan { result: string; resultLines: YearEndLine[]; closingLines: YearEndLine[]; openingLines: YearEndLine[]; balanced: boolean }

export function yearEndPlan(balances: readonly KeyedBalance[], standard: ChartStandard, resultAccount: string, decimals: number, text: { result: string; closing: string; opening: string }): YearEndPlan {
  const resultLines: YearEndLine[] = [];
  let total = new Decimal(0);
  const after = new Map<string, { account: string; details: readonly (string | null)[]; v: Decimal }>();
  let sum = new Decimal(0);
  for (const b of balances) {
    const v = new Decimal(b.balance);
    sum = sum.plus(v);
    if (kindOf(b.account, standard) === 'result') {
      if (!v.isZero()) { resultLines.push(zeroing({ ...b, v }, decimals, text.result)); total = total.plus(v); }
    } else after.set(key(b.account, b.details), { account: b.account, details: b.details, v });
  }
  /* the year's result lands on the result account (no detail) */
  if (!total.isZero()) {
    resultLines.push({ account: resultAccount, details: [null, null, null, null], debit: total.gt(0) ? total.toFixed(decimals) : '0', credit: total.lt(0) ? total.neg().toFixed(decimals) : '0', description: text.result });
    const k = key(resultAccount, []);
    const cur = after.get(k) ?? { account: resultAccount, details: [], v: new Decimal(0) };
    after.set(k, { ...cur, v: cur.v.plus(total) });
  }
  const closingLines = [...after.values()].filter((b) => !b.v.isZero()).sort((a, b) => key(a.account, a.details).localeCompare(key(b.account, b.details))).map((b) => zeroing(b, decimals, text.closing));
  const openingLines = closingLines.map((l) => ({ ...l, debit: l.credit, credit: l.debit, description: text.opening }));
  return { result: total.neg().toFixed(decimals), resultLines, closingLines, openingLines, balanced: sum.isZero() };
}
