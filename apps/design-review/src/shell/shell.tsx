/* Application shell of the design review (docs/design/APPLICATION_SHELL_ARCHITECTURE.md): one shell, three contexts
   (owner console, company, project), compact rail, mobile drawer and bottom bar, command palette, Ask PAX panel. */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import {
  ArrowLeft, Bell, Gauge, Check, ChevronDown, ChevronsUpDown, CircleHelp, Command, FolderKanban, Home, Languages, Menu, Moon, PanelLeft, Plus,
  Search, Sparkles, Sun, X, CheckCheck, LogOut, LayoutGrid, ShieldCheck,
} from 'lucide-react';
import {
  cn, Dialog, DialogContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger, PaxMonogram, Popover, PopoverContent, PopoverTrigger, Tooltip, TooltipProvider,
} from '@pax/ui';
import { useL } from '../lib/i18n';
import { usePrefs, type Screen } from '../lib/prefs';
import { ACTIVITY, COMPANY, PROJECTS, project } from '../data/core';
import { Av, HealthDot } from '../ui/kit';
import { COMPANY_NAV, contextOf, moduleNav, OWNER_NAV, PROJECT_NAV, SETTINGS_ITEMS, type NavItem, type NavSection } from './nav';
import { AskPanel } from './ask';

interface ShellState { askOpen: boolean; setAsk: (v: boolean) => void; palette: boolean; setPalette: (v: boolean) => void }
const ShellCtx = createContext<ShellState>({ askOpen: false, setAsk: () => {}, palette: false, setPalette: () => {} });
export const useShell = () => useContext(ShellCtx);

export function ShellProvider({ children }: { children: ReactNode }) {
  const [askOpen, setAsk] = useState(false);
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((v) => !v); }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); setAsk((v) => !v); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);
  return <ShellCtx.Provider value={{ askOpen, setAsk, palette, setPalette }}><TooltipProvider delayDuration={300}>{children}</TooltipProvider></ShellCtx.Provider>;
}

export interface Crumb { label: ReactNode; screen?: Screen }

export function Shell({ crumbs, children, full, projectId = 'p1', actions }: { crumbs: Crumb[]; children: ReactNode; full?: boolean; projectId?: string; actions?: ReactNode }) {
  const { screen } = usePrefs();
  const { askOpen } = useShell();
  const ctx = contextOf(screen);
  const [rail, setRail] = useState(false);
  const [drawer, setDrawer] = useState(false);
  return (
    <div className="flex h-dvh overflow-hidden bg-canvas">
      <aside className={cn('hidden shrink-0 border-e border-[var(--sb-line)] bg-[var(--sb-bg)] text-[var(--sb-fg)] md:flex', rail ? 'w-[60px]' : 'w-[248px]')}>
        <SideNav ctx={ctx} rail={rail} projectId={projectId} onToggle={() => setRail((v) => !v)} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-50 md:hidden">
          <button type="button" aria-label="close" className="absolute inset-0 bg-[var(--overlay)]" onClick={() => setDrawer(false)} />
          <aside className="absolute inset-y-0 start-0 flex w-[280px] bg-[var(--sb-bg)] text-[var(--sb-fg)] shadow-xl">
            <SideNav ctx={ctx} rail={false} projectId={projectId} onNavigate={() => setDrawer(false)} />
          </aside>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar crumbs={crumbs} ctx={ctx} onMenu={() => setDrawer(true)} actions={actions} />
        <main className={cn('min-h-0 flex-1 thin-scroll', full ? 'flex flex-col overflow-hidden' : 'overflow-y-auto pb-20 md:pb-0')}>{children}</main>
        {ctx !== 'owner' && <MobileBar />}
      </div>
      {askOpen && <AskPanel ctx={ctx} projectId={projectId} />}
      <Palette />
    </div>
  );
}

/* ---------------------------------------------------------------- sidebar */

