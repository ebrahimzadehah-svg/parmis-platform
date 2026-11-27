/* Owner console — company management (design review 2). One view toolbar (search, filter chips AND across fields /
   OR within, saved views, sort, column visibility, density), multi-select with a bulk bar and confirm dialogs that ask
   for a reason, footer counts, and a side peek record panel with "3 of 60" stepping (buttons and J/K), tabs Overview /
   Users / Activity, read-only "view as company" and a session-only flag override (both concepts).
   All companies are synthetic (src/data/owner.ts). */
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, Building2, Check, ChevronDown, ChevronUp, Columns3, Download, Eye, Hourglass, Lock, Mail, Plus, Search,
  ShieldCheck, ShieldOff, StickyNote, TriangleAlert, Unlock, Users, X, Bookmark, Activity as ActivityIcon, Globe, CalendarClock,
} from 'lucide-react';
import {
  Button, Checkbox, cn, Dialog, DialogContent, DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, Switch, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip,
} from '@pax/ui';
import { Shell } from '../shell/shell';
import { Concept, Pill, Seg } from '../ui/kit';
import { useFmt, useL, type Tri } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { MODULE_NAMES } from '../data/core';
import {
  AUDIT, AVAIL_META, availabilityOf, COUNTRY, daysUntil, FLAGS, HEALTH_META, INDUSTRY, isoDaysFrom, KIND_META, OFFERS, PLAN_META, SOURCE_META,
  STATUS_META, STAFF, staff, TENANTS, tenantUsers, type IndustryKey, type Tenant, type TenantKind, type TenantStatus,
} from '../data/owner';
import { EnvBadge, StaffAvatar, useAgo } from './owner';

/* ---------------------------------------------------------------- model */

type ColKey = 'country' | 'industry' | 'kind' | 'status' | 'offer' | 'modules' | 'seats' | 'created' | 'lastActive' | 'health';
type SortKey = 'name' | ColKey;
type ViewKey = 'all' | 'trials' | 'attention' | 'internal' | string;
interface Filters { status: TenantStatus[]; kind: TenantKind[]; industry: IndustryKey[]; country: string[] }
const NO_FILTERS: Filters = { status: [], kind: [], industry: [], country: [] };
interface SavedView { id: string; name: string; everyone: boolean; filters: Filters; q: string }
interface Note { tenantId: string; text: string; when: number; kind: 'note' | 'change'; reason?: string; action?: string }

const COLS: { key: ColKey; label: Tri; hide: string; num?: boolean }[] = [
  { key: 'country', label: { fa: 'کشور', en: 'Country', fr: 'Pays' }, hide: 'hidden md:table-cell' },
  { key: 'industry', label: { fa: 'صنعت', en: 'Industry', fr: 'Secteur' }, hide: 'hidden xl:table-cell' },
  { key: 'kind', label: { fa: 'نوع', en: 'Kind', fr: 'Type' }, hide: 'hidden md:table-cell' },
  { key: 'status', label: { fa: 'وضعیت', en: 'Status', fr: 'Statut' }, hide: '' },
  { key: 'offer', label: { fa: 'پلن / بسته', en: 'Plan / bundle', fr: 'Plan / offre' }, hide: 'hidden lg:table-cell' },
  { key: 'modules', label: { fa: 'ماژول', en: 'Modules', fr: 'Modules' }, hide: 'hidden xl:table-cell', num: true },
  { key: 'seats', label: { fa: 'صندلی', en: 'Seats', fr: 'Licences' }, hide: 'hidden md:table-cell', num: true },
  { key: 'created', label: { fa: 'ساخته‌شده', en: 'Created', fr: 'Créée' }, hide: 'hidden 2xl:table-cell' },
  { key: 'lastActive', label: { fa: 'آخرین فعالیت', en: 'Last activity', fr: 'Dernière activité' }, hide: 'hidden lg:table-cell' },
  { key: 'health', label: { fa: 'سلامت', en: 'Health', fr: 'Santé' }, hide: 'hidden sm:table-cell' },
];

const needsAttention = (x: Tenant) => x.health !== 'good' || x.status === 'provisioning' || x.status === 'suspended' || !!x.issue;
const trialSoon = (x: Tenant) => !!x.trialEnds && daysUntil(x.trialEnds) <= 14;
const VIEW_FN: Record<string, (x: Tenant) => boolean> = {
  all: () => true, trials: trialSoon, attention: needsAttention, internal: (x) => x.kind === 'internal' || x.kind === 'sandbox',
};

