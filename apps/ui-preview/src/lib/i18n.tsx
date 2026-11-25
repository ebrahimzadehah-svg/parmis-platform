import { useMemo } from 'react';
import { en, type Dict } from '@/i18n/en';
import { fa } from '@/i18n/fa';
import { makeFmt } from './format';
import { usePrefs, type Lang } from './prefs';

export const DICTS: Record<Lang, Dict> = { fa, en };

/** Bilingual synthetic data value (names of projects, people, modules…). UI chrome lives in the dictionaries. */
export interface L {
  fa: string;
  en: string;
}

export function useT() {
  const { lang } = usePrefs();
  return useMemo(() => {
    const fmt = makeFmt(lang);
    const l = (v: L) => v[lang];
    return { t: DICTS[lang], lang, fmt, l };
  }, [lang]);
}
