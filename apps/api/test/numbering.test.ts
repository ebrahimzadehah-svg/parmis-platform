import { describe, expect, it } from 'vitest';
import { formatNumber, periodKey, periodOf } from '../src/modules/numbering/application/numbering.service';

describe('numbering (D-74)', () => {
  it('uses the series calendar for the period (Persian via the verified converter)', () => {
    expect(periodOf('2026-11-26', 'gregorian')).toEqual({ year: 2026, month: 11 });
    expect(periodOf('2026-11-26', 'persian')).toEqual({ year: 1405, month: 9 });
    expect(periodOf('2026-03-21', 'persian')).toEqual({ year: 1405, month: 1 });
    expect(periodOf('2026-03-20', 'persian')).toEqual({ year: 1404, month: 12 });
  });
  it('period keys follow the reset rule', () => {
    expect(periodKey('never', { year: 1405, month: 9 })).toBe('-');
    expect(periodKey('year', { year: 1405, month: 9 })).toBe('1405');
    expect(periodKey('month', { year: 1405, month: 9 })).toBe('1405-09');
  });
  it('formats the legacy form pattern and refuses unknown variables', () => {
    expect(formatNumber('{YYYY}-{PRJ}-{CO}-{DISC}-{TYPE}-{SEQ:4}', 7, { year: 1405, month: 9 }, { PRJ: 'P01', CO: 'PX', DISC: 'CV', TYPE: 'RFI' })).toBe('1405-P01-PX-CV-RFI-0007');
    expect(formatNumber('PO-{YY}{MM}-{SEQ:3}', 12, { year: 2026, month: 3 })).toBe('PO-2603-012');
    expect(() => formatNumber('{PRJ}-{SEQ}', 1, { year: 2026, month: 1 })).toThrow(/needs \{PRJ\}/);
  });
});
