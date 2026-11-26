import { useState, type ReactNode } from 'react';
import { createColumnHelper } from '@tanstack/react-table';
import {
  ArrowLeft, Bell, ChevronDown, Home, Inbox, LayoutGrid, ListTodo, PanelLeft, Plus, Search, Settings, ShieldCheck, Star, Pencil, Check,
  FolderKanban, CalendarDays, Maximize2, PanelRight, X,
} from 'lucide-react';
import { ME, MODULES, PEOPLE, PROJECTS, moduleById, projectById } from '@/data/core';
import { APPROVALS, TASKS } from '@/data/work';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { AppShell, MobileTopBar, RecordSheet, cn, layoutForWidth, useLayout, useShellLayout } from '@pax/ui';
import { DataTable } from '@pax/ui/table';
import { AiContextButton, AskPaxButton, SurfacesHelp } from '@pax/ui/ai';
import { AiPanelSlot, useAi } from '@/ai/ai-context';
import { useEffect } from 'react';
import { TODAY } from '@/lib/format';
import { Avatar, Badge, Code, Kbd } from '@pax/ui';
import { Button } from '@pax/ui';
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Segmented, Tabs, TabsContent, TabsList, TabsTrigger } from '@pax/ui';
import { Tooltip } from '@pax/ui';
import { Sidebar, SidebarSectionLabel, TopBar } from '@pax/ui';
import { Breadcrumbs, CompanySwitcher, NewMenu, NotificationsPopover, ProjectDot, ProjectSwitcher, UNREAD_COUNT, UserMenu } from '@/components/shell/common';
import { ApprovalsPopover, NavItem, TasksPopover, useInward } from '@/components/shell/nav';
import { useShell } from '@/components/shell/context';
import { ModuleIcon, DocStatusBadge } from '@/blocks/meta';
import { Panel } from '@/blocks/panel';
import { DASH_MODULES, DashboardBoard, type DashModule, type DashRole } from '@/blocks/dashboard';
import { FilterTabs, LauncherSearch, ModuleTable, ModuleTile, PinnedRecentStrip, useModuleFilter } from '@/blocks/launcher';
import { DailyReports, DocumentsList, ProjectApprovals, ProjectMetaRow, ProjectMetrics, ProjectTitle, TeamList, useCurrentProject } from '@/blocks/project';
import { CriticalTable, EvmTiles, LookAheadList, MilestoneList, MiniGantt, SCurve, SlipHeatmap } from '@/blocks/pc';
import { FinanceWorkbench, VoucherDetail } from '@/blocks/finance';
import { STATEMENTS_LIST, StatementDetail } from '@/blocks/record';
import { RoleDetail, RolesList, NewRoleButton } from '@/blocks/roles';
import type { FinanceDoc } from '@/data/finance';

/* Option A — Attio-inspired light enterprise: calm, table-centric, records with a side panel from the inline-end. */

