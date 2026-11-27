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

export function makeFmt(lang: Lang, now: () => number = Date.now) {
  const loc = LOCALE[lang];
  const cal = lang === 'fa' ? 'fa-IR-u-ca-persian' : loc;
  const n0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const p0 = new Intl.NumberFormat(loc, { style: 'percent', maximumFractionDigits: 0 });
  const date = new Intl.DateTimeFormat(cal, lang === 'fa' ? { year: 'numeric', month: '2-digit', day: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
  const dateTime = new Intl.DateTimeFormat(cal, lang === 'fa'
    ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }
    : { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  const rel = new Intl.RelativeTimeFormat(loc, { numeric: 'auto', style: 'short' });
  const dash = '—';
  return {
    lang,
    num: (v: number) => n0.format(v),
    /* 0..1 as a percentage in the reader's convention (Persian: ۶۰٪) */
    pct: (v: number) => p0.format(v),
    date: (v: string | Date | null | undefined) => { const d = toInstant(v); return d ? date.format(d) : dash; },
    dateTime: (v: string | Date | null | undefined) => { const d = toInstant(v); return d ? dateTime.format(d) : dash; },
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
