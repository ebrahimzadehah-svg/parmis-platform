/* Application shell (DESIGN.md 5; Option A, ADR-017): sidebar with company switcher, navigation and user menu; top bar
   with breadcrumbs; the mobile top bar and drawer below 768 px. Navigation entries appear only with the permission. */
import type { ReactNode } from 'react';
import { Bell, Building2, ChevronsUpDown, FolderKanban, Home, Inbox, Languages, LogOut, Moon, Network, PanelLeft, ShieldCheck, Sun, UserRound, Users, X } from 'lucide-react';
import {
  AppShell, Avatar, Breadcrumbs, Button, CompanySwitcher, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger, MobileTopBar, NavItem,
  ProjectDot, ProjectSwitcher, Sidebar, SidebarSectionLabel, TopBar, Tooltip, cn, useLayout, useShellLayout,
} from '@pax/ui';
import { useCurrentProjectId, useProjects } from '@/lib/project';
import { visibleModules } from '@/modules/registry';
import { LANG_NAMES, useT } from '@/lib/i18n';
import { LANGS, usePrefs, type Lang, type ThemePref } from '@/lib/prefs';
import { navigate, useRoute } from '@/lib/router';
import { useReady } from '@/lib/session';
import { useToast, errorText } from '@/lib/ui';
import { useCounts } from './counts';
import { avatarName } from '@/pages/common';

export interface Crumb { label: string; path?: string }

