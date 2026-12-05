import { describe, expect, it } from 'vitest';
import { firstDue, nextDue, validRecurrence } from '../src/voucher-template';

describe('recurring vouchers (GL-16)', () => {
  it('Persian calendar: the 1st of each month; 1 Farvardin 1405 is 2026-03-21', () => {
    expect(firstDue('2026-03-21', { everyMonths: 1, day: 1 }, 'persian')).toBe('2026-03-21');
    expect(nextDue('2026-03-21', { everyMonths: 1, day: 1 }, 'persian')).toBe('2026-04-21');
  });
  it('a day past the month end falls on the last day (Persian Mehr has 30 days)', () => {
    /* 31 Shahrivar 1405 = 2026-09-22; Mehr 1405 has 30 days: 30 Mehr = 2026-10-22 */
    expect(nextDue('2026-09-22', { everyMonths: 1, day: 31 }, 'persian')).toBe('2026-10-22');
  });
  it('Gregorian: the 31st becomes the 28th in February, every 3 months, across a year', () => {
    expect(nextDue('2027-01-31', { everyMonths: 1, day: 31 }, 'gregorian')).toBe('2027-02-28');
    expect(nextDue('2026-11-15', { everyMonths: 3, day: 15 }, 'gregorian')).toBe('2027-02-15');
  });
  it('the first due date is this month when not yet passed, else the next', () => {
    expect(firstDue('2026-12-05', { everyMonths: 1, day: 10 }, 'gregorian')).toBe('2026-12-10');
    expect(firstDue('2026-12-05', { everyMonths: 1, day: 1 }, 'gregorian')).toBe('2027-01-01');
  });
  it('checks the recurrence', () => {
    expect(validRecurrence(null)).toBe(true);
    expect(validRecurrence({ everyMonths: 0, day: 1 })).toBe(false);
    expect(validRecurrence({ everyMonths: 1, day: 32 })).toBe(false);
  });
});
