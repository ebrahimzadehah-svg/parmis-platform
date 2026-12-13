import { describe, expect, it } from 'vitest';
import { dayEndInstant, localDay } from './local-day';

describe('the day where the company is (A-07)', () => {
  it('Tehran and Paris each have their own day; never a fixed UTC+14', () => {
    const t = Date.UTC(2026, 11, 12, 21, 0); /* 21:00 UTC: 00:30 next day in Tehran, 22:00 in Paris */
    expect(localDay('IR', t)).toBe('2026-12-13');
    expect(localDay('FR', t)).toBe('2026-12-12');
    const noon = Date.UTC(2026, 11, 12, 11, 0); /* the old "+14h" said 2026-12-13 here */
    expect(localDay('IR', noon)).toBe('2026-12-12');
    expect(localDay('FR', noon)).toBe('2026-12-12');
  });
  it('the last day of a year stays in its year', () => {
    expect(localDay('FR', Date.UTC(2026, 11, 31, 12, 0))).toBe('2026-12-31');
    expect(localDay('IR', Date.UTC(2027, 2, 20, 19, 0))).toBe('2027-03-20');
  });
  it('an unknown country is read in UTC', () => { expect(localDay('DE', Date.UTC(2026, 0, 1, 23, 30))).toBe('2026-01-01'); });
  it('the end of a local day: Tehran (UTC+3:30), Paris in winter and summer, UTC otherwise', () => {
    expect(dayEndInstant('IR', '2027-03-31')).toBe('2027-03-31T20:29:59.999Z');
    expect(dayEndInstant('FR', '2027-01-31')).toBe('2027-01-31T22:59:59.999Z');
    expect(dayEndInstant('FR', '2027-07-31')).toBe('2027-07-31T21:59:59.999Z');
    expect(dayEndInstant('DE', '2027-07-31')).toBe('2027-07-31T23:59:59.999Z');
  });
});
