import { describe, expect, it } from 'vitest';
import { canReserve, checkUnitShape, checkUnitTake, unitDirection } from '../src/inventory-units';

describe('inventory units INV-x (WORK-FRONTS.md §6.2)', () => {
  it('a receipt names new units adding up to the line; a serial is named once and is new', () => {
    expect(unitDirection('receipt')).toBe('in-new'); expect(unitDirection('return-in')).toBe('in-back'); expect(unitDirection('issue')).toBe('out');
    const ok = checkUnitShape('in-new', 1600, { in: [{ serial: 'D-1', qty: 1000, marksStart: 1000, countsDown: true }, { serial: 'D-2', qty: 600 }] }, new Set());
    expect(ok).toEqual([]);
    expect(checkUnitShape('in-new', 1600, {}, new Set()).map((x) => x.code)).toEqual(['units-required']);
    expect(checkUnitShape('in-new', 1600, { in: [{ serial: 'D-1', qty: 1000 }, { serial: 'D-1', qty: 500 }] }, new Set(['D-9'])).map((x) => x.code)).toEqual(['units-sum', 'serial-twice']);
    expect(checkUnitShape('in-new', 500, { in: [{ serial: 'D-9', qty: 500 }, { serial: ' ', qty: 0 }] }, new Set(['D-9'])).map((x) => x.code)).toEqual(['unit-qty', 'serial-exists', 'serial-required']);
    expect(checkUnitShape('out', 300, { out: [{ unitId: 'u1', qty: 200 }, { unitId: 'u1', qty: 100 }] }, new Set()).map((x) => x.code)).toEqual(['unit-twice']);
    expect(checkUnitShape('out', 300, { in: [{ serial: 'x', qty: 300 }], out: [{ unitId: 'u1', qty: 300 }] }, new Set()).map((x) => x.code)).toEqual(['units-wrong-kind']);
  });

  it('taking out: same item and warehouse, never more than is left, and length reserved for another package is not free unless the line names its reservation', () => {
    const st = new Map([['A', { itemId: 'i', warehouseId: 'w', left: 1000, reserved: 600, reservations: [{ id: 'r1', qty: 413 }, { id: 'r2', qty: 187 }] }]]);
    expect(checkUnitTake('i', 'w', [{ unitId: 'A', qty: 400 }], st)).toEqual([]);
    expect(checkUnitTake('i', 'w', [{ unitId: 'A', qty: 401 }], st).map((x) => x.code)).toEqual(['unit-reserved']);
    expect(checkUnitTake('i', 'w', [{ unitId: 'A', qty: 413, reservationId: 'r1' }], st)).toEqual([]);
    expect(checkUnitTake('i', 'w', [{ unitId: 'A', qty: 414, reservationId: 'r1' }], st).map((x) => x.code)).toEqual(['over-reservation']);
    expect(checkUnitTake('i', 'w', [{ unitId: 'A', qty: 1001 }], st).map((x) => x.code)).toEqual(['unit-short']);
    expect(checkUnitTake('j', 'w', [{ unitId: 'A', qty: 1 }], st).map((x) => x.code)).toEqual(['unit-other-item']);
    expect(checkUnitTake('i', 'v', [{ unitId: 'A', qty: 1 }], st).map((x) => x.code)).toEqual(['unit-other-warehouse']);
    expect(checkUnitTake('i', 'w', [{ unitId: 'Z', qty: 1 }, { unitId: 'A', qty: 1, reservationId: 'r9' }], st).map((x) => x.code)).toEqual(['unit-unknown', 'reservation-unknown']);
    expect(canReserve({ left: 1000, reserved: 600 }, 400)).toBe(true);
    expect(canReserve({ left: 1000, reserved: 600 }, 401)).toBe(false);
    expect(canReserve({ left: 1000, reserved: 0 }, 0)).toBe(false);
  });
});
