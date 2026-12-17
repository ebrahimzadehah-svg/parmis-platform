/* Cost control and earned value (PC-7; legacy evm.js, cbs.js) */
import { describe, expect, it } from 'vitest';
import { calculateSchedule, cbsReport, cumulativeCurve, earnedValue, projectEvm, pvAt, toBase, type ScheduleInput } from '../src/index';

const DAY = 86_400_000;
const d = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DAY);

describe('earned value', () => {
  /* a straight-line plan: 100 per day for 10 days, BAC 1000 */
  const daily = new Map(Array.from({ length: 10 }, (_, i) => [d('2026-01-01') + i, 100]));
  const pv = cumulativeCurve(daily, 1000);

  it('the cumulative curve ends at BAC and PV is interpolated', () => {
    expect(pv.at(-1)).toEqual({ date: '2026-01-10', value: 1000 });
    expect(pvAt(pv, '2026-01-05')).toBe(500);
    expect(pvAt(pv, '2025-12-31')).toBe(0);
    expect(pvAt(pv, '2026-02-01')).toBe(1000);
  });

  it('indices, earned schedule and the four EAC methods', () => {
    const r = earnedValue({ bac: 1000, pv, ev: 400, ac: 500, dataDate: '2026-01-05', method: 'cpispi', etcManual: 700, cbsEac: 1300 })!;
    expect(r.PV).toBe(500); expect(r.SV).toBe(-100); expect(r.CV).toBe(-100);
    expect(r.SPI).toBeCloseTo(0.8); expect(r.CPI).toBeCloseTo(0.8);
    expect(r.ES).toBeCloseTo(4); expect(r.AT).toBe(5); expect(r.SPIt).toBeCloseTo(0.8);
    expect(r.forecastFinish).toBe('2026-01-13'); expect(r.finishDelay).toBe(3); // 10 / 0.8 = 12.5 days
    expect(r.EACs.cpi).toBeCloseTo(1250);
    expect(r.EACs.cpispi).toBeCloseTo(500 + 600 / 0.64);
    expect(r.EACs.bac).toBe(1100);
    expect(r.EACs.mgmt).toBe(1200);
    expect(r.EACs.cbs).toBe(1300);
    expect(r.EAC).toBeCloseTo(r.EACs.cpispi!);
    expect(r.VAC).toBeCloseTo(1000 - r.EAC!);
    expect(r.TCPI).toBeCloseTo(600 / 500);
  });

  it('AUD #12: a zero denominator is unavailable, never a filled 1 or 0', () => {
    /* nothing spent yet: no CPI, so the CPI methods have no EAC and the chosen one is unavailable, not another's */
    const r = earnedValue({ bac: 1000, pv, ev: 0, ac: 0, dataDate: '2026-01-05', method: 'cpispi', etcManual: null, cbsEac: null })!;
    expect(r.CPI).toBeNull();
    expect(r.EACs.cpi).toBeNull(); expect(r.EACs.cpispi).toBeNull();
    expect(r.EAC).toBeNull(); expect(r.ETC).toBeNull(); expect(r.VAC).toBeNull();
    expect(r.EACs.bac).toBe(1000);
    /* spent but nothing earned: CPI 0 gives no EAC by CPI, never Infinity */
    const z = earnedValue({ bac: 1000, pv, ev: 0, ac: 200, dataDate: '2026-01-05', method: 'cpi', etcManual: null, cbsEac: null })!;
    expect(z.CPI).toBe(0); expect(z.EACs.cpi).toBeNull(); expect(z.EACs.cpispi).toBeNull(); expect(z.EAC).toBeNull();
    /* before the plan starts: PV 0, no SPI, so CPI × SPI is unavailable */
    const early = earnedValue({ bac: 1000, pv, ev: 50, ac: 40, dataDate: '2025-12-20', method: 'cpispi', etcManual: null, cbsEac: null })!;
    expect(early.SPI).toBeNull(); expect(early.EACs.cpispi).toBeNull(); expect(early.EACs.cpi).toBeCloseTo(800);
    /* the chosen method that is available is used as it is */
    expect(earnedValue({ bac: 1000, pv, ev: 0, ac: 0, dataDate: '2026-01-05', method: 'bac', etcManual: null, cbsEac: null })!.EAC).toBe(1000);
    /* no budget: the percentages are unavailable, not 0 % */
    const nb = earnedValue({ bac: 0, pv, ev: 0, ac: 0, dataDate: '2026-01-05', method: 'bac', etcManual: null, cbsEac: null })!;
    expect(nb.plannedPct).toBeNull(); expect(nb.earnedPct).toBeNull();
  });

  it('converts currencies with the project rates and refuses a missing rate', () => {
    expect(toBase({ amount: 2, currency: 'EUR' }, 'IRR', { EUR: 600000 })).toBe(1200000);
    expect(toBase({ amount: 2, currency: 'USD' }, 'IRR', { EUR: 600000 })).toBeNull();
  });
});

