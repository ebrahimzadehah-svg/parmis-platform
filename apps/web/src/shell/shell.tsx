/* Application shell, design B "Premium Hybrid" (ADR-033; docs/design/APPLICATION_SHELL_ARCHITECTURE.md): graphite
   sidebar beside a light workspace, two contexts (company and project: the sidebar changes inside a project), compact
   rail, mobile drawer and bottom bar, command palette (⌘K). Everything shown comes from the session: entries appear only
   with the permission or the entitlement, counters are live (CountsProvider), projects are the ones the API returns. */
import { ErrorBoundary } from '@/lib/boundary';
import { useEffect, useRef, useState, type ReactNode, type MouseEvent as ReactMouseEvent } from 'react';
import { FileCheck2,
  ArrowLeft, Bell, BookOpen, Briefcase, ClipboardList, Factory, Building2, Boxes, CalendarCheck, CalendarRange, Coins, FileText, GitPullRequestArrow, Flag, Check, CheckCheck, ChevronDown, ChevronsUpDown, Command, FolderKanban, Gauge, Home,
  GitBranch, Hammer, HardHat, KeyRound, Languages, ListTodo, LayoutGrid, LogOut, Menu, Moon, Network, PanelLeft, Plus, Rows3, Search, Banknote, Scale, UsersRound, ShieldAlert, ShieldCheck, Sun, UserRound, Users, X, SlidersHorizontal, ListChecks, CalendarDays, Library, Wallet } from 'lucide-react';
import {
  Avatar, cn, Dialog, DialogContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger, PaxMonogram, Popover, PopoverContent,
  PopoverTrigger, Tooltip,
} from '@pax/ui';
import { useCurrentProjectId, useProjects } from '@/lib/project';
import { unitIcon, unitTypeName, useCurrentContext, usePortfolios, useUnits } from '@/lib/context';
import { projectPages, visibleModules } from '@/modules/registry';
import { fill, LANG_NAMES, useT } from '@/lib/i18n';
import { LANGS, usePrefs, type Density, type Lang, type ThemePref } from '@/lib/prefs';
import { href, navigate, useRoute } from '@/lib/router';
import { clearPendingScroll, pendingScrollOf, tabsStore, useTabs, wantsNewTab } from '@/lib/tabs';
import { useReady } from '@/lib/session';
import { useToast, errorText } from '@/lib/ui';
import { useCounts } from './counts';
import { avatarName } from '@/pages/common';

export interface Crumb { label: string; path?: string }

/** ADR-082: a module's own menu takes over the side menu while the module is open (one menu, never two) */
export interface ModuleNavItem { key: string; label: string; active: boolean; onClick: () => void; hash: string }
export interface ModuleNav { label: string; title: string; icon: typeof Home; home: ModuleNavItem; groups: { key: string; label: string; items: ModuleNavItem[] }[] }

interface Item { key: string; label: string; icon: typeof Home; path: string; query?: Record<string, string | undefined>; count?: number; active: boolean }

/* ---------------------------------------------------------------- navigation model */

