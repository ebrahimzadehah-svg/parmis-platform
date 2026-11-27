/* Professional data grid (benchmark: Attio, Airtable, Odoo list, Dynamics editable grid, Linear views). 2,000
   synthetic purchase orders of the sample company. Built without extra packages: virtual rows, sticky header, two frozen
   columns, resize, reorder, visibility, multi-sort, filter builder (AND across fields, OR within), quick search, group
   by with subtotals, saved views, inline edit with keyboard, multi-select with bulk actions, CSV export, TSV copy,
   footer totals, side peek with stepping. Changes stay in this browser tab. */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowDown, ArrowDownUp, ArrowLeftRight, ArrowUp, Check, ChevronDown, ChevronRight, Columns3, Copy, Download, EyeOff, Filter,
  GripVertical, Info, Layers, Lock, Pencil, Plus, Rows3, Save, Search, Trash2, UserCog, Users, X, Building2, Undo2,
} from 'lucide-react';
import {
  Button, Checkbox, cn, DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup,
  DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, Tooltip,
} from '@pax/ui';
import { Shell } from '../shell/shell';
import { useFmt, useL, type Tri } from '../lib/i18n';
import { usePrefs } from '../lib/prefs';
import { COMPANY, PEOPLE, PROJECTS, person, project } from '../data/core';
import { Av, Seg } from '../ui/kit';
import {
  BUDGET_STATE, budgetState, budgetUse, CATEGORIES, category, CURRENCIES, eur, isLate, logEntry, ME, OPEN_STATUSES, PO_STATUS, PO_STATUSES,
  PRIORITIES, PRIORITY, PURCHASE_ORDERS, SUPPLIERS, supplier, type BudgetState, type Currency, type PO, type PoStatus, type Priority,
} from '../data/purchasing';
import { isTyping, PriorityPill, RecordPanel, StatusPill, useVirtual } from './record';

/* ---------------------------------------------------------------- model */

type ColKey = 'no' | 'supplier' | 'project' | 'category' | 'buyer' | 'orderDate' | 'needDate' | 'status' | 'amount' | 'currency' | 'received' | 'invoiced' | 'cbs' | 'priority' | 'budget';
const DEFAULT_ORDER: ColKey[] = ['no', 'supplier', 'project', 'status', 'amount', 'currency', 'needDate', 'buyer', 'priority', 'received', 'invoiced', 'budget', 'category', 'orderDate', 'cbs'];
const DEFAULT_W: Record<ColKey, number> = { no: 136, supplier: 210, project: 132, category: 170, buyer: 168, orderDate: 116, needDate: 132, status: 176, amount: 150, currency: 80, received: 132, invoiced: 132, cbs: 172, priority: 116, budget: 140 };
const EDITABLE: ColKey[] = ['needDate', 'priority', 'buyer'];
type GroupKey = 'none' | 'status' | 'project' | 'supplier';
type FieldKey = 'status' | 'project' | 'supplier' | 'category' | 'buyer' | 'priority' | 'currency' | 'budget' | 'amount' | 'received' | 'needDate' | 'orderDate' | 'no' | 'cbs';
type Op = 'any' | 'none' | 'gt' | 'lt' | 'before' | 'after' | 'contains' | 'starts';
interface FilterRule { id: string; field: FieldKey; op: Op; values: string[] }
interface SortRule { key: ColKey; dir: 'asc' | 'desc' }
interface View { id: string; name: Tri | string; shared: boolean; filters: FilterRule[]; sort: SortRule[]; group: GroupKey }

const BUILTIN_VIEWS: View[] = [
  { id: 'all', name: { fa: 'همه', en: 'All', fr: 'Toutes' }, shared: true, filters: [], sort: [{ key: 'orderDate', dir: 'desc' }], group: 'none' },
  { id: 'mine', name: { fa: 'سفارش‌های باز من', en: 'My open POs', fr: 'Mes commandes ouvertes' }, shared: false, filters: [{ id: 'm1', field: 'buyer', op: 'any', values: [ME] }, { id: 'm2', field: 'status', op: 'any', values: OPEN_STATUSES }], sort: [{ key: 'needDate', dir: 'asc' }], group: 'none' },
  { id: 'await', name: { fa: 'در انتظار تحویل', en: 'Awaiting delivery', fr: 'Livraison attendue' }, shared: true, filters: [{ id: 'w1', field: 'status', op: 'any', values: ['sent', 'partial'] }], sort: [{ key: 'needDate', dir: 'asc' }], group: 'project' },
  { id: 'over', name: { fa: 'بیش از بودجه', en: 'Over budget', fr: 'Hors budget' }, shared: true, filters: [{ id: 'o1', field: 'budget', op: 'any', values: ['over'] }], sort: [{ key: 'amount', dir: 'desc' }], group: 'none' },
];
const sig = (v: { filters: FilterRule[]; sort: SortRule[]; group: GroupKey }) => JSON.stringify([v.filters.map((f) => [f.field, f.op, [...f.values].sort()]), v.sort, v.group]);
const HEADER_H = 36;
const SEL_W = 44;

type Item = { t: 'g'; key: string; count: number; totals: Partial<Record<Currency, number>>; rec: number } | { t: 'r'; p: PO };

/* ---------------------------------------------------------------- screen */

