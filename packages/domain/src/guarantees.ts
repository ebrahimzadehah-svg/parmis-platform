/* F-9b (TR-23, TR-24): guarantees given and received — bank guarantees (bid, performance, advance payment, retention…),
   guarantee cheques and promissory notes — kept apart from cash cheques. They live in the memo accounts (outside the
   balance sheet): a guarantee given is owed by the company, one received is in its favour. A bank guarantee given may
   block a cash collateral at the bank and cost a fee; extended, reduced, released or forfeited, each step moves the memo
   accounts, and a forfeiture also books what was really paid (given) or collected (received).
   F-9g (AUD-008 TR-24): a demand on a guarantee is tracked only (no entry); a settlement confirmed by the bank books what
   was really paid or collected for part of it (from the collateral the bank says it used, the rest from the bank) and
   leaves the remainder live; the final release then closes the remainder and returns what is left of the collateral.
   A forfeiture stays the settlement and the end in one step. */
import Decimal from 'decimal.js';
import type { PostTo, TreasuryLine } from './treasury';

export type GuaranteeKind = 'bank-guarantee' | 'cheque' | 'promissory-note';
export type GuaranteeDirection = 'given' | 'received';
export type GuaranteePurpose = 'bid' | 'performance' | 'advance' | 'retention' | 'orders' | 'customs' | 'facility' | 'employee' | 'other';
export type GuaranteeState = 'active' | 'released' | 'forfeited';
export type GuaranteeStep = 'extend' | 'reduce' | 'release' | 'forfeit' | 'demand' | 'settle';

/* the memo accounts of the Iranian standard chart: in the company's favour (9110…), owed by it (9111…), and their
   counter-account (911201); France sets its own (class 8 off-balance commitments) in a later step */
export function guaranteeMemo(direction: GuaranteeDirection, kind: GuaranteeKind, purpose: GuaranteePurpose, standard: 'ir' | 'fr'): { memo: string; contra: string } | null {
  if (standard !== 'ir') return null;
  if (direction === 'received') return { memo: kind === 'bank-guarantee' ? '911002' : purpose === 'employee' ? '911001' : purpose === 'other' ? '911003' : '911005', contra: '911201' };
  const m: Record<GuaranteePurpose, string> = { bid: '911101', performance: '911102', retention: '911102', advance: '911107', orders: '911103', customs: '911104', facility: '911105', employee: '911106', other: '911106' };
  return { memo: m[purpose], contra: '911201' };
}

export interface GuaranteeMove { direction: GuaranteeDirection; memo: PostTo; contra: PostTo }
const ln = (p: PostTo, debit: string, credit: string, d: string | null): TreasuryLine => ({ account: p.account, details: [...p.details, null, null, null, null].slice(0, 4) as (string | null)[], debit, credit, description: d });
/* the memo entry of an amount: given — counter-account debited, memo credited; received — the other way round; out = the reverse */
function memoLines(g: GuaranteeMove, amount: string, out: boolean, d: string | null): TreasuryLine[] {
  const inGiven = [ln(g.contra, amount, '0', d), ln(g.memo, '0', amount, d)];
  const inReceived = [ln(g.memo, amount, '0', d), ln(g.contra, '0', amount, d)];
  const lines = g.direction === 'given' ? inGiven : inReceived;
  return out ? lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })) : lines;
}

export interface GuaranteeOpen extends GuaranteeMove { amount: string; collateral?: { amount: string; account: PostTo; bank: PostTo } | null; fee?: { amount: string; account: PostTo; bank: PostTo } | null }
export function guaranteeOpenLines(g: GuaranteeOpen, d: string | null): TreasuryLine[] {
  const lines = memoLines(g, g.amount, false, d);
  if (g.collateral && new Decimal(g.collateral.amount).gt(0)) lines.push(ln(g.collateral.account, g.collateral.amount, '0', d), ln(g.collateral.bank, '0', g.collateral.amount, d));
  if (g.fee && new Decimal(g.fee.amount).gt(0)) lines.push(ln(g.fee.account, g.fee.amount, '0', d), ln(g.fee.bank, '0', g.fee.amount, d));
  return lines;
}

export type GuaranteeIssue = 'state' | 'amount' | 'expiry' | 'account' | 'collateral' | 'demanded';
export interface GuaranteeNow extends GuaranteeMove { state: GuaranteeState; current: string; expiresOn: string | null; collateral: string; collateralAccount: PostTo | null; bank: PostTo | null; demanded?: string }
export interface GuaranteeStepInput { step: GuaranteeStep; amount?: string | null; expiresOn?: string | null; settle?: PostTo | null; result?: PostTo | null; collateralUsed?: string | null; claimWithdrawn?: boolean }

