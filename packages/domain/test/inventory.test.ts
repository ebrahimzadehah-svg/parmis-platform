import { describe, expect, it } from 'vitest';
import { clientMaterialVariance, countAdjustment, countApprovalIssue, EMPTY_BALANCE, kardex, matchIssues, reorderSuggestion, stockIn, stockOut, varianceSplit, type Balance } from '../src/inventory';
import { dutyIssue, equalisedPrice, lineProgress, rankOffers } from '../src/procurement';

const ok = (r: ReturnType<typeof stockOut>) => { if ('problem' in r) throw new Error(r.problem); return r; };

describe('inventory (INVENTORY-PURCHASING.md scenarios)', () => {
  it('B: moving average 10 and 14 gives 12; 50 issued to a project cost 600; 150 left at 1,800', () => {
    let b: Balance = stockIn(EMPTY_BALANCE, 100, 10).balance;
    b = stockIn(b, 100, 14).balance;
    expect(b).toEqual({ qty: 200, value: 2400 });
    const out = ok(stockOut(b, 50));
    expect(out.value).toBe(600);
    expect(out.balance).toEqual({ qty: 150, value: 1800 });
  });
  it('the stock never goes below zero; the last unit takes exactly the value left, no residue', () => {
    let b = stockIn(EMPTY_BALANCE, 3, 10).balance;
    b = stockIn(b, 1, 11).balance; /* 41 for 4 */
    expect(stockOut(b, 5)).toEqual({ problem: 'negative-stock' });
    expect(stockOut(b, 0)).toEqual({ problem: 'qty' });
    const a = ok(stockOut(b, 1)); /* 41/4 = 10.25 → 10 */
    expect(a.value).toBe(10);
    const rest = ok(stockOut(a.balance, 3));
    expect(rest.value).toBe(31);
    expect(rest.balance).toEqual({ qty: 0, value: 0 });
    /* a quantity equal within rounding takes exactly the value left: nothing is lost from the books */
    expect(ok(stockOut({ qty: 1, value: 1e9 }, 1 + 5e-10)).value).toBe(1e9);
  });
  it('euros keep cents; rials none', () => {
    expect(stockIn(EMPTY_BALANCE, 3, 0.335, 2).value).toBe(1.01);
    expect(stockIn(EMPTY_BALANCE, 3, 0.335, 0).value).toBe(1);
  });
  it('C: a price difference goes to the stock for what is left and to the consumption for what was issued', () => {
    expect(varianceSplit(20, 20, 20)).toEqual({ toStock: 20, toConsumed: 0 });
    expect(varianceSplit(20, 20, 0)).toEqual({ toStock: 0, toConsumed: 20 });
    expect(varianceSplit(20, 20, 5)).toEqual({ toStock: 5, toConsumed: 15 });
  });
  it('G: counted 147 of 150 at 12 is −3 and −36; a surplus is valued at the average; the counter does not approve', () => {
    const b = { qty: 150, value: 1800 };
    expect(countAdjustment(b, 147)).toEqual({ qty: -3, value: -36 });
    expect(countAdjustment(b, 152)).toEqual({ qty: 2, value: 24 });
    expect(countAdjustment(b, 150)).toEqual({ qty: 0, value: 0 });
    expect(countApprovalIssue('u1', 'u1')).toBe('counter-approves');
    expect(countApprovalIssue('u1', 'u2')).toBeNull();
  });
  it('J: reorder point 20 × (7 + 3) = 200; at 180 a requisition is suggested, never made', () => {
    expect(reorderSuggestion({ onHand: 180, onOrder: 0, dailyUse: 20, leadDays: 7, safetyDays: 3 })).toEqual({ point: 200, suggest: true, qty: 160 });
    expect(reorderSuggestion({ onHand: 180, onOrder: 40, dailyUse: 20, leadDays: 7, safetyDays: 3 }).suggest).toBe(false);
  });
  it('E: 950 bags issued against 900 theoretical plus 3% is 23 bags over', () => {
    expect(clientMaterialVariance(950, 900, 3)).toEqual({ allowed: 927, excess: 23 });
    expect(clientMaterialVariance(900, 900, 3).excess).toBe(0);
  });
  it('A: matching never takes more than was received and not yet matched; a price beyond tolerance is an exception', () => {
    const base = { receivedQty: 100, matchedQty: 80, orderPrice: 10, invoicePrice: 10, tolerancePct: 0 };
    expect(matchIssues({ ...base, qty: 20 })).toEqual([]);
    expect(matchIssues({ ...base, qty: 21 })).toEqual(['over-match']);
    expect(matchIssues({ ...base, qty: 20, invoicePrice: 11 })).toEqual(['price-variance']);
    expect(matchIssues({ ...base, qty: 20, invoicePrice: 10.4, tolerancePct: 5 })).toEqual([]);
    expect(matchIssues({ ...base, qty: 0 })).toEqual(['qty']);
  });
  it('the stock card keeps the running balance', () => {
    const k = kardex([{ kind: 'receipt', qty: 100, value: 1000 }, { kind: 'receipt', qty: 100, value: 1400 }, { kind: 'issue', qty: 50, value: 600 }, { kind: 'adjust-out', qty: 3, value: 36 }]);
    expect(k.map((x) => x.balance)).toEqual([{ qty: 100, value: 1000 }, { qty: 200, value: 2400 }, { qty: 150, value: 1800 }, { qty: 147, value: 1764 }]);
  });
});

