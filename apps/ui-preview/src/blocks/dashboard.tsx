import { useEffect, useState, type ReactNode } from 'react';
import {
  ArrowDown, ArrowUp, ArrowUpRight, Bell, CircleCheck, CircleExclamationPoint, GripVertical, Info, Plus, TriangleExclamationPoint, X, Clock, ShieldCheck,
  TrendingDown, TrendingUp, Maximize2,
} from 'lucide-react';
import { ME, PEOPLE, PROJECTS, projectById } from '@/data/core';
import { ACTIVITY, AGING, ALERTS, APPROVALS, CASH_FLOW, INSIGHTS, KPI, TASKS, type Tone as DataTone } from '@/data/work';
import { CRITICAL } from '@/data/pc';
import { useT } from '@/lib/i18n';
import { usePrefs, type PageId } from '@/lib/prefs';
import { cn, useLayout } from '@pax/ui';
import { Avatar, Badge, Code, Progress } from '@pax/ui';
import { Button } from '@pax/ui';
import { Checkbox } from '@pax/ui';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuTrigger, Tooltip,
} from '@pax/ui';
import { BarChart, ChartTable, ChartViewToggle, HBars, Legend, SERIES, Sparkline, KpiTile as DsKpiTile, type ChartView } from '@pax/ui';
import { HealthBadge, IndexValue, ModuleIcon, toneIconClass } from './meta';
import { Panel } from './panel';
import { useShell } from '@/components/shell/context';
import { useCreateItems } from '@/components/shell/common';

/* Configurable dashboard: role-based and module-based widget sets, edit mode with drag-and-drop
   reordering, size per widget and an add-widget menu. Layout persists per option + role + module. */

export type WidgetId = 'kpis' | 'insights' | 'approvals' | 'activity' | 'quick' | 'projects' | 'cashflow' | 'aging' | 'alerts' | 'tasks' | 'critical' | 'hse';
export type WidgetSize = 'S' | 'M' | 'L';
export type DashRole = 'executive' | 'pm' | 'finance';
export type DashModule = 'overview' | 'finance' | 'project-controls' | 'hse-quality' | 'contracts';
export interface WidgetSlot { id: WidgetId; size: WidgetSize }

export const ALL_WIDGETS: WidgetId[] = ['kpis', 'insights', 'approvals', 'activity', 'quick', 'projects', 'cashflow', 'aging', 'alerts', 'tasks', 'critical', 'hse'];
export const DASH_MODULES: DashModule[] = ['overview', 'finance', 'project-controls', 'hse-quality', 'contracts'];

const w = (id: WidgetId, size: WidgetSize): WidgetSlot => ({ id, size });

const ROLE_SETS: Record<DashRole, WidgetSlot[]> = {
  executive: [w('kpis', 'L'), w('insights', 'M'), w('approvals', 'M'), w('projects', 'L'), w('cashflow', 'M'), w('aging', 'S'), w('alerts', 'S'), w('activity', 'M'), w('quick', 'S')],
  pm: [w('kpis', 'L'), w('insights', 'M'), w('tasks', 'M'), w('critical', 'L'), w('approvals', 'M'), w('hse', 'S'), w('alerts', 'S'), w('projects', 'L'), w('activity', 'M')],
  finance: [w('kpis', 'L'), w('approvals', 'L'), w('cashflow', 'M'), w('aging', 'M'), w('alerts', 'S'), w('tasks', 'S'), w('insights', 'S'), w('activity', 'L')],
};

const MODULE_SETS: Record<Exclude<DashModule, 'overview'>, WidgetSlot[]> = {
  finance: [w('cashflow', 'M'), w('aging', 'M'), w('approvals', 'L'), w('alerts', 'S'), w('activity', 'M')],
  'project-controls': [w('critical', 'L'), w('projects', 'L'), w('insights', 'M'), w('tasks', 'M')],
  'hse-quality': [w('hse', 'M'), w('alerts', 'M'), w('activity', 'L')],
  contracts: [w('approvals', 'M'), w('aging', 'M'), w('projects', 'L')],
};

const KPI_SET = new Set<WidgetId>(['kpis']);

