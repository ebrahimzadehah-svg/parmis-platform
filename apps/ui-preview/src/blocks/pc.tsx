import { CircleCheck, CircleExclamationPoint, Ban, TrendingDown, TrendingUp } from 'lucide-react';
import { PEOPLE } from '@/data/core';
import { CRITICAL, EVM, LOOK_AHEAD, MILESTONES, SLIP_AREAS, SLIP_MONTHS, S_CURVE, GANTT } from '@/data/pc';
import { useT } from '@/lib/i18n';
import { usePrefs } from '@/lib/prefs';
import { cn } from '@pax/ui';
import { daysBetween } from '@/lib/format';
import { Avatar, Badge, Code, Progress } from '@pax/ui';
import { ChartTable, ChartViewToggle, Legend, LineChart, SERIES, useLayout, type ChartView } from '@pax/ui';
import { useState } from 'react';
import { MsBadge } from './meta';
import { Panel } from './panel';

/* Project Controls building blocks (Sample Office Tower). */

export function SCurve({ height = 240 }: { height?: number }) {
  const { t, fmt } = useT();
  const [view, setView] = useState<ChartView>('chart');
  const mobile = useLayout() === 'mobile';
  const now = S_CURVE.findIndex((r) => r.forecast !== undefined);
  const legend = <Legend items={[{ label: t.pc.planned, color: SERIES[0] }, { label: t.pc.actual, color: SERIES[1] }, { label: t.pc.forecast, color: SERIES[2], dashed: true }]} />;
  const toggle = <ChartViewToggle value={view} onChange={setView} labels={{ group: t.common.showAs, chart: t.common.chart, table: t.common.table }} />;
  const pct = (v: number | undefined) => (v === undefined ? '—' : fmt.pct(v, 1));
  return (
    <Panel title={t.pc.scurve} meta={mobile ? undefined : t.pc.cumulative} actions={<>{!mobile && view === 'chart' && legend}{toggle}</>}>
      {mobile && view === 'chart' && <div className="mb-2">{legend}</div>}
      {view === 'table' ? (
        <ChartTable caption={t.pc.scurve} className="max-h-72 overflow-y-auto" head={[t.common.month, t.pc.planned, t.pc.actual, t.pc.forecast]}
          rows={S_CURVE.map((r) => ({ label: fmt.monthYear(r.m), values: [pct(r.planned), pct(r.actual), pct(r.forecast)] }))} />
      ) : (
      <LineChart
        ariaLabel={t.pc.scurve}
        xs={S_CURVE.map((r) => r.m)}
        series={[
          { label: t.pc.planned, values: S_CURVE.map((r) => r.planned) },
          { label: t.pc.actual, values: S_CURVE.map((r) => r.actual) },
          { label: t.pc.forecast, values: S_CURVE.map((r) => r.forecast), dashed: true },
        ]}
        xLabel={fmt.monthYear}
        xTickEvery={4}
        yFormat={(v) => fmt.num(v)}
        valueFormat={(v) => fmt.pct(v, 1)}
        marker={{ index: now, label: t.common.today }}
        yMax={100}
        height={height}
      />
      )}
    </Panel>
  );
}

