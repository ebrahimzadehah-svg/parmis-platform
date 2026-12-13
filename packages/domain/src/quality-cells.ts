/* Quality acceptance by location and component, step Q-x (ADR-093; PROGRESS-TO-PAYMENT.md §2.1, §7.1, §7.3, §7.5).
   A work item measured by place (a location, or a tag such as a spool) is accepted cell by cell: (component × place). Its
   inspections name the component and the places; the latest result of a cell decides it (a later rejection takes back an
   earlier acceptance, a later acceptance clears an earlier rejection). The site's approved measurements say which cells are
   done; a done cell of a hold-point component that is not accepted is "waiting for inspection". Project controls reads the
   accepted cells for progress (a hold-point component earns credit only when accepted); quality never reads weights.
   Pure rules, no I/O. */
import type { InspectionResult, InspectionState } from './quality';

export type CellState = 'none' | 'done' | 'requested' | 'accepted' | 'rejected';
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

/** the accepted cells (what project controls reads) */
export function acceptedCells(inspections: readonly KeyedInspection[]): Set<string> {
  return new Set([...acceptanceByCell(inspections)].filter(([, s]) => s === 'accepted').map(([k]) => k));
}

export interface AcceptanceGrid { cells: Record<string, CellState>; counts: { done: number; accepted: number; requested: number; rejected: number; waiting: number }; waiting: Record<string, string[]> }

/** the grid of a work item: every (component × place) with its state; "waiting" lists, per hold-point component, the done
    cells that need a (new) inspection: done and neither accepted nor already requested */
export function acceptanceGrid(input: { components: readonly CellComponent[]; places: readonly string[]; done: readonly DoneCell[]; inspections: readonly KeyedInspection[] }): AcceptanceGrid {
  const by = acceptanceByCell(input.inspections);
  const doneSet = new Set(input.done.map((d) => cellKey(d.componentId, d.place)));
  const comps = input.components.length ? input.components : [{ id: null, holdPoint: true }];
  const cells: Record<string, CellState> = {};
  const counts = { done: 0, accepted: 0, requested: 0, rejected: 0, waiting: 0 };
  const waiting: Record<string, string[]> = {};
  for (const c of comps) for (const p of input.places) {
    const k = cellKey(c.id, p);
    const a = by.get(k);
    const isDone = doneSet.has(k);
    const s: CellState = a ?? (isDone ? 'done' : 'none');
    cells[k] = s;
    if (isDone) counts.done++;
    if (s === 'accepted') counts.accepted++; else if (s === 'requested') counts.requested++; else if (s === 'rejected') counts.rejected++;
    if (c.holdPoint && isDone && (s === 'done' || s === 'rejected')) { counts.waiting++; (waiting[c.id ?? '-'] ??= []).push(p); }
  }
  return { cells, counts, waiting };
}

/** a new request may not name a cell already accepted, nor one already waiting for its inspection (a rejected cell is asked again) */
export function requestClash(inspections: readonly KeyedInspection[], componentId: string | null, places: readonly string[]): { accepted: string[]; requested: string[] } {
  const by = acceptanceByCell(inspections);
  const accepted: string[] = []; const requested: string[] = [];
  for (const p of places) { const s = by.get(cellKey(componentId, p)); if (s === 'accepted') accepted.push(p); else if (s === 'requested') requested.push(p); }
  return { accepted, requested };
}
