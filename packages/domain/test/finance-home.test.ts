import { describe, expect, it } from 'vitest';
import { voucherProgress } from '../src';

describe('finance home: how this period\'s vouchers move to posted (ADR-081)', () => {
  const rows = [
    { date: '2026-11-22', state: 'posted' as const },
    { date: '2026-11-22', state: 'checked' as const },
    { date: '2026-11-23', state: 'draft' as const },
    { date: '2026-11-23', state: 'void' as const },
    { date: '2026-11-24', state: 'posted' as const },
    { date: '2026-12-30', state: 'posted' as const },
  ];
  const p = voucherProgress(rows, '2026-11-22', '2026-11-26', '2026-11-24');
  it('counts, day by day, the vouchers dated up to that day; void ones and those outside the period never count', () => {
    expect(p.days).toEqual(['2026-11-22', '2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26']);
    expect(p.all.slice(0, 3)).toEqual([2, 3, 4]);
    expect(p.checked.slice(0, 3)).toEqual([2, 2, 3]);
    expect(p.posted.slice(0, 3)).toEqual([1, 1, 2]);
    expect(p.postedThatDay.slice(0, 3)).toEqual([1, 0, 1]);
  });
  it('days after today are unknown (null), and today is the last known day', () => {
    expect(p.all.slice(3)).toEqual([null, null]);
    expect(p.today).toBe(2);
  });
  it('the three counts are nested: posted within checked within all', () => {
    p.all.forEach((a, i) => { if (a !== null) { expect(p.checked[i]!).toBeLessThanOrEqual(a); expect(p.posted[i]!).toBeLessThanOrEqual(p.checked[i]!); } });
  });
});
