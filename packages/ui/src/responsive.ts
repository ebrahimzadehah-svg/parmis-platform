import { useCallback, useSyncExternalStore } from 'react';
import { BREAKPOINTS } from './tokens';

/* Responsive layout of the application UI (DESIGN.md §10), derived from the BREAKPOINTS tokens:
     mobile   < 768        off-canvas sidebar drawer, compact top bar, table rows as cards, full-screen record sheet
     tablet   768–1023     icon rail (expandable), tables scroll horizontally with the first column pinned
     desktop  ≥ 1024       sidebar per user preference, side sheets */

export type Layout = 'mobile' | 'tablet' | 'desktop';

export const MEDIA = {
  mobile: `(max-width: ${BREAKPOINTS.md - 0.02}px)`,
  tablet: `(min-width: ${BREAKPOINTS.md}px) and (max-width: ${BREAKPOINTS.lg - 0.02}px)`,
  desktop: `(min-width: ${BREAKPOINTS.lg}px)`,
} as const;

export function layoutForWidth(width: number): Layout {
  if (width < BREAKPOINTS.md) return 'mobile';
  if (width < BREAKPOINTS.lg) return 'tablet';
  return 'desktop';
}

/** `matchMedia` as a React hook (SSR- and test-safe: `fallback` when there is no window). */
export function useMediaQuery(query: string, fallback = false): boolean {
  const subscribe = useCallback(
    (cb: () => void) => {
      if (typeof window === 'undefined' || !window.matchMedia) return () => undefined;
      const mql = window.matchMedia(query);
      mql.addEventListener('change', cb);
      return () => mql.removeEventListener('change', cb);
    },
    [query],
  );
  const get = () => (typeof window === 'undefined' || !window.matchMedia ? fallback : window.matchMedia(query).matches);
  return useSyncExternalStore(subscribe, get, () => fallback);
}

/** Current layout class: mobile, tablet or desktop. */
export function useLayout(): Layout {
  const mobile = useMediaQuery(MEDIA.mobile);
  const tablet = useMediaQuery(MEDIA.tablet);
  return mobile ? 'mobile' : tablet ? 'tablet' : 'desktop';
}
