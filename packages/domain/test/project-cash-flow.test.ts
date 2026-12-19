import { describe, expect, test } from 'vitest';
import { curveAt, DEFAULT_CASH_FLOW, projectCashFlow, type CashFlowInput } from '../src';

/* a 3-month job, Jan–Mar 2027, earning a third each month; cost 900 evenly; contract 1200 */
const base = (over: Partial<CashFlowInput['settings']> = {}, extra: Partial<CashFlowInput> = {}): CashFlowInput => ({
  settings: { ...DEFAULT_CASH_FLOW, contractValue: 1200, retentionPct: 0, paymentDelayDays: 0, costDelayDays: 0, ...over },
  revenue: [{ date: '2027-01-01', value: 0 }, { date: '2027-01-31', value: 1 / 3 }, { date: '2027-02-28', value: 2 / 3 }, { date: '2027-03-31', value: 1 }],
  cost: [{ date: '2027-01-01', value: 0 }, { date: '2027-01-31', value: 300 }, { date: '2027-02-28', value: 600 }, { date: '2027-03-31', value: 900 }],
  start: '2027-01-01', commitments: [], calendar: 'gregorian', ...extra,
});
const r2 = (v: number) => Math.round(v * 100) / 100;

describe('project cash flow (F-009)', () => {
  test('the curve is read linearly between points', () => {
    expect(curveAt([{ date: '2027-01-01', value: 0 }, { date: '2027-01-11', value: 10 }], '2027-01-06')).toBe(5);
    expect(curveAt([{ date: '2027-01-01', value: 0 }], '2026-12-01')).toBe(0);
  });
  test('without delays, retention or advance: each month brings its certificate and pays its cost', () => {
    const f = projectCashFlow(base());
    expect(f.rows.map((r) => r2(r.inflow))).toEqual([400, 400, 400]);
    expect(f.rows.map((r) => r2(r.outflow))).toEqual([300, 300, 300]);
    expect(r2(f.rows[2]!.cumNet)).toBe(300);
    expect(f.peakNeed).toBeNull();
  });
  test('a payment delay of 45 days moves each receipt by a month and a half; the cost paid at once makes a financing need', () => {
    const f = projectCashFlow(base({ paymentDelayDays: 45 }));
    expect(r2(f.rows[0]!.inflow)).toBe(0);
    expect(r2(f.rows[1]!.inflow)).toBe(0);
    expect(r2(f.rows[2]!.inflow)).toBe(400); /* January's certificate, paid mid-March */
    expect(f.peakNeed).toEqual({ to: '2027-02-28', value: -600 });
    expect(r2(f.totals.inflow)).toBe(1200);
  });
  test('advance at the start, recovered from each certificate; retention held then released half at completion, half 12 months later', () => {
    const f = projectCashFlow(base({ advancePct: 10, advanceRecoveryPct: 10, retentionPct: 5, retentionReleasePct: 50, retentionReleaseMonths: 12 }));
    expect(r2(f.rows[0]!.advance)).toBe(120);
    expect(r2(f.rows[0]!.inflow)).toBe(120 + 400 - 20 - 40);
    expect(r2(f.totals.recovered)).toBe(120);
    expect(r2(f.totals.retentionHeld)).toBe(60);
    expect(r2(f.rows[2]!.released)).toBe(30);
    const last = f.rows[f.rows.length - 1]!;
    expect(last.to.slice(0, 7)).toBe('2028-03');
    expect(r2(last.released)).toBe(30);
    expect(r2(f.totals.inflow)).toBe(1200 + 120 - 120); /* the advance is paid back through the recoveries */
  });
  test('the advance recovered never goes beyond the advance; a flow that never goes below zero has no financing need', () => {
    const f = projectCashFlow(base({ advancePct: 10, advanceRecoveryPct: 50 }));
    expect(r2(f.totals.recovered)).toBe(120);
    expect(f.rows.map((r) => r2(r.recovery))).toEqual([120, 0, 0]);
    const even = projectCashFlow(base({}, { cost: [{ date: '2027-01-01', value: 0 }, { date: '2027-01-31', value: 400 }, { date: '2027-02-28', value: 800 }, { date: '2027-03-31', value: 1200 }] }));
    expect(even.rows.map((r) => r2(r.cumNet))).toEqual([0, 0, 0]);
    expect(even.peakNeed).toBeNull();
  });
  test('commitments: what is left to pay, spread evenly over their dates, then paid after the cost days', () => {
    const f = projectCashFlow(base({}, { commitments: [{ remaining: 310, from: '2027-01-01', to: '2027-01-31' }, { remaining: 100, from: '2027-02-10', to: null }] }));
    expect(r2(f.rows[0]!.committed)).toBe(310);
    expect(r2(f.rows[1]!.committed)).toBe(100);
  });
  test('Persian months follow the calendar of the reader', () => {
    const f = projectCashFlow(base({}, { calendar: 'persian' }));
    expect(f.rows[0]!.from).toBe('2027-01-01');
    expect(f.rows[0]!.to).toBe('2027-01-20'); /* end of Dey 1405 */
  });
});