describe('cost accounts (CBS)', () => {
  const accounts = [{ id: 'L', code: 'L', name: 'Labor', budget: 1000, etcManual: null }, { id: 'S', code: 'S', name: 'Subcontract', budget: 2000, etcManual: null }];
  it('budget, committed, actual, remaining commitment, ETC, EAC and variance per account', () => {
    const r = cbsReport(accounts, [{ id: 'c1', accountId: 'S', amount: 1800, status: 'open' }, { id: 'c2', accountId: 'S', amount: 500, status: 'cancelled' }],
      [{ date: '2026-01-05', amount: 300, accountId: 'L', commitmentId: null, advance: false }, { date: '2026-01-06', amount: 600, accountId: null, commitmentId: 'c1', advance: false },
       { date: '2026-01-07', amount: 200, accountId: null, commitmentId: 'c1', advance: true }, { date: '2026-01-08', amount: 50, accountId: null, commitmentId: null, advance: false }]);
    const L = r.rows.find((x) => x.account.id === 'L')!; const S = r.rows.find((x) => x.account.id === 'S')!;
    expect(L).toMatchObject({ actual: 300, committed: 0, etc: 700, eac: 1000, variance: 0 });
    expect(S).toMatchObject({ committed: 1800, actual: 600, remainingCommitment: 1200, uncommitted: 200, etc: 1400, eac: 2000, variance: 0 });
    expect(r.unallocated).toBe(50);
    expect(r.totals.actual).toBe(950); // the advance is left out
  });
});

describe('the project EVM from a cost-loaded schedule', () => {
  const sched: ScheduleInput = {
    start: '2026-01-01', calendar: { mode: 'all', holidays: [] }, dataDate: '2026-01-05',
    activities: [
      { id: 'A', name: 'A', parentId: null, durationDays: 5, predecessors: [], progress: 1, actualStart: '2026-01-01', actualFinish: '2026-01-05' },
      { id: 'B', name: 'B', parentId: null, durationDays: 5, predecessors: [{ id: 'A', type: 'FS', lagDays: 0 }] },
    ],
  };
  const calc = calculateSchedule(sched);
  it('PV follows the cost-loaded plan, EV the budget of the work done, in the base currency', () => {
    if (!calc.ok) throw new Error('schedule');
    const r = projectEvm({
      calendar: sched.calendar, start: sched.start, dataDate: '2026-01-05', totals: calc.totals,
      activities: calc.activities.map((a) => ({ result: a, internalDays: null, assignments: [{ resourceId: a.id === 'A' ? 'eur' : 'irr', unitsPerDay: 1 }] })),
      overheads: [], resources: [{ id: 'eur', code: 'E', name: 'e', kind: 'labor', unitPrice: 1, currency: 'EUR', capacity: null }, { id: 'irr', code: 'I', name: 'i', kind: 'labor', unitPrice: 500, currency: 'IRR', capacity: null }],
      base: 'IRR', rates: { EUR: 1000 }, bac: null, costs: [{ date: '2026-01-04', amount: 4500, accountId: null, commitmentId: null, advance: false }], advancesInAc: false,
      method: 'cpi', etcManual: null, cbsEac: null,
    })!;
    expect(r.costWeighted).toBe(true);
    expect(r.evm.BAC).toBe(5 * 1000 + 5 * 500);
    expect(r.evm.PV).toBe(5000);
    expect(r.evm.EV).toBe(5000);
    expect(r.evm.AC).toBe(4500);
    expect(r.evm.CPI).toBeCloseTo(5000 / 4500);
    expect(r.missingRates).toEqual([]);
  });
});

describe('the cost picture', () => {
  it('account budgets from linked resources plus approved changes; BAC is their sum; CBS EAC feeds the bottom-up method', async () => {
    const { costPicture } = await import('../src/index');
    const calc = calculateSchedule({ start: '2026-01-01', calendar: { mode: 'all', holidays: [] }, dataDate: '2026-01-03', activities: [{ id: 'A', name: 'A', parentId: null, durationDays: 4, predecessors: [], progress: 0.5, actualStart: '2026-01-01' }] });
    if (!calc.ok) throw new Error('schedule');
    const p = costPicture({
      base: 'EUR', rates: {}, method: 'cbs', etcManual: null, bacManual: null, advancesInAc: false,
      accounts: [{ id: 'acc', code: 'L', name: 'Labor', budgetMode: 'resources', budgetManual: null, budgetChanges: 100, etcManual: null }],
      resources: [{ id: 'r', code: 'R', name: 'r', kind: 'labor', unitPrice: 50, currency: 'EUR', capacity: null, accountId: 'acc' }, { id: 'u', code: 'U', name: 'u', kind: 'material', unitPrice: 1, currency: 'USD', capacity: null }],
      commitments: [], costs: [{ date: '2026-01-02', amount: 120, currency: 'EUR', accountId: 'acc', commitmentId: null, advance: false }, { date: '2026-01-02', amount: 9, currency: 'USD', accountId: null, commitmentId: null, advance: false }],
      schedule: { calendar: { mode: 'all', holidays: [] }, start: '2026-01-01', dataDate: '2026-01-03', totals: calc.totals, overheads: [], activities: calc.activities.map((a) => ({ result: a, internalDays: null, assignments: [{ resourceId: 'r', unitsPerDay: 1 }, { resourceId: 'u', quantity: 10 }] })) },
    });
    expect(p.resourceCost.r).toBe(200);
    expect(p.budgets.acc).toBe(300);
    expect(p.bac).toBe(300);
    expect(p.missingRates).toEqual(['USD']);
    expect(p.cbs.totals.actual).toBe(120);
    expect(p.evm!.evm.EAC).toBe(p.cbs.totals.eac);
  });
});
