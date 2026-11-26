import type { ReactNode } from 'react';
import {
  CircleUser, ClipboardList, FilePen, FileText, HardHat, Keyboard, Languages, LayoutDashboard, LayoutGrid, Landmark, LogOut, Mail, Moon, PanelLeft,
  Plus, Rows3, ShieldCheck, ShoppingCart, Sun, ChartGantt, FolderKanban, Receipt, Sparkles,
} from 'lucide-react';
import {
  Avatar, Breadcrumbs as DsBreadcrumbs, Code, CommandMenu, CompanySwitcher as DsCompanySwitcher, CreateMenu, Dialog, DialogContent, DropdownMenu,
  DropdownMenuContent, DropdownMenuItem, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent,
  DropdownMenuSubTrigger, DropdownMenuTrigger, Kbd, NotificationsPopover as DsNotificationsPopover, ProjectDot, ProjectSwitcher as DsProjectSwitcher,
  type CommandGroup, type Crumb,
} from '@pax/ui';
import { COMPANIES, MODULES, ME, PEOPLE, PROJECTS, type ModuleId } from '@/data/core';
import { NOTIFICATIONS } from '@/data/work';
import { FINANCE_DOCS } from '@/data/finance';
import { STATEMENTS_LIST } from '@/blocks/record';
import { useAi } from '@/ai/ai-context';
import { useT } from '@/lib/i18n';
import { usePrefs, type PageId } from '@/lib/prefs';
import { ModuleIcon } from '@/blocks/meta';
import { useShell } from './context';

/* App-level wiring of the @pax/ui shell components to the preview's synthetic data and dictionaries. */

export { ProjectDot };

export const PAGE_ICON: Record<PageId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard, launcher: LayoutGrid, project: FolderKanban, finance: Landmark, pc: ChartGantt, record: FileText, roles: ShieldCheck,
};

export function CompanySwitcher({ collapsed, className }: { compact?: boolean; collapsed?: boolean; className?: string }) {
  const { t, l } = useT();
  const { companyId, setCompanyId } = useShell();
  const company = COMPANIES.find((c) => c.id === companyId) ?? COMPANIES[0];
  return (
    <DsCompanySwitcher
      companies={COMPANIES.map((c) => ({ id: c.id, name: l(c.name), meta: l(c.plan) }))}
      value={companyId}
      onValueChange={setCompanyId}
      entities={company.entities.map(l)}
      collapsed={collapsed}
      className={className}
      labels={{ switchCompany: t.shell.switchCompany, companies: t.shell.companies, legalEntities: t.shell.legalEntities, settings: t.shell.manageCompany }}
    />
  );
}

export function useCreateItems() {
  const { t } = useT();
  return [
    { id: 'payment', label: t.shell.newPayment, icon: Receipt, module: 'finance' as ModuleId, key: 'P' },
    { id: 'journal', label: t.shell.newVoucher, icon: Landmark, module: 'finance' as ModuleId, key: 'J' },
    { id: 'statement', label: t.shell.newStatement, icon: FilePen, module: 'contracts' as ModuleId, key: 'S' },
    { id: 'daily', label: t.shell.newDailyReport, icon: ClipboardList, module: 'site' as ModuleId, key: 'D' },
    { id: 'pr', label: t.shell.newPurchaseRequest, icon: ShoppingCart, module: 'procurement' as ModuleId, key: 'R' },
    { id: 'incident', label: t.shell.newIncident, icon: HardHat, module: 'hse-quality' as ModuleId, key: 'I' },
    { id: 'letter', label: t.shell.newLetter, icon: Mail, module: 'correspondence' as ModuleId, key: 'L' },
  ];
}

export function NewMenu({ trigger, align = 'start' }: { trigger: ReactNode; align?: 'start' | 'end' }) {
  const { t } = useT();
  const { toast } = useShell();
  const items = useCreateItems();
  return (
    <CreateMenu
      trigger={trigger}
      align={align}
      title={t.shell.newMenu}
      items={[
        ...items.map((it) => ({ id: it.id, label: it.label, icon: <it.icon />, shortcut: it.key, onSelect: () => toast(`${t.common.new}: ${it.label}`) })),
        { id: 'project', label: t.shell.newProject, icon: <FolderKanban />, secondary: true, onSelect: () => toast(`${t.common.new}: ${t.shell.newProject}`) },
      ]}
    />
  );
}

