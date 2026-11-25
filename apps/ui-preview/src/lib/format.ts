import type { Lang } from './prefs';

/* All numbers and dates go through Intl:
   fa → fa-IR, Persian (Jalali) calendar, Persian digits; en → en-GB, "15 Mar 2026". */

export type Currency = 'IRR' | 'EUR';

/** The preview's "today" (synthetic data is generated around it). */
export const TODAY = new Date('2026-11-26T09:30:00');

export function makeFmt(lang: Lang) {
  const loc = lang === 'fa' ? 'fa-IR' : 'en-GB';
  const cal = lang === 'fa' ? 'fa-IR-u-ca-persian' : 'en-GB';
  const n0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const n1 = new Intl.NumberFormat(loc, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const n2 = new Intl.NumberFormat(loc, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const compact = new Intl.NumberFormat(loc, { notation: 'compact', maximumFractionDigits: 1 });
  const dFull = new Intl.DateTimeFormat(cal, lang === 'fa' ? { year: 'numeric', month: '2-digit', day: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
  const dShort = new Intl.DateTimeFormat(cal, { day: 'numeric', month: 'short' });
  const dMonth = new Intl.DateTimeFormat(cal, { month: 'short' });
  const dMonthLong = new Intl.DateTimeFormat(cal, { month: 'long', year: 'numeric' });
  const dMonthYear = new Intl.DateTimeFormat(cal, { month: 'short', year: '2-digit' });
  const dYear = new Intl.DateTimeFormat(cal, { year: 'numeric' });
  const dWeekday = new Intl.DateTimeFormat(cal, { weekday: 'short' });
  const dDay = new Intl.DateTimeFormat(cal, { day: 'numeric' });
  const tm = new Intl.DateTimeFormat(loc, { hour: '2-digit', minute: '2-digit', hour12: false });
  const rel = new Intl.RelativeTimeFormat(loc, { numeric: 'auto', style: 'short' });
  const toDate = (d: string | Date) => (typeof d === 'string' ? new Date(d.length === 10 ? `${d}T12:00:00` : d) : d);

  return {
    lang,
    num: (v: number) => n0.format(v),
    dec1: (v: number) => n1.format(v),
    dec2: (v: number) => n2.format(v),
    /** v in percent units: 62.4 → "62.4%" */
    pct: (v: number, digits = 0) =>
      new Intl.NumberFormat(loc, { style: 'percent', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v / 100),
    signedPct: (v: number, digits = 1) =>
      new Intl.NumberFormat(loc, { style: 'percent', signDisplay: 'exceptZero', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(v / 100),
    compact: (v: number) => compact.format(v),
    money: (v: number, cur: Currency) => (cur === 'EUR' ? n2.format(v) : n0.format(v)),
    /** compact amount with unit word, e.g. "48.2 B IRR" / "۴۸٫۲ میلیارد ریال" */
    moneyCompact: (v: number, cur: Currency) => `${compact.format(v)} ${currencyLabel(lang, cur)}`,
    cur: (c: Currency) => currencyLabel(lang, c),
    date: (d: string | Date) => dFull.format(toDate(d)),
    dateShort: (d: string | Date) => dShort.format(toDate(d)),
    month: (d: string | Date) => dMonth.format(toDate(d)),
    monthLong: (d: string | Date) => dMonthLong.format(toDate(d)),
    monthYear: (d: string | Date) => dMonthYear.format(toDate(d)),
    year: (d: string | Date) => dYear.format(toDate(d)),
    weekday: (d: string | Date) => dWeekday.format(toDate(d)),
    day: (d: string | Date) => dDay.format(toDate(d)),
    time: (d: string | Date) => tm.format(toDate(d)),
    ago: (d: string | Date) => {
      const diffMin = Math.round((toDate(d).getTime() - TODAY.getTime()) / 60000);
      if (Math.abs(diffMin) < 60) return rel.format(diffMin, 'minute');
      const h = Math.round(diffMin / 60);
      if (Math.abs(h) < 24) return rel.format(h, 'hour');
      return rel.format(Math.round(h / 24), 'day');
    },
    /** Persian digits for short mixed strings ("3/5" → "۳/۵") */
    digits: (s: string | number) => (lang === 'fa' ? String(s).replace(/\d/g, (c) => '۰۱۲۳۴۵۶۷۸۹'[Number(c)]) : String(s)),
  };
}

export type Fmt = ReturnType<typeof makeFmt>;

function currencyLabel(lang: Lang, c: Currency) {
  if (lang === 'fa') return c === 'EUR' ? 'یورو' : 'ریال';
  return c;
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(`${b}T12:00:00`).getTime() - new Date(`${a}T12:00:00`).getTime()) / 86400000);
}