export function EvmTiles({ columns = 6 }: { columns?: 4 | 6 }) {
  const { t, fmt } = useT();
  const { option } = usePrefs();
  const sv = EVM.ev - EVM.pv;
  const cv = EVM.ev - EVM.ac;
  const slipDays = daysBetween(EVM.finishBaseline, EVM.finishForecast);
  const b = (v: number) => <>{fmt.dec1(v / 1e9)} <span className="text-xs font-normal text-fg-2">{t.common.billionIrr}</span></>;
  const tiles: Array<{ label: string; value: React.ReactNode; sub: string; tone: 'success' | 'warning' | 'danger'; up: boolean }> = [
    { label: t.pc.spi, value: fmt.dec2(EVM.spi), sub: t.pc.prev(fmt.dec2(EVM.spiPrev)), tone: EVM.spi >= 1 ? 'success' : EVM.spi >= 0.95 ? 'warning' : 'danger', up: EVM.spi >= EVM.spiPrev },
    { label: t.pc.cpi, value: fmt.dec2(EVM.cpi), sub: t.pc.prev(fmt.dec2(EVM.cpiPrev)), tone: EVM.cpi >= 1 ? 'success' : 'warning', up: EVM.cpi >= EVM.cpiPrev },
    { label: t.pc.sv, value: b(sv), sub: t.pc.behind, tone: 'warning', up: false },
    { label: t.pc.cv, value: b(cv), sub: t.pc.underBudget, tone: 'success', up: true },
    { label: t.pc.eac, value: b(EVM.eac), sub: `BAC ${fmt.dec1(EVM.bac / 1e9)}`, tone: 'success', up: true },
    { label: t.pc.finish, value: fmt.date(EVM.finishForecast), sub: `${t.pc.baselineFinish(fmt.date(EVM.finishBaseline))} · +${t.common.days(fmt.num(slipDays))}`, tone: 'danger', up: false },
  ];
  const toneCls = { success: 'text-success', warning: 'text-warning', danger: 'text-danger' };
  return (
    <div className={cn('grid gap-3', columns === 6 ? 'grid-cols-2 md:grid-cols-3 min-[1500px]:grid-cols-6' : 'grid-cols-2 xl:grid-cols-4', option === 'B' && 'gap-0 divide-line overflow-hidden rounded-md border border-line bg-surface min-[1500px]:divide-x rtl:min-[1500px]:divide-x-reverse')}>
      {tiles.map((x) => (
        <div key={x.label} className={cn('min-w-0 px-3 py-2.5', option !== 'B' && 'rounded-lg border border-line bg-surface', option === 'C' && 'rounded-md')}>
          <p className="truncate text-xs text-fg-2">{x.label}</p>
          <p className={cn('num mt-0.5 truncate font-semibold tracking-[-0.01em]', option === 'B' ? 'text-lg' : 'text-xl')}>{x.value}</p>
          <p className={cn('mt-0.5 flex items-center gap-1 truncate text-xs', toneCls[x.tone])}>
            {x.up ? <TrendingUp className="size-3.5 shrink-0" /> : <TrendingDown className="size-3.5 shrink-0" />}<span className="truncate">{x.sub}</span>
          </p>
        </div>
      ))}
    </div>
  );
}

