import Decimal from 'decimal.js';
import { describe, expect, it } from 'vitest';
import { addMonthsIso, assetPlan, effectiveFrom, exitLines, idleIssue, isIdle, rollForward, type LifeAsset, type LifeBooked, type LifePeriod } from '../src/asset-life';
import { nextDepreciation, type AssetTerms } from '../src/fixed-assets';
import { detailsAt, openingIssue } from '../src/asset-register';

/* twelve months of 2026, then twelve of 2027 */
const periods: LifePeriod[] = [2026, 2027].flatMap((y) => Array.from({ length: 12 }, (_, m) => {
  const mm = String(m + 1).padStart(2, '0');
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return { start: `${y}-${mm}-01`, end: `${y}-${mm}-${last}` };
}));
const none = new Map<string, LifeBooked>();
const base: LifeAsset = { cost: '1200', residual: '0', method: 'straight', lifeMonths: 12, rate: null, unitsTotal: null, openingAccumulated: '0', openingMonths: 0 };
const amounts = (p: ReturnType<typeof assetPlan>) => p.rows.map((r) => r.amount);
const sum = (xs: string[]) => xs.reduce((t, x) => t.plus(x), new Decimal(0)).toString();

/* n months from January 2026 */
const months = (n: number): LifePeriod[] => Array.from({ length: n }, (_, k) => {
  const y = 2026 + Math.floor(k / 12); const m = k % 12;
  return { start: `${y}-${String(m + 1).padStart(2, '0')}-01`, end: `${y}-${String(m + 1).padStart(2, '0')}-${new Date(Date.UTC(y, m + 1, 0)).getUTCDate()}` };
});