export function ProjectSwitcher({ trigger, align = 'start' }: { trigger: ReactNode; align?: 'start' | 'end' }) {
  const { t, l } = useT();
  const { projectId, setProjectId } = useShell();
  const { go } = usePrefs();
  return (
    <DsProjectSwitcher
      trigger={trigger}
      align={align}
      projects={PROJECTS.map((p) => ({ id: p.id, name: l(p.name), code: p.code, colour: p.colour, keywords: `${p.name.fa} ${p.name.en}` }))}
      value={projectId}
      onValueChange={(id) => { setProjectId(id); if (id) go('project'); }}
      labels={{ find: t.shell.findProject, none: t.shell.allProjects, empty: t.shell.noResults, hint: t.nav.noProjectHint }}
    />
  );
}

export function NotificationsPopover({ trigger, align = 'start', side }: { trigger: ReactNode; align?: 'start' | 'end'; side?: 'right' | 'left' | 'bottom' | 'top' }) {
  const { t, l, fmt } = useT();
  return (
    <DsNotificationsPopover
      trigger={trigger}
      align={align}
      side={side}
      items={NOTIFICATIONS.map((n) => ({ id: n.id, text: l(n.text), meta: fmt.ago(n.at), unread: n.unread, tone: n.tone }))}
      labels={{ title: t.nav.notifications, markAllRead: t.shell.markAllRead, unread: t.shell.unread }}
    />
  );
}

export const UNREAD_COUNT = NOTIFICATIONS.filter((n) => n.unread).length;

export function Breadcrumbs({ items }: { items: Crumb[] }) {
  const { t } = useT();
  return <DsBreadcrumbs items={items} label={t.nav.breadcrumb} />;
}

/* ---------------------------------------------------------------- user menu */

export function UserMenu({ trigger, align = 'start', side }: { trigger: ReactNode; align?: 'start' | 'end'; side?: 'top' | 'bottom' | 'right' | 'left' }) {
  const { t, l } = useT();
  const prefs = usePrefs();
  const { setHelpOpen } = useShell();
  const me = PEOPLE[ME];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} side={side} className="w-60">
        <div className="flex items-center gap-2 px-2 py-2">
          <Avatar name={l(me.name)} seed={me.id} size={28} />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium">{l(me.name)}</p>
            <p className="truncate text-xs text-fg-2" dir="ltr">{me.email}</p>
          </div>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem><CircleUser />{t.shell.profile}</DropdownMenuItem>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><Languages />{t.shell.language}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={prefs.lang} onValueChange={(v) => prefs.set({ lang: v as 'fa' | 'en' })}>
              <DropdownMenuRadioItem value="fa">{t.shell.persian}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="en">{t.shell.english}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>{prefs.theme === 'dark' ? <Moon /> : <Sun />}{t.shell.theme}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={prefs.theme} onValueChange={(v) => prefs.set({ theme: v as 'light' | 'dark' })}>
              <DropdownMenuRadioItem value="light">{t.shell.light}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark">{t.shell.dark}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger><Rows3 />{t.shell.density}</DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuRadioGroup value={prefs.density} onValueChange={(v) => prefs.set({ density: v as 'compact' | 'comfortable' })}>
              <DropdownMenuRadioItem value="comfortable">{t.shell.comfortable}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="compact">{t.shell.compact}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        <DropdownMenuItem onSelect={() => setHelpOpen(true)} shortcut={<Kbd>?</Kbd>}><Keyboard />{t.shell.shortcuts}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem><LogOut className="flip-rtl" />{t.shell.signOut}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------------------------------------------------------- command palette */

