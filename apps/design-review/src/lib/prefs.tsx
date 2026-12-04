/* Review preferences: alternative, language, theme, density, screen. Kept in the URL hash (#/a/schedule) so a link
   names exactly what is shown, and in localStorage for language, theme and density. */
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DirectionProvider } from '@radix-ui/react-direction';

export type Alt = 'a' | 'b';
export type Lang = 'fa' | 'en' | 'fr';
export type Theme = 'light' | 'dark';
export type Density = 'comfortable' | 'compact';
export const SCREENS = [
  'owner', 'companies', 'home', 'launcher', 'project', 'schedule', 'grid', 'record', 'approvals', 'hazop', 'roles', 'ask', 'module', 'headings',
] as const;
export type Screen = (typeof SCREENS)[number];

interface Prefs {
  alt: Alt; lang: Lang; theme: Theme; density: Density; screen: Screen; sub: string | null;
  set: (p: Partial<Omit<Prefs, 'set' | 'go'>>) => void;
  go: (screen: Screen, sub?: string | null) => void;
}

const Ctx = createContext<Prefs | null>(null);
const KEY = 'pax.design-review.v1';

function parseHash(): { alt: Alt; screen: Screen; sub: string | null } {
  const [, alt, screen, sub] = window.location.hash.split('/');
  return {
    alt: alt === 'b' ? 'b' : 'a',
    screen: (SCREENS as readonly string[]).includes(screen ?? '') ? (screen as Screen) : 'home',
    sub: sub ?? null,
  };
}

export function PrefsProvider({ children }: { children: ReactNode }) {
  const stored = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } })();
  const [state, setState] = useState(() => ({
    ...parseHash(),
    lang: (stored.lang ?? 'fa') as Lang, theme: (stored.theme ?? 'dark') as Theme,
    density: (stored.density ?? null) as Density | null,
  }));
  useEffect(() => {
    const h = () => setState((s) => ({ ...s, ...parseHash() }));
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  /* alternative B is compact by default, A comfortable, unless the reviewer chose */
  const density: Density = state.density ?? (state.alt === 'b' ? 'compact' : 'comfortable');
  useEffect(() => {
    const el = document.documentElement;
    el.lang = state.lang; el.dir = state.lang === 'fa' ? 'rtl' : 'ltr';
    el.dataset.alt = state.alt; el.dataset.theme = state.theme; el.dataset.density = density;
    localStorage.setItem(KEY, JSON.stringify({ lang: state.lang, theme: state.theme, density: state.density }));
  }, [state, density]);
  const value = useMemo<Prefs>(() => ({
    ...state, density,
    set: (p) => {
      if (p.alt || p.screen || p.sub !== undefined) {
        const alt = p.alt ?? state.alt; const screen = p.screen ?? state.screen; const sub = p.sub === undefined ? state.sub : p.sub;
        window.location.hash = `/${alt}/${screen}${sub ? `/${sub}` : ''}`;
      }
      setState((s) => ({ ...s, ...p }));
    },
    go: (screen, sub = null) => { window.location.hash = `/${state.alt}/${screen}${sub ? `/${sub}` : ''}`; window.scrollTo(0, 0); },
  }), [state, density]);
  return <Ctx.Provider value={value}><DirectionProvider dir={state.lang === 'fa' ? 'rtl' : 'ltr'}>{children}</DirectionProvider></Ctx.Provider>;
}

export function usePrefs(): Prefs {
  const v = useContext(Ctx);
  if (!v) throw new Error('PrefsProvider missing');
  return v;
}