describe('the life of a fixed asset (F-10b)', () => {
  it('an opening asset spreads what is left over the life left, never a catch-up in the last period (F-10c, AUD-008 FA-OPEN-03)', () => {
    const P = months(80);
    const plan = (x: Partial<LifeAsset>) => assetPlan({ ...base, cost: '12000', lifeMonths: 120, ...x }, P, [], [], none, new Map(), 0);
    /* 3,000 depreciated in 60 of 120 months: 9,000 left over 60 months, 150 each, carrying amount 0 at the end */
    const a = plan({ openingAccumulated: '3000', openingMonths: 60 });
    expect(new Set(amounts(a))).toEqual(new Set(['150'])); expect(a.rows).toHaveLength(60); expect(sum(amounts(a))).toBe('9000'); expect(a.accumulated).toBe('12000');
    /* residual 2,000, 4,000 depreciated: 6,000 over 60 months, 100 each, carrying amount 2,000 */
    const b = plan({ residual: '2000', openingAccumulated: '4000', openingMonths: 60 });
    expect(new Set(amounts(b))).toEqual(new Set(['100'])); expect(b.rows).toHaveLength(60); expect(b.accumulated).toBe('10000');
    /* a proportional history: the same 100 as before */
    expect(new Set(amounts(plan({ openingAccumulated: '6000', openingMonths: 60 })))).toEqual(new Set(['100']));
    /* fully depreciated: nothing */
    expect(plan({ openingAccumulated: '12000', openingMonths: 120 }).rows).toHaveLength(0);
    /* rounding only: 1,000 over 3 months */
    expect(amounts(plan({ cost: '1300', lifeMonths: 4, openingAccumulated: '300', openingMonths: 1 }))).toEqual(['333', '333', '334']);
  });

  it('the details of a period by the moves\' dates, not the details of today (F-10c, AUD-008 FA-05)', () => {
    const moves = [{ date: '2026-02-15', fromDetails: ['A'], toDetails: ['B'] }, { date: '2026-04-15', fromDetails: ['B'], toDetails: ['C'] }];
    expect(detailsAt('2026-01-31', moves, ['C'])).toEqual(['A']);
    expect(detailsAt('2026-02-28', moves, ['C'])).toEqual(['B']);
    expect(detailsAt('2026-03-31', moves, ['C'])).toEqual(['B']);
    expect(detailsAt('2026-04-30', moves, ['C'])).toEqual(['C']);
    expect(detailsAt('2026-04-15', [...moves].reverse(), ['C'])).toEqual(['C']);
    expect(detailsAt('2026-01-31', [], ['Z'])).toEqual(['Z']);
  });

  it('an opening asset whose life is used up with an amount still to depreciate is refused (F-10c)', () => {
    expect(openingIssue({ cost: '12000', residual: '0', accumulated: '11000', monthsUsed: 120, lifeMonths: 120, depreciable: true })).toBe('exhausted');
    expect(openingIssue({ cost: '12000', residual: '0', accumulated: '12000', monthsUsed: 120, lifeMonths: 120, depreciable: true })).toBeNull();
    expect(openingIssue({ cost: '12000', residual: '0', accumulated: '11000', monthsUsed: 119, lifeMonths: 120, depreciable: true })).toBeNull();
  });

  it('nothing happened: the same amounts as the rules of F-6c, straight, declining and opening', () => {
    const cases: [LifeAsset, AssetTerms, number][] = [
      [{ ...base, cost: '1000', residual: '100', lifeMonths: 7 }, { cost: '1000', residual: '100', method: 'straight', lifeMonths: 7, rate: null }, 0],
      [{ ...base, method: 'declining', lifeMonths: null, rate: '25' }, { cost: '1200', residual: '0', method: 'declining', lifeMonths: null, rate: '25' }, 0],
      /* an opening asset with a proportional history: 400 over 4 of 12 months */
      [{ ...base, openingAccumulated: '400', openingMonths: 4 }, { cost: '1200', residual: '0', method: 'straight', lifeMonths: 12, rate: null }, 4],
    ];
    for (const [a, t, start] of cases) {
      const old: string[] = []; let done = new Decimal(a.openingAccumulated);
      for (let i = start; i < start + 24; i++) { const v = nextDepreciation(t, i, done.toString(), 2); if (new Decimal(v).isZero()) break; old.push(v); done = done.plus(v); }
      expect(amounts(assetPlan(a, periods, [], [], none, new Map(), 2))).toEqual(old);
    }
  });

  it('booked periods stay as booked; the plan goes on from them', () => {
    const booked = new Map<string, LifeBooked>([['2026-01-31', { amount: '150.00', factor: '1', units: null }]]);
    const p = assetPlan(base, periods, [], [], booked, new Map(), 2);
    expect(p.rows[0]).toMatchObject({ amount: '150.00', booked: true });
    expect(p.rows[1]).toMatchObject({ amount: '100.00', booked: false });
    expect(sum(amounts(p))).toBe('1200');
    expect(p.rows.length).toBe(12);
    expect(p.rows.at(-1)!.amount).toBe('50.00');
  });

  it('an improvement adds to the cost and spreads what is left over the life left, with the months it adds (FA-06)', () => {
    const p = assetPlan(base, periods, [{ kind: 'improvement', effectiveFrom: '2026-07-01', amount: '600', lifeAdd: 6 }], [], none, new Map(), 2);
    /* 6 × 100, then (1200 + 600 − 600) / (12 + 6 − 6) = 100 for 12 months */
    expect(amounts(p).slice(0, 6)).toEqual(Array(6).fill('100.00'));
    expect(amounts(p).slice(6)).toEqual(Array(12).fill('100.00'));
    expect(p.cost).toBe('1800.00'); expect(p.accumulated).toBe('1800.00'); expect(p.stop).toBe('done');
    /* without months added: 1200 over the 6 months left */
    const q = assetPlan(base, periods, [{ kind: 'improvement', effectiveFrom: '2026-07-01', amount: '600', lifeAdd: 0 }], [], none, new Map(), 2);
    expect(amounts(q).slice(6)).toEqual(Array(6).fill('200.00'));
    expect(q.stop).toBe('done');
  });

  it('a change at the start of a year: straight to declining, or a new life left (FA-08)', () => {
    const toDeclining = assetPlan({ ...base, cost: '2400', lifeMonths: 24 }, periods, [{ kind: 'change', effectiveFrom: '2027-01-01', method: 'declining', lifeMonths: null, rate: '12', units: null }], [], none, new Map(), 2);
    expect(toDeclining.rows[11]).toMatchObject({ amount: '100.00', method: 'straight' });
    /* (2400 − 1200) × 12% / 12 */
    expect(toDeclining.rows[12]).toMatchObject({ amount: '12.00', method: 'declining' });
    const longer = assetPlan({ ...base, cost: '2400', lifeMonths: 24 }, periods, [{ kind: 'change', effectiveFrom: '2027-01-01', method: 'straight', lifeMonths: 24, rate: null, units: null }], [], none, new Map(), 2);
    expect(longer.rows[12]!.amount).toBe('50.00');
    expect(longer.lifeLeft).toBe('12');
  });

  it('units of production: left × units over units left; no units, the asset waits; zero units, nothing that period (FA-07)', () => {
    const a: LifeAsset = { ...base, method: 'units', lifeMonths: null, unitsTotal: '1000' };
    const u = new Map([['2026-01-31', '100'], ['2026-02-28', '0'], ['2026-03-31', '300']]);
    const p = assetPlan(a, periods, [], [], none, u, 2);
    expect(amounts(p)).toEqual(['120.00', '0.00', '360.00']);
    expect(p.stop).toBe('units-missing'); expect(p.stopAt).toBe('2026-04-30');
    expect(p.unitsLeft).toBe('600');
    /* a new estimate of the units left from 2026-03: 500 more, so the third period takes left × 100 / 500 */
    const re = assetPlan({ ...a, cost: '1000' }, periods, [{ kind: 'change', effectiveFrom: '2026-03-01', method: 'units', lifeMonths: null, rate: null, units: '500' }], [], none, new Map([['2026-01-31', '100'], ['2026-02-28', '100'], ['2026-03-31', '100']]), 2);
    expect(amounts(re)).toEqual(['100.00', '100.00', '160.00']);
    /* more units than are left: the rest of the cost */
    const all = assetPlan(a, periods, [], [], none, new Map([['2026-01-31', '1500']]), 2);
    expect(amounts(all)).toEqual(['1200.00']);
  });

  it('idle for more than six months: 30% of a normal period and 0.3 of a month of the life; the rest later (FA-09)', () => {
    const p = assetPlan(base, periods, [], [{ from: '2026-03-01', to: '2026-08-31' }], none, new Map(), 2);
    expect(amounts(p).slice(0, 2)).toEqual(['100.00', '100.00']);
    expect(amounts(p).slice(2, 8)).toEqual(Array(6).fill('30.00'));
    expect(p.rows[2]!.factor).toBe('0.3');
    /* the whole cost is still depreciated, later: 2 + 6 × 0.3 + 8 full months, then the 0.2 left takes the rest */
    expect(sum(amounts(p))).toBe('1200');
    expect(p.rows.length).toBe(17); expect(p.rows.at(-1)!.amount).toBe('20.00');
    /* idle months used 0.3 of the life each: an improvement after them spreads over 12 − 2.6 = 9.4 months */
    const later = assetPlan(base, periods, [{ kind: 'improvement', effectiveFrom: '2026-05-01', amount: '94', lifeAdd: 0 }], [{ from: '2026-01-01', to: '2026-02-28' }], none, new Map(), 2);
    expect(amounts(later).slice(0, 5)).toEqual(['30.00', '30.00', '100.00', '100.00', '110.00']);
    /* a partly idle month is a normal month */
    expect(isIdle({ start: '2026-03-01', end: '2026-03-31' }, [{ from: '2026-03-02', to: null }])).toBe(false);
  });

  it('the first period an event acts on, never a booked one; six months and a day', () => {
    expect(effectiveFrom('2026-03-15', periods, null, true)).toBe('2026-04-01');
    expect(effectiveFrom('2026-03-15', periods, null, false)).toBe('2026-03-01');
    expect(effectiveFrom('2026-03-15', periods, '2026-06-30', true)).toBe('2026-07-01');
    expect(effectiveFrom('2025-03-15', periods, null, true)).toBeNull();
    expect(effectiveFrom('2027-12-15', periods, null, true)).toBe('2028-01-01');
    expect(addMonthsIso('2026-08-31', 6)).toBe('2027-02-28');
    expect(idleIssue({ from: '2026-01-01', to: null, today: '2026-07-01', others: [] })).toBe('too-short');
    expect(idleIssue({ from: '2026-01-01', to: null, today: '2026-07-02', others: [] })).toBeNull();
    expect(idleIssue({ from: '2026-01-01', to: '2025-12-01', today: '2027-01-01', others: [] })).toBe('order');
    expect(idleIssue({ from: '2026-09-01', to: null, today: '2027-06-01', others: [{ from: '2026-01-01', to: '2026-09-15' }] })).toBe('overlap');
  });

  it('an exit: what came in and went out against the book value; an exchange with cash paid (FA-11)', () => {
    const accts = { assetAccount: 'A', accumulatedAccount: 'AD', gainAccount: 'G', lossAccount: 'L' };
    const theft = exitLines({ cost: '1000', accumulated: '400', ...accts, incoming: [{ account: 'INS', amount: '450' }], outgoing: [] }, 0, null);
    expect(theft.result).toBe('-150');
    expect(theft.lines.map((l) => [l.account, l.debit, l.credit])).toEqual([['AD', '400', '0'], ['INS', '450', '0'], ['A', '0', '1000'], ['L', '150', '0']]);
    const exchange = exitLines({ cost: '1000', accumulated: '400', ...accts, incoming: [{ account: 'NEW', amount: '900' }], outgoing: [{ account: 'BANK', amount: '200' }] }, 0, null);
    expect(exchange.result).toBe('100');
    const dr = exchange.lines.reduce((t, l) => t + Number(l.debit), 0); const cr = exchange.lines.reduce((t, l) => t + Number(l.credit), 0);
    expect(dr).toBe(cr);
    const donation = exitLines({ cost: '1000', accumulated: '1000', ...accts, incoming: [], outgoing: [] }, 0, null);
    expect(donation.result).toBe('0'); expect(donation.lines).toHaveLength(2);
  });

  it('the roll-forward: opening + additions − exits = closing, cost and depreciation, per class (FA-12)', () => {
    const r = rollForward([
      { cls: 'V', inService: '2025-06-01', cost: '1000', openingAccumulated: '0', exitedOn: null, improvements: [{ date: '2026-03-10', amount: '200' }], depreciation: [{ periodEnd: '2025-12-31', amount: '100' }, { periodEnd: '2026-06-30', amount: '50' }] },
      { cls: 'V', inService: '2026-02-01', cost: '500', openingAccumulated: '0', exitedOn: '2026-09-01', improvements: [], depreciation: [{ periodEnd: '2026-05-31', amount: '20' }] },
      { cls: 'B', inService: '2024-01-01', cost: '300', openingAccumulated: '30', exitedOn: '2025-01-01', improvements: [], depreciation: [] },
      { cls: 'B', inService: '2027-01-01', cost: '999', openingAccumulated: '0', exitedOn: null, improvements: [], depreciation: [] },
    ], '2026-01-01', '2026-12-31', 0);
    expect(r.rows.map((x) => x.cls)).toEqual(['B', 'V']);
    expect(r.rows[1]).toMatchObject({ costOpen: '1000', additions: '700', costOut: '500', costClose: '1200', accOpen: '100', charge: '70', accOut: '20', accClose: '150', netClose: '1050' });
    expect(r.total.costClose).toBe('1200');
    expect(r.rows[0]!.costClose).toBe('0');
  });
});
