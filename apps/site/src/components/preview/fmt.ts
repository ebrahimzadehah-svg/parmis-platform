/* Number, money and date formatting for the synthetic product previews (DESIGN.md §8): Persian digits and the
   Solar Hijri calendar in Persian, French grouping in French, en-GB in English. Amounts are fictional EUR. */
import type { Lang } from '../../content/types';

const LOCALE: Record<Lang, string> = { fa: 'fa-IR', en: 'en-GB', fr: 'fr-FR' };

/** 18400 → "€18,400" (en) · "18 400 €" (fr) · "۱۸٬۴۰۰ €" (fa) */
export function money(n: number, lang: Lang, digits = 0) {
  const v = new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
  return lang === 'en' ? `€${v}` : `${v} €`;
}
/** 4820000 → "€4.82M" · "4,82 M€" · "۴٫۸۲ میلیون €" */
export function moneyM(n: number, lang: Lang) {
  const v = new Intl.NumberFormat(LOCALE[lang], { maximumFractionDigits: 2 }).format(n / 1e6);
  return lang === 'en' ? `€${v}M` : lang === 'fr' ? `${v} M€` : `${v} میلیون €`;
}
export function num(n: number, lang: Lang, digits = 0) {
  return new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);
}
export function pct(n: number, lang: Lang, digits = 1) {
  const v = num(n, lang, digits);
  return lang === 'fa' ? `${v}٪` : lang === 'fr' ? `${v} %` : `${v}%`;
}
/** "2026-11-26" → "26 Nov" · "26 nov." · "۵ آذر" (Solar Hijri) */
export function day(iso: string, lang: Lang) {
  const d = new Date(`${iso}T12:00:00Z`);
  const loc = lang === 'fa' ? 'fa-IR-u-ca-persian' : LOCALE[lang];
  return new Intl.DateTimeFormat(loc, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d);
}
/** pick a string by language */
export const L = <V,>(lang: Lang, v: Record<Lang, V>) => v[lang];
