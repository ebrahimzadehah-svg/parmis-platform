import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

/* Preview preferences: option, page (in the URL hash, so links are shareable) and the display
   choices (in localStorage). Defaults per brief: A, dashboard, fa, light, Emerald, comfortable. */

export const OPTIONS = ['A', 'B', 'C'] as const;
export const PAGES = ['dashboard', 'launcher', 'project', 'finance', 'pc', 'record', 'roles'] as const;
export type OptionId = (typeof OPTIONS)[number];
export type PageId = (typeof PAGES)[number];
export type Lang = 'fa' | 'en';
export type Theme = 'light' | 'dark';
export type Accent = 'emerald' | 'sky';
export type Density = 'compact' | 'comfortable';

export interface Prefs {
  option: OptionId;
  page: PageId;
  /** optional third hash segment, e.g. #/C/project/schedule */
  sub: string;
  lang: Lang;
  theme: Theme;
  accent: Accent;
  density: Density;
  collapsed: Record<OptionId, boolean>;
  toolbarOpen: boolean;
}

const STORE_KEY = 'pax-ui-preview:v1';

const DEFAULTS: Prefs = {
  option: 'A',
  page: 'dashboard',
  sub: '',
  lang: 'fa',
  theme: 'light',
  accent: 'emerald',
  density: 'comfortable',
  collapsed: { A: false, B: false, C: false },
  toolbarOpen: true,
};

function parseHash(hash: string): Partial<Pick<Prefs, 'option' | 'page' | 'sub'>> {
  const [o, p, s] = hash.replace(/^#\/?/, '').split('/');
  const out: Partial<Pick<Prefs, 'option' | 'page' | 'sub'>> = {};
  if (o && (OPTIONS as readonly string[]).includes(o)) out.option = o as OptionId;
  if (p && (PAGES as readonly string[]).includes(p)) out.page = p as PageId;
  out.sub = s ?? '';
  return out;
}

function load(): Prefs {
  let stored: Partial<Prefs> = {};
  try {
    stored = JSON.parse(localStorage.getItem(STORE_KEY) ?? '{}') as Partial<Prefs>;
  } catch {
    stored = {};
  }
  const fromHash = typeof location !== 'undefined' ? parseHash(location.hash) : {};
  return { ...DEFAULTS, ...stored, collapsed: { ...DEFAULTS.collapsed, ...stored.collapsed }, ...fromHash };
}

interface PrefsApi extends Prefs {
  set: (patch: Partial<Prefs>) => void;
  go: (page: PageId, sub?: string, option?: OptionId) => void;
  toggleCollapsed: () => void;
  dir: 'rtl' | 'ltr';
}

const Ctx = createContext<PrefsApi | null>(null);

export function PrefsProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefs] = useState<Prefs>(load);

  useEffect(() => {
    const onHash = () => setPrefs((p) => ({ ...p, ...parseHash(location.hash) }));
    window.addEventListener('hashchange', onHash);
    window.addEventListener('popstate', onHash);
    return () => {
      window.removeEventListener('hashchange', onHash);
      window.removeEventListener('popstate', onHash);
    };
  }, []);

  useEffect(() => {
    const { option, page, sub, ...rest } = prefs;
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...rest, option, page }));
    const want = `#/${option}/${page}${sub ? `/${sub}` : ''}`;
    if (location.hash !== want) history.replaceState(null, '', want);
    const el = document.documentElement;
    el.lang = prefs.lang;
    el.dir = prefs.lang === 'fa' ? 'rtl' : 'ltr';
    el.dataset.theme = prefs.theme;
    el.dataset.accent = prefs.accent;
    el.dataset.density = prefs.density;
    el.dataset.option = option;
  }, [prefs]);

  const set = useCallback((patch: Partial<Prefs>) => setPrefs((p) => ({ ...p, ...patch })), []);
  const go = useCallback(
    (page: PageId, sub = '', option?: OptionId) =>
      setPrefs((p) => {
        const next = { ...p, page, sub, option: option ?? p.option };
        history.pushState(null, '', `#/${next.option}/${page}${sub ? `/${sub}` : ''}`);
        return next;
      }),
    [],
  );
  const toggleCollapsed = useCallback(
    () => setPrefs((p) => ({ ...p, collapsed: { ...p.collapsed, [p.option]: !p.collapsed[p.option] } })),
    [],
  );

  const api = useMemo<PrefsApi>(
    () => ({ ...prefs, set, go, toggleCollapsed, dir: prefs.lang === 'fa' ? 'rtl' : 'ltr' }),
    [prefs, set, go, toggleCollapsed],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function usePrefs(): PrefsApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('usePrefs outside PrefsProvider');
  return v;
}
