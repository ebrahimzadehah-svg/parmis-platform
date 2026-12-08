/* F-10b (FA-06, FA-07, FA-08, FA-09, FA-11, FA-12): the life of a fixed asset after it enters the books. Pure rules,
   exact decimals; the depreciation of one period is still that of fixed-assets.ts when nothing has happened to the asset.
   - Prospective: what is booked stays booked. An event acts from the first period not yet booked on or after the date it
     is given (an improvement from the period after the one it was made in). From that period the amount left to
     depreciate is spread over the life left: a new "segment" of the straight line.
   - Improvement (FA-06): adds to the cost and may add months to the life.
   - Change of method, life or rate (FA-08): only from the first day of a fiscal year with nothing of that year booked;
     the life, rate or units given are what is left from then on.
   - Units of production (FA-07): each period the units produced are entered; the period takes the amount left times
     its units over the units left. A period without units stops the asset there until they are entered.
   - Idle (FA-09, Iran's direct-tax depreciation rules): a period inside a time of idleness of more than six months,
     confirmed by an expert, takes 30% of its normal depreciation and uses 0.3 of a month of the life, so the rest is
     depreciated later. Units of production are not reduced again (the units already say how much it was used).
   - Exit (FA-11): sale, scrap, theft, fire, donation or exchange. What came in for the asset (proceeds, an insurance
     claim, the asset received in exchange, cash received) against its book value gives the gain or the loss; cash paid
     on an exchange adds to what was given.
   - Roll-forward (FA-12): opening cost and depreciation, additions, charge, exits, closing, per class. */
import Decimal from 'decimal.js';

export type LifeMethod = 'straight' | 'declining' | 'units';
export interface LifeAsset { cost: string; residual: string; method: LifeMethod; lifeMonths: number | null; rate: string | null; unitsTotal: string | null; openingAccumulated: string; openingMonths: number }
export type LifeEvent =
  | { kind: 'improvement'; effectiveFrom: string; amount: string; lifeAdd: number }
  | { kind: 'change'; effectiveFrom: string; method: LifeMethod; lifeMonths: number | null; rate: string | null; units: string | null };
export interface LifeIdle { from: string; to: string | null }
export interface LifePeriod { start: string; end: string }
export interface LifeBooked { amount: string; factor: string; units: string | null }
export interface LifeRow { start: string; end: string; amount: string; factor: string; units: string | null; booked: boolean; method: LifeMethod; accumulated: string }
export interface LifePlan { rows: LifeRow[]; stop: 'done' | 'units-missing' | 'end'; stopAt: string | null; cost: string; accumulated: string; method: LifeMethod; lifeLeft: string | null; rate: string | null; unitsLeft: string | null }

export const IDLE_FACTOR = '0.3';
export const IDLE_MIN_MONTHS = 6;

/* a period is idle when a time of idleness covers it whole */
export const isIdle = (p: LifePeriod, idles: readonly LifeIdle[]) => idles.some((x) => x.from <= p.start && (x.to === null || x.to >= p.end));

/* every period from the first one of depreciation: the booked ones as they were, the others as they would be booked now
   (each one counted as booked for the next), until nothing is left, a units period has no units, or the periods end */