function useNav() {
  const { t } = useT();
  const { ready, can } = useReady();
  const counts = useCounts();
  const route = useRoute();
  const projectId = useCurrentProjectId();
  const [first] = route.segments;
  const tab = route.query.get('tab') ?? 'overview';
  const modules = visibleModules(ready.access.modules, ready.access.permissions);
  const pages = projectPages(ready.access.modules, ready.access.permissions);
  /* ADR-043: shown only when there is something to see or the person may create the first one (a small company sees neither) */
  const units = useUnits(); const portfolios = usePortfolios();
  const showUnits = (units.data?.items.length ?? 0) > 0 || !!units.data?.canCreate;
  const showPortfolios = (portfolios.data?.items.length ?? 0) > 0 || !!portfolios.data?.canCreate;

  const work: Item[] = [
    { key: 'home', label: t.shell.myDay, icon: Home, path: '/', active: first === undefined },
    { key: 'inbox', label: t.nav.inbox, icon: CheckCheck, path: '/inbox', count: counts.inbox || undefined, active: first === 'inbox' || first === 'requests' },
    { key: 'tasks', label: t.proc.myTasks, icon: ListChecks, path: '/tasks', active: first === 'tasks' },
    { key: 'notifications', label: t.nav.notifications, icon: Bell, path: '/notifications', count: counts.unread || undefined, active: first === 'notifications' },
    ...(can('forms.entry.create') || ready.access.selfService ? [{ key: 'forms', label: t.nav.forms, icon: ClipboardList, path: '/forms', active: first === 'forms' && route.segments[1] !== 'actions' && route.segments[1] !== 'builder' }] : []),
    /* ADR-056: the leave register (my leave, my team's, the whole register for HR) */
    { key: 'leave', label: t.leave.title, icon: CalendarDays, path: '/leave', active: first === 'leave' },
    /* ADR-058: daily attendance (the HR module) */
    /* ADR-084: with the HR module, attendance is inside it (one module, one menu) */
    /* ADR-067: petty cash (its custodians and accounting) */
    ...(ready.access.modules.includes('finance') && (can('finance.pettycash.claim') || can('finance.voucher.write')) ? [{ key: 'petty-cash', label: t.petty.title, icon: Wallet, path: '/petty-cash', active: first === 'petty-cash' }] : []),
    { key: 'actions', label: t.actions.nav, icon: ListTodo, path: '/forms/actions', query: { mine: '1' }, active: first === 'forms' && route.segments[1] === 'actions' },
  ];
  const company: Item[] = [
    ...(showPortfolios ? [{ key: 'portfolios', label: t.nav.portfolios, icon: Briefcase, path: '/portfolios', active: first === 'portfolios' }] : []),
    ...(showUnits ? [{ key: 'operations', label: t.nav.operations, icon: Factory, path: '/operations', active: first === 'operations' || first === 'u' }] : []),
    ...(can('company-core.project.view') ? [{ key: 'projects', label: t.nav.projects, icon: FolderKanban, path: '/projects', active: first === 'projects' }] : []),
    ...modules.filter((m) => m.scope !== 'project').map((m) => ({ key: m.key, label: (t.moduleNames as Record<string, string>)[m.key] ?? m.key, icon: m.icon, path: m.key === 'hse-quality' && can('hse-quality.record.view') ? '/hse' : m.key === 'quality' && can('quality.record.view') ? '/quality' : m.key === 'finance' && (can('finance.ledger.view') || can('finance.voucher.write') || can('finance.chart.manage')) ? '/finance' : m.key === 'hr' ? '/hr' : m.key === 'contracts' ? '/contracts' : m.key === 'correspondence' ? '/correspondence' : m.key === 'inventory' ? '/inventory' : m.key === 'procurement' ? '/procurement' : m.key === 'equipment' ? '/equipment' : m.key === 'engineering' && can('engineering.document.view') ? '/eng' : `/m/${m.key}`, active: (m.key === 'engineering' && first === 'eng') || (m.key === 'contracts' && first === 'contracts') || (m.key === 'correspondence' && first === 'correspondence') || (m.key === 'inventory' && first === 'inventory') || (m.key === 'procurement' && first === 'procurement') || (m.key === 'equipment' && first === 'equipment') || (m.key === 'hr' && (first === 'hr' || first === 'attendance' || first === 'employees')) || (first === 'm' && route.segments[1] === m.key) || (m.key === 'hse-quality' && first === 'hse' && (!route.segments[1] || ['lessons', 'validation'].includes(route.segments[1]!))) || (m.key === 'quality' && first === 'quality' && (!route.segments[1] || route.segments[1] === 'template')) || (m.key === 'finance' && first === 'finance') })),
    /* F-110: the CEO view of all projects */
    ...(ready.access.modules.includes('project-controls') && can('project-controls.schedule.view') ? [{ key: 'portfolio', label: t.pc1.ceo.nav, icon: LayoutGrid, path: '/m/project-controls/portfolio', active: first === 'm' && route.segments[2] === 'portfolio' }] : []),
    ...(ready.access.modules.includes('project-controls') && can('project-controls.resources.manage') ? [{ key: 'resource-library', label: t.res.library.nav, icon: BookOpen, path: '/m/project-controls/resource-library', active: first === 'm' && route.segments[2] === 'resource-library' }] : []),
    /* ADR-057: employee records (HR) */
    ...(can('staff.employee.view') && !ready.access.modules.includes('hr') ? [{ key: 'employees', label: t.employees.title, icon: Users, path: '/employees', active: first === 'employees' }] : []),
    /* ADR-089: the client's or consultant's reviewer: the documents sent to them in PAX */
    ...(can('engineering.external.review') ? [{ key: 'eng-review', label: t.eng.review.title, icon: FileCheck2, path: '/eng/review', active: first === 'eng' && route.segments[1] === 'review' }] : []),
    /* ADR-054: the library, a shared service of the platform */
    ...(can('library.template.view') ? [{ key: 'library', label: t.library.nav, icon: Library, path: '/library', active: first === 'library' }] : []),
    ...(modules.length ? [{ key: 'all', label: t.nav.modules, icon: LayoutGrid, path: '/m', active: first === 'm' && !route.segments[1] }] : []),
  ];
  const project: Item[] = projectId ? [
    { key: 'overview', label: t.shell.projectDashboard, icon: Gauge, path: `/p/${projectId}`, active: tab === 'overview' },
    ...pages.map((pg) => ({ key: pg.path, label: tabLabel(t, pg.labelKey), icon: pg.path === 'daily' ? HardHat : pg.path === 'schedule' ? CalendarRange : pg.path === 'milestones' ? Flag : pg.path === 'resources' ? Boxes : pg.path === 'cost' ? Coins : pg.path === 'report' ? FileText : pg.path === 'changes' ? GitPullRequestArrow : pg.path === 'lookahead' ? CalendarCheck : pg.path === 'risks' ? ShieldAlert : pg.path === 'weights' ? Scale : pg.path === 'cashflow' ? Banknote : pg.path === 'actuals' ? UsersRound : Rows3, path: `/p/${projectId}`, query: { tab: pg.path }, active: tab === pg.path })),
    ...(can('forms.entry.create') ? [{ key: 'forms', label: t.forms.tab, icon: ClipboardList, path: `/p/${projectId}`, query: { tab: 'forms' }, active: tab === 'forms' }] : []),
    { key: 'team', label: t.shell.team, icon: Users, path: `/p/${projectId}`, query: { tab: 'team' }, active: tab === 'team' },
    { key: 'modules', label: t.nav.modules, icon: LayoutGrid, path: `/p/${projectId}`, query: { tab: 'modules' }, active: tab === 'modules' },
  ] : [];
  const admin: Item[] = [
    ...(can('company-core.member.view') ? [{ key: 'members', label: t.nav.members, icon: Users, path: '/members', active: first === 'members' }] : []),
    ...(can('company-core.role.view') ? [{ key: 'roles', label: t.nav.roles, icon: KeyRound, path: '/roles', active: first === 'roles' }] : []),
    ...((can('company-core.legal-entity.view') || can('company-core.org-unit.view')) ? [{ key: 'structure', label: t.nav.structure, icon: Network, path: '/structure', active: first === 'structure' }] : []),
    ...(can('company-core.profile.view') ? [{ key: 'company', label: t.nav.profile, icon: Building2, path: '/company', active: first === 'company' }] : []),
    ...(can('company-core.profile.view') ? [{ key: 'calendars', label: t.calendars.nav, icon: CalendarDays, path: '/calendars', active: first === 'calendars' }] : []),
    ...(can('company-core.management-profile.view') ? [{ key: 'profiles', label: t.mp.title, icon: SlidersHorizontal, path: '/profiles', active: first === 'profiles' }] : []),
    ...(can('forms.definition.manage') ? [{ key: 'builder', label: t.builder.nav, icon: Hammer, path: '/forms/builder', active: first === 'forms' && route.segments[1] === 'builder' }] : []),
    ...(can('workflow.definition.view') ? [{ key: 'routes', label: t.routes.nav, icon: GitBranch, path: '/routes', active: first === 'routes' }] : []),
  ];
  const context = useCurrentContext();
  return { work, company, project, admin, projectId, context };
}

