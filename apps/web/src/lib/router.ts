/* Hash router (#/path?query): the app is static files under /app/, so the server never sees the route; tokens in links
   (#/reset-password?token=...) therefore never reach a server log. */
import { useEffect, useState } from 'react';

export interface Route { path: string; segments: string[]; query: URLSearchParams }

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '');
  const [p = '', q = ''] = raw.split('?', 2) as [string?, string?];
  const segments = p.split('/').filter(Boolean).map((s) => { try { return decodeURIComponent(s); } catch { return s; } });
  return { path: `/${segments.join('/')}`, segments, query: new URLSearchParams(q) };
}

export function href(path: string, query?: Record<string, string | undefined>): string {
  const q = query ? new URLSearchParams(Object.entries(query).filter((e): e is [string, string] => e[1] !== undefined)).toString() : '';
  return `#${path}${q ? `?${q}` : ''}`;
}

export function navigate(path: string, query?: Record<string, string | undefined>, opts: { replace?: boolean } = {}): void {
  const h = href(path, query);
  if (opts.replace) { history.replaceState(null, '', h); window.dispatchEvent(new HashChangeEvent('hashchange')); }
  else location.hash = h;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(location.hash));
  useEffect(() => {
    const on = () => setRoute(parseHash(location.hash));
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

/* Routes reachable without a session */
export const PUBLIC_PATHS = new Set(['/sign-in', '/forgot-password', '/reset-password', '/accept-invitation']);
