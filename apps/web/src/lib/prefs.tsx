/* Display preferences of this browser (language, theme, density, sidebar). Density defaults to compact (ADR-033, design B). Kept in localStorage; the user's language in the
   profile (idn_users.locale) is the default on first sign-in. Theme (ADR-081): dark is PAX's own face and the default on a computer; a phone (touch screen)
   follows the device's day and night setting, for work outdoors in sunlight; a choice the person made themself is kept (themeSet). */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'fa' | 'en' | 'fr';
export type ThemePref = 'light' | 'dark' | 'system';
export const LANGS: readonly Lang[] = ['fa', 'en', 'fr'];

export type Density = 'compact' | 'comfortable';
export interface Prefs { lang: Lang; theme: ThemePref; collapsed: boolean; density: Density; themeSet?: boolean }
const KEY = 'pax.web.prefs';
/** the theme of a person who has not chosen one: system on a touch screen (a phone on site), dark elsewhere */
export const defaultTheme = (coarse: boolean): ThemePref => (coarse ? 'system' : 'dark');
const coarsePointer = () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const DEFAULTS: Prefs = { lang: 'fa', theme: 'dark', collapsed: false, density: 'compact' };

/* The website's Sign in link passes its language (/app/?lang=en): it wins over the stored choice and is then stored */
export function loadPrefs(storage: Pick<Storage, 'getItem'> | null, search = '', coarse = coarsePointer()): Prefs {
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? '{}') as Partial<Prefs>;
    const fromLink = new URLSearchParams(search).get('lang');
    return {
      lang: LANGS.includes(fromLink as Lang) ? (fromLink as Lang) : LANGS.includes(s.lang as Lang) ? (s.lang as Lang) : DEFAULTS.lang,
      ...(s.themeSet === true && (s.theme === 'light' || s.theme === 'dark' || s.theme === 'system') ? { theme: s.theme, themeSet: true } : { theme: defaultTheme(coarse) }),
      collapsed: s.collapsed === true,
      density: s.density === 'comfortable' ? 'comfortable' : 'compact',
    };
  } catch { return { ...DEFAULTS, theme: defaultTheme(coarse) }; }
}

interface PrefsApi extends Prefs { set: (p: Partial<Prefs>) => void; dir: 'rtl' | 'ltr'; dark: boolean }
const Ctx = createContext<PrefsApi | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(() => loadPrefs(typeof localStorage === 'undefined' ? null : localStorage, typeof location === 'undefined' ? '' : location.search));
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
    el.dataset.density = prefs.density;
  }, [prefs, dark]);
  /* choosing a theme marks it as the person's own; it is then kept over the default */
  const set = useCallback((p: Partial<Prefs>) => setPrefs((x) => ({ ...x, ...p, ...(p.theme ? { themeSet: true } : {}) })), []);
  const value = useMemo(() => ({ ...prefs, set, dir: prefs.lang === 'fa' ? 'rtl' as const : 'ltr' as const, dark }), [prefs, set, dark]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePrefs outside PrefsProvider');
  return v;
}
