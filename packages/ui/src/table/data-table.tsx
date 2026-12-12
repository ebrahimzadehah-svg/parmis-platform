import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import {
  flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type Column, type ColumnDef, type ColumnSizingState, type Row, type RowData, type RowSelectionState, type SortingState, type VisibilityState,
} from '@tanstack/react-table';
import { useDirection } from '@radix-ui/react-direction';
import {
  ArrowDown, ArrowUp, ArrowUpDown, Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Download, Ellipsis, FileSpreadsheet,
  FileText, Funnel, Group, Plus, RotateCcw, Rows3, Search, SlidersHorizontal, TriangleAlert, X,
} from 'lucide-react';
import { cn } from '../cn';
import { useLayout, type Layout } from '../responsive';
import { Button } from '../components/button';
import { Badge, Input, Kbd, Separator, type Tone } from '../components/primitives';
import { Checkbox, Segmented, Select, Switch } from '../components/controls';
import {
  Dialog, DialogContent, DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger, Popover, PopoverContent, PopoverTrigger, Tooltip,
} from '../components/overlays';
import { BottomSheet, RecordSheet } from '../components/sheets';
import {
  applyFilters, groupRows, matchesSearch, orderCurrencies, sameRules, summarize, toCsv,
  type ColumnKind, type FilterField, type FilterRule, type Totals,
} from './logic';
import { defaultTableFormat, tableLabels, type DataTableLabels, type TableFormat, type TableLang } from './labels';
import { createStorageAdapter, type SavedView, type TablePrefs, type TableStateAdapter } from './storage';
import { FilterChips, FilterPopover, FilterRules } from './filter-builder';

/* DataTable (DESIGN.md §6.4): generic, typed list view on TanStack Table v8.
   Desktop: sticky header and first columns, resizing, sorting, filter builder, grouping with group totals, saved views,
   density, column visibility, totals row, selection with a floating bulk-action bar, pagination, export, side detail sheet.
   Tablet: same table, horizontal scroll with the first columns pinned at the inline-start.
   Mobile (< 768): rows become cards, filters/sort/group in a bottom sheet, bulk actions sticky at the bottom,
   detail as a full-screen sheet. The table shapes what is shown; it never computes business values. */

declare module '@tanstack/react-table' {
  // Declaration merging: the type parameters must match TanStack's own declaration.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** plain-text column name for menus, cards and CSV (defaults to a string `header`) */
    label?: string;
    kind?: ColumnKind;
    align?: 'start' | 'end';
    /** pinned at the inline-start while scrolling horizontally */
    sticky?: boolean;
    /** amount column: summed per currency in group headers and the totals row */
    amount?: { value: (row: TData) => number; currency?: (row: TData) => string };
    /** value written to CSV (defaults to the accessor value) */
    exportValue?: (row: TData) => unknown;
  }
}

export const SELECT_COLUMN_ID = 'select';

export interface GroupOption<T> {
  id: string;
  label: string;
  key: (row: T) => string;
  /** preferred order of group keys */
  order?: string[];
  render?: (key: string) => ReactNode;
}

export interface RowAction {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  danger?: boolean;
}

/** Mobile card: column ids for each slot. */
export interface CardConfig {
  title: string;
  subtitle?: string;
  status?: string;
  /** end of the title line, typically the amount */
  trailing?: string;
  /** 2–3 key fields shown as label · value */
  fields?: string[];
}

export interface ExportColumn<T> {
  id: string;
  header: string;
  value: (row: T) => unknown;
}

export interface BulkContext<T> {
  rows: T[];
  clear: () => void;
  exportCsv: () => void;
  layout: Layout;
}

export interface TableQuery {
  rules: FilterRule[];
  search: string;
  sorting: SortingState;
  group: string;
  pageSize: number;
}

export type DataTablePagination =
  | { mode?: 'client'; pageSizes?: number[]; initialPageSize?: number }
  | {
    /** server / cursor pagination: `data` is the current page; filtering, search and sorting are reported via onQueryChange */
    mode: 'cursor';
    pageSize: number;
    pageSizes?: number[];
    onPageSizeChange?: (n: number) => void;
    hasNextPage: boolean;
    hasPreviousPage: boolean;
    onNextPage: () => void;
    onPreviousPage: () => void;
    /** shown as "page x of y" when known */
    pageIndex?: number;
    pageCount?: number;
    totalCount?: number;
  };

export interface DataTableAppearance {
  /** bordered card around table and footer (Option A) */
  framed?: boolean;
  /** vertical cell lines (spreadsheet look) */
  gridLines?: boolean;
  headerBg?: 'canvas' | 'surface' | 'surface-2';
  viewsStyle?: 'tabs' | 'menu';
  toolbar?: 'full' | 'compact' | 'minimal' | 'none';
  /** footer start content (defaults to the record count) */
  footerHint?: ReactNode;
  squareChips?: boolean;
  /** horizontal padding class of toolbar rows and the frame */
  gutter?: string;
  /** pagination footer (default true) */
  footer?: boolean;
}

export interface DataTableProps<T> {
  data: T[];
  columns: Array<ColumnDef<T, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  /** stable id of a row (not its index) */
  getRowId: (row: T) => string;
  ariaLabel: string;
  lang?: TableLang;
  labels?: Partial<DataTableLabels>;
  format?: Partial<TableFormat>;

  filterFields?: FilterField<T>[];
  defaultRule?: Omit<FilterRule, 'id'>;
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  groupOptions?: GroupOption<T>[];

  /** built-in views; enables the views bar. Custom views are added by the user and persisted through the adapter. */
  views?: SavedView[];
  viewLabel?: (view: SavedView) => string;
  storageKey?: string;
  adapter?: TableStateAdapter | null;
  onViewSaved?: (view: SavedView) => void;
  /** map a view's group when it is applied (e.g. to force a default group) */
  viewGroup?: (view: SavedView) => string;

  initialSorting?: SortingState;
  initialVisibility?: VisibilityState;
  initialGroup?: string;
  columnOrder?: string[];
  sortableColumns?: string[];

  density?: 'compact' | 'comfortable';
  onDensityChange?: (d: 'compact' | 'comfortable') => void;

  enableSelection?: boolean;
  bulkActions?: (ctx: BulkContext<T>) => ReactNode;

  renderDetail?: (row: T, ctx: { close: () => void }) => ReactNode;
  detailTitle?: (row: T) => string;
  detailWidth?: number;
  detailModal?: boolean;
  activeRowId?: string | null;
  onActiveRowChange?: (id: string | null) => void;
  rowActions?: (row: T) => RowAction[];
  card?: CardConfig;

  totals?: boolean;
  totalsLabelColumn?: string;
  currencyOrder?: string[];

  exportFileName?: string;
  exportColumns?: ExportColumn<T>[];
  enableCsv?: boolean;
  onExport?: Partial<Record<'xlsx' | 'pdf', (rows: T[]) => void>>;

  pagination?: DataTablePagination;
  onQueryChange?: (q: TableQuery) => void;

