/* Console shell (DESIGN.md 5, same design system as the web app): sidebar with the console name, navigation by role and
   the staff menu (language, theme, sign out); breadcrumbs on top; drawer below 768 px. */
import type { ReactNode } from 'react';
import { ChartColumnBig, Activity, Boxes, Building2, Factory, Flag, Gauge, HeartPulse, Languages, LayoutDashboard, LogOut, Moon, PanelLeft, ShieldCheck, Sun, UsersRound, X, ScrollText, Library } from 'lucide-react';
import {
  AppShell, Avatar, Badge, Breadcrumbs, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger, Logo, MobileTopBar, NavItem,
  Sidebar, TopBar, Tooltip, cn, useLayout, useShellLayout,
} from '@pax/ui';
import { LANG_NAMES, useT } from '@/lib/i18n';
import { LANGS, usePrefs, type Lang, type ThemePref } from '@/lib/prefs';
import { navigate, useRoute } from '@/lib/router';
import { useStaff } from '@/lib/session';
import { ErrorBoundary } from '@/lib/boundary';

export interface Crumb { label: string; path?: string }

function StaffMenu({ trigger, side }: { trigger: ReactNode; side?: 'top' | 'right' }) {
  const { t } = useT();
  const prefs = usePrefs();
  const { staff, signOut } = useStaff();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="start" className="w-60">
        <DropdownMenuLabel><span className="block truncate" dir="ltr">{staff.email}</span><span className="text-xs font-normal text-fg-2">{t.roles[staff.role]}</span></DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><Languages className="size-4" />{t.nav.language}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={prefs.lang} onValueChange={(v) => prefs.set({ lang: v as Lang })}>
              {LANGS.map((l) => <DropdownMenuRadioItem key={l} value={l}>{LANG_NAMES[l]}</DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{prefs.dark ? <Moon className="size-4" /> : <Sun className="size-4" />}{t.nav.theme}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={prefs.theme} onValueChange={(v) => prefs.set({ theme: v as ThemePref })}>
              <DropdownMenuRadioItem value="light">{t.nav.light}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">{t.nav.dark}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="system">{t.nav.system}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}><LogOut />{t.auth.signOut}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SideNav({ collapsed, inDrawer }: { collapsed: boolean; inDrawer: boolean }) {
  const { t } = useT();
  const { staff, can } = useStaff();
  const shell = useShellLayout();
  const route = useRoute();
  const top = route.segments[0] ?? '';
  const item = (path: string, icon: ReactNode, label: string) => (
    <NavItem collapsed={collapsed} icon={icon} label={label} active={`/${top}` === path || (path === '/' && top === '')} onClick={() => { navigate(path); shell.afterNavigate(); }} />
  );
  return (
    <Sidebar label={t.nav.main} collapsed={collapsed} fluid={inDrawer}>
      <div className={cn('flex h-12 items-center gap-2 px-3', collapsed && 'justify-center px-1')}>
        {!collapsed && <span className="flex min-w-0 flex-1 items-center gap-2"><Logo height={18} scheme="dark" /><Badge tone="accent">{t.nav.console}</Badge></span>}
        {inDrawer ? (
          <Button variant="ghost" size="icon-lg" aria-label={t.common.close} onClick={shell.closeDrawer}><X className="size-5" /></Button>
        ) : (
          <Tooltip content={collapsed ? t.nav.expand : t.nav.collapse}><Button variant="ghost" size="icon-sm" aria-label={collapsed ? t.nav.expand : t.nav.collapse} onClick={shell.toggleSidebar}><PanelLeft className="size-4 flip-rtl" /></Button></Tooltip>
        )}
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto px-2 pb-3 scroll-thin">
        {item('/', <LayoutDashboard />, t.nav.overview)}
        {item('/companies', <Building2 />, t.nav.companies)}
        {item('/catalogue', <Boxes />, t.nav.catalogue)}
        {item('/readiness', <Gauge />, t.nav.readiness)}
        {item('/industries', <Factory />, t.nav.industries)}
        {item('/viz-lab', <ChartColumnBig />, t.nav.vizLab)}
        {item('/standards', <ScrollText />, t.nav.standards)}
        {item('/library', <Library />, t.lib.nav)}
        {item('/flags', <Flag />, t.nav.flags)}
        {item('/system', <HeartPulse />, t.nav.systemPage)}
        {item('/activity', <Activity />, t.nav.activity)}
        {can('owner') && item('/staff', <UsersRound />, t.nav.staff)}
      </nav>
      <div className="flex flex-col gap-px border-t border-line p-2">
        <StaffMenu side={collapsed ? 'right' : 'top'} trigger={
          <button type="button" aria-label={t.nav.account} className={cn('flex h-10 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus', collapsed ? 'justify-center' : 'px-2')}>
            <Avatar name={staff.displayName} seed={staff.id} size={22} />
            {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{staff.displayName}</span><span className="flex items-center gap-1 text-xs text-fg-2"><ShieldCheck className="size-3" />{t.roles[staff.role]}</span></span>}
          </button>
        } />
      </div>
    </Sidebar>
  );
}

export function Shell({ crumbs, actions, children }: { crumbs: Crumb[]; actions?: ReactNode; children: ReactNode }) {
  const { t } = useT();
  const prefs = usePrefs();
  const layout = useLayout();
  const bar = layout === 'mobile' ? (
    <MobileTopBar menuLabel={t.nav.openMenu} title={<span className="truncate text-sm font-semibold">{crumbs[crumbs.length - 1]?.label ?? t.nav.console}</span>} actions={actions} />
  ) : (
    <TopBar end={actions}>
      <Breadcrumbs label={t.nav.main} items={[{ label: t.nav.console, onClick: () => navigate('/') }, ...crumbs.map((c, i) => ({ label: c.label, onClick: c.path && i < crumbs.length - 1 ? () => navigate(c.path!) : undefined }))]} />
    </TopBar>
  );
  return (
    <AppShell collapsed={prefs.collapsed} onToggleCollapsed={() => prefs.set({ collapsed: !prefs.collapsed })} navLabel={t.nav.main}
      sidebar={({ collapsed, inDrawer }) => <SideNav collapsed={collapsed} inDrawer={inDrawer} />}>
      {bar}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-10 md:px-6"><PageBoundary>{children}</PageBoundary></div>
      </div>
    </AppShell>
  );
}

/* the page area: a page that fails to draw does not blank the console; moving to another page starts again */
function PageBoundary({ children }: { children: ReactNode }) {
  const route = useRoute();
  return <ErrorBoundary resetKey={route.path}>{children}</ErrorBoundary>;
}