export function GridScreen() {
  const { t, L, rtl } = useL();
  const f = useFmt();
  const { density, set, go } = usePrefs();

  const [rows, setRows] = useState<PO[]>(() => PURCHASE_ORDERS.map((p) => ({ ...p })));
  const [views, setViews] = useState<View[]>(BUILTIN_VIEWS);
  const [viewId, setViewId] = useState('all');
  const [filters, setFilters] = useState<FilterRule[]>([]);
  const [sort, setSort] = useState<SortRule[]>([{ key: 'orderDate', dir: 'desc' }]);
  const [group, setGroup] = useState<GroupKey>('none');
  const [q, setQ] = useState('');
  const [order, setOrder] = useState<ColKey[]>(DEFAULT_ORDER);
  const [hidden, setHidden] = useState<Set<ColKey>>(() => new Set<ColKey>(['currency', 'orderDate']));
  const [widths, setWidths] = useState<Record<ColKey, number>>(DEFAULT_W);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [sel, setSel] = useState<Set<string>>(new Set());
  const lastSel = useRef<number | null>(null);
  const [focus, setFocus] = useState<{ r: number; c: number }>({ r: 0, c: 0 });
  const [anchor, setAnchor] = useState<{ r: number; c: number } | null>(null);
  const [gridFocused, setGridFocused] = useState(false);
  const [editing, setEditing] = useState<{ id: string; key: ColKey; value: string } | null>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const [peekId, setPeekId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addField, setAddField] = useState<FieldKey>('status');
  const [drag, setDrag] = useState<{ key: ColKey; over: ColKey | null } | null>(null);
  const resizing = useRef(false);
  const scroller = useRef<HTMLDivElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  const [rowH, setRowH] = useState(36);

  useEffect(() => {
    const el = probe.current;
    if (!el) return;
    const ro = new ResizeObserver(() => { const h = el.getBoundingClientRect().height; if (h > 0) setRowH(h); });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 2600); return () => clearTimeout(id); }, [toast]);
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === '/' && !isTyping(e.target)) { e.preventDefault(); search.current?.focus(); } };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, []);

  /* ---------- fields, columns */
  const opt = <T extends string>(xs: readonly T[], l: (x: T) => string) => xs.map((v) => ({ v, l: l(v) }));
  const FIELDS: Record<FieldKey, { label: string; kind: 'enum' | 'number' | 'date' | 'text'; options?: { v: string; l: string }[]; get: (p: PO) => string | number }> = {
    status: { label: t('وضعیت', 'Status', 'Statut'), kind: 'enum', options: opt(PO_STATUSES, (s) => L(PO_STATUS[s].label)), get: (p) => p.status },
    project: { label: t('پروژه', 'Project', 'Projet'), kind: 'enum', options: [...PROJECTS.map((x) => ({ v: x.id, l: `${x.code} · ${L(x.name)}` })), { v: 'company', l: t('سطح شرکت', 'Company level', 'Niveau entreprise') }], get: (p) => p.project ?? 'company' },
    supplier: { label: t('تأمین‌کننده', 'Supplier', 'Fournisseur'), kind: 'enum', options: SUPPLIERS.map((s) => ({ v: s.id, l: L(s.name) })), get: (p) => p.supplier },
    category: { label: t('گروه کالا', 'Category', 'Catégorie'), kind: 'enum', options: CATEGORIES.map((c) => ({ v: c.id, l: L(c.label) })), get: (p) => p.category },
    buyer: { label: t('خریدار', 'Buyer', 'Acheteur'), kind: 'enum', options: PEOPLE.map((x) => ({ v: x.id, l: x.id === ME ? `${x.name} (${t('من', 'me', 'moi')})` : x.name })), get: (p) => p.buyer },
    priority: { label: t('اولویت', 'Priority', 'Priorité'), kind: 'enum', options: opt(PRIORITIES, (x) => L(PRIORITY[x].label)), get: (p) => p.priority },
    currency: { label: t('ارز', 'Currency', 'Devise'), kind: 'enum', options: opt(CURRENCIES, (x) => x), get: (p) => p.currency },
    budget: { label: t('بودجه', 'Budget', 'Budget'), kind: 'enum', options: opt(['ok', 'tight', 'over'] as BudgetState[], (x) => L(BUDGET_STATE[x].label)), get: (p) => budgetState(p) },
    amount: { label: t('مبلغ (معادل یورو)', 'Amount (EUR equiv.)', 'Montant (équiv. EUR)'), kind: 'number', get: (p) => eur(p) },
    received: { label: t('درصد دریافت', 'Received %', '% reçu'), kind: 'number', get: (p) => p.received * 100 },
    needDate: { label: t('تاریخ نیاز', 'Need date', 'Date de besoin'), kind: 'date', get: (p) => p.needDate },
    orderDate: { label: t('تاریخ سفارش', 'Order date', 'Date de commande'), kind: 'date', get: (p) => p.orderDate },
    no: { label: t('شماره سفارش', 'PO number', 'N° de commande'), kind: 'text', get: (p) => p.no },
    cbs: { label: t('کد CBS', 'CBS code', 'Code CBS'), kind: 'text', get: (p) => p.cbs },
  };
  const OPS: Record<Op, string> = {
    any: t('یکی از', 'is any of', 'est l’un de'), none: t('هیچ‌یک از', 'is none of', 'n’est aucun de'), gt: t('بیشتر از', 'greater than', 'supérieur à'), lt: t('کمتر از', 'less than', 'inférieur à'),
    before: t('پیش از', 'before', 'avant'), after: t('پس از', 'after', 'après'), contains: t('شامل', 'contains', 'contient'), starts: t('شروع با', 'starts with', 'commence par'),
  };

  const late = (p: PO) => isLate(p);
  const pctCell = (v: number, tone: 'accent' | 'success') => (
    <span className="flex items-center gap-2"><span className="block h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-surface-3"><span className={cn('block h-full rounded-full', tone === 'success' ? 'bg-success' : 'bg-accent')} style={{ width: `${v * 100}%` }} /></span><span className="num text-xs text-fg-2">{f.pct(v)}</span></span>
  );
  const COLS: Record<ColKey, { label: string; align?: 'end'; cell: (p: PO) => ReactNode; text: (p: PO) => string; sort: (p: PO) => string | number; group?: GroupKey }> = {
    no: { label: t('شماره سفارش', 'PO number', 'N° commande'), cell: (p) => <button type="button" onClick={(e) => { e.stopPropagation(); openPeek(p.id); }} className="ltr font-medium text-accent-text hover:underline">{p.no}</button>, text: (p) => p.no, sort: (p) => p.no },
    supplier: { label: t('تأمین‌کننده', 'Supplier', 'Fournisseur'), cell: (p) => <span className="truncate">{L(supplier(p.supplier).name)}</span>, text: (p) => L(supplier(p.supplier).name), sort: (p) => L(supplier(p.supplier).name), group: 'supplier' },
    project: { label: t('پروژه', 'Project', 'Projet'), cell: (p) => (p.project ? <span className="ltr text-fg">{project(p.project).code}</span> : <span className="inline-flex items-center gap-1 text-fg-2"><Building2 className="size-3.5" />{t('شرکت', 'Company', 'Entreprise')}</span>), text: (p) => (p.project ? project(p.project).code : t('شرکت', 'Company', 'Entreprise')), sort: (p) => (p.project ? project(p.project).code : '~'), group: 'project' },
    category: { label: t('گروه کالا', 'Category', 'Catégorie'), cell: (p) => <span className="truncate text-fg-2">{L(category(p.category).label)}</span>, text: (p) => L(category(p.category).label), sort: (p) => L(category(p.category).label) },
    buyer: { label: t('خریدار', 'Buyer', 'Acheteur'), cell: (p) => <span className="flex min-w-0 items-center gap-1.5"><Av id={p.buyer} size={20} /><span className="truncate">{person(p.buyer).name}</span></span>, text: (p) => person(p.buyer).name, sort: (p) => person(p.buyer).name },
    orderDate: { label: t('تاریخ سفارش', 'Order date', 'Date commande'), cell: (p) => <span className="num text-fg-2">{f.date(p.orderDate)}</span>, text: (p) => p.orderDate, sort: (p) => p.orderDate },
    needDate: { label: t('تاریخ نیاز', 'Need date', 'Date de besoin'), cell: (p) => <span className={cn('num inline-flex items-center gap-1', late(p) && 'font-medium text-danger')}>{late(p) && <AlertTriangle className="size-3.5" aria-label={t('تأخیر', 'late', 'en retard')} />}{f.date(p.needDate)}</span>, text: (p) => p.needDate, sort: (p) => p.needDate },
    status: { label: t('وضعیت', 'Status', 'Statut'), cell: (p) => <StatusPill s={p.status} />, text: (p) => L(PO_STATUS[p.status].label), sort: (p) => PO_STATUSES.indexOf(p.status), group: 'status' },
    amount: { label: t('مبلغ', 'Amount', 'Montant'), align: 'end', cell: (p) => <span className="num font-medium">{f.money(p.amount, p.currency)}</span>, text: (p) => String(p.amount), sort: (p) => eur(p) },
    currency: { label: t('ارز', 'Currency', 'Devise'), cell: (p) => <span className="ltr text-fg-2">{p.currency}</span>, text: (p) => p.currency, sort: (p) => p.currency },
    received: { label: t('دریافت', 'Received', 'Reçu'), cell: (p) => pctCell(p.received, 'success'), text: (p) => String(Math.round(p.received * 100)), sort: (p) => p.received },
    invoiced: { label: t('فاکتورشده', 'Invoiced', 'Facturé'), cell: (p) => pctCell(p.invoiced, 'accent'), text: (p) => String(Math.round(p.invoiced * 100)), sort: (p) => p.invoiced },
    cbs: { label: t('کد CBS', 'CBS code', 'Code CBS'), cell: (p) => <span className="ltr num text-xs text-fg-2">{p.cbs}</span>, text: (p) => p.cbs, sort: (p) => p.cbs },
    priority: { label: t('اولویت', 'Priority', 'Priorité'), cell: (p) => <PriorityPill p={p.priority} />, text: (p) => L(PRIORITY[p.priority].label), sort: (p) => PRIORITIES.indexOf(p.priority) },
    budget: { label: t('بودجه', 'Budget', 'Budget'), cell: (p) => { const b = budgetState(p); return <span className={cn('inline-flex items-center gap-1 text-xs', b === 'over' ? 'text-danger' : b === 'tight' ? 'text-warning' : 'text-fg-2')}>{b !== 'ok' && <AlertTriangle className="size-3" />}<span className="num">{f.pct(budgetUse(p))}</span><span className="truncate">{b !== 'ok' && L(BUDGET_STATE[b].label)}</span></span>; }, text: (p) => L(BUDGET_STATE[budgetState(p)].label), sort: (p) => budgetUse(p) },
  };
  const cols = order.filter((k) => !hidden.has(k));
  const frozen = cols.slice(0, 2);
  const stickyStart = (k: ColKey) => (k === frozen[0] ? SEL_W : k === frozen[1] ? SEL_W + widths[frozen[0]!] : undefined);
  const tableW = SEL_W + cols.reduce((a, k) => a + widths[k], 0);

  /* ---------- filter, sort, group (memoised; scrolling does not recompute) */
  const match = (p: PO, r: FilterRule) => {
    if (!r.values.length || r.values[0] === '') return true;
    const v = FIELDS[r.field].get(p);
    const x = r.values[0]!;
    switch (r.op) {
      case 'any': return r.values.includes(String(v));
      case 'none': return !r.values.includes(String(v));
      case 'gt': return Number(v) > Number(x);
      case 'lt': return Number(v) < Number(x);
      case 'before': return String(v) < x;
      case 'after': return String(v) > x;
      case 'contains': return String(v).toLowerCase().includes(x.toLowerCase());
      case 'starts': return String(v).toLowerCase().startsWith(x.toLowerCase());
    }
  };
  const { ordered, items } = useMemo(() => {
    const ql = q.trim().toLowerCase();
    const filtered = rows.filter((p) => filters.every((r) => match(p, r)) && (!ql || [p.no, p.cbs, L(supplier(p.supplier).name), p.project ? project(p.project).code : '', L(category(p.category).label), person(p.buyer).name].some((s) => s.toLowerCase().includes(ql))));
    const sorted = [...filtered].sort((a, b) => {
      for (const s of sort) {
        const va = COLS[s.key].sort(a); const vb = COLS[s.key].sort(b);
        if (va < vb) return s.dir === 'asc' ? -1 : 1;
        if (va > vb) return s.dir === 'asc' ? 1 : -1;
      }
      return 0;
    });
    if (group === 'none') return { ordered: sorted, items: sorted.map((p) => ({ t: 'r', p }) as Item) };
    const keyOf = (p: PO) => (group === 'status' ? p.status : group === 'project' ? p.project ?? 'company' : p.supplier);
    const rank = (k: string) => (group === 'status' ? PO_STATUSES.indexOf(k as PoStatus) : group === 'project' ? (k === 'company' ? 99 : PROJECTS.findIndex((x) => x.id === k)) : 0);
    const buckets = new Map<string, PO[]>();
    for (const p of sorted) { const k = keyOf(p); const b = buckets.get(k); if (b) b.push(p); else buckets.set(k, [p]); }
    const keys = [...buckets.keys()].sort((a, b) => (group === 'supplier' ? L(supplier(a).name).localeCompare(L(supplier(b).name)) : rank(a) - rank(b)));
    const out: Item[] = []; const ord: PO[] = [];
    for (const k of keys) {
      const list = buckets.get(k)!;
      const totals: Partial<Record<Currency, number>> = {};
      let rec = 0;
      for (const p of list) { totals[p.currency] = (totals[p.currency] ?? 0) + p.amount; rec += p.received; }
      out.push({ t: 'g', key: k, count: list.length, totals, rec: rec / list.length });
      ord.push(...list);
      if (!collapsed.has(k)) for (const p of list) out.push({ t: 'r', p });
    }
    return { ordered: ord, items: out };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, filters, sort, group, q, collapsed, L]);

  useEffect(() => { setAnchor(null); }, [filters, group, q, sort]);
  const v = useVirtual(scroller, items.length, rowH, 10, HEADER_H);
  const totalsOf = (list: PO[]) => { const m: Partial<Record<Currency, number>> = {}; for (const p of list) m[p.currency] = (m[p.currency] ?? 0) + p.amount; return m; };
  const filteredTotals = useMemo(() => totalsOf(ordered), [ordered]);
  const selectedRows = useMemo(() => ordered.filter((p) => sel.has(p.id)), [ordered, sel]);
  const moneyList = (m: Partial<Record<Currency, number>>) => CURRENCIES.filter((c) => m[c]).map((c) => <span key={c} className="num whitespace-nowrap">{f.compactMoney(m[c]!, c)}</span>);

  /* ---------- views */
  const active = views.find((x) => x.id === viewId)!;
  const modified = sig(active) !== sig({ filters, sort, group });
  const applyView = (vw: View) => { setViewId(vw.id); setFilters(vw.filters); setSort(vw.sort); setGroup(vw.group); setCollapsed(new Set()); setSel(new Set()); setFocus({ r: 0, c: 0 }); setAnchor(null); scroller.current?.scrollTo({ top: 0 }); };
  const saveView = (name: string, shared: boolean, update: boolean) => {
    if (update && !BUILTIN_VIEWS.some((b) => b.id === viewId)) { setViews((vs) => vs.map((x) => (x.id === viewId ? { ...x, filters, sort, group } : x))); setToast(t('نما به‌روز شد', 'View updated', 'Vue mise à jour')); return; }
    const id = `v${Date.now()}`;
    setViews((vs) => [...vs, { id, name, shared, filters, sort, group }]); setViewId(id);
    setToast(shared ? t('نما برای همه ذخیره شد', 'View saved for everyone', 'Vue enregistrée pour tous') : t('نمای شخصی ذخیره شد', 'Personal view saved', 'Vue personnelle enregistrée'));
  };

  /* ---------- selection */
  const toggleSel = (id: string, shift: boolean) => {
    const i = ordered.findIndex((p) => p.id === id);
    setSel((s) => {
      const n = new Set(s);
      if (shift && lastSel.current !== null) {
        const [a, b] = [Math.min(lastSel.current, i), Math.max(lastSel.current, i)];
        const on = !s.has(id);
        for (let k = a; k <= b; k++) { const pid = ordered[k]!.id; if (on) n.add(pid); else n.delete(pid); }
      } else if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
    lastSel.current = i;
  };
  const allSel = ordered.length > 0 && sel.size >= ordered.length && ordered.every((p) => sel.has(p.id));
  const someSel = !allSel && ordered.some((p) => sel.has(p.id));

  /* ---------- edits */
  const patch = (ids: Set<string> | string[], fn: (p: PO) => Partial<PO> | null) => {
    const set = ids instanceof Set ? ids : new Set(ids);
    setRows((rs) => rs.map((r) => { if (!set.has(r.id)) return r; const d = fn(r); return d ? { ...r, ...d } : r; }));
  };
  const FIELD_TRI: Partial<Record<ColKey, Tri>> = { needDate: { fa: 'تاریخ نیاز', en: 'Need date', fr: 'Date de besoin' }, priority: { fa: 'اولویت', en: 'Priority', fr: 'Priorité' }, buyer: { fa: 'خریدار', en: 'Buyer', fr: 'Acheteur' } };
  const commit = () => {
    const e = editingRef.current;
    if (!e) return;
    const p = rows.find((r) => r.id === e.id)!;
    const from = String(p[e.key as 'needDate' | 'priority' | 'buyer']);
    if (e.value && e.value !== from) {
      patch([e.id], () => ({ [e.key]: e.value }) as Partial<PO>);
      logEntry(e.id, { kind: 'change', who: ME, field: FIELD_TRI[e.key], from, to: e.value });
      setToast(t(`${p.no} ذخیره شد`, `${p.no} saved`, `${p.no} enregistrée`));
    }
    editingRef.current = null;
    setEditing(null);
    requestAnimationFrame(() => scroller.current?.focus({ preventScroll: true }));
  };
  const cancel = () => { editingRef.current = null; setEditing(null); requestAnimationFrame(() => scroller.current?.focus({ preventScroll: true })); };
  const startEdit = (p: PO, key: ColKey) => { if (!EDITABLE.includes(key)) return; setEditing({ id: p.id, key, value: String(p[key as 'needDate' | 'priority' | 'buyer']) }); };

  const bulkApprove = () => {
    const targets = selectedRows.filter((p) => p.status === 'pending');
    for (const p of targets) logEntry(p.id, { kind: 'change', who: ME, field: { fa: 'وضعیت', en: 'Status', fr: 'Statut' }, from: 'pending', to: 'approved' });
    patch(targets.map((p) => p.id), () => ({ status: 'approved' }));
    const n = targets.length;
    setToast(t(`${f.num(n)} سفارش تأیید شد؛ ${f.num(sel.size - n)} مورد در انتظار تأیید نبود`, `${f.num(n)} approved; ${f.num(sel.size - n)} skipped (not pending approval)`, `${f.num(n)} approuvées ; ${f.num(sel.size - n)} ignorées (pas en attente)`));
  };
  const bulkBuyer = (id: string) => {
    const targets = selectedRows.filter((p) => p.buyer !== id);
    for (const p of targets) logEntry(p.id, { kind: 'change', who: ME, field: FIELD_TRI.buyer, from: p.buyer, to: id });
    patch(targets.map((p) => p.id), () => ({ buyer: id }));
    setToast(t(`خریدار ${f.num(sel.size)} سفارش ${person(id).name} شد`, `Buyer set to ${person(id).name} on ${f.num(sel.size)} orders`, `Acheteur ${person(id).name} sur ${f.num(sel.size)} commandes`));
  };
  const exportCsv = (list: PO[]) => {
    const esc = (s: string) => (/[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const keys = cols.includes('currency') ? cols : [...cols, 'currency' as ColKey];
    const lines = [keys.map((k) => esc(COLS[k].label)).join(','), ...list.map((p) => keys.map((k) => esc(COLS[k].text(p))).join(','))];
    const blob = new Blob([`﻿${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `purchase-orders-${list.length}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setToast(t(`فایل CSV با ${f.num(list.length)} سطر دانلود شد`, `CSV with ${f.num(list.length)} rows downloaded`, `CSV de ${f.num(list.length)} lignes téléchargé`));
  };

  /* ---------- copy as TSV */
  const copy = () => {
    let text = ''; let cells = 0;
    const rng = anchor ?? focus;
    const r0 = Math.min(rng.r, focus.r), r1 = Math.max(rng.r, focus.r), c0 = Math.min(rng.c, focus.c), c1 = Math.max(rng.c, focus.c);
    if ((r1 > r0 || c1 > c0) || sel.size === 0) {
      const ks = cols.slice(c0, c1 + 1);
      const lines: string[] = [];
      for (let r = r0; r <= r1; r++) { const it = items[r]; if (it?.t === 'r') { lines.push(ks.map((k) => COLS[k].text(it.p)).join('\t')); cells += ks.length; } }
      text = lines.join('\n');
    } else {
      text = [cols.map((k) => COLS[k].label).join('\t'), ...selectedRows.map((p) => cols.map((k) => COLS[k].text(p)).join('\t'))].join('\n');
      cells = selectedRows.length * cols.length;
    }
    navigator.clipboard?.writeText(text).then(
      () => setToast(t(`${f.num(cells)} خانه به‌صورت TSV کپی شد`, `${f.num(cells)} cells copied as TSV`, `${f.num(cells)} cellules copiées (TSV)`)),
      () => setToast(t('دسترسی به کلیپ‌بورد داده نشد', 'Clipboard access was refused', 'Accès au presse-papiers refusé')),
    );
  };

  /* ---------- peek */
  const openPeek = (id: string) => setPeekId(id);
  const peekIdx = peekId ? ordered.findIndex((p) => p.id === peekId) : -1;
  const peekPo = peekIdx >= 0 ? ordered[peekIdx]! : null;
  const ensureRowVisible = useCallback((r: number) => {
    const el = scroller.current;
    if (!el) return;
    const top = r * rowH;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + rowH + HEADER_H > el.scrollTop + el.clientHeight) el.scrollTop = top + rowH + HEADER_H - el.clientHeight;
  }, [rowH]);
  const stepPeek = useCallback((d: 1 | -1) => {
    if (peekIdx < 0) return;
    const n = ordered[Math.min(ordered.length - 1, Math.max(0, peekIdx + d))];
    if (!n) return;
    setPeekId(n.id);
    const r = items.findIndex((it) => it.t === 'r' && it.p.id === n.id);
    if (r >= 0) { setFocus((fc) => ({ ...fc, r })); ensureRowVisible(r); }
  }, [peekIdx, ordered, items, ensureRowVisible]);
  useEffect(() => { if (peekId && peekIdx < 0) setPeekId(null); }, [peekId, peekIdx]);

  /* ---------- keyboard */
  useEffect(() => {
    if (!gridFocused) return;
    const el = scroller.current?.querySelector<HTMLElement>(`[data-cell="${focus.r}-${focus.c}"]`);
    el?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [focus, gridFocused]);
  const move = (dr: number, dc: number, extend: boolean) => {
    const r = Math.min(items.length - 1, Math.max(0, focus.r + dr));
    const c = Math.min(cols.length - 1, Math.max(0, focus.c + dc));
    if (extend) { if (!anchor) setAnchor(focus); } else setAnchor(null);
    setFocus({ r, c });
    ensureRowVisible(r);
  };
  const onKey = (e: React.KeyboardEvent) => {
    if (editing || isTyping(e.target)) return;
    const pageRows = Math.max(1, Math.floor((v.viewH - HEADER_H) / rowH) - 1);
    const it = items[focus.r];
    const mod = e.metaKey || e.ctrlKey;
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); move(mod ? items.length : 1, 0, e.shiftKey); return;
      case 'ArrowUp': e.preventDefault(); move(mod ? -items.length : -1, 0, e.shiftKey); return;
      case 'ArrowRight': e.preventDefault(); move(0, rtl ? -1 : 1, e.shiftKey); return;
      case 'ArrowLeft': e.preventDefault(); move(0, rtl ? 1 : -1, e.shiftKey); return;
      case 'Home': e.preventDefault(); move(mod ? -items.length : 0, -cols.length, e.shiftKey); return;
      case 'End': e.preventDefault(); move(mod ? items.length : 0, cols.length, e.shiftKey); return;
      case 'PageDown': e.preventDefault(); move(pageRows, 0, e.shiftKey); return;
      case 'PageUp': e.preventDefault(); move(-pageRows, 0, e.shiftKey); return;
      case 'Escape': setAnchor(null); return;
      case ' ': if (it?.t === 'r') { e.preventDefault(); toggleSel(it.p.id, e.shiftKey); } return;
      case 'Enter': case 'F2': {
        e.preventDefault();
        if (!it) return;
        if (it.t === 'g') { toggleGroup(it.key); return; }
        const k = cols[focus.c]!;
        if (EDITABLE.includes(k)) startEdit(it.p, k); else openPeek(it.p.id);
        return;
      }
    }
    if (mod && e.key.toLowerCase() === 'c') { e.preventDefault(); copy(); }
    if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel(new Set(ordered.map((p) => p.id))); }
  };
  const toggleGroup = (k: string) => setCollapsed((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const inRange = (r: number, c: number) => {
    if (!anchor) return false;
    return r >= Math.min(anchor.r, focus.r) && r <= Math.max(anchor.r, focus.r) && c >= Math.min(anchor.c, focus.c) && c <= Math.max(anchor.c, focus.c);
  };

  /* ---------- sort, columns */
  const clickSort = (k: ColKey, shift: boolean) => {
    setSort((s) => {
      const i = s.findIndex((x) => x.key === k);
      if (shift) {
        if (i < 0) return [...s, { key: k, dir: 'asc' }];
        if (s[i]!.dir === 'asc') return s.map((x) => (x.key === k ? { ...x, dir: 'desc' } : x));
        return s.filter((x) => x.key !== k);
      }
      if (i === 0 && s.length === 1) return s[0]!.dir === 'asc' ? [{ key: k, dir: 'desc' }] : [];
      return [{ key: k, dir: 'asc' }];
    });
  };
  const moveCol = (k: ColKey, d: -1 | 1) => setOrder((o) => { const i = o.indexOf(k); let j = i + d; while (j >= 0 && j < o.length && hidden.has(o[j]!)) j += d; if (j < 0 || j >= o.length) return o; const n = [...o]; n.splice(i, 1); n.splice(j, 0, k); return n; });
  const dropCol = (from: ColKey, to: ColKey) => setOrder((o) => { if (from === to) return o; const n = o.filter((x) => x !== from); n.splice(n.indexOf(to), 0, from); return n; });
  const startResize = (k: ColKey, e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    resizing.current = true;
    const x0 = e.clientX; const w0 = widths[k];
    const mv = (ev: PointerEvent) => setWidths((w) => ({ ...w, [k]: Math.max(72, Math.min(480, w0 + (ev.clientX - x0) * (rtl ? -1 : 1))) }));
    const up = () => { resizing.current = false; window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };

  const groupLabel = (k: string): ReactNode => (group === 'status' ? <StatusPill s={k as PoStatus} /> : group === 'project'
    ? (k === 'company' ? <span className="inline-flex items-center gap-1.5 font-medium"><Building2 className="size-3.5" />{t('سطح شرکت', 'Company level', 'Niveau entreprise')}</span> : <span className="font-medium"><span className="ltr">{project(k).code}</span>{" "}<span className="text-fg-2">{L(project(k).name)}</span></span>)
    : <span className="font-medium">{L(supplier(k).name)}</span>);

  const viewName = (vw: View) => L(vw.name);
  const groupItems: { v: GroupKey; l: string }[] = [
    { v: 'none', l: t('بدون گروه', 'No grouping', 'Aucun regroupement') }, { v: 'status', l: t('وضعیت', 'Status', 'Statut') },
    { v: 'project', l: t('پروژه', 'Project', 'Projet') }, { v: 'supplier', l: t('تأمین‌کننده', 'Supplier', 'Fournisseur') },
  ];
  const renderedRows = Math.max(0, v.end - v.start);

  return (
    <Shell full crumbs={[{ label: t('خرید', 'Procurement', 'Achats') }, { label: t('سفارش‌های خرید', 'Purchase orders', 'Commandes d’achat') }]}>
      <div ref={probe} aria-hidden className="pointer-events-none invisible absolute h-[var(--row-h)] w-px" />
      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          {/* title */}
          <div className="flex flex-wrap items-end justify-between gap-3 border-b border-line bg-surface px-4 pt-4 pb-0">
            <div className="min-w-0 pb-2">
              <h1 className="text-[length:var(--h1)] font-semibold tracking-tight">{t('سفارش‌های خرید', 'Purchase orders', 'Commandes d’achat')}</h1>
              <p className="mt-0.5 text-sm text-fg-2">{L(COMPANY.name)} · <span className="num">{f.num(rows.length)}</span> {t('سفارش', 'orders', 'commandes')} · {t('همه‌ی پروژه‌ها و سطح شرکت', 'all projects and company level', 'tous projets et niveau entreprise')}</p>
            </div>
            <div className="flex items-center gap-2 pb-2">
              <DropdownMenu>
                <DropdownMenuTrigger asChild><Button size="sm" variant="secondary"><Download className="size-3.5" />{t('خروجی', 'Export', 'Exporter')}</Button></DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => exportCsv(ordered)}>{t(`همه‌ی سطرهای فیلترشده (${f.num(ordered.length)})`, `All filtered rows (${f.num(ordered.length)})`, `Toutes les lignes filtrées (${f.num(ordered.length)})`)}</DropdownMenuItem>
                  <DropdownMenuItem disabled={!sel.size} onSelect={() => exportCsv(selectedRows)}>{t(`سطرهای انتخاب‌شده (${f.num(sel.size)})`, `Selected rows (${f.num(sel.size)})`, `Lignes sélectionnées (${f.num(sel.size)})`)}</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <Button size="sm" variant="primary"><Plus className="size-3.5" />{t('سفارش تازه', 'New order', 'Nouvelle commande')}</Button>
            </div>
            {/* saved views */}
            <div className="thin-scroll -mb-px flex w-full items-end gap-1 overflow-x-auto" role="tablist" aria-label={t('نماهای ذخیره‌شده', 'Saved views', 'Vues enregistrées')}>
              {views.map((vw) => {
                const on = vw.id === viewId;
                const Icon = vw.shared ? Users : Lock;
                return (
                  <button key={vw.id} type="button" role="tab" aria-selected={on} onClick={() => applyView(vw)}
                    className={cn('inline-flex h-9 shrink-0 items-center gap-1.5 border-b-2 px-2.5 text-sm', on ? 'border-fg font-medium text-fg' : 'border-transparent text-fg-2 hover:text-fg')}>
                    <Tooltip content={vw.shared ? t('نمای مشترک (برای همه)', 'Shared view (everyone)', 'Vue partagée (tous)') : t('نمای شخصی (فقط شما)', 'Personal view (only you)', 'Vue personnelle (vous seul)')}>
                      <Icon className="size-3.5 text-fg-3" aria-label={vw.shared ? t('مشترک', 'shared', 'partagée') : t('شخصی', 'personal', 'personnelle')} />
                    </Tooltip>
                    {viewName(vw)}
                    {on && modified && <span className="size-1.5 rounded-full bg-warning" aria-label={t('تغییر کرده', 'modified', 'modifiée')} />}
                  </button>
                );
              })}
              <span className="flex-1" />
              {modified && <Button size="xs" variant="ghost" className="mb-1.5" onClick={() => applyView(active)}><Undo2 className="size-3" />{t('بازگردانی', 'Reset', 'Réinitialiser')}</Button>}
              <SaveViewButton canUpdate={!BUILTIN_VIEWS.some((b) => b.id === viewId)} onSave={saveView} />
            </div>
          </div>

          {/* view toolbar */}
          <div className="flex flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2">
            <label className="relative flex w-full items-center sm:w-64">
              <Search className="pointer-events-none absolute start-2 size-3.5 text-fg-3" />
              <input ref={search} value={q} onChange={(e) => { setQ(e.target.value); setFocus({ r: 0, c: focus.c }); }} placeholder={t('جست‌وجوی سریع…', 'Quick search…', 'Recherche rapide…')}
                className="h-7 w-full rounded-md border border-line bg-surface-2 ps-7 pe-7 text-xs outline-none focus:border-line-strong focus:bg-surface" aria-label={t('جست‌وجوی سریع', 'Quick search', 'Recherche rapide')} />
              {q ? <button type="button" onClick={() => setQ('')} className="absolute end-1.5 rounded p-0.5 text-fg-3 hover:text-fg" aria-label={t('پاک کردن', 'Clear', 'Effacer')}><X className="size-3" /></button> : <kbd className="absolute end-2 rounded border border-line px-1 text-[10px] text-fg-3">/</kbd>}
            </label>
            {filters.map((r) => (
              <FilterChip key={r.id} rule={r} fields={FIELDS} ops={OPS} onChange={(nr) => setFilters((fs) => fs.map((x) => (x.id === r.id ? nr : x)))} onRemove={() => setFilters((fs) => fs.filter((x) => x.id !== r.id))} />
            ))}
            <Popover open={addOpen} onOpenChange={setAddOpen}>
              <PopoverTrigger asChild><Button size="sm" variant={filters.length ? 'ghost' : 'secondary'}><Filter className="size-3.5" />{filters.length ? t('افزودن', 'Add', 'Ajouter') : t('فیلتر', 'Filter', 'Filtrer')}</Button></PopoverTrigger>
              <PopoverContent className="w-80">
                <FilterEditor key={`${addField}-${addOpen}`} fields={FIELDS} ops={OPS} initial={{ id: '', field: addField, op: FIELDS[addField].kind === 'enum' ? 'any' : FIELDS[addField].kind === 'number' ? 'gt' : FIELDS[addField].kind === 'date' ? 'after' : 'contains', values: [] }}
                  onApply={(r) => { setFilters((fs) => [...fs, { ...r, id: `f${Date.now()}` }]); setAddOpen(false); }} onCancel={() => setAddOpen(false)} />
              </PopoverContent>
            </Popover>
            {filters.length > 0 && <Button size="sm" variant="ghost" onClick={() => setFilters([])}>{t('پاک کردن فیلترها', 'Clear filters', 'Effacer les filtres')}</Button>}
            <span className="flex-1" />
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant={group !== 'none' ? 'subtle' : 'ghost'}><Layers className="size-3.5" />{group === 'none' ? t('گروه', 'Group', 'Grouper') : groupItems.find((g) => g.v === group)!.l}</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel>{t('گروه‌بندی بر اساس', 'Group by', 'Grouper par')}</DropdownMenuLabel>
                <DropdownMenuRadioGroup value={group} onValueChange={(x) => { setGroup(x as GroupKey); setCollapsed(new Set()); setFocus({ r: 0, c: 0 }); }}>
                  {groupItems.map((g) => <DropdownMenuRadioItem key={g.v} value={g.v}>{g.l}</DropdownMenuRadioItem>)}
                </DropdownMenuRadioGroup>
                {group !== 'none' && <><DropdownMenuSeparator /><DropdownMenuItem onSelect={() => setCollapsed(new Set(items.filter((i) => i.t === 'g').map((i) => (i as { key: string }).key)))}>{t('بستن همه', 'Collapse all', 'Tout replier')}</DropdownMenuItem><DropdownMenuItem onSelect={() => setCollapsed(new Set())}>{t('باز کردن همه', 'Expand all', 'Tout déplier')}</DropdownMenuItem></>}
              </DropdownMenuContent>
            </DropdownMenu>
            <Popover>
              <PopoverTrigger asChild><Button size="sm" variant={sort.length ? 'subtle' : 'ghost'}><ArrowDownUp className="size-3.5" />{t('مرتب‌سازی', 'Sort', 'Trier')}{sort.length > 0 && <span className="num rounded bg-surface px-1 text-[10px]">{f.num(sort.length)}</span>}</Button></PopoverTrigger>
              <PopoverContent align="end" className="w-72 p-2">
                <p className="px-1 pb-2 text-[11px] text-fg-2">{t('روی سرستون کلیک کنید؛ با Shift چند ستون را با هم مرتب کنید.', 'Click a header; hold Shift to sort by several columns.', 'Cliquez un en-tête ; Maj pour trier sur plusieurs colonnes.')}</p>
                {sort.map((s, i) => (
                  <div key={s.key} className="flex items-center gap-2 rounded-md px-1 py-1 text-sm">
                    <span className="num w-4 text-xs text-fg-3">{f.num(i + 1)}</span>
                    <span className="flex-1 truncate">{COLS[s.key].label}</span>
                    <Seg label={t('جهت', 'Direction', 'Sens')} value={s.dir} onChange={(d) => setSort((ss) => ss.map((x) => (x.key === s.key ? { ...x, dir: d } : x)))} items={[{ v: 'asc', l: <ArrowUp className="size-3" /> }, { v: 'desc', l: <ArrowDown className="size-3" /> }]} />
                    <button type="button" onClick={() => setSort((ss) => ss.filter((x) => x.key !== s.key))} className="rounded p-1 text-fg-3 hover:bg-surface-2 hover:text-fg" aria-label={t('حذف', 'Remove', 'Retirer')}><X className="size-3.5" /></button>
                  </div>
                ))}
                {!sort.length && <p className="px-1 py-2 text-xs text-fg-3">{t('بدون مرتب‌سازی', 'No sort', 'Aucun tri')}</p>}
                <select value="" onChange={(e) => e.target.value && setSort((ss) => [...ss, { key: e.target.value as ColKey, dir: 'asc' }])} className="mt-1 h-7 w-full rounded-md border border-line bg-surface px-2 text-xs" aria-label={t('افزودن مرتب‌سازی', 'Add sort', 'Ajouter un tri')}>
                  <option value="">+ {t('افزودن ستون مرتب‌سازی', 'Add sort column', 'Ajouter une colonne de tri')}</option>
                  {DEFAULT_ORDER.filter((k) => !sort.some((s) => s.key === k)).map((k) => <option key={k} value={k}>{COLS[k].label}</option>)}
                </select>
              </PopoverContent>
            </Popover>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><Columns3 className="size-3.5" />{t('ستون‌ها', 'Columns', 'Colonnes')}{hidden.size > 0 && <span className="num rounded bg-surface-2 px-1 text-[10px]">-{f.num(hidden.size)}</span>}</Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-60">
                <DropdownMenuLabel>{t('نمایش ستون‌ها (ترتیب فعلی)', 'Show columns (current order)', 'Afficher les colonnes (ordre actuel)')}</DropdownMenuLabel>
                {order.map((k) => (
                  <DropdownMenuCheckboxItem key={k} checked={!hidden.has(k)} disabled={k === 'no'} onSelect={(e) => e.preventDefault()}
                    onCheckedChange={(on) => setHidden((h) => { const n = new Set(h); if (on) n.delete(k); else n.add(k); return n; })}>
                    {COLS[k].label}{EDITABLE.includes(k) && <Pencil className="ms-auto size-3 text-fg-3" />}
                  </DropdownMenuCheckboxItem>
                ))}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => { setOrder(DEFAULT_ORDER); setHidden(new Set(['currency', 'orderDate'])); setWidths(DEFAULT_W); }}>{t('بازگردانی ستون‌ها', 'Reset columns', 'Réinitialiser les colonnes')}</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Seg label={t('تراکم', 'Density', 'Densité')} value={density} onChange={(d) => set({ density: d })} items={[{ v: 'comfortable', l: <Rows3 className="size-3.5" aria-label={t('راحت', 'Comfortable', 'Confortable')} /> }, { v: 'compact', l: <Rows3 className="size-3 scale-y-75" aria-label={t('فشرده', 'Compact', 'Compact')} /> }]} />
          </div>

          {/* the grid */}
          <div className="relative min-h-0 flex-1">
            <div ref={scroller} tabIndex={0} onKeyDown={onKey} onFocus={() => setGridFocused(true)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setGridFocused(false); }}
              className="thin-scroll absolute inset-0 overflow-auto bg-surface outline-none" aria-label={t('جدول سفارش‌های خرید', 'Purchase orders grid', 'Grille des commandes')}>
              <table role="grid" aria-rowcount={items.length + 1} aria-colcount={cols.length + 1} className="border-separate border-spacing-0 text-[13px]" style={{ width: tableW, tableLayout: 'fixed' }}>
                <colgroup><col style={{ width: SEL_W }} />{cols.map((k) => <col key={k} style={{ width: widths[k] }} />)}</colgroup>
                <thead>
                  <tr style={{ height: HEADER_H }}>
                    <th scope="col" className="sticky top-0 z-30 border-b border-line bg-surface-2 px-3" style={{ insetInlineStart: 0 }}>
                      <Checkbox checked={allSel ? true : someSel ? 'indeterminate' : false} onCheckedChange={() => setSel(allSel || someSel ? new Set() : new Set(ordered.map((p) => p.id)))} aria-label={t('انتخاب همه', 'Select all', 'Tout sélectionner')} />
                    </th>
                    {cols.map((k, ci) => {
                      const c = COLS[k]; const si = sort.findIndex((s) => s.key === k); const s = sort[si];
                      const st = stickyStart(k);
                      return (
                        <th key={k} scope="col" aria-sort={s ? (s.dir === 'asc' ? 'ascending' : 'descending') : 'none'}
                          draggable onDragStart={(e) => { if (resizing.current) { e.preventDefault(); return; } e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', k); setDrag({ key: k, over: null }); }}
                          onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (drag.over !== k) setDrag({ ...drag, over: k }); }}
                          onDrop={(e) => { e.preventDefault(); if (drag) dropCol(drag.key, k); setDrag(null); }} onDragEnd={() => setDrag(null)}
                          className={cn('group/th sticky top-0 border-b bg-surface-2 p-0 text-xs font-medium text-fg-2', st !== undefined ? 'z-30' : 'z-20', k === frozen[1] ? 'border-e border-line-strong' : 'border-line', drag?.over === k && drag.key !== k && 'shadow-[inset_0_-2px_0_var(--accent)]', drag?.key === k && 'opacity-50')}
                          style={st !== undefined ? { insetInlineStart: st } : undefined}>
                          <div className="flex h-full items-center">
                            <button type="button" onClick={(e) => clickSort(k, e.shiftKey)} className={cn('flex h-9 min-w-0 flex-1 items-center gap-1 ps-[var(--cell-px)] text-start hover:text-fg', c.align === 'end' && 'flex-row-reverse pe-1 ps-1', s && 'text-fg')}
                              title={t('کلیک: مرتب‌سازی · Shift+کلیک: چند ستون · کشیدن: جابه‌جایی', 'Click: sort · Shift+click: multi-sort · Drag: reorder', 'Clic : trier · Maj+clic : tri multiple · Glisser : déplacer')}>
                              <GripVertical className="size-3 shrink-0 cursor-grab text-fg-3 opacity-0 group-hover/th:opacity-100" aria-hidden />
                              <span className="truncate">{c.label}</span>
                              {EDITABLE.includes(k) && <Pencil className="size-2.5 shrink-0 text-fg-3" aria-label={t('قابل ویرایش', 'editable', 'modifiable')} />}
                              {s && <span className="inline-flex shrink-0 items-center text-accent-text">{s.dir === 'asc' ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />}{sort.length > 1 && <span className="num text-[9px]">{f.num(si + 1)}</span>}</span>}
                            </button>
                            <ColumnMenu label={c.label} canGroup={!!c.group} first={ci === 0} last={ci === cols.length - 1} locked={k === 'no'}
                              onSort={(d) => setSort([{ key: k, dir: d }])} onAddSort={() => clickSort(k, true)} onMove={(d) => moveCol(k, d)}
                              onHide={() => setHidden((h) => new Set(h).add(k))} onGroup={() => { if (c.group) { setGroup(c.group); setCollapsed(new Set()); } }}
                              onFilter={() => { const fk = (k === 'invoiced' ? 'received' : k) as FieldKey; if (fk in FIELDS) { setAddField(fk); setAddOpen(true); } }} canFilter={(k === 'invoiced' ? false : true)} />
                            <span onPointerDown={(e) => startResize(k, e)} onDoubleClick={() => setWidths((w) => ({ ...w, [k]: DEFAULT_W[k] }))}
                              className="relative h-full w-2 shrink-0 cursor-col-resize after:absolute after:inset-y-2 after:start-[3px] after:w-px after:bg-line-strong hover:after:w-0.5 hover:after:bg-accent" role="separator" aria-orientation="vertical" aria-label={t(`تغییر عرض ${c.label}`, `Resize ${c.label}`, `Redimensionner ${c.label}`)} />
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody>
                  {v.before > 0 && <tr style={{ height: v.before }} aria-hidden><td colSpan={cols.length + 1} /></tr>}
                  {items.slice(v.start, v.end).map((it, i) => {
                    const r = v.start + i;
                    if (it.t === 'g') {
                      const open = !collapsed.has(it.key);
                      const fcs = gridFocused && focus.r === r;
                      return (
                        <tr key={`g-${it.key}`} className="h-[var(--row-h)]">
                          <td colSpan={cols.length + 1} className={cn('h-[var(--row-h)] bg-surface-2 p-0 shadow-[inset_0_-1px_0_var(--line)]', fcs && 'outline-2 -outline-offset-2 outline-accent')} data-cell={`${r}-0`}>
                            <button type="button" onClick={() => { toggleGroup(it.key); setFocus({ r, c: 0 }); }} aria-expanded={open}
                              className="sticky flex h-[var(--row-h)] max-w-[calc(100vw-80px)] items-center gap-2 px-3 text-start" style={{ insetInlineStart: 0 }}>
                              {open ? <ChevronDown className="size-3.5 text-fg-2" /> : <ChevronRight className="size-3.5 text-fg-2 rtl:-scale-x-100" />}
                              {groupLabel(it.key)}
                              <span className="num rounded bg-surface px-1.5 text-[11px] text-fg-2">{f.num(it.count)}</span>
                              <span className="ms-2 flex items-center gap-2 text-xs text-fg-2">{moneyList(it.totals).map((m, j) => <span key={j} className="flex items-center gap-2">{j > 0 && <span className="text-fg-3">·</span>}{m}</span>)}</span>
                              <span className="num ms-2 hidden text-xs text-fg-3 lg:inline">{t(`میانگین دریافت ${f.pct(it.rec)}`, `avg. received ${f.pct(it.rec)}`, `reçu moyen ${f.pct(it.rec)}`)}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    }
                    const p = it.p; const selected = sel.has(p.id); const peek = p.id === peekId;
                    const bg = selected ? 'bg-accent-soft' : peek ? 'bg-surface-2' : 'bg-surface group-hover:bg-surface-2';
                    return (
                      <tr key={p.id} className="group h-[var(--row-h)]" aria-selected={selected}>
                        <td className={cn('sticky z-10 h-[var(--row-h)] px-3', bg, peek ? 'shadow-[inset_0_-1px_0_var(--line),inset_0_0_0_1px_var(--accent)]' : 'shadow-[inset_0_-1px_0_var(--line)]')} style={{ insetInlineStart: 0 }}>
                          <Checkbox checked={selected} onClick={(e) => { e.preventDefault(); toggleSel(p.id, e.shiftKey); }} aria-label={t(`انتخاب ${p.no}`, `Select ${p.no}`, `Sélectionner ${p.no}`)} />
                        </td>
                        {cols.map((k, c) => {
                          const st = stickyStart(k);
                          const fcs = gridFocused && focus.r === r && focus.c === c;
                          const ed = editing && editing.id === p.id && editing.key === k;
                          return (
                            <td key={k} data-cell={`${r}-${c}`} role="gridcell" aria-selected={fcs || undefined}
                              onMouseDown={(e) => { if ((e.target as HTMLElement).closest('button,input,select')) return; if (e.shiftKey) { if (!anchor) setAnchor(focus); } else setAnchor(null); setFocus({ r, c }); scroller.current?.focus({ preventScroll: true }); }}
                              onDoubleClick={() => startEdit(p, k)}
                              className={cn('h-[var(--row-h)] overflow-hidden whitespace-nowrap shadow-[inset_0_-1px_0_var(--line)]', ed ? 'p-0' : 'px-[var(--cell-px)]', inRange(r, c) ? 'bg-info-soft' : bg, c === 0 || c === 1 ? 'sticky z-10' : '',
                                k === frozen[1] && 'border-e border-line-strong', COLS[k].align === 'end' && 'text-end', fcs && 'outline-2 -outline-offset-2 outline-accent', EDITABLE.includes(k) && 'cursor-text')}
                              style={st !== undefined ? { insetInlineStart: st } : undefined}>
                              {ed ? <CellEditor k={k} value={editing.value} onChange={(val) => setEditing({ ...editing, value: val })} onCommit={commit} onCancel={cancel} />
                                : <div className={cn('flex min-w-0 items-center', COLS[k].align === 'end' && 'justify-end')}>{COLS[k].cell(p)}</div>}
                            </td>
                          );
                        })}
                      </tr>
                    );
                  })}
                  {v.after > 0 && <tr style={{ height: v.after }} aria-hidden><td colSpan={cols.length + 1} /></tr>}
                </tbody>
              </table>
              {!items.length && (
                <div className="flex flex-col items-center gap-2 py-16 text-center text-sm text-fg-2">
                  <Search className="size-5" />{t('هیچ سفارشی با این فیلترها پیدا نشد.', 'No order matches these filters.', 'Aucune commande ne correspond à ces filtres.')}
                  <Button size="sm" variant="secondary" onClick={() => { setFilters([]); setQ(''); }}>{t('پاک کردن فیلترها', 'Clear filters', 'Effacer les filtres')}</Button>
                </div>
              )}
            </div>

            {/* bulk-action bar */}
            {sel.size > 0 && (
              <div className="absolute inset-x-0 bottom-3 z-40 flex justify-center px-3" role="region" aria-label={t('اقدام گروهی', 'Bulk actions', 'Actions groupées')}>
                <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-line bg-surface p-1.5 ps-3 shadow-float">
                  <span className="num text-sm font-medium">{t(`${f.num(sel.size)} انتخاب`, `${f.num(sel.size)} selected`, `${f.num(sel.size)} sélectionnées`)}</span>
                  <span className="hidden items-center gap-1.5 text-xs text-fg-2 sm:flex">· {moneyList(totalsOf(selectedRows))}</span>
                  <span className="mx-1 h-5 w-px bg-line" />
                  <Button size="sm" variant="primary" onClick={bulkApprove} disabled={!selectedRows.some((p) => p.status === 'pending')}><Check className="size-3.5" />{t('تأیید', 'Approve', 'Approuver')}<span className="num opacity-80">{f.num(selectedRows.filter((p) => p.status === 'pending').length)}</span></Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild><Button size="sm" variant="secondary"><UserCog className="size-3.5" />{t('تغییر خریدار', 'Change buyer', 'Changer d’acheteur')}</Button></DropdownMenuTrigger>
                    <DropdownMenuContent align="center" side="top">{PEOPLE.map((x) => <DropdownMenuItem key={x.id} onSelect={() => bulkBuyer(x.id)}><Av id={x.id} size={18} />{x.name}</DropdownMenuItem>)}</DropdownMenuContent>
                  </DropdownMenu>
                  <Button size="sm" variant="secondary" onClick={() => exportCsv(selectedRows)}><Download className="size-3.5" />{t('خروجی CSV', 'Export CSV', 'Exporter CSV')}</Button>
                  <Tooltip content={t('کپی به‌صورت TSV', 'Copy as TSV', 'Copier en TSV')} shortcut="⌘C"><Button size="icon-sm" variant="ghost" onClick={copy} aria-label={t('کپی', 'Copy', 'Copier')}><Copy className="size-3.5" /></Button></Tooltip>
                  <Button size="icon-sm" variant="ghost" onClick={() => setSel(new Set())} aria-label={t('لغو انتخاب', 'Clear selection', 'Désélectionner')}><X className="size-4" /></Button>
                </div>
              </div>
            )}
            {toast && <div role="status" className="absolute bottom-20 start-1/2 z-50 -translate-x-1/2 rounded-lg bg-fg px-3 py-2 text-xs font-medium text-canvas shadow-float rtl:translate-x-1/2">{toast}</div>}
          </div>

          {/* footer */}
          <footer className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1 border-t border-line bg-surface-2 px-3 py-1.5 text-xs text-fg-2">
            <span className="num"><span className="font-medium text-fg">{f.num(ordered.length)}</span> {t(`از ${f.num(rows.length)} سفارش`, `of ${f.num(rows.length)} orders`, `sur ${f.num(rows.length)} commandes`)}</span>
            <span className="flex flex-wrap items-center gap-2">{t('جمع:', 'Total:', 'Total :')} {moneyList(filteredTotals).map((m, j) => <span key={j} className="flex items-center gap-2 font-medium text-fg">{j > 0 && <span className="font-normal text-fg-3">·</span>}{m}</span>)}</span>
            <span className="hidden text-fg-3 md:inline">{t('ترکیب ارزها جمع زده نمی‌شود', 'currencies are not added together', 'les devises ne sont pas additionnées')}</span>
            <span className="flex-1" />
            <Tooltip content={t('فقط سطرهای دیده‌شده ساخته می‌شوند؛ صفحه‌بندی ۵۰ سطری برای دستگاه‌های کند جایگزین است.', 'Only visible rows are rendered; pages of 50 rows are the alternative for slow devices.', 'Seules les lignes visibles sont rendues ; la pagination par 50 est l’alternative pour appareils lents.')}>
              <span className="inline-flex items-center gap-1"><Info className="size-3.5" /><span className="num">{t(`پیمایش مجازی: ${f.num(renderedRows)} سطر در صفحه`, `Virtual scroll: ${f.num(renderedRows)} rows in the page`, `Défilement virtuel : ${f.num(renderedRows)} lignes rendues`)}</span></span>
            </Tooltip>
            <span className="hidden items-center gap-1 lg:inline-flex"><ArrowLeftRight className="size-3.5" />{t('پیکان‌ها، Enter ویرایش، Esc لغو، Space انتخاب، ⌘C کپی', 'Arrows move, Enter edits, Esc cancels, Space selects, ⌘C copies', 'Flèches, Entrée modifie, Échap annule, Espace sélectionne, ⌘C copie')}</span>
          </footer>
        </div>

        {/* side peek */}
        {peekPo && (
          <aside className="fixed inset-0 z-40 flex flex-col border-s border-line bg-surface shadow-float md:static md:z-auto md:w-[min(600px,48vw)] md:shrink-0 md:shadow-none" aria-label={peekPo.no}>
            <RecordPanel po={peekPo} index={peekIdx} total={ordered.length} onStep={stepPeek} onClose={() => setPeekId(null)}
              onChange={(id, d) => patch([id], () => d)} onLayout={(l) => { if (l === 'full') go('record', peekPo.id); }} />
          </aside>
        )}
      </div>
    </Shell>
  );
}

/* ---------------------------------------------------------------- pieces */

function CellEditor({ k, value, onChange, onCommit, onCancel }: { k: ColKey; value: string; onChange: (v: string) => void; onCommit: () => void; onCancel: () => void }) {
  const { L, t } = useL();
  const keys = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); onCommit(); }
    if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
  };
  const cls = 'h-[var(--row-h)] w-full border-0 bg-surface px-[var(--cell-px)] text-[13px] outline-2 -outline-offset-2 outline-accent';
  if (k === 'needDate') return <input autoFocus type="date" value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={keys} onBlur={onCommit} className={cn(cls, 'ltr')} aria-label={t('تاریخ نیاز', 'Need date', 'Date de besoin')} />;
  if (k === 'priority') return <select autoFocus value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={keys} onBlur={onCommit} className={cls} aria-label={t('اولویت', 'Priority', 'Priorité')}>{PRIORITIES.map((p: Priority) => <option key={p} value={p}>{L(PRIORITY[p].label)}</option>)}</select>;
  return <select autoFocus value={value} onChange={(e) => onChange(e.target.value)} onKeyDown={keys} onBlur={onCommit} className={cls} aria-label={t('خریدار', 'Buyer', 'Acheteur')}>{PEOPLE.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>;
}

function ColumnMenu({ label, canGroup, canFilter, first, last, locked, onSort, onAddSort, onMove, onHide, onGroup, onFilter }: {
  label: string; canGroup: boolean; canFilter: boolean; first: boolean; last: boolean; locked: boolean;
  onSort: (d: 'asc' | 'desc') => void; onAddSort: () => void; onMove: (d: -1 | 1) => void; onHide: () => void; onGroup: () => void; onFilter: () => void;
}) {
  const { t } = useL();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" className="flex size-6 shrink-0 items-center justify-center rounded text-fg-3 opacity-0 hover:bg-surface-3 hover:text-fg focus-visible:opacity-100 group-hover/th:opacity-100 data-[state=open]:opacity-100" aria-label={t(`گزینه‌های ستون ${label}`, `${label} column options`, `Options de la colonne ${label}`)}>
          <ChevronDown className="size-3.5" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={() => onSort('asc')}><ArrowUp className="size-4" />{t('مرتب‌سازی صعودی', 'Sort ascending', 'Tri croissant')}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => onSort('desc')}><ArrowDown className="size-4" />{t('مرتب‌سازی نزولی', 'Sort descending', 'Tri décroissant')}</DropdownMenuItem>
        <DropdownMenuItem onSelect={onAddSort} shortcut="⇧"><ArrowDownUp className="size-4" />{t('افزودن به مرتب‌سازی', 'Add to sort', 'Ajouter au tri')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        {canFilter && <DropdownMenuItem onSelect={onFilter}><Filter className="size-4" />{t('فیلتر بر این ستون', 'Filter by this column', 'Filtrer sur cette colonne')}</DropdownMenuItem>}
        {canGroup && <DropdownMenuItem onSelect={onGroup}><Layers className="size-4" />{t('گروه‌بندی بر این ستون', 'Group by this column', 'Grouper sur cette colonne')}</DropdownMenuItem>}
        <DropdownMenuItem disabled={first} onSelect={() => onMove(-1)}><ChevronRight className="size-4 ltr:-scale-x-100" />{t('جابه‌جایی به قبل', 'Move earlier', 'Déplacer avant')}</DropdownMenuItem>
        <DropdownMenuItem disabled={last} onSelect={() => onMove(1)}><ChevronRight className="size-4 rtl:-scale-x-100" />{t('جابه‌جایی به بعد', 'Move later', 'Déplacer après')}</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={locked} onSelect={onHide}><EyeOff className="size-4" />{t('پنهان کردن ستون', 'Hide column', 'Masquer la colonne')}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type FieldsT = Record<FieldKey, { label: string; kind: 'enum' | 'number' | 'date' | 'text'; options?: { v: string; l: string }[] }>;

function FilterChip({ rule, fields, ops, onChange, onRemove }: { rule: FilterRule; fields: FieldsT; ops: Record<Op, string>; onChange: (r: FilterRule) => void; onRemove: () => void }) {
  const { t } = useL();
  const fmt = useFmt();
  const [open, setOpen] = useState(false);
  const fd = fields[rule.field];
  const vals = fd.kind === 'enum' ? rule.values.map((x) => fd.options?.find((o) => o.v === x)?.l ?? x) : fd.kind === 'date' ? rule.values.map((x) => fmt.date(x)) : fd.kind === 'number' ? rule.values.map((x) => fmt.num(Number(x))) : rule.values;
  const shown = vals.length > 2 ? `${vals.slice(0, 2).join(t('، ', ', ', ', '))} +${fmt.num(vals.length - 2)}` : vals.join(t('، ', ', ', ', '));
  return (
    <span className="inline-flex h-7 items-center overflow-hidden rounded-md border border-line bg-surface-2 text-xs">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className="flex h-full max-w-[320px] items-center gap-1 px-2 hover:bg-surface-3">
            <span className="text-fg-2">{fd.label}</span><span className="text-fg-3">{ops[rule.op]}</span><span className="truncate font-medium text-fg">{shown || '…'}</span>
          </button>
        </PopoverTrigger>
        <PopoverContent className="w-80"><FilterEditor fields={fields} ops={ops} initial={rule} onApply={(r) => { onChange({ ...r, id: rule.id }); setOpen(false); }} onCancel={() => setOpen(false)} onRemove={() => { onRemove(); setOpen(false); }} /></PopoverContent>
      </Popover>
      <button type="button" onClick={onRemove} className="flex h-full items-center border-s border-line px-1.5 text-fg-3 hover:bg-surface-3 hover:text-fg" aria-label={t('حذف فیلتر', 'Remove filter', 'Retirer le filtre')}><X className="size-3" /></button>
    </span>
  );
}

function FilterEditor({ fields, ops, initial, onApply, onCancel, onRemove }: { fields: FieldsT; ops: Record<Op, string>; initial: FilterRule; onApply: (r: FilterRule) => void; onCancel: () => void; onRemove?: () => void }) {
  const { t } = useL();
  const [r, setR] = useState<FilterRule>(initial);
  const [q, setQ] = useState('');
  const fd = fields[r.field];
  const opsFor = (k: FieldsT[FieldKey]['kind']): Op[] => (k === 'enum' ? ['any', 'none'] : k === 'number' ? ['gt', 'lt'] : k === 'date' ? ['after', 'before'] : ['contains', 'starts']);
  const setField = (fk: FieldKey) => setR({ ...r, field: fk, op: opsFor(fields[fk].kind)[0]!, values: [] });
  const sel = 'h-8 w-full rounded-md border border-line bg-surface px-2 text-sm';
  return (
    <div className="flex flex-col gap-2 p-3">
      <div className="text-xs font-medium text-fg-2">{t('شرط فیلتر', 'Filter condition', 'Condition de filtre')}</div>
      <select value={r.field} onChange={(e) => setField(e.target.value as FieldKey)} className={sel} aria-label={t('فیلد', 'Field', 'Champ')}>
        {(Object.keys(fields) as FieldKey[]).map((k) => <option key={k} value={k}>{fields[k].label}</option>)}
      </select>
      <select value={r.op} onChange={(e) => setR({ ...r, op: e.target.value as Op })} className={sel} aria-label={t('عملگر', 'Operator', 'Opérateur')}>
        {opsFor(fd.kind).map((o) => <option key={o} value={o}>{ops[o]}</option>)}
      </select>
      {fd.kind === 'enum' ? (
        <div className="rounded-md border border-line">
          {(fd.options?.length ?? 0) > 8 && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('جست‌وجو…', 'Search…', 'Rechercher…')} className="h-7 w-full border-b border-line bg-transparent px-2 text-xs outline-none" />}
          <div className="thin-scroll max-h-52 overflow-y-auto p-1">
            {fd.options!.filter((o) => !q || o.l.toLowerCase().includes(q.toLowerCase())).map((o) => {
              const on = r.values.includes(o.v);
              return (
                <label key={o.v} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-sm hover:bg-surface-2">
                  <Checkbox checked={on} onCheckedChange={(c) => setR({ ...r, values: c ? [...r.values, o.v] : r.values.filter((x) => x !== o.v) })} />
                  <span className="truncate">{o.l}</span>
                </label>
              );
            })}
          </div>
          <p className="border-t border-line px-2 py-1 text-[10px] text-fg-3">{t('چند مقدار = «یا»؛ فیلترهای مختلف = «و»', 'Several values = OR; different filters = AND', 'Plusieurs valeurs = OU ; filtres distincts = ET')}</p>
        </div>
      ) : (
        <input autoFocus type={fd.kind === 'number' ? 'number' : fd.kind === 'date' ? 'date' : 'text'} value={r.values[0] ?? ''} onChange={(e) => setR({ ...r, values: [e.target.value] })}
          onKeyDown={(e) => { if (e.key === 'Enter') onApply(r); }} className={cn(sel, (fd.kind !== 'text') && 'ltr')} aria-label={t('مقدار', 'Value', 'Valeur')} placeholder={fd.kind === 'number' ? '0' : ''} />
      )}
      <div className="mt-1 flex items-center gap-2">
        {onRemove && <Button size="sm" variant="danger" onClick={onRemove}><Trash2 className="size-3.5" />{t('حذف', 'Remove', 'Retirer')}</Button>}
        <span className="flex-1" />
        <Button size="sm" variant="ghost" onClick={onCancel}>{t('انصراف', 'Cancel', 'Annuler')}</Button>
        <Button size="sm" variant="primary" disabled={!r.values.length || r.values[0] === ''} onClick={() => onApply(r)}>{t('اعمال', 'Apply', 'Appliquer')}</Button>
      </div>
    </div>
  );
}

function SaveViewButton({ canUpdate, onSave }: { canUpdate: boolean; onSave: (name: string, shared: boolean, update: boolean) => void }) {
  const { t } = useL();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [scope, setScope] = useState<'personal' | 'shared'>('personal');
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setName(''); }}>
      <PopoverTrigger asChild><Button size="xs" variant="secondary" className="mb-1.5 shrink-0"><Save className="size-3" />{t('ذخیره‌ی نما', 'Save view', 'Enregistrer la vue')}</Button></PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        <div className="flex flex-col gap-2.5">
          <div className="text-sm font-semibold">{t('ذخیره‌ی نمای فعلی', 'Save the current view', 'Enregistrer la vue actuelle')}</div>
          <p className="text-xs text-fg-2">{t('فیلترها، مرتب‌سازی و گروه‌بندی ذخیره می‌شوند.', 'Filters, sort and grouping are saved.', 'Filtres, tri et regroupement sont enregistrés.')}</p>
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('نام نما', 'View name', 'Nom de la vue')} className="h-8 rounded-md border border-line bg-surface px-2 text-sm outline-none focus:border-line-strong" />
          <Seg label={t('دسترسی', 'Visibility', 'Visibilité')} value={scope} onChange={setScope} items={[{ v: 'personal', l: t('فقط من', 'Only me', 'Moi seul'), icon: <Lock /> }, { v: 'shared', l: t('برای همه', 'Everyone', 'Tout le monde'), icon: <Users /> }]} />
          {scope === 'shared' && <p className="rounded-md bg-info-soft px-2 py-1.5 text-[11px] text-info">{t('نماهای مشترک را همه‌ی کسانی که به سفارش‌ها دسترسی دارند می‌بینند؛ داده‌ها همچنان طبق دسترسی هر نفر نشان داده می‌شود.', 'Shared views are visible to everyone with access to orders; each person still sees only data they are allowed to see.', 'Les vues partagées sont visibles de tous ; chacun ne voit que ses données autorisées.')}</p>}
          <div className="flex justify-end gap-2">
            {canUpdate && <Button size="sm" variant="ghost" onClick={() => { onSave('', false, true); setOpen(false); }}>{t('به‌روزرسانی نمای فعلی', 'Update current view', 'Mettre à jour la vue')}</Button>}
            <Button size="sm" variant="primary" disabled={!name.trim()} onClick={() => { onSave(name.trim(), scope === 'shared', false); setOpen(false); }}>{t('ذخیره', 'Save', 'Enregistrer')}</Button>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}
