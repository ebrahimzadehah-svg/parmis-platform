/* F-9c (TR-03): card terminals (POS). A card sale is not yet in the bank: it waits on the terminal's clearing account
   (in transit, with the terminal as its detail). The acquirer settles a batch of them later into the terminal's bank,
   less its fee: the bank takes the net, the fee is an expense, the clearing account is emptied by the gross. Pure
   rules, no I/O; amounts are decimal strings in the book currency. */
import Decimal from 'decimal.js';
import type { PostTo, TreasuryLine } from './treasury';

const ln = (p: PostTo, debit: string, credit: string, d: string | null): TreasuryLine => ({ account: p.account, details: [0, 1, 2, 3].map((i) => p.details[i] ?? null), debit, credit, description: d });

/* the default clearing and fee accounts of each chart: Iran «وجوه در راه» and «کارمزد خدمات بانکی»; France has no
   card clearing account in our base chart (the company picks one), and its bank services are 627000 */
export const POS_DEFAULTS: Record<'ir' | 'fr', { clearing: string | null; fee: string }> = { ir: { clearing: '111006', fee: '621002' }, fr: { clearing: null, fee: '627000' } };

/* the fee of a gross amount at a rate in percent, rounded half-up to the book's decimals, never above the cap */
export function posFee(gross: string, ratePct: string | null, cap: string | null, decimals: number): string {
  if (!ratePct) return new Decimal(0).toFixed(decimals);
  let fee = new Decimal(gross).times(ratePct).div(100).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
  if (cap !== null && cap !== '' && fee.gt(cap)) fee = new Decimal(cap);
  return fee.toFixed(decimals);
}

export interface PosSettlement { gross: string; fee: string; clearing: PostTo; bank: PostTo; feeAccount: PostTo }
/* the settlement lines: bank debited the net, fee expense debited, clearing credited the gross; or why not */
export function posSettlementLines(s: PosSettlement, d: string | null): { lines: TreasuryLine[]; net: string } | { issue: 'amount' | 'fee' } {
  const gross = new Decimal(s.gross || 0);
  const fee = new Decimal(s.fee || 0);
  if (gross.lte(0)) return { issue: 'amount' };
  if (fee.lt(0) || fee.gte(gross)) return { issue: 'fee' };
  const net = gross.minus(fee).toString();
  const lines = [ln(s.bank, net, '0', d)];
  if (fee.gt(0)) lines.push(ln(s.feeAccount, fee.toString(), '0', d));
  lines.push(ln(s.clearing, '0', gross.toString(), d));
  return { lines, net };
}

/* ---------------------------------------------------------------- F-9f (AUD-008 POS-03, POS-04, POS-06) */
/* the totals of a settlement as the dialog shows them, in exact decimals (never floating point): the gross of the picked
   receipts, the fee (given, or by the terminal's rate and cap), the net; or why it cannot be sent */
export function posTotals(amounts: readonly string[], fee: string | null, ratePct: string | null, cap: string | null, decimals: number): { gross: string; fee: string; net: string; issue: 'amount' | 'fee' | null } {
  const gross = amounts.reduce((a, x) => a.plus(x || 0), new Decimal(0));
  const f = fee !== null && fee !== '' ? new Decimal(fee) : new Decimal(posFee(gross.toFixed(decimals), ratePct, cap, decimals));
  const issue = gross.lte(0) ? 'amount' : f.lt(0) || f.gte(gross) || f.decimalPlaces() > decimals ? 'fee' : null;
  return { gross: gross.toFixed(decimals), fee: f.toFixed(decimals), net: gross.minus(f).toFixed(decimals), issue };
}

/* the receipts a cutoff day picks: those dated on or before it (by default the day before the settlement) */
export const posPick = <T extends { date: string }>(receipts: readonly T[], cutoff: string): T[] => receipts.filter((r) => r.date <= cutoff);
export function dayBefore(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
}

/* the reversal of a settlement: every line of its voucher with debit and credit swapped (the same accounts and details) */
export function reversalLines<L extends { debit: string; credit: string }>(lines: readonly L[]): L[] {
  return lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit }));
}
