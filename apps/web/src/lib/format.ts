/* Numbers and dates through Intl (DESIGN.md: fa -> Persian calendar and digits; en -> en-GB; fr -> fr-FR).
   Instants from the API are UTC: ISO strings, or "YYYY-MM-DD HH:MM:SS[.fff]" from the database (dateStrings, timezone Z). */
import type { Lang } from './prefs';

export function toInstant(v: string | Date | null | undefined): Date | null {
  if (v === null || v === undefined || v === '') return null;
  if (v instanceof Date) return v;
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return new Date(`${v}T12:00:00Z`);
  const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?)(Z|[+-]\d{2}:?\d{2})?$/.exec(v);
  const d = m ? new Date(`${m[1]}T${m[2]}${m[3] ?? 'Z'}`) : new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
}

const LOCALE: Record<Lang, string> = { fa: 'fa-IR', en: 'en-GB', fr: 'fr-FR' };

/* The separator between items of a line that holds numbers, dates or sizes (DEF-141): in Persian the middle dot « · » next
   to Persian digits reads as the Persian zero «۰» («۲ · روز» seen as «۲۰ روز»), so Persian takes its own comma «، ».
   Between plain words the middle dot stays. */
export const sepOf = (lang: Lang | string): string => (lang === 'fa' ? '، ' : ' · ');

export function makeFmt(lang: Lang, now: () => number = Date.now) {
  const loc = LOCALE[lang];
  const cal = lang === 'fa' ? 'fa-IR-u-ca-persian' : loc;
  const n0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const p0 = new Intl.NumberFormat(loc, { style: 'percent', maximumFractionDigits: 0 });
  const n2 = new Intl.NumberFormat(loc, { maximumFractionDigits: 2 });
  const decs = new Map<number, Intl.NumberFormat>();
  const nc = new Intl.NumberFormat(loc, { notation: 'compact', maximumFractionDigits: 1 });
  /* months of the reader's calendar (Persian months in Persian): a sortable key and a label */
  const mKey = new Intl.DateTimeFormat(lang === 'fa' ? 'en-u-ca-persian' : 'en', { year: 'numeric', month: 'numeric', timeZone: 'UTC' });
  const mLabel = new Intl.DateTimeFormat(cal, { year: 'numeric', month: 'short', timeZone: 'UTC' });
  const date = new Intl.DateTimeFormat(cal, lang === 'fa' ? { year: 'numeric', month: '2-digit', day: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
  const dateTime = new Intl.DateTimeFormat(cal, lang === 'fa'
    ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }
    : { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  const rel = new Intl.RelativeTimeFormat(loc, { numeric: 'auto', style: 'short' });
  /* dates in the time zone of a place (a site in another country): its own formatter, kept */
  const zoned = new Map<string, Intl.DateTimeFormat>();
  const inZone = (tz: string) => { let f = zoned.get(tz); if (!f) { try { f = new Intl.DateTimeFormat(cal, { ...(lang === 'fa' ? { year: 'numeric', month: '2-digit', day: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' }), hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz, timeZoneName: 'short' }); } catch { f = dateTime; } zoned.set(tz, f); } return f; };
  const dash = '—';
  return {
    lang,
    /* list separator next to numbers and dates (DEF-141) */
    sep: sepOf(lang),
    num: (v: number) => n0.format(v),
    /* an exact decimal string (an amount from the server or the domain rules), grouped in the reader's digits with its own
       decimals, never through a floating-point number (F-9f, AUD-008 POS-04) */
    dec: (v: string) => { const k = (v.split('.')[1] ?? '').length; let f = decs.get(k); if (!f) { f = new Intl.NumberFormat(loc, { minimumFractionDigits: k, maximumFractionDigits: k }); decs.set(k, f); } return f.format(v as unknown as number); },
    /* quantities and prices: up to two decimals */
    qty: (v: number) => n2.format(v),
    /* an amount in a currency (ISO code after the number; no symbol guessing) */
    money: (v: number, currency: string) => `${n0.format(v)} ${currency}`,
    /* short numbers for chart axes (1.2M, ۱٫۲ میلیون) */
    compact: (v: number) => nc.format(v),
    monthOf: (iso: string) => { const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`); const p = mKey.formatToParts(d); const y = p.find((x) => x.type === 'year')!.value; const m = p.find((x) => x.type === 'month')!.value; return { key: `${y.replace(/\D/g, '')}-${m.padStart(2, '0')}`, label: mLabel.format(d) }; },
    /* 0..1 as a percentage in the reader's convention (Persian: ۶۰٪) */
    pct: (v: number) => p0.format(v),
    date: (v: string | Date | null | undefined) => { const d = toInstant(v); return d ? date.format(d) : dash; },
    dateTime: (v: string | Date | null | undefined) => { const d = toInstant(v); return d ? dateTime.format(d) : dash; },
    dateTimeIn: (v: string | Date | null | undefined, tz: string) => { const d = toInstant(v); return d ? inZone(tz).format(d) : dash; },
    ago: (v: string | Date | null | undefined) => {
      const d = toInstant(v);
      if (!d) return dash;
      const min = Math.round((d.getTime() - now()) / 60_000);
      if (Math.abs(min) < 60) return rel.format(min, 'minute');
      const h = Math.round(min / 60);
      if (Math.abs(h) < 24) return rel.format(h, 'hour');
      const days = Math.round(h / 24);
      return Math.abs(days) < 30 ? rel.format(days, 'day') : date.format(d);
    },
  };
}
export type Fmt = ReturnType<typeof makeFmt>;
