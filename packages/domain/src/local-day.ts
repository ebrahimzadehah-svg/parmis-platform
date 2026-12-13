/* The calendar day where a company is (audit A-07, ledger): "today" for a date written into the books is the day in the
   legal entity's own country, never UTC nor a fixed offset. Only the countries PAX has rules for (ADR-079) have a zone;
   another is read in UTC rather than guessed. */
export const ZONE_OF_COUNTRY: Record<string, string> = { IR: 'Asia/Tehran', FR: 'Europe/Paris' };

/** the ISO day (YYYY-MM-DD) at `now` in the country's time zone */
export function localDay(country: string | null | undefined, now: number = Date.now()): string {
  const timeZone = (country && ZONE_OF_COUNTRY[country.toUpperCase()]) || 'UTC';
  const p = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(now));
  const g = (t: string) => p.find((x) => x.type === t)!.value;
  return `${g('year')}-${g('month')}-${g('day')}`;
}

/** the last instant (ISO, UTC) of the local day `isoDay` in the country's zone: where a period ending that day ends (audit note
    on F-11b: an inspection at 01:00 in Tehran the next morning belongs to the next period) */
export function dayEndInstant(country: string | null | undefined, isoDay: string): string {
  const timeZone = (country && ZONE_OF_COUNTRY[country.toUpperCase()]) || 'UTC';
  const [y, m, d] = isoDay.split('-').map(Number) as [number, number, number];
  const guess = Date.UTC(y, m - 1, d + 1, 0, 0, 0);
  const offsetAt = (t: number) => {
    const p = new Intl.DateTimeFormat('en-US', { timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(t));
    const g = (k: string) => Number(p.find((x) => x.type === k)!.value);
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour'), g('minute'), g('second')) - t;
  };
  /* the next local midnight is `guess` minus the zone's offset there (Paris changes its offset at 01:00 UTC, never at
     midnight, and Tehran keeps one offset, so one step is exact for the zones PAX has) */
  return new Date(guess - offsetAt(guess) - 1).toISOString();
}
