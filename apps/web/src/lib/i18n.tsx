/* Translations: one dictionary per language (src/i18n), the same shape (test/i18n.test.ts). Interpolation with {name}. */
import { useMemo } from 'react';
import { en, type Dict } from '@/i18n/en';
import { fa } from '@/i18n/fa';
import { fr } from '@/i18n/fr';
import { makeFmt } from './format';
export { sepOf } from './format';
import { usePrefs, type Lang } from './prefs';

export const DICTS: Record<Lang, Dict> = { fa, en, fr };
export const LANG_NAMES: Record<Lang, string> = { fa: 'فارسی', en: 'English', fr: 'Français' };

export function fill(s: string, vars: Record<string, string | number>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

export function useT() {
  const { lang } = usePrefs();
  return useMemo(() => ({ t: DICTS[lang], lang, fmt: makeFmt(lang), fill }), [lang]);
}