  loading?: boolean;
  error?: ReactNode;
  onRetry?: () => void;
  emptyMessage?: ReactNode;

  appearance?: DataTableAppearance;
  /** page header slot: receives the views control (menu style) and the export menu */
  header?: (slots: { views: ReactNode; exportMenu: ReactNode; layout: Layout }) => ReactNode;
  /** alternative body (board, calendar…) over the filtered rows; return null for the table */
  renderView?: (rows: T[], open: (row: T) => void) => ReactNode | null;
  className?: string;
}

/* ---------------------------------------------------------------- helpers */

export function columnLabel<T>(c: Column<T, unknown>): string {
  const h = c.columnDef.header;
  return c.columnDef.meta?.label ?? (typeof h === 'string' ? h : c.id);
}

const isEndAligned = <T,>(c: Column<T, unknown>) => c.columnDef.meta?.align === 'end' || c.columnDef.meta?.kind === 'amount';

function downloadText(filename: string, text: string, type: string) {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}

/** End-aligned, tabular amount with its currency (DESIGN.md §1: explicit units and currency). */
export function AmountCell({ value, currency, format, strong = true }: { value: number; currency: string; format: Pick<TableFormat, 'amount' | 'currency'>; strong?: boolean }) {
  return (
    <span className="flex items-baseline justify-end gap-1">
      <span className={cn('num', strong ? 'font-medium text-fg' : 'text-fg-2')}>{format.amount(value, currency)}</span>
      <span className="w-7 text-start text-2xs text-fg-2">{format.currency(currency)}</span>
    </span>
  );
}

/** Inline status: glyph or dot + label, never colour alone. */
export function StatusCell({ label, tone, icon }: { label: string; tone: Tone; icon?: ReactNode }) {
  return <Badge tone={tone} icon={icon}>{label}</Badge>;
}

function TotalsLine({ totals, format, order, className }: { totals: Totals; format: TableFormat; order: string[]; className?: string }) {
  const cur = orderCurrencies(totals.sums, order);
  const list = cur.length ? cur : order.slice(0, 1);
  return (
    <div className={cn('flex flex-col items-end leading-tight', className)}>
      {list.map((c, i) => (
        <span key={c} className={cn('num', i === 0 ? 'text-fg' : 'text-fg-2')}>
          {format.amount(totals.sums[c] ?? 0, c)} <span className={cn('text-2xs', i === 0 && 'text-fg-2')}>{format.currency(c)}</span>
        </span>
      ))}
    </div>
  );
}

function groupSummary(totals: Totals, format: TableFormat, order: string[]): string {
  const cur = orderCurrencies(totals.sums, order);
  const list = cur.length ? cur : [];
  return list.map((c, i) => (i === 0 || totals.sums[c] ? `${format.amount(totals.sums[c], c)} ${format.currency(c)}` : '')).filter(Boolean).join(format.sep ?? ' · ');
}

/* ---------------------------------------------------------------- component */

