/* Display preferences of this browser (language, theme, sidebar). Kept in localStorage; the user's language in the
   profile (idn_users.locale) is the default on first sign-in. */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'fa' | 'en' | 'fr';
export type ThemePref = 'light' | 'dark' | 'system';
export const LANGS: readonly Lang[] = ['fa', 'en', 'fr'];

export interface Prefs { lang: Lang; theme: ThemePref; collapsed: boolean }
const KEY = 'pax.web.prefs';
const DEFAULTS: Prefs = { lang: 'fa', theme: 'light', collapsed: false };

export function loadPrefs(storage: Pick<Storage, 'getItem'> | null): Prefs {
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? '{}') as Partial<Prefs>;
    return {
      lang: LANGS.includes(s.lang as Lang) ? (s.lang as Lang) : DEFAULTS.lang,
      theme: s.theme === 'dark' || s.theme === 'system' ? s.theme : 'light',
      collapsed: s.collapsed === true,
    };
  } catch { return DEFAULTS; }
}

interface PrefsApi extends Prefs { set: (p: Partial<Prefs>) => void; dir: 'rtl' | 'ltr'; dark: boolean }
const Ctx = createContext<PrefsApi | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(typeof localStorage === 'undefined' ? null : localStorage));
  const [systemDark, setSystemDark] = useState(() => matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const m = matchMedia('(prefers-color-scheme: dark)');
    const on = () => setSystemDark(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  const dark = prefs.theme === 'dark' || (prefs.theme === 'system' && systemDark);
  useEffect(() => {
    localStorage.setItem(KEY, JSON.stringify(prefs));
    const el = document.documentElement;
    el.lang = prefs.lang;
    el.dir = prefs.lang === 'fa' ? 'rtl' : 'ltr';
    el.dataset.theme = dark ? 'dark' : 'light';
  }, [prefs, dark]);
  const set = useCallback((p: Partial<Prefs>) => setPrefs((x) => ({ ...x, ...p })), []);
  const value = useMemo(() => ({ ...prefs, set, dir: prefs.lang === 'fa' ? 'rtl' as const : 'ltr' as const, dark }), [prefs, set, dark]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePrefs outside PrefsProvider');
  return v;
}
