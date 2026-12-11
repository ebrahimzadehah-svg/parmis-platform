/* Treasury, step F-2a (ADR-064; FINANCE_DESIGN.md): receipts, payments, transfers and the life of a cheque. Every event
   gives the lines of one system voucher; a cheque moves only along its allowed steps, each one voucher. Pure rules, no
   I/O; amounts are decimal strings in the book currency (exact, never JavaScript numbers). */
import Decimal from 'decimal.js';

export interface PostTo { account: string; details: readonly (string | null)[] }
export interface TreasuryLine { account: string; details: (string | null)[]; debit: string; credit: string; description: string | null }
const line = (to: PostTo, debit: string, credit: string, description: string | null): TreasuryLine => ({ account: to.account, details: [0, 1, 2, 3].map((i) => to.details[i] ?? null), debit, credit, description });

export type TreasuryKind = 'receipt' | 'payment' | 'transfer';
/* a receipt: the bank or cash box is debited, the counter account credited; a payment the other way; a transfer from
   one bank or box to another */
export function treasuryLines(kind: TreasuryKind, amount: string, treasury: PostTo, counter: PostTo, description: string | null): TreasuryLine[] {
  if (kind === 'receipt') return [line(treasury, amount, '0', description), line(counter, '0', amount, description)];
  if (kind === 'payment') return [line(counter, amount, '0', description), line(treasury, '0', amount, description)];
  /* transfer: counter is the receiving bank or box */
  return [line(counter, amount, '0', description), line(treasury, '0', amount, description)];
}

/* ---------------------------------------------------------------- cheques */
export type ChequeDirection = 'received' | 'issued';
export type ChequeState = 'in-hand' | 'in-collection' | 'cleared' | 'bounced' | 'returned' | 'endorsed' | 'issued' | 'cancelled' | 'replaced';
export type ChequeStep = 'deposit' | 'clear' | 'bounce' | 'return' | 'endorse' | 'cancel' | 'replace' | 'unendorse';

/* the allowed steps of each state (received: in hand → in collection → cleared | bounced → back in hand…; issued:
   issued → cleared | cancelled). A final state takes no step. F-9g (AUD-008 TR-11): an endorsed cheque the supplier
   gives back is in hand again ("unendorse"), to be deposited, returned to its drawer or endorsed anew. */
const FLOW: Record<ChequeState, Partial<Record<ChequeStep, ChequeState>>> = {
  'in-hand': { deposit: 'in-collection', clear: 'cleared', return: 'returned', endorse: 'endorsed', replace: 'replaced' },
  'in-collection': { clear: 'cleared', bounce: 'bounced' },
  bounced: { deposit: 'in-collection', return: 'returned', endorse: 'endorsed', replace: 'replaced' },
  /* F-9h (TR-13): an issued cheque the payee gives back (unpaid, not wanted) is returned: the debt to the payee comes back */
  issued: { clear: 'cleared', cancel: 'cancelled', replace: 'replaced', return: 'returned' },
  endorsed: { unendorse: 'in-hand' },
  cleared: {}, returned: {}, cancelled: {}, replaced: {},
};
export function chequeNext(state: ChequeState, step: ChequeStep): ChequeState | null { return FLOW[state][step] ?? null; }
export function chequeSteps(state: ChequeState): ChequeStep[] { return Object.keys(FLOW[state]) as ChequeStep[]; }
export const chequeFinal = (s: ChequeState) => chequeSteps(s).length === 0;

/* the accounts a cheque moves between (from the company's settings) */
export interface ChequeAccounts { receivable: PostTo; inCollection: PostTo; payable: PostTo }
export interface ChequeMove {
  direction: ChequeDirection; amount: string; party: PostTo;
  /* the bank of the deposit or of the clearing (receivable cleared from hand, or an issued cheque's bank) */
  bank: PostTo | null;
  /* the supplier a received cheque is endorsed to */
  endorsee: PostTo | null;
}

/* the lines of a cheque's first entry: received (receivable / party) or issued (party / payable) */
export function chequeOpenLines(c: ChequeMove, acc: ChequeAccounts, description: string | null): TreasuryLine[] {
  return c.direction === 'received'
    ? [line(acc.receivable, c.amount, '0', description), line(c.party, '0', c.amount, description)]
    : [line(c.party, c.amount, '0', description), line(acc.payable, '0', c.amount, description)];
}

