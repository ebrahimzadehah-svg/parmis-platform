import { useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Bell, ChevronDown, Home, Inbox, LayoutGrid, ListTodo, PanelLeft, Plus, Search, Settings, ShieldCheck, Star, Pencil, Check,
  FolderKanban, CalendarDays, Maximize2, PanelRight,
} from 'lucide-react';
import { ME, MODULES, PEOPLE, PROJECTS, moduleById, projectById } from '@/data/core';
import { APPROVALS, TASKS } from '@/data/work';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/cn';
import { TODAY } from '@/lib/format';
import { Avatar, Badge, Code, Kbd } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Segmented, Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { SheetContent, Tooltip } from '@/components/ui/overlays';
import { Breadcrumbs, CompanySwitcher, NewMenu, NotificationsPopover, ProjectDot, ProjectSwitcher, UNREAD_COUNT, UserMenu } from '@/components/shell/common';
import { ApprovalsPopover, NavItem, TasksPopover, useInward } from '@/components/shell/nav';
import { useShell } from '@/components/shell/context';
import { ModuleIcon, DocStatusBadge } from '@/blocks/meta';
import { Panel } from '@/blocks/panel';
import { DASH_MODULES, DashboardBoard, type DashModule, type DashRole } from '@/blocks/dashboard';
import { FilterTabs, LauncherSearch, ModuleTable, PinnedRecentStrip, useModuleFilter } from '@/blocks/launcher';
import { DailyReports, DocumentsList, ProjectApprovals, ProjectMetaRow, ProjectMetrics, ProjectTitle, TeamList, useCurrentProject } from '@/blocks/project';
import { CriticalTable, EvmTiles, LookAheadList, MilestoneList, MiniGantt, SCurve, SlipHeatmap } from '@/blocks/pc';
import { FinanceWorkbench, VoucherDetail } from '@/blocks/finance';
import { STATEMENTS_LIST, StatementDetail } from '@/blocks/record';
import { RoleDetail, RolesList, NewRoleButton } from '@/blocks/roles';
import type { FinanceDoc } from '@/data/finance';

/* Option A — Attio-inspired light enterprise: calm, table-centric, records with a side panel from the inline-end. */

