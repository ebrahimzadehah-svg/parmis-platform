import { expect, test } from 'vitest';
import { evmByPhase } from '../src';

test('earned value by section: budgets, PV and EV at the data date, SPI (F-007)', () => {
  const rows = evmByPhase([
    { id: 'e', phase: 'E', budget: 100, days: 10, plannedPct: 1, actualPct: 0.8 },
    { id: 'c1', phase: 'C', budget: 300, days: 20, plannedPct: 0.5, actualPct: 0.5 },
    { id: 'c2', phase: 'C', budget: 100, days: 5, plannedPct: 0, actualPct: 0.2 },
  ], 0);
  expect(rows.map((r) => r.phase)).toEqual(['E', 'C']);
  expect(rows[0]).toMatchObject({ bac: 100, pv: 100, ev: 80, sv: -20, spi: 0.8, share: 0.2 });
  expect(rows[1]).toMatchObject({ bac: 400, pv: 150, ev: 170, spi: 170 / 150, share: 0.8 });
});
test('without priced resources the project BAC is shared by planned duration', () => {
  const rows = evmByPhase([{ id: 'a', phase: 'P', budget: 0, days: 30, plannedPct: 1, actualPct: 1 }, { id: 'b', phase: null, budget: 0, days: 10, plannedPct: 0, actualPct: 0 }], 1000);
  expect(rows.map((r) => [r.phase, r.bac])).toEqual([['P', 750], [null, 250]]);
});
