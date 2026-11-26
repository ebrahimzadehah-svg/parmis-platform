import { useMemo, type ReactNode } from 'react';
import { createColumnHelper, type ColumnDef } from '@tanstack/react-table';
import { Check, ChevronDown, CircleCheck, Clock, Download, Ellipsis, FileText, Maximize2, Paperclip, Plus, Undo2, UserRound, X } from 'lucide-react';
import { FINANCE_DOCS, type DocStatus, type DocType, type FinanceDoc } from '@/data/finance';
import { PEOPLE, PROJECTS, ME, type PersonId } from '@/data/core';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { daysBetween } from '@/lib/format';
import {
  Avatar, Button, Code, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, Kbd, SheetDismiss, Tooltip, cn, useLayout,
  useSheetPresentation, type Layout,
} from '@pax/ui';
import {
  DataTable, createStorageAdapter, type CardConfig, type ExportColumn, type FilterField, type GroupOption, type RowAction, type SavedView,
  type TableStateAdapter,
} from '@pax/ui/table';
import { DocStatusBadge, DocStatusIcon } from './meta';
import { ProjectDot } from '@/components/shell/common';
import { useShell } from '@/components/shell/context';

/* Finance vouchers list: the preview's configuration of @pax/ui/table's DataTable (columns, filter fields, groups,
   saved views, bulk actions, export, detail panel). Option A is the design system; B and C are archived looks of the
   same table (`variant`), and C adds alternative views (board, calendar, Gantt) over the same filtered rows. */

export type FinanceVariant = 'A' | 'B' | 'C';
export type CView = 'list' | 'board' | 'spreadsheet' | 'gantt' | 'calendar';

const STATUSES: DocStatus[] = ['draft', 'pending', 'returned', 'approved', 'posted', 'paid', 'rejected'];
const TYPES: DocType[] = ['payment', 'receipt', 'journal', 'sales-invoice', 'purchase-invoice'];
const APPROVERS: PersonId[] = ['sara', 'ali', 'reza', 'omid', 'neda'];
const DATE_PRESETS = { today: '2026-11-26', monthStart: '2026-10-23', in7: '2026-12-03', in30: '2026-12-26' } as const;
const TODAY_ISO = '2026-11-26';

const BUILT_IN: SavedView[] = [
  { id: 'all', builtIn: 'all', filters: [], group: 'none' },
  { id: 'mine', builtIn: 'mine', filters: [{ id: 'm1', field: 'approver', op: 'is', value: ME }, { id: 'm2', field: 'status', op: 'is', value: 'pending' }], group: 'none' },
  { id: 'overdue', builtIn: 'overdue', filters: [{ id: 'o1', field: 'due', op: 'before', value: 'today' }, { id: 'o2', field: 'status', op: 'isNot', value: 'paid' }, { id: 'o3', field: 'status', op: 'isNot', value: 'posted' }], group: 'project' },
  { id: 'month', builtIn: 'month', filters: [{ id: 'mo1', field: 'date', op: 'onOrAfter', value: 'monthStart' }], group: 'type' },
  { id: 'drafts', builtIn: 'drafts', filters: [{ id: 'd1', field: 'status', op: 'is', value: 'draft' }], group: 'none' },
];

function isOverdue(d: FinanceDoc) {
  return d.due < TODAY_ISO && !['paid', 'posted', 'rejected'].includes(d.status);
}

/** Sort key only (orders IRR and EUR amounts together); never shown or stored. */
function toIrr(d: FinanceDoc) {
  return d.currency === 'EUR' ? d.amount * 620_000 : d.amount;
}

/** Views are shared by all variants; column visibility and widths are kept per variant. */
function useFinanceAdapter(variant: FinanceVariant): TableStateAdapter {
  return useMemo(() => {
    const views = createStorageAdapter('pax-ui-preview:fin');
    const prefs = createStorageAdapter(`pax-ui-preview:fin-${variant}`);
    return { loadViews: views.loadViews, saveViews: views.saveViews, loadPrefs: prefs.loadPrefs, savePrefs: prefs.savePrefs };
  }, [variant]);
}

/* ---------------------------------------------------------------- the workbench */