/* ---------------------------------------------------------------- shell */

/* a page's label: the dictionary section's tab text; a dotted key reaches a nested section (pc1.risk) */
export const tabLabel = (t: unknown, key: string): string => { const v = key.split('.').reduce<unknown>((o, k) => (o as Record<string, unknown> | undefined)?.[k], t) as { tab?: string } | undefined; return v?.tab ?? key; };

export function Shell({ crumbs, actions, children, full, moduleNav }: { crumbs: Crumb[]; actions?: ReactNode; children: ReactNode; full?: boolean; moduleNav?: ModuleNav }) {
  const prefs = usePrefs();
  const mainRef = useRef<HTMLElement>(null);
  /* ADR-082: the active tab carries the title of its page; a switched-to tab gets back the place it was scrolled to */
  const title = crumbs.length ? crumbs[crumbs.length - 1]!.label : '';
  useEffect(() => { if (title) tabsStore.title(title); }, [title]);
  useEffect(() => {
    const want = pendingScrollOf();
    if (want === null) return;
    /* the page's data may still be arriving: try for up to two seconds until the page is long enough */
    let tries = 0;
    const id = window.setInterval(() => {
      const m = mainRef.current; if (!m) return;
      m.scrollTop = want;
      if (Math.abs(m.scrollTop - want) < 2 || ++tries > 40) { window.clearInterval(id); clearPendingScroll(want); }
    }, 50);
    return () => window.clearInterval(id);
  }, []);
  const [drawer, setDrawer] = useState(false);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  const rail = prefs.collapsed;
  return (
    <div className="flex h-dvh overflow-hidden bg-canvas">
      <aside className={cn('hidden shrink-0 border-e border-[var(--nav-line)] bg-[var(--nav-bg)] text-[var(--nav-fg)] md:flex', rail ? 'w-[60px]' : 'w-[248px]')}>
        <SideNav rail={rail} moduleNav={moduleNav} onToggle={() => prefs.set({ collapsed: !rail })} onSearch={() => setPalette(true)} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button type="button" aria-label="close" className="absolute inset-0 bg-[var(--overlay)]" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-[280px] bg-[var(--nav-bg)] text-[var(--nav-fg)] shadow-xl animate-drawer-in">
            <SideNav rail={false} moduleNav={moduleNav} onNavigate={() => setDrawer(false)} onSearch={() => { setDrawer(false); setPalette(true); }} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TabStrip scroll={() => mainRef.current?.scrollTop ?? 0} />
        <TopBar crumbs={crumbs} actions={actions} onMenu={() => setDrawer(true)} onSearch={() => setPalette(true)} />
        <main ref={mainRef} className={cn('min-h-0 flex-1', full ? 'flex flex-col overflow-hidden' : 'overflow-y-auto scroll-thin pb-20 md:pb-0')}>
          {full ? <ErrorBoundary resetKey={location.hash}>{children}</ErrorBoundary> : <div className="mx-auto w-full max-w-[1480px] px-4 py-5 md:px-[var(--page-pad)]"><ErrorBoundary resetKey={location.hash}>{children}</ErrorBoundary></div>}
        </main>
        <MobileBar onSearch={() => setPalette(true)} />
      </div>
      <Palette open={palette} onOpenChange={setPalette} />
    </div>
  );
}

/* ---------------------------------------------------------------- sidebar */

