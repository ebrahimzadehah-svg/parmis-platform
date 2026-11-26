import type { FilterRule } from './logic';

/* Saved views and per-user table preferences behind a pluggable adapter.
   Default: localStorage. A server-backed adapter (Phase 3: user profile) implements the same four methods. */

export interface SortRule {
  id: string;
  desc: boolean;
}

export interface SavedView {
  id: string;
  /** user-given name (custom views) */
  name?: string;
  /** key of a built-in view; its label comes from the consumer's `viewLabel` */
  builtIn?: string;
  filters: FilterRule[];
  /** group option id, or 'none' */
  group: string;
  sorting?: SortRule[];
}

export interface TablePrefs {
  /** column id → visible */
  visibility?: Record<string, boolean>;
  /** column id → width in px */
  sizing?: Record<string, number>;
  pageSize?: number;
}

export interface TableStateAdapter {
  loadViews(): SavedView[];
  saveViews(views: SavedView[]): void;
  loadPrefs(): TablePrefs;
  savePrefs(prefs: TablePrefs): void;
}

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function isRule(x: unknown): x is FilterRule {
  const r = x as FilterRule;
  return !!r && typeof r === 'object' && typeof r.id === 'string' && typeof r.field === 'string' && typeof r.op === 'string' && typeof r.value === 'string';
}

function isView(x: unknown): x is SavedView {
  const v = x as SavedView;
  return !!v && typeof v === 'object' && typeof v.id === 'string' && Array.isArray(v.filters) && v.filters.every(isRule);
}

function cleanPrefs(x: unknown): TablePrefs {
  if (!x || typeof x !== 'object') return {};
  const p = x as TablePrefs;
  const out: TablePrefs = {};
  if (p.visibility && typeof p.visibility === 'object') {
    out.visibility = Object.fromEntries(Object.entries(p.visibility).filter(([, v]) => typeof v === 'boolean'));
  }
  if (p.sizing && typeof p.sizing === 'object') {
    out.sizing = Object.fromEntries(Object.entries(p.sizing).filter(([, v]) => typeof v === 'number' && v > 0));
  }
  if (typeof p.pageSize === 'number' && p.pageSize > 0) out.pageSize = p.pageSize;
  return out;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Views under `${key}-views`, preferences under `${key}-prefs`. Corrupt or foreign data is ignored, never thrown. */
export function createStorageAdapter(key: string, storage: StorageLike | null = defaultStorage()): TableStateAdapter {
  const read = (k: string): unknown => {
    try {
      const raw = storage?.getItem(k);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const write = (k: string, v: unknown) => {
    try {
      storage?.setItem(k, JSON.stringify(v));
    } catch {
      /* quota or privacy mode: preferences are best-effort */
    }
  };
  return {
    loadViews: () => {
      const v = read(`${key}-views`);
      return Array.isArray(v) ? v.filter(isView).map((x) => ({ ...x, group: typeof x.group === 'string' ? x.group : 'none' })) : [];
    },
    saveViews: (views) => write(`${key}-views`, views),
    loadPrefs: () => cleanPrefs(read(`${key}-prefs`)),
    savePrefs: (prefs) => write(`${key}-prefs`, cleanPrefs(prefs)),
  };
}

/** In-memory adapter (tests, server-rendered previews, or when persistence is not wanted). */
export function createMemoryAdapter(initial: { views?: SavedView[]; prefs?: TablePrefs } = {}): TableStateAdapter {
  let views = initial.views ?? [];
  let prefs = initial.prefs ?? {};
  return {
    loadViews: () => views.map((v) => ({ ...v, filters: v.filters.map((f) => ({ ...f })) })),
    saveViews: (v) => { views = v.map((x) => ({ ...x })); },
    loadPrefs: () => ({ ...prefs }),
    savePrefs: (p) => { prefs = cleanPrefs(p); },
  };
}