function SideNav({ ctx, rail, projectId, onToggle, onNavigate }: { ctx: 'owner' | 'company' | 'project'; rail: boolean; projectId: string; onToggle?: () => void; onNavigate?: () => void }) {
  const { t, L } = useL();
  const { go, screen, sub } = usePrefs();
  const { setPalette } = useShell();
  /* Design System v3: an open module takes over this same sidebar with its own sections (no second menu on the page) */
  const mod = screen === 'module' ? moduleNav(sub) : null;
  const sections: NavSection[] = mod
    ? [{ items: [{ key: 'overview', label: { fa: 'نمای کلی', en: 'Overview', fr: 'Vue d’ensemble' }, icon: Gauge, screen: 'module', sub: sub ?? 'finance' }] }, ...mod.sections]
    : ctx === 'owner' ? OWNER_NAV : ctx === 'project' ? PROJECT_NAV : COMPANY_NAV;
  const p = project(projectId);
  const nav = (i: NavItem) => { if (i.screen) { go(i.screen, i.sub ?? null); onNavigate?.(); } };
  const active = (i: NavItem) => i.screen === screen && (i.sub ?? null) === (sub ?? null) && !i.key.startsWith('fav');
  return (
    <div className="flex min-h-0 w-full flex-col">
      <div className={cn('flex h-14 shrink-0 items-center gap-2 px-3', rail && 'justify-center px-0')}>
        <WorkspaceSwitcher ctx={ctx} rail={rail} />
        {!rail && onToggle && (
          <Tooltip content={t('جمع کردن منو', 'Collapse sidebar', 'Réduire le menu')}>
            <button type="button" onClick={onToggle} className="ms-auto rounded-md p-1.5 text-[var(--sb-fg-2)] hover:bg-[var(--sb-hover)]" aria-label={t('جمع کردن منو', 'Collapse sidebar', 'Réduire le menu')}><PanelLeft className="size-4 rtl:-scale-x-100" /></button>
          </Tooltip>
        )}
      </div>
      {rail && onToggle && <button type="button" onClick={onToggle} className="mx-auto mb-2 rounded-md p-1.5 text-[var(--sb-fg-2)] hover:bg-[var(--sb-hover)]" aria-label={t('باز کردن منو', 'Expand sidebar', 'Déplier le menu')}><PanelLeft className="size-4 ltr:-scale-x-100" /></button>}

      {!rail && (
        <div className="flex gap-1.5 px-3 pb-3">
          <button type="button" onClick={() => setPalette(true)} className="flex h-8 flex-1 items-center gap-2 rounded-md border border-[var(--sb-line)] px-2 text-xs text-[var(--sb-fg-2)] hover:bg-[var(--sb-hover)]">
            <Search className="size-3.5" /><span className="flex-1 text-start">{t('جست‌وجو یا فرمان', 'Search or jump to', 'Rechercher ou aller à')}</span><kbd className="ltr rounded border border-[var(--sb-line)] px-1 text-[10px]">⌘K</kbd>
          </button>
          {ctx !== 'owner' && <QuickCreate />}
        </div>
      )}

      {mod && !rail && (
        <div className="mx-3 mb-3 rounded-lg border border-[var(--sb-line)] p-2" data-module-header>
          <button type="button" onClick={() => { go('home'); onNavigate?.(); }} className="mb-1.5 flex items-center gap-1 text-[11px] text-[var(--sb-fg-2)] hover:text-[var(--sb-fg)]"><ArrowLeft className="size-3 rtl:-scale-x-100" />{t('همه‌ی ماژول‌ها', 'All modules', 'Tous les modules')}</button>
          <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--sb-fg)]"><span className="grid size-6 place-items-center rounded-md text-white" style={{ background: mod.accent }}><mod.icon className="size-3.5" /></span>{L(mod.title)}</div>
        </div>
      )}

      {ctx === 'project' && !rail && (
        <div className="mx-3 mb-3 rounded-lg border border-[var(--sb-line)] p-2">
          <button type="button" onClick={() => { go('home'); onNavigate?.(); }} className="mb-1.5 flex items-center gap-1 text-[11px] text-[var(--sb-fg-2)] hover:text-[var(--sb-fg)]"><ArrowLeft className="size-3 rtl:-scale-x-100" />{t('همه‌ی پروژه‌ها', 'All projects', 'Tous les projets')}</button>
          <ProjectSwitcher current={p.id} />
        </div>
      )}

      <nav className="sb-scroll flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-2 pb-3">
        {sections.map((s, i) => (
          <div key={i} className="flex flex-col gap-px">
            {s.label && !rail && <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--sb-fg-2)]">{L(s.label)}</div>}
            {s.items.map((it) => <SideItem key={it.key} item={it} rail={rail} active={active(it)} onClick={() => nav(it)} />)}
            {ctx === 'company' && s.label?.en === 'Company work' && !rail && (
              <div className="mt-2 flex flex-col gap-px">
                <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-wide text-[var(--sb-fg-2)]">{t('پروژه‌های اخیر', 'Recent projects', 'Projets récents')}</div>
                {PROJECTS.slice(0, 4).map((pr) => (
                  <button key={pr.id} type="button" onClick={() => { go('project'); onNavigate?.(); }} className="flex h-8 items-center gap-2 rounded-md px-2 text-[13px] text-[var(--sb-fg)] hover:bg-[var(--sb-hover)]">
                    <HealthDot h={pr.health} label={false} /><span className="ltr shrink-0 text-[11px] text-[var(--sb-fg-2)]">{pr.code}</span><span className="truncate">{L(pr.name)}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        ))}
      </nav>

      <div className="flex flex-col gap-px border-t border-[var(--sb-line)] p-2">
        {ctx !== 'owner' && <SettingsMenu rail={rail} />}
        <SideItem rail={rail} active={false} item={{ key: 'help', label: { fa: 'راهنما و پشتیبانی', en: 'Help and support', fr: 'Aide et support' }, icon: CircleHelp }} onClick={() => {}} />
        <UserMenu rail={rail} />
      </div>
    </div>
  );
}

function SideItem({ item, rail, active, onClick }: { item: NavItem; rail: boolean; active: boolean; onClick: () => void }) {
  const { L, t } = useL();
  const Icon = item.icon;
  const body = (
    <button type="button" onClick={onClick} aria-current={active ? 'page' : undefined} disabled={item.planned && !item.screen}
      className={cn('group relative flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors',
        active ? 'bg-[var(--sb-active)] font-medium text-[var(--sb-active-fg)]' : 'text-[var(--sb-fg)] hover:bg-[var(--sb-hover)]',
        item.planned && 'opacity-60', rail && 'justify-center px-0')}>
      {active && <span className="absolute inset-y-1.5 start-0 w-0.5 rounded-full bg-[var(--sb-tile)]" aria-hidden />}
      <Icon className={cn('size-4 shrink-0', active ? 'text-[var(--sb-active-fg)]' : 'text-[var(--sb-fg-2)] group-hover:text-[var(--sb-fg)]')} style={item.accent ? { color: item.accent } : undefined} />
      {!rail && <span className="flex-1 truncate text-start">{L(item.label)}</span>}
      {!rail && item.count !== undefined && <span className="num rounded-full bg-[var(--sb-tile)] px-1.5 text-[10px] font-semibold leading-4 text-white">{item.count}</span>}
      {!rail && item.planned && <span className="rounded border border-[var(--sb-line)] px-1 text-[9px] text-[var(--sb-fg-2)]">{t('برنامه', 'planned', 'prévu')}</span>}
    </button>
  );
  return rail ? <Tooltip content={L(item.label)} side="right">{body}</Tooltip> : body;
}

function WorkspaceSwitcher({ ctx, rail }: { ctx: string; rail: boolean }) {
  const { t, L } = useL();
  const { go } = usePrefs();
  const owner = ctx === 'owner';
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn('flex min-w-0 items-center gap-2 rounded-md p-1 hover:bg-[var(--sb-hover)]', !rail && 'flex-1')}>
          <span className="shrink-0 overflow-hidden rounded-md"><PaxMonogram size={28} tile={owner ? '#0f2533' : 'var(--sb-tile)'} /></span>
          {!rail && (
            <span className="min-w-0 flex-1 text-start leading-tight">
              <span className="block truncate text-[13px] font-semibold">{owner ? t('کنسول مالک PAX', 'PAX Owner Console', 'Console PAX') : L(COMPANY.name)}</span>
              <span className="block truncate text-[11px] text-[var(--sb-fg-2)]">{owner ? t('محیط پلتفرم', 'Platform workspace', 'Espace plateforme') : L(COMPANY.industry)}</span>
            </span>
          )}
          {!rail && <ChevronsUpDown className="size-3.5 shrink-0 text-[var(--sb-fg-2)]" />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>{t('شرکت‌های شما', 'Your companies', 'Vos entreprises')}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => go('home')}><Check className={cn('size-4', owner && 'invisible')} />{L(COMPANY.name)}</DropdownMenuItem>
        <DropdownMenuItem><span className="size-4" />{t('شرکت بازرگانی آریا (نمونه)', 'Aria Trading Co. (sample)', 'Aria Négoce (exemple)')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>{t('فقط کارکنان PAX', 'PAX staff only', 'Personnel PAX uniquement')}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => go('owner')}><ShieldCheck className="size-4" />{t('کنسول مالک (برنامه‌ی جدا)', 'Owner console (separate app)', 'Console propriétaire (app séparée)')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ProjectSwitcher({ current }: { current: string }) {
  const { L, t } = useL();
  const { go } = usePrefs();
  const p = project(current);
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="flex w-full items-center gap-2 rounded-md p-1 text-start hover:bg-[var(--sb-hover)]">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[var(--sb-hover)]"><FolderKanban className="size-4" /></span>
          <span className="min-w-0 flex-1 leading-tight"><span className="ltr block text-[11px] text-[var(--sb-fg-2)]">{p.code}</span><span className="block truncate text-[13px] font-semibold">{L(p.name)}</span></span>
          <ChevronDown className="size-3.5 text-[var(--sb-fg-2)]" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-1">
        <div className="px-2 py-1.5 text-xs text-fg-2">{t('پروژه‌هایی که می‌بینید', 'Projects you can see', 'Projets visibles')}</div>
        {PROJECTS.map((x) => (
          <button key={x.id} type="button" onClick={() => go('project')} className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-start text-sm hover:bg-surface-2">
            <HealthDot h={x.health} label={false} /><span className="ltr w-16 shrink-0 text-xs text-fg-2">{x.code}</span><span className="flex-1 truncate">{L(x.name)}</span>{x.id === current && <Check className="size-4 text-accent" />}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function QuickCreate() {
  const { t } = useL();
  const items = [
    t('گزارش روزانه', 'Daily report', 'Rapport journalier'), t('درخواست خرید', 'Purchase request', 'Demande d’achat'), t('سند پرداخت', 'Payment voucher', 'Bon de paiement'),
    t('گزارش رویداد ایمنی', 'Safety observation', 'Observation sécurité'), t('نامه', 'Letter', 'Courrier'), t('پروژه', 'Project', 'Projet'),
  ];
  return (
    <DropdownMenu>
      <Tooltip content={t('ایجاد سریع', 'Quick create', 'Création rapide')}>
        <DropdownMenuTrigger asChild>
          <button type="button" aria-label={t('ایجاد سریع', 'Quick create', 'Création rapide')} className="flex size-8 items-center justify-center rounded-md bg-[var(--sb-tile)] text-white hover:opacity-90"><Plus className="size-4" /></button>
        </DropdownMenuTrigger>
      </Tooltip>
      <DropdownMenuContent align="start">{items.map((i) => <DropdownMenuItem key={i}>{i}</DropdownMenuItem>)}</DropdownMenuContent>
    </DropdownMenu>
  );
}

function SettingsMenu({ rail }: { rail: boolean }) {
  const { t, L } = useL();
  const { go } = usePrefs();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <div><SideItem rail={rail} active={false} item={{ key: 'settings', label: { fa: 'تنظیمات شرکت', en: 'Company settings', fr: 'Paramètres' }, icon: LayoutGrid }} onClick={() => {}} /></div>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel>{t('فقط مدیران', 'Administrators only', 'Administrateurs')}</DropdownMenuLabel>
        {SETTINGS_ITEMS.map((i) => <DropdownMenuItem key={i.key} onSelect={() => i.screen && go(i.screen)}><i.icon className="size-4" />{L(i.label)}</DropdownMenuItem>)}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu({ rail }: { rail: boolean }) {
  const { t } = useL();
  const { lang, theme, set } = usePrefs();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className={cn('flex h-10 items-center gap-2 rounded-md px-2 hover:bg-[var(--sb-hover)]', rail && 'justify-center px-0')}>
          <Av id="u1" size={24} />
          {!rail && <span className="min-w-0 flex-1 text-start leading-tight"><span className="block truncate text-[13px] font-medium">Negar Rahimi</span><span className="block truncate text-[11px] text-[var(--sb-fg-2)]">{t('مدیر پروژه', 'Project manager', 'Cheffe de projet')}</span></span>}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel><Languages className="me-1 inline size-3.5" />{t('زبان', 'Language', 'Langue')}</DropdownMenuLabel>
        {(['fa', 'en', 'fr'] as const).map((l) => <DropdownMenuItem key={l} onSelect={() => set({ lang: l })}><Check className={cn('size-4', lang !== l && 'invisible')} />{l === 'fa' ? 'فارسی' : l === 'en' ? 'English' : 'Français'}</DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => set({ theme: theme === 'dark' ? 'light' : 'dark' })}>{theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}{theme === 'dark' ? t('حالت روشن', 'Light mode', 'Mode clair') : t('حالت تیره', 'Dark mode', 'Mode sombre')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem><LogOut className="size-4" />{t('خروج', 'Sign out', 'Se déconnecter')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------------------------------------------------------- top bar */

function TopBar({ crumbs, ctx, onMenu, actions }: { crumbs: Crumb[]; ctx: string; onMenu: () => void; actions?: ReactNode }) {
  const { t } = useL();
  const { go } = usePrefs();
  const { setAsk, askOpen, setPalette } = useShell();
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-[var(--top-bg)] px-3 md:px-4">
      <button type="button" onClick={onMenu} className="rounded-md p-1.5 hover:bg-surface-2 md:hidden" aria-label={t('منو', 'Menu', 'Menu')}><Menu className="size-5" /></button>
      <nav aria-label={t('مسیر صفحه', 'Breadcrumb', 'Fil d’Ariane')} className="flex min-w-0 flex-1 items-center gap-1.5 text-sm">
        {crumbs.map((c, i) => (
          <span key={i} className={cn('flex min-w-0 items-center gap-1.5', i < crumbs.length - 1 && 'hidden sm:flex')}>
            {i > 0 && <span className="text-fg-3">/</span>}
            {c.screen && i < crumbs.length - 1
              ? <button type="button" onClick={() => go(c.screen!)} className="truncate text-fg-2 hover:text-fg">{c.label}</button>
              : <span className={cn('truncate', i === crumbs.length - 1 ? 'font-medium text-fg' : 'text-fg-2')}>{c.label}</span>}
          </span>
        ))}
      </nav>
      {actions}
      <button type="button" onClick={() => setPalette(true)} className="hidden h-8 w-64 items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 text-xs text-fg-2 hover:border-line-strong lg:flex">
        <Search className="size-3.5" /><span className="flex-1 text-start">{t('جست‌وجو در همه‌چیز…', 'Search everything…', 'Rechercher partout…')}</span><kbd className="ltr rounded border border-line px-1 text-[10px]">⌘K</kbd>
      </button>
      <button type="button" onClick={() => setPalette(true)} className="rounded-md p-1.5 hover:bg-surface-2 lg:hidden" aria-label={t('جست‌وجو', 'Search', 'Rechercher')}><Search className="size-4" /></button>
      {ctx !== 'owner' && (
        <button type="button" onClick={() => setAsk(!askOpen)} aria-pressed={askOpen}
          className={cn('flex h-8 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium', askOpen ? 'bg-accent text-on-accent' : 'bg-accent-soft text-accent-text hover:bg-accent-soft-strong')}>
          <Sparkles className="size-3.5" /><span className="hidden sm:inline">Ask PAX</span>
        </button>
      )}
      {ctx !== 'owner' && (
        <Tooltip content={t('تأییدها', 'Approvals', 'Approbations')}>
          <button type="button" onClick={() => go('approvals')} className="relative rounded-md p-1.5 hover:bg-surface-2" aria-label={t('تأییدها', 'Approvals', 'Approbations')}>
            <CheckCheck className="size-4" /><span className="num absolute -top-0.5 end-0 rounded-full bg-danger px-1 text-[9px] font-bold leading-[14px] text-white">8</span>
          </button>
        </Tooltip>
      )}
      <Notifications />
    </header>
  );
}

function Notifications() {
  const { t, L } = useL();
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="relative rounded-md p-1.5 hover:bg-surface-2" aria-label={t('اعلان‌ها', 'Notifications', 'Notifications')}>
          <Bell className="size-4" /><span className="absolute end-1 top-1 size-2 rounded-full bg-accent ring-2 ring-[var(--top-bg)]" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between border-b border-line px-3 py-2"><span className="text-sm font-semibold">{t('اعلان‌ها', 'Notifications', 'Notifications')}</span><button type="button" className="text-xs text-accent-text">{t('همه خوانده شد', 'Mark all read', 'Tout marquer lu')}</button></div>
        <ul className="max-h-96 divide-y divide-line overflow-y-auto">
          {ACTIVITY.map((a, i) => (
            <li key={i} className="flex gap-2.5 px-3 py-2.5 text-sm"><Av id={a.who} size={24} /><span className="min-w-0 flex-1"><span className="text-fg">{L(a.what)}</span><span className="num block text-xs text-fg-2">{a.when < 60 ? `${a.when} ${t('دقیقه پیش', 'min ago', 'min')}` : `${Math.round(a.when / 60)} ${t('ساعت پیش', 'h ago', 'h')}`}</span></span>{i < 2 && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" />}</li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}

function MobileBar() {
  const { t } = useL();
  const { go, screen } = usePrefs();
  const { setPalette } = useShell();
  const items: { s: Screen | null; icon: typeof Home; l: string; onClick?: () => void }[] = [
    { s: 'home', icon: Home, l: t('امروز', 'Today', 'Aujourd’hui') },
    { s: 'approvals', icon: CheckCheck, l: t('تأییدها', 'Approvals', 'Approbations') },
    { s: 'project', icon: FolderKanban, l: t('پروژه', 'Project', 'Projet') },
    { s: null, icon: Search, l: t('جست‌وجو', 'Search', 'Rechercher'), onClick: () => setPalette(true) },
  ];
  return (
    <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] md:hidden">
      {items.map((i) => (
        <button key={i.l} type="button" onClick={i.onClick ?? (() => i.s && go(i.s))} className={cn('flex flex-col items-center gap-0.5 py-2 text-[11px]', screen === i.s ? 'text-accent-text' : 'text-fg-2')}>
          <i.icon className="size-5" />{i.l}
        </button>
      ))}
    </nav>
  );
}

/* ---------------------------------------------------------------- command palette */

function Palette() {
  const { t, L } = useL();
  const { go } = usePrefs();
  const { palette, setPalette, setAsk } = useShell();
  const [q, setQ] = useState('');
  const groups: { label: string; items: { label: string; hint?: string; run: () => void }[] }[] = [
    { label: t('برو به', 'Go to', 'Aller à'), items: [
      { label: t('امروز من', 'My day', 'Ma journée'), run: () => go('home') },
      { label: t('برنامه‌ی زمانی RF-2041', 'RF-2041 schedule', 'Planning RF-2041'), hint: 'G S', run: () => go('schedule') },
      { label: t('تأییدها', 'Approvals', 'Approbations'), hint: 'G A', run: () => go('approvals') },
      { label: t('سفارش‌های خرید', 'Purchase orders', 'Commandes'), run: () => go('grid') },
      { label: t('نقش‌ها و دسترسی', 'Roles and access', 'Rôles et accès'), run: () => go('roles') },
      { label: t('مطالعه‌ی HAZOP واحد ۲۰۰', 'HAZOP study — unit 200', 'Étude HAZOP — unité 200'), run: () => go('hazop') },
      ...PROJECTS.map((p) => ({ label: `${p.code} · ${L(p.name)}`, run: () => go('project') })),
    ] },
    { label: t('ایجاد', 'Create', 'Créer'), items: [
      { label: t('گزارش روزانه‌ی تازه', 'New daily report', 'Nouveau rapport journalier'), run: () => {} },
      { label: t('درخواست خرید تازه', 'New purchase request', 'Nouvelle demande d’achat'), run: () => {} },
    ] },
    { label: 'Ask PAX', items: [{ label: t('از PAX بپرس…', 'Ask PAX…', 'Demander à PAX…'), hint: '⌘J', run: () => setAsk(true) }] },
  ];
  const ql = q.trim().toLowerCase();
  return (
    <Dialog open={palette} onOpenChange={(o) => { setPalette(o); if (!o) setQ(''); }}>
      <DialogContent className="w-[min(640px,calc(100vw-32px))]" hideTitle closeLabel={t('بستن', 'Close', 'Fermer')} title={t('جست‌وجو و فرمان', 'Search and commands', 'Recherche et commandes')}>
        <div className="flex items-center gap-2 border-b border-line px-3"><Command className="size-4 text-fg-2" /><input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('پروژه، سند، فعالیت، فرمان…', 'Project, record, activity, command…', 'Projet, document, activité, commande…')} className="h-12 flex-1 bg-transparent text-sm outline-none" /><button type="button" onClick={() => setPalette(false)} aria-label="close"><X className="size-4 text-fg-2" /></button></div>
        <div className="max-h-[50vh] overflow-y-auto p-1">
          {groups.map((g) => {
            const items = g.items.filter((i) => !ql || i.label.toLowerCase().includes(ql));
            if (!items.length) return null;
            return (
              <div key={g.label} className="py-1">
                <div className="px-2 py-1 text-[11px] font-medium text-fg-2">{g.label}</div>
                {items.map((i) => <button key={i.label} type="button" onClick={() => { i.run(); setPalette(false); }} className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-start text-sm hover:bg-surface-2"><span>{i.label}</span>{i.hint && <kbd className="ltr text-[10px] text-fg-2">{i.hint}</kbd>}</button>)}
              </div>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