function SideNav({ rail, onToggle, onNavigate, onSearch, moduleNav }: { rail: boolean; onToggle?: () => void; onNavigate?: () => void; onSearch: () => void; moduleNav?: ModuleNav }) {
  const { t } = useT();
  const nav = useNav();
  const projects = useProjects();
  /* Ctrl or Cmd + click (or the middle button) opens the entry in a new tab, as in a browser (ADR-082) */
  const go = (i: Item, e?: ReactMouseEvent) => { if (e && wantsNewTab(e)) { e.preventDefault(); tabsStore.open(href(i.path, i.query), { background: true }); return; } navigate(i.path, i.query); onNavigate?.(); };
  const goModule = (i: ModuleNavItem, e?: ReactMouseEvent) => { if (e && wantsNewTab(e)) { e.preventDefault(); tabsStore.open(i.hash, { background: true }); return; } i.onClick(); onNavigate?.(); };
  const mod = !nav.projectId && !rail ? moduleNav : undefined;
  const items = projects.data?.items ?? [];
  return (
    <div className="flex min-h-0 w-full flex-col">
      <div className={cn('flex h-14 shrink-0 items-center gap-1 px-3', rail && 'justify-center px-0')}>
        <CompanyMenu rail={rail} />
        {!rail && onToggle && (
          <Tooltip content={t.nav.collapse}><button type="button" onClick={onToggle} aria-label={t.nav.collapse} className="ms-auto rounded-md p-1.5 text-[var(--nav-fg-2)] hover:bg-[var(--nav-hover)]"><PanelLeft className="size-4 flip-rtl" /></button></Tooltip>
        )}
      </div>
      {rail && onToggle && <button type="button" onClick={onToggle} aria-label={t.nav.expand} className="mx-auto mb-2 rounded-md p-1.5 text-[var(--nav-fg-2)] hover:bg-[var(--nav-hover)]"><PanelLeft className="size-4 ltr:-scale-x-100" /></button>}

      {!rail && (
        <div className="flex gap-1.5 px-3 pb-3">
          <button type="button" onClick={onSearch} className="flex h-8 flex-1 items-center gap-2 rounded-md border border-[var(--nav-line)] px-2 text-xs text-[var(--nav-fg-2)] hover:bg-[var(--nav-hover)]">
            <Search className="size-3.5" /><span className="flex-1 text-start">{t.shell.search}</span><kbd className="rounded border border-[var(--nav-line)] px-1 text-2xs" dir="ltr">⌘K</kbd>
          </button>
          <QuickCreate />
        </div>
      )}

      {nav.context && !rail && (
        <div className="mx-3 mb-3 rounded-lg border border-[var(--nav-line)] p-2">
          <button type="button" onClick={() => { navigate(nav.context!.kind === 'project' ? '/projects' : nav.context!.kind === 'unit' ? '/operations' : '/portfolios'); onNavigate?.(); }} className="mb-1.5 flex items-center gap-1 text-2xs text-[var(--nav-fg-2)] hover:text-[var(--nav-fg)]"><ArrowLeft className="size-3 flip-rtl" />{nav.context.kind === 'project' ? t.shell.allProjects : nav.context.kind === 'unit' ? t.nav.operations : t.nav.portfolios}</button>
          <ContextSwitcher current={nav.context} onNavigate={onNavigate} />
        </div>
      )}

      {mod && (
        <div className="mx-3 mb-2" data-module-header>
          <button type="button" onClick={() => { navigate('/'); onNavigate?.(); }} className="mb-1.5 flex items-center gap-1 text-2xs text-[var(--nav-fg-2)] hover:text-[var(--nav-fg)]"><ArrowLeft className="size-3 flip-rtl" />{t.shell.allModules}</button>
          <div className="flex items-center gap-2 px-0.5"><span className="grid size-6 shrink-0 place-items-center rounded-md bg-[var(--nav-tile)] text-white"><mod.icon className="size-3.5" /></span><span className="truncate text-[13px] font-semibold">{mod.title}</span></div>
        </div>
      )}
      {mod ? (
        <nav aria-label={mod.label} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 pb-3 scroll-thin" data-module-nav>
          <div className="flex flex-col gap-px"><ModuleItem item={mod.home} onClick={(e) => goModule(mod.home, e)} strong /></div>
          {mod.groups.map((g) => (
            <div key={g.key} className="flex flex-col gap-px" data-nav-group={g.key}>
              <div className="px-2 pb-1 text-2xs font-medium text-[var(--nav-fg-2)]">{g.label}</div>
              {g.items.map((i) => <ModuleItem key={i.key} item={i} onClick={(e) => goModule(i, e)} />)}
            </div>
          ))}
        </nav>
      ) : (
      <nav aria-label={t.nav.main} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3 scroll-thin">
        {nav.projectId ? (
          <Section rail={rail}>{nav.project.map((i) => <SideItem key={i.key} item={i} rail={rail} onClick={(e) => go(i, e)} />)}</Section>
        ) : (
          <>
            <Section rail={rail}>{nav.work.map((i) => <SideItem key={i.key} item={i} rail={rail} onClick={(e) => go(i, e)} />)}</Section>
            {nav.company.length > 0 && <Section label={t.shell.companyWork} rail={rail}>{nav.company.map((i) => <SideItem key={i.key} item={i} rail={rail} onClick={(e) => go(i, e)} />)}</Section>}
            {items.length > 0 && !rail && (
              <Section label={t.shell.recentProjects} rail={rail}>
                {items.slice(0, 6).map((p) => (
                  <button key={p.id} type="button" onClick={() => { navigate(`/p/${p.id}`); onNavigate?.(); }} className="flex h-8 items-center gap-2 rounded-md px-2 text-[13px] hover:bg-[var(--nav-hover)]">
                    <span className="size-1.5 shrink-0 rounded-full bg-[var(--nav-tile)]" aria-hidden /><span className="shrink-0 text-2xs text-[var(--nav-fg-2)]" dir="ltr">{p.code}</span><span className="truncate">{p.name}</span>
                  </button>
                ))}
              </Section>
            )}
          </>
        )}
      </nav>
      )}

      <div className="flex flex-col gap-px border-t border-[var(--nav-line)] p-2">
        {nav.projectId && <SideItem rail={rail} item={{ key: 'back', label: t.shell.myDay, icon: Home, path: '/', active: false }} onClick={() => { navigate('/'); onNavigate?.(); }} />}
        {nav.admin.length > 0 && <AdminMenu items={nav.admin} rail={rail} onNavigate={onNavigate} />}
        <UserMenu rail={rail} />
      </div>
    </div>
  );
}