function SidebarA() {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const { setPaletteOpen, pinned, activeModule, projectId, setProjectId } = useShell();
  const collapsed = prefs.collapsed.A;
  const inward = useInward();
  const [projOpen, setProjOpen] = useState(true);
  const [favOpen, setFavOpen] = useState(true);
  const page = prefs.page;

  return (
    <aside aria-label={t.nav.mainNav} className={cn('flex h-full shrink-0 flex-col border-e border-line bg-sidebar transition-[width] duration-150', collapsed ? 'w-[52px]' : 'w-60')}>
      <div className={cn('flex h-12 items-center gap-1 px-2', collapsed && 'justify-center')}>
        <CompanySwitcher collapsed={collapsed} />
        {!collapsed && (
          <Tooltip content={t.nav.collapse} shortcut="[">
            <Button variant="ghost" size="icon-sm" aria-label={t.nav.collapse} onClick={prefs.toggleCollapsed}><PanelLeft className="size-4 flip-rtl" /></Button>
          </Tooltip>
        )}
      </div>

      <div className={cn('flex gap-1 px-2 pb-2', collapsed && 'flex-col items-center')}>
        {collapsed ? (
          <>
            <Tooltip content={t.nav.expand} side={inward} shortcut="["><Button variant="ghost" size="icon-sm" aria-label={t.nav.expand} onClick={prefs.toggleCollapsed}><PanelLeft className="size-4 flip-rtl" /></Button></Tooltip>
            <Tooltip content={t.nav.search} side={inward} shortcut="⌘K"><Button variant="ghost" size="icon-sm" aria-label={t.nav.search} onClick={() => setPaletteOpen(true)}><Search className="size-4" /></Button></Tooltip>
            <NewMenu trigger={<Button variant="ghost" size="icon-sm" aria-label={t.nav.quickNew}><Plus className="size-4" /></Button>} />
          </>
        ) : (
          <>
            <button type="button" onClick={() => setPaletteOpen(true)} className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md border border-line bg-surface px-2 text-sm text-fg-2 outline-none hover:border-line-strong focus-visible:outline-2 focus-visible:outline-focus">
              <Search className="size-4 shrink-0" /><span className="truncate">{t.nav.search}</span><span className="ms-auto flex gap-0.5"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
            </button>
            <NewMenu trigger={<Button variant="secondary" size="icon" aria-label={t.nav.quickNew}><Plus className="size-4" /></Button>} />
          </>
        )}
      </div>

      <nav className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3 scroll-thin">
        <div className="flex flex-col gap-px">
          <NavItem look="A" collapsed={collapsed} icon={<Home />} label={t.nav.home} active={page === 'dashboard'} onClick={() => prefs.go('dashboard')} />
          <TasksPopover side={inward} trigger={<NavItem look="A" collapsed={collapsed} icon={<ListTodo />} label={t.nav.myTasks} count={fmt.num(TASKS.filter((x) => !x.done).length)} />} />
          <ApprovalsPopover side={inward} trigger={<NavItem look="A" collapsed={collapsed} icon={<Inbox />} label={t.nav.approvals} count={fmt.num(APPROVALS.length)} countTone="accent" />} />
          <NotificationsPopover side={inward} trigger={<NavItem look="A" collapsed={collapsed} icon={<Bell />} label={t.nav.notifications} count={fmt.num(UNREAD_COUNT)} />} />
        </div>

        <div className="flex flex-col gap-px">
          {!collapsed && <p className="flex h-7 items-center px-2 text-xs font-medium text-fg-2s">{t.nav.modules}</p>}
          {pinned.map((id) => {
            const m = moduleById(id);
            const active = activeModule === id;
            return (
              <div key={id}>
                <NavItem look="A" collapsed={collapsed} icon={<ModuleIcon id={id} />} label={l(m.name)} active={active && page !== 'record'}
                  count={m.open ? fmt.num(m.open) : undefined}
                  onClick={() => prefs.go(id === 'project-controls' ? 'pc' : id === 'contracts' ? 'record' : id === 'finance' ? 'finance' : 'launcher')} />
                {active && !collapsed && (
                  <div className="mt-px flex flex-col gap-px" aria-label={t.nav.moduleNav}>
                    {m.sections.slice(0, 5).map((s, i) => (
                      <NavItem key={s.en} look="A" depth={1} label={l(s)} active={i === (id === 'contracts' ? 2 : 0)}
                        onClick={() => prefs.go(id === 'project-controls' ? 'pc' : id === 'contracts' ? 'record' : 'finance')} className="h-7" />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <NavItem look="A" collapsed={collapsed} icon={<LayoutGrid />} label={t.nav.allModules} active={page === 'launcher'} onClick={() => prefs.go('launcher')}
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
                onClick={() => { setProjectId(p.id); prefs.go('project'); }} />
            ))}
          </CollapsibleContent>
        </Collapsible>

        {!collapsed && (
          <Collapsible open={favOpen} onOpenChange={setFavOpen} className="flex flex-col gap-px">
            <CollapsibleTrigger className="flex h-7 items-center gap-1 px-2 text-xs font-medium text-fg-2s outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-focus">
              {t.nav.favorites}<ChevronDown className={cn('size-3 transition-transform', !favOpen && '-rotate-90 rtl:rotate-90')} />
            </CollapsibleTrigger>
            <CollapsibleContent className="flex flex-col gap-px">
              <NavItem look="A" icon={<Star />} label={t.nav.favVoucherViews} onClick={() => prefs.go('finance')} />
              <NavItem look="A" icon={<Star />} label={t.nav.favStatement} onClick={() => prefs.go('record')} active={page === 'record'} />
              <NavItem look="A" icon={<Star />} label={t.nav.favCritical} onClick={() => prefs.go('pc')} />
            </CollapsibleContent>
          </Collapsible>
        )}
      </nav>

      <div className="flex flex-col gap-px border-t border-line p-2">
        <NavItem look="A" collapsed={collapsed} icon={<ShieldCheck />} label={t.pages.roles} active={page === 'roles'} onClick={() => prefs.go('roles')} />
        <UserMenu side={collapsed ? inward : 'top'} trigger={
          <button type="button" className={cn('flex h-9 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus', collapsed ? 'justify-center' : 'px-2')} aria-label={t.shell.profile}>
            <Avatar name={l(PEOPLE[ME].name)} seed={ME} size={22} />
            {!collapsed && <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{l(PEOPLE[ME].name)}</span><span className="block truncate text-xs text-fg-2s">{l(PEOPLE[ME].title)}</span></span>}
            {!collapsed && <Settings className="size-4 text-fg-2s" />}
          </button>
        } />
      </div>
    </aside>
  );
}

function TopBarA({ crumbs, right }: { crumbs: Array<{ label: React.ReactNode; onClick?: () => void }>; right?: React.ReactNode }) {
  const { t, l } = useT();
  const { projectId } = useShell();
  return (
    <div className="flex h-11 shrink-0 items-center gap-2 border-b border-line bg-surface px-4">
      <Breadcrumbs items={crumbs} />
      <div className="ms-auto flex items-center gap-1.5">
        {right}
        <ProjectSwitcher align="end" trigger={
          <Button variant="ghost" size="sm" aria-label={t.shell.projectContext}>
            {projectId ? <ProjectDot colour={projectById(projectId).colour} /> : <FolderKanban className="size-3.5" />}
            <span className="max-w-40 truncate">{projectId ? l(projectById(projectId).name) : t.shell.allProjects}</span>
            <ChevronDown className="size-3 text-fg-2" />
          </Button>
        } />
      </div>
    </div>
  );
}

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
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-6 py-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-0">
              <h1 className="text-xl font-semibold tracking-[-0.01em]">{t.dashboard.greeting(l(PEOPLE[ME].name).split(' ')[0])}</h1>
              <p className="text-sm text-fg-2">{t.dashboard.subtitle(fmt.date(TODAY))}</p>
            </div>
            <div className="ms-auto flex flex-wrap items-center gap-2">
              <span className="text-xs text-fg-2">{t.dashboard.roleLabel}</span>
              <Segmented ariaLabel={t.dashboard.roleLabel} value={role} onChange={setRole}
                options={(['executive', 'pm', 'finance'] as DashRole[]).map((r) => ({ value: r, label: t.dashboard.roles[r] }))} />
              <Button variant={editing ? 'primary' : 'secondary'} size="sm" onClick={() => setEditing(!editing)}>
                {editing ? <Check className="size-3.5" /> : <Pencil className="size-3.5" />}{editing ? t.dashboard.doneEditing : t.dashboard.edit}
              </Button>
            </div>
          </div>
          <Tabs value={mod} onValueChange={(v) => setMod(v as DashModule)}>
            <TabsList aria-label={t.dashboard.moduleLabel}>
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
  return (
    <>
      <TopBarA crumbs={[{ label: t.nav.home }, { label: t.launcher.title }]} />
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex flex-col gap-3 px-6 pt-4">
          <div className="flex items-baseline gap-2">
            <h1 className="text-xl font-semibold">{t.launcher.title}</h1>
            <span className="num text-sm text-fg-2">{t.launcher.subtitle(fmt.num(12), fmt.num(MODULES.filter((m) => m.status === 'entitled').length))}</span>
            <Button variant="ghost" size="sm" className="ms-auto">{t.launcher.manageSubscription}</Button>
          </div>
          <div className="flex items-center gap-2 rounded-md border border-line bg-surface px-3 py-2 text-sm">
            <Badge tone="accent">{t.launcher.plan}</Badge>
            <span className="text-fg-2">{t.launcher.planNote}</span>
          </div>
          <PinnedRecentStrip />
          <div className="flex items-center gap-2 border-b border-line pb-2">
            <FilterTabs filter={f.filter} setFilter={f.setFilter} counts />
            <LauncherSearch q={f.q} setQ={f.setQ} className="ms-auto w-64" />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-6 pb-6 scroll-thin">
          {f.rows.length ? <ModuleTable rows={f.rows} /> : <p className="py-10 text-center text-sm text-fg-2">{t.launcher.empty}</p>}
        </div>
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
        <div className="border-b border-line bg-surface px-6 pt-4">
          <ProjectTitle p={p} />
          <div className="mt-2"><ProjectMetaRow p={p} /></div>
        </div>
        <Tabs defaultValue="overview">
          <TabsList className="sticky top-0 z-10 bg-surface px-6">
            {tabs.map((k) => <TabsTrigger key={k} value={k}>{t.project.tabs[k]}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="overview" className="outline-none">
            <div className="grid gap-4 px-6 py-5 xl:grid-cols-[1fr_320px]">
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
          <TabsContent value="schedule" className="flex flex-col gap-4 px-6 py-5 outline-none"><Panel title={t.project.schedule}><MiniGantt /></Panel><CriticalTable /><LookAheadList /></TabsContent>
          <TabsContent value="dailyReports" className="px-6 py-5 outline-none"><DailyReports limit={10} /></TabsContent>
          <TabsContent value="contracts" className="px-6 py-5 outline-none"><StatementsTable onOpen={() => undefined} /></TabsContent>
          <TabsContent value="cost" className="flex flex-col gap-4 px-6 py-5 outline-none"><EvmTiles /><SCurve /></TabsContent>
          <TabsContent value="documents" className="px-6 py-5 outline-none"><DocumentsList /></TabsContent>
          <TabsContent value="team" className="px-6 py-5 outline-none"><TeamList /></TabsContent>
        </Tabs>
      </div>
    </>
  );
}

function FinanceA() {
  const { t, fmt } = useT();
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
        headerSlot={(_, actions) => (
          <div className="flex h-14 items-center gap-2 px-5">
            <span className="flex size-7 items-center justify-center rounded-md border border-line bg-surface"><ModuleIcon id="finance" className="text-fg-2" /></span>
            <h1 className="text-xl font-semibold">{t.finance.title}</h1>
            <span className="num text-sm text-fg-2">{fmt.num(48)}</span>
            <div className="ms-auto flex items-center gap-1.5">{actions}</div>
          </div>
        )} />
    </>
  );
}

function PcA() {
  const { t, l, fmt } = useT();
  const p = projectById('p101');
  return (
    <>
      <TopBarA crumbs={[{ label: l(moduleById('project-controls').name) }, { label: l(p.name) }]} right={<Badge tone="neutral" variant="outline" icon={<CalendarDays />}>{t.pc.dataDate} {fmt.date('2026-11-25')}</Badge>} />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-6 py-5">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold">{t.pc.title}</h1>
            <span className="text-sm text-fg-2">{l(p.name)} · {t.pc.baselineSel}</span>
          </div>
          <EvmTiles />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <SCurve />
            <MilestoneList compact />
          </div>
          <CriticalTable />
          <div className="grid gap-4 xl:grid-cols-2">
            <SlipHeatmap />
            <LookAheadList />
          </div>
        </div>
      </div>
    </>
  );
}

function StatementsTable({ onOpen, openNumber }: { onOpen: (n: string) => void; openNumber?: string | null }) {
  const { t, l, fmt } = useT();
  return (
    <div className="overflow-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[760px] border-separate border-spacing-0" style={{ fontSize: 'var(--fs-table)' }}>
        <thead><tr className="text-xs text-fg-2">
          <th className="h-8 border-b border-line bg-canvas ps-4 text-start font-medium">{t.record.number}</th>
          <th className="h-8 border-b border-line bg-canvas text-start font-medium">{t.record.project}</th>
          <th className="h-8 border-b border-line bg-canvas text-start font-medium">{t.record.period}</th>
          <th className="h-8 border-b border-line bg-canvas text-end font-medium">{t.record.net}</th>
          <th className="h-8 border-b border-line bg-canvas pe-4 ps-6 text-start font-medium">{t.common.status}</th>
        </tr></thead>
        <tbody>
          {STATEMENTS_LIST.map((s) => {
            const p = projectById(s.projectId);
            return (
              <tr key={s.number} onClick={() => onOpen(s.number)} className={cn('h-row cursor-default', openNumber === s.number ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                <td className="border-b border-line ps-4"><Code className="font-medium">{s.number}</Code></td>
                <td className="border-b border-line"><span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.name)}</span></td>
                <td className="num border-b border-line text-fg-2">{fmt.monthLong(s.period)}</td>
                <td className="num border-b border-line text-end font-medium">{fmt.num(s.amount)} <span className="text-2xs font-normal text-fg-2">{fmt.cur('IRR')}</span></td>
                <td className="border-b border-line pe-4 ps-6"><DocStatusBadge status={s.status} t={t} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RecordA() {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const mode = prefs.sub === 'page' ? 'page' : 'sheet';
  const [open, setOpen] = useState<string | null>('CS-P101-004');
  const setMode = (m: 'sheet' | 'page') => prefs.go('record', m === 'page' ? 'page' : '');
  const modeSwitch = <Segmented ariaLabel={t.record.mode} value={mode} onChange={setMode} options={[{ value: 'sheet', label: t.record.sheet, icon: <PanelRight className="flip-rtl" /> }, { value: 'page', label: t.record.page, icon: <Maximize2 /> }]} />;
  if (mode === 'page') {
    return (
      <>
        <TopBarA crumbs={[{ label: l(moduleById('contracts').name) }, { label: t.record.listTitle, onClick: () => setMode('sheet') }, { label: <Code>CS-P101-004</Code> }]} right={modeSwitch} />
        <div className="flex min-h-0 flex-1 flex-col bg-surface"><StatementDetail mode="page" onToggleMode={() => setMode('sheet')} /></div>
      </>
    );
  }
  return (
    <>
      <TopBarA crumbs={[{ label: l(moduleById('contracts').name) }, { label: t.record.listTitle }]} right={modeSwitch} />
      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4 scroll-thin">
        <div className="mb-3 flex items-baseline gap-2"><h1 className="text-xl font-semibold">{t.record.listTitle}</h1><span className="num text-sm text-fg-2">{fmt.num(STATEMENTS_LIST.length)}</span></div>
        <StatementsTable onOpen={setOpen} openNumber={open} />
      </div>
      <DialogPrimitive.Root open={!!open} onOpenChange={(o) => !o && setOpen(null)} modal={false}>
        <SheetContent title={t.record.title} width={600} modal={false}>
          <StatementDetail mode="sheet" onClose={() => setOpen(null)} onToggleMode={() => setMode('page')} />
        </SheetContent>
      </DialogPrimitive.Root>
    </>
  );
}

function RolesA() {
  const { t } = useT();
  const [sel, setSel] = useState('finance-manager');
  return (
    <>
      <TopBarA crumbs={[{ label: t.nav.companySettings }, { label: t.roles.title }]} />
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-6 py-3">
          <div><h1 className="text-xl font-semibold">{t.roles.title}</h1><p className="text-sm text-fg-2">{t.roles.subtitle}</p></div>
          <div className="ms-auto"><NewRoleButton /></div>
        </div>
        <div className="mx-6 mb-4 flex min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-surface">
          <div className="flex w-64 shrink-0 flex-col border-e border-line"><RolesList selected={sel} onSelect={setSel} /></div>
          <RoleDetail key={sel} roleId={sel} />
        </div>
      </div>
    </>
  );
}

export function OptionA() {
  const { page } = usePrefs();
  const Page = { dashboard: DashboardA, launcher: LauncherA, project: ProjectA, finance: FinanceA, pc: PcA, record: RecordA, roles: RolesA }[page];
  return (
    <div className="flex h-full bg-canvas">
      <SidebarA />
      <main className="flex min-w-0 flex-1 flex-col" aria-label={useT().t.pages[page]}>
        <Page />
      </main>
    </div>
  );
}