/* a step from the guarantee as it is: the lines (none for an extension), the new amount, state and expiry, or why not */
export function guaranteeStepLines(g: GuaranteeNow, s: GuaranteeStepInput, d: string | null): { lines: TreasuryLine[]; current: string; state: GuaranteeState; expiresOn: string | null; collateral: string; demanded: string } | { issue: GuaranteeIssue } {
  const r = guaranteeStep(g, s, d);
  if ('issue' in r) return r;
  return { demanded: r.state === 'active' ? new Decimal(g.demanded || 0).toString() : '0', ...r };
}
function guaranteeStep(g: GuaranteeNow, s: GuaranteeStepInput, d: string | null): { lines: TreasuryLine[]; current: string; state: GuaranteeState; expiresOn: string | null; collateral: string; demanded?: string } | { issue: GuaranteeIssue } {
  if (g.state !== 'active') return { issue: 'state' };
  const cur = new Decimal(g.current);
  const coll = new Decimal(g.collateral || 0);
  const demanded = new Decimal(g.demanded || 0);
  /* the collateral comes back to the bank when the guarantee ends */
  const back = (amount: Decimal): TreasuryLine[] => (amount.gt(0) && g.collateralAccount && g.bank ? [ln(g.bank, amount.toString(), '0', d), ln(g.collateralAccount, '0', amount.toString(), d)] : []);
  switch (s.step) {
    case 'extend':
      if (!s.expiresOn || (g.expiresOn && s.expiresOn <= g.expiresOn)) return { issue: 'expiry' };
      return { lines: [], current: g.current, state: 'active', expiresOn: s.expiresOn, collateral: g.collateral };
    case 'reduce': {
      const a = new Decimal(s.amount || 0);
      /* never below what is demanded and not yet settled */
      if (a.lte(0) || a.gte(cur) || cur.minus(a).lt(demanded)) return { issue: 'amount' };
      return { lines: memoLines(g, a.toString(), true, d), current: cur.minus(a).toString(), state: 'active', expiresOn: g.expiresOn, collateral: g.collateral };
    }
    case 'demand': {
      /* tracked only: what the beneficiary claims, within what is not claimed yet */
      const a = new Decimal(s.amount || 0);
      if (a.lte(0) || a.gt(cur.minus(demanded))) return { issue: 'amount' };
      return { lines: [], current: g.current, state: 'active', expiresOn: g.expiresOn, collateral: g.collateral, demanded: demanded.plus(a).toString() };
    }
    case 'settle': {
      /* a settlement the bank confirms, for part (or all) of the guarantee; the remainder stays live */
      const a = new Decimal(s.amount || 0);
      if (a.lte(0) || a.gt(cur)) return { issue: 'amount' };
      if (!s.result) return { issue: 'account' };
      const lines = memoLines(g, a.toString(), true, d);
      let collLeft = coll;
      if (g.direction === 'received') {
        if (!s.settle) return { issue: 'account' };
        lines.push(ln(s.settle, a.toString(), '0', d), ln(s.result, '0', a.toString(), d));
      } else {
        const used = new Decimal(s.collateralUsed || 0);
        if (used.lt(0) || used.gt(coll) || used.gt(a) || (used.gt(0) && !g.collateralAccount)) return { issue: 'collateral' };
        const fromBank = a.minus(used);
        if (fromBank.gt(0) && !(s.settle ?? g.bank)) return { issue: 'account' };
        lines.push(ln(s.result, a.toString(), '0', d));
        if (used.gt(0)) lines.push(ln(g.collateralAccount!, '0', used.toString(), d));
        if (fromBank.gt(0)) lines.push(ln((s.settle ?? g.bank)!, '0', fromBank.toString(), d));
        collLeft = coll.minus(used);
      }
      const left = cur.minus(a);
      const demandLeft = Decimal.max(demanded.minus(a), 0).toString();
      /* settled in full: the guarantee ends and what is left of the collateral returns */
      if (left.isZero()) return { lines: [...lines, ...back(collLeft)], current: '0', state: 'forfeited', expiresOn: g.expiresOn, collateral: '0', demanded: '0' };
      return { lines, current: left.toString(), state: 'active', expiresOn: g.expiresOn, collateral: collLeft.toString(), demanded: demandLeft };
    }
    case 'release':
      /* F-9n (audit AU-G3): a claim the beneficiary made and nobody settled does not vanish silently: the release says
         that the beneficiary withdrew it (or the claim is settled first) */
      if (demanded.gt(0) && !s.claimWithdrawn) return { issue: 'demanded' };
      return { lines: [...memoLines(g, cur.toString(), true, d), ...back(coll)], current: '0', state: 'released', expiresOn: g.expiresOn, collateral: '0' };
    case 'forfeit': {
      /* the amount really paid (given) or collected (received): at most the guarantee */
      const a = new Decimal(s.amount || 0);
      if (a.lte(0) || a.gt(cur)) return { issue: 'amount' };
      if (!s.result) return { issue: 'account' };
      const lines = memoLines(g, cur.toString(), true, d);
      if (g.direction === 'received') {
        if (!s.settle) return { issue: 'account' };
        lines.push(ln(s.settle, a.toString(), '0', d), ln(s.result, '0', a.toString(), d));
        return { lines, current: '0', state: 'forfeited', expiresOn: g.expiresOn, collateral: '0' };
      }
      /* given: the loss is paid from the collateral first, the rest from the bank; what is left of the collateral returns */
      const fromColl = Decimal.min(coll, a); const fromBank = a.minus(fromColl);
      if (fromBank.gt(0) && !(s.settle ?? g.bank)) return { issue: 'account' };
      lines.push(ln(s.result, a.toString(), '0', d));
      if (fromColl.gt(0) && g.collateralAccount) lines.push(ln(g.collateralAccount, '0', fromColl.toString(), d));
      if (fromBank.gt(0)) lines.push(ln((s.settle ?? g.bank)!, '0', fromBank.toString(), d));
      return { lines: [...lines, ...back(coll.minus(fromColl))], current: '0', state: 'forfeited', expiresOn: g.expiresOn, collateral: '0' };
    }
  }
}

/* expiring within the given number of days (an active guarantee with an expiry) */
export const guaranteeExpiring = (g: { state: GuaranteeState; expiresOn: string | null }, today: string, days: number) => {
  if (g.state !== 'active' || !g.expiresOn) return false;
  const lim = new Date(Date.parse(`${today}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
  return g.expiresOn <= lim;
};
