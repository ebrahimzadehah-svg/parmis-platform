/* Progress from the parts of a work measured by place, step PC-x (ADR-093; PROGRESS-TO-PAYMENT.md §2.3, §3.2, §7.1).
   A work measured by place (locations or tags) earns credit cell by cell: (part × place). A part earns its credit weight at
   a place when the site has done it there (approved days); a part with a hold point earns it only where quality accepted it
   and no nonconformity holds it. The weights are project controls' (equal when none is set); the site never sends a weight
   or a percent (ADR-093 owner addendum 2). Counting is on cells, never on totals: min(posts, rails, purlins) on totals is the
   trap §3.2 warns of. Pure rules, no I/O. */
import { cellKey } from './quality-cells';

export interface KeyedWork { id: string; activityId: string | null; weight: number; components: readonly { id: string; holdPoint: boolean }[]; places: readonly string[] }

/** the share of a work earned (0..1): Σ over parts of weight × credited places ÷ (places × Σ weights). A work without parts
    counts its places done (it has no hold point of its own). Places no longer in the work are never counted (audit QX-05):
    `places` is the work's current list, and cells outside it are ignored. */
export function workCredit(work: KeyedWork, weights: Readonly<Record<string, number>>, done: ReadonlySet<string>, accepted: ReadonlySet<string>): number {
  if (!work.places.length) return 0;
  const parts = work.components.length ? work.components : [{ id: null as string | null, holdPoint: false }];
  const w = (id: string | null) => { const x = id ? weights[id] : undefined; return x !== undefined && x >= 0 ? x : 1; };
  const total = parts.reduce((s, c) => s + w(c.id), 0);
  if (total <= 0) return 0;
  let earned = 0;
  for (const c of parts) {
    let n = 0;
    for (const p of work.places) { const k = cellKey(c.id, p); if (done.has(k) && (!c.holdPoint || accepted.has(k))) n++; }
    earned += w(c.id) * n;
  }
  return earned / (work.places.length * total);
}

/** an activity's percent: the site's percent from works measured by quantity (works by place counted as 0 there) plus each
    work by place's share at its weight among all the activity's works; never above 100 */
export function activityPercent(basePercent: number, keyed: readonly { weight: number; credit: number }[], totalWeight: number): number {
  if (totalWeight <= 0) return Math.min(100, basePercent);
  const add = keyed.reduce((s, k) => s + (k.weight > 0 ? k.weight : 1) * k.credit, 0) / totalWeight * 100;
  return Math.min(100, Math.round((basePercent + add) * 100) / 100);
}
