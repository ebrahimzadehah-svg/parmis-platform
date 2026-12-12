/* The measurement ledger (ADR-093; research PROGRESS-TO-PAYMENT §2, §7.1, §11): the site measures once, in work terms
   (work item × component × unit key, the unit key being a location, a tag, or none), and two independent readings
   come from it: physical progress by credit weights (for project controls, which approves) and the billable quantity by
   each pay item's rule (for the certificate). The site never sends a weight or a percentage. Pure functions. */
import Decimal from 'decimal.js';

export type TrackedBy = 'quantity' | 'location' | 'tag' | 'tag+location';
export interface Component { id: string; code: string; holdPoint: boolean; seq: number }
/* one cell to date: a component done (fully, for a unit key) at a unit key, and whether its hold point is accepted */
export interface CellDone { componentId: string; key: string; done: boolean; accepted: boolean }

/* a cell earns credit only when done and, if its component has a hold point, accepted (progress standard 6-1) */
export const cellComplete = (c: Component, cell: CellDone | undefined) => !!cell && cell.done && (!c.holdPoint || cell.accepted);

/* the cells to date as a map key → component → cell; a duplicate report of a cell counts once */
export function cellMap(cells: CellDone[]): Map<string, Map<string, CellDone>> {
  const m = new Map<string, Map<string, CellDone>>();
  for (const x of cells) {
    const row = m.get(x.key) ?? new Map<string, CellDone>();
    const cur = row.get(x.componentId);
    row.set(x.componentId, { componentId: x.componentId, key: x.key, done: (cur?.done ?? false) || x.done, accepted: (cur?.accepted ?? false) || x.accepted });
    m.set(x.key, row);
  }
  return m;
}

/* physical progress by credit weights (budget-based; never price weights): Σ complete cells × weight ÷ (units × Σ weights) */
export function creditProgress(components: Component[], weights: Record<string, number>, units: number, cells: CellDone[]): Decimal {
  if (units <= 0) return new Decimal(0);
  const total = components.reduce((t, c) => t.plus(weights[c.id] ?? 0), new Decimal(0));
  if (total.lte(0)) return new Decimal(0);
  const m = cellMap(cells);
  let earned = new Decimal(0);
  for (const c of components) {
    let n = 0;
    for (const row of m.values()) if (cellComplete(c, row.get(c.id))) n++;
    earned = earned.plus(new Decimal(n).times(weights[c.id] ?? 0));
  }
  return earned.div(new Decimal(units).times(total)).times(100);
}

/* the units complete (unit-complete rule): unit keys where EVERY component is complete and accepted, counted per key,
   never as the minimum of the components' totals (which would pair purlins of one row with columns of another) */
export function completeUnits(components: Component[], cells: CellDone[]): number {
  let n = 0;
  for (const row of cellMap(cells).values()) if (components.every((c) => cellComplete(c, row.get(c.id)))) n++;
  return n;
}

/* the staged rule: each component pays its price share of the unit when complete; the result is in equivalent units */
export function stagedUnits(components: Component[], shares: Record<string, number>, cells: CellDone[]): Decimal {
  const m = cellMap(cells);
  let eq = new Decimal(0);
  for (const c of components) {
    let n = 0;
    for (const row of m.values()) if (cellComplete(c, row.get(c.id))) n++;
    eq = eq.plus(new Decimal(n).times(shares[c.id] ?? 0).div(100));
  }
  return eq;
}

/* a component done at a key where an earlier component (by seq) is not: a warning for the site, never a refusal */
export function outOfSequence(components: Component[], cells: CellDone[]): { key: string; componentId: string }[] {
  const ordered = [...components].sort((a, b) => a.seq - b.seq);
  const out: { key: string; componentId: string }[] = [];
  for (const [key, row] of cellMap(cells)) {
    ordered.forEach((c, i) => { if (row.get(c.id)?.done && ordered.slice(0, i).some((p) => !row.get(p.id)?.done)) out.push({ key, componentId: c.id }); });
  }
  return out;
}

/* the count of a tag-tracked item comes from the tags listed, never typed: a range "PT-1001..1012" expands, duplicates
   once, and only tags of the register are accepted */
export function expandTagRange(spec: string): string[] {
  const m = /^\s*([A-Za-z][A-Za-z0-9_-]*?)(\d+)\s*\.\.\s*(?:\1)?(\d+)\s*$/.exec(spec);
  if (!m) return spec.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean);
  const [, prefix, a, b] = m as unknown as [string, string, string, string];
  const from = Number(a); const to = Number(b);
  if (!(to >= from) || to - from > 5000) return [];
  return Array.from({ length: to - from + 1 }, (_, i) => `${prefix}${String(from + i).padStart(a.length, '0')}`);
}
export function tagCount(listed: string[], register: Set<string>): { count: number; unknown: string[] } {
  const uniq = [...new Set(listed.map((x) => x.trim()).filter(Boolean))];
  const unknown = uniq.filter((t) => !register.has(t));
  return { count: uniq.length - unknown.length, unknown };
}
