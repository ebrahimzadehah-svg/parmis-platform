import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createColumnHelper, flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type ColumnOrderState, type RowSelectionState, type SortingState, type VisibilityState, type Row,
} from '@tanstack/react-table';
import {
  ArrowDown, ArrowUp, ArrowUpDown, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Download, Ellipsis, FileSpreadsheet,
  FileText, Funnel, Group, Maximize2, Plus, Rows3, Search, SlidersHorizontal, UserRound, X, Paperclip, CircleCheck, Clock, Undo2, Bookmark,
} from 'lucide-react';
import { FINANCE_DOCS, type DocStatus, type DocType, type FinanceDoc } from '@/data/finance';
import { PEOPLE, PROJECTS, ME, type PersonId } from '@/data/core';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@/lib/cn';
import { daysBetween } from '@/lib/format';
import { Avatar, Badge, Code, Input, Kbd, Separator } from '@/components/ui/primitives';
import { Button } from '@/components/ui/button';
import { Checkbox, Segmented, Select, Switch } from '@/components/ui/controls';
import {
  Dialog, DialogContent, DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger,
  SheetContent, Tooltip,
} from '@/components/ui/overlays';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { DocStatusBadge, DocStatusIcon } from './meta';
import { ProjectDot } from '@/components/shell/common';
import { useShell } from '@/components/shell/context';

/* Finance data table (TanStack Table v8, headless) with: density, column resizing, visibility, sorting,
   filter builder, grouping with group totals, saved views, sticky header + first columns, row selection with
   bulk actions, pagination, side detail panel (and full page), export menu, totals row. Every option uses
   the same engine; option-specific chrome is chosen by `variant`. */

export type FinanceVariant = 'A' | 'B' | 'C';
type FField = 'status' | 'type' | 'project' | 'currency' | 'amount' | 'counterparty' | 'approver' | 'due' | 'date';
type FOp = 'is' | 'isNot' | 'contains' | 'gt' | 'lt' | 'before' | 'after';
export interface FilterRule { id: string; field: FField; op: FOp; value: string }
type GroupKey = 'none' | 'status' | 'project' | 'type';
export type CView = 'list' | 'board' | 'spreadsheet' | 'gantt' | 'calendar';

interface SavedView { id: string; name?: string; builtIn?: 'all' | 'mine' | 'overdue' | 'month' | 'drafts'; filters: FilterRule[]; group: GroupKey }

const FIELD_OPS: Record<FField, FOp[]> = {
  status: ['is', 'isNot'], type: ['is', 'isNot'], project: ['is', 'isNot'], currency: ['is'], amount: ['gt', 'lt'],
  counterparty: ['contains'], approver: ['is', 'isNot'], due: ['before', 'after'], date: ['before', 'after'],
};
const STATUSES: DocStatus[] = ['draft', 'pending', 'returned', 'approved', 'posted', 'paid', 'rejected'];
const TYPES: DocType[] = ['payment', 'receipt', 'journal', 'sales-invoice', 'purchase-invoice'];
const APPROVERS: PersonId[] = ['sara', 'ali', 'reza', 'omid', 'neda'];
const DATE_PRESETS = { today: '2026-11-26', monthStart: '2026-10-23', in7: '2026-12-03', in30: '2026-12-26' } as const;
const TODAY_ISO = '2026-11-26';

const BUILT_IN: SavedView[] = [
  { id: 'all', builtIn: 'all', filters: [], group: 'none' },
  { id: 'mine', builtIn: 'mine', filters: [{ id: 'm1', field: 'approver', op: 'is', value: ME }, { id: 'm2', field: 'status', op: 'is', value: 'pending' }], group: 'none' },
  { id: 'overdue', builtIn: 'overdue', filters: [{ id: 'o1', field: 'due', op: 'before', value: 'today' }, { id: 'o2', field: 'status', op: 'isNot', value: 'paid' }, { id: 'o3', field: 'status', op: 'isNot', value: 'posted' }], group: 'project' },
  { id: 'month', builtIn: 'month', filters: [{ id: 'mo1', field: 'date', op: 'after', value: 'monthStart' }], group: 'type' },
  { id: 'drafts', builtIn: 'drafts', filters: [{ id: 'd1', field: 'status', op: 'is', value: 'draft' }], group: 'none' },
];

function isOverdue(d: FinanceDoc) {
  return d.due < TODAY_ISO && !['paid', 'posted', 'rejected'].includes(d.status);
}

function applyRules(rows: FinanceDoc[], rules: FilterRule[], q: string, lang: 'fa' | 'en'): FinanceDoc[] {
  const needle = q.trim().toLowerCase();
  return rows.filter((r) => {
    if (needle && !`${r.number} ${r.counterparty[lang]} ${r.description[lang]} ${r.account.code}`.toLowerCase().includes(needle)) return false;
    return rules.every((f) => {
      const date = (v: string) => (v in DATE_PRESETS ? DATE_PRESETS[v as keyof typeof DATE_PRESETS] : v);
      switch (f.field) {
        case 'status': return f.op === 'is' ? r.status === f.value : r.status !== f.value;
        case 'type': return f.op === 'is' ? r.type === f.value : r.type !== f.value;
        case 'project': { const v = r.projectId ?? 'none'; return f.op === 'is' ? v === f.value : v !== f.value; }
        case 'currency': return r.currency === f.value;
        case 'approver': return f.op === 'is' ? r.approver === f.value : r.approver !== f.value;
        case 'counterparty': return `${r.counterparty.fa} ${r.counterparty.en}`.toLowerCase().includes(f.value.toLowerCase());
        case 'amount': { const n = Number(f.value.replace(/[^\d.]/g, '')); if (!n) return true; return f.op === 'gt' ? r.amount > n : r.amount < n; }
        case 'due': return f.op === 'before' ? r.due < date(f.value) : r.due > date(f.value);
        case 'date': return f.op === 'before' ? r.date < date(f.value) : r.date >= date(f.value);
      }
    });
  });
}

function useFinanceLabels() {
  const { t, l, fmt } = useT();
  const projName = (id: string | null) => (id ? l(PROJECTS.find((p) => p.id === id)!.short) : t.finance.noProjectRow);
  const valueLabel = (f: FilterRule): string => {
    switch (f.field) {
      case 'status': return t.status[f.value as DocStatus];
      case 'type': return t.docTypes[f.value as DocType];
      case 'project': return f.value === 'none' ? t.finance.noProjectRow : projName(f.value);
      case 'approver': return l(PEOPLE[f.value as PersonId].name);
      case 'due': case 'date': return f.value in DATE_PRESETS ? t.finance.presets[f.value as keyof typeof DATE_PRESETS] : fmt.date(f.value);
      case 'amount': return f.value ? fmt.num(Number(f.value)) : '…';
      default: return f.value || '…';
    }
  };
  const valueOptions = (field: FField): Array<{ value: string; label: string }> | null => {
    switch (field) {
      case 'status': return STATUSES.map((s) => ({ value: s, label: t.status[s] }));
      case 'type': return TYPES.map((s) => ({ value: s, label: t.docTypes[s] }));
      case 'project': return [...PROJECTS.map((p) => ({ value: p.id, label: l(p.short) })), { value: 'none', label: t.finance.noProjectRow }];
      case 'currency': return [{ value: 'IRR', label: fmt.cur('IRR') }, { value: 'EUR', label: fmt.cur('EUR') }];
      case 'approver': return APPROVERS.map((p) => ({ value: p, label: l(PEOPLE[p].name) }));
      case 'due': case 'date': return (Object.keys(DATE_PRESETS) as Array<keyof typeof DATE_PRESETS>).map((k) => ({ value: k, label: t.finance.presets[k] }));
      default: return null;
    }
  };
  return { projName, valueLabel, valueOptions };
}

