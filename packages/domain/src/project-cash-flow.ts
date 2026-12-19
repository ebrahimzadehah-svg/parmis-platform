/* Project cash flow (F-009; legacy cfView): month by month, the cash the project brings in and pays out.
   In: the work certified each month (the planned progress curve × the contract value), less the retention held and the
   advance recovered, paid by the client a number of days after the month's end; the advance paid at the start; the
   retention released at completion (a share) and the rest some months later. Out: the planned cost of each month (the
   cost-loaded plan, PV), paid some days after the month's end. The payment plan of the open commitments (what is still
   to pay, spread evenly from their date to their end date, plus their payment days) is shown beside the outflow: it is
   the part of the outflow already promised to suppliers and subcontractors. Net and cumulative per month, and the peak
   financing need (the lowest cumulative). Months follow the reader's calendar (forecastPeriods). Pure rules. */
import { forecastPeriods } from './cash-forecast';
import type { TemplateCalendar } from './voucher-template';

export interface CashFlowSettings {
  contractValue: number; advancePct: number; advanceRecoveryPct: number; retentionPct: number;
  /* share of the retention released at completion; the rest after retentionReleaseMonths */
  retentionReleasePct: number; retentionReleaseMonths: number;
  paymentDelayDays: number; costDelayDays: number;
}
export const DEFAULT_CASH_FLOW: CashFlowSettings = { contractValue: 0, advancePct: 0, advanceRecoveryPct: 0, retentionPct: 5, retentionReleasePct: 50, retentionReleaseMonths: 12, paymentDelayDays: 45, costDelayDays: 30 };

export interface CashFlowInput {
  settings: CashFlowSettings;
  /* cumulative share of the contract earned by a date (0..1), the planned progress curve */
  revenue: { date: string; value: number }[];
  /* cumulative planned cost by a date, in the same currency as the contract value */
  cost: { date: string; value: number }[];
  start: string;
  commitments: { remaining: number; from: string; to: string | null }[];
  calendar: TemplateCalendar;
}
export interface CashFlowRow {
  from: string; to: string; certified: number; retention: number; recovery: number; advance: number; released: number;
  inflow: number; outflow: number; committed: number; net: number; cumIn: number; cumOut: number; cumNet: number;
}
export interface CashFlow { rows: CashFlowRow[]; peakNeed: { to: string; value: number } | null; totals: { inflow: number; outflow: number; retentionHeld: number; advance: number; recovered: number }; completion: string | null }

const DAY = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const addMonths = (iso: string, n: number) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); };
/* a cumulative curve on a date: linear between points, 0 before, the last value after */
export function curveAt(c: readonly { date: string; value: number }[], iso: string): number {
  if (!c.length || iso < c[0]!.date) return 0;
  const last = c[c.length - 1]!; if (iso >= last.date) return last.value;
  const i = c.findIndex((p) => p.date >= iso);
  const a = c[i - 1]!, b = c[i]!;
  const span = Date.parse(b.date) - Date.parse(a.date);
  return span > 0 ? a.value + ((b.value - a.value) * (Date.parse(iso) - Date.parse(a.date))) / span : b.value;
}

export function projectCashFlow(x: CashFlowInput): CashFlow {
  const s = x.settings;
  const lastOf = (c: readonly { date: string }[]) => (c.length ? c[c.length - 1]!.date : x.start);
  /* completion: when the revenue curve reaches its end (the last certificate) */
  const completion = x.revenue.length ? (x.revenue.find((p) => p.value >= (x.revenue[x.revenue.length - 1]!.value - 1e-9))?.date ?? lastOf(x.revenue)) : null;
  const ends = [lastOf(x.revenue), lastOf(x.cost), ...x.commitments.map((c) => c.to ?? c.from)].sort();
  const lastWork = ends[ends.length - 1]!;
  const horizon = addMonths(addDays(lastWork, Math.max(s.paymentDelayDays, s.costDelayDays) + 31), s.retentionPct > 0 && s.retentionReleasePct < 100 ? s.retentionReleaseMonths : 0);
  const periods = forecastPeriods(x.start, horizon, 'month', x.calendar);
  const rows: CashFlowRow[] = periods.map((p) => ({ from: p.from, to: p.to, certified: 0, retention: 0, recovery: 0, advance: 0, released: 0, inflow: 0, outflow: 0, committed: 0, net: 0, cumIn: 0, cumOut: 0, cumNet: 0 }));
  const at = (iso: string) => { if (!rows.length) return null; if (iso < rows[0]!.from) return rows[0]!; return rows.find((r) => r.from <= iso && iso <= r.to) ?? rows[rows.length - 1]!; };
  const advance = (s.contractValue * s.advancePct) / 100;
  if (advance > 0) { const r = at(x.start); if (r) { r.advance += advance; r.inflow += advance; } }
  let toRecover = advance; let held = 0; let prevRev = 0; let prevCost = 0;
  for (const r of rows) {
    const rev = curveAt(x.revenue, r.to) * s.contractValue;
    const certified = Math.max(0, rev - prevRev); prevRev = Math.max(prevRev, rev);
    r.certified = certified;
    r.retention = (certified * s.retentionPct) / 100; held += r.retention;
    r.recovery = Math.min(toRecover, (certified * s.advanceRecoveryPct) / 100); toRecover -= r.recovery;
    const paid = certified - r.retention - r.recovery;
    if (paid > 0) { const t = at(addDays(r.to, s.paymentDelayDays)); if (t) t.inflow += paid; }
    const cost = curveAt(x.cost, r.to);
    const spent = Math.max(0, cost - prevCost); prevCost = Math.max(prevCost, cost);
    if (spent > 0) { const t = at(addDays(r.to, s.costDelayDays)); if (t) t.outflow += spent; }
  }
  if (held > 0 && completion) {
    const first = (held * s.retentionReleasePct) / 100;
    const a = at(addDays(completion, s.paymentDelayDays)); if (a && first > 0) { a.released += first; a.inflow += first; }
    const b = at(addDays(addMonths(completion, s.retentionReleaseMonths), s.paymentDelayDays)); if (b && held - first > 0) { b.released += held - first; b.inflow += held - first; }
  }
  /* commitments: what is still to pay, evenly per day between their dates, paid after the cost days */
  for (const c of x.commitments) {
    if (c.remaining <= 0) continue;
    const from = c.from; const to = c.to && c.to > c.from ? c.to : c.from;
    const n = Math.round((Date.parse(to) - Date.parse(from)) / DAY) + 1;
    for (const r of rows) {
      const a = r.from > from ? r.from : from; const b = r.to < to ? r.to : to;
      if (a > b) continue;
      const share = ((Math.round((Date.parse(b) - Date.parse(a)) / DAY) + 1) / n) * c.remaining;
      const t = at(addDays(r.to, s.costDelayDays)); if (t) t.committed += share;
    }
  }
  let ci = 0, co = 0;
  for (const r of rows) { r.net = r.inflow - r.outflow; ci += r.inflow; co += r.outflow; r.cumIn = ci; r.cumOut = co; r.cumNet = ci - co; }
  /* trim the empty tail */
  while (rows.length > 1 && !rows[rows.length - 1]!.inflow && !rows[rows.length - 1]!.outflow && !rows[rows.length - 1]!.committed) rows.pop();
  const low = rows.reduce<CashFlowRow | null>((m, r) => (m === null || r.cumNet < m.cumNet ? r : m), null);
  return { rows, peakNeed: low && low.cumNet < 0 ? { to: low.to, value: low.cumNet } : null, totals: { inflow: ci, outflow: co, retentionHeld: held, advance, recovered: advance - toRecover }, completion };
}