export function FinanceWorkbench({
  variant, cView = 'spreadsheet', headerSlot, onOpenFull,
}: {
  variant: FinanceVariant;
  cView?: CView;
  /** rendered above the toolbar (page title area): views control (C), actions (export in A, new document) and the layout */
  headerSlot?: (views: ReactNode, actions: ReactNode, layout: Layout) => ReactNode;
  onOpenFull?: (doc: FinanceDoc) => void;
}) {
  const { t, l, fmt, lang } = useT();
  const prefs = usePrefs();
  const { toast } = useShell();
  const layout = useLayout();
  const mobile = layout === 'mobile';
  const adapter = useFinanceAdapter(variant);
  const projName = (id: string | null) => (id ? l(PROJECTS.find((p) => p.id === id)!.short) : t.finance.noProjectRow);

  const format = useMemo(() => ({ number: fmt.num, amount: (n: number, c: string) => fmt.money(n, c as 'IRR' | 'EUR'), currency: (c: string) => fmt.cur(c as 'IRR' | 'EUR'), date: fmt.date }), [fmt]);
  const labels = useMemo(() => ({ noRows: t.finance.noRows, keyboardHint: t.finance.keyboardHint, done: t.common.done }), [t]);

  const fields = useMemo<FilterField<FinanceDoc>[]>(() => {
    const n = t.finance.fieldNames;
    return [
      { id: 'status', label: n.status, kind: 'status', get: (r) => r.status, options: STATUSES.map((s) => ({ value: s, label: t.status[s] })) },
      { id: 'type', label: n.type, kind: 'enum', get: (r) => r.type, options: TYPES.map((s) => ({ value: s, label: t.docTypes[s] })) },
      { id: 'project', label: n.project, kind: 'enum', get: (r) => r.projectId ?? 'none', options: [...PROJECTS.map((p) => ({ value: p.id, label: l(p.short) })), { value: 'none', label: t.finance.noProjectRow }] },
      { id: 'currency', label: n.currency, kind: 'enum', get: (r) => r.currency, options: [{ value: 'IRR', label: fmt.cur('IRR') }, { value: 'EUR', label: fmt.cur('EUR') }] },
      { id: 'amount', label: n.amount, kind: 'amount', get: (r) => r.amount },
      { id: 'counterparty', label: n.counterparty, kind: 'text', get: (r) => `${r.counterparty.fa} ${r.counterparty.en}` },
      { id: 'approver', label: n.approver, kind: 'enum', get: (r) => r.approver, options: APPROVERS.map((p) => ({ value: p, label: l(PEOPLE[p].name) })) },
      { id: 'due', label: n.due, kind: 'date', get: (r) => r.due, presets: (Object.keys(DATE_PRESETS) as Array<keyof typeof DATE_PRESETS>).map((k) => ({ value: k, label: t.finance.presets[k], date: DATE_PRESETS[k] })) },
      { id: 'date', label: n.date, kind: 'date', get: (r) => r.date, presets: (Object.keys(DATE_PRESETS) as Array<keyof typeof DATE_PRESETS>).map((k) => ({ value: k, label: t.finance.presets[k], date: DATE_PRESETS[k] })) },
    ];
  }, [t, l, fmt]);

  const groups = useMemo<GroupOption<FinanceDoc>[]>(() => [
    { id: 'status', label: t.finance.col.status, key: (r) => r.status, order: STATUSES, render: (k) => <DocStatusBadge status={k as DocStatus} t={t} variant={variant === 'B' ? 'plain' : 'soft'} /> },
    { id: 'project', label: t.finance.col.project, key: (r) => r.projectId ?? 'none', order: [...PROJECTS.map((p) => p.id), 'none'], render: (k) => (k === 'none' ? t.finance.noProjectRow : projName(k)) },
    { id: 'type', label: t.finance.col.type, key: (r) => r.type, order: TYPES, render: (k) => t.docTypes[k as DocType] },
  ], [t, variant]); // eslint-disable-line react-hooks/exhaustive-deps

  const columns = useMemo<ColumnDef<FinanceDoc, any>[]>(() => { // eslint-disable-line @typescript-eslint/no-explicit-any
    const ch = createColumnHelper<FinanceDoc>();
    const c = t.finance.col;
    return [
      ch.accessor('status', {
        id: 'status', header: variant === 'B' ? () => <span className="sr-only">{c.status}</span> : c.status, size: variant === 'B' ? 40 : 128, enableResizing: variant !== 'B',
        meta: { label: c.status, kind: 'status', sticky: variant === 'B' },
        cell: ({ getValue }) => (variant === 'B' && !mobile
          ? <Tooltip content={t.status[getValue() as DocStatus]}><span className="inline-flex"><DocStatusIcon status={getValue()} /><span className="sr-only">{t.status[getValue() as DocStatus]}</span></span></Tooltip>
          : <DocStatusBadge status={getValue()} t={t} />),
      }),
      ch.accessor('number', {
        id: 'number', header: c.number, size: 134, meta: { label: c.number, kind: 'text', sticky: variant !== 'B' },
        cell: ({ getValue }) => <Code mono={variant === 'B'} className={cn('font-medium', variant === 'B' ? 'text-fg-2' : 'text-fg')}>{getValue()}</Code>,
      }),
      ch.accessor('date', { id: 'date', header: c.date, size: 100, meta: { label: c.date, kind: 'date' }, cell: ({ getValue }) => <span className="num text-fg-2">{fmt.date(getValue())}</span> }),
      ch.accessor('type', { id: 'type', header: c.type, size: 124, meta: { label: c.type, kind: 'enum' }, cell: ({ getValue }) => <span className="truncate text-fg">{t.docTypes[getValue() as DocType]}</span> }),
      ch.accessor((r) => r.counterparty[lang], { id: 'counterparty', header: c.counterparty, size: 196, meta: { label: c.counterparty, kind: 'text' }, cell: ({ getValue }) => <span className="truncate font-medium text-fg">{getValue()}</span> }),
      ch.accessor((r) => r.projectId ?? '', {
        id: 'project', header: c.project, size: 140, meta: { label: c.project, kind: 'enum' },
        cell: ({ row }) => {
          const p = PROJECTS.find((x) => x.id === row.original.projectId);
          return p ? <span className="flex min-w-0 items-center gap-1.5"><ProjectDot colour={p.colour} /><span className="truncate">{l(p.short)}</span></span> : <span className="text-fg-2">{t.finance.noProjectRow}</span>;
        },
      }),
      ch.accessor((r) => r.account.code, {
        id: 'account', header: c.account, size: 184, meta: { label: c.account, kind: 'text' },
        cell: ({ row }) => <span className="flex min-w-0 items-center gap-1.5"><Code className="text-fg-2">{row.original.account.code}</Code><span className="truncate">{l(row.original.account.name)}</span></span>,
      }),
      ch.accessor('amount', {
        id: 'amount', header: c.amount, size: 172,
        meta: { label: c.amount, kind: 'amount', amount: { value: (r) => r.amount, currency: (r) => r.currency } },
        sortingFn: (a, b) => toIrr(a.original) - toIrr(b.original),
        cell: ({ row }) => (
          <span className="flex items-baseline justify-end gap-1">
            <span className="num font-medium text-fg">{fmt.money(row.original.amount, row.original.currency)}</span>
            <span className="w-7 text-start text-2xs text-fg-2">{fmt.cur(row.original.currency)}</span>
          </span>
        ),
      }),
      ch.accessor('approver', {
        id: 'approver', header: c.approver, size: 140, meta: { label: c.approver, kind: 'enum' },
        cell: ({ getValue }) => <span className="flex min-w-0 items-center gap-1.5"><Avatar name={l(PEOPLE[getValue() as PersonId].name)} seed={getValue()} size={18} /><span className="truncate text-fg-2">{l(PEOPLE[getValue() as PersonId].name)}</span></span>,
      }),
      ch.accessor('due', {
        id: 'due', header: c.due, size: 110, meta: { label: c.due, kind: 'date' },
        cell: ({ row }) => {
          const od = isOverdue(row.original);
          return od ? (
            <Tooltip content={t.finance.overdueBy(fmt.num(daysBetween(row.original.due, TODAY_ISO)))}>
              <span className="num inline-flex items-center gap-1 font-medium text-danger"><Clock className="size-3"/>{fmt.date(row.original.due)}</span>
            </Tooltip>
          ) : <span className="num text-fg-2">{fmt.date(row.original.due)}</span>;
        },
      }),
      ch.accessor((r) => r.description[lang], { id: 'description', header: c.description, size: 230, meta: { label: c.description, kind: 'text' }, cell: ({ getValue }) => <span className="truncate text-fg-2">{getValue()}</span> }),
      ch.accessor('createdBy', { id: 'createdBy', header: c.createdBy, size: 130, meta: { label: c.createdBy, kind: 'enum' }, cell: ({ getValue }) => <span className="truncate text-fg-2">{l(PEOPLE[getValue() as PersonId].name)}</span> }),
    ];
  }, [t, l, fmt, lang, variant, mobile]);

  const columnOrder = variant === 'B'
    ? ['select', 'status', 'number', 'counterparty', 'type', 'project', 'account', 'amount', 'approver', 'due', 'date', 'description', 'createdBy']
    : ['select', 'number', 'status', 'date', 'type', 'counterparty', 'project', 'amount', 'account', 'approver', 'due', 'description', 'createdBy'];

  const exportColumns = useMemo<ExportColumn<FinanceDoc>[]>(() => [
    { id: 'number', header: 'number', value: (r) => r.number }, { id: 'date', header: 'date', value: (r) => r.date }, { id: 'type', header: 'type', value: (r) => r.type },
    { id: 'counterparty', header: 'counterparty', value: (r) => r.counterparty[lang] }, { id: 'project', header: 'project', value: (r) => r.projectId ?? '' },
    { id: 'account', header: 'account', value: (r) => r.account.code }, { id: 'amount', header: 'amount', value: (r) => r.amount },
    { id: 'currency', header: 'currency', value: (r) => r.currency }, { id: 'status', header: 'status', value: (r) => r.status },
    { id: 'approver', header: 'approver', value: (r) => r.approver }, { id: 'due', header: 'due', value: (r) => r.due },
  ], [lang]);

  const card: CardConfig = { title: 'counterparty', subtitle: 'number', status: 'status', trailing: 'amount', fields: ['date', 'due', 'project'] };

  const rowActions = (d: FinanceDoc): RowAction[] => [
    ...(d.status === 'pending' ? [
      { id: 'approve', label: t.common.approve, icon: <CircleCheck />, onSelect: () => toast(t.record.simulated) },
      { id: 'return', label: t.common.return, icon: <Undo2 />, onSelect: () => toast(t.record.simulated) },
    ] : []),
    ...(onOpenFull ? [{ id: 'full', label: t.finance.fullPage, icon: <Maximize2 />, onSelect: () => onOpenFull(d) }] : []),
  ];

  const newBtn = mobile
    ? <Button variant="primary" size="icon-lg" aria-label={t.finance.newDocument}><Plus className="size-4" /></Button>
    : <Button variant="primary" size="sm"><Plus className="size-3.5" />{t.finance.newDocument}</Button>;

  return (
    <DataTable<FinanceDoc>
      data={FINANCE_DOCS}
      columns={columns}
      getRowId={(r) => r.id}
      ariaLabel={t.finance.title}
      lang={lang}
      labels={labels}
      format={format}
      filterFields={fields}
      defaultRule={{ field: 'status', op: 'is', value: 'pending' }}
      searchText={(r) => `${r.number} ${r.counterparty[lang]} ${r.description[lang]} ${r.account.code}`}
      searchPlaceholder={t.finance.searchRows}
      groupOptions={groups}
      views={BUILT_IN}
      viewLabel={(v) => (v.builtIn ? t.finance.views[v.builtIn as keyof typeof t.finance.views] : v.name ?? '')}
      viewGroup={variant === 'B' ? (v) => (v.group === 'none' ? 'status' : v.group) : undefined}
      adapter={adapter}
      onViewSaved={() => toast(t.finance.viewSaved)}
      initialSorting={[{ id: 'date', desc: true }]}
      initialVisibility={{ description: false, createdBy: false, account: variant !== 'B' }}
      columnOrder={columnOrder}
      sortableColumns={['date', 'number', 'amount', 'due', 'counterparty', 'status']}
      density={prefs.density}
      onDensityChange={(d) => prefs.set({ density: d })}
      bulkActions={({ rows, clear, exportCsv, layout: lay }) => (
        <>
          <Button size={lay === 'mobile' ? 'lg' : 'sm'} variant="primary" onClick={() => { toast(t.finance.approvedToast(fmt.num(rows.length))); clear(); }}><CircleCheck className="size-3.5" />{t.finance.bulkApprove}</Button>
          <Button size={lay === 'mobile' ? 'icon-lg' : 'sm'} variant="ghost" aria-label={lay === 'mobile' ? t.finance.bulkExport : undefined} onClick={exportCsv}><Download className="size-3.5" />{lay !== 'mobile' && t.finance.bulkExport}</Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button size={lay === 'mobile' ? 'icon-lg' : 'sm'} variant="ghost" aria-label={lay === 'mobile' ? t.finance.bulkAssign : undefined}><UserRound className="size-3.5" />{lay !== 'mobile' && <>{t.finance.bulkAssign}<ChevronDown className="size-3" /></>}</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" side="top">
              {APPROVERS.map((p) => (
                <DropdownMenuItem key={p} onSelect={() => { toast(t.finance.assigned(l(PEOPLE[p].name))); clear(); }}>
                  <Avatar name={l(PEOPLE[p].name)} seed={p} size={18} />{l(PEOPLE[p].name)}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      )}
      renderDetail={(doc, { close }) => <VoucherDetail doc={doc} onClose={close} onFull={onOpenFull ? () => { onOpenFull(doc); close(); } : undefined} />}
      detailTitle={(d) => d.number}
      detailWidth={variant === 'B' ? 520 : 560}
      detailModal={variant !== 'A'}
      rowActions={rowActions}
      card={card}
      totalsLabelColumn="number"
      currencyOrder={['IRR', 'EUR']}
      exportFileName="pax-finance-documents.csv"
      exportColumns={exportColumns}
      onExport={{ xlsx: () => toast(t.finance.exported('Excel')), pdf: () => toast(t.finance.exported('PDF')) }}
      pagination={{ pageSizes: [10, 25, 50], initialPageSize: 25 }}
      appearance={variant === 'A'
        ? { framed: true, headerBg: 'canvas', viewsStyle: 'tabs', toolbar: 'full', gutter: 'px-5' }
        : variant === 'B'
          ? { headerBg: 'surface', viewsStyle: 'menu', toolbar: 'compact', squareChips: true, footerHint: <span className="hidden items-center gap-1 md:flex"><Kbd>J</Kbd><Kbd>K</Kbd><Kbd>X</Kbd><Kbd>↵</Kbd>{t.finance.keyboardHint}</span> }
          : { headerBg: 'surface-2', gridLines: true, viewsStyle: 'menu', toolbar: 'minimal' }}
      header={headerSlot ? ({ views, exportMenu, layout: lay }) => headerSlot(variant === 'C' ? views : null, <>{variant === 'A' && exportMenu}{newBtn}</>, lay) : undefined}
      renderView={variant === 'C' && cView !== 'spreadsheet' && cView !== 'list'
        ? (rows, open) => (cView === 'board' ? <BoardView rows={rows} onOpen={(id) => open(rows.find((r) => r.id === id)!)} />
          : cView === 'calendar' ? <CalendarView rows={rows} onOpen={(id) => open(rows.find((r) => r.id === id)!)} />
            : <GanttView rows={rows} onOpen={(id) => open(rows.find((r) => r.id === id)!)} />)
        : undefined}
    />
  );
}

/* ---------------------------------------------------------------- voucher detail (sheet / full page) */

export function VoucherDetail({ doc, onClose, onFull, page }: { doc: FinanceDoc; onClose?: () => void; onFull?: () => void; page?: boolean }) {
  const { t, l, fmt } = useT();
  const { toast } = useShell();
  const full = useSheetPresentation() === 'fullscreen' && !page;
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
      <header className={cn('flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line py-1.5', full ? 'ps-1 pe-3' : 'px-4', page ? 'min-h-12' : 'min-h-11')}>
        {full && onClose && <SheetDismiss onClick={onClose} closeLabel={t.shell.closePanel} backLabel={t.common.back} />}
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
          {onFull && !full && <Tooltip content={t.finance.fullPage}><Button size="icon-sm" variant="ghost" aria-label={t.finance.fullPage} onClick={onFull}><Maximize2 className="size-4" /></Button></Tooltip>}
          {onClose && !full && <Tooltip content={t.shell.closePanel} shortcut="Esc"><Button size="icon-sm" variant="ghost" aria-label={t.shell.closePanel} onClick={onClose}><X className="size-4" /></Button></Tooltip>}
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