export function useDashboardLayout(role: DashRole, mod: DashModule) {
  const { option } = usePrefs();
  const key = `pax-ui-preview:dash:${option}:${role}:${mod}`;
  const initial = () => (mod === 'overview' ? ROLE_SETS[role] : MODULE_SETS[mod]);
  const read = (): WidgetSlot[] => {
    try {
      return (JSON.parse(localStorage.getItem(key) ?? 'null') as WidgetSlot[] | null) ?? initial();
    } catch {
      return initial();
    }
  };
  const [slots, setSlots] = useState<WidgetSlot[]>(read);
  useEffect(() => setSlots(read()), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (next: WidgetSlot[]) => {
    setSlots(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return {
    slots,
    move: (from: number, to: number) => {
      const next = [...slots];
      const [it] = next.splice(from, 1);
      next.splice(to, 0, it);
      save(next);
    },
    resize: (i: number, size: WidgetSize) => save(slots.map((s, j) => (j === i ? { ...s, size } : s))),
    remove: (i: number) => save(slots.filter((_, j) => j !== i)),
    add: (id: WidgetId) => save([...slots, { id, size: 'M' }]),
    reset: () => { localStorage.removeItem(key); setSlots(initial()); },
    missing: ALL_WIDGETS.filter((id) => !slots.some((s) => s.id === id)),
  };
}

const SPAN: Record<WidgetSize, string> = { S: 'col-span-12 md:col-span-6 xl:col-span-4', M: 'col-span-12 xl:col-span-6', L: 'col-span-12' };

export function DashboardBoard({ role, mod, editing }: { role: DashRole; mod: DashModule; editing: boolean }) {
  const layout = useDashboardLayout(role, mod);
  const { t } = useT();
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const { option } = usePrefs();
  // drag and drop is mouse-only: phones and tablets get explicit move buttons
  const touch = useLayout() !== 'desktop';
  return (
    <div className={cn('grid grid-cols-12', option === 'B' ? 'gap-3' : 'gap-3')}>
      {layout.slots.map((s, i) => (
        <div
          key={s.id}
          className={cn(SPAN[s.size], 'relative min-w-0', editing && 'rounded-lg outline-1 outline-dashed outline-offset-2 outline-line-strong', over === i && drag !== i && 'outline-2 outline-focus')}
          draggable={editing}
          onDragStart={(e) => { setDrag(i); e.dataTransfer.effectAllowed = 'move'; }}
          onDragOver={(e) => { if (drag !== null) { e.preventDefault(); setOver(i); } }}
          onDragLeave={() => setOver(null)}
          onDrop={(e) => { e.preventDefault(); if (drag !== null && drag !== i) layout.move(drag, i); setDrag(null); setOver(null); }}
          onDragEnd={() => { setDrag(null); setOver(null); }}
        >
          {editing && (
            <div className="absolute -top-3 end-2 z-10 flex items-center gap-0.5 rounded-md border border-line bg-surface p-0.5 shadow-float">
              <Tooltip content={t.dashboard.drag}>
                <span className="flex size-6 cursor-grab items-center justify-center rounded-sm text-fg-2 hover:bg-surface-2" aria-label={t.dashboard.drag} role="button" tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowUp' && i > 0) layout.move(i, i - 1);
                    if (e.key === 'ArrowDown' && i < layout.slots.length - 1) layout.move(i, i + 1);
                  }}>
                  <GripVertical className="size-3.5" />
                </span>
              </Tooltip>
              {touch && (
                <>
                  <Button variant="ghost" size="icon-xs" aria-label={t.common.moveUp} disabled={i === 0} onClick={() => layout.move(i, i - 1)}><ArrowUp className="size-3.5" /></Button>
                  <Button variant="ghost" size="icon-xs" aria-label={t.common.moveDown} disabled={i === layout.slots.length - 1} onClick={() => layout.move(i, i + 1)}><ArrowDown className="size-3.5" /></Button>
                </>
              )}
              {!KPI_SET.has(s.id) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="xs" aria-label={t.dashboard.size}><Maximize2 className="size-3.5" />{s.size}</Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>{t.dashboard.size}</DropdownMenuLabel>
                    <DropdownMenuRadioGroup value={s.size} onValueChange={(v) => layout.resize(i, v as WidgetSize)}>
                      <DropdownMenuRadioItem value="S">{t.dashboard.sizeS}</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="M">{t.dashboard.sizeM}</DropdownMenuRadioItem>
                      <DropdownMenuRadioItem value="L">{t.dashboard.sizeL}</DropdownMenuRadioItem>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
              <Tooltip content={t.dashboard.removeWidget}>
                <Button variant="ghost" size="icon-xs" aria-label={t.dashboard.removeWidget} onClick={() => layout.remove(i)}><X className="size-3.5" /></Button>
              </Tooltip>
            </div>
          )}
          <Widget id={s.id} size={s.size} />
        </div>
      ))}
      {editing && (
        <div className="col-span-12 flex items-center gap-2 rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-sm text-fg-2">
          <span className="flex-1">{t.dashboard.editHint}</span>
          <Button variant="ghost" size="sm" onClick={layout.reset}>{t.dashboard.resetLayout}</Button>
          <AddWidgetMenu missing={layout.missing} onAdd={layout.add} />
        </div>
      )}
    </div>
  );
}

export function AddWidgetMenu({ missing, onAdd }: { missing: WidgetId[]; onAdd: (id: WidgetId) => void }) {
  const { t } = useT();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="sm"><Plus className="size-3.5" />{t.dashboard.addWidget}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>{t.dashboard.addWidget}</DropdownMenuLabel>
        {missing.length === 0 && <div className="px-2 py-2 text-sm text-fg-2">{t.dashboard.allAdded}</div>}
        {missing.map((id) => (
          <DropdownMenuItem key={id} onSelect={() => onAdd(id)}>
            <Plus />
            <span className="flex flex-col">
              <span>{t.dashboard.w[id]}</span>
              <span className="text-xs text-fg-2">{t.dashboard.wDesc[id]}</span>
            </span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/* ---------------------------------------------------------------- widgets */

export function Widget({ id, size }: { id: WidgetId; size: WidgetSize }) {
  const { t } = useT();
  const { go } = usePrefs();
  const more = (page: PageId) => (
    <Button variant="ghost" size="xs" onClick={() => go(page)} className="text-xs">{t.common.viewAll}<ArrowUpRight className="size-3 flip-rtl" /></Button>
  );
  switch (id) {
    case 'kpis': return <KpiStrip />;
    case 'insights': return <Panel title={t.dashboard.w.insights} meta={INSIGHTS.length} flush><InsightList /></Panel>;
    case 'approvals': return <Panel title={t.dashboard.w.approvals} meta={APPROVALS.length} actions={more('finance')} flush><ApprovalList limit={size === 'L' ? 6 : 4} /></Panel>;
    case 'activity': return <Panel title={t.dashboard.w.activity} flush><ActivityFeed limit={size === 'L' ? 7 : 5} /></Panel>;
    case 'quick': return <Panel title={t.dashboard.w.quick}><QuickActions /></Panel>;
    case 'projects': return <Panel title={t.dashboard.w.projects} meta={PROJECTS.length} actions={more('project')} flush><ProjectTable /></Panel>;
    case 'cashflow': return <Panel title={t.dashboard.w.cashflow} meta={t.common.billionIrr}><CashFlow /></Panel>;
    case 'aging': return <Panel title={t.dashboard.w.aging} meta={t.common.billionIrr}><Aging /></Panel>;
    case 'alerts': return <Panel title={t.dashboard.w.alerts} meta={ALERTS.length} flush><AlertList /></Panel>;
    case 'tasks': return <Panel title={t.dashboard.w.tasks} meta={TASKS.filter((x) => !x.done).length} flush><TaskList /></Panel>;
    case 'critical': return <Panel title={t.dashboard.w.critical} actions={more('pc')} flush><CriticalMini /></Panel>;
    case 'hse': return <Panel title={t.dashboard.w.hse}><HseSummary /></Panel>;
  }
}

function KpiTile({ label, value, sub, icon, tone, spark, onClick }: { label: string; value: ReactNode; sub: ReactNode; icon?: ReactNode; tone?: DataTone; spark?: number[]; onClick?: () => void }) {
  const { option } = usePrefs();
  if (option === 'A') return <DsKpiTile label={label} value={value} sub={sub} icon={icon} tone={tone} onClick={onClick} />;
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'group flex min-w-0 flex-col items-start gap-1 text-start outline-none focus-visible:outline-2 focus-visible:outline-focus',
        option === 'B' && 'px-3 py-2.5 hover:bg-surface-2',
        option === 'C' && 'rounded-md border border-line bg-surface px-3 py-2.5 hover:bg-surface-2',
      )}
    >
      <span className="w-full truncate text-xs text-fg-2">{label}</span>
      <span className="flex w-full min-w-0 items-center gap-2">
        <span className={cn('num min-w-0 truncate font-semibold tracking-[-0.01em] text-fg', option === 'B' ? 'text-lg' : 'text-xl')}>{value}</span>
        {spark && <span className="ms-auto hidden min-[1400px]:block"><Sparkline values={spark} width={44} height={18} /></span>}
      </span>
      <span className={cn('flex w-full min-w-0 items-center gap-1 text-xs', tone ? toneIconClass(tone) : 'text-fg-2')}>
        {icon}
        <span className="truncate">{sub}</span>
      </span>
    </button>
  );
}

function Money({ v }: { v: number }) {
  const { fmt } = useT();
  return <>{fmt.compact(v)} <span className="text-xs font-normal text-fg-2">{fmt.cur('IRR')}</span></>;
}

export function KpiStrip() {
  const { t, fmt } = useT();
  const { go, option } = usePrefs();
  const k = t.dashboard.kpi;
  const tiles = [
    <KpiTile key="p" label={k.activeProjects} value={fmt.num(KPI.activeProjects)} sub={k.onHold(fmt.num(KPI.onHold))} onClick={() => go('project')} spark={option === 'C' ? [3, 4, 4, 5, 5, 5] : undefined} />,
    <KpiTile key="g" label={k.progress} value={fmt.pct(KPI.portfolioProgress, 1)} sub={k.vsPlan(fmt.pct(KPI.portfolioPlanned, 1))} tone="warning" icon={<TrendingDown className="size-3.5" />} onClick={() => go('pc')} spark={option === 'C' ? [38, 41, 43, 45, 48, 49.7] : undefined} />,
    <KpiTile key="c" label={k.cash} value={<Money v={KPI.cashIrr} />} sub={`${fmt.signedPct(KPI.cashDelta)} ${k.vsLastMonth}`} tone="warning" icon={<TrendingDown className="size-3.5" />} onClick={() => go('finance')} spark={option === 'C' ? [290, 301, 296, 335, 326, 312] : undefined} />,
    <KpiTile key="o" label={k.overdue} value={<Money v={KPI.overdue} />} sub={k.invoices(fmt.num(KPI.overdueInvoices))} tone="danger" icon={<CircleExclamationPoint className="size-3.5" />} onClick={() => go('finance')} spark={option === 'C' ? [150, 158, 171, 166, 182, 193] : undefined} />,
    <KpiTile key="a" label={k.approvals} value={fmt.num(KPI.pendingApprovals)} sub={k.mine(fmt.num(KPI.myApprovals))} tone="info" icon={<Clock className="size-3.5" />} onClick={() => go('record')} />,
    <KpiTile key="h" label={k.incidents} value={fmt.num(KPI.incidentsMtd)} sub={k.ltiFree(fmt.num(KPI.ltiFreeDays))} tone="success" icon={<ShieldCheck className="size-3.5" />} />,
  ];
  if (option === 'B') {
    return <div className="grid grid-cols-2 divide-line overflow-hidden rounded-md border border-line bg-surface md:grid-cols-3 xl:grid-cols-6 xl:divide-x rtl:xl:divide-x-reverse">{tiles}</div>;
  }
  return <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">{tiles}</div>;
}

const TONE_ICON = { danger: TriangleExclamationPoint, warning: CircleExclamationPoint, info: Info, success: CircleCheck, neutral: Bell } as const;

export function InsightList() {
  const { l } = useT();
  const { go } = usePrefs();
  return (
    <ul className="divide-y divide-line">
      {INSIGHTS.map((i) => {
        const I = TONE_ICON[i.tone];
        return (
          <li key={i.id} className="flex items-center gap-2.5 px-3 py-2">
            <I className={cn('size-4 shrink-0', toneIconClass(i.tone))} strokeWidth={1.75} />
            <span className="min-w-0 flex-1 text-sm text-fg">{l(i.text)}</span>
            <Button size="xs" variant="secondary" onClick={() => go(i.target)}>{l(i.action)}</Button>
          </li>
        );
      })}
    </ul>
  );
}

export function ApprovalList({ limit = 6, dense }: { limit?: number; dense?: boolean }) {
  const { t, l, fmt } = useT();
  const { go, option } = usePrefs();
  const { toast } = useShell();
  const [done, setDone] = useState<string[]>([]);
  const items = APPROVALS.filter((a) => !done.includes(a.id)).slice(0, limit);
  return (
    <ul className="divide-y divide-line">
      {items.map((a) => (
        <li key={a.id} className={cn('flex items-center gap-2.5 px-3', dense ? 'py-1.5' : 'py-2')}>
          <ModuleIcon id={a.module} className="text-fg-2" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-medium text-fg">{l(a.title)}</span>
              {a.urgent && <Badge tone="danger">{t.common.urgent}</Badge>}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-fg-2">
              <Code>{a.number}</Code>
              <span aria-hidden>·</span>
              <span className="truncate">{l(a.step)}</span>
              <span aria-hidden>·</span>
              <span className="shrink-0">{t.common.waiting(fmt.ago(a.since))}</span>
            </div>
          </div>
          {a.amount !== undefined && a.currency && (
            <span className="num hidden shrink-0 text-end text-sm font-medium text-fg sm:block">
              {fmt.moneyCompact(a.amount, a.currency)}
            </span>
          )}
          <div className="flex shrink-0 items-center gap-1">
            <Button size="xs" variant="ghost" onClick={() => go(a.target)}>{t.common.review}</Button>
            <Button size="xs" variant={option === 'B' ? 'secondary' : 'primary'} onClick={() => { setDone((d) => [...d, a.id]); toast(`${t.common.approve}: ${a.number}`); }}>{t.common.approve}</Button>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function ActivityFeed({ limit = 6 }: { limit?: number }) {
  const { l, fmt } = useT();
  return (
    <ul className="py-1">
      {ACTIVITY.slice(0, limit).map((a) => (
        <li key={a.id} className="flex items-center gap-2 px-3 py-1.5 text-sm">
          <Avatar name={l(PEOPLE[a.actor].name)} seed={a.actor} size={20} />
          <span className="min-w-0 flex-1 truncate">
            <span className="font-medium text-fg">{l(PEOPLE[a.actor].name)}</span>{' '}
            <span className="text-fg-2">{l(a.verb)}</span>{' '}
            <span className="text-fg">{l(a.objectLabel)}</span>{' '}
            <Code className="text-xs text-fg-2">{a.object}</Code>
          </span>
          <span className="shrink-0 text-xs text-fg-2">{fmt.ago(a.at)}</span>
        </li>
      ))}
    </ul>
  );
}

export function QuickActions() {
  const items = useCreateItems();
  const { t } = useT();
  const { toast } = useShell();
  return (
    <div className="grid grid-cols-2 gap-1.5">
      {items.slice(0, 6).map((it) => (
        <Button key={it.id} variant="secondary" size="sm" className="justify-start" onClick={() => toast(`${t.common.new}: ${it.label}`)}>
          <it.icon className="size-3.5 text-fg-2" />
          <span className="truncate">{it.label}</span>
        </Button>
      ))}
    </div>
  );
}

export function ProjectTable({ onOpen }: { onOpen?: (id: string) => void }) {
  const { t, l, fmt } = useT();
  const { go, option } = usePrefs();
  const { setProjectId } = useShell();
  const c = t.dashboard.col;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm" style={{ fontSize: 'var(--fs-table)' }}>
        <thead>
          <tr className="h-8 border-b border-line text-start text-xs text-fg-2">
            <th className="ps-3 text-start font-medium">{c.project}</th>
            <th className="text-start font-medium">{c.manager}</th>
            <th className="w-48 text-start font-medium">{c.progress}</th>
            <th className="text-end font-medium">{c.spi}</th>
            <th className="text-end font-medium">{c.cpi}</th>
            <th className="ps-4 text-start font-medium">{c.health}</th>
            <th className="pe-3 text-end font-medium">{c.finish}</th>
          </tr>
        </thead>
        <tbody>
          {PROJECTS.map((p) => (
            <tr key={p.id} className="h-row cursor-default border-b border-line last:border-0 hover:bg-surface-2" onClick={() => { setProjectId(p.id); onOpen ? onOpen(p.id) : go('project'); }}>
              <td className="ps-3">
                <div className="flex items-center gap-2">
                  <span className="truncate font-medium text-fg">{l(p.name)}</span>
                  <Code className="text-xs text-fg-2">{p.code}</Code>
                </div>
              </td>
              <td><span className="flex items-center gap-1.5 text-fg-2"><Avatar name={l(PEOPLE[p.manager].name)} seed={p.manager} size={18} /><span className="truncate">{l(PEOPLE[p.manager].name)}</span></span></td>
              <td>
                <div className="flex items-center gap-2 pe-3">
                  <Progress value={p.progress} marker={p.planned} tone={option === 'B' ? 'neutral' : p.progress + 2 < p.planned ? 'warning' : 'accent'} className="flex-1" />
                  <span className="num w-12 text-end text-xs text-fg">{fmt.pct(p.progress, 1)}</span>
                </div>
              </td>
              <td className="text-end"><IndexValue v={p.spi} fmt2={fmt.dec2} /></td>
              <td className="text-end"><IndexValue v={p.cpi} fmt2={fmt.dec2} /></td>
              <td className="ps-4"><HealthBadge health={p.health} t={t} /></td>
              <td className="num pe-3 text-end text-fg-2">{fmt.date(p.finish)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function CashFlow() {
  const { t, fmt } = useT();
  const totIn = CASH_FLOW.reduce((s, r) => s + r.in, 0);
  const totOut = CASH_FLOW.reduce((s, r) => s + r.out, 0);
  const [view, setView] = useState<ChartView>('chart');
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        {view === 'chart' && <Legend items={[{ label: t.dashboard.cashIn, color: SERIES[0] }, { label: t.dashboard.cashOut, color: SERIES[1] }]} />}
        <ChartViewToggle value={view} onChange={setView} labels={{ group: t.common.showAs, chart: t.common.chart, table: t.common.table }} />
        <span className="ms-auto flex items-center gap-1 text-xs text-fg-2">
          {t.dashboard.net}
          <span className={cn('num font-medium', totIn - totOut >= 0 ? 'text-success' : 'text-danger')}>
            {totIn - totOut >= 0 ? <TrendingUp className="inline size-3.5" /> : <TrendingDown className="inline size-3.5" />} {fmt.num(totIn - totOut)}
          </span>
        </span>
      </div>
      {view === 'table' ? (
        <ChartTable caption={t.dashboard.w.cashflow} head={[t.common.month, t.dashboard.cashIn, t.dashboard.cashOut, t.dashboard.net]}
          rows={CASH_FLOW.map((r) => ({ label: fmt.month(r.m), values: [fmt.num(r.in), fmt.num(r.out), fmt.num(r.in - r.out)] }))} />
      ) : (
      <BarChart
        ariaLabel={t.dashboard.w.cashflow}
        data={CASH_FLOW.map((r) => ({ x: r.m, values: [r.in, r.out] }))}
        series={[t.dashboard.cashIn, t.dashboard.cashOut]}
        xLabel={fmt.month}
        yFormat={fmt.num}
        valueFormat={(v) => `${fmt.num(v)} ${t.common.billionIrr}`}
        height={176}
      />
      )}
    </div>
  );
}

export function Aging() {
  const { t, fmt } = useT();
  const total = AGING.reduce((s, a) => s + a.v, 0);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-baseline gap-2">
        <span className="num text-xl font-semibold">{fmt.num(total)}</span>
        <span className="text-xs text-fg-2">{t.dashboard.agingTotal}</span>
      </div>
      <HBars rows={AGING.map((a) => ({ label: t.dashboard.aging[a.key], value: a.v, emphasis: a.key !== 'current' }))} valueFormat={fmt.num} color={SERIES[2]} />
    </div>
  );
}

export function AlertList() {
  const { l } = useT();
  return (
    <ul className="divide-y divide-line">
      {ALERTS.map((a) => {
        const I = TONE_ICON[a.tone];
        return (
          <li key={a.id} className="flex items-start gap-2.5 px-3 py-2">
            <I className={cn('mt-0.5 size-4 shrink-0', toneIconClass(a.tone))} strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="text-sm text-fg">{l(a.title)}</p>
              <p className="text-xs text-fg-2">{l(a.meta)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function TaskList() {
  const { t, l, fmt } = useT();
  const [done, setDone] = useState<string[]>(TASKS.filter((x) => x.done).map((x) => x.id));
  return (
    <ul className="py-1">
      {TASKS.map((tk) => {
        const isDone = done.includes(tk.id);
        const overdue = !isDone && tk.due <= '2026-11-26';
        return (
          <li key={tk.id} className="flex h-row items-center gap-2.5 px-3 hover:bg-surface-2">
            <Checkbox checked={isDone} onCheckedChange={(v) => setDone((d) => (v ? [...d, tk.id] : d.filter((x) => x !== tk.id)))} aria-label={l(tk.title)} />
            <span className={cn('min-w-0 flex-1 truncate text-sm', isDone ? 'text-fg-2 line-through' : 'text-fg')}>{l(tk.title)}</span>
            {tk.projectId && <span className="hidden truncate text-xs text-fg-2 sm:inline">{l(projectById(tk.projectId).short)}</span>}
            <span className={cn('num shrink-0 text-xs', overdue ? 'font-medium text-danger' : 'text-fg-2')}>
              {overdue && <Clock className="me-0.5 inline size-3" />}{tk.due === '2026-11-26' ? t.common.today : fmt.dateShort(tk.due)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function CriticalMini() {
  const { t, l, fmt } = useT();
  const c = t.pc.col;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm" style={{ fontSize: 'var(--fs-table)' }}>
        <thead>
          <tr className="h-8 border-b border-line text-xs text-fg-2">
            <th className="ps-3 text-start font-medium">{c.activity}</th>
            <th className="text-start font-medium">{c.finish}</th>
            <th className="text-end font-medium">{c.float}</th>
            <th className="pe-3 text-end font-medium">{c.slip}</th>
          </tr>
        </thead>
        <tbody>
          {CRITICAL.slice(0, 5).map((a) => (
            <tr key={a.id} className="h-row border-b border-line last:border-0">
              <td className="ps-3"><span className="flex items-center gap-2"><Code className="text-xs text-fg-2">{a.id}</Code><span className="truncate">{l(a.name)}</span></span></td>
              <td className="num text-fg-2">{fmt.dateShort(a.finish)}</td>
              <td className="num text-end">{t.common.days(fmt.num(a.float))}</td>
              <td className={cn('num pe-3 text-end font-medium', a.slip > 5 ? 'text-danger' : a.slip > 0 ? 'text-warning' : 'text-fg-2')}>
                {a.slip > 0 ? `+${t.common.days(fmt.num(a.slip))}` : '—'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function HseSummary() {
  const { t, fmt } = useT();
  const h = t.dashboard.hse;
  const cells: Array<[string, number, DataTone]> = [[h.incidents, 2, 'warning'], [h.nearMiss, 5, 'info'], [h.inspections, 18, 'success'], [h.openNcr, 4, 'danger']];
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-4 gap-2">
        {cells.map(([label, v, tone]) => (
          <div key={label} className="min-w-0">
            <p className="num text-lg font-semibold">{fmt.num(v)}</p>
            <p className="flex items-center gap-1 truncate text-xs text-fg-2"><span className={cn('size-1.5 rounded-full', { warning: 'bg-warning', info: 'bg-info', success: 'bg-success', danger: 'bg-danger', neutral: 'bg-neutral' }[tone])} />{label}</p>
          </div>
        ))}
      </div>
      <p className="flex items-center gap-1.5 text-xs text-fg-2"><ShieldCheck className="size-3.5 text-success" />{t.dashboard.kpi.ltiFree(fmt.num(KPI.ltiFreeDays))}</p>
    </div>
  );
}

export function greetingName() {
  return PEOPLE[ME].name;
}

