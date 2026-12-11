/* Inventory: the pure rules (docs/research/rnd/INVENTORY-PURCHASING.md sections 6.1 and 6.2). Quantities and values of
   one item in one warehouse move only through immutable moves; the balance is their sum. Valued at the moving average
   by default (the owner delegated the standard choice, 1405/09/21: moving average per warehouse is the common practice
   in Iran and France and what the legacy did; FIFO stays an option of a legal entity, not built yet). Money is rounded
   to the currency's minor unit (0 for the rial, 2 for the euro) at each move, and an issue that empties the stock takes
   exactly the value left, so no rounding residue ever stays on an empty balance. */

export interface Balance { qty: number; value: number }
export const EMPTY_BALANCE: Balance = { qty: 0, value: 0 };
const EPS = 1e-9;
export const roundTo = (x: number, dp: number) => { const f = 10 ** dp; return Math.round((x + Math.sign(x) * EPS) * f) / f; };

/* the average unit cost of a balance (null when empty) */
export const averageCost = (b: Balance): number | null => (b.qty > EPS ? b.value / b.qty : null);

/* a receipt (or any move in) at its unit cost */
export function stockIn(b: Balance, qty: number, unitCost: number, dp = 0): { balance: Balance; value: number } {
  if (!(qty > 0)) throw new RangeError('qty');
  const value = roundTo(qty * unitCost, dp);
  return { balance: { qty: b.qty + qty, value: roundTo(b.value + value, dp) }, value };
}

/* an issue (or any move out) at the moving average; the stock never goes below zero unless the company's profile allows
   it, and then only up to what is there in value (the shortfall is valued when stock arrives) */
export type IssueProblem = 'qty' | 'negative-stock';
export function stockOut(b: Balance, qty: number, dp = 0): { balance: Balance; value: number } | { problem: IssueProblem } {
  if (!(qty > 0)) return { problem: 'qty' };
  if (qty > b.qty + EPS) return { problem: 'negative-stock' };
  /* the last of the stock takes exactly the value left, so an emptied balance keeps no residue and loses no value */
  const value = Math.abs(qty - b.qty) < EPS ? b.value : roundTo((b.value * qty) / b.qty, dp);
  const left = { qty: Math.abs(b.qty - qty) < EPS ? 0 : b.qty - qty, value: Math.abs(qty - b.qty) < EPS ? 0 : roundTo(b.value - value, dp) };
  return { balance: left, value };
}

/* a price difference found at the invoice (scenario C): the part of the received quantity still in stock goes to the
   stock's value (the average moves), the part already issued goes to the cost of where it was issued */
export function varianceSplit(diff: number, receivedQty: number, onHandQty: number, dp = 0): { toStock: number; toConsumed: number } {
  if (!(receivedQty > 0)) return { toStock: 0, toConsumed: roundTo(diff, dp) };
  const share = Math.max(0, Math.min(1, onHandQty / receivedQty));
  const toStock = roundTo(diff * share, dp);
  return { toStock, toConsumed: roundTo(diff - toStock, dp) };
}

/* a stock count (scenario G): the difference at the current average; approved by someone other than who counted */
export function countAdjustment(b: Balance, counted: number, dp = 0): { qty: number; value: number } {
  const qty = counted - b.qty;
  if (Math.abs(qty) < EPS) return { qty: 0, value: 0 };
  if (qty < 0) { const r = stockOut(b, -qty, dp); return { qty, value: 'problem' in r ? 0 : -r.value }; }
  const avg = averageCost(b) ?? 0;
  return { qty, value: roundTo(qty * avg, dp) };
}
export type CountProblem = 'counter-approves';
export const countApprovalIssue = (countedBy: string, approvedBy: string): CountProblem | null => (countedBy === approvedBy ? 'counter-approves' : null);

/* the reorder point (scenario J): daily use × (lead time + safety days); below it, a requisition is suggested, never made */
export const reorderPoint = (dailyUse: number, leadDays: number, safetyDays: number) => dailyUse * (leadDays + safetyDays);
export function reorderSuggestion(x: { onHand: number; onOrder: number; dailyUse: number; leadDays: number; safetyDays: number }): { point: number; suggest: boolean; qty: number } {
  const point = reorderPoint(x.dailyUse, x.leadDays, x.safetyDays);
  const position = x.onHand + x.onOrder;
  /* bring the position back to the point plus one lead time of use */
  return { point, suggest: position < point, qty: position < point ? point + x.dailyUse * x.leadDays - position : 0 };
}

/* materials the client supplies (scenario E): quantity only; issued beyond the theoretical use plus the allowance is a
   proposed deduction in the client's certificate (contracts F-11, "other deductions") */
export function clientMaterialVariance(issued: number, theoretical: number, allowancePct: number): { allowed: number; excess: number } {
  const allowed = theoretical * (1 + allowancePct / 100);
  return { allowed, excess: Math.max(0, roundTo(issued - allowed, 6)) };
}

/* invoice matching against receipt lines (scenario A): never more than was received and not yet matched; a price
   beyond the tolerance is an exception to approve */
export type MatchProblem = 'qty' | 'over-match' | 'price-variance';
export function matchIssues(x: { receivedQty: number; matchedQty: number; qty: number; orderPrice: number; invoicePrice: number; tolerancePct: number }): MatchProblem[] {
  const out: MatchProblem[] = [];
  if (!(x.qty > 0)) out.push('qty');
  else if (x.qty > x.receivedQty - x.matchedQty + EPS) out.push('over-match');
  if (Math.abs(x.invoicePrice - x.orderPrice) > (x.orderPrice * x.tolerancePct) / 100 + EPS) out.push('price-variance');
  return out;
}

/* the kinds of move and their direction */
export type MoveKind = 'receipt' | 'issue' | 'transfer-out' | 'transfer-in' | 'return-in' | 'return-supplier' | 'scrap' | 'adjust-in' | 'adjust-out' | 'opening';
export const MOVE_IN: ReadonlySet<MoveKind> = new Set(['receipt', 'transfer-in', 'return-in', 'adjust-in', 'opening']);
export const moveSign = (k: MoveKind) => (MOVE_IN.has(k) ? 1 : -1);

/* the stock card of one item in one warehouse: each move with the balance after it (oldest first) */
export function kardex(moves: readonly { kind: MoveKind; qty: number; value: number }[]): { kind: MoveKind; qty: number; value: number; balance: Balance }[] {
  let b: Balance = EMPTY_BALANCE;
  return moves.map((m) => { const s = moveSign(m.kind); b = { qty: b.qty + s * m.qty, value: b.value + s * m.value }; return { ...m, balance: b }; });
}
