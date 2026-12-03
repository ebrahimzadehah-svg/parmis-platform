import { describe, expect, it } from 'vitest';
import { LEAVE_PACKS, leaveBalance, leaveDays, leaveEarned } from '../src/leave';

/* Iran-like week: Saturday to Wednesday plus half Thursday is out of scope; here Saturday (6) to Wednesday (3) */
const cal = { timeZone: 'Asia/Tehran', workDays: [6, 0, 1, 2, 3], hours: [{ start: '08:00', end: '16:00' }], holidays: ['2027-03-21'], extraWorkdays: [] };

describe('leave balance (ADR-057 H-1)', () => {
  it('counts only working days unless the rule counts every day', () => {
    /* 2027-03-18 Thursday … 2027-03-22 Monday: Thu, Fri off; Sat 20 works; Sun 21 holiday; Mon 22 works */
    expect(leaveDays('2027-03-18', '2027-03-22', cal, false)).toBe(2);
    expect(leaveDays('2027-03-18', '2027-03-22', cal, true)).toBe(5);
    expect(leaveDays('2027-03-20', null, cal, false)).toBe(1);
    expect(leaveDays('2027-03-22', '2027-03-20', cal, true)).toBe(1); /* a reversed range is the first day */
    /* AUD-006: no silent cap: a year counts in full, a longer range is refused */
    expect(leaveDays('2027-01-01', '2027-12-31', null, true)).toBe(365);
    expect(leaveDays('2028-01-01', '2028-12-31', null, true)).toBe(366);
    expect(() => leaveDays('2027-01-01', '2028-02-05', null, true)).toThrow(RangeError); /* 401 days */
  });
  it('earns monthly at the end of each full month, yearly in proportion the first year', () => {
    /* a month is complete on the day before the start's day of the next month (AUD-006 cases) */
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2026-01-01', '2026-01-30')).toBe(0);
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2026-01-01', '2026-01-31')).toBe(2); /* month-end */
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2027-01-15', '2027-02-13')).toBe(0);
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2027-01-15', '2027-02-14')).toBe(2); /* mid-month */
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2028-01-30', '2028-02-28')).toBe(0);
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2028-01-30', '2028-02-29')).toBe(2); /* leap year: the shorter month's last day */
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2027-01-31', '2027-02-28')).toBe(2);
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2027-01-01', '2027-12-31')).toBe(24);
    expect(leaveEarned({ annualDays: 24, accrual: 'yearly' }, '2027-07-01', '2027-07-01')).toBe(12);
    expect(leaveEarned({ annualDays: 24, accrual: 'yearly' }, '2027-07-01', '2028-01-01')).toBe(36);
    expect(leaveEarned({ annualDays: 24, accrual: 'monthly' }, '2027-05-01', '2027-04-01')).toBe(0);
  });
  it('a balance is what was earned plus every ledger line', () => {
    const b = leaveBalance({ annualDays: 26, accrual: 'monthly' }, '2027-01-01', '2027-07-01', [{ days: 4 }, { days: -3 }, { days: 3 }, { days: -5 }]);
    expect(b).toEqual({ earned: 13, ledger: -1, balance: 12 });
    expect(leaveBalance({ annualDays: 26, accrual: 'monthly' }, null, '2027-07-01', [{ days: 2 }]).balance).toBe(2);
  });
  it('country starting values exist for Iran and France, annual leave only', () => {
    expect(LEAVE_PACKS.IR!.map((p) => p.type)).toEqual(['annual']);
    expect(LEAVE_PACKS.FR!.map((p) => p.type)).toEqual(['annual']);
  });
});
