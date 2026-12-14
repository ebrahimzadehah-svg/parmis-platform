/* Procurement: the pure rules (docs/research/rnd/INVENTORY-PURCHASING.md sections 6.1 and 6.2). */

/* An offer's price brought to the day of delivery (scenario H): money paid later is worth less, paid earlier worth more,
   at the company's monthly rate (the legacy's setting, 3% a month by default). payDays is when payment falls after
   delivery: 30 for thirty days' credit, -30 for full payment thirty days before delivery. */
export const equalisedPrice = (price: number, payDays: number, monthlyRatePct: number) => price * (1 + monthlyRatePct / 100) ** (-payDays / 30);

/* the offers compared: an offer that failed the technical gate is out; the others are ranked by their weighted score,
   where price earns its weight in proportion to the lowest equalised price, and each other criterion by its 0..10 mark */
export interface Offer { id: string; price: number; payDays: number; technical: boolean; marks?: Record<string, number> }
export interface Weights { price: number; [criterion: string]: number }
export function rankOffers(offers: readonly Offer[], weights: Weights, monthlyRatePct: number): { id: string; equalised: number; score: number; rank: number | null; excluded: boolean }[] {
  const eq = offers.map((o) => ({ o, equalised: equalisedPrice(o.price, o.payDays, monthlyRatePct) }));
  const valid = eq.filter((x) => x.o.technical);
  const best = valid.length ? Math.min(...valid.map((x) => x.equalised)) : 0;
  const total = Object.values(weights).reduce((s, w) => s + w, 0) || 1;
  const scored = eq.map(({ o, equalised }) => {
    if (!o.technical) return { id: o.id, equalised, score: 0, excluded: true };
    let s = weights.price * (best / equalised);
    for (const [k, w] of Object.entries(weights)) if (k !== 'price') s += (w * Math.max(0, Math.min(10, o.marks?.[k] ?? 0))) / 10;
    return { id: o.id, equalised, score: (s / total) * 100, excluded: false };
  });
  const order = scored.filter((x) => !x.excluded).sort((a, b) => b.score - a.score || a.equalised - b.equalised);
  return scored.map((x) => ({ ...x, rank: x.excluded ? null : order.findIndex((y) => y.id === x.id) + 1 }));
}

/* separation of duties (scenario I): who asked does not approve, who bought does not accept the receipt, who received
   does not approve the invoice */
export type DutyProblem = 'requester-approves' | 'buyer-receives' | 'receiver-approves-invoice';
export function dutyIssue(x: { step: 'approve-requisition' | 'approve-order' | 'accept-receipt' | 'approve-invoice'; actor: string; requester?: string | null; buyer?: string | null; receiver?: string | null }): DutyProblem | null {
  if ((x.step === 'approve-requisition' || x.step === 'approve-order') && x.requester === x.actor) return 'requester-approves';
  if (x.step === 'accept-receipt' && x.buyer === x.actor) return 'buyer-receives';
  if (x.step === 'approve-invoice' && x.receiver === x.actor) return 'receiver-approves-invoice';
  return null;
}

/* an order line's state from what was received and invoiced */
export function lineProgress(x: { ordered: number; received: number; invoiced: number }): { toReceive: number; toInvoice: number; state: 'open' | 'partly-received' | 'received' | 'closed' } {
  const toReceive = Math.max(0, x.ordered - x.received);
  const toInvoice = Math.max(0, x.received - x.invoiced);
  const state = x.received <= 0 ? 'open' : toReceive > 0 ? 'partly-received' : toInvoice > 0 ? 'received' : 'closed';
  return { toReceive, toInvoice, state };
}

/* Orders split to stay under an approval threshold (internal audit PRC-07): the other orders to the same supplier of the
   same legal entity submitted or approved within the window before this one, their count and their total with it. The
   route can then condition a stage on the combined total; the page warns. */
export const SPLIT_WINDOW_DAYS = 30;
export function splitOrders(current: { supplier: string; day: string }, others: readonly { supplier: string; day: string; total: number }[], windowDays = SPLIT_WINDOW_DAYS): { count: number; total: number } {
  const from = new Date(Date.parse(`${current.day}T00:00:00Z`) - windowDays * 86_400_000).toISOString().slice(0, 10);
  const near = others.filter((o) => o.supplier === current.supplier && o.day >= from && o.day <= current.day);
  return { count: near.length, total: near.reduce((s, o) => s + o.total, 0) };
}

/* E-09 audit EXT-05: what a purchase line's unit text means for a hire (hour, day or month), so a term never prices hours
   at a monthly price; another unit is not a hire unit */
export function hireUnitOf(unit: string): 'hour' | 'day' | 'month' | null {
  const u = unit.trim().toLowerCase().replace(/\.$/, '');
  if (['h', 'hr', 'hrs', 'hour', 'hours', 'ساعت', 'heure', 'heures'].includes(u)) return 'hour';
  if (['d', 'day', 'days', 'روز', 'jour', 'jours', 'j'].includes(u)) return 'day';
  if (['mo', 'month', 'months', 'ماه', 'mois'].includes(u)) return 'month';
  return null;
}
