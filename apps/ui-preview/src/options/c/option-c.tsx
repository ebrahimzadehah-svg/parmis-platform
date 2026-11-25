import { useState, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Bell, ChevronRight, Grip, Home, Inbox, LayoutGrid, ListTodo, PanelLeft, Plus, Search, ShieldCheck, Check, Pencil,
  List, Kanban, Table2, ChartGantt, CalendarDays, Maximize2, PanelRight, Users, FileText, ClipboardList, Landmark, FilePen, Gauge,
  Settings, Building, KeyRound, CreditCard, Workflow,
} from 'lucide-react';
import { ME, MODULES, PEOPLE, PROJECTS, RECENT_MODULES, moduleById, projectById, type ModuleId } from '@/data/core';
import { APPROVALS, TASKS } from '@/data/work';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/cn';
import { TODAY } from '@/lib/format';
import { Avatar, Badge, Code, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger, Segmented, Select } from '@/components/ui/controls';
import { Popover, PopoverContent, PopoverTrigger, SheetContent, Tooltip } from '@/components/ui/overlays';
import { Breadcrumbs, CompanySwitcher, NewMenu, NotificationsPopover, ProjectDot, ProjectSwitcher, UNREAD_COUNT, UserMenu } from '@/components/shell/common';
import { ApprovalsPopover, NavItem, TasksPopover, useInward } from '@/components/shell/nav';
import { useShell } from '@/components/shell/context';
import { DocStatusBadge, ModuleIcon } from '@/blocks/meta';
import { Panel } from '@/blocks/panel';
import { DASH_MODULES, DashboardBoard, type DashModule, type DashRole } from '@/blocks/dashboard';
import { FilterTabs, LauncherSearch, ModuleTile, openModule, useModuleFilter } from '@/blocks/launcher';
import { DailyReports, DocumentsList, ProjectApprovals, ProjectMetrics, ProjectTitle, TeamList, useCurrentProject, ProjectMetaRow } from '@/blocks/project';
import { CriticalTable, EvmTiles, LookAheadList, MilestoneList, MiniGantt, SCurve, SlipHeatmap } from '@/blocks/pc';
import { FinanceWorkbench, VoucherDetail, type CView } from '@/blocks/finance';
import { STATEMENTS_LIST, StatementDetail } from '@/blocks/record';
import { NewRoleButton, RoleDetail, RolesList } from '@/blocks/roles';
import type { FinanceDoc } from '@/data/finance';

/* Option C — Plane-inspired modular workspace: workspace → modules → projects in the sidebar, collapsible module
   groups, projects with their own sub-navigation, a module launcher grid popover, view switcher + Display. */

const PROJECT_SUBS = [
  { k: 'overview', icon: Gauge }, { k: 'schedule', icon: ChartGantt }, { k: 'dailyReports', icon: ClipboardList }, { k: 'contracts', icon: FilePen },
  { k: 'cost', icon: Landmark }, { k: 'documents', icon: FileText }, { k: 'team', icon: Users },
] as const;
type ProjectSub = (typeof PROJECT_SUBS)[number]['k'];

const modulePage = (id: ModuleId) => (id === 'project-controls' ? 'pc' : id === 'contracts' ? 'record' : id === 'finance' ? 'finance' : 'launcher');

