import { describe, expect, it } from 'vitest';
import { cashForecast, forecastPeriods, type CashEvent } from '../src';

const ev: CashEvent[] = [
  { date: '2026-11-30', amount: '500', kind: 'cheque-in' },       /* past due: counted first, kept apart */
  { date: '2026-12-07', amount: '-3000', kind: 'cheque-out' },
  { date: '2026-12-08', amount: '1000', kind: 'invoice-in' },
  { date: '2026-12-15', amount: '-400', kind: 'instalment-out' },
  { date: '2026-12-20', amount: '2500', kind: 'cheque-in' },
  { date: '2027-03-01', amount: '9999', kind: 'cheque-in' },      /* beyond the horizon */
];

describe('cash forecast (TR-21)', () => {
  it('weeks from today: each week its ins and outs, the balance carried, the first week short of cash and the lowest point', () => {
    const f = cashForecast('2000', ev, '2026-12-06', '2026-12-26', 'week', 'gregorian');
    expect(f.rows.map((r) => [r.from, r.to, r.in, r.out, r.balance])).toEqual([
      ['2026-12-06', '2026-12-12', '1500', '3000', '500'],
      ['2026-12-13', '2026-12-19', '0', '400', '100'],
      ['2026-12-20', '2026-12-26', '2500', '0', '2600'],
    ]);
    expect(f.overdue).toEqual({ in: '500', out: '0', count: 1 });
    expect(f.firstShort).toBeNull();
    expect(f.lowest).toEqual({ date: '2026-12-19', balance: '100' });
    expect(f.closing).toBe('2600');
    expect(f.rows[0]!.byKind).toEqual({ 'cheque-in': '500', 'cheque-out': '-3000', 'invoice-in': '1000' });
  });
  it('a kind left out is not counted; then the first week goes short', () => {
    const f = cashForecast('2000', ev, '2026-12-06', '2026-12-26', 'week', 'gregorian', ['cheque-in', 'cheque-out', 'instalment-out']);
    expect(f.rows[0]!.balance).toBe('-500');
    expect(f.firstShort).toBe('2026-12-06');
  });
  it('days, and the months of the Persian calendar (Azar ends on 30 Azar = 21 December)', () => {
    expect(forecastPeriods('2026-12-06', '2026-12-08', 'day', 'gregorian').map((p) => p.from)).toEqual(['2026-12-06', '2026-12-07', '2026-12-08']);
    expect(forecastPeriods('2026-12-06', '2027-01-25', 'month', 'persian')).toEqual([
      { from: '2026-12-06', to: '2026-12-21' }, { from: '2026-12-22', to: '2027-01-20' }, { from: '2027-01-21', to: '2027-01-25' }]);
    expect(forecastPeriods('2026-12-06', '2027-01-10', 'month', 'gregorian').map((p) => p.to)).toEqual(['2026-12-31', '2027-01-10']);
  });
});
