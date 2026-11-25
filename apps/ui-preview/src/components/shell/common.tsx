import { useMemo, useState, type ReactNode } from 'react';
import { Command } from 'cmdk';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import {
  Bell, Building, Check, ChevronsUpDown, CircleUser, ClipboardList, FilePen, FileText, HardHat, Keyboard, Languages, LayoutDashboard,
  LayoutGrid, Landmark, LogOut, Mail, Moon, PanelLeft, Plus, Rows3, Search, ShieldCheck, ShoppingCart, Sun, ChartGantt, FolderKanban,
  ArrowRight, Receipt, Settings,
} from 'lucide-react';
import { COMPANIES, MODULES, ME, PEOPLE, PROJECTS, type ModuleId } from '@/data/core';
import { NOTIFICATIONS } from '@/data/work';
import { useT } from '@/lib/i18n';
import { usePrefs, type PageId } from '@/lib/prefs';
import { cn } from '@/lib/cn';
import { Avatar, Code, Kbd } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSeparator, DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger, Popover, PopoverContent,
  PopoverTrigger,
} from '@/components/ui/overlays';
import { ModuleIcon, toneIconClass } from '@/blocks/meta';
import { useShell } from './context';

export const PAGE_ICON: Record<PageId, typeof LayoutDashboard> = {
  dashboard: LayoutDashboard, launcher: LayoutGrid, project: FolderKanban, finance: Landmark, pc: ChartGantt, record: FileText, roles: ShieldCheck,
};

/* ---------------------------------------------------------------- PAX monogram */

const P_PATH = 'M43.3 37H340.5A172 186 0 0 1 512 223A172 186 0 0 1 342.5 409H116V610H34V330H330.5A102.5 108.25 0 0 0 433 221.75A102.5 108.25 0 0 0 330.5 113.5H132.2Z';

export function PaxMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="PAX" className={cn('shrink-0', className)}>
      <rect width="48" height="48" rx="10" fill="#0f2533" />
      <g transform="translate(8.6 5.8) scale(0.0565)">
        <path d={P_PATH} fill="none" stroke="#ffffff" strokeWidth={size < 24 ? 46 : 30} />
      </g>
    </svg>
  );
}

/* ---------------------------------------------------------------- company switcher */