describe('procurement (INVENTORY-PURCHASING.md scenarios)', () => {
  it('H: 1,000 on 30 days\' credit is 970.87; 980 paid 30 days ahead is 1,009.40; A wins; an offer without technical approval is out', () => {
    expect(equalisedPrice(1000, 30, 3)).toBeCloseTo(970.87, 2);
    expect(equalisedPrice(980, -30, 3)).toBeCloseTo(1009.4, 2);
    const r = rankOffers([{ id: 'A', price: 1000, payDays: 30, technical: true }, { id: 'B', price: 980, payDays: -30, technical: true }, { id: 'C', price: 500, payDays: 0, technical: false }], { price: 100 }, 3);
    expect(r.find((x) => x.id === 'A')!.rank).toBe(1);
    expect(r.find((x) => x.id === 'B')!.rank).toBe(2);
    expect(r.find((x) => x.id === 'C')).toMatchObject({ rank: null, excluded: true });
    /* another criterion can turn it */
    const q = rankOffers([{ id: 'A', price: 1000, payDays: 30, technical: true, marks: { delivery: 2 } }, { id: 'B', price: 980, payDays: -30, technical: true, marks: { delivery: 10 } }], { price: 60, delivery: 40 }, 3);
    expect(q.find((x) => x.id === 'B')!.rank).toBe(1);
  });
  it('I: the requester does not approve, the buyer does not accept the receipt, the receiver does not approve the invoice', () => {
    expect(dutyIssue({ step: 'approve-requisition', actor: 'u1', requester: 'u1' })).toBe('requester-approves');
    expect(dutyIssue({ step: 'approve-order', actor: 'u2', requester: 'u1' })).toBeNull();
    expect(dutyIssue({ step: 'accept-receipt', actor: 'u3', buyer: 'u3' })).toBe('buyer-receives');
    expect(dutyIssue({ step: 'approve-invoice', actor: 'u4', receiver: 'u4' })).toBe('receiver-approves-invoice');
    expect(dutyIssue({ step: 'approve-invoice', actor: 'u5', receiver: 'u4' })).toBeNull();
  });
  it('an order line: open, partly received, received (to invoice), closed', () => {
    expect(lineProgress({ ordered: 100, received: 0, invoiced: 0 }).state).toBe('open');
    expect(lineProgress({ ordered: 100, received: 60, invoiced: 0 })).toEqual({ toReceive: 40, toInvoice: 60, state: 'partly-received' });
    expect(lineProgress({ ordered: 100, received: 100, invoiced: 80 })).toEqual({ toReceive: 0, toInvoice: 20, state: 'received' });
    expect(lineProgress({ ordered: 100, received: 100, invoiced: 100 }).state).toBe('closed');
  });
});

describe('procurement: split orders (internal audit PRC-07)', () => {
  it('counts the orders to the same supplier within 30 days before this one', async () => {
    const { splitOrders } = await import('../src/procurement');
    const others = [{ supplier: 'S1', day: '2026-12-01', total: 400 }, { supplier: 'S1', day: '2026-11-10', total: 300 }, { supplier: 'S1', day: '2026-11-01', total: 900 }, { supplier: 'S2', day: '2026-12-05', total: 700 }, { supplier: 'S1', day: '2026-12-20', total: 50 }];
    expect(splitOrders({ supplier: 'S1', day: '2026-12-10' }, others)).toEqual({ count: 2, total: 700 });
    expect(splitOrders({ supplier: 'S3', day: '2026-12-10' }, others)).toEqual({ count: 0, total: 0 });
  });
});