export function CriticalTable() {
  const { t, l, fmt } = useT();
  const c = t.pc.col;
  return (
    <Panel title={t.pc.critical} meta={fmt.num(CRITICAL.length)} flush>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px]" style={{ fontSize: 'var(--fs-table)' }}>
          <thead>
            <tr className="h-8 border-b border-line text-xs text-fg-2">
              <th className="ps-3 text-start font-medium">{c.activity}</th>
              <th className="text-start font-medium">{c.wbs}</th>
              <th className="text-start font-medium">{c.start}</th>
              <th className="text-start font-medium">{c.finish}</th>
              <th className="text-end font-medium">{c.float}</th>
              <th className="w-28 ps-4 text-start font-medium">{c.pct}</th>
              <th className="text-end font-medium">{c.slip}</th>
              <th className="pe-3 ps-4 text-start font-medium">{c.owner}</th>
            </tr>
          </thead>
          <tbody>
            {CRITICAL.map((a) => (
              <tr key={a.id} className="h-row border-b border-line last:border-0 hover:bg-surface-2">
                <td className="ps-3"><span className="flex min-w-0 items-center gap-2"><Code className="text-xs text-fg-2">{a.id}</Code><span className="truncate font-medium">{l(a.name)}</span></span></td>
                <td><Code className="text-fg-2">{a.wbs}</Code></td>
                <td className="num text-fg-2">{fmt.dateShort(a.start)}</td>
                <td className="num text-fg-2">{fmt.dateShort(a.finish)}</td>
                <td className="text-end">
                  <span className={cn('num inline-flex h-5 items-center rounded-sm px-1.5 text-xs font-medium', a.float === 0 ? 'bg-danger-soft text-danger' : 'bg-warning-soft text-warning')}>{t.common.days(fmt.num(a.float))}</span>
                </td>
                <td className="ps-4"><span className="flex items-center gap-2"><Progress value={a.pct} className="w-14" /><span className="num text-xs">{fmt.pct(a.pct)}</span></span></td>
                <td className={cn('num text-end font-medium', a.slip > 5 ? 'text-danger' : a.slip > 0 ? 'text-warning' : 'text-fg-2')}>{a.slip > 0 ? `+${t.common.days(fmt.num(a.slip))}` : '—'}</td>
                <td className="pe-3 ps-4"><span className="flex items-center gap-1.5 text-fg-2"><Avatar name={l(PEOPLE[a.owner].name)} seed={a.owner} size={18} /><span className="truncate">{l(PEOPLE[a.owner].name)}</span></span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function MilestoneList({ compact }: { compact?: boolean }) {
  const { t, l, fmt } = useT();
  return (
    <Panel title={t.pc.milestones} meta={fmt.num(MILESTONES.length)} flush>
      <ul className="divide-y divide-line">
        {MILESTONES.map((m) => {
          const v = daysBetween(m.baseline, m.forecast);
          return (
            <li key={m.id} className="flex h-row items-center gap-2 px-3 text-sm">
              <span aria-hidden className="size-2 shrink-0 rotate-45 border border-fg-2" />
              <Code className="text-xs text-fg-2">{m.id}</Code>
              <span className="min-w-0 flex-1 truncate">{l(m.name)}</span>
              {!compact && <span className="num hidden text-xs text-fg-2 md:inline">{fmt.dateShort(m.forecast)}</span>}
              <span className={cn('num w-12 text-end text-xs', v > 0 ? 'text-warning' : 'text-fg-2')}>{v > 0 ? `+${fmt.num(v)}` : fmt.num(v)}</span>
              <MsBadge status={m.status} t={t} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

/** Sequential single-hue heatmap (chart-3); every cell also prints its value, so colour is never the only cue. */
export function SlipHeatmap() {
  const { t, l, fmt, lang } = useT();
  const max = Math.max(...SLIP_AREAS.flatMap((a) => a.values));
  const rtl = lang === 'fa';
  const label = (a: (typeof SLIP_AREAS)[number]) => (
    <th scope="row" dir={rtl ? 'rtl' : 'ltr'} className={cn('max-w-40 truncate font-normal text-fg-2', rtl ? 'ps-2 text-start' : 'pe-2 text-start')}>
      <span className="flex items-center gap-1.5"><Code>{a.wbs}</Code><span className="truncate">{l(a.name)}</span></span>
    </th>
  );
  return (
    <Panel title={t.pc.heatmap} meta={t.pc.heatLegend}>
      <div className="overflow-x-auto">
        {/* the table is LTR so months run left-to-right in Persian too; the row labels sit on the reading side */}
        <table dir="ltr" className="w-full min-w-[380px] border-separate border-spacing-0.5 text-xs">
          <thead>
            <tr>
              {!rtl && <th className="w-36" />}
              {SLIP_MONTHS.map((m) => <th key={m} className="h-6 font-medium text-fg-2">{fmt.month(m)}</th>)}
              {rtl && <th className="w-36" />}
            </tr>
          </thead>
          <tbody>
            {SLIP_AREAS.map((a) => (
              <tr key={a.wbs}>
                {!rtl && label(a)}
                {a.values.map((v, i) => (
                  <td key={i} className="h-7 min-w-9 rounded-sm text-center"
                    title={`${l(a.name)} · ${fmt.month(SLIP_MONTHS[i])}: ${t.common.days(fmt.num(v))}`}
                    style={{ background: v === 0 ? 'var(--surface-2)' : `color-mix(in oklab, var(--chart-3) ${18 + (v / max) * 72}%, var(--surface))`, color: v / max > 0.55 ? '#fff' : 'var(--fg)' }}>
                    <span className="num font-medium">{v === 0 ? '·' : fmt.num(v)}</span>
                  </td>
                ))}
                {rtl && label(a)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function LookAheadList() {
  const { t, l, fmt } = useT();
  const from = '2026-11-26';
  const span = 14;
  const pos = (d: string) => Math.max(0, Math.min(100, (daysBetween(from, d) / span) * 100));
  const ready = {
    ready: { tone: 'success' as const, icon: <CircleCheck strokeWidth={2} />, label: t.status.ready },
    constraint: { tone: 'warning' as const, icon: <CircleExclamationPoint strokeWidth={2} />, label: t.status.constraint },
    blocked: { tone: 'danger' as const, icon: <Ban strokeWidth={2} />, label: t.status.blocked },
  };
  return (
    <Panel title={t.pc.lookahead} meta={`${fmt.dateShort(from)} – ${fmt.dateShort('2026-12-10')}`} flush>
      <ul className="divide-y divide-line">
        {LOOK_AHEAD.map((a) => (
          <li key={a.id} className="grid h-row grid-cols-[minmax(0,1fr)_120px_96px] items-center gap-3 px-3 text-sm md:grid-cols-[minmax(0,1fr)_150px_minmax(120px,200px)_96px]">
            <span className="flex min-w-0 items-center gap-2"><Code className="text-xs text-fg-2">{a.id}</Code><span className="truncate">{l(a.name)}</span></span>
            <span className="truncate text-xs text-fg-2">{l(a.crew)}</span>
            <span dir="ltr" className="relative hidden h-3 rounded-sm bg-surface-2 md:block">
              <span className="absolute inset-y-0 rounded-sm bg-chart-2" style={{ left: `${pos(a.start)}%`, width: `${Math.max(4, pos(a.finish) - pos(a.start))}%` }} title={`${fmt.date(a.start)} – ${fmt.date(a.finish)}`} />
            </span>
            <Badge tone={ready[a.ready].tone} icon={ready[a.ready].icon}>{ready[a.ready].label}</Badge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** Compact Gantt for the project workspace: WBS level 2, months LTR, today line. */
export function MiniGantt({ from = '2025-03-01', to = '2027-09-30', label = 'auto' }: { from?: string; to?: string; label?: 'auto' | 'none' }) {
  const { t, l, fmt } = useT();
  const span = daysBetween(from, to);
  const x = (d: string) => Math.max(0, Math.min(100, (daysBetween(from, d) / span) * 100));
  const years = ['2025-03-21', '2026-03-21', '2027-03-21'];
  return (
    <div className="flex flex-col text-xs">
      <div className="grid grid-cols-[112px_1fr] sm:grid-cols-[160px_1fr] border-b border-line pb-1 text-fg-2">
        <span>{t.pc.col.activity}</span>
        <div dir="ltr" className="relative h-4">
          {label === 'auto' && years.map((y) => <span key={y} className="absolute -translate-x-1/2" style={{ left: `${x(y)}%` }}>{fmt.year(y)}</span>)}
        </div>
      </div>
      {GANTT.map((g) => (
        <div key={g.id} className="grid h-7 grid-cols-[112px_1fr] sm:grid-cols-[160px_1fr] items-center border-b border-line last:border-0">
          <span className="flex min-w-0 items-center gap-1.5 pe-2"><Code className="text-fg-2">{g.id}</Code><span className="truncate">{l(g.name)}</span></span>
          <div dir="ltr" className="relative h-full">
            {years.map((y) => <span key={y} className="absolute inset-y-0 w-px bg-line" style={{ left: `${x(y)}%` }} />)}
            <span className="absolute inset-y-0 z-[1] w-px bg-accent" style={{ left: `${x('2026-11-26')}%` }} />
            {g.milestone ? (
              <span className="absolute top-1/2 size-2.5 -translate-x-1/2 -translate-y-1/2 rotate-45 bg-fg" style={{ left: `${x(g.start)}%` }} title={fmt.date(g.start)} />
            ) : (
              <span className="absolute top-1.5 h-4 overflow-hidden rounded-sm bg-surface-3" style={{ left: `${x(g.start)}%`, width: `${x(g.finish) - x(g.start)}%` }} title={`${fmt.date(g.start)} – ${fmt.date(g.finish)} · ${fmt.pct(g.pct)}`}>
                <span className={cn('block h-full', g.critical ? 'bg-danger/80' : 'bg-chart-1')} style={{ width: `${g.pct}%` }} />
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
