import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Menu } from 'lucide-react';
import { cn } from '../cn';
import { useLayout, type Layout } from '../responsive';
import { Button } from '../components/button';
import { Drawer } from '../components/sheets';

/* Responsive application shell (DESIGN.md §5, §10).
     desktop ≥ 1024   sidebar in the flow, expanded or icon rail per the user's preference
     tablet 768–1023  icon rail by default; expanding overlays the content (no reflow), Esc or a click outside closes
     mobile < 768     no sidebar in the flow: off-canvas drawer from the inline-start, opened by the top bar's menu button
   The sidebar content is the same component in every layout (`sidebar` render prop). */

export interface ShellLayoutApi {
  layout: Layout;
  /** effective rail state of the sidebar in the current layout */
  collapsed: boolean;
  drawerOpen: boolean;
  openDrawer: () => void;
  closeDrawer: () => void;
  /** collapse / expand on desktop and tablet, open / close the drawer on mobile */
  toggleSidebar: () => void;
  /** call after navigating from the sidebar: closes the drawer or the expanded tablet overlay */
  afterNavigate: () => void;
}

const noop = () => undefined;
const ShellLayoutCtx = createContext<ShellLayoutApi>({
  layout: 'desktop', collapsed: false, drawerOpen: false, openDrawer: noop, closeDrawer: noop, toggleSidebar: noop, afterNavigate: noop,
});

export function useShellLayout(): ShellLayoutApi {
  return useContext(ShellLayoutCtx);
}

export interface SidebarRenderState {
  collapsed: boolean;
  layout: Layout;
  inDrawer: boolean;
}

export function AppShell({
  sidebar, children, collapsed, onToggleCollapsed, navLabel, mainLabel, className, end,
}: {
  sidebar: (state: SidebarRenderState) => ReactNode;
  children: ReactNode;
  /** desktop preference (persisted by the app) */
  collapsed: boolean;
  onToggleCollapsed: () => void;
  navLabel: string;
  mainLabel?: string;
  className?: string;
  /** inline-end companion (e.g. the Ask PAX panel): in the flow on desktop; it presents itself as a sheet below 1024 */
  end?: ReactNode;
}) {
  const layout = useLayout();
  const [railOpen, setRailOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (layout !== 'mobile') setDrawerOpen(false);
    if (layout !== 'tablet') setRailOpen(false);
  }, [layout]);

  useEffect(() => {
    if (!railOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setRailOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [railOpen]);

  const effective = layout === 'desktop' ? collapsed : layout === 'tablet' ? !railOpen : false;
  const toggleSidebar = useCallback(() => {
    if (layout === 'desktop') onToggleCollapsed();
    else if (layout === 'tablet') setRailOpen((v) => !v);
    else setDrawerOpen((v) => !v);
  }, [layout, onToggleCollapsed]);

  const api = useMemo<ShellLayoutApi>(() => ({
    layout,
    collapsed: effective,
    drawerOpen,
    openDrawer: () => setDrawerOpen(true),
    closeDrawer: () => setDrawerOpen(false),
    toggleSidebar,
    afterNavigate: () => { setDrawerOpen(false); setRailOpen(false); },
  }), [layout, effective, drawerOpen, toggleSidebar]);

  return (
    <ShellLayoutCtx.Provider value={api}>
      <div className={cn('flex h-full bg-canvas', className)}>
        {layout === 'desktop' && sidebar({ collapsed: effective, layout, inDrawer: false })}
        {layout === 'tablet' && (
          <div className="relative h-full w-[52px] shrink-0">
            <div className={cn('absolute inset-y-0 start-0 z-40 flex h-full', railOpen && 'shadow-float')}>{sidebar({ collapsed: effective, layout, inDrawer: false })}</div>
            {railOpen && <div aria-hidden className="fixed inset-0 z-30" onClick={() => setRailOpen(false)} />}
          </div>
        )}
        {layout === 'mobile' && (
          <Drawer open={drawerOpen} onOpenChange={setDrawerOpen} title={navLabel}>
            {sidebar({ collapsed: false, layout, inDrawer: true })}
          </Drawer>
        )}
        <main className="flex min-w-0 flex-1 flex-col" aria-label={mainLabel}>{children}</main>
        {end}
      </div>
    </ShellLayoutCtx.Provider>
  );
}

/** Compact top bar for phones (48 px, 40-px targets): menu · title (logo / company / page) · actions (search, inbox, avatar). */
export function MobileTopBar({ title, actions, menuLabel, className }: { title: ReactNode; actions?: ReactNode; menuLabel: string; className?: string }) {
  const { openDrawer, drawerOpen } = useShellLayout();
  return (
    <div className={cn('shrink-0 border-b border-line bg-surface pt-safe', className)}>
      <div className="flex h-12 items-center gap-1 ps-1 pe-1.5">
        <Button variant="ghost" size="icon-lg" aria-label={menuLabel} aria-expanded={drawerOpen} aria-haspopup="dialog" onClick={openDrawer}>
          <Menu className="size-5" />
        </Button>
        <div className="flex min-w-0 flex-1 items-center gap-2">{title}</div>
        {actions && <div className="flex shrink-0 items-center">{actions}</div>}
      </div>
    </div>
  );
}