export function DataTable<T>(props: DataTableProps<T>) {
  const {
    data, columns: userColumns, getRowId, ariaLabel, lang = 'en', filterFields = [], defaultRule, searchText, groupOptions = [],
    views: builtInViews, viewLabel, storageKey, onViewSaved, viewGroup, initialSorting = [], initialVisibility = {}, initialGroup,
    columnOrder, sortableColumns, density, onDensityChange, enableSelection = true, bulkActions, renderDetail, detailTitle,
    detailWidth = 560, detailModal = false, activeRowId, onActiveRowChange, rowActions, card, totals: totalsEnabled = true,
    totalsLabelColumn, currencyOrder = [], exportFileName = 'export.csv', exportColumns, enableCsv = true, onExport,
    pagination: pg = {}, onQueryChange, loading, error, onRetry, emptyMessage, appearance = {}, header, renderView, className,
  } = props;

  const L = useMemo(() => tableLabels(lang, props.labels), [lang, props.labels]);
  const F = useMemo<TableFormat>(() => ({ ...defaultTableFormat(lang), ...props.format }), [lang, props.format]);
  const listSep = lang === 'fa' ? '، ' : ', ';
  const layout = useLayout();
  const mobile = layout === 'mobile';
  const dir = useDirection() ?? 'ltr';
  const cursor = pg.mode === 'cursor' ? pg : null;
  const {
    framed = false, gridLines = false, headerBg = 'surface', viewsStyle = 'tabs', toolbar = 'full', footerHint, squareChips, gutter = 'px-4', footer = true,
  } = appearance;

  /* ---------- persistence */
  const adapter = useMemo(() => props.adapter ?? (storageKey ? createStorageAdapter(storageKey) : null), [props.adapter, storageKey]);
  const stored = useMemo<TablePrefs>(() => adapter?.loadPrefs() ?? {}, [adapter]);
  const [custom, setCustom] = useState<SavedView[]>(() => adapter?.loadViews() ?? []);
  const views = builtInViews ? [...builtInViews, ...custom] : null;
  const [viewId, setViewId] = useState<string>(builtInViews?.[0]?.id ?? '');
  const current = views?.find((v) => v.id === viewId) ?? null;

  /* ---------- state */
  const [rules, setRules] = useState<FilterRule[]>(() => current?.filters.map((f) => ({ ...f })) ?? []);
  const [group, setGroup] = useState<string>(() => initialGroup ?? (current ? (viewGroup ? viewGroup(current) : current.group) : 'none'));
  const [q, setQ] = useState('');
  const [sorting, setSorting] = useState<SortingState>(initialSorting);
  const [visibility, setVisibility] = useState<VisibilityState>(() => ({ ...initialVisibility, ...stored.visibility }));
  const [sizing, setSizing] = useState<ColumnSizingState>(() => stored.sizing ?? {});
  const [selection, setSelection] = useState<RowSelectionState>({});
  const [openInternal, setOpenInternal] = useState<string | null>(null);
  const openId = activeRowId !== undefined ? activeRowId : openInternal;
  const lastOpened = useRef<string | null>(null);
  const setOpenId = (id: string | null) => { if (id) lastOpened.current = id; if (activeRowId === undefined) setOpenInternal(id); onActiveRowChange?.(id); };
  /** focus returns to the card (mobile) or the table region (rows are not tab stops) when the detail closes */
  const restoreFocus = (e: Event) => {
    e.preventDefault();
    const region = regionRef.current;
    const target = region?.querySelector<HTMLElement>(`[data-open-target="${CSS.escape(lastOpened.current ?? '')}"]`) ?? region;
    target?.focus();
  };
  const [focus, setFocus] = useState(0);
  const [saveOpen, setSaveOpen] = useState(false);
  const [viewName, setViewName] = useState('');
  const [showTotals, setShowTotals] = useState(true);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const regionRef = useRef<HTMLDivElement>(null);

  const groupOpt = groupOptions.find((g) => g.id === group) ?? null;
  const dirty = !!current && !sameRules(current.filters, rules);

  const selectView = (v: SavedView) => {
    setViewId(v.id);
    setRules(v.filters.map((f) => ({ ...f })));
    setGroup(viewGroup ? viewGroup(v) : v.group);
    if (v.sorting) setSorting(v.sorting);
    setSelection({});
  };
  const labelOf = (v: SavedView) => viewLabel?.(v) ?? v.name ?? v.id;

  /* ---------- data pipeline (client mode) */
  const filtered = useMemo(() => {
    if (cursor) return data;
    const byRules = applyFilters(data, rules, filterFields);
    return q && searchText ? byRules.filter((r) => matchesSearch(searchText(r), q)) : byRules;
  }, [cursor, data, rules, filterFields, q, searchText]);
  const viewCount = (v: SavedView) => applyFilters(data, v.filters, filterFields).length;

  useEffect(() => {
    onQueryChange?.({ rules, search: q, sorting, group, pageSize: cursor?.pageSize ?? 0 });
  }, [rules, q, sorting, group]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- columns */
  const columns = useMemo<Array<ColumnDef<T, any>>>(() => { // eslint-disable-line @typescript-eslint/no-explicit-any
    if (!enableSelection) return userColumns;
    const select: ColumnDef<T, unknown> = {
      id: SELECT_COLUMN_ID, size: 36, enableResizing: false, enableHiding: false, enableSorting: false, meta: { sticky: true },
      header: ({ table }) => (
        <Checkbox aria-label={L.selectAll} checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false}
          onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)} />
      ),
      cell: ({ row }) => <Checkbox aria-label={L.selectRow} checked={row.getIsSelected()} onClick={(e) => e.stopPropagation()} onCheckedChange={(v) => row.toggleSelected(!!v)} />,
    };
    return [select, ...userColumns];
  }, [userColumns, enableSelection, L]);

  const pageSizes = pg.pageSizes ?? [10, 25, 50];
  const table = useReactTable<T>({
    data: filtered,
    columns,
    getRowId: (r) => getRowId(r),
    state: { sorting, columnVisibility: visibility, rowSelection: selection, columnSizing: sizing, ...(columnOrder ? { columnOrder } : {}) },
    onSortingChange: setSorting,
    onColumnVisibilityChange: setVisibility,
    onRowSelectionChange: setSelection,
    onColumnSizingChange: setSizing,
    enableRowSelection: enableSelection,
    columnResizeMode: 'onChange',
    columnResizeDirection: dir,
    manualSorting: !!cursor,
    manualPagination: !!cursor,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: cursor?.pageSize ?? stored.pageSize ?? (pg.mode !== 'cursor' ? pg.initialPageSize : undefined) ?? 25 } },
    autoResetPageIndex: true,
  });

  useEffect(() => { if (!cursor) table.setPageIndex(0); }, [rules, q, group]); // eslint-disable-line react-hooks/exhaustive-deps

  // persist visibility, column widths and page size (debounced: resizing fires on every pointer move)
  const pageSize = table.getState().pagination.pageSize;
  useEffect(() => {
    if (!adapter) return;
    const id = setTimeout(() => adapter.savePrefs({ visibility, sizing, pageSize }), 250);
    return () => clearTimeout(id);
  }, [adapter, visibility, sizing, pageSize]);

  const pageRows = table.getRowModel().rows;
  const allRows = table.getPrePaginationRowModel().rows;
  const selectedRows = table.getSelectedRowModel().rows;
  const openRow = openId ? data.find((r) => getRowId(r) === openId) ?? null : null;

  const leaf = table.getAllLeafColumns();
  const amountCol = leaf.find((c) => c.columnDef.meta?.amount);
  const amountOf = amountCol?.columnDef.meta?.amount;
  const summaryOf = (rows: T[]) => summarize(rows, amountOf?.value, amountOf?.currency);
  const grandTotals = useMemo(() => summaryOf(allRows.map((r) => r.original)), [allRows, amountOf]); // eslint-disable-line react-hooks/exhaustive-deps
  const groupTotals = useMemo(() => {
    const m = new Map<string, Totals>();
    if (!groupOpt) return m;
    groupRows(allRows.map((r) => r.original), groupOpt.key).forEach((g) => m.set(g.key, summaryOf(g.rows)));
    return m;
  }, [allRows, groupOpt, amountOf]); // eslint-disable-line react-hooks/exhaustive-deps

  type Item = { kind: 'group'; key: string } | { kind: 'row'; row: Row<T>; index: number };
  const items: Item[] = useMemo(() => {
    if (!groupOpt) return pageRows.map((row, index) => ({ kind: 'row' as const, row, index }));
    const out: Item[] = [];
    let index = 0;
    groupRows(pageRows, (r) => groupOpt.key(r.original), groupOpt.order).forEach((g) => {
      out.push({ kind: 'group', key: g.key });
      g.rows.forEach((row) => out.push({ kind: 'row', row, index: index++ }));
    });
    return out;
  }, [pageRows, groupOpt]);
  const flatRows = items.filter((i): i is Extract<Item, { kind: 'row' }> => i.kind === 'row');
  const visibleItems = items.filter((it) => it.kind === 'group' || !groupOpt || !collapsed.includes(groupOpt.key(it.row.original)));

  const open = (row: T, index?: number) => {
    if (index !== undefined) setFocus(index);
    setOpenId(getRowId(row));
  };

  /* ---------- keyboard: J/K or arrows move, X selects, Enter opens, Esc clears the selection */
  useEffect(() => {
    regionRef.current?.querySelector<HTMLElement>(`[data-row-index="${focus}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [focus]);
  const onKey = (e: KeyboardEvent) => {
    const el = e.target as HTMLElement;
    if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') return;
    if (el !== e.currentTarget && (e.key === 'Enter' || e.key === ' ')) return;
    if (e.key === 'j' || e.key === 'ArrowDown') { e.preventDefault(); setFocus((f) => Math.min(flatRows.length - 1, f + 1)); }
    else if (e.key === 'k' || e.key === 'ArrowUp') { e.preventDefault(); setFocus((f) => Math.max(0, f - 1)); }
    else if (e.key === 'x' && enableSelection) { flatRows[focus]?.row.toggleSelected(); }
    else if (e.key === 'Enter') { const r = flatRows[focus]; if (r) open(r.row.original); }
    else if (e.key === 'Escape') { setSelection({}); }
  };

  /* ---------- export */
  const exportRows = () => (selectedRows.length ? selectedRows : allRows).map((r) => r.original);
  const exportCsv = () => {
    const cols: ExportColumn<T>[] = exportColumns ?? table.getVisibleLeafColumns()
      .filter((c) => c.id !== SELECT_COLUMN_ID && (c.accessorFn || c.columnDef.meta?.exportValue))
      .map((c) => ({ id: c.id, header: columnLabel(c), value: (r: T) => (c.columnDef.meta?.exportValue ? c.columnDef.meta.exportValue(r) : c.accessorFn!(r, 0)) }));
    const rows = exportRows();
    downloadText(exportFileName, toCsv(cols.map((c) => c.header), rows.map((r) => cols.map((c) => c.value(r)))), 'text/csv;charset=utf-8');
  };
  const hasExport = enableCsv || !!onExport?.xlsx || !!onExport?.pdf;
  const exportMenu = hasExport ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant={viewsStyle === 'menu' && toolbar === 'compact' ? 'ghost' : 'secondary'} size={mobile ? 'icon-lg' : 'sm'} aria-label={mobile ? L.export : undefined}>
          <Download className={mobile ? 'size-4' : 'size-3.5'} />{!mobile && L.export}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>{L.exportAs}</DropdownMenuLabel>
        {enableCsv && <DropdownMenuItem onSelect={exportCsv}><FileText />{L.exportCsv}</DropdownMenuItem>}
        {onExport?.xlsx && <DropdownMenuItem onSelect={() => onExport.xlsx!(exportRows())}><FileSpreadsheet />{L.exportXlsx}</DropdownMenuItem>}
        {onExport?.pdf && <DropdownMenuItem onSelect={() => onExport.pdf!(exportRows())}><FileText />{L.exportPdf}</DropdownMenuItem>}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;

  /* ---------- toolbar pieces */
  const sortIds = sortableColumns ?? leaf.filter((c) => c.getCanSort()).map((c) => c.id);
  const sortLabel = (id: string) => { const c = table.getColumn(id); return c ? columnLabel(c) : id; };
  const primarySort = sorting[0];
  const setSortId = (id: string) => setSorting([{ id, desc: primarySort?.desc ?? true }]);
  const setSortDir = (desc: boolean) => setSorting([{ id: primarySort?.id ?? sortIds[0], desc }]);

  const sortMenu = sortIds.length > 0 && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm"><ArrowUpDown className="size-3.5" />{L.sort}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{L.sortBy}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={primarySort?.id ?? ''} onValueChange={setSortId}>
          {sortIds.map((id) => <DropdownMenuRadioItem key={id} value={id}>{sortLabel(id)}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuRadioGroup value={primarySort?.desc ? 'desc' : 'asc'} onValueChange={(v) => setSortDir(v === 'desc')}>
          <DropdownMenuRadioItem value="asc">{L.asc}</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="desc">{L.desc}</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const groupChoices = [{ value: 'none', label: L.groupNone }, ...groupOptions.map((g) => ({ value: g.id, label: g.label }))];
  const groupMenu = groupOptions.length > 0 && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className={cn(groupOpt && 'text-fg')}>
          <Group className="size-3.5" />{L.group}{groupOpt && <span className="text-fg-2">· {groupOpt.label}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuLabel>{L.groupBy}</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={group} onValueChange={setGroup}>
          {groupChoices.map((g) => <DropdownMenuRadioItem key={g.value} value={g.value}>{g.label}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const hideable = leaf.filter((c) => c.getCanHide());
  const columnsMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm"><Columns3 className="size-3.5" />{L.columns}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuLabel>{L.columns}</DropdownMenuLabel>
        {hideable.map((c) => (
          <DropdownMenuCheckboxItem key={c.id} checked={c.getIsVisible()} onCheckedChange={(v) => c.toggleVisibility(!!v)} onSelect={(e) => e.preventDefault()}>
            {columnLabel(c)}
          </DropdownMenuCheckboxItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const densityToggle = onDensityChange && density && (
    <Segmented ariaLabel={L.density} value={density} onChange={onDensityChange}
      options={[{ value: 'compact', label: L.compact, icon: <Rows3 /> }, { value: 'comfortable', label: L.comfortable }]} />
  );

  const displayPopover = (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant={toolbar === 'minimal' ? 'secondary' : 'ghost'} size="sm"><SlidersHorizontal className="size-3.5" />{L.display}<ChevronDown className="size-3 text-fg-2" /></Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-24px)] p-3">
        <div className="flex flex-col gap-3 text-sm">
          {groupOptions.length > 0 && (
            <div className="flex items-center justify-between gap-2"><span className="text-fg-2">{L.groupBy}</span>
              <Select size="sm" ariaLabel={L.groupBy} value={group} onValueChange={setGroup} options={groupChoices} className="w-36" />
            </div>
          )}
          {sortIds.length > 0 && (
            <div className="flex items-center justify-between gap-2"><span className="text-fg-2">{L.sortBy}</span>
              <div className="flex items-center gap-1">
                <Select size="sm" ariaLabel={L.sortBy} value={primarySort?.id ?? sortIds[0]} onValueChange={setSortId}
                  options={sortIds.map((id) => ({ value: id, label: sortLabel(id) }))} className="w-28" />
                <Button variant="secondary" size="icon-xs" aria-label={primarySort?.desc ? L.desc : L.asc} onClick={() => setSortDir(!primarySort?.desc)}>
                  {primarySort?.desc ? <ArrowDown className="size-3.5" /> : <ArrowUp className="size-3.5" />}
                </Button>
              </div>
            </div>
          )}
          {densityToggle && <div className="flex items-center justify-between gap-2"><span className="text-fg-2">{L.density}</span>{densityToggle}</div>}
          {totalsEnabled && amountCol && (
            <label className="flex items-center justify-between gap-2"><span className="text-fg-2">{L.showTotals}</span><Switch checked={showTotals} onCheckedChange={setShowTotals} /></label>
          )}
          <Separator />
          <div>
            <p className="mb-2 text-xs font-medium text-fg-2">{L.properties}</p>
            <div className="flex flex-wrap gap-1">
              {hideable.map((c) => (
                <button key={c.id} type="button" aria-pressed={c.getIsVisible()} onClick={() => c.toggleVisibility()}
                  className={cn('h-6 rounded-sm border px-1.5 text-xs outline-none focus-visible:outline-2 focus-visible:outline-focus',
                    c.getIsVisible() ? 'border-accent-soft-strong bg-accent-soft text-accent-text' : 'border-line bg-surface text-fg-2 hover:text-fg')}>
                  {columnLabel(c)}
                </button>
              ))}
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );

  const filterCount = rules.length > 0 && <span className="num rounded-sm bg-accent px-1 text-2xs text-on-accent">{F.number(rules.length)}</span>;
  const filterProps = { rules, setRules, fields: filterFields, labels: L, defaultRule };
  const filterButton = filterFields.length > 0 && (
    <FilterPopover {...filterProps} trigger={
      <Button variant={rules.length ? 'subtle' : 'ghost'} size="sm"><Funnel className="size-3.5" />{L.filter}{filterCount}</Button>
    } />
  );
  const chips = filterFields.length > 0 && (
    <FilterChips {...filterProps} format={F} listSep={listSep} square={squareChips}
      addTrigger={mobile ? undefined : <FilterPopover {...filterProps} trigger={<Button variant="ghost" size="xs"><Plus className="size-3" />{L.addFilter}</Button>} />} />
  );

  const search = searchText && (
    <Input icon={<Search />} value={q} onChange={(e) => setQ(e.target.value)} placeholder={props.searchPlaceholder ?? L.searchPlaceholder} aria-label={L.search}
      className={cn(mobile ? 'w-full' : layout === 'tablet' ? 'w-44' : 'w-56')} />
  );

  const openSave = () => { setViewName(''); setSaveOpen(true); };
  const saveViewBtn = views && (
    <Button variant="ghost" size="sm" onClick={openSave} disabled={!dirty && viewId !== views[0]?.id}><Bookmark className="size-3.5" />{L.saveView}</Button>
  );

  const viewsTabs = views && (
    <div role="tablist" aria-label={L.views} className={cn('flex min-w-0 items-center gap-0.5 overflow-x-auto', mobile && 'scrollbar-none')}>
      {views.map((v) => (
        <button key={v.id} role="tab" aria-selected={viewId === v.id} type="button" onClick={() => selectView(v)}
          className={cn('inline-flex shrink-0 items-center gap-1.5 rounded-md px-2 text-sm outline-none focus-visible:outline-2 focus-visible:outline-focus', mobile ? 'h-9' : 'h-7',
            viewId === v.id ? 'bg-surface-3 font-medium text-fg' : 'text-fg-2 hover:bg-surface-2 hover:text-fg')}>
          {labelOf(v)}
          <span className="num text-xs text-fg-2">{F.number(viewCount(v))}</span>
        </button>
      ))}
      <Tooltip content={L.saveAs}>
        <Button variant="ghost" size={mobile ? 'icon-lg' : 'icon-sm'} aria-label={L.saveAs} onClick={openSave} className="shrink-0"><Plus className="size-3.5" /></Button>
      </Tooltip>
      {dirty && <Badge tone="info" className="ms-1 shrink-0">{L.unsaved}</Badge>}
    </div>
  );

  const viewsMenu = views && current && (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="min-w-0 text-fg"><Bookmark className="size-3.5" /><span className="truncate">{labelOf(current)}{dirty && '*'}</span><ChevronDown className="size-3 text-fg-2" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>{L.views}</DropdownMenuLabel>
        {views.map((v, i) => (
          <DropdownMenuItem key={v.id} onSelect={() => selectView(v)} shortcut={i < 9 ? <Kbd>{i + 1}</Kbd> : undefined}>
            {viewId === v.id ? <Check className="text-accent-text!" /> : <span className="size-4" />}
            {labelOf(v)}
            <span className="num text-xs text-fg-2">{F.number(viewCount(v))}</span>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={openSave}><Plus />{L.saveAs}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  /* ---------- table (tablet and desktop) */
  const visibleCols = table.getVisibleLeafColumns();
  const stickyOffset = useMemo(() => {
    const m = new Map<string, number>();
    let acc = 0;
    for (const c of visibleCols) {
      if (!c.columnDef.meta?.sticky) continue;
      m.set(c.id, acc);
      acc += c.getSize();
    }
    return m;
  }, [visibleCols, sizing]); // eslint-disable-line react-hooks/exhaustive-deps
  // separator after the pinned columns only where the table is expected to scroll sideways (tablet)
  const lastSticky = layout === 'tablet' ? [...stickyOffset.keys()].pop() : undefined;
  const labelCol = totalsLabelColumn ?? visibleCols.find((c) => c.id !== SELECT_COLUMN_ID)?.id;
  const headBg = { canvas: 'bg-canvas', surface: 'bg-surface', 'surface-2': 'bg-surface-2' }[headerBg];
  const colSpan = visibleCols.length;
  const showFooterTotals = totalsEnabled && showTotals && !!amountCol && allRows.length > 0 && !loading && !error;

  const stateRow = (content: ReactNode) => <tr><td colSpan={colSpan} className="px-4 py-12 text-center text-sm text-fg-2">{content}</td></tr>;
  const errorBox = (
    <div role="alert" className="flex flex-col items-center gap-2">
      <span className="flex items-center gap-1.5 text-fg"><TriangleAlert className="size-4 text-danger" />{error}</span>
      {onRetry && <Button variant="secondary" size="sm" onClick={onRetry}><RotateCcw className="size-3.5" />{L.retry}</Button>}
    </div>
  );

  const tableEl = (
    <div ref={regionRef} className={cn('relative min-h-0 flex-1 overflow-auto scroll-thin', gridLines && 'border-y border-line')} tabIndex={0} onKeyDown={onKey}
      aria-label={ariaLabel} role="region" aria-busy={loading || undefined}>
      <table className="border-separate border-spacing-0" style={{ width: table.getTotalSize(), minWidth: '100%', tableLayout: 'fixed', fontSize: 'var(--fs-table)' }}>
        <colgroup>{visibleCols.map((c) => <col key={c.id} style={{ width: c.getSize() }} />)}</colgroup>
        <thead className="sticky top-0 z-20">
          {table.getHeaderGroups().map((hg) => (
            <tr key={hg.id}>
              {hg.headers.map((h) => {
                const sorted = h.column.getIsSorted();
                const st = stickyOffset.get(h.column.id);
                const end = isEndAligned(h.column);
                return (
                  <th key={h.id} scope="col" aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : h.column.getCanSort() ? 'none' : undefined}
                    className={cn('group/th relative h-8 border-b border-line px-cell text-xs font-medium text-fg-2', headBg,
                      gridLines && 'border-e last:border-e-0', end ? 'text-end' : 'text-start', st !== undefined && 'sticky z-10',
                      h.column.id === lastSticky && 'shadow-[inset_-1px_0_0_var(--line)] rtl:shadow-[inset_1px_0_0_var(--line)]')}
                    style={st !== undefined ? { insetInlineStart: st } : undefined}>
                    {h.isPlaceholder ? null : h.column.getCanSort() ? (
                      <button type="button" onClick={h.column.getToggleSortingHandler()}
                        className={cn('inline-flex max-w-full items-center gap-1 rounded-sm outline-none hover:text-fg focus-visible:outline-2 focus-visible:outline-focus', end && 'flex-row-reverse')}>
                        <span className="truncate">{flexRender(h.column.columnDef.header, h.getContext())}</span>
                        {sorted === 'asc' ? <ArrowUp className="size-3" /> : sorted === 'desc' ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-0 group-hover/th:opacity-60 group-focus-within/th:opacity-60" />}
                      </button>
                    ) : flexRender(h.column.columnDef.header, h.getContext())}
                    {h.column.getCanResize() && (
                      <span role="separator" aria-orientation="vertical" aria-label={L.resize}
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
          {loading && Array.from({ length: 6 }, (_, i) => (
            <tr key={`sk${i}`} className="h-row">
              {visibleCols.map((c) => <td key={c.id} className="border-b border-line px-cell"><span className="block h-3 w-2/3 animate-pulse rounded-sm bg-surface-3" /></td>)}
            </tr>
          ))}
          {!loading && error && stateRow(errorBox)}
          {!loading && !error && items.length === 0 && stateRow(emptyMessage ?? L.noRows)}
          {!loading && !error && visibleItems.map((it) => {
            if (it.kind === 'group') {
              const g = groupTotals.get(it.key) ?? { count: 0, sums: {} };
              const closed = collapsed.includes(it.key);
              const summary = groupSummary(g, F, currencyOrder);
              return (
                <tr key={`g-${it.key}`}>
                  <td colSpan={colSpan} className={cn('sticky top-8 z-[5] h-8 border-b border-line px-0', headerBg === 'surface' ? 'bg-surface-2' : 'bg-surface-2/80 backdrop-blur-sm')}>
                    <div className="sticky start-0 flex w-fit max-w-full items-center gap-2 px-cell">
                      <button type="button" aria-expanded={!closed} aria-label={closed ? L.expand : L.collapse}
                        onClick={() => setCollapsed((c) => (closed ? c.filter((x) => x !== it.key) : [...c, it.key]))}
                        className="rounded-sm p-0.5 text-fg-2 outline-none hover:bg-surface-3 hover:text-fg focus-visible:outline-2 focus-visible:outline-focus">
                        <ChevronDown className={cn('size-3.5 transition-transform', closed && '-rotate-90 rtl:rotate-90')} />
                      </button>
                      <span className="text-sm font-medium">{groupOpt?.render ? groupOpt.render(it.key) : it.key}</span>
                      <span className="num text-xs text-fg-2">{L.groupCount(F.number(g.count))}</span>
                      {summary && <span className="num text-xs text-fg-2">· {summary}</span>}
                    </div>
                  </td>
                </tr>
              );
            }
            const { row, index } = it;
            const selected = row.getIsSelected();
            const focused = index === focus;
            const isOpen = openId === row.id;
            return (
              <tr key={row.id} data-row-index={index} onClick={() => { setFocus(index); setOpenId(row.id); }} aria-selected={enableSelection ? selected : undefined}
                className={cn('group/row h-row cursor-default', selected ? 'bg-accent-soft' : isOpen ? 'bg-surface-2' : 'hover:bg-surface-2')}>
                {row.getVisibleCells().map((cell) => {
                  const st = stickyOffset.get(cell.column.id);
                  const end = isEndAligned(cell.column);
                  return (
                    <td key={cell.id}
                      className={cn('overflow-hidden whitespace-nowrap border-b border-line px-cell', gridLines && 'border-e last:border-e-0', end && 'text-end',
                        st !== undefined && 'sticky z-[4]',
                        st !== undefined && (selected ? 'bg-accent-soft' : isOpen ? 'bg-surface-2' : 'bg-surface group-hover/row:bg-surface-2'),
                        cell.column.id === lastSticky && 'shadow-[inset_-1px_0_0_var(--line)] rtl:shadow-[inset_1px_0_0_var(--line)]',
                        focused && cell.column.id === visibleCols[0]?.id && 'shadow-[inset_2px_0_0_var(--focus)] rtl:shadow-[inset_-2px_0_0_var(--focus)]')}
                      style={st !== undefined ? { insetInlineStart: st } : undefined}>
                      <div className={cn('flex min-w-0 items-center', end && 'justify-end')}>{flexRender(cell.column.columnDef.cell, cell.getContext())}</div>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {showFooterTotals && (
          <tfoot className="sticky bottom-0 z-20">
            <tr className="h-row">
              {visibleCols.map((c) => {
                const st = stickyOffset.get(c.id);
                const amt = c.columnDef.meta?.amount;
                return (
                  <td key={c.id} className={cn('border-t border-line bg-surface-2 px-cell text-xs font-medium', isEndAligned(c) && 'text-end', st !== undefined && 'sticky z-10')}
                    style={st !== undefined ? { insetInlineStart: st } : undefined}>
                    {c.id === labelCol && <span className="whitespace-nowrap text-fg">{L.totals} <span className="num font-normal text-fg-2">· {L.records(F.number(grandTotals.count))}</span></span>}
                    {amt && <TotalsLine totals={summarize(allRows.map((r) => r.original), amt.value, amt.currency)} format={F} order={currencyOrder} />}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );

  /* ---------- cards (mobile) */
  const cardCols = useMemo(() => {
    const vis = visibleCols.filter((c) => c.id !== SELECT_COLUMN_ID);
    const title = card?.title ?? vis[0]?.id;
    const status = card?.status ?? vis.find((c) => c.columnDef.meta?.kind === 'status')?.id;
    const trailing = card?.trailing ?? amountCol?.id;
    const used = new Set([title, status, trailing, card?.subtitle].filter(Boolean));
    const fields = card?.fields ?? vis.filter((c) => !used.has(c.id)).slice(0, 3).map((c) => c.id);
    return { title, subtitle: card?.subtitle, status, trailing, fields };
  }, [visibleCols, card, amountCol]);

  const cellOf = (row: Row<T>, id?: string) => {
    if (!id) return null;
    const cell = row.getAllCells().find((c) => c.column.id === id);
    return cell ? flexRender(cell.column.columnDef.cell, cell.getContext()) : null;
  };

  const cardsEl = (
    <div ref={regionRef} className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-thin" aria-label={ariaLabel} role="region" aria-busy={loading || undefined}>
      {loading && (
        <ul aria-hidden className="divide-y divide-line">
          {Array.from({ length: 5 }, (_, i) => (
            <li key={i} className="flex flex-col gap-2 px-4 py-3"><span className="h-3.5 w-1/2 animate-pulse rounded-sm bg-surface-3" /><span className="h-3 w-3/4 animate-pulse rounded-sm bg-surface-3" /></li>
          ))}
        </ul>
      )}
      {!loading && error && <div className="px-4 py-12 text-center text-sm text-fg-2">{errorBox}</div>}
      {!loading && !error && items.length === 0 && <p className="px-4 py-12 text-center text-sm text-fg-2">{emptyMessage ?? L.noRows}</p>}
      {!loading && !error && items.length > 0 && (
        <ul className="flex flex-col" role="list">
          {visibleItems.map((it) => {
            if (it.kind === 'group') {
              const g = groupTotals.get(it.key) ?? { count: 0, sums: {} };
              const closed = collapsed.includes(it.key);
              const summary = groupSummary(g, F, currencyOrder);
              return (
                <li key={`g-${it.key}`} className="sticky top-0 z-[5] border-b border-line bg-surface-2">
                  <button type="button" aria-expanded={!closed} onClick={() => setCollapsed((c) => (closed ? c.filter((x) => x !== it.key) : [...c, it.key]))}
                    className="flex min-h-10 w-full flex-wrap items-center gap-x-2 gap-y-0.5 px-4 py-1.5 text-start outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus">
                    <ChevronDown className={cn('size-4 shrink-0 text-fg-2 transition-transform', closed && '-rotate-90 rtl:rotate-90')} />
                    <span className="text-sm font-medium">{groupOpt?.render ? groupOpt.render(it.key) : it.key}</span>
                    <span className="num text-xs text-fg-2">{L.groupCount(F.number(g.count))}</span>
                    {summary && <span className="num basis-full ps-6 text-xs text-fg-2">{summary}</span>}
                  </button>
                </li>
              );
            }
            const { row } = it;
            const selected = row.getIsSelected();
            const actions = rowActions?.(row.original) ?? [];
            const fieldCols = cardCols.fields.map((id) => table.getColumn(id)).filter((c): c is Column<T, unknown> => !!c && c.getIsVisible());
            return (
              <li key={row.id} className={cn('flex items-start gap-1 border-b border-line ps-1 pe-1', selected ? 'bg-accent-soft' : openId === row.id ? 'bg-surface-2' : 'bg-surface')}>
                {enableSelection && (
                  <label className="flex size-11 shrink-0 items-center justify-center">
                    <Checkbox aria-label={L.selectRow} checked={selected} onCheckedChange={(v) => row.toggleSelected(!!v)} className="size-[18px]" />
                  </label>
                )}
                <button type="button" data-open-target={row.id} onClick={() => open(row.original)}
                  className={cn('flex min-w-0 flex-1 flex-col gap-1 py-2.5 text-start outline-none focus-visible:outline-2 focus-visible:outline-focus', !enableSelection && 'ps-3')}>
                  <span className="flex min-w-0 items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg [&_*]:truncate">{cellOf(row, cardCols.title)}</span>
                    {cardCols.trailing && <span className="shrink-0 text-sm">{cellOf(row, cardCols.trailing)}</span>}
                  </span>
                  {(cardCols.subtitle || cardCols.status) && (
                    <span className="flex min-w-0 items-center gap-2 text-xs text-fg-2">
                      {cardCols.subtitle && <span className="min-w-0 truncate">{cellOf(row, cardCols.subtitle)}</span>}
                      {cardCols.status && <span className="ms-auto shrink-0">{cellOf(row, cardCols.status)}</span>}
                    </span>
                  )}
                  {fieldCols.length > 0 && (
                    <span className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5 text-xs">
                      {fieldCols.map((c) => (
                        <span key={c.id} className="flex min-w-0 max-w-full items-center gap-1">
                          <span className="shrink-0 text-fg-2">{columnLabel(c)}</span>
                          <span className="min-w-0 truncate text-fg [&_*]:truncate">{cellOf(row, c.id)}</span>
                        </span>
                      ))}
                    </span>
                  )}
                </button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon-lg" aria-label={L.actions} className="mt-0.5"><Ellipsis className="size-4" /></Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onSelect={() => open(row.original)}>{L.open}</DropdownMenuItem>
                    {enableSelection && <DropdownMenuItem onSelect={() => row.toggleSelected()}>{selected ? L.clearSelection : L.selectRow}</DropdownMenuItem>}
                    {actions.length > 0 && <DropdownMenuSeparator />}
                    {actions.map((a) => <DropdownMenuItem key={a.id} danger={a.danger} onSelect={a.onSelect}>{a.icon}{a.label}</DropdownMenuItem>)}
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            );
          })}
          {showFooterTotals && (
            <li className="flex items-start gap-2 bg-surface-2 px-4 py-3 text-xs font-medium">
              <span className="text-fg">{L.totals} <span className="num font-normal text-fg-2">· {L.records(F.number(grandTotals.count))}</span></span>
              <TotalsLine totals={grandTotals} format={F} order={currencyOrder} className="ms-auto" />
            </li>
          )}
        </ul>
      )}
    </div>
  );

  /* ---------- footer: pagination and bulk actions */
  const pageIndex = cursor ? cursor.pageIndex ?? 0 : table.getState().pagination.pageIndex;
  const pageCount = cursor ? cursor.pageCount : Math.max(1, table.getPageCount());
  const canPrev = cursor ? cursor.hasPreviousPage : table.getCanPreviousPage();
  const canNext = cursor ? cursor.hasNextPage : table.getCanNextPage();
  const total = cursor ? cursor.totalCount : allRows.length;
  const setPageSize = (n: number) => (cursor ? cursor.onPageSizeChange?.(n) : table.setPageSize(n));
  const pagination = (
    <div className={cn('flex shrink-0 items-center gap-2 border-t border-line text-xs text-fg-2', mobile ? 'min-h-12 px-2 pb-safe' : 'h-10 px-3')}>
      {!mobile && (footerHint ?? (total !== undefined && <span>{L.records(F.number(total))}</span>))}
      {mobile && total !== undefined && <span className="ps-2">{L.records(F.number(total))}</span>}
      {!mobile && (!cursor || cursor.onPageSizeChange) && (
        <>
          <span className="ms-auto">{L.rowsPerPage}</span>
          <Select size="sm" ariaLabel={L.rowsPerPage} value={String(cursor ? cursor.pageSize : pageSize)} onValueChange={(v) => setPageSize(Number(v))}
            options={pageSizes.map((n) => ({ value: String(n), label: F.number(n) }))} />
        </>
      )}
      {pageCount !== undefined && <span className={cn('num', mobile && 'ms-auto')}>{L.page(F.number(pageIndex + 1), F.number(pageCount))}</span>}
      <Button variant="ghost" size={mobile ? 'icon-lg' : 'icon-xs'} className={cn(pageCount === undefined && 'ms-auto')} aria-label={L.prev} disabled={!canPrev}
        onClick={() => (cursor ? cursor.onPreviousPage() : table.previousPage())}><ChevronLeft className="size-3.5 flip-rtl" /></Button>
      <Button variant="ghost" size={mobile ? 'icon-lg' : 'icon-xs'} aria-label={L.next} disabled={!canNext}
        onClick={() => (cursor ? cursor.onNextPage() : table.nextPage())}><ChevronRight className="size-3.5 flip-rtl" /></Button>
    </div>
  );

  const clearSel = () => setSelection({});
  const bulkCtx: BulkContext<T> = { rows: selectedRows.map((r) => r.original), clear: clearSel, exportCsv, layout };
  const bulkBar = selectedRows.length > 0 && (
    mobile ? (
      <div role="toolbar" aria-label={L.selected(F.number(selectedRows.length))}
        className="z-30 flex shrink-0 items-center gap-1 overflow-x-auto border-t border-line bg-surface px-2 py-1.5 pb-safe shadow-float scrollbar-none">
        <Button size="icon-lg" variant="ghost" aria-label={L.clearSelection} onClick={clearSel}><X className="size-4" /></Button>
        <span className="num shrink-0 pe-1 text-sm font-medium">{L.selected(F.number(selectedRows.length))}</span>
        <div className="ms-auto flex shrink-0 items-center gap-1 [&_button]:h-10">{bulkActions?.(bulkCtx)}</div>
      </div>
    ) : (
      <div role="toolbar" aria-label={L.selected(F.number(selectedRows.length))}
        className="absolute bottom-12 start-1/2 z-30 flex max-w-[calc(100%-16px)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-lg border border-line bg-surface p-1 shadow-float animate-in rtl:translate-x-1/2">
        <span className="num shrink-0 px-2 text-sm font-medium">{L.selected(F.number(selectedRows.length))}</span>
        <Separator orientation="vertical" className="h-5" />
        {bulkActions?.(bulkCtx)}
        <Separator orientation="vertical" className="h-5" />
        <Tooltip content={L.clearSelection} shortcut="Esc">
          <Button size="icon-sm" variant="ghost" aria-label={L.clearSelection} onClick={clearSel}><X className="size-3.5" /></Button>
        </Tooltip>
      </div>
    )
  );

  /* ---------- toolbar per layout */
  const mobileToolbar = toolbar === 'none' ? null : (
    <div className="flex shrink-0 flex-col gap-2 px-3 pb-2">
      {viewsStyle === 'tabs' && viewsTabs}
      <div className="flex items-center gap-1">
        {viewsStyle === 'menu' && viewsMenu}
        {(filterFields.length > 0 || groupOptions.length > 0 || sortIds.length > 0) && (
          <BottomSheet open={sheetOpen} onOpenChange={setSheetOpen} title={L.filters} closeLabel={L.close}
            trigger={<Button variant={rules.length ? 'subtle' : 'secondary'} size="lg"><Funnel className="size-4" />{L.filter}{filterCount}</Button>}
            footer={<>
              {rules.length > 0 && <Button variant="ghost" size="lg" onClick={() => setRules([])}>{L.clearFilters}</Button>}
              <Button variant="primary" size="lg" className="ms-auto" onClick={() => setSheetOpen(false)}>{L.done}</Button>
            </>}>
            <div className="flex flex-col gap-4">
              {filterFields.length > 0 && <FilterRules {...filterProps} stacked />}
              {sortIds.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-fg-2">{L.sortBy}</span>
                  <div className="flex gap-2">
                    <Select size="lg" ariaLabel={L.sortBy} value={primarySort?.id ?? sortIds[0]} onValueChange={setSortId} options={sortIds.map((id) => ({ value: id, label: sortLabel(id) }))} className="min-w-0 flex-1" />
                    <Segmented ariaLabel={L.sortBy} value={primarySort?.desc ? 'desc' : 'asc'} onChange={(v) => setSortDir(v === 'desc')}
                      options={[{ value: 'asc', label: L.asc }, { value: 'desc', label: L.desc }]} className="h-10 [&_button]:h-9" />
                  </div>
                </div>
              )}
              {groupOptions.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs font-medium text-fg-2">{L.groupBy}</span>
                  <Select size="lg" ariaLabel={L.groupBy} value={group} onValueChange={setGroup} options={groupChoices} className="w-full" />
                </div>
              )}
            </div>
          </BottomSheet>
        )}
        <div className="ms-auto flex items-center gap-1">
          {search && <Button variant={searchOpen || q ? 'subtle' : 'ghost'} size="icon-lg" aria-label={L.search} aria-pressed={searchOpen} onClick={() => setSearchOpen((v) => !v)}><Search className="size-4" /></Button>}
        </div>
      </div>
      {search && (searchOpen || q) && search}
      {chips}
    </div>
  );

  const desktopToolbar =
    toolbar === 'none' ? null
      : toolbar === 'full' ? (
        <div className={cn('flex shrink-0 flex-col gap-2 pb-2', gutter)}>
          {viewsStyle === 'tabs' && viewsTabs && <div className="flex items-center gap-1 border-b border-line pb-2">{viewsTabs}</div>}
          <div className="flex flex-wrap items-center gap-1">
            {viewsStyle === 'menu' && viewsMenu}
            {filterButton}{sortMenu}{groupMenu}{displayPopover}
            {saveViewBtn && <><Separator orientation="vertical" className="mx-1 h-5" />{saveViewBtn}</>}
            <div className="ms-auto flex shrink-0 items-center gap-1.5">{layout === 'desktop' && densityToggle}{columnsMenu}{search}</div>
          </div>
          {chips}
        </div>
      ) : toolbar === 'compact' ? (
        <div className={cn('flex shrink-0 flex-col gap-1.5 border-b border-line py-1.5', gutter)}>
          <div className="flex flex-wrap items-center gap-1">
            {viewsStyle === 'menu' ? viewsMenu : viewsTabs}
            <Separator orientation="vertical" className="mx-1 h-4" />
            {filterButton}
            <div className="min-w-0 flex-1">{chips}</div>
            {search}{displayPopover}{exportMenu}
          </div>
        </div>
      ) : (
        <div className={cn('flex shrink-0 flex-col gap-2 pb-2', gutter)}>
          <div className="flex flex-wrap items-center gap-1.5">
            {filterButton}{search}
            <div className="ms-auto flex items-center gap-1.5">{saveViewBtn}{displayPopover}{exportMenu}</div>
          </div>
          {chips}
        </div>
      );

  const altView = renderView ? renderView(allRows.map((r) => r.original), (r) => open(r)) : null;

  return (
    <div className={cn('relative flex min-h-0 min-w-0 flex-1 flex-col', className)}>
      {header && <div className="shrink-0">{header({ views: viewsMenu, exportMenu, layout })}</div>}
      {mobile ? mobileToolbar : desktopToolbar}
      <div className={cn('relative flex min-h-0 flex-1 flex-col', framed && !mobile && 'mx-5 mb-3 overflow-hidden rounded-lg border border-line bg-surface', framed && mobile && 'border-t border-line bg-surface')}>
        {altView ?? (mobile ? cardsEl : tableEl)}
        {!altView && footer && (mobile && selectedRows.length ? null : pagination)}
        {bulkBar}
      </div>

      {renderDetail && (
        <RecordSheet open={!!openRow} onOpenChange={(o) => !o && setOpenId(null)} title={openRow ? detailTitle?.(openRow) ?? ariaLabel : ariaLabel} width={detailWidth} modal={detailModal} onCloseAutoFocus={restoreFocus}>
          {openRow && renderDetail(openRow, { close: () => setOpenId(null) })}
        </RecordSheet>
      )}

      {views && (
        <Dialog open={saveOpen} onOpenChange={setSaveOpen}>
          <DialogContent title={L.saveAs} closeLabel={L.close} className="w-[min(420px,calc(100vw-32px))]">
            <form className="flex flex-col gap-3 p-4" onSubmit={(e) => {
              e.preventDefault();
              if (!viewName.trim()) return;
              const v: SavedView = { id: `v${Date.now()}`, name: viewName.trim(), filters: rules, group, sorting };
              const next = [...custom, v];
              setCustom(next);
              adapter?.saveViews(next);
              setViewId(v.id);
              setSaveOpen(false);
              onViewSaved?.(v);
            }}>
              <label className="flex flex-col gap-1 text-sm"><span className="text-fg-2">{L.viewName}</span>
                <Input autoFocus value={viewName} onChange={(e) => setViewName(e.target.value)} />
              </label>
              {rules.length > 0 && <FilterChips rules={rules} setRules={setRules} fields={filterFields} labels={L} format={F} listSep={listSep} />}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setSaveOpen(false)}>{L.cancel}</Button>
                <Button variant="primary" type="submit">{L.save}</Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