function LauncherGrid({ trigger }: { trigger: ReactNode }) {
  const { t, l } = useT();
  const prefs = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="end" className="w-[560px] max-w-[calc(100vw-24px)] p-3">
        <p className="mb-2 flex items-center text-sm font-semibold">{t.c.launchTitle}
          <Button variant="link" size="sm" className="ms-auto text-xs" onClick={() => { setOpen(false); prefs.go('launcher'); }}>{t.c.browse}</Button>
        </p>
        <div className="grid grid-cols-3 gap-1">
          {MODULES.map((m) => (
            <button key={m.id} type="button" disabled={m.status !== 'entitled'} onClick={() => { setOpen(false); openModule(m, prefs.go); }}
              className="flex items-start gap-2 rounded-md p-2 text-start outline-none hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-focus disabled:opacity-55">
              <span className={cn('mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-md border border-line', m.status === 'entitled' ? 'bg-accent-soft text-accent-text' : 'text-fg-2')}><ModuleIcon id={m.id} className="size-3.5" /></span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{l(m.name)}</span>
                <span className="line-clamp-2 text-2xs leading-4 text-fg-2">{m.status === 'entitled' ? l(m.desc) : t.launcher.status[m.status]}</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SidebarC() {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const { setPaletteOpen, pinned, activeModule, projectId, setProjectId } = useShell();
  const collapsed = prefs.collapsed.C;
  const inward = useInward();
  const page = prefs.page;
  const [openMods, setOpenMods] = useState<ModuleId[]>(['finance']);
  const [openProj, setOpenProj] = useState<string[]>(['p101']);
  const currentProject = projectId ?? 'p101';

  return (
    <aside aria-label={t.nav.mainNav} className={cn('flex h-full shrink-0 flex-col border-e border-line bg-sidebar transition-[width] duration-150', collapsed ? 'w-[52px]' : 'w-64')}>
      <div className={cn('flex h-12 items-center gap-1 border-b border-line px-2', collapsed && 'justify-center')}>
        <CompanySwitcher collapsed={collapsed} />
        {!collapsed && <Tooltip content={t.nav.collapse} shortcut="["><Button variant="ghost" size="icon-sm" aria-label={t.nav.collapse} onClick={prefs.toggleCollapsed}><PanelLeft className="size-4 flip-rtl" /></Button></Tooltip>}
      </div>
      <div className={cn('flex gap-1.5 p-2', collapsed && 'flex-col items-center')}>
        {collapsed ? (
          <>
            <Tooltip content={t.nav.expand} side={inward}><Button variant="ghost" size="icon-sm" aria-label={t.nav.expand} onClick={prefs.toggleCollapsed}><PanelLeft className="size-4 flip-rtl" /></Button></Tooltip>
            <NewMenu trigger={<Button variant="primary" size="icon-sm" aria-label={t.nav.quickNew}><Plus className="size-4" /></Button>} />
            <Tooltip content={t.nav.search} side={inward}><Button variant="ghost" size="icon-sm" aria-label={t.nav.search} onClick={() => setPaletteOpen(true)}><Search className="size-4" /></Button></Tooltip>
          </>
        ) : (
          <>
            <NewMenu trigger={<Button variant="primary" size="md" className="flex-1 justify-start"><Plus className="size-4" />{t.shell.newMenu}</Button>} />
            <Tooltip content={t.nav.search} shortcut="⌘K"><Button variant="secondary" size="icon" aria-label={t.nav.search} onClick={() => setPaletteOpen(true)}><Search className="size-4" /></Button></Tooltip>
          </>
        )}
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 pb-3 scroll-thin">
        <div className="flex flex-col gap-px">
          {!collapsed && <p className="flex h-7 items-center px-2 text-xs font-semibold text-fg-2s">{t.nav.yourWork}</p>}
          <NavItem look="C" collapsed={collapsed} icon={<Home />} label={t.nav.home} active={page === 'dashboard'} onClick={() => prefs.go('dashboard')} />
          <TasksPopover side={inward} trigger={<NavItem look="C" collapsed={collapsed} icon={<ListTodo />} label={t.nav.myTasks} count={fmt.num(TASKS.filter((x) => !x.done).length)} />} />
          <ApprovalsPopover side={inward} trigger={<NavItem look="C" collapsed={collapsed} icon={<Inbox />} label={t.nav.approvals} count={fmt.num(APPROVALS.length)} countTone="accent" />} />
          <NotificationsPopover side={inward} trigger={<NavItem look="C" collapsed={collapsed} icon={<Bell />} label={t.nav.notifications} count={fmt.num(UNREAD_COUNT)} />} />
        </div>

        <div className="flex flex-col gap-px">
          {!collapsed && (
            <div className="flex h-7 items-center px-2 text-xs font-semibold text-fg-2s">
              {t.c.moduleGroups}
              <LauncherGrid trigger={<Button variant="ghost" size="icon-xs" className="ms-auto" aria-label={t.nav.browseModules}><LayoutGrid className="size-3.5" /></Button>} />
            </div>
          )}
          {pinned.map((id) => {
            const m = moduleById(id);
            const isOpen = openMods.includes(id) || activeModule === id;
            if (collapsed) return <NavItem key={id} look="C" collapsed icon={<ModuleIcon id={id} />} label={l(m.name)} active={activeModule === id} onClick={() => prefs.go(modulePage(id))} />;
            return (
              <Collapsible key={id} open={isOpen} onOpenChange={(o) => setOpenMods((s) => (o ? [...s, id] : s.filter((x) => x !== id)))}>
                <div className="group/mod flex items-center">
                  <CollapsibleTrigger asChild>
                    <NavItem look="C" icon={<ModuleIcon id={id} />} label={l(m.name)} active={activeModule === id && page !== 'record' && false}
                      trailing={<ChevronRight className={cn('size-3.5 text-fg-2s transition-transform flip-rtl', isOpen && 'rotate-90 rtl:-rotate-90')} />} />
                  </CollapsibleTrigger>
                </div>
                <CollapsibleContent className="flex flex-col gap-px py-px">
                  {m.sections.slice(0, 5).map((s, i) => (
                    <NavItem key={s.en} look="C" depth={1} label={l(s)} className="h-7"
                      active={activeModule === id && i === (id === 'contracts' ? 2 : 0)}
                      onClick={() => prefs.go(modulePage(id))} />
                  ))}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
          <NavItem look="C" collapsed={collapsed} icon={<LayoutGrid />} label={t.c.browse} active={page === 'launcher'} onClick={() => prefs.go('launcher')} />
        </div>

        <div className="flex flex-col gap-px">
          {!collapsed && (
            <div className="flex h-7 items-center px-2 text-xs font-semibold text-fg-2s">
              {t.nav.projects}
              <ProjectSwitcher trigger={<Button variant="ghost" size="icon-xs" className="ms-auto" aria-label={t.shell.selectProject}><Search className="size-3" /></Button>} />
            </div>
          )}
          {PROJECTS.slice(0, 4).map((p) => {
            const isOpen = openProj.includes(p.id);
            if (collapsed) return <NavItem key={p.id} look="C" collapsed tooltip={l(p.name)} icon={<span className="flex size-4 items-center justify-center"><ProjectDot colour={p.colour} /></span>} label={l(p.short)} active={page === 'project' && currentProject === p.id} onClick={() => { setProjectId(p.id); prefs.go('project'); }} />;
            return (
              <Collapsible key={p.id} open={isOpen} onOpenChange={(o) => setOpenProj((s) => (o ? [...s, p.id] : s.filter((x) => x !== p.id)))}>
                <CollapsibleTrigger asChild>
                  <NavItem look="C" icon={<span className="flex size-4 items-center justify-center"><ProjectDot colour={p.colour} /></span>} label={l(p.name)}
                    trailing={<ChevronRight className={cn('size-3.5 text-fg-2s transition-transform flip-rtl', isOpen && 'rotate-90 rtl:-rotate-90')} />} />
                </CollapsibleTrigger>
                <CollapsibleContent className="flex flex-col gap-px py-px">
                  {PROJECT_SUBS.map(({ k, icon: I }) => (
                    <NavItem key={k} look="C" depth={1} icon={<I className="size-3.5!" />} label={t.nav[k]} className="h-7"
                      active={page === 'project' && currentProject === p.id && (prefs.sub || 'overview') === k}
                      onClick={() => { setProjectId(p.id); prefs.go('project', k === 'overview' ? '' : k); }} />
                  ))}
                </CollapsibleContent>
              </Collapsible>
            );
          })}
        </div>
      </nav>
      <div className="flex items-center gap-1 border-t border-line p-2">
        <UserMenu side={collapsed ? inward : 'top'} trigger={
          <button type="button" aria-label={t.shell.profile} className={cn('flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus', collapsed ? 'justify-center' : 'px-1.5')}>
            <Avatar name={l(PEOPLE[ME].name)} seed={ME} size={22} />
            {!collapsed && <span className="truncate text-sm">{l(PEOPLE[ME].name)}</span>}
          </button>
        } />
        {!collapsed && <Tooltip content={t.pages.roles}><Button variant="ghost" size="icon-sm" aria-label={t.pages.roles} onClick={() => prefs.go('roles')}><Settings className="size-4" /></Button></Tooltip>}
      </div>
    </aside>
  );
}

function HeaderC({ crumbs, center, right }: { crumbs: Array<{ label: ReactNode; onClick?: () => void }>; center?: ReactNode; right?: ReactNode }) {
  const { t } = useT();
  return (
    <header className="flex h-12 shrink-0 items-center gap-3 border-b border-line bg-surface px-4">
      <Breadcrumbs items={crumbs} />
      {center && <div className="mx-auto">{center}</div>}
      <div className={cn('flex items-center gap-1.5', !center && 'ms-auto')}>
        {right}
        <LauncherGrid trigger={<Button variant="ghost" size="icon-sm" aria-label={t.nav.browseModules}><Grip className="size-4" /></Button>} />
      </div>
    </header>
  );
}

function ViewSwitcher({ value, onChange }: { value: CView; onChange: (v: CView) => void }) {
  const { t } = useT();
  const opts: Array<{ value: CView; label: string; icon: ReactNode }> = [
    { value: 'list', label: t.finance.list, icon: <List /> }, { value: 'board', label: t.finance.board, icon: <Kanban /> },
    { value: 'spreadsheet', label: t.finance.spreadsheet, icon: <Table2 /> }, { value: 'gantt', label: t.finance.gantt, icon: <ChartGantt /> },
    { value: 'calendar', label: t.finance.calendar, icon: <CalendarDays /> },
  ];
  return <Segmented ariaLabel={t.finance.viewAs} value={value} onChange={onChange} options={opts.map((o) => ({ ...o, label: <span className="hidden xl:inline">{o.label}</span> }))} />;
}

/* ---------------------------------------------------------------- pages */

function DashboardC() {
  const { t, l, fmt } = useT();
  const [role, setRole] = useState<DashRole>('pm');
  const [mod, setMod] = useState<DashModule>('overview');
  const [editing, setEditing] = useState(false);
  return (
    <>
      <HeaderC crumbs={[{ label: t.nav.home }]} right={
        <>
          <Select size="sm" ariaLabel={t.dashboard.roleLabel} value={role} onValueChange={(v) => setRole(v as DashRole)} options={(['executive', 'pm', 'finance'] as DashRole[]).map((r) => ({ value: r, label: `${t.dashboard.roleLabel}: ${t.dashboard.roles[r]}` }))} />
          <Button variant={editing ? 'primary' : 'secondary'} size="sm" onClick={() => setEditing(!editing)}>{editing ? <Check className="size-3.5" /> : <Pencil className="size-3.5" />}{editing ? t.dashboard.doneEditing : t.dashboard.edit}</Button>
        </>
      } />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-4">
          <div>
            <h1 className="text-lg font-semibold">{t.dashboard.greeting(l(PEOPLE[ME].name).split(' ')[0])}</h1>
            <p className="text-sm text-fg-2">{t.dashboard.subtitle(fmt.date(TODAY))}</p>
          </div>
          <div role="tablist" aria-label={t.dashboard.moduleLabel} className="flex flex-wrap items-center gap-1.5">
            {DASH_MODULES.map((m) => (
              <button key={m} role="tab" type="button" aria-selected={mod === m} onClick={() => setMod(m)}
                className={cn('inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-sm outline-none focus-visible:outline-2 focus-visible:outline-focus',
                  mod === m ? 'border-accent bg-accent-soft text-fg' : 'border-line bg-surface text-fg-2 hover:text-fg')}>
                {m === 'overview' ? <Home className="size-3.5" /> : <ModuleIcon id={m} className="size-3.5" />}
                {m === 'overview' ? t.dashboard.overview : l(moduleById(m).name)}
              </button>
            ))}
          </div>
          <DashboardBoard role={role} mod={mod} editing={editing} />
        </div>
      </div>
    </>
  );
}

function LauncherC() {
  const { t, l, fmt } = useT();
  const f = useModuleFilter();
  const { pinned } = useShell();
  return (
    <>
      <HeaderC crumbs={[{ label: t.nav.workspace }, { label: t.launcher.title }]} right={<Button variant="secondary" size="sm">{t.launcher.manageSubscription}</Button>} />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto flex max-w-[1280px] flex-col gap-5 px-5 py-4">
          <div className="flex flex-wrap items-center gap-3">
            <div>
              <h1 className="text-lg font-semibold">{t.launcher.title}</h1>
              <p className="text-sm text-fg-2">{t.launcher.subtitle(fmt.num(12), fmt.num(MODULES.filter((m) => m.status === 'entitled').length))} · {t.launcher.planNote}</p>
            </div>
            <LauncherSearch q={f.q} setQ={f.setQ} className="ms-auto w-72" />
          </div>
          {!f.q && f.filter === 'all' && (
            <>
              <section>
                <h2 className="mb-2 flex items-center gap-2 text-sm font-semibold">{t.c.pinnedModules}<span className="text-xs font-normal text-fg-2">{t.launcher.pinHint}</span></h2>
                <div className="grid grid-cols-2 gap-2 lg:grid-cols-3 xl:grid-cols-5">{pinned.map((id) => <ModuleTile key={id} m={moduleById(id)} compact />)}</div>
              </section>
              <section>
                <h2 className="mb-2 text-sm font-semibold">{t.launcher.recent}</h2>
                <div className="flex flex-wrap gap-1.5">{RECENT_MODULES.map((id) => <span key={id} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line bg-surface px-2 text-sm"><ModuleIcon id={id} className="size-3.5 text-fg-2" />{l(moduleById(id).name)}</span>)}</div>
              </section>
            </>
          )}
          <section>
            <div className="mb-2 flex items-center gap-2"><h2 className="text-sm font-semibold">{t.launcher.allModules}</h2><FilterTabs filter={f.filter} setFilter={f.setFilter} counts /></div>
            {f.rows.length ? <div className="grid grid-cols-1 gap-2 md:grid-cols-2 xl:grid-cols-3">{f.rows.map((m) => <ModuleTile key={m.id} m={m} />)}</div> : <p className="py-10 text-center text-sm text-fg-2">{t.launcher.empty}</p>}
          </section>
        </div>
      </div>
    </>
  );
}

function CyclesC() {
  const { t, fmt } = useT();
  const cycles = [
    { n: 46, from: '2026-11-08', to: '2026-11-21', done: 18, total: 22, state: 'done' as const },
    { n: 47, from: '2026-11-22', to: '2026-12-05', done: 9, total: 24, state: 'current' as const },
    { n: 48, from: '2026-12-06', to: '2026-12-19', done: 0, total: 19, state: 'next' as const },
  ];
  return (
    <Panel title={t.project.cycles} meta={t.c.cyclesTitle} flush>
      <div className="grid grid-cols-1 divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0 rtl:md:divide-x-reverse">
        {cycles.map((c) => (
          <div key={c.n} className={cn('flex flex-col gap-2 p-3', c.state === 'current' && 'bg-accent-soft/40')}>
            <div className="flex items-center gap-2 text-sm font-medium">
              {t.project.cycle(fmt.num(c.n))}
              {c.state === 'current' && <Badge tone="accent">{t.project.current}</Badge>}
              {c.state === 'done' && <Badge tone="success">{t.record.stepDone}</Badge>}
            </div>
            <p className="num text-xs text-fg-2">{fmt.dateShort(c.from)} – {fmt.dateShort(c.to)}</p>
            <div className="flex items-center gap-2"><Progress value={(c.done / c.total) * 100} className="flex-1" /><span className="num text-xs">{fmt.num(c.done)}/{fmt.num(c.total)}</span></div>
            <p className="text-xs text-fg-2">{t.project.activities}</p>
          </div>
        ))}
      </div>
    </Panel>
  );
}

function ProjectC() {
  const { t, l } = useT();
  const prefs = usePrefs();
  const p = useCurrentProject();
  const sub = (prefs.sub || 'overview') as ProjectSub;
  return (
    <>
      <HeaderC crumbs={[{ label: t.nav.projects }, { label: <span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.name)}</span> }, { label: t.nav[sub] }]}
        right={<div className="flex -space-x-1.5 rtl:space-x-reverse">{['reza', 'maryam', 'hamid', 'leila'].map((id) => <Avatar key={id} name={l(PEOPLE[id as 'reza'].name)} seed={id} size={22} className="ring-2 ring-surface" />)}</div>} />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-4">
          <div className="flex flex-col gap-2 rounded-md border border-line bg-surface p-4">
            <ProjectTitle p={p} />
            <ProjectMetaRow p={p} />
          </div>
          {sub === 'overview' && (
            <>
              <ProjectMetrics p={p} />
              <CyclesC />
              <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                <Panel title={t.project.schedule} icon={<ChartGantt />} actions={<Button variant="ghost" size="xs" onClick={() => prefs.go('project', 'schedule')}>{t.project.viewSchedule}</Button>}><MiniGantt /></Panel>
                <MilestoneList compact />
              </div>
              <div className="grid gap-4 xl:grid-cols-3">
                <DailyReports limit={3} />
                <ProjectApprovals p={p} />
                <TeamList />
              </div>
              <DocumentsList />
            </>
          )}
          {sub === 'schedule' && <><Panel title={t.project.schedule} icon={<ChartGantt />}><MiniGantt /></Panel><CriticalTable /><LookAheadList /></>}
          {sub === 'dailyReports' && <DailyReports limit={10} />}
          {sub === 'contracts' && <StatementsGrid onOpen={() => prefs.go('record')} />}
          {sub === 'cost' && <><EvmTiles /><SCurve /></>}
          {sub === 'documents' && <DocumentsList />}
          {sub === 'team' && <TeamList />}
        </div>
      </div>
    </>
  );
}

function FinanceC() {
  const { t, l } = useT();
  const [view, setView] = useState<CView>('spreadsheet');
  const [full, setFull] = useState<FinanceDoc | null>(null);
  if (full) {
    return (
      <>
        <HeaderC crumbs={[{ label: l(moduleById('finance').name) }, { label: t.finance.title, onClick: () => setFull(null) }, { label: <Code>{full.number}</Code> }]} />
        <div className="flex min-h-0 flex-1 flex-col bg-surface"><VoucherDetail doc={full} page onClose={() => setFull(null)} /></div>
      </>
    );
  }
  return (
    <>
      <HeaderC crumbs={[{ label: <span className="flex items-center gap-1.5"><ModuleIcon id="finance" className="size-3.5" />{l(moduleById('finance').name)}</span> }, { label: t.finance.title }]}
        center={<ViewSwitcher value={view} onChange={setView} />} />
      <div className="flex min-h-0 flex-1 flex-col bg-surface pt-3">
        <FinanceWorkbench key={view === 'list' ? 'list' : 'other'} variant="C" cView={view} onOpenFull={setFull}
          headerSlot={(views, actions) => (
            <div className="flex items-center gap-2 px-4 pb-2">
              <h1 className="text-lg font-semibold">{t.finance.title}</h1>
              {views}
              <div className="ms-auto flex items-center gap-1.5">{actions}</div>
            </div>
          )} />
      </div>
    </>
  );
}

function PcC() {
  const { t, l, fmt } = useT();
  const p = projectById('p101');
  return (
    <>
      <HeaderC crumbs={[{ label: l(moduleById('project-controls').name) }, { label: <span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.name)}</span> }]}
        right={<><Badge tone="neutral" variant="outline" icon={<CalendarDays />}>{t.pc.dataDate} {fmt.date('2026-11-25')}</Badge><Select size="sm" ariaLabel={t.pc.baselineSel} value="b3" onValueChange={() => undefined} options={[{ value: 'b3', label: t.pc.baselineSel }]} /></>} />
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        <div className="mx-auto flex max-w-[1440px] flex-col gap-4 px-5 py-4">
          <EvmTiles />
          <div className="grid gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]"><SCurve /><MilestoneList compact /></div>
          <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><CriticalTable /><SlipHeatmap /></div>
          <LookAheadList />
        </div>
      </div>
    </>
  );
}

function StatementsGrid({ onOpen, openNumber }: { onOpen: (n: string) => void; openNumber?: string | null }) {
  const { t, l, fmt } = useT();
  return (
    <div className="overflow-auto rounded-md border border-line bg-surface">
      <table className="w-full min-w-[760px] border-collapse" style={{ fontSize: 'var(--fs-table)' }}>
        <thead><tr className="h-8 bg-surface-2 text-xs text-fg-2">
          {[t.record.number, t.record.project, t.record.period, t.record.net, t.common.status].map((h, i) => <th key={h} className={cn('border-b border-e border-line px-3 font-medium last:border-e-0', i === 3 ? 'text-end' : 'text-start')}>{h}</th>)}
        </tr></thead>
        <tbody>
          {STATEMENTS_LIST.map((s) => {
            const p = projectById(s.projectId);
            return (
              <tr key={s.number} onClick={() => onOpen(s.number)} className={cn('h-row', openNumber === s.number ? 'bg-accent-soft' : 'hover:bg-surface-2')}>
                <td className="border-b border-e border-line px-3"><Code className="font-medium">{s.number}</Code></td>
                <td className="border-b border-e border-line px-3"><span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.name)}</span></td>
                <td className="num border-b border-e border-line px-3 text-fg-2">{fmt.monthLong(s.period)}</td>
                <td className="num border-b border-e border-line px-3 text-end font-medium">{fmt.num(s.amount)} <span className="text-2xs font-normal text-fg-2">{fmt.cur('IRR')}</span></td>
                <td className="border-b border-line px-3"><DocStatusBadge status={s.status} t={t} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function RecordC() {
  const { t, l } = useT();
  const prefs = usePrefs();
  const mode = prefs.sub === 'page' ? 'page' : 'sheet';
  const [open, setOpen] = useState<string | null>('CS-P101-004');
  const setMode = (m: 'sheet' | 'page') => prefs.go('record', m === 'page' ? 'page' : '');
  const modeSwitch = <Segmented ariaLabel={t.record.mode} value={mode} onChange={setMode} options={[{ value: 'sheet', label: t.record.sheet, icon: <PanelRight className="flip-rtl" /> }, { value: 'page', label: t.record.page, icon: <Maximize2 /> }]} />;
  const crumbs = [{ label: <span className="flex items-center gap-1.5"><ModuleIcon id="contracts" className="size-3.5" />{l(moduleById('contracts').name)}</span> }, { label: t.record.listTitle, onClick: mode === 'page' ? () => setMode('sheet') : undefined }];
  if (mode === 'page') {
    return (
      <>
        <HeaderC crumbs={[...crumbs, { label: <Code>CS-P101-004</Code> }]} right={modeSwitch} />
        <div className="flex min-h-0 flex-1 flex-col bg-surface"><StatementDetail mode="page" onToggleMode={() => setMode('sheet')} /></div>
      </>
    );
  }
  return (
    <>
      <HeaderC crumbs={crumbs} right={modeSwitch} />
      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4 scroll-thin"><StatementsGrid onOpen={setOpen} openNumber={open} /></div>
      <DialogPrimitive.Root open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent title={t.record.title} width={620}>
          <StatementDetail mode="sheet" onClose={() => setOpen(null)} onToggleMode={() => setMode('page')} />
        </SheetContent>
      </DialogPrimitive.Root>
    </>
  );
}

function RolesC() {
  const { t } = useT();
  const [sel, setSel] = useState('finance-manager');
  const settingsNav = [
    { icon: Building, label: t.nav.companySettings }, { icon: Users, label: t.roles.tabs.members }, { icon: ShieldCheck, label: t.roles.title, active: true },
    { icon: Workflow, label: t.roles.tabs.authority }, { icon: KeyRound, label: t.roles.tabs.sensitive }, { icon: CreditCard, label: t.launcher.subscription },
  ];
  return (
    <>
      <HeaderC crumbs={[{ label: t.nav.settings }, { label: t.roles.title }]} right={<NewRoleButton />} />
      <div className="flex min-h-0 flex-1">
        <nav aria-label={t.nav.settings} className="hidden w-52 shrink-0 flex-col gap-px border-e border-line p-2 min-[1440px]:flex">
          {settingsNav.map((n) => <NavItem key={n.label} look="C" icon={<n.icon />} label={n.label} active={n.active} />)}
        </nav>
        <div className="flex w-64 shrink-0 flex-col border-e border-line bg-surface"><RolesList selected={sel} onSelect={setSel} /></div>
        <div className="flex min-w-0 flex-1 flex-col bg-surface"><RoleDetail key={sel} roleId={sel} /></div>
      </div>
    </>
  );
}

export function OptionC() {
  const { page } = usePrefs();
  const { t } = useT();
  const Page = { dashboard: DashboardC, launcher: LauncherC, project: ProjectC, finance: FinanceC, pc: PcC, record: RecordC, roles: RolesC }[page];
  return (
    <div className="flex h-full bg-canvas">
      <SidebarC />
      <main className="flex min-w-0 flex-1 flex-col" aria-label={t.pages[page]}>
        <Page />
      </main>
    </div>
  );
}

