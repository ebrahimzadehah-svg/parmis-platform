import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CircleCheck } from 'lucide-react';
import { DEFAULT_PINNED, type ModuleId } from '@/data/core';
import { usePrefs, type PageId } from '@/lib/prefs';

/* State shared by all three shells: command palette, project context, company, pinned modules,
   shortcuts help, and a small toast for simulated actions. */

interface ShellApi {
  paletteOpen: boolean;
  setPaletteOpen: (v: boolean) => void;
  helpOpen: boolean;
  setHelpOpen: (v: boolean) => void;
  /** global search (records and documents), distinct from the command palette and from Ask PAX */
  searchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  projectId: string | null;
  setProjectId: (id: string | null) => void;
  companyId: string;
  setCompanyId: (id: string) => void;
  pinned: ModuleId[];
  togglePin: (id: ModuleId) => void;
  activeModule: ModuleId | null;
  toast: (msg: string) => void;
}

const Ctx = createContext<ShellApi | null>(null);

/** Which module a preview page belongs to (drives contextual navigation). */
export const PAGE_MODULE: Record<PageId, ModuleId | null> = {
  dashboard: null, launcher: null, project: null, finance: 'finance', pc: 'project-controls', record: 'contracts', roles: null,
};

const GO_KEYS: Record<string, PageId> = { d: 'dashboard', m: 'launcher', p: 'project', f: 'finance', c: 'pc', s: 'record', r: 'roles' };

export function ShellProvider({ children }: { children: ReactNode }) {
  const prefs = usePrefs();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [companyId, setCompanyId] = useState('co-a');
  const [pinned, setPinned] = useState<ModuleId[]>(() => {
    try {
      return (JSON.parse(localStorage.getItem('pax-ui-preview:pinned') ?? 'null') as ModuleId[] | null) ?? DEFAULT_PINNED;
    } catch {
      return DEFAULT_PINNED;
    }
  });
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const timer = useRef<number>(0);
  const pendingG = useRef<number>(0);

  const togglePin = useCallback((id: ModuleId) => {
    setPinned((p) => {
      const next = p.includes(id) ? p.filter((x) => x !== id) : [...p, id];
      localStorage.setItem('pax-ui-preview:pinned', JSON.stringify(next));
      return next;
    });
  }, []);

  const toast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  const { go, toggleCollapsed } = prefs;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((v) => !v);
        return;
      }
      if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === '[') { toggleCollapsed(); return; }
      if (e.key === '?') { setHelpOpen(true); return; }
      if (e.key === '/') { e.preventDefault(); setSearchOpen(true); return; }
      const now = Date.now();
      if (e.key.toLowerCase() === 'g') { pendingG.current = now; return; }
      if (now - pendingG.current < 900 && GO_KEYS[e.key.toLowerCase()]) {
        pendingG.current = 0;
        go(GO_KEYS[e.key.toLowerCase()]);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, toggleCollapsed]);

  const api = useMemo<ShellApi>(
    () => ({
      paletteOpen, setPaletteOpen, helpOpen, setHelpOpen, searchOpen, setSearchOpen, projectId, setProjectId, companyId, setCompanyId, pinned, togglePin,
      activeModule: PAGE_MODULE[prefs.page], toast,
    }),
    [paletteOpen, helpOpen, searchOpen, projectId, companyId, pinned, togglePin, prefs.page, toast],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      {toastMsg && (
        <div role="status" aria-live="polite" className="fixed bottom-4 start-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-md bg-[#18181b] px-3 py-2 text-sm text-white shadow-float animate-in rtl:translate-x-1/2 dark:bg-[#27272a]">
          <CircleCheck className="size-4 text-[#4ade80]" />
          {toastMsg}
        </div>
      )}
    </Ctx.Provider>
  );
}

export function useShell(): ShellApi {
  const v = useContext(Ctx);
  if (!v) throw new Error('useShell outside ShellProvider');
  return v;
}
