/* Inventory INV-x (docs/research/rnd/WORK-FRONTS.md §6.2, §12; INVENTORY-PURCHASING.md): an item tracked by unit (a cable
   drum, a coil, a reel) is kept unit by unit. A receipt line names its units (the drum's number, its length, the metre
   mark printed at its start); a line that takes stock out names the units it takes from and how much. A unit's length
   left comes only from posted moves (E8), never typed; length reserved for another owner (a work package) is not free.
   Pure rules: no I/O. */

export interface UnitIn { serial: string; qty: number; marksStart?: number | null; countsDown?: boolean | null; maker?: string | null; batch?: string | null; certificate?: string | null; heat?: string | null; mark?: string | null }
export interface UnitOut { unitId: string; qty: number; reservationId?: string | null }
export interface UnitState { itemId: string; warehouseId: string; left: number; reserved: number; reservations: { id: string; qty: number }[] }
export type UnitDirection = 'in-new' | 'in-back' | 'out';
export interface UnitIssue { code: string; ref: string }

/* the direction of a document kind for its units: a receipt brings new units; a return from a project brings length back to
   a known unit; every other kind takes length out of named units */
export const unitDirection = (kind: string): UnitDirection => (kind === 'receipt' ? 'in-new' : kind === 'return-in' ? 'in-back' : 'out');

/* the shape of a line's units before it is saved: present, adding up to the line, serials named once and unknown */
export function checkUnitShape(direction: UnitDirection, lineQty: number, units: { in?: readonly UnitIn[] | null; out?: readonly UnitOut[] | null }, known: ReadonlySet<string>): UnitIssue[] {
  const out: UnitIssue[] = [];
  const list = direction === 'in-new' ? units.in ?? [] : units.out ?? [];
  if (!list.length) return [{ code: 'units-required', ref: '' }];
  if ((direction === 'in-new' ? units.out : units.in)?.length) out.push({ code: 'units-wrong-kind', ref: '' });
  const sum = list.reduce((t, u) => t + u.qty, 0);
  if (Math.abs(sum - lineQty) > 1e-6) out.push({ code: 'units-sum', ref: `${sum}/${lineQty}` });
  for (const u of list) if (!(u.qty > 0)) out.push({ code: 'unit-qty', ref: 'serial' in u ? u.serial : u.unitId });
  if (direction === 'in-new') {
    const seen = new Set<string>();
    for (const u of units.in ?? []) {
      const s = u.serial.trim();
      if (!s) { out.push({ code: 'serial-required', ref: '' }); continue; }
      if (seen.has(s)) out.push({ code: 'serial-twice', ref: s });
      if (known.has(s)) out.push({ code: 'serial-exists', ref: s });
      seen.add(s);
    }
  } else {
    const seen = new Set<string>();
    for (const u of units.out ?? []) { if (seen.has(u.unitId)) out.push({ code: 'unit-twice', ref: u.unitId }); seen.add(u.unitId); }
  }
  return out;
}

/* what posting may take out of each unit: its item and warehouse, never more than is left less what is reserved for
   others; a reservation named on the line is consumed (only up to its own length) */
export function checkUnitTake(itemId: string, warehouseId: string, take: readonly UnitOut[], state: ReadonlyMap<string, UnitState>): UnitIssue[] {
  const out: UnitIssue[] = [];
  for (const t of take) {
    const s = state.get(t.unitId);
    if (!s) { out.push({ code: 'unit-unknown', ref: t.unitId }); continue; }
    if (s.itemId !== itemId) { out.push({ code: 'unit-other-item', ref: t.unitId }); continue; }
    if (s.warehouseId !== warehouseId) { out.push({ code: 'unit-other-warehouse', ref: t.unitId }); continue; }
    const mine = t.reservationId ? s.reservations.find((r) => r.id === t.reservationId) : undefined;
    if (t.reservationId && !mine) { out.push({ code: 'reservation-unknown', ref: t.reservationId }); continue; }
    if (mine && t.qty > mine.qty + 1e-6) { out.push({ code: 'over-reservation', ref: t.unitId }); continue; }
    const free = s.left - (s.reserved - (mine ? Math.min(mine.qty, t.qty) : 0));
    if (t.qty > s.left + 1e-6) out.push({ code: 'unit-short', ref: t.unitId });
    else if (t.qty > free + 1e-6) out.push({ code: 'unit-reserved', ref: t.unitId });
  }
  return out;
}

/* a reservation: never more than the unit's free length (left less the other reservations) */
export function canReserve(s: Pick<UnitState, 'left' | 'reserved'>, qty: number): boolean {
  return qty > 0 && qty <= s.left - s.reserved + 1e-6;
}