function UserMenu({ trigger, side }: { trigger: ReactNode; side?: 'top' | 'bottom' | 'right' | 'left' }) {
  const { t } = useT();
  const prefs = usePrefs();
  const { signOut } = useReady();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent side={side} align="start" className="w-56">
        <DropdownMenuItem onSelect={() => navigate('/account')}><UserRound />{t.nav.account}</DropdownMenuItem>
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

function CompanyMenu({ collapsed, className }: { collapsed?: boolean; className?: string }) {
  const { t } = useT();
  const { ready, switchCompany, can } = useReady();
  const toast = useToast();
  return (
    <CompanySwitcher collapsed={collapsed} className={className}
      companies={ready.companies.map((c) => ({ id: c.tenantId, name: c.name }))} value={ready.company.tenantId}
      onValueChange={(id) => {
        if (id === ready.company.tenantId) return;
        switchCompany(id).then(() => navigate('/'), (e: unknown) => toast(errorText(t, e), 'danger'));
      }}
      onSettings={can('company-core.profile.view') ? () => navigate('/company') : undefined}
      labels={{ switchCompany: t.nav.switchCompany, companies: t.nav.companies, legalEntities: t.nav.legalEntities, settings: t.nav.settings }} />
  );
}

/* Project in context: only when the user can see at least one project (ADR-006); "none" = the company workspace */
function ProjectMenu({ collapsed }: { collapsed: boolean }) {
  const { t } = useT();
  const projects = useProjects();
  const current = useCurrentProjectId();
  const shell = useShellLayout();
  const items = projects.data?.items ?? [];
  if (!items.length) return null;
  const cur = items.find((p) => p.id === current);
  const colour = (i: number) => (['c1', 'c2', 'c3'] as const)[i % 3]!;
  return (
    <div className={cn('px-2 pb-2', collapsed && 'flex justify-center')}>
      <ProjectSwitcher value={current} onValueChange={(id) => { navigate(id ? `/p/${id}` : '/'); shell.afterNavigate(); }}
        projects={items.map((p, i) => ({ id: p.id, name: p.name, code: p.code, colour: colour(i) }))}
        labels={{ find: t.project.find, none: t.project.none, empty: t.project.empty, hint: t.project.hint }}
        trigger={
          <button type="button" aria-label={t.project.choose} className={cn('flex h-9 w-full items-center gap-2 rounded-md border border-line bg-surface px-2 text-start text-sm outline-none hover:border-line-strong focus-visible:outline-2 focus-visible:outline-focus', collapsed && 'w-9 justify-center px-0')}>
            {cur ? <ProjectDot colour={colour(items.indexOf(cur))} /> : <FolderKanban className="size-4 text-fg-2" />}
            {!collapsed && <><span className="min-w-0 flex-1 truncate">{cur ? `${cur.code} — ${cur.name}` : t.project.none}</span><ChevronsUpDown className="size-3.5 text-fg-2" /></>}
          </button>
        } />
    </div>
  );
}

function SideNav({ collapsed, inDrawer }: { collapsed: boolean; inDrawer: boolean }) {
  const { t, fmt } = useT();
  const { ready, can } = useReady();
  const shell = useShellLayout();
  const counts = useCounts();
  const route = useRoute();
  const top = route.segments[0] ?? '';
  const go = (path: string) => { navigate(path); shell.afterNavigate(); };
  const item = (path: string, icon: ReactNode, label: string, extra: Partial<Parameters<typeof NavItem>[0]> = {}) => (
    <NavItem key={path} collapsed={collapsed} icon={icon} label={label} active={`/${top}` === path || (path === '/' && top === '')} onClick={() => go(path)} {...extra} />
  );
  const modules = visibleModules(ready.access.modules, ready.access.permissions);
  const companyItems = [
    can('company-core.project.view') && item('/projects', <FolderKanban />, t.nav.projects),
    (can('company-core.legal-entity.view') || can('company-core.org-unit.view')) && item('/structure', <Network />, t.nav.structure),
    can('company-core.member.view') && item('/members', <Users />, t.nav.members),
    can('company-core.role.view') && item('/roles', <ShieldCheck />, t.nav.roles),
    can('company-core.profile.view') && item('/company', <Building2 />, t.nav.profile),
  ].filter(Boolean);
  return (
    <Sidebar label={t.nav.main} collapsed={collapsed} fluid={inDrawer}>
      <div className={cn('flex h-12 items-center gap-1 px-2', collapsed && 'justify-center')}>
        <CompanyMenu collapsed={collapsed} />
        {inDrawer ? (
          <Button variant="ghost" size="icon-lg" aria-label={t.common.close} onClick={shell.closeDrawer}><X className="size-5" /></Button>
        ) : !collapsed && (
          <Tooltip content={t.nav.collapse}><Button variant="ghost" size="icon-sm" aria-label={t.nav.collapse} onClick={shell.toggleSidebar}><PanelLeft className="size-4 flip-rtl" /></Button></Tooltip>
        )}
      </div>
      {collapsed && !inDrawer && (
        <div className="flex justify-center pb-2"><Button variant="ghost" size="icon-sm" aria-label={t.nav.expand} onClick={shell.toggleSidebar}><PanelLeft className="size-4 flip-rtl" /></Button></div>
      )}
      <ProjectMenu collapsed={collapsed && !inDrawer} />
      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3 scroll-thin">
        <div className="flex flex-col gap-px">
          {item('/', <Home />, t.nav.home)}
          {item('/inbox', <Inbox />, t.nav.inbox, { count: counts.inbox ? fmt.num(counts.inbox) : undefined, countTone: 'accent' })}
          {item('/notifications', <Bell />, t.nav.notifications, { count: counts.unread ? fmt.num(counts.unread) : undefined })}
        </div>
        {modules.length > 0 && (
          <div className="flex flex-col gap-px">
            {!collapsed && <SidebarSectionLabel>{t.nav.modules}</SidebarSectionLabel>}
            {modules.map((m) => <NavItem key={m.key} collapsed={collapsed} icon={<m.icon />} label={(t.moduleNames as Record<string, string>)[m.key] ?? m.key} active={top === 'm' && route.segments[1] === m.key} onClick={() => go(`/m/${m.key}`)} />)}
          </div>
        )}
        {companyItems.length > 0 && (
          <div className="flex flex-col gap-px">
            {!collapsed && <SidebarSectionLabel>{t.nav.company}</SidebarSectionLabel>}
            {companyItems}
          </div>
        )}
      </nav>
      <div className="flex flex-col gap-px border-t border-line p-2">
        <UserMenu side={collapsed ? 'right' : 'top'} trigger={
          <button type="button" aria-label={t.nav.account} className={cn('flex h-9 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus', collapsed ? 'justify-center' : 'px-2')}>
            <Avatar name={avatarName(ready.user.displayName)} seed={ready.user.id} size={22} />
            {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{ready.user.displayName}</span><span className="block truncate text-xs text-fg-2s" dir="ltr">{ready.user.email}</span></span>}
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
  const { ready } = useReady();
  const counts = useCounts();
  const bar = layout === 'mobile' ? (
    <MobileTopBar menuLabel={t.nav.openMenu} title={<span className="truncate text-sm font-semibold">{crumbs[crumbs.length - 1]?.label ?? ready.company.name}</span>}
      actions={<>
        {actions}
        <Button variant="ghost" size="icon-lg" aria-label={t.nav.inbox} className="relative" onClick={() => navigate('/inbox')}>
          <Inbox className="size-5" />
          {counts.inbox > 0 && <span aria-hidden className="num absolute end-1 top-1 min-w-4 rounded-full bg-accent px-1 text-center text-2xs leading-4 text-on-accent">{counts.inbox}</span>}
        </Button>
      </>} />
  ) : (
    <TopBar end={actions}>
      <Breadcrumbs label={t.nav.main} items={[{ label: ready.company.name, onClick: () => navigate('/') }, ...crumbs.map((c, i) => ({ label: c.label, onClick: c.path && i < crumbs.length - 1 ? () => navigate(c.path!) : undefined }))]} />
    </TopBar>
  );
  return (
    <AppShell collapsed={prefs.collapsed} onToggleCollapsed={() => prefs.set({ collapsed: !prefs.collapsed })} navLabel={t.nav.main}
      sidebar={({ collapsed, inDrawer }) => <SideNav collapsed={collapsed} inDrawer={inDrawer} />}>
      {bar}
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-[1280px] px-4 pb-10 md:px-6">{children}</div>
      </div>
    </AppShell>
  );
}