export function assetPlan(a: LifeAsset, periods: readonly LifePeriod[], events: readonly LifeEvent[], idles: readonly LifeIdle[], booked: ReadonlyMap<string, LifeBooked>, units: ReadonlyMap<string, string>, decimals: number, idleFactor: string = IDLE_FACTOR): LifePlan {
  const D = (v: Decimal.Value) => new Decimal(v);
  const f = (x: Decimal) => x.toFixed(decimals);
  let cost = D(a.cost); const residual = D(a.residual);
  let acc = D(a.openingAccumulated || 0);
  let method = a.method; let rate = a.rate === null ? null : D(a.rate);
  let life = a.lifeMonths === null ? null : D(a.lifeMonths);
  let consumed = D(a.openingMonths || 0);
  let unitsTotal = a.unitsTotal === null ? null : D(a.unitsTotal); let unitsUsed = D(0);
  /* the straight line of the current segment: the amount and the months it spreads over, and the months used of it.
     An opening asset (F-10c, AUD-008 FA-OPEN-03) spreads what is left after the depreciation before PAX over the life
     left, so a history that is not proportional is not caught up by the last period; with a proportional history the
     amounts are the same. */
  const opening = acc.gt(0) || consumed.gt(0);
  let seg = opening ? { base: cost.minus(residual).minus(acc), months: life === null ? D(0) : life.minus(consumed), used: D(0) } : { base: cost.minus(residual), months: life ?? D(0), used: D(0) };
  const pending = [...events].sort((x, y) => x.effectiveFrom.localeCompare(y.effectiveFrom));
  const rows: LifeRow[] = [];
  let stop: LifePlan['stop'] = 'end'; let stopAt: string | null = null;
  for (const p of periods) {
    /* the events that act from this period on: a new segment */
    let boundary = false;
    while (pending.length && pending[0]!.effectiveFrom <= p.start) {
      const e = pending.shift()!;
      boundary = true;
      if (e.kind === 'improvement') { cost = cost.plus(e.amount); if (life !== null) life = life.plus(e.lifeAdd || 0); }
      else {
        method = e.method;
        if (e.method === 'straight') life = consumed.plus(e.lifeMonths ?? 0);
        if (e.method === 'declining') rate = D(e.rate ?? 0);
        if (e.method === 'units') { unitsTotal = unitsUsed.plus(e.units ?? 0); }
      }
    }
    if (boundary) seg = { base: cost.minus(residual).minus(acc), months: life === null ? D(0) : life.minus(consumed), used: D(0) };
    const left = cost.minus(residual).minus(acc);
    const b = booked.get(p.end);
    if (b) {
      const fac = D(b.factor || 1);
      acc = acc.plus(b.amount); consumed = consumed.plus(fac); seg.used = seg.used.plus(fac);
      if (b.units !== null) unitsUsed = unitsUsed.plus(b.units);
      rows.push({ start: p.start, end: p.end, amount: f(D(b.amount)), factor: fac.toString(), units: b.units, booked: true, method, accumulated: f(acc) });
      continue;
    }
    if (left.lte(0)) { stop = 'done'; stopAt = p.end; break; }
    let amount: Decimal; let fac = D(1); let u: string | null = null;
    if (method === 'units') {
      const got = units.get(p.end);
      if (got === undefined) { stop = 'units-missing'; stopAt = p.end; break; }
      u = D(got).toString();
      const remaining = (unitsTotal ?? D(0)).minus(unitsUsed);
      amount = remaining.lte(0) || D(got).gte(remaining) ? left : left.times(got).div(remaining).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
    } else {
      if (isIdle(p, idles)) fac = D(idleFactor);
      if (method === 'straight') {
        if (seg.months.lte(0)) amount = left;
        else if (seg.used.plus(fac).gte(seg.months)) amount = left;
        else amount = seg.base.div(seg.months).times(fac).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
      } else {
        amount = rate === null || rate.lte(0) ? D(0) : cost.minus(acc).times(rate).div(1200).times(fac).toDecimalPlaces(decimals, Decimal.ROUND_HALF_UP);
      }
    }
    amount = Decimal.min(amount, left);
    if (amount.isZero() && method !== 'units') { stop = 'done'; stopAt = p.end; break; }
    acc = acc.plus(amount); consumed = consumed.plus(method === 'units' ? 1 : fac); seg.used = seg.used.plus(fac);
    if (u !== null) unitsUsed = unitsUsed.plus(u);
    rows.push({ start: p.start, end: p.end, amount: f(amount), factor: (method === 'units' ? D(1) : fac).toString(), units: u, booked: false, method, accumulated: f(acc) });
  }
  return { rows, stop, stopAt, cost: f(cost), accumulated: f(acc), method, lifeLeft: life === null ? null : Decimal.max(life.minus(consumed), 0).toString(), rate: rate === null ? null : rate.toString(), unitsLeft: unitsTotal === null ? null : Decimal.max(unitsTotal.minus(unitsUsed), 0).toString() };
}

/* the first period an event acts on: the given day's period (for an improvement the next one), and never one already
   booked; past the periods of the book, the day after its last one (the next year, once opened, starts there) */