export function CommandPalette() {
  const { t, l } = useT();
  const prefs = usePrefs();
  const { paletteOpen, setPaletteOpen, setProjectId, toast } = useShell();
  const create = useCreateItems();
  const ai = useAi();
  const goKey: Record<PageId, string> = { dashboard: 'D', launcher: 'M', project: 'P', finance: 'F', pc: 'C', record: 'S', roles: 'R' };
  const keys = (...k: string[]) => <>{k.map((x) => <Kbd key={x}>{x}</Kbd>)}</>;

  const groups: CommandGroup[] = [
    {
      heading: t.shell.cmdRecent,
      items: [
        { id: 'r1', value: 'recent CS-P101-004 statement', icon: <FileText />, label: t.record.title, hint: <Code>CS-P101-004</Code>, onSelect: () => prefs.go('record') },
        { id: 'r2', value: 'recent PV-1405-0231 payment', icon: <Receipt />, label: t.docTypes.payment, hint: <Code>PV-1405-0231</Code>, onSelect: () => prefs.go('finance') },
        { id: 'r3', value: `recent ${PROJECTS[0].name.en} ${PROJECTS[0].name.fa}`, icon: <ProjectDot colour="c1" />, label: l(PROJECTS[0].name), hint: <Code>P-101</Code>, onSelect: () => { setProjectId('p101'); prefs.go('project'); } },
      ],
    },
    {
      heading: t.shell.cmdNavigate,
      items: (Object.keys(PAGE_ICON) as PageId[]).map((p) => {
        const I = PAGE_ICON[p];
        return { id: `go-${p}`, value: `go ${t.pages[p]} ${p}`, icon: <I />, label: t.pages[p], hint: keys('G', goKey[p]), onSelect: () => prefs.go(p) };
      }),
    },
    {
      heading: t.shell.cmdModules,
      items: MODULES.filter((m) => m.status === 'entitled').map((m) => ({
        id: `m-${m.id}`, value: `module ${m.name.en} ${m.name.fa}`, icon: <ModuleIcon id={m.id} />, label: l(m.name),
        onSelect: () => prefs.go(m.id === 'project-controls' ? 'pc' : m.id === 'finance' ? 'finance' : 'launcher'),
      })),
    },
    {
      heading: t.shell.cmdProjects,
      items: PROJECTS.map((p) => ({
        id: `p-${p.id}`, value: `project ${p.code} ${p.name.en} ${p.name.fa}`, icon: <ProjectDot colour={p.colour} />, label: l(p.name), hint: <Code>{p.code}</Code>,
        onSelect: () => { setProjectId(p.id); prefs.go('project'); },
      })),
    },
    {
      heading: t.shell.cmdCreate,
      items: create.map((c) => ({ id: `n-${c.id}`, value: `new create ${c.label}`, icon: <Plus />, label: `${t.common.new}: ${c.label}`, onSelect: () => toast(`${t.common.new}: ${c.label}`) })),
    },
    {
      heading: t.shell.cmdActions,
      items: [
        { id: 'a-theme', value: 'theme dark light', icon: prefs.theme === 'dark' ? <Sun /> : <Moon />, label: t.shell.toggleTheme, onSelect: () => prefs.set({ theme: prefs.theme === 'dark' ? 'light' : 'dark' }) },
        { id: 'a-lang', value: 'language persian english', icon: <Languages />, label: t.shell.switchLanguage, onSelect: () => prefs.set({ lang: prefs.lang === 'fa' ? 'en' : 'fa' }) },
        { id: 'a-density', value: 'density compact comfortable', icon: <Rows3 />, label: t.shell.toggleDensity, onSelect: () => prefs.set({ density: prefs.density === 'compact' ? 'comfortable' : 'compact' }) },
        { id: 'a-sidebar', value: 'sidebar collapse', icon: <PanelLeft className="flip-rtl" />, label: t.shell.shortcutsList.sidebar, hint: keys('['), onSelect: () => prefs.toggleCollapsed() },
        ...(prefs.option === 'A' ? [{ id: 'a-ai', value: 'ask pax ai assistant هوش مصنوعی PAX', icon: <Sparkles className="text-accent-text!" />, label: t.shell.surfaceAi, hint: keys('⌘', 'J'), onSelect: () => ai.open() }] : []),
      ],
    },
  ];

  return (
    <CommandMenu
      open={paletteOpen}
      onOpenChange={setPaletteOpen}
      placeholder={t.shell.commandPlaceholder}
      empty={t.shell.noResults}
      groups={groups}
      footer={
        <>
          <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd>{t.shell.shortcutsList.nav}</span>
          <span className="flex items-center gap-1"><Kbd>↵</Kbd>{t.shell.open}</span>
          <SurfaceKeys />
        </>
      }
    />
  );
}