function SidebarA({ collapsed, inDrawer }: { collapsed: boolean; inDrawer: boolean }) {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const shell = useShellLayout();
  const { setSearchOpen, pinned, activeModule, projectId, setProjectId } = useShell();
  const physicalInward = useInward();
  /** in the mobile drawer there is no room beside the sidebar: popovers open below their trigger */
  const inward = inDrawer ? 'bottom' : physicalInward;
  const go: typeof prefs.go = (...a) => { prefs.go(...a); shell.afterNavigate(); };
  const [projOpen, setProjOpen] = useState(true);
  const [favOpen, setFavOpen] = useState(true);
  const page = prefs.page;

  return (
    <Sidebar label={t.nav.mainNav} collapsed={collapsed} fluid={inDrawer}>
      <div className={cn('flex h-12 items-center gap-1 px-2', collapsed && 'justify-center')}>
        <CompanySwitcher collapsed={collapsed} />
        {inDrawer ? (
          <Button variant="ghost" size="icon-lg" aria-label={t.common.close} onClick={shell.closeDrawer}><X className="size-5" /></Button>
        ) : !collapsed && (
          <Tooltip content={t.nav.collapse} shortcut="[">
            <Button variant="ghost" size="icon-sm" aria-label={t.nav.collapse} onClick={shell.toggleSidebar}><PanelLeft className="size-4 flip-rtl" /></Button>
          </Tooltip>
        )}
      </div>

      <div className={cn('flex gap-1 px-2 pb-2', collapsed && 'flex-col items-center')}>
        {collapsed ? (
          <>
            <Tooltip content={t.nav.expand} side={physicalInward} shortcut="["><Button variant="ghost" size="icon-sm" aria-label={t.nav.expand} aria-expanded={false} onClick={shell.toggleSidebar}><PanelLeft className="size-4 flip-rtl" /></Button></Tooltip>
            <Tooltip content={t.nav.search} side={physicalInward} shortcut="/"><Button variant="ghost" size="icon-sm" aria-label={t.nav.search} onClick={() => setSearchOpen(true)}><Search className="size-4" /></Button></Tooltip>
            <NewMenu trigger={<Button variant="ghost" size="icon-sm" aria-label={t.nav.quickNew}><Plus className="size-4" /></Button>} />
          </>
        ) : (
          <>
            <button type="button" onClick={() => { shell.closeDrawer(); setSearchOpen(true); }} className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-fg-2 outline-none hover:border-line-strong focus-visible:outline-2 focus-visible:outline-focus">
              <Search className="size-4 shrink-0" /><span className="truncate">{t.nav.search}</span><span className="ms-auto flex gap-0.5"><Kbd>/</Kbd></span>
            </button>
            <NewMenu trigger={<Button variant="secondary" size="icon" aria-label={t.nav.quickNew}><Plus className="size-4" /></Button>} />
          </>
        )}
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3 scroll-thin">
        <div className="flex flex-col gap-px">
          <NavItem look="A" collapsed={collapsed} icon={<Home />} label={t.nav.home} active={page === 'dashboard'} onClick={() => go('dashboard')} />
          <TasksPopover side={inward} trigger={<NavItem look="A" collapsed={collapsed} icon={<ListTodo />} label={t.nav.myTasks} count={fmt.num(TASKS.filter((x) => !x.done).length)} />} />
          <ApprovalsPopover side={inward} trigger={<NavItem look="A" collapsed={collapsed} icon={<Inbox />} label={t.nav.approvals} count={fmt.num(APPROVALS.length)} countTone="accent" />} />
          <NotificationsPopover side={inward} trigger={<NavItem look="A" collapsed={collapsed} icon={<Bell />} label={t.nav.notifications} count={fmt.num(UNREAD_COUNT)} />} />
        </div>

        <div className="flex flex-col gap-px">
          {!collapsed && <SidebarSectionLabel>{t.nav.modules}</SidebarSectionLabel>}
          {pinned.map((id) => {
            const m = moduleById(id);
            const active = activeModule === id;
            return (
              <div key={id}>
                <NavItem look="A" collapsed={collapsed} icon={<ModuleIcon id={id} />} label={l(m.name)} active={active && page !== 'record'}
                  count={m.open ? fmt.num(m.open) : undefined}
                  onClick={() => go(id === 'project-controls' ? 'pc' : id === 'contracts' ? 'record' : id === 'finance' ? 'finance' : 'launcher')} />
                {active && !collapsed && (
                  <div className="mt-px flex flex-col gap-px" aria-label={t.nav.moduleNav}>
                    {m.sections.slice(0, 5).map((s, i) => (
                      <NavItem key={s.en} look="A" depth={1} label={l(s)} active={i === (id === 'contracts' ? 2 : 0)}
                        onClick={() => go(id === 'project-controls' ? 'pc' : id === 'contracts' ? 'record' : 'finance')} className="h-7" />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <NavItem look="A" collapsed={collapsed} icon={<LayoutGrid />} label={t.nav.allModules} active={page === 'launcher'} onClick={() => go('launcher')}
            trailing={<span className="num text-2xs text-fg-2s">{fmt.num(MODULES.length)}</span>} />
        </div>

        <Collapsible open={projOpen || collapsed} onOpenChange={setProjOpen} className="flex flex-col gap-px">
          {!collapsed && (
            <div className="flex h-7 items-center px-2">
              <CollapsibleTrigger className="flex items-center gap-1 rounded-sm text-xs font-medium text-fg-2s outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-focus">
                {t.nav.projects}<ChevronDown className={cn('size-3 transition-transform', !projOpen && '-rotate-90 rtl:rotate-90')} />
              </CollapsibleTrigger>
              <ProjectSwitcher trigger={<Button variant="ghost" size="icon-xs" className="ms-auto" aria-label={t.shell.selectProject}><Search className="size-3" /></Button>} />
            </div>
          )}
          <CollapsibleContent className="flex flex-col gap-px">
            {PROJECTS.slice(0, 4).map((p) => (
              <NavItem key={p.id} look="A" collapsed={collapsed} tooltip={l(p.name)} icon={<span className="flex size-4 items-center justify-center"><ProjectDot colour={p.colour} /></span>}
                label={l(p.name)} active={page === 'project' && (projectId ?? 'p101') === p.id}
                trailing={<Code className="text-2xs text-fg-2s">{p.code}</Code>}
                onClick={() => { setProjectId(p.id); go('project'); }} />
            ))}
          </CollapsibleContent>
        </Collapsible>

        {!collapsed && (
          <Collapsible open={favOpen} onOpenChange={setFavOpen} className="flex flex-col gap-px">
            <CollapsibleTrigger className="flex h-7 items-center gap-1 px-2 text-xs font-medium text-fg-2s outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-focus">
              {t.nav.favorites}<ChevronDown className={cn('size-3 transition-transform', !favOpen && '-rotate-90 rtl:rotate-90')} />
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-px">
              <NavItem look="A" icon={<Star />} label={t.nav.favVoucherViews} onClick={() => go('finance')} />
              <NavItem look="A" icon={<Star />} label={t.nav.favStatement} onClick={() => go('record')} active={page === 'record'} />
              <NavItem look="A" icon={<Star />} label={t.nav.favCritical} onClick={() => go('pc')} />
            </CollapsibleContent>
          </Collapsible>
        )}
      </nav>

      <div className="flex flex-col gap-px border-t border-line p-2">
        <NavItem look="A" collapsed={collapsed} icon={<ShieldCheck />} label={t.pages.roles} active={page === 'roles'} onClick={() => go('roles')} />
        <UserMenu side={collapsed ? inward : 'top'} trigger={
          <button type="button" className={cn('flex h-9 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus', collapsed ? 'justify-center' : 'px-2')} aria-label={t.shell.profile}>
            <Avatar name={l(PEOPLE[ME].name)} seed={ME} size={22} />
            {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{l(PEOPLE[ME].name)}</span><span className="block truncate text-xs text-fg-2s">{l(PEOPLE[ME].title)}</span></span>}
            {!collapsed && <Settings className="size-4 text-fg-2s" />}
          </button>
        } />
      </div>
    </Sidebar>
  );
}


function TopBarA({ crumbs, right }: { crumbs: Array<{ label: ReactNode; onClick?: () => void }>; right?: ReactNode }) {
  const { t, l, fmt } = useT();
  const { projectId, setSearchOpen } = useShell();
  const layout = useLayout();
  const ai = useAi();
  const askPax = <AskPaxButton labels={ai.labels} onClick={ai.toggle} active={ai.state.open} compact={layout === 'mobile'} />;
  if (layout === 'mobile') {
    // compact top bar: menu · company · search (command palette) · approvals inbox · avatar
    return (
      <MobileTopBar
        menuLabel={t.nav.openMenu}
        title={<CompanySwitcher className="max-w-full" />}
        actions={
          <>
            <Button variant="ghost" size="icon-lg" aria-label={t.nav.search} onClick={() => setSearchOpen(true)}><Search className="size-5" /></Button>
            {askPax}
            <ApprovalsPopover side="bottom" trigger={
              <Button variant="ghost" size="icon-lg" aria-label={`${t.nav.approvals} · ${fmt.num(APPROVALS.length)}`} className="relative">
                <Inbox className="size-5" />
                <span aria-hidden className="num absolute end-1 top-1 min-w-4 rounded-full bg-accent px-1 text-center text-2xs leading-4 text-on-accent">{fmt.num(APPROVALS.length)}</span>
              </Button>
            } />
            <UserMenu align="end" side="bottom" trigger={
              <button type="button" aria-label={t.shell.profile} className="flex size-10 items-center justify-center rounded-md outline-none hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus">
                <Avatar name={l(PEOPLE[ME].name)} seed={ME} size={26} />
              </button>
            } />
          </>
        }
      />
    );
  }
  return (
    <TopBar end={
      <>
        {right}
        {askPax}
        <SurfacesHelp labels={ai.labels} keys={{ search: '/', palette: '⌘K', ai: '⌘J' }} />
        <ProjectSwitcher align="end" trigger={
          <Button variant="ghost" size="sm" aria-label={t.shell.projectContext}>
            {projectId ? <ProjectDot colour={projectById(projectId).colour} /> : <FolderKanban className="size-3.5" />}
            <span className="max-w-40 truncate">{projectId ? l(projectById(projectId).name) : t.shell.allProjects}</span>
            <ChevronDown className="size-3 text-fg-2" />
          </Button>
        } />
      </>
    }>
      <Breadcrumbs items={crumbs} />
    </TopBar>
  );
}

/** Page gutter: 16 px on phones, 24 px from tablet up. */
const GUTTER = 'px-4 md:px-6';

/* ---------------------------------------------------------------- pages */

function DashboardA() {
  const { t, l, fmt } = useT();
  const [role, setRole] = useState<DashRole>('executive');
  const [mod, setMod] = useState<DashModule>('overview');
  const [editing, setEditing] = useState(false);
  return (
    <>
      <TopBarA crumbs={[{ label: t.nav.home }]} />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className={cn('mx-auto flex max-w-[1440px] flex-col gap-4 py-4 md:py-5', GUTTER)}>
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-[-0.01em]">{t.dashboard.greeting(l(PEOPLE[ME].name).split(' ')[0])}</h1>
              <p className="text-sm text-fg-2">{t.dashboard.subtitle(fmt.date(TODAY))}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 sm:ms-auto">
              <span className="text-xs text-fg-2">{t.dashboard.roleLabel}</span>
              <Segmented ariaLabel={t.dashboard.roleLabel} value={role} onChange={setRole}
                options={(['executive', 'pm', 'finance'] as DashRole[]).map((r) => ({ value: r, label: t.dashboard.roles[r] }))} />
              <Button variant={editing ? 'primary' : 'secondary'} size="sm" onClick={() => setEditing(!editing)}>
                {editing ? <Check className="size-3.5" /> : <Pencil className="size-3.5" />}{editing ? t.dashboard.doneEditing : t.dashboard.edit}
              </Button>
            </div>
          </div>
          <Tabs value={mod} onValueChange={(v) => setMod(v as DashModule)}>
            <TabsList aria-label={t.dashboard.moduleLabel} className="overflow-x-auto scrollbar-none">
              {DASH_MODULES.map((m) => (
                <TabsTrigger key={m} value={m}>{m !== 'overview' && <ModuleIcon id={m} />}{m === 'overview' ? t.dashboard.overview : l(moduleById(m).name)}</TabsTrigger>
              ))}
            </TabsList>
          </Tabs>
          <DashboardBoard role={role} mod={mod} editing={editing} />
        </div>
      </div>
    </>
  );
}

function LauncherA() {
  const { t, fmt } = useT();
  const f = useModuleFilter();
  const mobile = useLayout() === 'mobile';
  return (
    <>
      <TopBarA crumbs={[{ label: t.nav.home }, { label: t.launcher.title }]} />
      <div className={cn('flex min-h-0 flex-1 flex-col', mobile && 'overflow-y-auto scroll-thin')}>
        <div className={cn('flex flex-col gap-3 pt-4', GUTTER)}>
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <h1 className="text-xl font-semibold">{t.launcher.title}</h1>
            <span className="num text-sm text-fg-2">{t.launcher.subtitle(fmt.num(12), fmt.num(MODULES.filter((m) => m.status === 'entitled').length))}</span>
            <Button variant="ghost" size="sm" className="ms-auto">{t.launcher.manageSubscription}</Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm">
            <Badge tone="accent">{t.launcher.plan}</Badge>
            <span className="text-fg-2">{t.launcher.planNote}</span>
          </div>
          <PinnedRecentStrip />
          <div className="flex flex-wrap items-center gap-2 border-b border-line pb-2">
            <div className="max-w-full overflow-x-auto scrollbar-none"><FilterTabs filter={f.filter} setFilter={f.setFilter} counts /></div>
            <LauncherSearch q={f.q} setQ={f.setQ} className="w-full sm:ms-auto sm:w-64" />
          </div>
        </div>
        {mobile ? (
          <div className="flex flex-col gap-2 px-4 pb-6 pt-3">
            {f.rows.length ? f.rows.map((m) => <ModuleTile key={m.id} m={m} />) : <p className="py-10 text-center text-sm text-fg-2">{t.launcher.empty}</p>}
          </div>
        ) : (
          // tablet and narrow desktop: the table scrolls sideways, pin and name columns pinned at the inline-start
          <div role="region" aria-label={t.launcher.title} tabIndex={0} className={cn('min-h-0 flex-1 overflow-auto pb-6 scroll-thin', GUTTER)}>
            {f.rows.length ? <ModuleTable rows={f.rows} /> : <p className="py-10 text-center text-sm text-fg-2">{t.launcher.empty}</p>}
          </div>
        )}
      </div>
    </>
  );
}

function ProjectA() {
  const { t, l } = useT();
  const p = useCurrentProject();
  const tabs = ['overview', 'schedule', 'dailyReports', 'contracts', 'cost', 'documents', 'team'] as const;
  return (
    <>
      <TopBarA crumbs={[{ label: t.nav.projects }, { label: l(p.name) }]} />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className={cn('border-b border-line bg-surface pt-4', GUTTER)}>
          <ProjectTitle p={p} />
          <div className="mt-2 pb-1"><ProjectMetaRow p={p} /></div>
        </div>
        <Tabs defaultValue="overview">
          <TabsList className={cn('sticky top-0 z-10 overflow-x-auto bg-surface scrollbar-none', GUTTER)}>
            {tabs.map((k) => <TabsTrigger key={k} value={k}>{t.project.tabs[k]}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="overview" className="outline-none">
            <div className={cn('grid gap-4 py-4 md:py-5 xl:grid-cols-[1fr_320px]', GUTTER)}>
              <div className="flex min-w-0 flex-col gap-4">
                <ProjectMetrics p={p} />
                <Panel title={t.project.schedule} actions={<Button variant="ghost" size="xs">{t.project.viewSchedule}</Button>}><MiniGantt /></Panel>
                <DailyReports />
                <DocumentsList />
              </div>
              <div className="flex min-w-0 flex-col gap-4">
                <ProjectApprovals p={p} />
                <MilestoneList compact />
                <TeamList />
              </div>
            </div>
          </TabsContent>
          <TabsContent value="schedule" className={cn('flex flex-col gap-4 py-5 outline-none', GUTTER)}><Panel title={t.project.schedule}><MiniGantt /></Panel><CriticalTable /><LookAheadList /></TabsContent>
          <TabsContent value="dailyReports" className={cn('py-5 outline-none', GUTTER)}><DailyReports limit={10} /></TabsContent>
          <TabsContent value="contracts" className={cn('py-5 outline-none', GUTTER)}><StatementsTable onOpen={() => undefined} /></TabsContent>
          <TabsContent value="cost" className={cn('flex flex-col gap-4 py-5 outline-none', GUTTER)}><EvmTiles /><SCurve /></TabsContent>
          <TabsContent value="documents" className={cn('py-5 outline-none', GUTTER)}><DocumentsList /></TabsContent>
          <TabsContent value="team" className={cn('py-5 outline-none', GUTTER)}><TeamList /></TabsContent>
        </Tabs>
      </div>
    </>
  );
}

function FinanceA() {
  const { t, fmt } = useT();
  const ai = useAi();
  const [full, setFull] = useState<FinanceDoc | null>(null);
  if (full) {
    return (
      <>
        <TopBarA crumbs={[{ label: t.finance.moduleName }, { label: t.finance.title, onClick: () => setFull(null) }, { label: <Code>{full.number}</Code> }]} />
        <div className="flex min-h-0 flex-1 flex-col bg-surface"><VoucherDetail doc={full} page onClose={() => setFull(null)} /></div>
      </>
    );
  }
  return (
    <>
      <TopBarA crumbs={[{ label: t.finance.moduleName }, { label: t.finance.title }]} />
      <FinanceWorkbench variant="A" onOpenFull={setFull}
        headerSlot={(_, actions, layout) => (
          <div className={cn('flex items-center gap-2', layout === 'mobile' ? 'h-14 px-3' : 'h-14 px-5')}>
            <span className="flex size-7 shrink-0 items-center justify-center rounded-md border border-line bg-surface"><ModuleIcon id="finance" className="text-fg-2" /></span>
            <h1 className="min-w-0 truncate text-xl font-semibold">{t.finance.title}</h1>
            <span className="num text-sm text-fg-2">{fmt.num(48)}</span>
            <div className="ms-auto flex shrink-0 items-center gap-1.5">
              {layout !== 'mobile' && <AiContextButton onClick={() => ai.askAbout(t.ai.askInvoicesPrompt, 'invoices')}>{t.ai.askInvoices}</AiContextButton>}
              {actions}
            </div>
          </div>
        )} />
    </>
  );
}

function PcA() {
  const { t, l, fmt } = useT();
  const p = projectById('p101');
  const mobile = useLayout() === 'mobile';
  const ai = useAi();
  const dataDate = <Badge tone="neutral" variant="outline" icon={<CalendarDays />}>{t.pc.dataDate} {fmt.date('2026-11-25')}</Badge>;
  return (
    <>
      <TopBarA crumbs={[{ label: l(moduleById('project-controls').name) }, { label: l(p.name) }]} right={dataDate} />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className={cn('@container mx-auto flex max-w-[1440px] flex-col gap-4 py-4 md:py-5', GUTTER)}>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">{t.pc.title}</h1>
            <span className="text-sm text-fg-2">{l(p.name)} · {t.pc.baselineSel}</span>
            {mobile && dataDate}
            <AiContextButton className="sm:ms-auto" onClick={() => ai.askAbout(t.ai.explainDelayPrompt, 'critical')}>{t.ai.explainDelay}</AiContextButton>
          </div>
          <EvmTiles />
          {/* container queries: the columns follow the content width, which the docked Ask PAX panel narrows */}
          <div className="grid gap-4 @4xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <SCurve />
            <MilestoneList compact />
          </div>
          <CriticalTable />
          <div className="grid gap-4 @4xl:grid-cols-2">
            <SlipHeatmap />
            <LookAheadList />
          </div>
        </div>
      </div>
    </>
  );
}

type StatementRow = (typeof STATEMENTS_LIST)[number];

/** Client statements: the same DataTable as finance, without toolbar or footer (cards on mobile). */
function StatementsTable({ onOpen, openNumber }: { onOpen: (n: string) => void; openNumber?: string | null }) {
  const { t, l, fmt, lang } = useT();
  const ch = createColumnHelper<StatementRow>();
  const columns = [
    ch.accessor('number', { id: 'number', header: t.record.number, size: 150, meta: { label: t.record.number, sticky: true }, cell: ({ getValue }) => <Code className="font-medium">{getValue()}</Code> }),
    ch.accessor((s) => l(projectById(s.projectId).name), {
      id: 'project', header: t.record.project, size: 260, meta: { label: t.record.project },
      cell: ({ row }) => { const p = projectById(row.original.projectId); return <span className="flex min-w-0 items-center gap-1.5"><ProjectDot colour={p.colour} /><span className="truncate">{l(p.name)}</span></span>; },
    }),
    ch.accessor('period', { id: 'period', header: t.record.period, size: 160, meta: { label: t.record.period, kind: 'date' }, cell: ({ getValue }) => <span className="num text-fg-2">{fmt.monthLong(getValue())}</span> }),
    ch.accessor('amount', {
      id: 'net', header: t.record.net, size: 200, meta: { label: t.record.net, kind: 'amount' },
      cell: ({ getValue }) => <span className="num font-medium">{fmt.num(getValue())} <span className="text-2xs font-normal text-fg-2">{fmt.cur('IRR')}</span></span>,
    }),
    ch.accessor('status', { id: 'status', header: t.common.status, size: 150, meta: { label: t.common.status, kind: 'status' }, cell: ({ getValue }) => <DocStatusBadge status={getValue()} t={t} /> }),
  ];
  return (
    <div className="flex overflow-hidden rounded-lg border border-line bg-surface">
      <DataTable<StatementRow>
        data={STATEMENTS_LIST}
        columns={columns}
        getRowId={(s) => s.number}
        ariaLabel={t.record.listTitle}
        lang={lang}
        enableSelection={false}
        totals={false}
        enableCsv={false}
        activeRowId={openNumber}
        onActiveRowChange={(id) => id && onOpen(id)}
        card={{ title: 'project', subtitle: 'number', status: 'status', trailing: 'net', fields: ['period'] }}
        appearance={{ toolbar: 'none', headerBg: 'canvas', footer: false }}
      />
    </div>
  );
}

function RecordA() {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const mobile = useLayout() === 'mobile';
  const mode = prefs.sub === 'page' ? 'page' : 'sheet';
  // the statement opens beside the list on tablet and desktop; on phones the list comes first
  const [open, setOpen] = useState<string | null>(() => (typeof window !== 'undefined' && layoutForWidth(window.innerWidth) === 'mobile' ? null : 'CS-P101-004'));
  const setMode = (m: 'sheet' | 'page') => prefs.go('record', m === 'page' ? 'page' : '');
  const { setRecord } = useAi();
  // the open statement becomes the AI's record context
  useEffect(() => {
    setRecord(open || mode === 'page' ? { id: 'CS-P101-004', label: t.record.title } : null);
    return () => setRecord(null);
  }, [open, mode, setRecord, t]);
  const modeSwitch = <Segmented ariaLabel={t.record.mode} value={mode} onChange={setMode} options={[{ value: 'sheet', label: t.record.sheet, icon: <PanelRight className="flip-rtl" /> }, { value: 'page', label: t.record.page, icon: <Maximize2 /> }]} />;
  if (mode === 'page') {
    return (
      <>
        <TopBarA crumbs={[{ label: l(moduleById('contracts').name) }, { label: t.record.listTitle, onClick: () => setMode('sheet') }, { label: <Code>CS-P101-004</Code> }]} right={modeSwitch} />
        {mobile && (
          <div className="flex h-11 shrink-0 items-center border-b border-line bg-surface px-1">
            <Button variant="ghost" size="lg" onClick={() => setMode('sheet')}><ArrowLeft className="size-4 flip-rtl" />{t.record.viewInList}</Button>
          </div>
        )}
        <div className="flex min-h-0 flex-1 flex-col bg-surface"><StatementDetail mode="page" onToggleMode={() => setMode('sheet')} /></div>
      </>
    );
  }
  return (
    <>
      <TopBarA crumbs={[{ label: l(moduleById('contracts').name) }, { label: t.record.listTitle }]} right={modeSwitch} />
      <div className={cn('min-h-0 flex-1 overflow-y-auto py-4 scroll-thin', GUTTER)}>
        <div className="mb-3 flex items-baseline gap-2"><h1 className="text-xl font-semibold">{t.record.listTitle}</h1><span className="num text-sm text-fg-2">{fmt.num(STATEMENTS_LIST.length)}</span></div>
        <StatementsTable onOpen={setOpen} openNumber={open} />
      </div>
      <RecordSheet open={!!open} onOpenChange={(o) => !o && setOpen(null)} title={t.record.title} width={600}>
        <StatementDetail mode="sheet" onClose={() => setOpen(null)} onToggleMode={() => setMode('page')} />
      </RecordSheet>
    </>
  );
}

function RolesA() {
  const { t } = useT();
  const layout = useLayout();
  const [sel, setSel] = useState('finance-manager');
  // phones: list first, then the role on its own screen with a back button
  const [showDetail, setShowDetail] = useState(false);
  const mobile = layout === 'mobile';
  return (
    <>
      <TopBarA crumbs={[{ label: t.nav.companySettings }, { label: t.roles.title }]} />
      <div className="flex min-h-0 flex-1 flex-col">
        <div className={cn('flex flex-wrap items-center gap-2 py-3', GUTTER)}>
          <div className="min-w-0"><h1 className="text-xl font-semibold">{t.roles.title}</h1><p className="text-sm text-fg-2">{t.roles.subtitle}</p></div>
          <div className="ms-auto"><NewRoleButton /></div>
        </div>
        {mobile ? (
          <div className="flex min-h-0 flex-1 flex-col border-t border-line bg-surface">
            {showDetail ? (
              <>
                <div className="flex h-11 shrink-0 items-center border-b border-line px-1">
                  <Button variant="ghost" size="lg" onClick={() => setShowDetail(false)}><ArrowLeft className="size-4 flip-rtl" />{t.roles.title}</Button>
                </div>
                <RoleDetail key={sel} roleId={sel} />
              </>
            ) : (
              <RolesList selected={sel} onSelect={(id) => { setSel(id); setShowDetail(true); }} />
            )}
          </div>
        ) : (
          <div className={cn('mb-4 flex min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-surface', layout === 'tablet' ? 'mx-4' : 'mx-6')}>
            <div className={cn('flex shrink-0 flex-col border-e border-line', layout === 'tablet' ? 'w-56' : 'w-64')}><RolesList selected={sel} onSelect={setSel} /></div>
            <RoleDetail key={sel} roleId={sel} />
          </div>
        )}
      </div>
    </>
  );
}

export function OptionA() {
  const prefs = usePrefs();
  const { t } = useT();
  const Page = { dashboard: DashboardA, launcher: LauncherA, project: ProjectA, finance: FinanceA, pc: PcA, record: RecordA, roles: RolesA }[prefs.page];
  return (
    <AppShell
      collapsed={prefs.collapsed.A}
      onToggleCollapsed={prefs.toggleCollapsed}
      navLabel={t.nav.mainNav}
      mainLabel={t.pages[prefs.page]}
      sidebar={({ collapsed, inDrawer }) => <SidebarA collapsed={collapsed} inDrawer={inDrawer} />}
      end={<AiPanelSlot />}
    >
      <Page />
    </AppShell>
  );
}
