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
