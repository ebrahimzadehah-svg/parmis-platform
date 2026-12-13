/* Quality acceptance by location and component, step Q-x (ADR-093; PROGRESS-TO-PAYMENT.md §2.1, §7.1, §7.3, §7.5).
   A work item measured by place (a location, or a tag such as a spool) is accepted cell by cell: (component × place). Its
   inspections name the component and the places; the latest result of a cell decides it (a later rejection takes back an
   earlier acceptance, a later acceptance clears an earlier rejection). The site's approved measurements say which cells are
   done; a done cell of a hold-point component that is not accepted is "waiting for inspection". Project controls reads the
   accepted cells for progress (a hold-point component earns credit only when accepted); quality never reads weights.
   Pure rules, no I/O. */
import type { InspectionResult, InspectionState } from './quality';
import { dayEndInstant } from './local-day';

export type CellState = 'none' | 'done' | 'requested' | 'accepted' | 'rejected' | 'ncr';
/* audit QX-01: an open nonconformity on cells holds them: an accepted cell under it earns nothing until it is closed */
export interface CellHold { componentId: string | null; places: readonly string[]; /* F-11b: when it was raised and, if closed or void, when it stopped holding (ISO) */ from?: string | null; until?: string | null }
/* a place: the id of a location or of a tag, as the work item is measured */
export interface KeyedInspection { id: string; componentId: string | null; places: readonly string[]; state: InspectionState; result: InspectionResult | null; requestedAt: string; inspectedAt: string | null }
export interface CellComponent { id: string | null; holdPoint: boolean }
export interface DoneCell { componentId: string | null; place: string }

export const cellKey = (componentId: string | null, place: string) => `${componentId ?? '-'}|${place}`;

/** each cell's standing from its inspections: the latest result decides; a waiting request shows only while the cell is not accepted */
export function acceptanceByCell(inspections: readonly KeyedInspection[]): Map<string, 'accepted' | 'rejected' | 'requested'> {
  const out = new Map<string, 'accepted' | 'rejected' | 'requested'>();
  const done = inspections.filter((i) => i.state === 'inspected' && i.result).sort((a, b) => (a.inspectedAt ?? '').localeCompare(b.inspectedAt ?? '') || a.requestedAt.localeCompare(b.requestedAt));
  for (const i of done) for (const p of i.places) out.set(cellKey(i.componentId, p), i.result === 'rejected' ? 'rejected' : 'accepted');
  for (const i of inspections.filter((x) => x.state === 'requested')) for (const p of i.places) { const k = cellKey(i.componentId, p); if (out.get(k) !== 'accepted') out.set(k, 'requested'); }
  return out;
}

const heldSet = (holds: readonly CellHold[]) => new Set(holds.flatMap((h) => h.places.map((p) => cellKey(h.componentId, p))));
/** the accepted cells (what project controls reads): accepted by their latest result and not held by an open nonconformity */
export function acceptedCells(inspections: readonly KeyedInspection[], holds: readonly CellHold[] = []): Set<string> {
  const held = heldSet(holds);
  return new Set([...acceptanceByCell(inspections)].filter(([k, s]) => s === 'accepted' && !held.has(k)).map(([k]) => k));
}

/** F-11b: the accepted cells as they stood at the end of the day `asOf` (a certificate's period end): only results recorded
    by then count, and a nonconformity holds the cells it named from when it was raised until it was closed or voided */
export function acceptedCellsAsOf(inspections: readonly KeyedInspection[], holds: readonly CellHold[], asOf: string, country?: string | null): Set<string> {
  /* the end of the period's last day where the company is (Tehran, Paris), not UTC */
  const end = dayEndInstant(country ?? null, asOf);
  const known = inspections.filter((i) => i.state === 'inspected' && !!i.inspectedAt && i.inspectedAt <= end);
  const live = holds.filter((h) => (!h.from || h.from <= end) && (!h.until || h.until > end));
  return acceptedCells(known, live);
}

export interface AcceptanceGrid { cells: Record<string, CellState>; counts: { done: number; accepted: number; requested: number; rejected: number; waiting: number; ncr: number }; waiting: Record<string, string[]> }

/** the grid of a work item: every (component × place) with its state; "waiting" lists, per hold-point component, the done
    cells that need a (new) inspection: done and neither accepted nor already requested */
export function acceptanceGrid(input: { components: readonly CellComponent[]; places: readonly string[]; done: readonly DoneCell[]; inspections: readonly KeyedInspection[]; holds?: readonly CellHold[] }): AcceptanceGrid {
  const by = acceptanceByCell(input.inspections);
  const held = heldSet(input.holds ?? []);
  const doneSet = new Set(input.done.map((d) => cellKey(d.componentId, d.place)));
  const comps = input.components.length ? input.components : [{ id: null, holdPoint: true }];
  const cells: Record<string, CellState> = {};
  const counts = { done: 0, accepted: 0, requested: 0, rejected: 0, waiting: 0, ncr: 0 };
  const waiting: Record<string, string[]> = {};
  for (const c of comps) for (const p of input.places) {
    const k = cellKey(c.id, p);
    const a = by.get(k);
    const isDone = doneSet.has(k);
    /* a held cell shows the nonconformity, whatever its inspections said */
    const s: CellState = held.has(k) ? 'ncr' : a ?? (isDone ? 'done' : 'none');
    cells[k] = s;
    if (isDone) counts.done++;
    if (s === 'accepted') counts.accepted++; else if (s === 'requested') counts.requested++; else if (s === 'rejected') counts.rejected++; else if (s === 'ncr') counts.ncr++;
    if (c.holdPoint && isDone && (s === 'done' || s === 'rejected')) { counts.waiting++; (waiting[c.id ?? '-'] ??= []).push(p); }
  }
  return { cells, counts, waiting };
}

/** a new request may not name a cell already waiting for its inspection; nor an accepted one, unless it is a re-inspection
    (audit QX-01: a defect found later is inspected again, and its latest result decides); a rejected cell is asked again */
export function requestClash(inspections: readonly KeyedInspection[], componentId: string | null, places: readonly string[], reinspect = false): { accepted: string[]; requested: string[] } {
  const accepted: string[] = []; const requested: string[] = [];
  const pending = new Set(inspections.filter((i) => i.state === 'requested' && i.componentId === componentId).flatMap((i) => i.places));
  const by = acceptanceByCell(inspections);
  for (const p of places) { if (pending.has(p)) requested.push(p); else if (!reinspect && by.get(cellKey(componentId, p)) === 'accepted') accepted.push(p); }
  return { accepted, requested };
}