/* ---------------------------------------------------------------- filter builder */

function FilterBuilder({ rules, setRules, trigger }: { rules: FilterRule[]; setRules: (r: FilterRule[]) => void; trigger: ReactNode }) {
  const { t } = useT();
  const { valueOptions } = useFinanceLabels();
  const fields = Object.keys(FIELD_OPS) as FField[];
  const update = (id: string, patch: Partial<FilterRule>) =>
    setRules(rules.map((r) => {
      if (r.id !== id) return r;
      const next = { ...r, ...patch };
      if (patch.field) { next.op = FIELD_OPS[patch.field][0]; next.value = valueOptions(patch.field)?.[0].value ?? ''; }
      return next;
    }));
  const add = () => setRules([...rules, { id: `f${Date.now()}`, field: 'status', op: 'is', value: 'pending' }]);
  return (
    <Popover>
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent className="w-[520px] max-w-[calc(100vw-24px)] p-2">
        <div className="flex flex-col gap-1.5">
          {rules.length === 0 && <p className="px-1 py-1 text-sm text-fg-2">{t.finance.addFilter}…</p>}
          {rules.map((r, i) => {
            const opts = valueOptions(r.field);
            return (
              <div key={r.id} className="flex items-center gap-1.5">
                <span className="w-10 shrink-0 text-end text-xs text-fg-2">{i === 0 ? t.finance.where : t.finance.and}</span>
                <Select size="sm" ariaLabel={t.finance.field} value={r.field} onValueChange={(v) => update(r.id, { field: v as FField })}
                  options={fields.map((f) => ({ value: f, label: t.finance.fieldNames[f] }))} className="w-32" />
                <Select size="sm" ariaLabel={t.finance.operator} value={r.op} onValueChange={(v) => update(r.id, { op: v as FOp })}
                  options={FIELD_OPS[r.field].map((o) => ({ value: o, label: t.finance.ops[o] }))} className="w-28" />
                {opts ? (
                  <Select size="sm" ariaLabel={t.finance.value} value={r.value} onValueChange={(v) => update(r.id, { value: v })} options={opts} className="min-w-0 flex-1" />
                ) : (
                  <input
                    aria-label={t.finance.value}
                    value={r.value}
                    onChange={(e) => update(r.id, { value: e.target.value })}
                    dir={r.field === 'amount' ? 'ltr' : undefined}
                    placeholder={r.field === 'amount' ? '10000000000' : ''}
                    className="h-6 min-w-0 flex-1 rounded-md border border-line-input bg-surface px-1.5 text-xs outline-none focus-visible:border-focus"
                  />
                )}
                <Button variant="ghost" size="icon-xs" aria-label={t.common.remove} onClick={() => setRules(rules.filter((x) => x.id !== r.id))}><X className="size-3.5" /></Button>
              </div>
            );
          })}
        </div>
        <Separator className="my-2" />
        <div className="flex items-center">
          <Button variant="ghost" size="sm" onClick={add}><Plus className="size-3.5" />{t.finance.addFilter}</Button>
          {rules.length > 0 && <Button variant="ghost" size="sm" className="ms-auto" onClick={() => setRules([])}>{t.finance.clearFilters}</Button>}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function FilterChips({ rules, setRules, variant }: { rules: FilterRule[]; setRules: (r: FilterRule[]) => void; variant: FinanceVariant }) {
  const { t } = useT();
  const { valueLabel } = useFinanceLabels();
  if (!rules.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {rules.map((r) => (
        <span key={r.id} className={cn('inline-flex h-6 items-center overflow-hidden border border-line bg-surface text-xs', variant === 'B' ? 'rounded-sm' : 'rounded-md')}>
          <span className="px-1.5 text-fg-2">{t.finance.fieldNames[r.field]}</span>
          <span className="border-x border-line px-1.5 text-fg-2">{t.finance.ops[r.op]}</span>
          <span className="px-1.5 font-medium text-fg">{valueLabel(r)}</span>
          <button type="button" aria-label={t.common.remove} onClick={() => setRules(rules.filter((x) => x.id !== r.id))} className="flex h-full items-center border-s border-line px-1 text-fg-2 hover:bg-surface-2 hover:text-fg">
            <X className="size-3" />
          </button>
        </span>
      ))}
      <FilterBuilder rules={rules} setRules={setRules} trigger={<Button variant="ghost" size="xs"><Plus className="size-3" />{t.finance.addFilter}</Button>} />
    </div>
  );
}

/* ---------------------------------------------------------------- the workbench */

export function FinanceWorkbench({
  variant, cView = 'spreadsheet', headerSlot, onOpenFull,
}: {
  variant: FinanceVariant;
  cView?: CView;
  /** rendered above the toolbar (page title area), receives the views control */
  headerSlot?: (views: ReactNode, actions: ReactNode) => ReactNode;
  onOpenFull?: (doc: FinanceDoc) => void;
}) {
  const { t, l, fmt, lang } = useT();
  const prefs = usePrefs();
  const { toast } = useShell();
  const { projName } = useFinanceLabels();

  const [custom, setCustom] = useState<SavedView[]>(() => {
    try { return JSON.parse(localStorage.getItem('pax-ui-preview:fin-views') ?? '[]') as SavedView[]; } catch { return []; }
  });
  const views = [...BUILT_IN, ...custom];
  const [viewId, setViewId] = useState('all');
  const [rules, setRules] = useState<FilterRule[]>([]);
  const [group, setGroup] = useState<GroupKey>(variant === 'B' ? 'status' : 'none');
  const [q, setQ] = useState('');
  const [sorting, setSorting] = useState<SortingState>([{ id: 'date', desc: true }]);
  const [visibility, setVisibility] = useState<VisibilityState>({ description: false, createdBy: false, account: variant !== 'B' });
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [openId, setOpenId] = useState<string | null>(null);
  const [focus, setFocus] = useState(0);
  const [saveOpen, setSaveOpen] = useState(false);
  const [viewName, setViewName] = useState('');
  const [showTotals, setShowTotals] = useState(true);

  const selectView = (v: SavedView) => { setViewId(v.id); setRules(v.filters.map((f) => ({ ...f }))); setGroup(v.group === 'none' && variant === 'B' ? 'status' : v.group); setSelection({}); };
  const current = views.find((v) => v.id === viewId)!;
  const dirty = JSON.stringify(current.filters.map(({ field, op, value }) => [field, op, value])) !== JSON.stringify(rules.map(({ field, op, value }) => [field, op, value]));
  const viewLabel = (v: SavedView) => (v.builtIn ? t.finance.views[v.builtIn] : v.name ?? '');
  const viewCount = (v: SavedView) => applyRules(FINANCE_DOCS, v.filters, '', lang).length;

  const data = useMemo(() => applyRules(FINANCE_DOCS, rules, q, lang), [rules, q, lang]);

  const columns = useMemo<ColumnDef<FinanceDoc, any>[]>(() => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const ch = createColumnHelper<FinanceDoc>();
    const c = t.finance.col;
    return [
      ch.display({
        id: 'select', size: 36, enableResizing: false, enableHiding: false,
        header: ({ table }) => (
          <Checkbox aria-label={t.finance.selectAll} checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false}
            onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)} />
        ),
        cell: ({ row }) => <Checkbox aria-label={t.finance.selectRow} checked={row.getIsSelected()} onClick={(e) => e.stopPropagation()} onCheckedChange={(v) => row.toggleSelected(!!v)} />,
      }),
      ch.accessor('status', {
        id: 'status', header: variant === 'B' ? () => <span className="sr-only">{c.status}</span> : c.status, size: variant === 'B' ? 40 : 128, enableResizing: variant !== 'B',
        cell: ({ getValue }) => (variant === 'B' ? <Tooltip content={t.status[getValue() as DocStatus]}><span className="inline-flex"><DocStatusIcon status={getValue()} /><span className="sr-only">{t.status[getValue() as DocStatus]}</span></span></Tooltip> : <DocStatusBadge status={getValue()} t={t} />),
      }),
      ch.accessor('number', { id: 'number', header: c.number, size: 134, cell: ({ getValue }) => <Code mono={variant === 'B'} className={cn('font-medium', variant === 'B' ? 'text-fg-2' : 'text-fg')}>{getValue()}</Code> }),
      ch.accessor('date', { id: 'date', header: c.date, size: 100, cell: ({ getValue }) => <span className="num text-fg-2">{fmt.date(getValue())}</span> }),
      ch.accessor('type', { id: 'type', header: c.type, size: 124, cell: ({ getValue }) => <span className="truncate text-fg">{t.docTypes[getValue() as DocType]}</span> }),
      ch.accessor((r) => r.counterparty[lang], { id: 'counterparty', header: c.counterparty, size: 196, cell: ({ getValue }) => <span className="truncate font-medium text-fg">{getValue()}</span> }),
      ch.accessor((r) => r.projectId ?? '', {
        id: 'project', header: c.project, size: 140,
        cell: ({ row }) => {
          const p = PROJECTS.find((x) => x.id === row.original.projectId);
          return p ? <span className="flex min-w-0 items-center gap-1.5"><ProjectDot colour={p.colour} /><span className="truncate">{l(p.short)}</span></span> : <span className="text-fg-2">{t.finance.noProjectRow}</span>;
        },
      }),
      ch.accessor((r) => r.account.code, {
        id: 'account', header: c.account, size: 184,
        cell: ({ row }) => <span className="flex min-w-0 items-center gap-1.5"><Code className="text-fg-2">{row.original.account.code}</Code><span className="truncate">{l(row.original.account.name)}</span></span>,
      }),
      ch.accessor('amount', {
        id: 'amount', header: c.amount, size: 172,
        sortingFn: (a, b) => toIrr(a.original) - toIrr(b.original),
        cell: ({ row }) => (
          <span className="flex items-baseline justify-end gap-1">
            <span className="num font-medium text-fg">{fmt.money(row.original.amount, row.original.currency)}</span>
            <span className="w-7 text-start text-2xs text-fg-2">{fmt.cur(row.original.currency)}</span>
          </span>
        ),
      }),
      ch.accessor('approver', {
        id: 'approver', header: c.approver, size: 140,
        cell: ({ getValue }) => <span className="flex min-w-0 items-center gap-1.5"><Avatar name={l(PEOPLE[getValue() as PersonId].name)} seed={getValue()} size={18} /><span className="truncate text-fg-2">{l(PEOPLE[getValue() as PersonId].name)}</span></span>,
      }),
      ch.accessor('due', {
        id: 'due', header: c.due, size: 110,
        cell: ({ row }) => {
          const od = isOverdue(row.original);
          return od ? (
            <Tooltip content={t.finance.overdueBy(fmt.num(daysBetween(row.original.due, TODAY_ISO)))}>
              <span className="num inline-flex items-center gap-1 font-medium text-danger"><Clock className="size-3" />{fmt.date(row.original.due)}</span>
            </Tooltip>
          ) : <span className="num text-fg-2">{fmt.date(row.original.due)}</span>;
        },
      }),
      ch.accessor((r) => r.description[lang], { id: 'description', header: c.description, size: 230, cell: ({ getValue }) => <span className="truncate text-fg-2">{getValue()}</span> }),
      ch.accessor('createdBy', { id: 'createdBy', header: c.createdBy, size: 130, cell: ({ getValue }) => <span className="truncate text-fg-2">{l(PEOPLE[getValue() as PersonId].name)}</span> }),
    ];
  }, [t, l, fmt, lang, variant]);

  const defaultOrder: ColumnOrderState = variant === 'B'
    ? ['select', 'status', 'number', 'counterparty', 'type', 'project', 'account', 'amount', 'approver', 'due', 'date', 'description', 'createdBy']
    : ['select', 'number', 'status', 'date', 'type', 'counterparty', 'project', 'amount', 'account', 'approver', 'due', 'description', 'createdBy'];

  const table = useReactTable({
    data,
    columns,
    getRowId: (r) => r.id,
    state: { sorting, columnVisibility: visibility, rowSelection: selection, columnOrder: defaultOrder },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    onRowSelectionChange: setSelection,
    enableRowSelection: true,
    columnResizeMode: 'onChange',
    columnResizeDirection: prefs.dir,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 25 } },
    autoResetPageIndex: true,
  });

  useEffect(() => { table.setPageIndex(0); }, [rules, q, group]); // eslint-disable-line react-hooks/exhaustive-deps

  const pageRows = table.getRowModel().rows;
  const allRows = table.getPrePaginationRowModel().rows;
  const selectedRows = table.getSelectedRowModel().rows;
  const openDoc = FINANCE_DOCS.find((d) => d.id === openId) ?? null;

  const groupKey = (d: FinanceDoc) => (group === 'status' ? d.status : group === 'project' ? d.projectId ?? 'none' : group === 'type' ? d.type : '');
  const groupLabel = (k: string): ReactNode => {
    if (group === 'status') return <DocStatusBadge status={k as DocStatus} t={t} variant={variant === 'B' ? 'plain' : 'soft'} />;
    if (group === 'project') return k === 'none' ? t.finance.noProjectRow : projName(k);
    if (group === 'type') return t.docTypes[k as DocType];
    return '';
  };
  const groupTotals = useMemo(() => {
    const m = new Map<string, { n: number; irr: number; eur: number }>();
    allRows.forEach((r) => {
      const k = groupKey(r.original);
      const g = m.get(k) ?? { n: 0, irr: 0, eur: 0 };
      g.n++;
      if (r.original.currency === 'IRR') g.irr += r.original.amount; else g.eur += r.original.amount;
      m.set(k, g);
    });
    return m;
  }, [allRows, group]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = useMemo(() => ({
    irr: allRows.filter((r) => r.original.currency === 'IRR').reduce((s, r) => s + r.original.amount, 0),
    eur: allRows.filter((r) => r.original.currency === 'EUR').reduce((s, r) => s + r.original.amount, 0),
  }), [allRows]);

  // rows for rendering, with group headers when grouped (stable order of groups within the page)
  type Item = { kind: 'group'; key: string } | { kind: 'row'; row: Row<FinanceDoc>; index: number };
  const items: Item[] = useMemo(() => {
    if (group === 'none') return pageRows.map((row, index) => ({ kind: 'row' as const, row, index }));
    const order = group === 'status' ? STATUSES : group === 'type' ? TYPES : [...PROJECTS.map((p) => p.id), 'none'];
    const out: Item[] = [];
    let index = 0;
    (order as string[]).forEach((k) => {
      const rows = pageRows.filter((r) => groupKey(r.original) === k);
      if (!rows.length) return;
      out.push({ kind: 'group', key: k });
      rows.forEach((row) => out.push({ kind: 'row', row, index: index++ }));
    });
    return out;
  }, [pageRows, group]); // eslint-disable-line react-hooks/exhaustive-deps
  const flatRows = items.filter((i): i is Extract<Item, { kind: 'row' }> => i.kind === 'row');
  const [collapsedGroups, setCollapsedGroups] = useState<string[]>([]);

  const onKey = (e: React.KeyboardEvent) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' || tag === 'BUTTON' && e.key === 'Enter') return;
    if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setFocus((f) => Math.min(flatRows.length - 1, f + 1)); }
    else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setFocus((f) => Math.max(0, f - 1)); }
    else if (e.key === 'x') { flatRows[focus]?.row.toggleSelected(); }
    else if (e.key === 'Enter') { const r = flatRows[focus]; if (r) setOpenId(r.row.original.id); }
    else if (e.key === 'Escape') { setSelection({}); }
  };

  const exportCsv = () => {
    const rows = (selectedRows.length ? selectedRows : allRows).map((r) => r.original);
    const head = ['number', 'date', 'type', 'counterparty', 'project', 'account', 'amount', 'currency', 'status', 'approver', 'due'];
    const body = rows.map((r) => [r.number, r.date, r.type, r.counterparty[lang], r.projectId ?? '', r.account.code, r.amount, r.currency, r.status, r.approver, r.due].map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const blob = new Blob(['﻿' + [head.join(','), ...body].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'pax-finance-documents.csv';
    a.click();
    URL.revokeObjectURL(a.href);
  };

  /* ------------------------------------------------ controls */

  const exportMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={variant === 'B' ? 'ghost' : 'secondary'} size="sm"><Download className="size-3.5" />{t.common.export}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{t.finance.exportAs}</DropdownMenuLabel>
        <DropdownMenuItem onSelect={exportCsv}><FileText />{t.finance.exportCsv}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => toast(t.finance.exported('Excel'))}><FileSpreadsheet />{t.finance.exportXlsx}</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => toast(t.finance.exported('PDF'))}><FileText />{t.finance.exportPdf}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const sortCols = ['date', 'number', 'amount', 'due', 'counterparty', 'status'];
  const sortMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm"><ArrowUpDown className="size-3.5" />{t.common.sort}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{t.finance.sortBy}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={sorting[0]?.id ?? 'date'} onValueChange={(v) => setSorting([{ id: v, desc: sorting[0]?.desc ?? true }])}>
          {sortCols.map((id) => <DropdownMenuRadioItem key={id} value={id}>{t.finance.col[id as keyof typeof t.finance.col]}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={sorting[0]?.desc ? 'desc' : 'asc'} onValueChange={(v) => setSorting([{ id: sorting[0]?.id ?? 'date', desc: v === 'desc' }])}>
          <DropdownMenuRadioItem value="asc">{t.finance.asc}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="desc">{t.finance.desc}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const groupOptions: Array<{ v: GroupKey; label: string }> = [
    { v: 'none', label: t.finance.groupNone }, { v: 'status', label: t.finance.col.status }, { v: 'project', label: t.finance.col.project }, { v: 'type', label: t.finance.col.type },
  ];
  const groupMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className={cn(group !== 'none' && 'text-fg')}><Group className="size-3.5" />{t.common.group}{group !== 'none' && <span className="text-fg-2">· {groupOptions.find((g) => g.v === group)!.label}</span>}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{t.finance.groupBy}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={group} onValueChange={(v) => setGroup(v as GroupKey)}>
          {groupOptions.map((g) => <DropdownMenuRadioItem key={g.v} value={g.v}>{g.label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const hideable = table.getAllLeafColumns().filter((c) => c.getCanHide());
  const columnsMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm"><Columns3 className="size-3.5" />{t.finance.columns}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>{t.finance.columns}</DropdownMenuLabel>
        {hideable.map((c) => (
          <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(v) => c.toggleVisibility(!!v)} onSelect={(e) => e.preventDefault()}>
            {t.finance.col[c.id as keyof typeof t.finance.col]}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const densityToggle = (
    <Segmented
      ariaLabel={t.finance.density}
      value={prefs.density}
      onChange={(v) => prefs.set({ density: v })}
      options={[{ value: 'compact', label: t.shell.compact, icon: <Rows3 /> }, { value: 'comfortable', label: t.shell.comfortable }]}
    />
  );

  /** Plane/Linear style "Display" popover: grouping, ordering, density, properties */
  const displayPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={variant === 'C' ? 'secondary' : 'ghost'} size="sm"><SlidersHorizontal className="size-3.5" />{t.common.display}<ChevronDown className="size-3 text-fg-2" /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-3">
        <div className="flex flex-col gap-3 text-sm">
          <div className="flex items-center justify-between gap-2"><span className="text-fg-2">{t.finance.groupBy}</span>
            <Select size="sm" ariaLabel={t.finance.groupBy} value={group} onValueChange={(v) => setGroup(v as GroupKey)} options={groupOptions.map((g) => ({ value: g.v, label: g.label }))} className="w-36" />
          </div>
          <div className="flex items-center justify-between gap-2"><span className="text-fg-2">{t.finance.sortBy}</span>
            <div className="flex items-center gap-1">
              <Select size="sm" ariaLabel={t.finance.sortBy} value={sorting[0]?.id ?? 'date'} onValueChange={(v) => setSorting([{ id: v, desc: sorting[0]?.desc ?? true }])}
                options={sortCols.map((id) => ({ value: id, label: t.finance.col[id as keyof typeof t.finance.col] }))} className="w-28" />
              <Button variant="secondary" size="icon-xs" aria-label={sorting[0]?.desc ? t.finance.desc : t.finance.asc} onClick={() => setSorting([{ id: sorting[0]?.id ?? 'date', desc: !sorting[0]?.desc }])}>
                {sorting[0]?.desc ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />}
              </Button>
            </div>
          </div>
          <div className="flex items-center justify-between gap-2"><span className="text-fg-2">{t.finance.density}</span>{densityToggle}</div>
          <label className="flex items-center justify-between gap-2"><span className="text-fg-2">{t.finance.showTotals}</span><Switch checked={showTotals} onCheckedChange={setShowTotals} /></label>
          <Separator />
          <div>
            <p className="mb-2 text-xs font-medium text-fg-2">{t.finance.displayProps}</p>
            <div className="flex flex-wrap gap-1">
              {hideable.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.getIsVisible()} onClick={() => c.toggleVisibility()}
                  className={cn('h-6 rounded-sm border px-1.5 text-xs outline-none focus-visible:outline-2 focus-visible:outline-focus',
                    c.getIsVisible() ? 'border-accent-soft-strong bg-accent-soft text-accent-text' : 'border-line bg-surface text-fg-2 hover:text-fg')}>
                  {t.finance.col[c.id as keyof typeof t.finance.col]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );

  const filterButton = (
    <FilterBuilder rules={rules} setRules={setRules} trigger={
      <Button variant={rules.length ? 'subtle' : 'ghost'} size="sm"><Funnel className="size-3.5" />{t.common.filter}{rules.length > 0 && <span className="num rounded-sm bg-accent px-1 text-2xs text-on-accent">{fmt.num(rules.length)}</span>}</Button>
    } />
  );

  const search = (
    <Input icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={t.finance.searchRows} aria-label={t.common.search} className="w-56" />
  );

  const saveViewBtn = (
    <Button variant="ghost" size="sm" onClick={() => { setViewName(''); setSaveOpen(true); }} disabled={!dirty && viewId !== 'all'}>
      <Bookmark className="size-3.5" />{t.finance.saveView}
    </Button>
  );

  const viewsTabs = (
    <div role="tablist" aria-label={t.nav.views} className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
      {views.map((v) => (
        <button key={v.id} role="tab" aria-selected={viewId === v.id} type="button" onClick={() => selectView(v)}
          className={cn('inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-sm outline-none focus-visible:outline-2 focus-visible:outline-focus',
            viewId === v.id ? 'bg-surface-3 font-medium text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg')}>
          {viewLabel(v)}
          <span className="num text-xs text-fg-2">{fmt.num(viewCount(v))}</span>
        </button>
      ))}
      <Tooltip content={t.finance.saveAs}>
        <Button variant="ghost" size="icon-sm" aria-label={t.finance.saveAs} onClick={() => { setViewName(''); setSaveOpen(true); }}><Plus className="size-3.5" /></Button>
      </Tooltip>
      {dirty && <Badge tone="info" className="ms-1">{t.roles.unsaved}</Badge>}
    </div>
  );

  const viewsDropdown = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="text-fg"><Bookmark className="size-3.5" />{viewLabel(current)}{dirty && '*'}<ChevronDown className="size-3 text-fg-2" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>{t.nav.views}</DropdownMenuLabel>
        {views.map((v, i) => (
          <DropdownMenuItem key={v.id} onSelect={() => selectView(v)} shortcut={i < 9 ? <Kbd>{i + 1}</Kbd> : undefined}>
            {viewId === v.id ? <Check className="text-accent-text!" /> : <span className="size-4" />}
            {viewLabel(v)}
            <span className="num text-xs text-fg-2">{fmt.num(viewCount(v))}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => { setViewName(''); setSaveOpen(true); }}><Plus />{t.finance.saveAs}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  /* ------------------------------------------------ table rendering */

  const visibleCols = table.getVisibleLeafColumns();
  const stickyStart = (id: string): number | undefined => (id === 'select' ? 0 : id === (variant === 'B' ? 'status' : 'number') ? 36 : undefined);
  const isEnd = (id: string) => id === 'amount';
  const tableEl = (
    <div className={cn('relative min-h-0 flex-1 overflow-auto scroll-thin', variant === 'C' ? 'border-y border-line' : '')} tabIndex={0} onKeyDown={onKey} aria-label={t.finance.title} role="region">
      <table className="border-separate border-spacing-0" style={{ width: table.getTotalSize(), minWidth: '100%', tableLayout: 'fixed', fontSize: 'var(--fs-table)' }}>
        <colgroup>{visibleCols.map((c) => <col key={c.id} style={{ width: c.getSize() }} />)}</colgroup>
        <thead className="sticky top-0 z-20">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((h) => {
                const sorted = h.column.getIsSorted();
                const st = stickyStart(h.column.id);
                return (
                  <th key={h.id} scope="col"
                    aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : undefined}
                    className={cn('group/th relative h-8 border-b border-line bg-surface px-cell text-xs font-medium text-fg-2',
                      variant === 'A' && 'bg-canvas', variant === 'C' && 'border-e bg-surface-2 last:border-e-0',
                      isEnd(h.column.id) ? 'text-end' : 'text-start', st !== undefined && 'sticky z-10')}
                    style={st !== undefined ? { insetInlineStart: st } : undefined}>
                    {h.isPlaceholder ? null : h.column.getCanSort() ? (
                      <button type="button" onClick={h.column.getToggleSortingHandler()} className={cn('inline-flex max-w-full items-center gap-1 rounded-sm outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-focus', isEnd(h.column.id) && 'flex-row-reverse')}>
                        <span className="truncate">{flexRender(h.column.columnDef.header, h.getContext())}</span>
                        {sorted === 'asc' ? <ArrowUp className="size-3" /> : sorted === 'desc' ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-0 group-hover/th:opacity-60" />}
                      </button>
                    ) : flexRender(h.column.columnDef.header, h.getContext())}
                    {h.column.getCanResize() && (
                      <span role="separator" aria-orientation="vertical" aria-label={t.finance.resize}
                        onMouseDown={h.getResizeHandler()} onTouchStart={h.getResizeHandler()} onDoubleClick={() => h.column.resetSize()}
                        className={cn('absolute inset-y-0 end-0 z-10 w-1.5 cursor-col-resize touch-none select-none', h.column.getIsResizing() ? 'bg-focus' : 'hover:bg-line-strong')} />
                    )}
                  </th>
                );
              })}
            </tr>
          ))}
        </thead>
        <tbody>
          {items.length === 0 && (
            <tr><td colSpan={visibleCols.length} className="px-4 py-12 text-center text-sm text-fg-2">{t.finance.noRows}</td></tr>
          )}
          {items.map((it) => {
            if (it.kind === 'group') {
              const g = groupTotals.get(it.key)!;
              const closed = collapsedGroups.includes(it.key);
              return (
                <tr key={`g-${it.key}`}>
                  <td colSpan={visibleCols.length} className={cn('sticky top-8 z-[5] h-8 border-b border-line px-0', variant === 'B' ? 'bg-surface-2' : 'bg-surface-2/80 backdrop-blur-sm')}>
                    <div className="sticky start-0 flex w-fit max-w-full items-center gap-2 px-cell">
                      <button type="button" aria-expanded={!closed} aria-label={closed ? t.common.expand : t.common.collapse}
                        onClick={() => setCollapsedGroups((c) => (closed ? c.filter((x) => x !== it.key) : [...c, it.key]))}
                        className="rounded-sm p-0.5 text-fg-2 hover:bg-surface-3 hover:text-fg">
                        <ChevronDown className={cn('size-3.5 transition-transform', closed && '-rotate-90 rtl:rotate-90')} />
                      </button>
                      <span className="text-sm font-medium">{groupLabel(it.key)}</span>
                      <span className="num text-xs text-fg-2">{t.finance.groupTotal(fmt.num(g.n))}</span>
                      <span className="num text-xs text-fg-2">· {fmt.num(g.irr)} {fmt.cur('IRR')}{g.eur > 0 && ` · ${fmt.money(g.eur, 'EUR')} ${fmt.cur('EUR')}`}</span>
                    </div>
                  </td>
                </tr>
              );
            }
            const { row, index } = it;
            if (group !== 'none' && collapsedGroups.includes(groupKey(row.original))) return null;
            const selected = row.getIsSelected();
            const focused = index === focus;
            const open = openId === row.original.id;
            return (
              <tr key={row.id} onClick={() => { setFocus(index); setOpenId(row.original.id); }} aria-selected={selected}
                className={cn('group/row h-row cursor-default', selected ? 'bg-accent-soft' : open ? 'bg-surface-2' : 'hover:bg-surface-2')}>
                {row.getVisibleCells().map((cell) => {
                  const st = stickyStart(cell.column.id);
                  return (
                    <td key={cell.id}
                      className={cn('overflow-hidden whitespace-nowrap border-b border-line px-cell',
                        variant === 'C' && 'border-e last:border-e-0',
                        isEnd(cell.column.id) && 'text-end',
                        st !== undefined && 'sticky z-[4]',
                        st !== undefined && (selected ? 'bg-accent-soft' : open ? 'bg-surface-2' : 'bg-surface group-hover/row:bg-surface-2'),
                        focused && cell.column.id === 'select' && 'shadow-[inset_2px_0_0_var(--focus)] rtl:shadow-[inset_-2px_0_0_var(--focus)]')}
                      style={st !== undefined ? { insetInlineStart: st } : undefined}>
                      <div className={cn('flex min-w-0 items-center', isEnd(cell.column.id) && 'justify-end')}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {showTotals && items.length > 0 && (
          <tfoot className="sticky bottom-0 z-20">
            <tr className="h-row">
              {visibleCols.map((c) => (
                <td key={c.id} className={cn('border-t border-line bg-surface-2 px-cell text-xs font-medium', isEnd(c.id) && 'text-end', stickyStart(c.id) !== undefined && 'sticky z-10')}
                  style={stickyStart(c.id) !== undefined ? { insetInlineStart: stickyStart(c.id) } : undefined}>
                  {c.id === 'number' && <span className="whitespace-nowrap text-fg">{t.finance.totals} <span className="num font-normal text-fg-2">· {t.common.records(fmt.num(allRows.length))}</span></span>}
                  {c.id === 'amount' && (
                    <div className="flex flex-col items-end leading-tight">
                      <span className="num text-fg">{fmt.num(totals.irr)} <span className="text-2xs text-fg-2">{fmt.cur('IRR')}</span></span>
                      {totals.eur > 0 && <span className="num text-fg-2">{fmt.money(totals.eur, 'EUR')} <span className="text-2xs">{fmt.cur('EUR')}</span></span>}
                    </div>
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );

  const pagination = (
    <div className="flex h-10 shrink-0 items-center gap-2 border-t border-line px-3 text-xs text-fg-2">
      {variant === 'B' ? <span className="hidden items-center gap-1 md:flex"><Kbd>J</Kbd><Kbd>K</Kbd><Kbd>X</Kbd><Kbd>↵</Kbd>{t.finance.keyboardHint}</span> : <span>{t.common.records(fmt.num(allRows.length))}</span>}
      <span className="ms-auto">{t.finance.rowsPerPage}</span>
      <Select size="sm" ariaLabel={t.finance.rowsPerPage} value={String(table.getState().pagination.pageSize)} onValueChange={(v) => table.setPageSize(Number(v))}
        options={[10, 25, 50].map((n) => ({ value: String(n), label: fmt.num(n) }))} />
      <span className="num">{t.finance.page(fmt.num(table.getState().pagination.pageIndex + 1), fmt.num(Math.max(1, table.getPageCount())))}</span>
      <Button variant="ghost" size="icon-xs" aria-label={t.finance.prev} disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft className="size-3.5 flip-rtl" /></Button>
      <Button variant="ghost" size="icon-xs" aria-label={t.finance.next} disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight className="size-3.5 flip-rtl" /></Button>
    </div>
  );

  const bulkBar = selectedRows.length > 0 && (
    <div role="toolbar" aria-label={t.common.selected(fmt.num(selectedRows.length))}
      className="absolute bottom-12 start-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-lg border border-line bg-surface p-1 shadow-float animate-in rtl:translate-x-1/2">
      <span className="num px-2 text-sm font-medium">{t.common.selected(fmt.num(selectedRows.length))}</span>
      <Separator orientation="vertical" className="h-5" />
      <Button size="sm" variant="primary" onClick={() => { toast(t.finance.approvedToast(fmt.num(selectedRows.length))); setSelection({}); }}><CircleCheck className="size-3.5" />{t.finance.bulkApprove}</Button>
      <Button size="sm" variant="ghost" onClick={exportCsv}><Download className="size-3.5" />{t.finance.bulkExport}</Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button size="sm" variant="ghost"><UserRound className="size-3.5" />{t.finance.bulkAssign}<ChevronDown className="size-3" /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="center" side="top">
          {APPROVERS.map((p) => (
            <DropdownMenuItem key={p} onSelect={() => { toast(t.finance.assigned(l(PEOPLE[p].name))); setSelection({}); }}>
              <Avatar name={l(PEOPLE[p].name)} seed={p} size={18} />{l(PEOPLE[p].name)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <Separator orientation="vertical" className="h-5" />
      <Tooltip content={t.finance.clearSelection} shortcut="Esc">
        <Button size="icon-sm" variant="ghost" aria-label={t.finance.clearSelection} onClick={() => setSelection({})}><X className="size-3.5" /></Button>
      </Tooltip>
    </div>
  );

  const newBtn = <Button variant="primary" size="sm"><Plus className="size-3.5" />{t.finance.newDocument}</Button>;

  /* ------------------------------------------------ alt views (option C) */

  const altView = variant === 'C' && cView !== 'spreadsheet' && cView !== 'list' ? (
    cView === 'board' ? <BoardView rows={allRows.map((r) => r.original)} onOpen={setOpenId} />
      : cView === 'calendar' ? <CalendarView rows={allRows.map((r) => r.original)} onOpen={setOpenId} />
        : <GanttView rows={allRows.map((r) => r.original)} onOpen={setOpenId} />
  ) : null;

  /* ------------------------------------------------ layout per variant */

  const toolbar =
    variant === 'A' ? (
      <div className="flex flex-col gap-2 px-5 pb-2">
        <div className="flex items-center gap-1 border-b border-line pb-2">
          {viewsTabs}
        </div>
        <div className="flex flex-wrap items-center gap-1">
          {filterButton}{sortMenu}{groupMenu}{displayPopover}
          <Separator orientation="vertical" className="mx-1 h-5" />
          {saveViewBtn}
          <div className="ms-auto flex items-center gap-1.5">{densityToggle}{columnsMenu}{search}</div>
        </div>
        <FilterChips rules={rules} setRules={setRules} variant={variant} />
      </div>
    ) : variant === 'B' ? (
      <div className="flex flex-col gap-1.5 border-b border-line px-4 py-1.5">
        <div className="flex items-center gap-1">
          {viewsDropdown}
          <Separator orientation="vertical" className="mx-1 h-4" />
          {filterButton}
          <div className="min-w-0 flex-1"><FilterChips rules={rules} setRules={setRules} variant={variant} /></div>
          {search}{displayPopover}{exportMenu}
        </div>
      </div>
    ) : (
      <div className="flex flex-col gap-2 px-4 pb-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterButton}{search}
          <div className="ms-auto flex items-center gap-1.5">{saveViewBtn}{displayPopover}{exportMenu}</div>
        </div>
        <FilterChips rules={rules} setRules={setRules} variant={variant} />
      </div>
    );

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {headerSlot?.(variant === 'C' ? viewsDropdown : variant === 'A' ? null : null, <>{variant === 'A' && exportMenu}{newBtn}</>)}
      {toolbar}
      <div className={cn('relative flex min-h-0 flex-1 flex-col', variant === 'A' && 'mx-5 mb-3 overflow-hidden rounded-lg border border-line bg-surface')}>
        {altView ?? tableEl}
        {!altView && pagination}
        {bulkBar}
      </div>

      <DialogPrimitive.Root open={!!openDoc} onOpenChange={(o) => !o && setOpenId(null)} modal={variant !== 'A'}>
        {openDoc && (
          <SheetContent title={openDoc.number} width={variant === 'B' ? 520 : 560} modal={variant !== 'A'}>
            <VoucherDetail doc={openDoc} onClose={() => setOpenId(null)} onFull={onOpenFull ? () => { onOpenFull(openDoc); setOpenId(null); } : undefined} />
          </SheetContent>
        )}
      </DialogPrimitive.Root>

      <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
        <DialogContent title={t.finance.saveAs} closeLabel={t.common.close} className="w-[min(420px,calc(100vw-32px))]">
          <form className="flex flex-col gap-3 p-4" onSubmit={(e) => {
            e.preventDefault();
            if (!viewName.trim()) return;
            const v: SavedView = { id: `v${Date.now()}`, name: viewName.trim(), filters: rules, group };
            const next = [...custom, v];
            setCustom(next);
            localStorage.setItem('pax-ui-preview:fin-views', JSON.stringify(next));
            setViewId(v.id);
            setSaveOpen(false);
            toast(t.finance.viewSaved);
          }}>
            <label className="flex flex-col gap-1 text-sm"><span className="text-fg-2">{t.finance.viewName}</span>
              <Input autoFocus value={viewName} onChange={(e) => setViewName(e.target.value)} />
            </label>
            <div className="flex flex-wrap gap-1 text-xs text-fg-2"><FilterChipsStatic rules={rules} /></div>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setSaveOpen(false)}>{t.common.cancel}</Button>
              <Button variant="primary" type="submit">{t.common.save}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function toIrr(d: FinanceDoc) {
  return d.currency === 'EUR' ? d.amount * 620_000 : d.amount;
}

function FilterChipsStatic({ rules }: { rules: FilterRule[] }) {
  const { t } = useT();
  const { valueLabel } = useFinanceLabels();
  return <>{rules.map((r) => <span key={r.id} className="rounded-sm bg-surface-2 px-1.5 py-0.5">{t.finance.fieldNames[r.field]} {t.finance.ops[r.op]} {valueLabel(r)}</span>)}</>;
}

/* ---------------------------------------------------------------- voucher detail (sheet / full page) */

export function VoucherDetail({ doc, onClose, onFull, page }: { doc: FinanceDoc; onClose?: () => void; onFull?: () => void; page?: boolean }) {
  const { t, l, fmt } = useT();
  const { toast } = useShell();
  const p = PROJECTS.find((x) => x.id === doc.projectId);
  const fields: Array<[string, ReactNode]> = [
    [t.finance.col.type, t.docTypes[doc.type]],
    [t.finance.col.date, <span className="num">{fmt.date(doc.date)}</span>],
    [t.finance.col.counterparty, l(doc.counterparty)],
    [t.finance.col.project, p ? <span className="flex items-center gap-1.5"><ProjectDot colour={p.colour} />{l(p.name)}</span> : t.finance.noProjectRow],
    [t.finance.col.account, <span><Code className="text-fg-2">{doc.account.code}</Code> {l(doc.account.name)}</span>],
    [t.finance.col.due, <span className={cn('num', isOverdue(doc) && 'font-medium text-danger')}>{fmt.date(doc.due)}</span>],
    [t.finance.col.createdBy, l(PEOPLE[doc.createdBy].name)],
    [t.finance.col.approver, <span className="flex items-center gap-1.5"><Avatar name={l(PEOPLE[doc.approver].name)} seed={doc.approver} size={18} />{l(PEOPLE[doc.approver].name)}</span>],
  ];
  const counterAccount = doc.type === 'receipt' || doc.type === 'sales-invoice' ? { code: '1310', name: { fa: 'حساب‌های دریافتنی تجاری', en: 'Trade receivables' } } : { code: '1110', name: { fa: 'موجودی نقد و بانک', en: 'Cash and bank' } };
  const steps: Array<{ who: PersonId; label: string; state: 'done' | 'current' | 'upcoming' }> = [
    { who: doc.createdBy, label: t.status.draft, state: 'done' },
    { who: doc.approver, label: t.common.approve, state: doc.status === 'pending' ? 'current' : doc.status === 'draft' ? 'upcoming' : 'done' },
    { who: 'sara', label: t.status.posted, state: doc.status === 'posted' || doc.status === 'paid' ? 'done' : 'upcoming' },
  ];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className={cn('flex shrink-0 items-center gap-2 border-b border-line px-4', page ? 'h-12' : 'h-11')}>
        <Code className="text-sm font-semibold">{doc.number}</Code>
        <DocStatusBadge status={doc.status} t={t} />
        <div className="ms-auto flex items-center gap-1">
          {doc.status === 'pending' && (
            <>
              <Button size="sm" variant="secondary" onClick={() => toast(t.record.simulated)}><Undo2 className="size-3.5" />{t.common.return}</Button>
              <Button size="sm" variant="primary" onClick={() => toast(t.record.simulated)}><CircleCheck className="size-3.5" />{t.common.approve}</Button>
            </>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button size="icon-sm" variant="ghost" aria-label={t.common.more}><Ellipsis className="size-4" /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem><FileText />{t.record.exportPdf}</DropdownMenuItem>
              <DropdownMenuItem>{t.common.copyLink}</DropdownMenuItem>
              <DropdownMenuItem>{t.common.duplicate}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {onFull && <Tooltip content={t.finance.fullPage}><Button size="icon-sm" variant="ghost" aria-label={t.finance.fullPage} onClick={onFull}><Maximize2 className="size-4" /></Button></Tooltip>}
          {onClose && <Tooltip content={t.shell.closePanel} shortcut="Esc"><Button size="icon-sm" variant="ghost" aria-label={t.shell.closePanel} onClick={onClose}><X className="size-4" /></Button></Tooltip>}
        </div>
      </header>
      <div className="min-h-0 flex-1 overflow-auto scroll-thin">
        <div className={cn('flex flex-col gap-5 p-4', page && 'mx-auto max-w-4xl p-6')}>
          <div>
            <p className="text-sm text-fg-2">{l(doc.description)}</p>
            <p className="mt-1 flex items-baseline gap-1.5">
              <span className="num text-2xl font-semibold tracking-[-0.01em]">{fmt.money(doc.amount, doc.currency)}</span>
              <span className="text-sm text-fg-2">{fmt.cur(doc.currency)}</span>
            </p>
          </div>
          <dl className="grid grid-cols-[minmax(96px,auto)_1fr] gap-x-4 gap-y-2 text-sm sm:grid-cols-[minmax(96px,auto)_1fr_minmax(96px,auto)_1fr]">
            {fields.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-fg-2">{k}</dt>
                <dd className="min-w-0 truncate text-fg">{v}</dd>
              </div>
            ))}
          </dl>
          <section>
            <h3 className="mb-1.5 text-xs font-medium text-fg-2">{t.finance.voucherLines}</h3>
            <table className="w-full overflow-hidden rounded-md border border-line text-sm">
              <thead><tr className="h-8 bg-surface-2 text-xs text-fg-2"><th className="ps-3 text-start font-medium">{t.finance.col.account}</th><th className="text-end font-medium">{t.finance.debit}</th><th className="pe-3 text-end font-medium">{t.finance.credit}</th></tr></thead>
              <tbody>
                <tr className="h-row border-t border-line"><td className="ps-3"><Code className="text-fg-2">{doc.account.code}</Code> {l(doc.account.name)}</td><td className="num text-end">{fmt.money(doc.amount, doc.currency)}</td><td className="pe-3 text-end text-fg-2">—</td></tr>
                <tr className="h-row border-t border-line"><td className="ps-3"><Code className="text-fg-2">{counterAccount.code}</Code> {l(counterAccount.name)}</td><td className="text-end text-fg-2">—</td><td className="num pe-3 text-end">{fmt.money(doc.amount, doc.currency)}</td></tr>
              </tbody>
            </table>
            {doc.type === 'payment' && <p className="mt-1.5 text-xs text-fg-2">{t.finance.bankNote} · <span dir="ltr" className="num">IR•• •••• •••• 4821</span></p>}
          </section>
          <section>
            <h3 className="mb-2 text-xs font-medium text-fg-2">{t.finance.approvalPath}</h3>
            <ol className="flex flex-col gap-0">
              {steps.map((s, i) => (
                <li key={i} className="flex items-center gap-2.5 py-1 text-sm">
                  <span className={cn('flex size-5 items-center justify-center rounded-full border', s.state === 'done' ? 'border-success bg-success-soft text-success' : s.state === 'current' ? 'border-info bg-info-soft text-info' : 'border-line text-fg-3')}>
                    {s.state === 'done' ? <Check className="size-3" strokeWidth={2.5} /> : s.state === 'current' ? <Clock className="size-3" /> : <span className="size-1 rounded-full bg-current" />}
                  </span>
                  <span className="text-fg">{s.label}</span>
                  <span className="text-fg-2">· {l(PEOPLE[s.who].name)}</span>
                  <span className="ms-auto text-xs text-fg-2">{s.state === 'done' ? t.record.stepDone : s.state === 'current' ? t.record.stepCurrent : t.record.stepUpcoming}</span>
                </li>
              ))}
            </ol>
          </section>
          <section>
            <h3 className="mb-1.5 text-xs font-medium text-fg-2">{t.record.attachments}</h3>
            <div className="flex flex-wrap gap-1.5">
              {[`${doc.number}.pdf`, 'invoice-scan.pdf'].map((f) => (
                <span key={f} className="inline-flex h-7 items-center gap-1.5 rounded-md border border-line px-2 text-xs"><Paperclip className="size-3.5 text-fg-2" /><span dir="ltr">{f}</span></span>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- option C alternative views */

function BoardView({ rows, onOpen }: { rows: FinanceDoc[]; onOpen: (id: string) => void }) {
  const { t, l, fmt } = useT();
  const cols: DocStatus[] = ['draft', 'pending', 'returned', 'approved', 'posted', 'paid'];
  return (
    <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto px-4 pb-3 scroll-thin">
      {cols.map((s) => {
        const items = rows.filter((r) => r.status === s);
        return (
          <div key={s} className="flex w-64 shrink-0 flex-col rounded-md bg-surface-2/70">
            <div className="flex h-9 items-center gap-2 px-2.5">
              <DocStatusBadge status={s} t={t} variant="plain" />
              <span className="num text-xs text-fg-2">{fmt.num(items.length)}</span>
            </div>
            <div className="flex min-h-0 flex-col gap-1.5 overflow-y-auto px-1.5 pb-1.5 scroll-thin">
              {items.map((r) => (
                <button key={r.id} type="button" onClick={() => onOpen(r.id)} className="flex flex-col gap-1.5 rounded-md border border-line bg-surface p-2.5 text-start outline-none hover:border-line-strong focus-visible:outline-2 focus-visible:outline-focus">
                  <span className="flex items-center gap-1.5 text-xs text-fg-2"><Code>{r.number}</Code><span className="ms-auto num">{fmt.dateShort(r.date)}</span></span>
                  <span className="truncate text-sm font-medium text-fg">{l(r.counterparty)}</span>
                  <span className="flex items-center gap-1.5">
                    <span className="num text-sm text-fg">{fmt.moneyCompact(r.amount, r.currency)}</span>
                    <span className="ms-auto"><Avatar name={l(PEOPLE[r.approver].name)} seed={r.approver} size={18} /></span>
                  </span>
                  <span className="truncate text-xs text-fg-2">{t.docTypes[r.type]}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function CalendarView({ rows, onOpen }: { rows: FinanceDoc[]; onOpen: (id: string) => void }) {
  const { t, fmt, lang } = useT();
  const start = lang === 'fa' ? '2026-11-21' : '2026-11-23';
  const days = Array.from({ length: 35 }, (_, i) => {
    const d = new Date(`${start}T12:00:00`);
    d.setDate(d.getDate() + i);
    return d.toISOString().slice(0, 10);
  });
  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-3">
      <p className="pb-2 text-xs text-fg-2">{t.finance.calNote}</p>
      <div className="grid min-h-0 flex-1 grid-cols-7 overflow-auto rounded-md border border-line scroll-thin">
        {days.slice(0, 7).map((d) => <div key={`h${d}`} className="border-b border-line bg-surface-2 px-2 py-1 text-xs font-medium text-fg-2">{fmt.weekday(d)}</div>)}
        {days.map((d) => {
          const due = rows.filter((r) => r.due === d);
          return (
            <div key={d} className={cn('min-h-24 border-b border-e border-line p-1 [&:nth-child(7n)]:border-e-0', d === TODAY_ISO && 'bg-accent-soft/50')}>
              <div className={cn('num mb-1 px-1 text-xs', d === TODAY_ISO ? 'font-semibold text-accent-text' : 'text-fg-2')}>{fmt.day(d)}</div>
              {due.slice(0, 3).map((r) => (
                <button key={r.id} type="button" onClick={() => onOpen(r.id)} className="mb-0.5 flex w-full items-center gap-1 truncate rounded-sm bg-surface-2 px-1 py-0.5 text-start text-2xs hover:bg-surface-3">
                  <DocStatusIcon status={r.status} className="size-3" /><Code>{r.number}</Code>
                </button>
              ))}
              {due.length > 3 && <span className="px-1 text-2xs text-fg-2">{t.common.more_n(fmt.num(due.length - 3))}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function GanttView({ rows, onOpen }: { rows: FinanceDoc[]; onOpen: (id: string) => void }) {
  const { t, l, fmt } = useT();
  const from = '2026-10-01';
  const span = 90;
  const pct = (d: string) => Math.max(0, Math.min(100, (daysBetween(from, d) / span) * 100));
  const ticks = ['2026-10-15', '2026-11-15', '2026-12-15'];
  return (
    <div className="flex min-h-0 flex-1 flex-col px-4 pb-3">
      <p className="pb-2 text-xs text-fg-2">{t.finance.ganttNote}</p>
      <div className="min-h-0 flex-1 overflow-auto rounded-md border border-line scroll-thin">
        {rows.slice(0, 30).map((r) => (
          <div key={r.id} className="grid h-8 grid-cols-[240px_1fr] items-center border-b border-line text-xs last:border-0">
            <button type="button" onClick={() => onOpen(r.id)} className="flex min-w-0 items-center gap-1.5 truncate px-2 text-start hover:text-accent-text">
              <DocStatusIcon status={r.status} /><Code>{r.number}</Code><span className="truncate text-fg-2">{l(r.counterparty)}</span>
            </button>
            <div dir="ltr" className="relative h-full border-s border-line">
              {ticks.map((d) => <span key={d} className="absolute inset-y-0 w-px bg-line" style={{ left: `${pct(d)}%` }} />)}
              <span className="absolute inset-y-0 w-px bg-accent" style={{ left: `${pct(TODAY_ISO)}%` }} />
              <span className={cn('absolute top-2 h-4 rounded-sm', isOverdue(r) ? 'bg-danger/70' : 'bg-chart-1/70')} style={{ left: `${pct(r.date)}%`, width: `${Math.max(1, pct(r.due) - pct(r.date))}%` }} title={`${fmt.date(r.date)} → ${fmt.date(r.due)}`} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

