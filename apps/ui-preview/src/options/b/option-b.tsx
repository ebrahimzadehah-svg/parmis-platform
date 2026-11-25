import { useState, type ReactNode } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Bell, ChevronDown, Inbox, LayoutGrid, LayoutDashboard, ListTodo, PanelLeft, Pencil, Plus, Search, Settings, ShieldCheck, Check, SquarePen,
  CircleDot, Maximize2, PanelRight, CalendarDays,
} from 'lucide-react';
import { ME, MODULES, PEOPLE, PROJECTS, moduleById, projectById } from '@/data/core';
import { APPROVALS, TASKS } from '@/data/work';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/cn';
import { Avatar, Badge, Code, Kbd, Progress } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Segmented } from '@/components/ui/controls';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger, SheetContent, Tooltip,
} from '@/components/ui/overlays';
import { Breadcrumbs, CompanySwitcher, NewMenu, NotificationsPopover, ProjectDot, ProjectSwitcher, UNREAD_COUNT, UserMenu } from '@/components/shell/common';
import { NavItem, TasksPopover, useInward } from '@/components/shell/nav';
import { useShell } from '@/components/shell/context';
import { HealthBadge, IndexValue, ModuleIcon } from '@/blocks/meta';
import { Panel } from '@/blocks/panel';
import { DASH_MODULES, DashboardBoard, type DashModule, type DashRole } from '@/blocks/dashboard';
import { LauncherSearch, ModuleCommandList, useModuleFilter, FilterTabs } from '@/blocks/launcher';
import { DailyReports, DocumentsList, ProjectApprovals, TeamList, useCurrentProject } from '@/blocks/project';
import { CriticalTable, EvmTiles, LookAheadList, MilestoneList, MiniGantt, SCurve, SlipHeatmap } from '@/blocks/pc';
import { FinanceWorkbench, VoucherDetail } from '@/blocks/finance';
import { StatementDetail } from '@/blocks/record';
import { NewRoleButton, RoleDetail, RolesList } from '@/blocks/roles';
import type { FinanceDoc } from '@/data/finance';

/* Option B — Linear-inspired minimal professional: monochrome, 13-px base, keyboard-first, inbox approvals,
   narrow sidebar, issue-list rows. Accent only for the primary action, focus and selection. */

const G = ({ k }: { k: string }) => <span className="flex gap-0.5"><Kbd>G</Kbd><Kbd>{k}</Kbd></span>;

