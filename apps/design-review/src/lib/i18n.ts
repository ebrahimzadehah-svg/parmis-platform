/* Three languages in one place per string: L({ fa, en, fr }) or the short form t('fa', 'en', 'fr').
   Screens write their own strings next to the markup, so a reviewer can change a word without hunting dictionaries. */
import { usePrefs, type Lang } from './prefs';

export type Tri = { fa: string; en: string; fr: string };
export const tri = (fa: string, en: string, fr: string): Tri => ({ fa, en, fr });

export function useL() {
  const { lang } = usePrefs();
  const t = (fa: string, en: string, fr: string) => (lang === 'fa' ? fa : lang === 'fr' ? fr : en);
  const L = (x: Tri | string) => (typeof x === 'string' ? x : x[lang]);
  return { lang, t, L, rtl: lang === 'fa' };
}

const LOCALE: Record<Lang, string> = { fa: 'fa-IR', en: 'en-GB', fr: 'fr-FR' };

/* numbers, money, dates in the reader's language; Persian uses the Persian calendar and digits */
export function useFmt() {
  const { lang } = usePrefs();
  const loc = LOCALE[lang];
  const n0 = new Intl.NumberFormat(loc, { maximumFractionDigits: 0 });
  const n1 = new Intl.NumberFormat(loc, { maximumFractionDigits: 1 });
  const pct = new Intl.NumberFormat(loc, { style: 'percent', maximumFractionDigits: 1 });
  const cal = lang === 'fa' ? `${loc}-u-ca-persian` : loc;
  const d = new Intl.DateTimeFormat(cal, { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: 'UTC' });
  const dShort = new Intl.DateTimeFormat(cal, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const month = new Intl.DateTimeFormat(cal, { month: 'short', year: '2-digit', timeZone: 'UTC' });
  const toDate = (v: string | Date) => (typeof v === 'string' ? new Date(`${v.slice(0, 10)}T00:00:00Z`) : v);
  const compact = new Intl.NumberFormat(loc, { notation: 'compact', maximumFractionDigits: 1 });
  return {
    num: (v: number) => n0.format(v),
    num1: (v: number) => n1.format(v),
    pct: (v: number) => pct.format(v),
    money: (v: number, cur = 'EUR') => new Intl.NumberFormat(loc, { style: 'currency', currency: cur, maximumFractionDigits: 0 }).format(v),
    compactMoney: (v: number, cur = 'EUR') => new Intl.NumberFormat(loc, { style: 'currency', currency: cur, notation: 'compact', maximumFractionDigits: 1 }).format(v),
    compact: (v: number) => compact.format(v),
    date: (v: string | Date | null | undefined) => (v ? d.format(toDate(v)) : '—'),
    dateShort: (v: string | Date) => dShort.format(toDate(v)),
    month: (v: string | Date) => month.format(toDate(v)),
  };
}