function Section({ label, rail, children }: { label?: string; rail: boolean; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-px">
      {label && !rail && <div className="px-2 pb-1 text-2xs font-medium text-[var(--nav-fg-2)]">{label}</div>}
      {children}
    </div>
  );
}

function SideItem({ item, rail, onClick }: { item: Item; rail: boolean; onClick: (e?: ReactMouseEvent) => void }) {
  const Icon = item.icon;
  const body = (
    <button type="button" onClick={onClick} onAuxClick={(e) => { if (e.button === 1) onClick(e); }} aria-current={item.active ? 'page' : undefined}
      className={cn('relative flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-[var(--nav-tile)]',
        item.active ? 'bg-[var(--nav-active)] font-medium text-[var(--nav-active-fg)]' : 'text-[var(--nav-fg)] hover:bg-[var(--nav-hover)]', rail && 'justify-center px-0')}>
      {item.active && <span aria-hidden className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-[var(--nav-tile)]" />}
      <Icon className={cn('size-4 shrink-0', item.active ? 'text-[var(--nav-active-fg)]' : 'text-[var(--nav-fg-2)]')} />
      {!rail && <span className="flex-1 truncate text-start">{item.label}</span>}
      {!rail && item.count !== undefined && <span className="num rounded-full bg-[var(--nav-tile)] px-1.5 text-2xs font-semibold leading-4 text-white">{item.count}</span>}
      {rail && item.count !== undefined && <span aria-hidden className="absolute end-2 top-1.5 size-1.5 rounded-full bg-[var(--nav-tile)]" />}
    </button>
  );
  return rail ? <Tooltip content={item.label} side="right">{body}</Tooltip> : body;
}

function ModuleItem({ item, onClick, strong }: { item: ModuleNavItem; onClick: (e?: ReactMouseEvent) => void; strong?: boolean }) {
  return (
    <button type="button" onClick={onClick} onAuxClick={(e) => { if (e.button === 1) onClick(e); }} aria-current={item.active ? 'page' : undefined} data-nav-view={item.key}
      className={cn('relative flex h-8 w-full items-center rounded-md px-2 text-start text-[13px] transition-colors outline-none focus-visible:outline-2 focus-visible:outline-[var(--nav-tile)]',
        item.active ? 'bg-[var(--nav-active)] font-medium text-[var(--nav-active-fg)]' : 'text-[var(--nav-fg)] hover:bg-[var(--nav-hover)]', strong && !item.active && 'font-medium')}>
      {item.active && <span aria-hidden className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-[var(--nav-tile)]" />}
      <span className="flex-1 truncate">{item.label}</span>
    </button>
  );
}

/* ADR-082: the pages a person keeps open, as tabs above the page (a computer's screen; a phone has its bottom bar) */
function TabStrip({ scroll }: { scroll: () => number }) {
  const { t } = useT();
  const s = useTabs();
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  if (s.tabs.length < 1) return null;
  const name = (title: string) => title || t.shell.newTab;
  return (
    <div className="relative hidden h-9 shrink-0 items-end gap-0.5 border-b border-line bg-canvas px-2 md:flex" data-tabs>
      <div role="tablist" aria-label={t.shell.openTabs} className="flex min-w-0 flex-1 items-end gap-0.5 overflow-x-auto scroll-thin">
        {s.tabs.map((tab) => {
          const on = tab.id === s.active;
          return (
            <div key={tab.id} className={cn('group flex h-8 min-w-24 max-w-52 shrink-0 items-center rounded-t-lg border border-b-0 text-[13px]', on ? 'border-line bg-surface text-fg' : 'border-transparent text-fg-2 hover:bg-surface-2')}
              onContextMenu={(e) => { e.preventDefault(); setMenu({ id: tab.id, x: e.clientX, y: e.clientY }); }} data-tab={tab.id}>
              <button type="button" role="tab" aria-selected={on} title={name(tab.title)} onClick={() => tabsStore.switchTo(tab.id, scroll())} onAuxClick={(e) => { if (e.button === 1) tabsStore.close(tab.id); }}
                className="min-w-0 flex-1 truncate px-3 py-1.5 text-start">{name(tab.title)}</button>
              {s.tabs.length > 1 && <button type="button" aria-label={fill(t.shell.closeTab, { t: name(tab.title) })} onClick={() => tabsStore.close(tab.id)}
                className={cn('me-1 rounded p-0.5 text-fg-3 hover:bg-surface-3 hover:text-fg', !on && 'opacity-0 group-hover:opacity-100 focus-visible:opacity-100')}><X className="size-3.5" /></button>}
            </div>
          );
        })}
      </div>
      <Tooltip content={t.shell.newTabHint}>
        <button type="button" aria-label={t.shell.newTab} onClick={() => tabsStore.open('#/', {}, scroll())} className="mb-1 rounded-md p-1 text-fg-2 hover:bg-surface-2 hover:text-fg" data-new-tab><Plus className="size-4" /></button>
      </Tooltip>
      {menu && (
        <>
          <button type="button" aria-hidden tabIndex={-1} className="fixed inset-0 z-40 cursor-default" onClick={() => setMenu(null)} onContextMenu={(e) => { e.preventDefault(); setMenu(null); }} />
          <div role="menu" className="fixed z-50 min-w-48 rounded-lg border border-line bg-surface p-1 text-sm shadow-float" style={{ left: menu.x, top: menu.y }}>
            <button type="button" role="menuitem" className="block w-full rounded-md px-2 py-1.5 text-start hover:bg-surface-2" onClick={() => { const tab = s.tabs.find((x) => x.id === menu.id); setMenu(null); if (tab) tabsStore.open(tab.hash, {}, scroll()); }}>{t.shell.duplicateTab}</button>
            {s.tabs.length > 1 && <button type="button" role="menuitem" className="block w-full rounded-md px-2 py-1.5 text-start hover:bg-surface-2" onClick={() => { const id = menu.id; setMenu(null); tabsStore.closeOthers(id); }}>{t.shell.closeOtherTabs}</button>}
          </div>
        </>
      )}
    </div>
  );
}

function CompanyMenu({ rail }: { rail: boolean }) {
  const { t } = useT();
  const { ready, switchCompany } = useReady();
  const toast = useToast();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={t.nav.switchCompany} className={cn('flex min-w-0 items-center gap-2 rounded-md p-1 outline-none hover:bg-[var(--nav-hover)] focus-visible:outline-2 focus-visible:outline-[var(--nav-tile)]', !rail && 'flex-1')}>
          <span className="shrink-0 overflow-hidden rounded-md"><PaxMonogram size={28} tile="var(--nav-tile)" /></span>
          {!rail && <span className="min-w-0 flex-1 truncate text-start text-[13px] font-semibold">{ready.company.name}</span>}
          {!rail && <ChevronsUpDown className="size-3.5 shrink-0 text-[var(--nav-fg-2)]" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{t.nav.companies}</DropdownMenuLabel>
        {ready.companies.map((c) => (
          <DropdownMenuItem key={c.tenantId} onSelect={() => { if (c.tenantId !== ready.company.tenantId) switchCompany(c.tenantId).then(() => navigate('/'), (e: unknown) => toast(errorText(t, e), 'danger')); }}>
            <Check className={cn('size-4', c.tenantId !== ready.company.tenantId && 'invisible')} />{c.name}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* Context switcher (ADR-043): the company, portfolios, operational units and projects the person can see, in one
   searchable list; groups the company does not use are not shown, so a small company sees only its projects. */
function ContextSwitcher({ current, onNavigate }: { current: { kind: 'project' | 'unit' | 'portfolio'; id: string }; onNavigate?: () => void }) {
  const { t, lang } = useT();
  const projects = useProjects(); const units = useUnits(); const portfolios = usePortfolios();
  const [q, setQ] = useState('');
  const ql = q.trim().toLowerCase();
  const go = (path: string) => { navigate(path); onNavigate?.(); };
  const groups: { label: string; items: { id: string; code: string; name: string; sub?: string; icon: typeof Home; path: string }[] }[] = [
    { label: t.nav.portfolios, items: (portfolios.data?.items ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, icon: Briefcase, path: `/portfolios/${x.id}` })) },
    { label: t.nav.operations, items: (units.data?.items ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, sub: unitTypeName(x.type, lang), icon: unitIcon(x.type), path: `/u/${x.id}` })) },
    { label: t.nav.projects, items: (projects.data?.items ?? []).map((x) => ({ id: x.id, code: x.code, name: x.name, icon: FolderKanban, path: `/p/${x.id}` })) },
  ].map((g) => ({ ...g, items: g.items.filter((x) => !ql || `${x.code} ${x.name}`.toLowerCase().includes(ql)) })).filter((g) => g.items.length > 0);
  const cur = current.kind === 'project' ? projects.data?.items.find((x) => x.id === current.id)
    : current.kind === 'unit' ? units.data?.items.find((x) => x.id === current.id) : portfolios.data?.items.find((x) => x.id === current.id);
  const CurIcon = current.kind === 'project' ? FolderKanban : current.kind === 'portfolio' ? Briefcase : unitIcon((cur as { type?: string } | undefined)?.type ?? '');
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t.shell.switchContext} className="flex w-full items-center gap-2 rounded-md p-1 text-start hover:bg-[var(--nav-hover)]">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[var(--nav-hover)]"><CurIcon className="size-4" /></span>
          <span className="min-w-0 flex-1 leading-tight"><span className="block text-2xs text-[var(--nav-fg-2)]" dir="ltr">{cur?.code ?? '…'}</span><span className="block truncate text-[13px] font-semibold">{cur?.name ?? ''}</span></span>
          <ChevronDown className="size-3.5 text-[var(--nav-fg-2)]" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-1">
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.shell.findContext} className="mb-1 h-9 w-full rounded-lg border border-line bg-surface-2 px-2 text-sm outline-none focus:border-accent" />
        <button type="button" onClick={() => go('/')} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-surface-2"><Building2 className="size-4 text-fg-2" />{t.shell.company}</button>
        <div className="max-h-80 overflow-y-auto">
          {groups.map((g) => (
            <div key={g.label}>
              <div className="px-2 pb-0.5 pt-2 text-2xs font-medium text-fg-2">{g.label}</div>
              {g.items.map((x) => { const I = x.icon; return (
                <button key={x.id} type="button" onClick={() => go(x.path)} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-surface-2">
                  <I className="size-3.5 shrink-0 text-fg-2" /><span className="w-16 shrink-0 truncate text-xs text-fg-2" dir="ltr">{x.code}</span><span className="flex-1 truncate">{x.name}</span>
                  {x.sub && <span className="text-2xs text-fg-3">{x.sub}</span>}{x.id === current.id && <Check className="size-4 text-accent" />}
                </button>
              ); })}
            </div>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function QuickCreate() {
  const { t } = useT();
  const { can } = useReady();
  const items = [
    ...(can('workflow.general.submit') ? [{ label: t.shell.newRequest, run: () => navigate('/inbox', { new: '1' }) }] : []),
    ...(can('company-core.project.create') ? [{ label: t.shell.newProject, run: () => navigate('/projects', { new: '1' }) }] : []),
  ];
  if (!items.length) return null;
  return (
    <DropdownMenu>
      <Tooltip content={t.shell.quickCreate}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={t.shell.quickCreate} className="flex size-8 items-center justify-center rounded-md bg-[var(--nav-tile)] text-white hover:opacity-90"><Plus className="size-4" /></button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="start">{items.map((i) => <DropdownMenuItem key={i.label} onSelect={i.run}>{i.label}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function AdminMenu({ items, rail, onNavigate }: { items: Item[]; rail: boolean; onNavigate?: () => void }) {
  const { t } = useT();
  const active = items.some((i) => i.active);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <div><SideItem rail={rail} item={{ key: 'settings', label: t.nav.settings, icon: ShieldCheck, path: '', active }} onClick={() => undefined} /></div>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel>{t.shell.adminOnly}</DropdownMenuLabel>
        {items.map((i) => <DropdownMenuItem key={i.key} onSelect={() => { navigate(i.path); onNavigate?.(); }}><i.icon className="size-4" />{i.label}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu({ rail }: { rail: boolean }) {
  const { t } = useT();
  const prefs = usePrefs();
  const { ready, signOut } = useReady();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" aria-label={t.nav.account} className={cn('flex h-10 items-center gap-2 rounded-md px-2 text-start outline-none hover:bg-[var(--nav-hover)] focus-visible:outline-2 focus-visible:outline-[var(--nav-tile)]', rail && 'justify-center px-0')}>
          <Avatar name={avatarName(ready.user.displayName)} seed={ready.user.id} size={24} />
          {!rail && <span className="min-w-0 flex-1 leading-tight"><span className="block truncate text-[13px] font-medium">{ready.user.displayName}</span><span className="block truncate text-2xs text-[var(--nav-fg-2)]" dir="ltr">{ready.user.email}</span></span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-60">
        <DropdownMenuItem onSelect={() => navigate('/account')}><UserRound className="size-4" />{t.nav.account}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => navigate('/account/access')}><KeyRound className="size-4" />{t.shell.myAccess}</DropdownMenuItem>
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
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><Rows3 className="size-4" />{t.shell.density}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={prefs.density} onValueChange={(v) => prefs.set({ density: v as Density })}>
              <DropdownMenuRadioItem value="compact">{t.shell.compact}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="comfortable">{t.shell.comfortable}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}><LogOut className="size-4" />{t.auth.signOut}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------------------------------------------------------- top bar and mobile bar */

function TopBar({ crumbs, actions, onMenu, onSearch }: { crumbs: Crumb[]; actions?: ReactNode; onMenu: () => void; onSearch: () => void }) {
  const { t } = useT();
  const { ready } = useReady();
  const counts = useCounts();
  const all: Crumb[] = [{ label: ready.company.name, path: '/' }, ...crumbs];
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface px-3 md:px-4">
      <button type="button" onClick={onMenu} className="rounded-md p-1.5 hover:bg-surface-2 md:hidden" aria-label={t.nav.openMenu}><Menu className="size-5" /></button>
      <nav aria-label={t.nav.breadcrumb} className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
        {all.map((c, i) => (
          <span key={i} className={cn('flex min-w-0 items-center gap-1.5', i < all.length - 1 && 'hidden sm:flex')}>
            {i > 0 && <span className="text-fg-3" aria-hidden>/</span>}
            {c.path && i < all.length - 1
              ? <button type="button" onClick={() => navigate(c.path!)} className="truncate text-fg-2 hover:text-fg">{c.label}</button>
              : <span className={cn('truncate', i === all.length - 1 ? 'font-medium text-fg' : 'text-fg-2')}>{c.label}</span>}
          </span>
        ))}
      </nav>
      {actions}
      <button type="button" onClick={onSearch} className="hidden h-8 w-64 items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 text-xs text-fg-2 hover:border-line-strong lg:flex">
        <Search className="size-3.5" /><span className="flex-1 text-start">{t.shell.searchLong}</span><kbd className="rounded border border-line px-1 text-2xs" dir="ltr">⌘K</kbd>
      </button>
      <button type="button" onClick={onSearch} className="rounded-md p-1.5 hover:bg-surface-2 lg:hidden" aria-label={t.shell.search}><Search className="size-4" /></button>
      <Tooltip content={t.nav.inbox}>
        <button type="button" onClick={() => navigate('/inbox')} className="relative rounded-md p-1.5 hover:bg-surface-2" aria-label={t.nav.inbox}>
          <CheckCheck className="size-4" />{counts.inbox > 0 && <span className="num absolute -top-0.5 end-0 rounded-full bg-danger px-1 text-[9px] font-bold leading-[14px] text-white">{counts.inbox}</span>}
        </button>
      </Tooltip>
      <Tooltip content={t.nav.notifications}>
        <button type="button" onClick={() => navigate('/notifications')} className="relative rounded-md p-1.5 hover:bg-surface-2" aria-label={t.nav.notifications}>
          <Bell className="size-4" />{counts.unread > 0 && <span className="absolute end-1 top-1 size-2 rounded-full bg-accent ring-2 ring-surface" />}
        </button>
      </Tooltip>
    </header>
  );
}

function MobileBar({ onSearch }: { onSearch: () => void }) {
  const { t } = useT();
  const route = useRoute();
  const counts = useCounts();
  const first = route.segments[0];
  const items = [
    { k: 'home', icon: Home, l: t.shell.today, on: () => navigate('/'), active: first === undefined, count: 0 },
    { k: 'inbox', icon: CheckCheck, l: t.nav.inbox, on: () => navigate('/inbox'), active: first === 'inbox', count: counts.inbox },
    { k: 'projects', icon: FolderKanban, l: t.shell.projectsNav, on: () => navigate('/projects'), active: first === 'projects' || first === 'p', count: 0 },
    { k: 'search', icon: Search, l: t.shell.search.split(' ')[0]!, on: onSearch, active: false, count: 0 },
  ];
  return (
    <nav aria-label={t.nav.quickBar} className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-surface pb-safe md:hidden">
      {items.map((i) => (
        <button key={i.k} type="button" onClick={i.on} className={cn('relative flex flex-col items-center gap-0.5 py-2 text-2xs', i.active ? 'text-accent-text' : 'text-fg-2')}>
          <i.icon className="size-5" />{i.l}{i.count > 0 && <span className="num absolute top-1 ms-6 rounded-full bg-danger px-1 text-[9px] font-bold leading-[14px] text-white">{i.count}</span>}
        </button>
      ))}
    </nav>
  );
}

/* ---------------------------------------------------------------- command palette */

function Palette({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { t } = useT();
  const nav = useNav();
  const projects = useProjects();
  const units = useUnits(); const portfolios = usePortfolios();
  const { can } = useReady();
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const ql = q.trim().toLowerCase();
  const groups: { label: string; items: { label: string; run: () => void }[] }[] = [
    { label: t.shell.goTo, items: [...nav.work, ...nav.company, ...nav.admin].map((x) => ({ label: x.label, run: () => navigate(x.path, x.query) })) },
    { label: t.nav.projects, items: (projects.data?.items ?? []).map((p) => ({ label: `${p.code} · ${p.name}`, run: () => navigate(`/p/${p.id}`) })) },
    { label: t.nav.operations, items: (units.data?.items ?? []).map((u) => ({ label: `${u.code} · ${u.name}`, run: () => navigate(`/u/${u.id}`) })) },
    { label: t.nav.portfolios, items: (portfolios.data?.items ?? []).map((u) => ({ label: `${u.code} · ${u.name}`, run: () => navigate(`/portfolios/${u.id}`) })) },
    { label: t.shell.create, items: [
      ...(can('workflow.general.submit') ? [{ label: t.shell.newRequest, run: () => navigate('/inbox', { new: '1' }) }] : []),
      ...(can('company-core.project.create') ? [{ label: t.shell.newProject, run: () => navigate('/projects', { new: '1' }) }] : []),
    ] },
  ];
  const flat = groups.flatMap((g) => g.items.filter((x) => !ql || x.label.toLowerCase().includes(ql)).map((x) => ({ ...x, group: g.label })));
  const run = (k: number) => { const x = flat[k]; if (x) { x.run(); onOpenChange(false); setQ(''); } };
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) { setQ(''); setI(0); } }}>
      <DialogContent hideTitle title={t.shell.palette} closeLabel={t.shell.close} className="w-[min(640px,calc(100vw-32px))]">
        <div className="flex items-center gap-2 border-b border-line px-3">
          <Command className="size-4 text-fg-2" />
          <input autoFocus value={q} onChange={(e) => { setQ(e.target.value); setI(0); }} placeholder={t.shell.searchLong} className="h-12 flex-1 bg-transparent text-sm outline-none"
            onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((v) => Math.min(flat.length - 1, v + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI((v) => Math.max(0, v - 1)); } if (e.key === 'Enter') run(i); }} />
          <button type="button" onClick={() => onOpenChange(false)} aria-label={t.shell.close}><X className="size-4 text-fg-2" /></button>
        </div>
        <div className="max-h-[50vh] overflow-y-auto p-1">
          {flat.length === 0 && <p className="p-4 text-sm text-fg-2">{t.shell.noResults}</p>}
          {flat.map((x, k) => (
            <div key={`${x.group}:${x.label}`}>
              {(k === 0 || flat[k - 1]!.group !== x.group) && <div className="px-2 pb-1 pt-2 text-2xs font-medium text-fg-2">{x.group}</div>}
              <button type="button" onMouseEnter={() => setI(k)} onClick={() => run(k)} className={cn('flex w-full items-center rounded-md px-2 py-1.5 text-start text-sm', k === i ? 'bg-accent-soft text-accent-text' : 'hover:bg-surface-2')}>{x.label}</button>
            </div>
          ))}
        </div>
        <p className="flex items-center gap-1 border-t border-line px-3 py-1.5 text-2xs text-fg-2"><BookOpen className="size-3" />↑↓ Enter · Esc</p>
      </DialogContent>
    </Dialog>
  );
}