function SidebarB() {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const { setPaletteOpen, pinned, activeModule, projectId, setProjectId } = useShell();
  const collapsed = prefs.collapsed.B;
  const inward = useInward();
  const page = prefs.page;
  return (
    <aside aria-label={t.nav.mainNav} className={cn('flex h-full shrink-0 flex-col bg-sidebar transition-[width] duration-150', collapsed ? 'w-12' : 'w-[220px]')}>
      <div className={cn('flex h-11 items-center gap-0.5 px-2', collapsed && 'justify-center')}>
        <CompanySwitcher compact collapsed={collapsed} className="h-7" />
        {!collapsed && (
          <>
            <Tooltip content={t.nav.search} shortcut="⌘K"><Button variant="ghost" size="icon-sm" aria-label={t.nav.search} onClick={() => setPaletteOpen(true)}><Search className="size-4" /></Button></Tooltip>
            <NewMenu trigger={<Button variant="secondary" size="icon-sm" aria-label={t.nav.quickNew}><SquarePen className="size-3.5" /></Button>} />
          </>
        )}
      </div>
      <nav className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 pb-2 scroll-thin">
        <div className="flex flex-col gap-px">
          {collapsed && <NavItem look="B" collapsed icon={<Search />} label={t.nav.search} onClick={() => setPaletteOpen(true)} />}
          <NavItem look="B" collapsed={collapsed} icon={<Inbox />} label={t.b.inbox} count={fmt.num(APPROVALS.length)} countTone="accent" active={page === 'record'} onClick={() => prefs.go('record')} shortcut={<G k="S" />} />
          <TasksPopover side={inward} trigger={<NavItem look="B" collapsed={collapsed} icon={<ListTodo />} label={t.b.myIssues} count={fmt.num(TASKS.filter((x) => !x.done).length)} />} />
          <NotificationsPopover side={inward} trigger={<NavItem look="B" collapsed={collapsed} icon={<Bell />} label={t.nav.notifications} count={fmt.num(UNREAD_COUNT)} />} />
          <NavItem look="B" collapsed={collapsed} icon={<LayoutDashboard />} label={t.nav.home} active={page === 'dashboard'} onClick={() => prefs.go('dashboard')} shortcut={<G k="D" />} />
        </div>
        <div className="flex flex-col gap-px">
          {!collapsed && <p className="flex h-6 items-center px-2 text-2xs font-medium text-fg-2s">{t.nav.workspace}</p>}
          {pinned.map((id) => {
            const m = moduleById(id);
            const active = activeModule === id && page !== 'record';
            return (
              <div key={id}>
                <NavItem look="B" collapsed={collapsed} icon={<ModuleIcon id={id} />} label={l(m.name)} active={active && collapsed}
                  onClick={() => prefs.go(id === 'project-controls' ? 'pc' : id === 'finance' ? 'finance' : 'launcher')} />
                {active && !collapsed && (
                  <div className="ms-[15px] flex flex-col gap-px border-s border-line ps-1.5">
                    {m.sections.slice(0, 4).map((s, i) => (
                      <NavItem key={s.en} look="B" label={l(s)} active={i === 0} onClick={() => prefs.go(id === 'project-controls' ? 'pc' : 'finance')} className="h-6 px-2 text-xs" />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <NavItem look="B" collapsed={collapsed} icon={<LayoutGrid />} label={t.nav.allModules} active={page === 'launcher'} onClick={() => prefs.go('launcher')} shortcut={<G k="M" />} />
        </div>
        <div className="flex flex-col gap-px">
          {!collapsed && (
            <div className="flex h-6 items-center px-2 text-2xs font-medium text-fg-2s">
              {t.nav.projects}
              <ProjectSwitcher trigger={<button type="button" aria-label={t.shell.selectProject} className="ms-auto rounded-sm p-0.5 hover:bg-sidebar-hover hover:text-fg"><Plus className="size-3" /></button>} />
            </div>
          )}
          {PROJECTS.slice(0, 5).map((p) => (
            <NavItem key={p.id} look="B" collapsed={collapsed} tooltip={l(p.name)} icon={<span className="flex size-4 items-center justify-center"><ProjectDot colour={p.colour} /></span>}
              label={l(p.short)} active={page === 'project' && (projectId ?? 'p101') === p.id} onClick={() => { setProjectId(p.id); prefs.go('project'); }} />
          ))}
        </div>
      </nav>
      <div className="flex flex-col gap-px p-2">
        <NavItem look="B" collapsed={collapsed} icon={<ShieldCheck />} label={t.pages.roles} active={page === 'roles'} onClick={() => prefs.go('roles')} shortcut={<G k="R" />} />
        <div className={cn('flex items-center gap-1', collapsed && 'flex-col')}>
          <UserMenu side={collapsed ? inward : 'top'} trigger={
            <button type="button" aria-label={t.shell.profile} className={cn('flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus', collapsed ? 'justify-center' : 'px-1.5')}>
              <Avatar name={l(PEOPLE[ME].name)} seed={ME} size={18} />
              {!collapsed && <span className="truncate text-[13px] text-fg-2s">{l(PEOPLE[ME].name)}</span>}
            </button>
          } />
          <Tooltip content={collapsed ? t.nav.expand : t.nav.collapse} shortcut="[" side={collapsed ? inward : 'top'}>
            <Button variant="ghost" size="icon-sm" aria-label={collapsed ? t.nav.expand : t.nav.collapse} onClick={prefs.toggleCollapsed}><PanelLeft className="size-4 flip-rtl" /></Button>
          </Tooltip>
        </div>
      </div>
    </aside>
  );
}

/** Content frame: Linear's inset content panel with a thin header. */
function FrameB({ crumbs, right, children, noScroll }: { crumbs: Array<{ label: ReactNode; onClick?: () => void }>; right?: ReactNode; children: ReactNode; noScroll?: boolean }) {
  const { t } = useT();
  const { setPaletteOpen } = useShell();
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden border-line bg-surface md:my-2 md:me-2 md:rounded-lg md:border">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-line px-4">
        <Breadcrumbs items={crumbs} />
        <div className="ms-auto flex items-center gap-1">
          {right}
          <button type="button" onClick={() => setPaletteOpen(true)} className="hidden h-7 items-center gap-1.5 rounded-md px-2 text-xs text-fg-2 hover:bg-surface-2 hover:text-fg lg:flex" aria-label={t.shell.commandPlaceholder}>
            {t.b.pressK}
          </button>
        </div>
      </header>
      {noScroll ? children : <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">{children}</div>}
    </div>
  );
}

function DashboardB() {
  const { t, l } = useT();
  const [role, setRole] = useState<DashRole>('executive');
  const [mod, setMod] = useState<DashModule>('overview');
  const [editing, setEditing] = useState(false);
  const modLabel = (m: DashModule) => (m === 'overview' ? t.dashboard.overview : l(moduleById(m).name));
  return (
    <FrameB crumbs={[{ label: t.nav.home }, { label: modLabel(mod) }]} right={
      <>
        <DropdownMenu>
          <DropdownMenuTrigger asChild><Button variant="ghost" size="sm">{t.dashboard.roleLabel}: <span className="text-fg">{t.dashboard.roles[role]}</span><ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>{t.dashboard.roleLabel}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={role} onValueChange={(v) => setRole(v as DashRole)}>
              {(['executive', 'pm', 'finance'] as DashRole[]).map((r, i) => <DropdownMenuRadioItem key={r} value={r}>{t.dashboard.roles[r]}<span className="ms-auto"><Kbd>{i + 1}</Kbd></span></DropdownMenuRadioItem>)}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Button variant={editing ? 'primary' : 'ghost'} size="sm" onClick={() => setEditing(!editing)}>{editing ? <Check className="size-3.5" /> : <Pencil className="size-3.5" />}{editing ? t.dashboard.doneEditing : t.dashboard.edit}</Button>
      </>
    }>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div role="tablist" aria-label={t.dashboard.moduleLabel} className="flex items-center gap-1 overflow-x-auto">
          {DASH_MODULES.map((m) => (
            <button key={m} role="tab" aria-selected={mod === m} type="button" onClick={() => setMod(m)}
              className={cn('inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-xs outline-none focus-visible:outline-2 focus-visible:outline-focus',
                mod === m ? 'border-line-strong bg-surface-3 text-fg' : 'border-line text-fg-2 hover:text-fg')}>
              {m !== 'overview' && <ModuleIcon id={m} className="size-3.5" />}{modLabel(m)}
            </button>
          ))}
        </div>
        <DashboardBoard role={role} mod={mod} editing={editing} />
      </div>
    </FrameB>
  );
}

function LauncherB() {
  const { t, fmt } = useT();
  const f = useModuleFilter();
  return (
    <FrameB crumbs={[{ label: t.nav.workspace }, { label: t.launcher.allModules }]} noScroll right={<span className="num text-xs text-fg-2">{t.launcher.subtitle(fmt.num(12), fmt.num(MODULES.filter((m) => m.status === 'entitled').length))}</span>}>
      <div className="flex items-center gap-2 border-b border-line px-4 py-2">
        <LauncherSearch q={f.q} setQ={f.setQ} className="w-72" />
        <FilterTabs filter={f.filter} setFilter={f.setFilter} />
        <span className="ms-auto hidden items-center gap-1 text-xs text-fg-2 md:flex"><Kbd>J</Kbd><Kbd>K</Kbd><Kbd>↵</Kbd></span>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto scroll-thin">
        {f.rows.length ? <ModuleCommandList rows={f.rows} /> : <p className="py-10 text-center text-sm text-fg-2">{t.launcher.empty}</p>}
        <p className="px-4 py-3 text-xs text-fg-2">{t.launcher.planNote} {t.launcher.pinHint}</p>
      </div>
    </FrameB>
  );
}

function ProjectB() {
  const { t, l, fmt } = useT();
  const p = useCurrentProject();
  const [tab, setTab] = useState<'overview' | 'schedule' | 'dailyReports' | 'documents'>('overview');
  const prop = (k: string, v: ReactNode) => (
    <div className="grid grid-cols-[96px_1fr] items-center gap-2 py-1 text-[13px]"><span className="text-fg-2">{k}</span><span className="min-w-0 truncate">{v}</span></div>
  );
  return (
    <FrameB crumbs={[{ label: t.nav.projects }, { label: <span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.name)}</span> }]} noScroll right={
      <div role="tablist" className="flex items-center gap-0.5">
        {(['overview', 'schedule', 'dailyReports', 'documents'] as const).map((k) => (
          <button key={k} role="tab" type="button" aria-selected={tab === k} onClick={() => setTab(k)}
            className={cn('h-6 rounded-md px-2 text-xs outline-none focus-visible:outline-2 focus-visible:outline-focus', tab === k ? 'bg-surface-3 text-fg' : 'text-fg-2 hover:text-fg')}>{t.project.tabs[k]}</button>
        ))}
      </div>
    }>
      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 min-w-0 flex-1 overflow-y-auto scroll-thin">
          <div className="mx-auto flex max-w-4xl flex-col gap-5 px-6 py-6">
            {tab === 'overview' && (
              <>
                <div className="flex flex-col gap-2">
                  <span className="flex size-8 items-center justify-center rounded-md border border-line"><ProjectDot colour={p.colour} className="size-3" /></span>
                  <h1 className="text-xl font-semibold tracking-[-0.01em]">{l(p.name)}</h1>
                  <p className="text-[13px] text-fg-2">{l(p.client)} · {l(p.location)} · <Code>{p.code}</Code></p>
                </div>
                <div className="rounded-md border border-line p-3">
                  <div className="mb-1.5 flex items-center gap-2 text-xs text-fg-2"><HealthBadge health={p.health} t={t} variant="plain" /><span>·</span><Avatar name={l(PEOPLE[p.manager].name)} seed={p.manager} size={16} />{l(PEOPLE[p.manager].name)}<span>·</span>{fmt.ago('2026-11-25T17:00:00')}</div>
                  <p className="text-[13px]">{t.project.update1}</p>
                </div>
                <Panel title={t.project.schedule}><MiniGantt /></Panel>
                <MilestoneList />
                <DailyReports limit={3} />
              </>
            )}
            {tab === 'schedule' && <><Panel title={t.project.schedule}><MiniGantt /></Panel><CriticalTable /><LookAheadList /></>}
            {tab === 'dailyReports' && <DailyReports limit={10} />}
            {tab === 'documents' && <DocumentsList />}
          </div>
        </div>
        <aside className="hidden w-72 shrink-0 flex-col gap-4 overflow-y-auto border-s border-line px-4 py-4 scroll-thin lg:flex">
          <div>
            <p className="mb-1 text-xs font-medium text-fg-2">{t.project.properties}</p>
            {prop(t.project.status, <HealthBadge health={p.health} t={t} variant="plain" />)}
            {prop(t.project.manager, <span className="flex items-center gap-1.5"><Avatar name={l(PEOPLE[p.manager].name)} seed={p.manager} size={16} />{l(PEOPLE[p.manager].name)}</span>)}
            {prop(t.project.start, <span className="num">{fmt.date(p.start)}</span>)}
            {prop(t.project.finish, <span className="num">{fmt.date(p.finish)}</span>)}
            {prop(t.project.contractValue, <span className="num">{fmt.moneyCompact(p.contractValue, 'IRR')}</span>)}
            {prop(t.dashboard.col.spi, <IndexValue v={p.spi} fmt2={fmt.dec2} />)}
            {prop(t.dashboard.col.cpi, <IndexValue v={p.cpi} fmt2={fmt.dec2} />)}
          </div>
          <div>
            <p className="mb-2 flex items-center text-xs font-medium text-fg-2">{t.project.progress}<span className="num ms-auto text-fg">{fmt.pct(p.progress, 1)}</span></p>
            <Progress value={p.progress} marker={p.planned} className="w-full" />
            <p className="mt-1 text-xs text-fg-2">{t.dashboard.kpi.vsPlan(fmt.pct(p.planned, 1))}</p>
          </div>
          <ProjectApprovals p={p} />
          <TeamList />
        </aside>
      </div>
    </FrameB>
  );
}

function FinanceB() {
  const { t, l, fmt } = useT();
  const [full, setFull] = useState<FinanceDoc | null>(null);
  if (full) {
    return (
      <FrameB noScroll crumbs={[{ label: l(moduleById('finance').name) }, { label: t.finance.title, onClick: () => setFull(null) }, { label: <Code>{full.number}</Code> }]}>
        <VoucherDetail doc={full} page onClose={() => setFull(null)} />
      </FrameB>
    );
  }
  return (
    <FrameB noScroll crumbs={[{ label: <span className="flex items-center gap-1.5"><ModuleIcon id="finance" className="size-3.5" />{l(moduleById('finance').name)}</span> }, { label: t.finance.title }]}
      right={<><span className="num me-1 text-xs text-fg-2">{t.common.records(fmt.num(48))}</span><NewMenu align="end" trigger={<Button variant="primary" size="sm"><Plus className="size-3.5" />{t.finance.newDocument}<Kbd className="border-transparent bg-black/10 text-current">C</Kbd></Button>} /></>}>
      <FinanceWorkbench variant="B" onOpenFull={setFull} />
    </FrameB>
  );
}

function PcB() {
  const { t, l, fmt } = useT();
  const p = projectById('p101');
  return (
    <FrameB crumbs={[{ label: l(moduleById('project-controls').name) }, { label: <span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.short)}</span> }]}
      right={<span className="flex items-center gap-1.5 text-xs text-fg-2"><CalendarDays className="size-3.5" />{t.pc.dataDate} <span className="num text-fg">{fmt.date('2026-11-25')}</span> · {t.pc.baselineSel}</span>}>
      <div className="flex flex-col gap-3 px-4 py-3">
        <EvmTiles />
        <div className="grid gap-3 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"><SCurve height={220} /><MilestoneList compact /></div>
        <CriticalTable />
        <div className="grid gap-3 xl:grid-cols-2"><LookAheadList /><SlipHeatmap /></div>
      </div>
    </FrameB>
  );
}

function RecordB() {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const mode = prefs.sub === 'page' ? 'page' : 'sheet';
  const [open, setOpen] = useState<string | null>('ap1');
  const [focus, setFocus] = useState(0);
  const setMode = (m: 'sheet' | 'page') => prefs.go('record', m === 'page' ? 'page' : '');
  const modeSwitch = <Segmented ariaLabel={t.record.mode} value={mode} onChange={setMode} options={[{ value: 'sheet', label: t.record.sheet, icon: <PanelRight className="flip-rtl" /> }, { value: 'page', label: t.record.page, icon: <Maximize2 /> }]} />;
  if (mode === 'page') {
    return (
      <FrameB noScroll crumbs={[{ label: t.b.inbox, onClick: () => setMode('sheet') }, { label: <Code>CS-P101-004</Code> }]} right={modeSwitch}>
        <StatementDetail mode="page" onToggleMode={() => setMode('sheet')} />
      </FrameB>
    );
  }
  return (
    <FrameB noScroll crumbs={[{ label: t.b.inbox }]} right={<>{modeSwitch}</>}>
      <div className="flex h-9 shrink-0 items-center gap-2 border-b border-line px-4 text-xs text-fg-2">
        <span className="num">{fmt.num(APPROVALS.length)}</span>{t.nav.approvals}
        <span className="ms-auto flex items-center gap-1"><Kbd>J</Kbd><Kbd>K</Kbd><Kbd>↵</Kbd>{t.finance.keyboardHint}</span>
      </div>
      <ul role="listbox" aria-label={t.b.inbox} tabIndex={0} className="min-h-0 flex-1 overflow-y-auto outline-none scroll-thin"
        onKeyDown={(e) => {
          if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setFocus((f) => Math.min(APPROVALS.length - 1, f + 1)); }
          if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setFocus((f) => Math.max(0, f - 1)); }
          if (e.key === 'Enter') setOpen(APPROVALS[focus].id);
        }}>
        {APPROVALS.map((a, i) => (
          <li key={a.id} role="option" aria-selected={open === a.id} onClick={() => { setFocus(i); setOpen(a.id); }}
            className={cn('flex h-row cursor-default items-center gap-3 border-b border-line px-4 text-[13px]', open === a.id ? 'bg-accent-soft' : i === focus ? 'bg-surface-2' : 'hover:bg-surface-2')}>
            <span className={cn('size-1.5 shrink-0 rounded-full', i < 3 ? 'bg-accent' : 'bg-transparent')} aria-hidden />
            <ModuleIcon id={a.module} className="size-3.5 text-fg-2" />
            <Code mono className="w-28 shrink-0 text-xs text-fg-2">{a.number}</Code>
            <span className="min-w-0 flex-1 truncate font-medium">{l(a.title)}</span>
            {a.urgent && <Badge tone="danger" variant="plain" icon={<CircleDot className="text-danger" strokeWidth={2} />}>{t.common.urgent}</Badge>}
            <span className="hidden w-40 truncate text-xs text-fg-2 lg:block">{l(a.step)}</span>
            {a.amount !== undefined && a.currency && <span className="num hidden w-32 text-end text-xs md:block">{fmt.moneyCompact(a.amount, a.currency)}</span>}
            <Avatar name={l(PEOPLE[a.requester].name)} seed={a.requester} size={18} />
            <span className="w-16 shrink-0 text-end text-xs text-fg-2">{fmt.ago(a.since)}</span>
          </li>
        ))}
      </ul>
      <DialogPrimitive.Root open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent title={t.record.title} width={600}>
          <StatementDetail mode="sheet" onClose={() => setOpen(null)} onToggleMode={() => setMode('page')} />
        </SheetContent>
      </DialogPrimitive.Root>
    </FrameB>
  );
}

function RolesB() {
  const { t } = useT();
  const [sel, setSel] = useState('finance-manager');
  return (
    <FrameB noScroll crumbs={[{ label: <span className="flex items-center gap-1.5"><Settings className="size-3.5" />{t.nav.settings}</span> }, { label: t.roles.title }]} right={<NewRoleButton />}>
      <div className="flex min-h-0 flex-1">
        <div className="flex w-60 shrink-0 flex-col border-e border-line"><RolesList selected={sel} onSelect={setSel} dense /></div>
        <RoleDetail key={sel} roleId={sel} />
      </div>
    </FrameB>
  );
}

export function OptionB() {
  const { page } = usePrefs();
  const { t } = useT();
  const Page = { dashboard: DashboardB, launcher: LauncherB, project: ProjectB, finance: FinanceB, pc: PcB, record: RecordB, roles: RolesB }[page];
  return (
    <div className="flex h-full bg-sidebar">
      <SidebarB />
      <main className="flex min-w-0 flex-1 flex-col" aria-label={t.pages[page]}>
        <Page />
      </main>
    </div>
  );
}