function TenantTile({ x, size = 28 }: { x: Tenant; size?: number }) {
  const hue = [...x.slug].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  const ini = x.name.replace(/^PAX /, '').split(/[\s—-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span aria-hidden className="ltr inline-flex shrink-0 items-center justify-center rounded-md font-semibold text-white" style={{ width: size, height: size, fontSize: size * 0.38, background: `hsl(${hue} 34% 42%)` }}>{ini}</span>;
}

/* ---------------------------------------------------------------- screen */

export function CompaniesScreen() {
  const { t, L, lang } = useL();
  const f = useFmt();
  const ago = useAgo();
  const { density, set } = usePrefs();
  const nameOf = (x: Tenant) => (lang === 'fa' && x.nameFa ? x.nameFa : x.name);

  const [rows, setRows] = useState<Tenant[]>(() => TENANTS.map((x) => ({ ...x })));
  const [view, setView] = useState<ViewKey>('all');
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'lastActive', dir: 'asc' });
  const [cols, setCols] = useState<ColKey[]>(COLS.map((c) => c.key));
  const [sel, setSel] = useState<string[]>([]);
  const [peek, setPeek] = useState<string | null>(null);
  const [dialog, setDialog] = useState<'extend' | 'note' | 'export' | 'save' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [saved, setSaved] = useState<SavedView[]>([]);
  const toastTimer = useRef<number | undefined>(undefined);
  const say = (s: string) => { setToast(s); window.clearTimeout(toastTimer.current); toastTimer.current = window.setTimeout(() => setToast(null), 4200); };

  const savedView = saved.find((v) => v.id === view);
  const base = useMemo(() => rows.filter(VIEW_FN[view] ?? (() => true)), [rows, view]);
  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase();
    return base.filter((x) =>
      (!ql || x.name.toLowerCase().includes(ql) || x.slug.includes(ql) || (x.nameFa ?? '').includes(q.trim()) || x.admin.toLowerCase().includes(ql)) &&
      (!filters.status.length || filters.status.includes(x.status)) && (!filters.kind.length || filters.kind.includes(x.kind)) &&
      (!filters.industry.length || filters.industry.includes(x.industry)) && (!filters.country.length || filters.country.includes(x.country)));
  }, [base, q, filters]);
  const sorted = useMemo(() => {
    const v = (x: Tenant): string | number => {
      switch (sort.key) {
        case 'name': return nameOf(x).toLowerCase();
        case 'country': return L(COUNTRY[x.country]!.name);
        case 'industry': return L(INDUSTRY[x.industry]);
        case 'kind': return x.kind;
        case 'status': return x.status;
        case 'offer': return OFFERS[x.offer].name;
        case 'modules': return x.entitlements.length;
        case 'seats': return x.seatsUsed / x.seatsLimit;
        case 'created': return x.created;
        case 'lastActive': return x.status === 'provisioning' ? 1e9 : x.lastActive;
        case 'health': return ['risk', 'watch', 'good'].indexOf(x.health);
      }
    };
    const out = [...filtered].sort((a, b) => { const A = v(a); const B = v(b); return (A < B ? -1 : A > B ? 1 : 0) * (sort.dir === 'asc' ? 1 : -1); });
    if (view === 'trials' && sort.key === 'lastActive') out.sort((a, b) => (a.trialEnds ?? '').localeCompare(b.trialEnds ?? ''));
    return out;
  }, [filtered, sort, view, lang]); // eslint-disable-line react-hooks/exhaustive-deps

  const peekIndex = peek ? sorted.findIndex((x) => x.id === peek) : -1;
  const step = (d: number) => { if (!sorted.length) return; const i = peekIndex < 0 ? 0 : Math.min(sorted.length - 1, Math.max(0, peekIndex + d)); setPeek(sorted[i]!.id); };
  useEffect(() => {
    if (!peek) return;
    const h = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (dialog || el?.closest('input, textarea, [role="dialog"], [role="menu"]')) return;
      if (e.key === 'j' || e.key === 'J') { e.preventDefault(); step(1); }
      if (e.key === 'k' || e.key === 'K') { e.preventDefault(); step(-1); }
      if (e.key === 'Escape') setPeek(null);
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });
  useEffect(() => { document.getElementById(`row-${peek}`)?.scrollIntoView({ block: 'nearest' }); }, [peek]);

  const toggleSort = (key: SortKey) => setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
  const allSel = sorted.length > 0 && sorted.every((x) => sel.includes(x.id));
  const someSel = sorted.some((x) => sel.includes(x.id));
  const selRows = rows.filter((x) => sel.includes(x.id));
  const selTrials = selRows.filter((x) => x.kind === 'trial' && x.trialEnds);
  const activeFilters = Object.values(filters).reduce((n, a) => n + a.length, 0);
  const show = (k: ColKey) => cols.includes(k);
  const totalSeats = sorted.reduce((a, x) => a + x.seatsUsed, 0);
  const totalLimit = sorted.reduce((a, x) => a + x.seatsLimit, 0);

  const views: { k: ViewKey; l: string; n: number; icon?: ReactNode }[] = [
    { k: 'all', l: t('همه', 'All', 'Toutes'), n: rows.length },
    { k: 'trials', l: t('آزمایشی رو به پایان', 'Trials ending', 'Essais finissants'), n: rows.filter(trialSoon).length, icon: <Hourglass className="size-3.5" /> },
    { k: 'attention', l: t('نیازمند توجه', 'Needs attention', 'À traiter'), n: rows.filter(needsAttention).length, icon: <TriangleAlert className="size-3.5" /> },
    { k: 'internal', l: t('داخلی و نمایشی', 'Internal', 'Internes'), n: rows.filter(VIEW_FN.internal!).length },
    ...saved.map((v) => ({ k: v.id, l: v.name, n: rows.length, icon: <Bookmark className="size-3.5" /> })),
  ];
  const applyView = (k: ViewKey) => {
    setView(k); setSel([]);
    const sv = saved.find((v) => v.id === k);
    if (sv) { setFilters(sv.filters); setQ(sv.q); } else if (savedView) { setFilters(NO_FILTERS); setQ(''); }
  };
  const viewForCount = (k: ViewKey) => { const sv = saved.find((v) => v.id === k); return sv ? rows.filter((x) => (!sv.filters.status.length || sv.filters.status.includes(x.status)) && (!sv.filters.kind.length || sv.filters.kind.includes(x.kind)) && (!sv.filters.industry.length || sv.filters.industry.includes(x.industry)) && (!sv.filters.country.length || sv.filters.country.includes(x.country))).length : null; };

  const count = <K extends keyof Filters>(k: K, v: Filters[K][number]) => base.filter((x) => (k === 'status' ? x.status : k === 'kind' ? x.kind : k === 'industry' ? x.industry : x.country) === v).length;
  const setF = <K extends keyof Filters>(k: K, v: Filters[K]) => setFilters((s) => ({ ...s, [k]: v }));

  const log = (ids: string[], action: string, reason: string, kind: Note['kind'] = 'change') => setNotes((n) => [...ids.map((id) => ({ tenantId: id, text: action, action, reason, when: 0, kind })), ...n]);

  const peekTenant = peek ? rows.find((x) => x.id === peek) ?? null : null;

  return (
    <Shell full crumbs={[{ label: t('کنسول', 'Console', 'Console'), screen: 'owner' }, { label: t('شرکت‌ها', 'Companies', 'Entreprises') }]}>
      <div className="flex min-h-0 flex-1">
        <section className="flex min-w-0 flex-1 flex-col">
          {/* title row */}
          <div className="flex flex-wrap items-center gap-3 border-b border-line bg-surface px-4 py-3">
            <div className="min-w-0">
              <h1 className="flex items-center gap-2 text-[length:var(--h1)] font-semibold tracking-tight text-fg">{t('شرکت‌ها', 'Companies', 'Entreprises')}<EnvBadge env="staging" /></h1>
              <p className="text-xs text-fg-2">{t('همه‌ی شرکت‌های مشتری، آزمایشی، داخلی و نمایشی. داده‌ی ساختگی.', 'All customer, trial, internal and sandbox companies. Synthetic data.', 'Toutes les entreprises clientes, d’essai, internes et bac à sable. Données fictives.')}</p>
            </div>
            <div className="ms-auto flex items-center gap-2">
              <Seg label={t('تراکم', 'Density', 'Densité')} value={density} onChange={(d) => set({ density: d })} items={[{ v: 'comfortable', l: t('راحت', 'Comfortable', 'Confort') }, { v: 'compact', l: t('فشرده', 'Compact', 'Compact') }]} />
              <Button size="sm" variant="primary"><Plus className="size-3.5" />{t('شرکت تازه', 'New company', 'Nouvelle entreprise')}</Button>
            </div>
          </div>

          {/* saved views */}
          <div role="tablist" aria-label={t('نماهای ذخیره‌شده', 'Saved views', 'Vues enregistrées')} className="flex items-center gap-1 overflow-x-auto border-b border-line bg-surface px-3 thin-scroll">
            {views.map((v) => (
              <button key={v.k} type="button" role="tab" aria-selected={view === v.k} onClick={() => applyView(v.k)}
                className={cn('relative -mb-px inline-flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-2 text-sm font-medium', view === v.k ? 'border-fg text-fg' : 'border-transparent text-fg-2 hover:text-fg')}>
                {v.icon}{v.l}<span className="num rounded bg-surface-2 px-1 text-[11px] text-fg-2">{f.num(viewForCount(v.k) ?? v.n)}</span>
              </button>
            ))}
            <Button size="xs" variant="ghost" className="ms-1 shrink-0" onClick={() => setDialog('save')}><Plus className="size-3" />{t('ذخیره‌ی نما', 'Save view', 'Enregistrer la vue')}</Button>
          </div>

          {/* toolbar or bulk bar */}
          {sel.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-accent-soft px-3 py-2">
              <Checkbox checked={allSel ? true : someSel ? 'indeterminate' : false} onCheckedChange={() => setSel([])} aria-label={t('لغو انتخاب', 'Clear selection', 'Désélectionner')} />
              <span className="text-sm font-medium text-accent-text">{t(`${f.num(sel.length)} شرکت انتخاب شد`, `${sel.length} selected`, `${sel.length} sélectionnée(s)`)}</span>
              <span className="mx-1 h-4 w-px bg-line-strong" aria-hidden />
              <Tooltip content={selTrials.length ? t(`${f.num(selTrials.length)} شرکت آزمایشی در انتخاب`, `${selTrials.length} trial companies in the selection`, `${selTrials.length} essais dans la sélection`) : t('هیچ شرکت آزمایشی انتخاب نشده', 'No trial company selected', 'Aucun essai sélectionné')}>
                <span><Button size="sm" variant="secondary" disabled={!selTrials.length} onClick={() => setDialog('extend')}><CalendarClock className="size-3.5" />{t('تمدید آزمایشی', 'Extend trial', 'Prolonger l’essai')}</Button></span>
              </Tooltip>
              <Button size="sm" variant="secondary" onClick={() => setDialog('note')}><StickyNote className="size-3.5" />{t('افزودن یادداشت', 'Add note', 'Ajouter une note')}</Button>
              <Button size="sm" variant="secondary" onClick={() => setDialog('export')}><Download className="size-3.5" />{t('خروجی', 'Export', 'Exporter')}</Button>
              <Button size="sm" variant="ghost" className="ms-auto" onClick={() => setSel([])}><X className="size-3.5" />{t('لغو انتخاب', 'Clear', 'Effacer')}</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
              <label className="relative flex w-full items-center sm:w-64">
                <Search className="pointer-events-none absolute start-2.5 size-3.5 text-fg-2" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('نام، نام کوتاه یا مدیر…', 'Name, slug or admin…', 'Nom, identifiant ou admin…')}
                  className="h-8 w-full rounded-md border border-line-input bg-surface ps-8 pe-7 text-sm text-fg outline-none focus-visible:border-focus" aria-label={t('جست‌وجو', 'Search', 'Rechercher')} />
                {q && <button type="button" onClick={() => setQ('')} aria-label={t('پاک کردن', 'Clear', 'Effacer')} className="absolute end-1.5 rounded p-0.5 text-fg-2 hover:bg-surface-2"><X className="size-3.5" /></button>}
              </label>
              <FilterChip label={t('وضعیت', 'Status', 'Statut')} value={filters.status} onChange={(v) => setF('status', v)}
                options={(Object.keys(STATUS_META) as TenantStatus[]).map((s) => ({ v: s, l: L(STATUS_META[s].label), n: count('status', s) }))} />
              <FilterChip label={t('نوع', 'Kind', 'Type')} value={filters.kind} onChange={(v) => setF('kind', v)}
                options={(Object.keys(KIND_META) as TenantKind[]).map((s) => ({ v: s, l: L(KIND_META[s].label), n: count('kind', s) }))} />
              <FilterChip label={t('صنعت', 'Industry', 'Secteur')} value={filters.industry} onChange={(v) => setF('industry', v)}
                options={(Object.keys(INDUSTRY) as IndustryKey[]).map((s) => ({ v: s, l: L(INDUSTRY[s]), n: count('industry', s) }))} />
              <FilterChip label={t('کشور', 'Country', 'Pays')} value={filters.country} onChange={(v) => setF('country', v)} searchable
                options={Object.keys(COUNTRY).map((c) => ({ v: c, l: `${COUNTRY[c]!.flag} ${L(COUNTRY[c]!.name)}`, n: count('country', c) }))} />
              {activeFilters > 0 && <Button size="xs" variant="ghost" onClick={() => setFilters(NO_FILTERS)}>{t('پاک کردن فیلترها', 'Clear filters', 'Effacer les filtres')}</Button>}
              <div className="ms-auto flex items-center gap-1">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><ArrowUpDown className="size-3.5" />{t('مرتب‌سازی', 'Sort', 'Trier')}</Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuLabel>{t('مرتب‌سازی بر اساس', 'Sort by', 'Trier par')}</DropdownMenuLabel>
                    {([{ key: 'name' as SortKey, label: { fa: 'نام', en: 'Name', fr: 'Nom' } }, ...COLS]).map((c) => (
                      <DropdownMenuCheckboxItem key={c.key} checked={sort.key === c.key} onCheckedChange={() => toggleSort(c.key)}>
                        {L(c.label)}{sort.key === c.key && <span className="ms-auto text-[11px] text-fg-2">{sort.dir === 'asc' ? '↑' : '↓'}</span>}
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><Columns3 className="size-3.5" />{t('ستون‌ها', 'Columns', 'Colonnes')}<span className="num text-fg-3">{f.num(cols.length)}/{f.num(COLS.length)}</span></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <DropdownMenuLabel>{t('ستون‌های نمایان', 'Visible columns', 'Colonnes visibles')}</DropdownMenuLabel>
                    {COLS.map((c) => (
                      <DropdownMenuCheckboxItem key={c.key} checked={show(c.key)} onSelect={(e) => e.preventDefault()}
                        onCheckedChange={(on) => setCols((xs) => (on ? COLS.map((k) => k.key).filter((k) => xs.includes(k) || k === c.key) : xs.filter((k) => k !== c.key)))}>
                        {L(c.label)}
                      </DropdownMenuCheckboxItem>
                    ))}
                    <DropdownMenuSeparator />
                    <DropdownMenuCheckboxItem checked={cols.length === COLS.length} onSelect={(e) => e.preventDefault()} onCheckedChange={() => setCols(COLS.map((c) => c.key))}>{t('نمایش همه', 'Show all', 'Tout afficher')}</DropdownMenuCheckboxItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </div>
          )}

          {/* grid */}
          <div className="min-h-0 flex-1 overflow-auto thin-scroll">
            <table className="w-full border-separate border-spacing-0 text-sm md:min-w-[860px]">
              <thead className="sticky top-0 z-10 bg-surface-2">
                <tr className="text-xs text-fg-2">
                  <th scope="col" className="w-10 border-b border-line ps-3 pe-1 text-start">
                    <Checkbox checked={allSel ? true : someSel ? 'indeterminate' : false} onCheckedChange={(c) => setSel(c === true ? sorted.map((x) => x.id) : [])} aria-label={t('انتخاب همه', 'Select all', 'Tout sélectionner')} />
                  </th>
                  <SortTh label={t('شرکت', 'Company', 'Entreprise')} k="name" sort={sort} onSort={toggleSort} className="min-w-56" />
                  {COLS.filter((c) => show(c.key)).map((c) => <SortTh key={c.key} label={L(c.label)} k={c.key} sort={sort} onSort={toggleSort} className={c.hide} end={c.num} />)}
                </tr>
              </thead>
              <tbody>
                {sorted.map((x) => {
                  const on = sel.includes(x.id);
                  const pressure = x.seatsUsed / x.seatsLimit;
                  const td = 'border-b border-line px-[var(--cell-px)] whitespace-nowrap';
                  const tEnd = x.trialEnds ? daysUntil(x.trialEnds) : null;
                  return (
                    <tr key={x.id} id={`row-${x.id}`} tabIndex={0} onClick={() => setPeek(x.id)} onKeyDown={(e) => { if (e.key === 'Enter') setPeek(x.id); if (e.key === ' ') { e.preventDefault(); setSel((s) => (on ? s.filter((i) => i !== x.id) : [...s, x.id])); } }}
                      aria-selected={on} className={cn('h-[var(--row-h)] cursor-pointer outline-none focus-visible:bg-surface-2', peek === x.id ? 'bg-accent-soft' : on ? 'bg-accent-soft/50' : 'hover:bg-surface-2')}>
                      <td className="border-b border-line ps-3 pe-1" onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={on} onCheckedChange={(c) => setSel((s) => (c === true ? [...s, x.id] : s.filter((i) => i !== x.id)))} aria-label={`${t('انتخاب', 'Select', 'Sélectionner')} ${x.name}`} />
                      </td>
                      <td className={cn(td, 'max-w-72')}>
                        <div className="flex min-w-0 items-center gap-2.5">
                          <TenantTile x={x} size={density === 'compact' ? 22 : 26} />
                          <div className="min-w-0 leading-tight">
                            <div className="truncate font-medium text-fg">{nameOf(x)}</div>
                            <div className="ltr truncate text-start text-[11px] text-fg-3">{x.slug}</div>
                          </div>
                          {x.issue && <Tooltip content={L(x.issue)}><TriangleAlert className="size-3.5 shrink-0 text-warning" aria-label={L(x.issue)} /></Tooltip>}
                        </div>
                      </td>
                      {show('country') && <td className={cn(td, 'hidden md:table-cell')}><span className="inline-flex items-center gap-1.5"><span aria-hidden>{COUNTRY[x.country]!.flag}</span><span className="ltr text-xs text-fg-2">{x.country}</span></span></td>}
                      {show('industry') && <td className={cn(td, 'hidden text-fg-2 xl:table-cell')}>{L(INDUSTRY[x.industry])}</td>}
                      {show('kind') && <td className={cn(td, 'hidden md:table-cell')}><Pill tone={KIND_META[x.kind].tone}>{L(KIND_META[x.kind].label)}</Pill></td>}
                      {show('status') && (
                        <td className={td}>
                          <span className="inline-flex items-center gap-1.5">
                            <Pill tone={STATUS_META[x.status].tone}>{L(STATUS_META[x.status].label)}</Pill>
                            {tEnd !== null && <span className={cn('num text-[11px]', tEnd <= 3 ? 'font-medium text-warning' : 'text-fg-2')}>{t(`${f.num(tEnd)} روز`, `${tEnd} d left`, `${tEnd} j`)}</span>}
                          </span>
                        </td>
                      )}
                      {show('offer') && <td className={cn(td, 'hidden lg:table-cell')}><span className="ltr block text-[13px] text-fg">{OFFERS[x.offer].name}</span><span className="block text-[11px] text-fg-2">{L(PLAN_META[x.plan].label)}</span></td>}
                      {show('modules') && <td className={cn(td, 'num hidden text-end text-fg xl:table-cell')}>{f.num(x.entitlements.length)}</td>}
                      {show('seats') && (
                        <td className={cn(td, 'hidden md:table-cell')}>
                          <div className="ms-auto flex w-28 flex-col items-end gap-1">
                            <span className="num text-xs"><b className="font-medium text-fg">{f.num(x.seatsUsed)}</b><span className="text-fg-3"> / {f.num(x.seatsLimit)}</span></span>
                            <span className="block h-1 w-full overflow-hidden rounded-full bg-surface-3"><span className={cn('block h-full rounded-full', pressure > 0.95 ? 'bg-danger' : pressure > 0.85 ? 'bg-warning' : 'bg-accent')} style={{ width: `${pressure * 100}%` }} /></span>
                          </div>
                        </td>
                      )}
                      {show('created') && <td className={cn(td, 'num hidden text-fg-2 2xl:table-cell')}>{f.date(x.created)}</td>}
                      {show('lastActive') && <td className={cn(td, 'num hidden text-xs text-fg-2 lg:table-cell')}>{x.status === 'provisioning' ? '—' : ago(x.lastActive)}</td>}
                      {show('health') && <td className={cn(td, 'hidden sm:table-cell')}><HealthBadge h={x.health} /></td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {sorted.length === 0 && (
              <div className="flex flex-col items-center gap-2 px-6 py-16 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-accent-soft text-accent-text"><Search className="size-5" /></span>
                <p className="text-sm font-semibold text-fg">{t('شرکتی با این فیلترها پیدا نشد', 'No company matches these filters', 'Aucune entreprise ne correspond')}</p>
                <Button size="sm" variant="secondary" onClick={() => { setFilters(NO_FILTERS); setQ(''); }}>{t('پاک کردن فیلترها', 'Clear filters', 'Effacer les filtres')}</Button>
              </div>
            )}
          </div>

          {/* footer counts */}
          <footer className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface px-4 py-2 text-xs text-fg-2">
            <span>{t(`نمایش ${f.num(sorted.length)} از ${f.num(rows.length)} شرکت`, `Showing ${sorted.length} of ${rows.length} companies`, `${sorted.length} sur ${rows.length} entreprises`)}</span>
            {sel.length > 0 && <span className="font-medium text-accent-text">{t(`${f.num(sel.length)} انتخاب‌شده`, `${sel.length} selected`, `${sel.length} sélectionnée(s)`)}</span>}
            <span className="num">{t('صندلی‌ها', 'Seats', 'Licences')}: <b className="font-medium text-fg">{f.num(totalSeats)}</b> / {f.num(totalLimit)}</span>
            <span className="num">{t('آزمایشی رو به پایان', 'Trials ending ≤ 14 d', 'Essais ≤ 14 j')}: <b className="font-medium text-fg">{f.num(sorted.filter(trialSoon).length)}</b></span>
            <span className="ms-auto hidden items-center gap-1 md:inline-flex"><kbd className="ltr rounded border border-line px-1 text-[10px]">J</kbd><kbd className="ltr rounded border border-line px-1 text-[10px]">K</kbd>{t('جابه‌جایی در پنل', 'step in the panel', 'naviguer dans le panneau')}</span>
          </footer>
        </section>

        {peekTenant && (
          <Peek key={peekTenant.id} x={peekTenant} index={peekIndex} total={sorted.length} onStep={step} onClose={() => setPeek(null)} notes={notes.filter((n) => n.tenantId === peekTenant.id)}
            onStatus={(status, reason) => { setRows((rs) => rs.map((r) => (r.id === peekTenant.id ? { ...r, status } : r))); log([peekTenant.id], status === 'suspended' ? t('شرکت را قفل کرد', 'suspended the company', 'a suspendu l’entreprise') : t('شرکت را دوباره فعال کرد', 'reactivated the company', 'a réactivé l’entreprise'), reason); say(t('وضعیت تغییر کرد و با دلیل ثبت شد.', 'Status changed and recorded with your reason.', 'Statut modifié et consigné avec votre motif.')); }}
            say={say} />
        )}
      </div>

      {toast && (
        <div role="status" className="fixed bottom-20 start-1/2 z-[65] flex -translate-x-1/2 items-center gap-2 rounded-lg bg-fg px-3 py-2 text-sm text-surface shadow-float rtl:translate-x-1/2">
          <Check className="size-4" />{toast}
        </div>
      )}

      <ReasonDialog open={dialog === 'extend'} onClose={() => setDialog(null)} title={t('تمدید دوره‌ی آزمایشی', 'Extend trial', 'Prolonger l’essai')}
        confirm={t('تمدید', 'Extend', 'Prolonger')}
        render={(extra, setExtra) => (
          <div className="flex flex-col gap-3">
            <p className="text-sm text-fg-2">{t(`${f.num(selTrials.length)} شرکت آزمایشی تمدید می‌شود.`, `${selTrials.length} trial companies will be extended.`, `${selTrials.length} essais seront prolongés.`)}{selRows.length > selTrials.length && <span className="text-warning"> {t(`${f.num(selRows.length - selTrials.length)} شرکت غیرآزمایشی کنار گذاشته می‌شود.`, `${selRows.length - selTrials.length} non-trial companies are skipped.`, `${selRows.length - selTrials.length} non-essais ignorées.`)}</span>}</p>
            <div className="flex items-center gap-2 text-sm"><span className="text-fg-2">{t('مدت', 'By', 'Durée')}</span>
              <Seg label={t('مدت', 'Duration', 'Durée')} value={extra || '14'} onChange={setExtra} items={[{ v: '7', l: t('۷ روز', '7 days', '7 jours') }, { v: '14', l: t('۱۴ روز', '14 days', '14 jours') }, { v: '30', l: t('۳۰ روز', '30 days', '30 jours') }]} />
            </div>
            <ul className="max-h-36 divide-y divide-line overflow-y-auto rounded-md border border-line text-xs">
              {selTrials.map((x) => <li key={x.id} className="flex items-center gap-2 px-2.5 py-1.5"><span className="flex-1 truncate">{nameOf(x)}</span><span className="num text-fg-2">{f.date(x.trialEnds)}</span><ArrowRight className="size-3 text-fg-3 rtl:-scale-x-100" /><span className="num font-medium text-fg">{f.date(isoDaysFrom(daysUntil(x.trialEnds!) + Number(extra || 14)))}</span></li>)}
            </ul>
          </div>
        )}
        onConfirm={(reason, extra) => {
          const d = Number(extra || 14); const ids = selTrials.map((x) => x.id);
          setRows((rs) => rs.map((r) => (ids.includes(r.id) && r.trialEnds ? { ...r, trialEnds: isoDaysFrom(daysUntil(r.trialEnds) + d) } : r)));
          log(ids, t(`دوره‌ی آزمایشی را ${f.num(d)} روز تمدید کرد`, `extended the trial by ${d} days`, `a prolongé l’essai de ${d} jours`), reason);
          say(t(`${f.num(ids.length)} دوره‌ی آزمایشی تمدید و در گزارش فعالیت ثبت شد.`, `${ids.length} trials extended and recorded in the audit log.`, `${ids.length} essais prolongés et consignés.`)); setSel([]);
        }} />

      <ReasonDialog open={dialog === 'note'} onClose={() => setDialog(null)} title={t('افزودن یادداشت داخلی', 'Add internal note', 'Ajouter une note interne')} confirm={t('افزودن', 'Add note', 'Ajouter')}
        reasonLabel={t('یادداشت', 'Note', 'Note')} reasonHint={t('فقط کارکنان PAX می‌بینند؛ مشتری نمی‌بیند.', 'Only PAX staff can see it; the customer cannot.', 'Visible par le personnel PAX uniquement.')}
        render={() => <p className="text-sm text-fg-2">{t(`یادداشت روی ${f.num(selRows.length)} شرکت گذاشته می‌شود.`, `The note is added to ${selRows.length} companies.`, `La note sera ajoutée à ${selRows.length} entreprises.`)}</p>}
        onConfirm={(text) => { log(sel, text, '', 'note'); say(t('یادداشت افزوده شد.', 'Note added.', 'Note ajoutée.')); setSel([]); }} />

      <ReasonDialog open={dialog === 'export'} onClose={() => setDialog(null)} title={t('خروجی شرکت‌ها', 'Export companies', 'Exporter les entreprises')} confirm={t('آماده‌سازی خروجی', 'Prepare export', 'Préparer l’export')} noReason
        render={(extra, setExtra) => (
          <div className="flex flex-col gap-3 text-sm">
            <p className="text-fg-2">{t(`${f.num(selRows.length)} شرکت، ستون‌های نمایان (${f.num(cols.length + 1)}).`, `${selRows.length} companies, visible columns (${cols.length + 1}).`, `${selRows.length} entreprises, colonnes visibles (${cols.length + 1}).`)}</p>
            <div className="flex items-center gap-2"><span className="text-fg-2">{t('قالب', 'Format', 'Format')}</span><Seg label={t('قالب', 'Format', 'Format')} value={extra || 'csv'} onChange={setExtra} items={[{ v: 'csv', l: 'CSV' }, { v: 'xlsx', l: 'Excel' }]} /></div>
            <p className="flex items-start gap-1.5 rounded-md bg-surface-2 p-2 text-xs text-fg-2"><ShieldCheck className="mt-0.5 size-3.5 shrink-0" />{t('خروجی فقط اطلاعات اشتراک را دارد، نه داده‌ی کاری مشتری؛ گرفتن خروجی در گزارش فعالیت ثبت می‌شود.', 'The export holds subscription data only, never customer business data; exporting is logged.', 'L’export ne contient que les abonnements ; il est journalisé.')}</p>
          </div>
        )}
        onConfirm={(_r, extra) => { say(t(`خروجی ${(extra || 'csv').toUpperCase()} برای ${f.num(selRows.length)} شرکت آماده شد (نمونه؛ فایلی ساخته نمی‌شود).`, `${(extra || 'csv').toUpperCase()} export of ${selRows.length} companies prepared (preview — no file is created).`, `Export ${(extra || 'csv').toUpperCase()} de ${selRows.length} entreprises prêt (aperçu, aucun fichier).`)); }} />

      <SaveViewDialog open={dialog === 'save'} onClose={() => setDialog(null)} filters={filters} q={q}
        onSave={(name, everyone) => { const id = `sv${saved.length + 1}`; setSaved((s) => [...s, { id, name, everyone, filters, q }]); setView(id); say(everyone ? t('نما برای همه‌ی کارکنان ذخیره شد.', 'View saved for all staff.', 'Vue enregistrée pour tout le personnel.') : t('نما برای شما ذخیره شد.', 'View saved for you.', 'Vue enregistrée pour vous.')); }} />
    </Shell>
  );
}

/* ---------------------------------------------------------------- toolbar pieces */

function SortTh({ label, k, sort, onSort, className, end }: { label: string; k: SortKey; sort: { key: SortKey; dir: 'asc' | 'desc' }; onSort: (k: SortKey) => void; className?: string; end?: boolean }) {
  const on = sort.key === k;
  const I = on ? (sort.dir === 'asc' ? ArrowUp : ArrowDown) : ArrowUpDown;
  return (
    <th scope="col" aria-sort={on ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none'} className={cn('h-9 whitespace-nowrap border-b border-line px-[var(--cell-px)] font-medium', end ? 'text-end' : 'text-start', className)}>
      <button type="button" onClick={() => onSort(k)} className={cn('group inline-flex items-center gap-1 hover:text-fg', on && 'text-fg')}>
        {label}<I className={cn('size-3', on ? 'opacity-100' : 'opacity-0 group-hover:opacity-60')} />
      </button>
    </th>
  );
}

function FilterChip<T extends string>({ label, value, onChange, options, searchable }: { label: string; value: T[]; onChange: (v: T[]) => void; options: { v: T; l: string; n: number }[]; searchable?: boolean }) {
  const { t } = useL();
  const f = useFmt();
  const [q, setQ] = useState('');
  const sel = options.filter((o) => value.includes(o.v));
  const shown = options.filter((o) => !q || o.l.toLowerCase().includes(q.toLowerCase()));
  return (
    <Popover>
      <div className={cn('inline-flex h-8 items-center rounded-md border text-xs', value.length ? 'border-accent bg-accent-soft text-accent-text' : 'border-dashed border-line-strong text-fg-2')}>
        <PopoverTrigger asChild>
          <button type="button" className="inline-flex h-full items-center gap-1 ps-2.5 pe-2 font-medium hover:text-fg">
            {!value.length && <Plus className="size-3" />}{label}
            {value.length > 0 && <><span className="text-fg-3">:</span><span className="max-w-40 truncate">{sel.length <= 2 ? sel.map((o) => o.l).join(t('، ', ', ', ', ')) : t(`${f.num(sel.length)} مورد`, `${sel.length} selected`, `${sel.length} choisis`)}</span></>}
            <ChevronDown className="size-3 opacity-60" />
          </button>
        </PopoverTrigger>
        {value.length > 0 && <button type="button" onClick={() => onChange([])} aria-label={t(`پاک کردن ${label}`, `Clear ${label}`, `Effacer ${label}`)} className="me-1 rounded p-0.5 hover:bg-surface"><X className="size-3" /></button>}
      </div>
      <PopoverContent className="w-60 p-1">
        {searchable && <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجو…', 'Search…', 'Rechercher…')} className="mb-1 h-8 w-full rounded-md border border-line bg-surface px-2 text-sm outline-none focus-visible:border-focus" />}
        <div className="max-h-64 overflow-y-auto">
          {shown.map((o) => {
            const on = value.includes(o.v);
            return (
              <label key={o.v} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-surface-2">
                <Checkbox checked={on} onCheckedChange={(c) => onChange(c === true ? [...value, o.v] : value.filter((x) => x !== o.v))} />
                <span className="flex-1 truncate">{o.l}</span><span className="num text-xs text-fg-3">{f.num(o.n)}</span>
              </label>
            );
          })}
        </div>
        <p className="border-t border-line px-2 pt-1.5 pb-1 text-[11px] text-fg-3">{t('چند گزینه = «یا»؛ چند فیلتر = «و»', 'Several options = OR; several filters = AND', 'Plusieurs options = OU ; plusieurs filtres = ET')}</p>
      </PopoverContent>
    </Popover>
  );
}

function HealthBadge({ h }: { h: Tenant['health'] }) {
  const { L } = useL();
  const m = HEALTH_META[h];
  const I = h === 'good' ? Check : TriangleAlert;
  return <span className={cn('inline-flex items-center gap-1 text-xs', m.tone === 'success' ? 'text-success' : m.tone === 'warning' ? 'text-warning' : 'text-danger')}><I className="size-3.5" /><span className="text-fg-2">{L(m.label)}</span></span>;
}

/* ---------------------------------------------------------------- dialogs */

function ReasonDialog({ open, onClose, title, confirm, render, onConfirm, noReason, reasonLabel, reasonHint }: {
  open: boolean; onClose: () => void; title: string; confirm: string; noReason?: boolean; reasonLabel?: string; reasonHint?: string;
  render?: (extra: string, setExtra: (v: string) => void) => ReactNode; onConfirm: (reason: string, extra: string) => void;
}) {
  const { t } = useL();
  const [reason, setReason] = useState('');
  const [extra, setExtra] = useState('');
  useEffect(() => { if (open) { setReason(''); setExtra(''); } }, [open]);
  const ok = noReason || reason.trim().length >= 3;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={title} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 px-4 py-3">
          {render?.(extra, setExtra)}
          {!noReason && (
            <label className="flex flex-col gap-1">
              <span className="text-sm font-medium text-fg">{reasonLabel ?? t('دلیل', 'Reason', 'Motif')} <span className="text-danger">*</span></span>
              <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder={t('مثلاً «درخواست مشتری» یا شماره‌ی تیکت', 'e.g. “customer request” or a ticket number', 'ex. « demande client » ou n° de ticket')}
                className="w-full resize-none rounded-md border border-line-input bg-surface px-2.5 py-2 text-sm text-fg outline-none focus-visible:border-focus" />
              <span className="text-xs text-fg-3">{reasonHint ?? t('دلیل با نام شما در گزارش فعالیت می‌ماند.', 'The reason stays in the audit log with your name.', 'Le motif reste au journal avec votre nom.')}</span>
            </label>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-line bg-surface-2 px-4 py-3">
          <Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button>
          <Button size="sm" variant="primary" disabled={!ok} onClick={() => { onConfirm(reason.trim(), extra); onClose(); }}>{confirm}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SaveViewDialog({ open, onClose, filters, q, onSave }: { open: boolean; onClose: () => void; filters: Filters; q: string; onSave: (name: string, everyone: boolean) => void }) {
  const { t } = useL();
  const f = useFmt();
  const [name, setName] = useState('');
  const [everyone, setEveryone] = useState(false);
  useEffect(() => { if (open) { setName(''); setEveryone(false); } }, [open]);
  const n = Object.values(filters).reduce((a, x) => a + x.length, 0) + (q ? 1 : 0);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t('ذخیره‌ی نما', 'Save view', 'Enregistrer la vue')} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 px-4 py-3">
          <p className="text-sm text-fg-2">{t(`${f.num(n)} فیلتر و جست‌وجوی فعلی ذخیره می‌شود.`, `The current ${n} filters and search are saved.`, `Les ${n} filtres et la recherche actuels sont enregistrés.`)}</p>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('نام نما، مثلاً «EPC فرانسه»', 'View name, e.g. “French EPC”', 'Nom, ex. « EPC France »')} className="h-9 rounded-md border border-line-input bg-surface px-2.5 text-sm outline-none focus-visible:border-focus" />
          <div role="radiogroup" className="grid grid-cols-2 gap-2">
            {[{ v: false, l: t('فقط برای من', 'Just for me', 'Pour moi'), d: t('شخصی', 'Personal', 'Personnelle') }, { v: true, l: t('برای همه‌ی کارکنان', 'For everyone', 'Pour tous'), d: t('فقط مالک می‌تواند', 'Owner role only', 'Rôle propriétaire uniquement') }].map((o) => (
              <button key={String(o.v)} type="button" role="radio" aria-checked={everyone === o.v} onClick={() => setEveryone(o.v)}
                className={cn('flex flex-col items-start rounded-md border p-2.5 text-start', everyone === o.v ? 'border-accent bg-accent-soft' : 'border-line hover:border-line-strong')}>
                <span className="text-sm font-medium text-fg">{o.l}</span><span className="text-xs text-fg-2">{o.d}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="flex justify-end gap-2 border-t border-line bg-surface-2 px-4 py-3">
          <Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button>
          <Button size="sm" variant="primary" disabled={!name.trim()} onClick={() => { onSave(name.trim(), everyone); onClose(); }}>{t('ذخیره', 'Save', 'Enregistrer')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------------------------------------------------------- side peek */

function Peek({ x, index, total, onStep, onClose, notes, onStatus, say }: {
  x: Tenant; index: number; total: number; onStep: (d: number) => void; onClose: () => void; notes: Note[];
  onStatus: (s: TenantStatus, reason: string) => void; say: (s: string) => void;
}) {
  const { t, L, lang } = useL();
  const f = useFmt();
  const ago = useAgo();
  const [tab, setTab] = useState('overview');
  const [viewAs, setViewAs] = useState(false);
  const [session, setSession] = useState<{ until: string; minutes: number } | null>(null);
  const [lock, setLock] = useState(false);
  const users = useMemo(() => tenantUsers(x), [x]);
  const audit = AUDIT.filter((e) => e.tenantId === x.id);
  const name = lang === 'fa' && x.nameFa ? x.nameFa : x.name;
  const pressure = x.seatsUsed / x.seatsLimit;
  const tEnd = x.trialEnds ? daysUntil(x.trialEnds) : null;

  return (
    <aside aria-label={name} className="fixed inset-0 z-40 flex flex-col border-s border-line bg-surface shadow-float lg:static lg:z-auto lg:w-[460px] lg:shrink-0 lg:shadow-none">
      {/* sticky condensed header */}
      <div className="border-b border-line px-4 py-3">
        <div className="mb-2 flex items-center gap-1">
          <span className="num me-auto text-xs text-fg-2">{index >= 0 ? t(`${f.num(index + 1)} از ${f.num(total)}`, `${index + 1} of ${total}`, `${index + 1} sur ${total}`) : t('بیرون از فیلتر فعلی', 'Outside the current filter', 'Hors du filtre')}</span>
          <Tooltip content={t('قبلی', 'Previous', 'Précédent')} shortcut="K"><Button size="icon-xs" variant="ghost" aria-label={t('قبلی', 'Previous', 'Précédent')} disabled={index <= 0} onClick={() => onStep(-1)}><ChevronUp className="size-4" /></Button></Tooltip>
          <Tooltip content={t('بعدی', 'Next', 'Suivant')} shortcut="J"><Button size="icon-xs" variant="ghost" aria-label={t('بعدی', 'Next', 'Suivant')} disabled={index < 0 || index >= total - 1} onClick={() => onStep(1)}><ChevronDown className="size-4" /></Button></Tooltip>
          <Tooltip content={t('بستن', 'Close', 'Fermer')} shortcut="Esc"><Button size="icon-xs" variant="ghost" aria-label={t('بستن', 'Close', 'Fermer')} onClick={onClose}><X className="size-4" /></Button></Tooltip>
        </div>
        <div className="flex items-start gap-3">
          <TenantTile x={x} size={40} />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold text-fg">{name}</h2>
            {lang === 'fa' && x.nameFa && <div className="ltr truncate text-start text-xs text-fg-2">{x.name}</div>}
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className="ltr rounded bg-surface-2 px-1.5 text-[11px] text-fg-2">{x.slug}</span>
              <Pill tone={STATUS_META[x.status].tone}>{L(STATUS_META[x.status].label)}</Pill>
              <Pill tone={KIND_META[x.kind].tone}>{L(KIND_META[x.kind].label)}</Pill>
              <HealthBadge h={x.health} />
            </div>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="secondary" onClick={() => setViewAs(true)} disabled={x.status === 'provisioning'}><Eye className="size-3.5" />{t('دیدن به جای شرکت', 'View as company', 'Voir comme l’entreprise')}</Button>
          {x.status === 'suspended'
            ? <Button size="sm" variant="secondary" onClick={() => setLock(true)}><Unlock className="size-3.5" />{t('فعال‌سازی دوباره', 'Reactivate', 'Réactiver')}</Button>
            : x.status !== 'provisioning' && <Button size="sm" variant="danger" onClick={() => setLock(true)}><Lock className="size-3.5" />{t('قفل کردن', 'Suspend', 'Suspendre')}</Button>}
          {x.status === 'provisioning' && <Button size="sm" variant="primary" onClick={() => say(t('ساخت دوباره ادامه یافت (نمونه).', 'Provisioning resumed (preview).', 'Création relancée (aperçu).'))}>{t('ادامه‌ی ساخت', 'Resume provisioning', 'Reprendre la création')}</Button>}
        </div>
        {session && (
          <div className="mt-3 flex items-center gap-2 rounded-md border border-dashed border-warning bg-warning-soft/50 px-2.5 py-1.5 text-xs">
            <Eye className="size-3.5 text-warning" />
            <span className="flex-1 text-fg">{t(`نشست فقط‌خواندنی تا ${session.until}`, `Read-only session until ${session.until}`, `Session lecture seule jusqu’à ${session.until}`)}</span>
            <Concept>{t('مفهومی', 'Concept', 'Concept')}</Concept>
            <button type="button" onClick={() => setSession(null)} className="font-medium text-accent-text hover:underline">{t('پایان', 'End', 'Terminer')}</button>
          </div>
        )}
      </div>

      <Tabs value={tab} onValueChange={setTab} className="flex min-h-0 flex-1 flex-col">
        <TabsList className="px-4">
          <TabsTrigger value="overview">{t('نمای کلی', 'Overview', 'Aperçu')}</TabsTrigger>
          <TabsTrigger value="users" count={f.num(users.length)}>{t('کاربران', 'Users', 'Utilisateurs')}</TabsTrigger>
          <TabsTrigger value="activity" count={f.num(audit.length + notes.length + 2)}>{t('فعالیت', 'Activity', 'Activité')}</TabsTrigger>
        </TabsList>

        <div className="min-h-0 flex-1 overflow-y-auto thin-scroll">
          <TabsContent value="overview" className="flex flex-col gap-5 p-4 outline-none">
            {x.issue && <div className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning-soft px-3 py-2 text-sm text-fg"><TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" />{L(x.issue)}</div>}
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <Fact label={t('کشور', 'Country', 'Pays')} icon={<Globe className="size-3.5" />}>{COUNTRY[x.country]!.flag} {L(COUNTRY[x.country]!.name)}</Fact>
              <Fact label={t('صنعت', 'Industry', 'Secteur')} icon={<Building2 className="size-3.5" />}>{L(INDUSTRY[x.industry])}</Fact>
              <Fact label={t('ساخته‌شده', 'Created', 'Créée')} icon={<CalendarClock className="size-3.5" />}><span className="num">{f.date(x.created)}</span></Fact>
              <Fact label={t('آخرین فعالیت', 'Last activity', 'Dernière activité')} icon={<ActivityIcon className="size-3.5" />}><span className="num">{x.status === 'provisioning' ? '—' : ago(x.lastActive)}</span></Fact>
              <Fact label={t('مدیر شرکت', 'Company admin', 'Administrateur')} icon={<Users className="size-3.5" />}><span className="block">{x.admin}</span><span className="ltr block truncate text-start text-xs text-fg-2">{x.adminEmail}</span></Fact>
              <Fact label={t('فضای ذخیره', 'Storage', 'Stockage')} icon={<Mail className="size-3.5" />}><span className="num">{f.num1(x.storageGb)} GB</span></Fact>
            </dl>

            <section>
              <div className="mb-1.5 flex items-baseline justify-between text-sm"><h3 className="font-semibold text-fg">{t('صندلی‌ها', 'Seats', 'Licences')}</h3><span className="num text-xs text-fg-2">{f.num(x.seatsUsed)} / {f.num(x.seatsLimit)} · {f.pct(pressure)}</span></div>
              <span className="block h-2 overflow-hidden rounded-full bg-surface-3"><span className={cn('block h-full rounded-full', pressure > 0.95 ? 'bg-danger' : pressure > 0.85 ? 'bg-warning' : 'bg-accent')} style={{ width: `${pressure * 100}%` }} /></span>
              {tEnd !== null && <p className="mt-1.5 flex items-center gap-1 text-xs text-fg-2"><Hourglass className="size-3" />{t(`آزمایشی تا ${f.date(x.trialEnds)} (${f.num(tEnd)} روز دیگر)؛ پس از آن ماژول‌ها فقط‌خواندنی می‌شوند.`, `Trial until ${f.date(x.trialEnds)} (${tEnd} days); modules then turn read-only.`, `Essai jusqu’au ${f.date(x.trialEnds)} (${tEnd} j) ; puis lecture seule.`)}</p>}
            </section>

            <section>
              <h3 className="mb-1.5 text-sm font-semibold text-fg">{t('اقلام اشتراک', 'Subscription items', 'Éléments d’abonnement')}</h3>
              <ul className="divide-y divide-line rounded-md border border-line">
                {x.items.map((it, i) => (
                  <li key={i} className="flex items-center gap-2 px-3 py-2 text-sm">
                    <Pill tone={it.kind === 'trial' ? 'warning' : it.kind === 'add-on' ? 'purple' : it.kind === 'plan' ? 'info' : 'accent'}>{it.kind === 'plan' ? t('پلن', 'Plan', 'Plan') : it.kind === 'bundle' ? t('بسته', 'Bundle', 'Offre') : it.kind === 'suite' ? t('مجموعه', 'Suite', 'Suite') : it.kind === 'trial' ? t('آزمایشی', 'Trial', 'Essai') : t('افزونه', 'Add-on', 'Option')}</Pill>
                    <span className="ltr min-w-0 flex-1 truncate text-start text-fg">{it.name}</span>
                    <span className="num inline-flex shrink-0 items-center gap-1 text-xs text-fg-2">{f.dateShort(it.from)}<ArrowRight className="size-3 rtl:-scale-x-100" />{it.to ? f.dateShort(it.to) : t('بی‌پایان', 'open', 'sans fin')}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section>
              <div className="mb-1.5 flex items-baseline justify-between"><h3 className="text-sm font-semibold text-fg">{t('آنچه می‌تواند استفاده کند', 'Entitlements by module', 'Droits par module')}</h3><span className="text-xs text-fg-2">{t('منبع هر ماژول', 'source of each module', 'source de chaque module')}</span></div>
              <ul className="divide-y divide-line rounded-md border border-line">
                <li className="flex items-center gap-2 px-3 py-1.5 text-sm"><span className="flex-1 text-fg">{t('هسته‌ی شرکت', 'Company core', 'Socle')}</span><Pill tone="neutral">{L(SOURCE_META.core.label)}</Pill></li>
                {x.entitlements.map((e) => {
                  const av = availabilityOf(e.module);
                  const live = av === 'ga' || av === 'beta';
                  return (
                    <li key={e.module + e.source} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                      <span className={cn('min-w-0 flex-1 truncate', live ? 'text-fg' : 'text-fg-2')}>{L(MODULE_NAMES[e.module])}</span>
                      {!live && <Tooltip content={L(AVAIL_META[av].hint)}><span className="text-[11px] text-fg-3">{L(AVAIL_META[av].label)}</span></Tooltip>}
                      {e.until && <span className="num text-[11px] text-fg-2">{t('تا', 'until', 'jusqu’au')} {f.dateShort(e.until)}</span>}
                      <Tooltip content={<span className="ltr">{e.ref}</span>}><span><Pill tone={SOURCE_META[e.source].tone}>{L(SOURCE_META[e.source].label)}</Pill></span></Tooltip>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1.5 text-[11px] text-fg-3">{t('ماژولی که هنوز منتشر نشده، تا انتشار بی‌اثر است.', 'A module that is not released yet has no effect until release.', 'Un module non publié reste sans effet jusqu’à sa publication.')}</p>
            </section>

            <FlagOverride />
          </TabsContent>

          <TabsContent value="users" className="p-4 outline-none"><UsersTab users={users} /></TabsContent>

          <TabsContent value="activity" className="p-4 outline-none">
            <ol className="relative flex flex-col gap-4 border-s border-line ps-4">
              {[
                ...notes.map((n, i) => ({ key: `n${i}`, who: 's1', text: n.text, reason: n.reason, when: n.when, note: n.kind === 'note' })),
                ...audit.map((e) => ({ key: e.id, who: e.actor, text: L(e.action), reason: e.reason, when: e.when, note: false })),
                { key: 'sub', who: 's2', text: t(`قلم «${OFFERS[x.offer].name}» را افزود`, `added the “${OFFERS[x.offer].name}” item`, `a ajouté l’élément « ${OFFERS[x.offer].name} »`), reason: 'Signed order form', when: Math.max(1, -daysUntil(x.created)) * 1440 - 30, note: false },
                { key: 'created', who: 's2', text: t('شرکت را ساخت', 'created the company', 'a créé l’entreprise'), reason: x.kind === 'customer' ? 'New customer onboarding' : 'Internal test tenant', when: Math.max(1, -daysUntil(x.created)) * 1440, note: false },
              ].map((ev) => (
                <li key={ev.key} className="relative">
                  <span className={cn('absolute -start-[21px] top-1 size-2.5 rounded-full border-2 border-surface', ev.note ? 'bg-warning' : 'bg-accent')} aria-hidden />
                  <div className="flex items-center gap-2"><StaffAvatar id={ev.who} size={20} /><span className="text-sm font-medium text-fg">{staff(ev.who).name}</span>{ev.note && <Pill tone="warning"><StickyNote className="size-3" />{t('یادداشت داخلی', 'Internal note', 'Note interne')}</Pill>}<span className="num ms-auto text-xs text-fg-2">{ago(ev.when)}</span></div>
                  <p className="mt-0.5 text-sm text-fg">{ev.text}</p>
                  {ev.reason && <p className="ltr mt-0.5 text-start text-xs italic text-fg-2">{t('دلیل', 'Reason', 'Motif')}: “{ev.reason}”</p>}
                </li>
              ))}
            </ol>
          </TabsContent>
        </div>
      </Tabs>

      <ViewAsDialog open={viewAs} onClose={() => setViewAs(false)} name={name} onStart={(m, reason) => {
        const d = new Date(); d.setMinutes(d.getMinutes() + m);
        setSession({ minutes: m, until: d.toLocaleTimeString(lang === 'fa' ? 'fa-IR' : lang === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) });
        say(t('نشست فقط‌خواندنی شروع شد و با دلیل ثبت شد (مفهومی).', 'Read-only session started and logged with your reason (concept).', 'Session lecture seule démarrée et consignée (concept).'));
        void reason;
      }} />
      <ReasonDialog open={lock} onClose={() => setLock(false)} title={x.status === 'suspended' ? t('فعال‌سازی دوباره‌ی شرکت', 'Reactivate company', 'Réactiver l’entreprise') : t('قفل کردن شرکت', 'Suspend company', 'Suspendre l’entreprise')}
        confirm={x.status === 'suspended' ? t('فعال‌سازی', 'Reactivate', 'Réactiver') : t('قفل کن', 'Suspend', 'Suspendre')}
        render={() => <p className="text-sm text-fg-2">{x.status === 'suspended' ? t('کاربران دوباره می‌توانند وارد شوند.', 'Users can sign in again.', 'Les utilisateurs pourront se reconnecter.') : t(`همه‌ی ${f.num(x.seatsUsed)} کاربر فوراً بیرون می‌روند. چیزی پاک نمی‌شود و هر وقت بخواهید برمی‌گردد.`, `All ${x.seatsUsed} users are signed out at once. Nothing is deleted and you can reactivate any time.`, `Les ${x.seatsUsed} utilisateurs sont déconnectés. Rien n’est supprimé.`)}</p>}
        onConfirm={(reason) => onStatus(x.status === 'suspended' ? 'active' : 'suspended', reason)} />
    </aside>
  );
}

function Fact({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="mb-0.5 flex items-center gap-1 text-xs text-fg-2">{icon}{label}</dt>
      <dd className="min-w-0 truncate text-fg">{children}</dd>
    </div>
  );
}

function UsersTab({ users }: { users: ReturnType<typeof tenantUsers> }) {
  const { t, L } = useL();
  const f = useFmt();
  const ago = useAgo();
  const [q, setQ] = useState('');
  const list = users.filter((u) => !q || u.name.toLowerCase().includes(q.toLowerCase()) || u.email.includes(q.toLowerCase()));
  const noMfa = users.filter((u) => !u.mfa && u.status === 'active').length;
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <label className="relative flex flex-1 items-center"><Search className="pointer-events-none absolute start-2 size-3.5 text-fg-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجوی کاربر', 'Search users', 'Rechercher')} className="h-8 w-full rounded-md border border-line-input bg-surface ps-7 pe-2 text-sm outline-none focus-visible:border-focus" />
        </label>
        {noMfa > 0 && <Pill tone="warning"><ShieldOff className="size-3" />{t(`${f.num(noMfa)} بدون ورود دومرحله‌ای`, `${noMfa} without 2-step`, `${noMfa} sans 2FA`)}</Pill>}
      </div>
      <ul className="divide-y divide-line rounded-md border border-line">
        {list.map((u) => (
          <li key={u.id} className="flex items-center gap-2.5 px-3 py-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2 text-[11px] font-semibold text-fg-2">{u.name.split(' ').map((w) => w[0]).join('')}</span>
            <div className="min-w-0 flex-1 leading-tight">
              <div className="flex items-center gap-1.5"><span className="truncate text-sm font-medium text-fg">{u.name}</span>{u.status !== 'active' && <Pill tone={u.status === 'invited' ? 'info' : 'neutral'}>{u.status === 'invited' ? t('دعوت‌شده', 'Invited', 'Invité') : t('غیرفعال', 'Disabled', 'Désactivé')}</Pill>}</div>
              <div className="ltr truncate text-start text-[11px] text-fg-2">{u.email}</div>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-0.5 text-[11px]">
              <span className="text-fg-2">{L(u.role)}</span>
              <span className="flex items-center gap-1.5">
                {u.mfa ? <span className="inline-flex items-center gap-0.5 text-success"><ShieldCheck className="size-3" />2FA</span> : <span className="inline-flex items-center gap-0.5 text-warning"><ShieldOff className="size-3" />{t('بدون 2FA', 'no 2FA', 'sans 2FA')}</span>}
                <span className="num text-fg-3">{u.lastSeen < 0 ? '—' : ago(u.lastSeen)}</span>
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="text-[11px] text-fg-3">{t('کنسول فقط حساب‌ها را می‌بیند؛ مدیریت کاربران با مدیر شرکت است.', 'The console sees accounts only; users are managed by the company admin.', 'La console ne voit que les comptes ; l’admin de l’entreprise les gère.')}</p>
    </div>
  );
}

function FlagOverride() {
  const { t, L } = useL();
  const [ov, setOv] = useState<Record<string, boolean>>({});
  const n = Object.keys(ov).length;
  return (
    <section className="concept-stripe rounded-md border border-dashed border-line-strong p-3">
      <div className="mb-1 flex items-center gap-2"><h3 className="text-sm font-semibold text-fg">{t('تغییر کلید امکانات فقط برای نشست شما', 'Session-only flag override', 'Dérogation de drapeau (session)')}</h3><Concept className="ms-auto" /></div>
      <p className="mb-2 text-xs text-fg-2">{t('برای بازتولید مشکل پشتیبانی: فقط در نشست شما و تا ۶۰ دقیقه اثر دارد؛ مشتری چیزی نمی‌بیند و ثبت می‌شود.', 'To reproduce a support issue: applies to your session only, for 60 minutes; the customer sees nothing, and it is logged.', 'Pour reproduire un incident : votre session seulement, 60 min ; le client ne voit rien ; journalisé.')}</p>
      <ul className="divide-y divide-line rounded-md border border-line bg-surface">
        {FLAGS.map((fl) => {
          const on = ov[fl.key] ?? fl.on;
          const changed = fl.key in ov && ov[fl.key] !== fl.on;
          return (
            <li key={fl.key} className="flex items-center gap-2 px-2.5 py-1.5">
              <div className="min-w-0 flex-1 leading-tight">
                <div className="truncate text-sm text-fg">{L(fl.name)}</div>
                <div className="ltr truncate text-start text-[11px] text-fg-3">{fl.key} · {fl.level}</div>
              </div>
              {changed && <Pill tone="purple">{t('فقط شما', 'You only', 'Vous seul')}</Pill>}
              <Switch checked={on} onCheckedChange={(c) => setOv((o) => { const nx = { ...o }; if (c === fl.on) delete nx[fl.key]; else nx[fl.key] = c; return nx; })} aria-label={L(fl.name)} />
            </li>
          );
        })}
      </ul>
      {n > 0 && <button type="button" onClick={() => setOv({})} className="mt-2 text-xs font-medium text-accent-text hover:underline">{t('برگرداندن همه', 'Reset all overrides', 'Tout réinitialiser')}</button>}
    </section>
  );
}

function ViewAsDialog({ open, onClose, name, onStart }: { open: boolean; onClose: () => void; name: string; onStart: (minutes: number, reason: string) => void }) {
  const { t } = useL();
  const [m, setM] = useState<'15' | '30' | '60'>('30');
  const [reason, setReason] = useState('');
  const [who, setWho] = useState(STAFF[1]!.id);
  useEffect(() => { if (open) { setReason(''); setM('30'); } }, [open]);
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={t('دیدن به جای شرکت (فقط‌خواندنی)', 'View as company (read-only)', 'Voir comme l’entreprise (lecture seule)')} closeLabel={t('بستن', 'Close', 'Fermer')}>
        <div className="flex flex-col gap-3 px-4 py-3 text-sm">
          <div className="flex items-center gap-2"><Concept /><span className="text-xs text-fg-2">{t('در محصول هنوز ساخته نشده', 'Not built in the product yet', 'Pas encore dans le produit')}</span></div>
          <p className="text-fg-2">{t(`برنامه‌ی «${name}» را همان‌طور که مدیر شرکت می‌بیند باز می‌کند، بدون امکان تغییر. شروع و پایان نشست با دلیل در گزارش فعالیت شرکت هم دیده می‌شود.`, `Opens “${name}” as its company admin sees it, with no ability to change anything. Start and end are logged, and the company sees the session in its own activity log.`, `Ouvre « ${name} » comme son administrateur le voit, sans rien modifier. Début et fin sont journalisés, visibles aussi par l’entreprise.`)}</p>
          <div className="flex flex-wrap items-center gap-2"><span className="text-fg-2">{t('مدت', 'Duration', 'Durée')}</span>
            <Seg label={t('مدت', 'Duration', 'Durée')} value={m} onChange={setM} items={[{ v: '15', l: t('۱۵ دقیقه', '15 min', '15 min') }, { v: '30', l: t('۳۰ دقیقه', '30 min', '30 min') }, { v: '60', l: t('۶۰ دقیقه', '60 min', '60 min') }]} />
          </div>
          <label className="flex items-center gap-2"><span className="text-fg-2">{t('همراه', 'Second pair of eyes', 'Binôme')}</span>
            <select value={who} onChange={(e) => setWho(e.target.value)} className="h-8 rounded-md border border-line-input bg-surface px-2 text-sm">{STAFF.filter((s) => s.id !== 's1').map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-medium text-fg">{t('دلیل یا شماره‌ی تیکت', 'Reason or ticket', 'Motif ou ticket')} <span className="text-danger">*</span></span>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="SUP-1192" className="h-9 rounded-md border border-line-input bg-surface px-2.5 outline-none focus-visible:border-focus" />
          </label>
        </div>
        <div className="flex justify-end gap-2 border-t border-line bg-surface-2 px-4 py-3">
          <Button size="sm" variant="ghost" onClick={onClose}>{t('انصراف', 'Cancel', 'Annuler')}</Button>
          <Button size="sm" variant="primary" disabled={reason.trim().length < 3} onClick={() => { onStart(Number(m), reason.trim()); onClose(); }}><Eye className="size-3.5" />{t('شروع نشست فقط‌خواندنی', 'Start read-only session', 'Démarrer la session')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