export function CompanySwitcher({ compact, collapsed, className }: { compact?: boolean; collapsed?: boolean; className?: string }) {
  const { t, l } = useT();
  const { companyId, setCompanyId } = useShell();
  const company = COMPANIES.find((c) => c.id === companyId) ?? COMPANIES[0];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t.shell.switchCompany}
        className={cn(
          'flex min-w-0 items-center gap-2 rounded-md text-start outline-none hover:bg-sidebar-hover focus-visible:outline-2 focus-visible:outline-focus data-[state=open]:bg-sidebar-hover',
          collapsed ? 'size-8 justify-center' : 'h-8 flex-1 px-1.5',
          className,
        )}
      >
        <PaxMark size={compact ? 18 : 20} />
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 truncate text-sm font-semibold">{l(company.name)}</span>
            <ChevronsUpDown className="size-3.5 shrink-0 text-fg-2" />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{t.shell.companies}</DropdownMenuLabel>
        {COMPANIES.map((c) => (
          <DropdownMenuItem key={c.id} onSelect={() => setCompanyId(c.id)}>
            <Building />
            <span className="flex min-w-0 flex-col">
              <span className="truncate">{l(c.name)}</span>
              <span className="truncate text-xs text-fg-2">{l(c.plan)}</span>
            </span>
            {c.id === companyId && <Check className="ms-auto text-accent-text!" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t.shell.legalEntities}</DropdownMenuLabel>
        {company.entities.map((e) => (
          <DropdownMenuItem key={e.en} className="text-fg-2">
            <span className="ms-6 truncate">{l(e)}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem>
          <Settings />
          {t.shell.manageCompany}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------------------------------------------------------- new menu */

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
    <DropdownMenu>
      <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="w-60">
        <DropdownMenuLabel>{t.shell.newMenu}</DropdownMenuLabel>
        {items.map((it) => (
          <DropdownMenuItem key={it.id} shortcut={<Kbd>{it.key}</Kbd>} onSelect={() => toast(`${t.common.new}: ${it.label}`)}>
            <it.icon />
            {it.label}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => toast(`${t.common.new}: ${t.shell.newProject}`)}>
          <FolderKanban />
          {t.shell.newProject}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------------------------------------------------------- project switcher */

export function ProjectSwitcher({ trigger, align = 'start' }: { trigger: ReactNode; align?: 'start' | 'end' }) {
  const { t, l } = useT();
  const { projectId, setProjectId } = useShell();
  const { go } = usePrefs();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} className="w-72">
        <Command className="flex flex-col" loop>
          <div className="flex items-center gap-2 border-b border-line px-3">
            <Search className="size-4 text-fg-2" />
            <Command.Input autoFocus placeholder={t.shell.findProject} className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-fg-2" />
          </div>
          <Command.List className="max-h-72 overflow-auto p-1">
            <Command.Empty className="px-2 py-4 text-center text-sm text-fg-2">{t.shell.noResults}</Command.Empty>
            <Command.Item
              value="company-wide"
              onSelect={() => { setProjectId(null); setOpen(false); }}
              className="flex h-8 items-center gap-2 rounded-md px-2 text-sm data-[selected=true]:bg-surface-2"
            >
              <Building className="size-4 text-fg-2" />
              {t.shell.allProjects}
              {projectId === null && <Check className="ms-auto size-4 text-accent-text" />}
            </Command.Item>
            {PROJECTS.map((p) => (
              <Command.Item
                key={p.id}
                value={`${p.code} ${p.name.fa} ${p.name.en}`}
                onSelect={() => { setProjectId(p.id); setOpen(false); go('project'); }}
                className="flex h-8 items-center gap-2 rounded-md px-2 text-sm data-[selected=true]:bg-surface-2"
              >
                <ProjectDot colour={p.colour} />
                <span className="truncate">{l(p.name)}</span>
                <Code className="ms-auto text-xs text-fg-2">{p.code}</Code>
                {projectId === p.id && <Check className="size-4 text-accent-text" />}
              </Command.Item>
            ))}
          </Command.List>
          <p className="border-t border-line px-3 py-2 text-xs text-fg-2">{t.nav.noProjectHint}</p>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function ProjectDot({ colour, className }: { colour: 'c1' | 'c2' | 'c3' | 'n'; className?: string }) {
  const bg = { c1: 'var(--chart-1)', c2: 'var(--chart-2)', c3: 'var(--chart-3)', n: 'var(--fg-3)' }[colour];
  return <span aria-hidden className={cn('inline-block size-2 shrink-0 rounded-[3px]', className)} style={{ background: bg }} />;
}

/* ---------------------------------------------------------------- notifications */

export function NotificationsPopover({ trigger, align = 'start', side }: { trigger: ReactNode; align?: 'start' | 'end'; side?: 'right' | 'left' | 'bottom' | 'top' }) {
  const { t, l, fmt } = useT();
  const [read, setRead] = useState(false);
  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align={align} side={side} className="w-80">
        <div className="flex h-10 items-center border-b border-line px-3">
          <span className="text-sm font-semibold">{t.nav.notifications}</span>
          <Button variant="link" size="sm" className="ms-auto text-xs" onClick={() => setRead(true)}>{t.shell.markAllRead}</Button>
        </div>
        <ul className="max-h-80 overflow-auto py-1">
          {NOTIFICATIONS.map((n) => (
            <li key={n.id} className="flex gap-2.5 px-3 py-2 hover:bg-surface-2">
              <Bell className={cn('mt-0.5 size-4 shrink-0', toneIconClass(n.tone))} strokeWidth={1.75} />
              <div className="min-w-0 flex-1">
                <p className={cn('text-sm', n.unread && !read ? 'font-medium text-fg' : 'text-fg-2')}>{l(n.text)}</p>
                <p className="text-xs text-fg-2">{fmt.ago(n.at)}</p>
              </div>
              {n.unread && !read && <span aria-label={t.shell.unread} className="mt-1.5 size-1.5 shrink-0 rounded-full bg-accent" />}
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

export const UNREAD_COUNT = NOTIFICATIONS.filter((n) => n.unread).length;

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

const itemCls =
  'flex h-9 cursor-default items-center gap-2.5 rounded-md px-2.5 text-sm text-fg data-[selected=true]:bg-surface-2 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-2';
const groupCls =
  '[&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-fg-2';

export function CommandPalette() {
  const { t, l } = useT();
  const prefs = usePrefs();
  const { paletteOpen, setPaletteOpen, setProjectId, toast } = useShell();
  const create = useCreateItems();
  const close = () => setPaletteOpen(false);
  const run = (fn: () => void) => () => { fn(); close(); };
  const pages = useMemo(() => (Object.keys(PAGE_ICON) as PageId[]), []);
  const goKey: Record<PageId, string> = { dashboard: 'D', launcher: 'M', project: 'P', finance: 'F', pc: 'C', record: 'S', roles: 'R' };

  return (
    <DialogPrimitive.Root open={paletteOpen} onOpenChange={setPaletteOpen}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-[var(--overlay)] animate-in" />
        <DialogPrimitive.Content className="fixed inset-x-0 top-[14vh] z-50 mx-auto w-[min(640px,calc(100vw-32px))] overflow-hidden rounded-lg border border-line bg-surface shadow-float animate-in outline-none">
          <DialogPrimitive.Title className="sr-only">{t.shell.commandPlaceholder}</DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">{t.shell.commandPlaceholder}</DialogPrimitive.Description>
          <Command loop className="flex flex-col">
            <div className="flex items-center gap-2 border-b border-line px-3.5">
              <Search className="size-4 text-fg-2" />
              <Command.Input autoFocus placeholder={t.shell.commandPlaceholder} className="h-12 flex-1 bg-transparent text-base outline-none placeholder:text-fg-2" />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(460px,60vh)] overflow-auto p-1.5 scroll-thin">
              <Command.Empty className="px-3 py-8 text-center text-sm text-fg-2">{t.shell.noResults}</Command.Empty>
              <Command.Group heading={t.shell.cmdRecent} className={groupCls}>
                <Command.Item value="recent CS-P101-004 statement" className={itemCls} onSelect={run(() => prefs.go('record'))}>
                  <FileText />{t.record.title}<Code className="ms-auto text-xs text-fg-2">CS-P101-004</Code>
                </Command.Item>
                <Command.Item value="recent PV-1405-0231 payment" className={itemCls} onSelect={run(() => prefs.go('finance'))}>
                  <Receipt />{t.docTypes.payment}<Code className="ms-auto text-xs text-fg-2">PV-1405-0231</Code>
                </Command.Item>
                <Command.Item value={`recent ${PROJECTS[0].name.en} ${PROJECTS[0].name.fa}`} className={itemCls} onSelect={run(() => { setProjectId('p101'); prefs.go('project'); })}>
                  <ProjectDot colour="c1" />{l(PROJECTS[0].name)}<Code className="ms-auto text-xs text-fg-2">P-101</Code>
                </Command.Item>
              </Command.Group>
              <Command.Group heading={t.shell.cmdNavigate} className={groupCls}>
                {pages.map((p) => {
                  const I = PAGE_ICON[p];
                  return (
                    <Command.Item key={p} value={`go ${t.pages[p]} ${p}`} className={itemCls} onSelect={run(() => prefs.go(p))}>
                      <I />{t.pages[p]}
                      <span className="ms-auto flex items-center gap-1"><Kbd>G</Kbd><Kbd>{goKey[p]}</Kbd></span>
                    </Command.Item>
                  );
                })}
              </Command.Group>
              <Command.Group heading={t.shell.cmdModules} className={groupCls}>
                {MODULES.filter((m) => m.status === 'entitled').map((m) => (
                  <Command.Item key={m.id} value={`module ${m.name.en} ${m.name.fa}`} className={itemCls} onSelect={run(() => prefs.go(m.id === 'project-controls' ? 'pc' : m.id === 'finance' ? 'finance' : 'launcher'))}>
                    <ModuleIcon id={m.id} />{l(m.name)}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading={t.shell.cmdProjects} className={groupCls}>
                {PROJECTS.map((p) => (
                  <Command.Item key={p.id} value={`project ${p.code} ${p.name.en} ${p.name.fa}`} className={itemCls} onSelect={run(() => { setProjectId(p.id); prefs.go('project'); })}>
                    <ProjectDot colour={p.colour} />{l(p.name)}<Code className="ms-auto text-xs text-fg-2">{p.code}</Code>
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading={t.shell.cmdCreate} className={groupCls}>
                {create.map((c) => (
                  <Command.Item key={c.id} value={`new create ${c.label}`} className={itemCls} onSelect={run(() => toast(`${t.common.new}: ${c.label}`))}>
                    <Plus />{t.common.new}: {c.label}
                  </Command.Item>
                ))}
              </Command.Group>
              <Command.Group heading={t.shell.cmdActions} className={groupCls}>
                <Command.Item value="theme dark light" className={itemCls} onSelect={run(() => prefs.set({ theme: prefs.theme === 'dark' ? 'light' : 'dark' }))}>
                  {prefs.theme === 'dark' ? <Sun /> : <Moon />}{t.shell.toggleTheme}
                </Command.Item>
                <Command.Item value="language persian english" className={itemCls} onSelect={run(() => prefs.set({ lang: prefs.lang === 'fa' ? 'en' : 'fa' }))}>
                  <Languages />{t.shell.switchLanguage}
                </Command.Item>
                <Command.Item value="density compact comfortable" className={itemCls} onSelect={run(() => prefs.set({ density: prefs.density === 'compact' ? 'comfortable' : 'compact' }))}>
                  <Rows3 />{t.shell.toggleDensity}
                </Command.Item>
                <Command.Item value="sidebar collapse" className={itemCls} onSelect={run(() => prefs.toggleCollapsed())}>
                  <PanelLeft className="flip-rtl" />{t.shell.shortcutsList.sidebar}<span className="ms-auto"><Kbd>[</Kbd></span>
                </Command.Item>
              </Command.Group>
            </Command.List>
            <div className="flex items-center gap-3 border-t border-line px-3.5 py-2 text-xs text-fg-2">
              <span className="flex items-center gap-1"><Kbd>↑</Kbd><Kbd>↓</Kbd>{t.shell.shortcutsList.nav}</span>
              <span className="flex items-center gap-1"><Kbd>↵</Kbd>{t.shell.open}</span>
              <ArrowRight className="ms-auto size-3.5 flip-rtl" />
            </div>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/* ---------------------------------------------------------------- shortcuts help */

export function ShortcutsDialog() {
  const { t } = useT();
  const { helpOpen, setHelpOpen } = useShell();
  const s = t.shell.shortcutsList;
  const rows: Array<[string, string[]]> = [
    [s.palette, ['⌘', 'K']], [s.search, ['/']], [s.sidebar, ['[']], [s.goDashboard, ['G', 'D']], [s.goFinance, ['G', 'F']],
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

/* ---------------------------------------------------------------- breadcrumbs */

export function Breadcrumbs({ items }: { items: Array<{ label: ReactNode; onClick?: () => void }> }) {
  const { t } = useT();
  return (
    <nav aria-label={t.nav.breadcrumb} className="flex min-w-0 items-center gap-1 text-sm">
      {items.map((it, i) => (
        <span key={i} className="flex min-w-0 items-center gap-1">
          {i > 0 && <span aria-hidden className="text-fg-3">/</span>}
          {it.onClick ? (
            <button type="button" onClick={it.onClick} className="truncate rounded-sm px-1 text-fg-2 hover:bg-surface-2 hover:text-fg">{it.label}</button>
          ) : (
            <span aria-current={i === items.length - 1 ? 'page' : undefined} className={cn('truncate px-1', i === items.length - 1 ? 'font-medium text-fg' : 'text-fg-2')}>{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}
