/* HR months in either calendar (ADR-097, HR-1): a lock is kept by its month key (`YYYY-MM` or `P1405-09`), so whether a
   day is in a locked month is read from each lock's bounds, never from the first seven characters of the date. An
   Iranian employer closes Persian months; a company without one keeps Gregorian months. */
import type { Kysely } from 'kysely';
import { periodContains, periodKeyOf, type PeriodCalendar } from '@pax/domain';

export async function lockedPeriods(db: Kysely<any>): Promise<string[]> {
  const rows = await db.selectFrom('hr_month_locks').select('month').where('state', '=', 'locked').execute();
  return rows.map((r) => String((r as { month: string }).month));
}
export const lockedOn = (keys: readonly string[], date: string): boolean => keys.some((k) => periodContains(k, date));
export async function isLockedOn(db: Kysely<any>, date: string): Promise<boolean> { return lockedOn(await lockedPeriods(db), date); }

/* the company's HR calendar: Persian when it employs through an Iranian legal entity (ADR-079: the employer's country) */
export async function hrCalendar(db: Kysely<any>): Promise<PeriodCalendar> {
  const r = await db.selectFrom('core_legal_entities').select('id').where('country', '=', 'IR').executeTakeFirst();
  return r ? 'persian' : 'gregorian';
}
export const currentPeriod = (calendar: PeriodCalendar, today: string): string => periodKeyOf(today, calendar);
