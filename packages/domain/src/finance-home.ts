/* The home of finance (ADR-078, the template of ADR-081): how this period's vouchers move to posted. Pure: for each day
   of the period, how many vouchers dated on or before it exist (void ones never count), how many of them are at least
   checked, how many are posted, and how many dated that day are posted. Days after today are not known yet (null), so
   the chart hatches them instead of drawing a flat line into the future. */
import type { VoucherState } from './ledger';
export interface VoucherProgress { days: string[]; all: (number | null)[]; checked: (number | null)[]; posted: (number | null)[]; postedThatDay: (number | null)[]; today: number }

const addDay = (d: string) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

export function voucherProgress(rows: readonly { date: string; state: VoucherState }[], from: string, to: string, today: string): VoucherProgress {
  const days: string[] = [];
  for (let d = from; d <= to && days.length < 400; d = addDay(d)) days.push(d);
  const live = rows.filter((r) => r.state !== 'void' && r.date >= from && r.date <= to);
  const upto = (d: string, ok: (s: VoucherState) => boolean) => live.filter((r) => r.date <= d && ok(r.state)).length;
  const known = (d: string) => d <= today;
  return {
    days,
    all: days.map((d) => (known(d) ? upto(d, () => true) : null)),
    checked: days.map((d) => (known(d) ? upto(d, (s) => s === 'checked' || s === 'posted') : null)),
    posted: days.map((d) => (known(d) ? upto(d, (s) => s === 'posted') : null)),
    postedThatDay: days.map((d) => (known(d) ? live.filter((r) => r.date === d && r.state === 'posted').length : null)),
    today: Math.max(0, days.filter(known).length - 1),
  };
}
