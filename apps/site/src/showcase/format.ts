/* Number formats shared by the server render and the client engine, so a counted value ends exactly on the
   string the server would have rendered (Persian digits in fa, French grouping in fr; DESIGN.md §8). */
import type { Lang } from '../content/types';
import { money, num, pct } from '../components/preview/fmt';
import type { Fmt } from './script';

const LOCALE: Record<Lang, string> = { fa: 'fa-IR', en: 'en-GB', fr: 'fr-FR' };

/** 630.8 → "€630.8k" · "630,8 k€" · "۶۳۰٫۸ هزار €" */
export function moneyK(n: number, lang: Lang) {
  const v = new Intl.NumberFormat(LOCALE[lang], { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);
  return lang === 'en' ? `€${v}k` : lang === 'fr' ? `${v} k€` : `${v} هزار €`;
}

export function format(n: number, fmt: Fmt, lang: Lang) {
  if (fmt === 'money') return money(Math.round(n / 100) * 100, lang);
  if (fmt === 'moneyK') return moneyK(n, lang);
  if (fmt === 'pct') return pct(Math.round(n), lang, 0);
  return num(Math.round(n), lang);
}