export type ChequeIssue = 'step' | 'bank' | 'endorsee';
/* the lines of a step from a state; null with the issue when the step is not allowed or something is missing */
export function chequeStepLines(state: ChequeState, step: ChequeStep, c: ChequeMove, acc: ChequeAccounts, description: string | null): { to: ChequeState; lines: TreasuryLine[] } | { issue: ChequeIssue } {
  const to = chequeNext(state, step);
  if (!to) return { issue: 'step' };
  const a = c.amount;
  if (c.direction === 'issued') {
    if (step === 'clear') return c.bank ? { to, lines: [line(acc.payable, a, '0', description), line(c.bank, '0', a, description)] } : { issue: 'bank' };
    /* cancelled before clearing: the issue is undone */
    return { to, lines: [line(acc.payable, a, '0', description), line(c.party, '0', a, description)] };
  }
  switch (step) {
    case 'deposit': return { to, lines: [line(acc.inCollection, a, '0', description), line(acc.receivable, '0', a, description)] };
    case 'clear':
      if (!c.bank) return { issue: 'bank' };
      return { to, lines: [line(c.bank, a, '0', description), line(state === 'in-collection' ? acc.inCollection : acc.receivable, '0', a, description)] };
    case 'bounce': return { to, lines: [line(acc.receivable, a, '0', description), line(acc.inCollection, '0', a, description)] };
    case 'return': return { to, lines: [line(c.party, a, '0', description), line(acc.receivable, '0', a, description)] };
    case 'endorse': return c.endorsee ? { to, lines: [line(c.endorsee, a, '0', description), line(acc.receivable, '0', a, description)] } : { issue: 'endorsee' };
    /* the inverse of the endorsement, on the supplier (and details) it was endorsed to: the supplier is owed again */
    case 'unendorse': return c.endorsee ? { to, lines: [line(acc.receivable, a, '0', description), line(c.endorsee, '0', a, description)] } : { issue: 'endorsee' };
    default: return { issue: 'step' };
  }
}

/* F-9a TR-12: a cheque replaced by another (a new date or amount agreed with the party): the old one leaves as if
   returned (received) or cancelled (issued), and the new one enters, in one voucher; a different amount stays on the
   party's account. Only from a state that still holds the cheque (in hand, bounced; issued). */
export function chequeReplaceLines(state: ChequeState, old: ChequeMove, next: ChequeMove, acc: ChequeAccounts, description: string | null): TreasuryLine[] | null {
  if (chequeNext(state, 'replace') !== 'replaced' || old.direction !== next.direction) return null;
  const out = old.direction === 'received'
    ? [line(old.party, old.amount, '0', description), line(acc.receivable, '0', old.amount, description)]
    : [line(acc.payable, old.amount, '0', description), line(old.party, '0', old.amount, description)];
  return [...out, ...chequeOpenLines(next, acc, description)];
}

/* the usual cheque accounts of the Iranian standard chart (the company may change them); France: set by the company */
export const DEFAULT_CHEQUE_ACCOUNTS: Readonly<Record<'ir' | 'fr', { receivable: string; inCollection: string; payable: string } | null>> = {
  ir: { receivable: '111202', inCollection: '111204', payable: '211002' },
  fr: null,
};

/* F-9n (audit AU-E1): a cheque settles the invoices of its party like a receipt or a payment (received: sales, issued:
   purchase), while it stands: in hand, at the bank, cleared or passed on to a supplier. A cheque that bounces, is
   given back or is cancelled no longer settles them: its allocations are removed and the invoices are open again. A
   replaced cheque hands its allocations to the cheque that replaces it, up to that cheque's amount. */
export const CHEQUE_SETTLES: readonly ChequeState[] = ['in-hand', 'in-collection', 'cleared', 'endorsed', 'issued'];
export const chequeSettles = (s: ChequeState) => CHEQUE_SETTLES.includes(s);
export const chequeStepReleases = (step: ChequeStep) => step === 'bounce' || step === 'return' || step === 'cancel';
/* which allocations move to the replacing cheque (oldest first, the last cut to fit), the rest are released */
export function carryAllocations<T extends { amount: string }>(allocs: T[], newAmount: string): { keep: (T & { amount: string })[]; release: T[] } {
  let room = new Decimal(newAmount);
  const keep: (T & { amount: string })[] = []; const release: T[] = [];
  for (const a of allocs) {
    if (room.lte(0)) { release.push(a); continue; }
    const take = Decimal.min(room, a.amount);
    keep.push({ ...a, amount: take.toString() });
    if (take.lt(a.amount)) release.push({ ...a, amount: new Decimal(a.amount).minus(take).toString() });
    room = room.minus(take);
  }
  return { keep, release };
}