export function effectiveFrom(date: string, periods: readonly LifePeriod[], lastBooked: string | null, next: boolean): string | null {
  const i = periods.findIndex((p) => p.start <= date && date <= p.end);
  if (i < 0) return null;
  let j = next ? i + 1 : i;
  if (lastBooked) while (j < periods.length && periods[j]!.start <= lastBooked) j++;
  return j < periods.length ? periods[j]!.start : nextDay(periods.at(-1)!.end);
}
export function nextDay(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

/* a date some months later (Gregorian; the last day of a shorter month) */
export function addMonthsIso(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const t = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export type IdleIssue = 'too-short' | 'order' | 'overlap';
/* a time of idleness counts once it is more than six months long: up to today while it lasts, up to its end once it ends */
export function idleIssue(i: { from: string; to: string | null; today: string; others: readonly LifeIdle[] }): IdleIssue | null {
  if (i.to !== null && i.to <= i.from) return 'order';
  const end = i.to ?? i.today;
  if (end <= addMonthsIso(i.from, IDLE_MIN_MONTHS)) return 'too-short';
  const to = i.to ?? '9999-12-31';
  if (i.others.some((o) => o.from <= to && i.from <= (o.to ?? '9999-12-31'))) return 'overlap';
  return null;
}

export type ExitReason = 'sale' | 'scrap' | 'theft' | 'fire' | 'donation' | 'exchange';
export const EXIT_REASONS: readonly ExitReason[] = ['sale', 'scrap', 'theft', 'fire', 'donation', 'exchange'];
export interface ExitLine { account: string; details: (string | null)[]; debit: string; credit: string; description: string | null }
export interface ExitInput {
  cost: string; accumulated: string; assetAccount: string; accumulatedAccount: string; gainAccount: string; lossAccount: string;
  /* what comes in: proceeds, an insurance claim, the asset received, cash received (each a debit) */
  incoming: { account: string; amount: string; details?: (string | null)[] }[];
  /* what goes out besides the asset: cash paid on an exchange (a credit) */
  outgoing: { account: string; amount: string; details?: (string | null)[] }[];
}
/* the exit voucher: the accumulated depreciation and the cost out, what came in and went out, the gain or the loss */
export function exitLines(x: ExitInput, decimals: number, description: string | null): { lines: ExitLine[]; result: string } {
  const none = (d?: (string | null)[]) => [0, 1, 2, 3].map((i) => d?.[i] ?? null);
  const D = (v: Decimal.Value) => new Decimal(v || 0); const f = (v: Decimal) => v.toFixed(decimals);
  const lines: ExitLine[] = [];
  const acc = D(x.accumulated); const cost = D(x.cost);
  if (!acc.isZero()) lines.push({ account: x.accumulatedAccount, details: none(), debit: f(acc), credit: '0', description });
  let inc = D(0); let out = D(0);
  for (const i of x.incoming) if (!D(i.amount).isZero()) { inc = inc.plus(i.amount); lines.push({ account: i.account, details: none(i.details), debit: f(D(i.amount)), credit: '0', description }); }
  lines.push({ account: x.assetAccount, details: none(), debit: '0', credit: f(cost), description });
  for (const o of x.outgoing) if (!D(o.amount).isZero()) { out = out.plus(o.amount); lines.push({ account: o.account, details: none(o.details), debit: '0', credit: f(D(o.amount)), description }); }
  const result = inc.minus(out).minus(cost.minus(acc));
  if (result.gt(0)) lines.push({ account: x.gainAccount, details: none(), debit: '0', credit: f(result), description });
  if (result.lt(0)) lines.push({ account: x.lossAccount, details: none(), debit: f(result.neg()), credit: '0', description });
  return { lines, result: f(result) };
}

/* ---------------------------------------------------------------- roll-forward */
export interface RollAsset { cls: string; inService: string; cost: string; openingAccumulated: string; exitedOn: string | null; improvements: { date: string; amount: string }[]; depreciation: { periodEnd: string; amount: string }[] }
export interface RollRow { cls: string; costOpen: string; additions: string; costOut: string; costClose: string; accOpen: string; charge: string; accOut: string; accClose: string; netOpen: string; netClose: string }
/* from a day to a day (both included): what was there before, what came in, the depreciation, what left, what is there after */
export function rollForward(assets: readonly RollAsset[], from: string, to: string, decimals: number): { rows: RollRow[]; total: RollRow } {
  const D = (v: Decimal.Value) => new Decimal(v || 0); const f = (v: Decimal) => v.toFixed(decimals);
  const z = () => ({ costOpen: D(0), additions: D(0), costOut: D(0), accOpen: D(0), charge: D(0), accOut: D(0) });
  const by = new Map<string, ReturnType<typeof z>>();
  const tot = z();
  for (const a of assets) {
    const s = by.get(a.cls) ?? z(); by.set(a.cls, s);
    const before = (d: string) => d < from; const inside = (d: string) => from <= d && d <= to;
    const gone = a.exitedOn !== null && a.exitedOn < from;
    if (gone || a.inService > to) continue;
    const costAt = (pred: (d: string) => boolean) => (pred(a.inService) ? D(a.cost) : D(0)).plus(a.improvements.filter((i) => pred(i.date)).reduce((t, i) => t.plus(i.amount), D(0)));
    const accAt = (pred: (d: string) => boolean) => (pred(a.inService) ? D(a.openingAccumulated) : D(0)).plus(a.depreciation.filter((d) => pred(d.periodEnd)).reduce((t, d) => t.plus(d.amount), D(0)));
    const co = costAt(before); const ad = costAt(inside); const ao = accAt(before); const ch = accAt(inside);
    const out = a.exitedOn !== null && inside(a.exitedOn);
    const parts = { costOpen: co, additions: ad, costOut: out ? co.plus(ad) : D(0), accOpen: ao, charge: ch, accOut: out ? ao.plus(ch) : D(0) };
    for (const k of Object.keys(parts) as (keyof typeof parts)[]) { s[k] = s[k].plus(parts[k]); tot[k] = tot[k].plus(parts[k]); }
  }
  const row = (cls: string, s: ReturnType<typeof z>): RollRow => {
    const costClose = s.costOpen.plus(s.additions).minus(s.costOut); const accClose = s.accOpen.plus(s.charge).minus(s.accOut);
    return { cls, costOpen: f(s.costOpen), additions: f(s.additions), costOut: f(s.costOut), costClose: f(costClose), accOpen: f(s.accOpen), charge: f(s.charge), accOut: f(s.accOut), accClose: f(accClose), netOpen: f(s.costOpen.minus(s.accOpen)), netClose: f(costClose.minus(accClose)) };
  };
  return { rows: [...by.entries()].sort(([x], [y]) => x.localeCompare(y)).map(([c, s]) => row(c, s)), total: row('', tot) };
}
