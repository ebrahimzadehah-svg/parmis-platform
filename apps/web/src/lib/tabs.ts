/* Open pages as tabs inside PAX (ADR-082, the owner: "like the tabs of a browser: the pages I opened stay at the top,
   so I can look at one thing in two places and move between them without going back and forth"). A tab is an address
   (the hash route) with the title of its page. Moving inside the app changes the address of the active tab; Ctrl or
   Cmd + click, or the middle button, on an entry of the side menu opens it in a new tab; + opens My day in a new tab.
   Kept in this browser (localStorage), per person; at most MAX tabs, the oldest inactive one goes first. Each tab
   remembers where its page was scrolled to. Pure state here (tested); the strip is in the shell. */
import { useSyncExternalStore } from 'react';

export interface AppTab { id: string; hash: string; title: string; scroll?: number }
export interface TabsState { tabs: AppTab[]; active: string }
export const MAX_TABS = 12;
const KEY = 'pax.web.tabs';

let seq = 0;
const newId = () => `t${Date.now().toString(36)}${(seq++).toString(36)}`;
const normal = (hash: string) => (hash.startsWith('#') ? hash : `#${hash || '/'}`) || '#/';

/* ---------------------------------------------------------------- pure transitions (tested) */

/** the address moved inside the active tab (or the app opened on an address) */
export function follow(s: TabsState, hash: string): TabsState {
  const h = normal(hash);
  if (!s.tabs.length) { const id = newId(); return { tabs: [{ id, hash: h, title: '' }], active: id }; }
  return { ...s, tabs: s.tabs.map((t) => (t.id === s.active && t.hash !== h ? { ...t, hash: h } : t)) };
}
/** a new tab at an address; it becomes active unless opened in the background */
export function open(s: TabsState, hash: string, opts: { background?: boolean; title?: string } = {}): TabsState {
  const id = newId();
  let tabs = [...s.tabs];
  const at = Math.max(0, tabs.findIndex((t) => t.id === s.active)) + 1;
  tabs.splice(at, 0, { id, hash: normal(hash), title: opts.title ?? '' });
  while (tabs.length > MAX_TABS) { const drop = tabs.find((t) => t.id !== s.active && t.id !== id); if (!drop) break; tabs = tabs.filter((t) => t !== drop); }
  return { tabs, active: opts.background ? s.active : id };
}
/** closing a tab activates its right neighbour (or the left one); the last tab is never closed */
export function close(s: TabsState, id: string): TabsState {
  if (s.tabs.length <= 1) return s;
  const i = s.tabs.findIndex((t) => t.id === id);
  if (i < 0) return s;
  const tabs = s.tabs.filter((t) => t.id !== id);
  const active = s.active === id ? (tabs[i] ?? tabs[i - 1])!.id : s.active;
  return { tabs, active };
}
export const closeOthers = (s: TabsState, id: string): TabsState => ({ tabs: s.tabs.filter((t) => t.id === id), active: id });
export const activate = (s: TabsState, id: string): TabsState => (s.tabs.some((t) => t.id === id) ? { ...s, active: id } : s);
export const titled = (s: TabsState, title: string): TabsState => ({ ...s, tabs: s.tabs.map((t) => (t.id === s.active && t.title !== title ? { ...t, title } : t)) });
export const scrolled = (s: TabsState, id: string, scroll: number): TabsState => ({ ...s, tabs: s.tabs.map((t) => (t.id === id ? { ...t, scroll } : t)) });
export const activeTab = (s: TabsState) => s.tabs.find((t) => t.id === s.active) ?? s.tabs[0];

/* ---------------------------------------------------------------- the store of this browser */

function load(): TabsState {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as TabsState | null;
    if (v && Array.isArray(v.tabs) && v.tabs.length && v.tabs.every((t) => typeof t.id === 'string' && typeof t.hash === 'string')) {
      return { tabs: v.tabs.slice(0, MAX_TABS).map((t) => ({ id: t.id, hash: t.hash, title: String(t.title ?? ''), scroll: typeof t.scroll === 'number' ? t.scroll : undefined })), active: v.tabs.some((t) => t.id === v.active) ? v.active : v.tabs[0]!.id };
    }
  } catch { /* a damaged entry starts afresh */ }
  return { tabs: [], active: '' };
}

let state: TabsState = typeof localStorage === 'undefined' ? { tabs: [], active: '' } : load();
const listeners = new Set<() => void>();
function set(next: TabsState) {
  if (next === state) return;
  state = next;
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full or off: tabs live for this visit */ }
  listeners.forEach((l) => l());
}
/** where to put the page's scroll once the switched-to page has drawn */
let pendingScroll: number | null = null;
/** read where the page should be scrolled; cleared only once it got there (an effect may run twice) */
export const pendingScrollOf = () => pendingScroll;
export const clearPendingScroll = (v: number) => { if (pendingScroll === v) pendingScroll = null; };

export const tabsStore = {
  get: () => state,
  subscribe: (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; },
  follow: (hash: string) => set(follow(state, hash)),
  title: (title: string) => set(titled(state, title)),
  /** switch to a tab: remember where the current page was scrolled to, go to the tab's address, restore its scroll */
  switchTo: (id: string, currentScroll: number) => {
    const target = state.tabs.find((t) => t.id === id);
    if (!target || id === state.active) return;
    set(activate(scrolled(state, state.active, currentScroll), id));
    pendingScroll = target.scroll ?? 0;
    if (location.hash !== target.hash) location.hash = target.hash;
  },
  open: (hash: string, opts: { background?: boolean } = {}, currentScroll = 0) => {
    const next = open(scrolled(state, state.active, currentScroll), hash, opts);
    set(next);
    if (!opts.background) { pendingScroll = 0; location.hash = activeTab(next)!.hash; }
  },
  close: (id: string) => {
    const wasActive = id === state.active;
    const next = close(state, id);
    set(next);
    if (wasActive) { const t = activeTab(next)!; pendingScroll = t.scroll ?? 0; if (location.hash !== t.hash) location.hash = t.hash; }
  },
  closeOthers: (id: string) => { const t = state.tabs.find((x) => x.id === id); set(closeOthers(state, id)); if (t && location.hash !== t.hash) location.hash = t.hash; },
};

export function useTabs(): TabsState {
  return useSyncExternalStore(tabsStore.subscribe, tabsStore.get, tabsStore.get);
}

/** a click that asks for a new tab, as in a browser: Ctrl or Cmd + click, or the middle button */
export const wantsNewTab = (e: { metaKey: boolean; ctrlKey: boolean; button: number }) => e.metaKey || e.ctrlKey || e.button === 1;

/* the address moves inside the active tab */
if (typeof window !== 'undefined') {
  window.addEventListener('hashchange', () => tabsStore.follow(location.hash));
  tabsStore.follow(location.hash);
}
