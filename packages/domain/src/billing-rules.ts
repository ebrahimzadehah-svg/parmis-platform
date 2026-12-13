/* What a contract line may bill from the site's measurements, step F-11b-0 (ADR-093; PROGRESS-TO-PAYMENT.md §3.1, §7.1, §7.3,
   §7.5). A line is linked to a work measured by place (its parts, all or some; its places, all or a filter) with a factor
   (units of the line per place, or per kilometre of a linear place). The rule of payment decides what counts:
   - unit-complete: places where every linked part is done, and accepted where it has a hold point (a table, a spool);
   - staged: per part, its done (and accepted where held) places × the part's share of the price;
   - measured: the done places' size (1 each, or their kilometres, merged so a metre counts once) × factor; a hold-point
     part counts only where accepted (audit BIL-01: no pay past an unaccepted hold);
   - measured-accepted: every part accepted.
   Issues (audit BIL-02, BIL-03) are said, never guessed: staged shares that miss a part or do not add up to 1, and a line
   mixing linear places with plain ones bill nothing until corrected.
   Cells, never totals (the "least of the parts" trap, §3.2). The contract decides the rule and the shares, never the site.
   Pure rules, no I/O. */
import { cellKey } from './quality-cells';

export type PayRule = 'unit-complete' | 'staged' | 'measured' | 'measured-accepted';
export interface BillingPart { id: string | null; holdPoint: boolean }
/** a place, with its chainage when it is linear (km from and to) */
export interface BillingPlace { id: string; from?: number | null; to?: number | null }
export interface BillingInput {
  rule: PayRule;
  parts: readonly BillingPart[];
  places: readonly BillingPlace[];
  done: ReadonlySet<string>;
  accepted: ReadonlySet<string>;
  /** units of the line per place (or per km for a linear place); 1 by default */
  factor?: number;
  /** staged: each part's share of the price (0..1), by part id */
  shares?: Readonly<Record<string, number>>;
}
export type BillingIssue = 'shares-incomplete' | 'mixed-places';
export interface BillingResult { quantity: number; byPart: { id: string | null; places: number }[]; waitingAcceptance: number; issues: BillingIssue[] }

const credited = (p: BillingPart, place: string, done: ReadonlySet<string>, accepted: ReadonlySet<string>) => { const k = cellKey(p.id, place); return done.has(k) && (!p.holdPoint || accepted.has(k)); };

/** the merged length (km) of linear places: overlapping or repeated stretches count once (§7.3) */
export function mergedLength(places: readonly BillingPlace[]): number {
  const iv = places.filter((p) => p.from !== null && p.from !== undefined && p.to !== null && p.to !== undefined).map((p) => [Math.min(p.from!, p.to!), Math.max(p.from!, p.to!)] as [number, number]).sort((a, b) => a[0] - b[0]);
  let total = 0; let cur: [number, number] | null = null;
  for (const [a, b] of iv) {
    if (!cur || a > cur[1]) { if (cur) total += cur[1] - cur[0]; cur = [a, b]; } else cur[1] = Math.max(cur[1], b);
  }
  if (cur) total += cur[1] - cur[0];
  return Math.round(total * 1e6) / 1e6;
}
const size = (places: readonly BillingPlace[]) => (places.some((p) => p.from !== null && p.from !== undefined) ? mergedLength(places) : places.length);

export function billable(i: BillingInput): BillingResult {
  const parts = i.parts.length ? i.parts : [{ id: null, holdPoint: false }];
  const factor = i.factor ?? 1;
  const byPart = parts.map((p) => ({ id: p.id, places: i.places.filter((pl) => credited(p, pl.id, i.done, i.accepted)).length }));
  /* audit BIL-04: under measured-accepted every part waits for acceptance, not only the hold points */
  const needs = (p: BillingPart) => p.holdPoint || i.rule === 'measured-accepted';
  const waitingAcceptance = i.places.filter((pl) => parts.some((p) => needs(p) && i.done.has(cellKey(p.id, pl.id)) && !i.accepted.has(cellKey(p.id, pl.id)))).length;
  const issues: BillingIssue[] = [];
  const linear = i.places.filter((p) => p.from !== null && p.from !== undefined).length;
  if (linear && linear !== i.places.length) issues.push('mixed-places');
  if (i.rule === 'staged') {
    const sh = parts.map((p) => i.shares?.[p.id ?? '-']);
    if (sh.some((x) => x === undefined || !(x >= 0)) || Math.abs(sh.reduce((t: number, x) => t + (x ?? 0), 0) - 1) > 1e-9) issues.push('shares-incomplete');
  }
  if (issues.length) return { quantity: 0, byPart, waitingAcceptance, issues };
  let quantity = 0;
  if (i.rule === 'unit-complete') {
    quantity = size(i.places.filter((pl) => parts.every((p) => credited(p, pl.id, i.done, i.accepted)))) * factor;
  } else if (i.rule === 'staged') {
    for (const p of parts) quantity += size(i.places.filter((pl) => credited(p, pl.id, i.done, i.accepted))) * (i.shares?.[p.id ?? '-'] ?? 0) * factor;
  } else {
    /* measured: one part (or the line's parts as one measure): the places done, or accepted for measured-accepted */
    const ok = (pl: BillingPlace) => parts.every((p) => { const k = cellKey(p.id, pl.id); return i.done.has(k) && (!needs(p) || i.accepted.has(k)); });
    quantity = size(i.places.filter(ok)) * factor;
  }
  return { quantity: Math.round(quantity * 1e6) / 1e6, byPart, waitingAcceptance, issues };
}