/** Footer hint that keeps the three surfaces apart: / search · ⌘K commands · ⌘J Ask PAX. */
function SurfaceKeys() {
  const { t } = useT();
  return (
    <span className="ms-auto hidden items-center gap-2 sm:flex">
      <span className="flex items-center gap-1"><Kbd>/</Kbd>{t.shell.searchRecords}</span>
      <span className="flex items-center gap-1"><Kbd>⌘K</Kbd>{t.shell.surfacePalette}</span>
      <span className="flex items-center gap-1 text-accent-text"><Kbd>⌘J</Kbd>{t.shell.surfaceAi}</span>
    </span>
  );
}

/* ---------------------------------------------------------------- global search (records and documents only) */

export function GlobalSearch() {
  const { t, l, fmt } = useT();
  const prefs = usePrefs();
  const { searchOpen, setSearchOpen, setProjectId } = useShell();
  const groups: CommandGroup[] = [
    {
      heading: t.nav.projects,
      items: PROJECTS.map((p) => ({
        id: `sp-${p.id}`, value: `${p.code} ${p.name.en} ${p.name.fa} ${p.client.en} ${p.client.fa}`, icon: <ProjectDot colour={p.colour} />, label: l(p.name), hint: <Code>{p.code}</Code>,
        onSelect: () => { setProjectId(p.id); prefs.go('project'); },
      })),
    },
    {
      heading: t.record.listTitle,
      items: STATEMENTS_LIST.map((s) => ({ id: `ss-${s.number}`, value: `${s.number} statement صورت‌وضعیت`, icon: <FileText />, label: <Code>{s.number}</Code>, hint: fmt.num(s.amount), onSelect: () => prefs.go('record') })),
    },
    {
      heading: t.finance.title,
      items: FINANCE_DOCS.slice(0, 40).map((d) => ({
        id: `sf-${d.id}`, value: `${d.number} ${d.counterparty.en} ${d.counterparty.fa} ${d.description.en} ${d.description.fa}`, icon: <Receipt />,
        label: <span className="flex min-w-0 items-center gap-2"><Code>{d.number}</Code><span className="truncate text-fg-2">{l(d.counterparty)}</span></span>,
        hint: `${fmt.money(d.amount, d.currency)} ${fmt.cur(d.currency)}`, onSelect: () => prefs.go('finance'),
      })),
    },
  ];
  return (
    <CommandMenu
      open={searchOpen}
      onOpenChange={setSearchOpen}
      placeholder={t.shell.globalSearch}
      empty={t.shell.noResults}
      groups={groups}
      footer={<><span className="flex items-center gap-1"><Kbd>↵</Kbd>{t.shell.open}</span><SurfaceKeys /></>}
    />
  );
}

/* ---------------------------------------------------------------- shortcuts help */

export function ShortcutsDialog() {
  const { t } = useT();
  const { helpOpen, setHelpOpen } = useShell();
  const s = t.shell.shortcutsList;
  const rows: Array<[string, string[]]> = [
    [s.palette, ['⌘', 'K']], [s.search, ['/']], [s.ai, ['⌘', 'J']], [s.sidebar, ['[']], [s.goDashboard, ['G', 'D']], [s.goFinance, ['G', 'F']],
    [s.goApprovals, ['G', 'S']], [s.nav, ['J', 'K']], [s.select, ['X']], [s.openRow, ['↵']], [s.help, ['?']],
  ];
  return (
    <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
      <DialogContent title={t.shell.shortcuts} closeLabel={t.common.close} className="w-[min(420px,calc(100vw-32px))]">
        <ul className="px-4 pb-4 pt-3">
          {rows.map(([label, keys]) => (
            <li key={label} className="flex h-8 items-center border-b border-line text-sm last:border-0">
              {label}
              <span className="ms-auto flex gap-1">{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</span>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
