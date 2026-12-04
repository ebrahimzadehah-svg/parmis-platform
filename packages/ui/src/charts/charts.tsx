import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { cn } from '../cn';
import {
  CATEGORICAL, ROLES, areaPath, smoothPath, isValue, labelStep, linePath, niceScale, seriesColor, seriesDash, seriesDashed, seriesWidth, shares, varianceRole, viz, waterfall,
  type Value, type VizRole, type WaterfallStep,
} from './viz';

/* PAX Visualization System, components (docs/design/VISUALIZATION_SYSTEM.md; ADR-045). Hand-written SVG, no chart
   library: full control of RTL, Persian numbers and dates, dark mode and the size of the bundle, and no licence to
   carry. Every colour comes from a semantic role or the tonal categorical sequence in viz.ts. Common rules: zero
   baseline for bars, a missing value is a gap (never a zero), hairline gridlines, small dot legends that toggle a
   series, a tooltip on hover and on keyboard focus, click to drill down when the caller allows it. The plot keeps time
   left to right in Persian too (dir="ltr" on the plot only); labels and the legend follow the reader's direction. */

/** kept for older callers: the first categorical tones */
export const SERIES = [CATEGORICAL[0]!, CATEGORICAL[1]!, CATEGORICAL[2]!] as const;
export interface SeriesSpec { label: string; role?: VizRole; color?: string; dashed?: boolean }
const spec = (s: string | SeriesSpec): SeriesSpec => (typeof s === 'string' ? { label: s } : s);

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e!.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

/* ---------------------------------------------------------------- legend, tooltip, insight */

export function Legend({ items, className, hidden, onToggle }: {
  items: Array<{ label: string; color: string; dashed?: boolean; dash?: string; hatch?: boolean }>; className?: string; hidden?: ReadonlySet<number>; onToggle?: (i: number) => void;
}) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-fg-2', className)}>
      {items.map((it, i) => {
        const off = hidden?.has(i);
        const glyph = it.dashed
          ? <svg width="16" height="6" aria-hidden><line x1="0" x2="16" y1="3" y2="3" stroke={it.color} strokeWidth="2" strokeDasharray={it.dash ?? '4 3'} strokeLinecap="round" /></svg>
          : it.hatch ? <span aria-hidden className="size-2.5 rounded-[2px]" style={{ background: `repeating-linear-gradient(45deg, ${it.color} 0 1.5px, transparent 1.5px 3.5px)`, boxShadow: `inset 0 0 0 1px ${it.color}` }} />
          : <span aria-hidden className="size-2 rounded-full" style={{ background: it.color }} />;
        return onToggle ? (
          <button key={it.label} type="button" aria-pressed={!off} onClick={() => onToggle(i)} className={cn('inline-flex items-center gap-1.5 rounded px-0.5 hover:text-fg', off && 'opacity-40 line-through')}>{glyph}{it.label}</button>
        ) : <span key={it.label} className="inline-flex items-center gap-1.5">{glyph}{it.label}</span>;
      })}
    </div>
  );
}

function Tip({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  const left = Math.min(Math.max(x + 12, 4), Math.max(4, w - 180));
  return (
    <div role="status" className="pointer-events-none absolute z-10 min-w-40 rounded-lg border border-line/70 bg-surface/95 px-3 py-2 text-xs text-fg shadow-float backdrop-blur-sm" style={{ left, top: Math.max(0, y - 8) }}>
      {children}
    </div>
  );
}

export function TipRow({ color, label, value, dashed }: { color: string; label: string; value: string; dashed?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      {dashed ? <svg width="10" height="4" aria-hidden><line x1="0" x2="10" y1="2" y2="2" stroke={color} strokeWidth="2" strokeDasharray="3 2" /></svg>
        : <span aria-hidden className="size-2 rounded-full" style={{ background: color }} />}
      <span className="text-fg-2">{label}</span>
      <span className="num ms-auto ps-3 font-medium">{value}</span>
    </div>
  );
}

/** the one sentence a chart is about ("Spending rose 12% in Aban, driven by subcontractors") */
export function ChartInsight({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn('mb-2 text-sm text-fg', className)}>{children}</p>;
}

function useSeriesToggle(n: number) {
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const toggle = (i: number) => setHidden((h) => { const x = new Set(h); if (x.has(i)) x.delete(i); else if (x.size < n - 1) x.add(i); return x; });
  return [hidden, toggle] as const;
}

const Y_TEXT = { fontSize: 10, fill: 'var(--fg-3)' } as const;
const X_TEXT = { fontSize: 11, fill: 'var(--fg-2)' } as const;
const missing = '—';

/* ---------------------------------------------------------------- bar chart (grouped, stacked, benchmark) */

/** mode grouped: side by side; stacked: one column; overlap: the first series is the reference (budget, capacity)
 *  behind the second (actual), Bullet-style. Missing values draw nothing and read "—" in the tooltip. */
export function BarChart({
  data, series, height = 180, xLabel, yFormat, valueFormat, ariaLabel, mode = 'grouped', onSelect, showValues, legend, target,
}: {
  data: Array<{ x: string; values: Value[] }>;
  series: Array<string | SeriesSpec>;
  height?: number;
  xLabel: (x: string) => string;
  yFormat: (v: number) => string;
  valueFormat: (v: number) => string;
  ariaLabel: string;
  mode?: 'grouped' | 'stacked' | 'overlap';
  onSelect?: (x: string, index: number) => void;
  showValues?: boolean;
  legend?: boolean;
  target?: { value: number; label: string };
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, '');
  const specs = series.map(spec);
  const [hidden, toggle] = useSeriesToggle(specs.length);
  const on = specs.map((_, i) => !hidden.has(i));
  const stackedTotals = data.map((d) => d.values.reduce<number>((a, v, i) => a + (on[i] && isValue(v) && v > 0 ? v : 0), 0));
  const domain = mode === 'stacked' ? [...stackedTotals, ...data.flatMap((d) => d.values.filter((v, i) => on[i] && isValue(v) && v < 0))] : data.flatMap((d) => d.values.filter((_, i) => on[i]));
  const sc = niceScale([...domain, target?.value]);
  const pad = { t: showValues ? 16 : 8, r: 4, b: 22, l: 40 };
  const iw = Math.max(0, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const y = (v: number) => pad.t + ih - ((v - sc.min) / (sc.max - sc.min || 1)) * ih;
  const band = data.length ? iw / data.length : 0;
  const visible = specs.map((_, i) => i).filter((i) => on[i]);
  const gap = 2;
  const barW = mode === 'grouped' ? Math.max(2, Math.min(28, (band * 0.68 - gap * (visible.length - 1)) / Math.max(1, visible.length))) : Math.max(3, Math.min(36, band * 0.6));
  const every = labelStep(band);
  const showLegend = legend ?? specs.length > 1;
  const bar = (x: number, bw: number, v: number, base: number, color: string, key: string | number, opacity = 1) => {
    const a = y(base); const b = y(base + v); const top = Math.min(a, b); const h = Math.abs(a - b);
    if (h < 0.5) return null;
    const r = Math.min(2, bw / 2, h);
    /* rounded only at the value's end */
    const d = v >= 0
      ? `M${x},${top + h} V${top + r} Q${x},${top} ${x + r},${top} H${x + bw - r} Q${x + bw},${top} ${x + bw},${top + r} V${top + h} Z`
      : `M${x},${top} V${top + h - r} Q${x},${top + h} ${x + r},${top + h} H${x + bw - r} Q${x + bw},${top + h} ${x + bw},${top + h - r} V${top} Z`;
    return <path key={key} d={d} fill={color} opacity={opacity} />;
  };
  const key = (e: KeyboardEvent, i: number) => { if ((e.key === 'Enter' || e.key === ' ') && onSelect) { e.preventDefault(); onSelect(data[i]!.x, i); } };
  return (
    <div className="flex flex-col gap-2">
      {showLegend && <Legend items={specs.map((s, i) => ({ label: s.label, color: seriesColor(i, s.role, s.color), hatch: !!s.role && ROLES[s.role].pattern === 'hatch' }))} hidden={hidden} onToggle={toggle} />}
      <div ref={ref} dir="ltr" className="relative w-full select-none" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
            {/* a forecast is hatched: it reads as not yet real without relying on colour */}
            <defs>{specs.map((sp, i) => (sp.role && ROLES[sp.role].pattern === 'hatch') ? (
              <pattern key={i} id={`${uid}-h${i}`} width={5} height={5} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width={5} height={5} fill={seriesColor(i, sp.role, sp.color)} opacity={0.22} /><line x1={0} y1={0} x2={0} y2={5} stroke={seriesColor(i, sp.role, sp.color)} strokeWidth={2} />
              </pattern>) : null)}</defs>
            {sc.ticks.map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? viz('axis') : viz('grid')} strokeWidth={1} />
                <text x={pad.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="num" {...Y_TEXT}>{yFormat(v)}</text>
              </g>
            ))}
            {data.map((d, i) => {
              const cx = pad.l + band * i + band / 2;
              /* a missing value takes no slot: the bars that exist stay centred in their band */
              const present = visible.filter((k) => isValue(d.values[k]));
              const groupW = barW * present.length + gap * Math.max(0, present.length - 1);
              let up = 0; let down = 0;
              return (
                <g key={d.x} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={onSelect ? () => onSelect(d.x, i) : undefined}
                  onKeyDown={(e) => key(e, i)} tabIndex={onSelect ? 0 : -1} role={onSelect ? 'button' : undefined} aria-label={onSelect ? xLabel(d.x) : undefined} className={cn(onSelect && 'cursor-pointer outline-none')}>
                  <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill={hover === i ? viz('grid') : 'transparent'} opacity={0.7} />
                  {mode === 'overlap' ? (() => {
                    const [refI, actI] = [visible[0], visible[1]];
                    const ref0 = refI !== undefined ? d.values[refI] : null; const act = actI !== undefined ? d.values[actI] : null;
                    const wide = barW; const narrow = Math.max(2, barW * 0.55);
                    return <>
                      {refI !== undefined && isValue(ref0) && bar(cx - wide / 2, wide, ref0, 0, seriesColor(refI, specs[refI]!.role ?? 'budget', specs[refI]!.color), 'r')}
                      {actI !== undefined && isValue(act) && bar(cx - narrow / 2, narrow, act, 0, seriesColor(actI, specs[actI]!.role ?? 'actual', specs[actI]!.color), 'a')}
                    </>;
                  })() : visible.map((s) => {
                    const v = d.values[s];
                    if (!isValue(v)) return null;
                    const sp = specs[s]!; const color = sp.role && ROLES[sp.role].pattern === 'hatch' ? `url(#${uid}-h${s})` : seriesColor(s, sp.role, sp.color);
                    if (mode === 'stacked') { const base = v >= 0 ? up : down; if (v >= 0) up += v; else down += v; return bar(cx - barW / 2, barW, v, base, color, s); }
                    return bar(cx - groupW / 2 + present.indexOf(s) * (barW + gap), barW, v, 0, color, s);
                  })}
                  {showValues && (() => {
                    const total = mode === 'stacked' ? stackedTotals[i]! : mode === 'overlap' ? d.values[visible[1] ?? 0] : visible.length === 1 ? d.values[visible[0]!] : null;
                    return isValue(total) ? <text x={cx} y={y(Math.max(0, total)) - 4} textAnchor="middle" className="num" fontSize={10} fill="var(--fg-2)">{valueFormat(total)}</text> : null;
                  })()}
                  {((data.length - 1 - i) % every === 0) && <text x={cx} y={height - 6} textAnchor="middle" {...X_TEXT}>{xLabel(d.x)}</text>}
                </g>
              );
            })}
            {target && <g><line x1={pad.l} x2={w - pad.r} y1={y(target.value)} y2={y(target.value)} stroke={viz('neutral700')} strokeDasharray="4 3" />
              <text x={pad.l + 4} y={y(target.value) - 4} textAnchor="start" fontSize={10} fill="var(--fg-2)" style={{ unicodeBidi: 'plaintext' }}>{target.label}</text></g>}
          </svg>
        )}
        {hover !== null && data[hover] && (
          <Tip x={pad.l + band * hover + band / 2} y={pad.t} w={w}>
            <div className="mb-1 font-medium">{xLabel(data[hover]!.x)}</div>
            {specs.map((s, i) => on[i] && <TipRow key={s.label} color={seriesColor(i, s.role, s.color)} label={s.label} value={isValue(data[hover]!.values[i]) ? valueFormat(data[hover]!.values[i] as number) : missing} />)}
            {mode === 'stacked' && visible.length > 1 && <div className="mt-1 border-t border-line pt-1"><TipRow color="transparent" label="Σ" value={valueFormat(stackedTotals[hover]!)} /></div>}
          </Tip>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- line and area chart */

export interface LineSeries {
  label: string;
  values: Value[];
  dashed?: boolean;
  role?: VizRole;
  color?: string;
  /** a very light fill under the line */
  area?: boolean;
  /** write the last value at the end of the line (default for actual and forecast) */
  endLabel?: boolean;
}

export function LineChart({
  xs, series, height = 220, xLabel, xTickEvery, yFormat, valueFormat, ariaLabel, marker, yMax, onSelect, legend,
}: {
  xs: string[];
  series: LineSeries[];
  height?: number;
  xLabel: (x: string) => string;
  xTickEvery?: number;
  yFormat: (v: number) => string;
  valueFormat: (v: number) => string;
  ariaLabel: string;
  marker?: { index: number; label: string };
  yMax?: number;
  onSelect?: (x: string, index: number) => void;
  legend?: boolean;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const [hidden, toggle] = useSeriesToggle(series.length);
  const shown = series.map((_, i) => !hidden.has(i));
  const sc = niceScale([...series.flatMap((s, i) => (shown[i] ? s.values : [])), yMax]);
  const ends = series.some((s) => s.endLabel ?? (s.role === 'actual' || s.role === 'forecast'));
  const pad = { t: 14, r: ends ? 36 : 8, b: 22, l: 40 };
  const iw = Math.max(0, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (xs.length > 1 ? (i / (xs.length - 1)) * iw : iw / 2);
  const y = (v: number) => pad.t + ih - ((v - sc.min) / (sc.max - sc.min || 1)) * ih;
  const every = xTickEvery ?? labelStep(xs.length > 1 ? iw / (xs.length - 1) : iw, 64);
  const showLegend = legend ?? series.length > 1;
  const pick = (clientX: number, rect: DOMRect) => { const i = Math.round(((clientX - rect.left - pad.l) / (iw || 1)) * (xs.length - 1)); return i < 0 || i >= xs.length ? null : i; };
  return (
    <div className="flex flex-col gap-2">
      {showLegend && <Legend items={series.map((s, i) => ({ label: s.label, color: seriesColor(i, s.role, s.color), dashed: seriesDashed(s.role, s.dashed), dash: seriesDash(s.role, s.dashed) }))} hidden={hidden} onToggle={toggle} />}
      <div ref={ref} dir="ltr" className="relative w-full select-none" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={ariaLabel} tabIndex={0} className={cn('outline-none', onSelect && 'cursor-pointer')}
            onMouseMove={(e) => setHover(pick(e.clientX, e.currentTarget.getBoundingClientRect()))} onMouseLeave={() => setHover(null)}
            onClick={onSelect ? (e) => { const i = pick(e.clientX, e.currentTarget.getBoundingClientRect()); if (i !== null) onSelect(xs[i]!, i); } : undefined}
            onKeyDown={(e) => {
              if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setHover((h) => Math.max(0, Math.min(xs.length - 1, (h ?? -1) + (e.key === 'ArrowRight' ? 1 : -1)))); }
              if ((e.key === 'Enter' || e.key === ' ') && onSelect && hover !== null) { e.preventDefault(); onSelect(xs[hover]!, hover); }
            }} onBlur={() => setHover(null)}>
            {sc.ticks.map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? viz('axis') : viz('grid')} strokeWidth={1} />
                <text x={pad.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="num" {...Y_TEXT}>{yFormat(v)}</text>
              </g>
            ))}
            {xs.map((d, i) => ((xs.length - 1 - i) % every === 0 ? <text key={`${d}-${i}`} x={x(i)} y={height - 6} textAnchor="middle" {...X_TEXT}>{xLabel(d)}</text> : null))}
            {marker && (
              <g>
                <line x1={x(marker.index)} x2={x(marker.index)} y1={pad.t} y2={pad.t + ih} stroke={viz('neutral500')} strokeDasharray="2 3" />
                <text x={x(marker.index) + 4} y={pad.t + 9} fontSize="10" fill="var(--fg-2)">{marker.label}</text>
              </g>
            )}
            {series.map((s, i) => shown[i] && s.area && <path key={`a-${s.label}`} d={areaPath(s.values, x, y, y(Math.max(sc.min, 0)))} fill={seriesColor(i, s.role, s.color)} opacity={0.08} />)}
            {series.map((s, i) => shown[i] && (
              <path key={s.label} d={linePath(s.values, x, y)} fill="none" stroke={seriesColor(i, s.role, s.color)} strokeWidth={seriesWidth(s.role)}
                strokeLinejoin="round" strokeLinecap="round" strokeDasharray={seriesDash(s.role, s.dashed)} />
            ))}
            {/* the last value of the main lines, written where the line ends (direct labelling) */}
            {hover === null && series.map((s, i) => {
              if (!shown[i] || !(s.endLabel ?? (s.role === 'actual' || s.role === 'forecast'))) return null;
              let k = s.values.length - 1; while (k >= 0 && !isValue(s.values[k])) k--;
              if (k < 0) return null;
              const v = s.values[k] as number; const c = seriesColor(i, s.role, s.color);
              return <g key={`e-${s.label}`}><circle cx={x(k)} cy={y(v)} r={2.75} fill={c} stroke="var(--surface)" strokeWidth={1.5} />
                <text x={Math.min(x(k) + 6, w - 2)} y={y(v) - 6} textAnchor={x(k) + 40 > w ? 'end' : 'start'} fontSize={10} fontWeight={600} fill={c} className="num">{valueFormat(v)}</text></g>;
            })}
            {hover !== null && (
              <g>
                <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke={viz('axis')} />
                {series.map((s, i) => { const v = s.values[hover]; return shown[i] && isValue(v) ? <circle key={s.label} cx={x(hover)} cy={y(v)} r={3.5} fill={seriesColor(i, s.role, s.color)} stroke="var(--surface)" strokeWidth={2} /> : null; })}
              </g>
            )}
          </svg>
        )}
        {hover !== null && xs[hover] !== undefined && (
          <Tip x={x(hover)} y={pad.t} w={w}>
            <div className="mb-1 font-medium">{xLabel(xs[hover]!)}</div>
            {series.map((s, i) => shown[i] && <TipRow key={s.label} color={seriesColor(i, s.role, s.color)} label={s.label} value={isValue(s.values[hover]) ? valueFormat(s.values[hover] as number) : missing} dashed={seriesDashed(s.role, s.dashed)} />)}
          </Tip>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- progress (burn-up) chart */

export interface ProgressStat { label: string; value: string; note?: string; noteRole?: VizRole }

/** how a piece of work moves toward done (ADR-045, the owner's brief of 1405/09/14): the whole (scope) in calm grey, what
 *  has started in warm yellow, what is done in indigo with a soft fill, thin bars for what was done in each period, and
 *  the time still ahead hatched. Curves are smooth but never overshoot (smoothPath); only the first and last dates are
 *  written. The stats above say the three numbers and their change; colours come from the active palette. */
export function ProgressChart({
  xs, scope, started, done, perPeriod, today, xLabel, valueFormat, ariaLabel, labels, stats, height = 220,
}: {
  xs: string[];
  scope: Value[];
  started: Value[];
  done: Value[];
  /** what was done in each period, drawn as thin bars on the baseline */
  perPeriod?: Value[];
  /** the index of today: what comes after it is still ahead */
  today?: number;
  xLabel: (x: string) => string;
  valueFormat: (v: number) => string;
  ariaLabel: string;
  labels: { scope: string; started: string; done: string; perPeriod?: string };
  stats?: [ProgressStat, ProgressStat, ProgressStat];
  height?: number;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const uid = useId().replace(/:/g, '');
  const C = { scope: viz('neutral500'), started: viz('warning'), done: viz('primary700') };
  /* hairlines (the owner's brief: finer, like the chart they liked): every line 1px, dots of 2.5, the frame in 20% grey */
  const hair = { stroke: viz('neutral700'), strokeOpacity: 0.16 } as const;
  const DATE = { fontSize: 12, fill: 'var(--fg-3)' } as const;
  const max = Math.max(1, ...[...scope, ...started, ...done].filter(isValue));
  const barMax = Math.max(1, ...(perPeriod ?? []).filter(isValue));
  const pad = { t: 10, r: 6, b: 24, l: 6 };
  const iw = Math.max(0, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const x = (i: number) => pad.l + (xs.length > 1 ? (i / (xs.length - 1)) * iw : iw / 2);
  const y = (v: number) => pad.t + ih - (v / max) * ih * 0.92;
  const base = pad.t + ih;
  const last = (vs: Value[]) => { let k = Math.min(vs.length - 1, today ?? vs.length - 1); while (k >= 0 && !isValue(vs[k])) k--; return k; };
  const upTo = (vs: Value[]) => (today === undefined ? vs : vs.map((v, i) => (i <= today ? v : null)));
  const pick = (clientX: number, rect: DOMRect) => { const i = Math.round(((clientX - rect.left - pad.l) / (iw || 1)) * (xs.length - 1)); return i < 0 || i >= xs.length ? null : i; };
  const swatch = (c: string) => <span aria-hidden className="inline-block size-2 rounded-[1.5px]" style={{ background: c }} />;
  const noteColor = (r?: VizRole) => (r ? ROLES[r].color : 'var(--fg-2)');
  return (
    <div className="flex flex-col gap-4">
      {stats && (
        <div className="grid grid-cols-3 gap-3">
          {stats.map((s, i) => (
            <div key={s.label} className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] font-[510] text-fg-2">{swatch([C.scope, C.started, C.done][i]!)}<span className="truncate">{s.label}</span></div>
              <div className="mt-1 flex items-baseline gap-2 ps-[18px]">
                <span className="num text-lg font-[510] tracking-[-0.01em] text-fg">{s.value}</span>
                {s.note && <span className="num text-lg font-[400] tracking-[-0.01em]" style={{ color: noteColor(s.noteRole) }}>{s.note}</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <div ref={ref} dir="ltr" className="relative w-full select-none" style={{ height }}>
        {w > 0 && (
          <svg width={w} height={height} role="img" aria-label={ariaLabel} tabIndex={0} className="outline-none"
            onMouseMove={(e) => setHover(pick(e.clientX, e.currentTarget.getBoundingClientRect()))} onMouseLeave={() => setHover(null)}
            onKeyDown={(e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setHover((h) => Math.max(0, Math.min(xs.length - 1, (h ?? -1) + (e.key === 'ArrowRight' ? 1 : -1)))); } }}
            onBlur={() => setHover(null)}>
            <defs>
              <linearGradient id={`pf-${uid}`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={C.done} stopOpacity={0.3} />
                <stop offset="100%" stopColor={C.done} stopOpacity={0} />
              </linearGradient>
              <pattern id={`ph-${uid}`} width="11" height="11" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="11" {...hair} strokeWidth="1" />
              </pattern>
            </defs>
            {today !== undefined && today < xs.length - 1 && (
              <g>
                <rect x={x(today)} y={pad.t} width={Math.max(0, x(xs.length - 1) - x(today))} height={ih} fill={`url(#ph-${uid})`} />
                <line x1={x(today) + 0.5} x2={x(today) + 0.5} y1={pad.t} y2={base} {...hair} />
              </g>
            )}
            <line x1={pad.l} x2={w - pad.r} y1={base + 0.5} y2={base + 0.5} {...hair} />
            {perPeriod?.map((v, i) => (isValue(v) && v > 0 && (today === undefined || i <= today)
              ? <rect key={`b-${i}`} x={x(i) - 2} y={base - (v / barMax) * ih * 0.34} width={4} height={(v / barMax) * ih * 0.34} fill={C.done} />
              : null))}
            {(() => { const k = last(done); if (k < 1) return null;
              const line = smoothPath(upTo(done).slice(0, k + 1), x, y);
              return <path d={`${line}L${x(k).toFixed(1)},${base}L${x(0).toFixed(1)},${base}Z`} fill={`url(#pf-${uid})`} />; })()}
            <path d={smoothPath(scope, x, y)} fill="none" stroke={C.scope} strokeWidth={1} strokeLinecap="round" />
            <path d={smoothPath(upTo(started), x, y)} fill="none" stroke={C.started} strokeWidth={1} strokeLinecap="round" />
            <path d={smoothPath(upTo(done), x, y)} fill="none" stroke={C.done} strokeWidth={1} strokeLinecap="round" />
            {[[started, C.started], [done, C.done]].map(([vs, c], j) => { const k = last(vs as Value[]); return k >= 0 ? <circle key={j} cx={x(k)} cy={y((vs as Value[])[k] as number)} r={2.5} fill={c as string} /> : null; })}
            {xs.length > 0 && <text x={x(0)} y={height - 6} textAnchor="start" {...DATE}>{xLabel(xs[0]!)}</text>}
            {xs.length > 1 && <text x={x(xs.length - 1)} y={height - 6} textAnchor="end" {...DATE}>{xLabel(xs[xs.length - 1]!)}</text>}
            {hover !== null && <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={base} stroke={viz('neutral700')} strokeOpacity={0.35} />}
          </svg>
        )}
        {hover !== null && xs[hover] !== undefined && (
          <Tip x={x(hover)} y={pad.t} w={w}>
            <div className="mb-1 font-medium">{xLabel(xs[hover]!)}</div>
            <TipRow color={C.scope} label={labels.scope} value={isValue(scope[hover]) ? valueFormat(scope[hover] as number) : missing} />
            <TipRow color={C.started} label={labels.started} value={isValue(started[hover]) && (today === undefined || hover <= today) ? valueFormat(started[hover] as number) : missing} />
            <TipRow color={C.done} label={labels.done} value={isValue(done[hover]) && (today === undefined || hover <= today) ? valueFormat(done[hover] as number) : missing} />
            {perPeriod && labels.perPeriod && <TipRow color={C.done} label={labels.perPeriod} value={isValue(perPeriod[hover]) ? valueFormat(perPeriod[hover] as number) : missing} />}
          </Tip>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- ring gauge */

/** the one ratio a page is about (ADR-081): a thin ring in the done colour on a hairline track, drawn on arrival */
export function RingGauge({ value, label, note, size = 112, ariaValue }: { value: number | null; label: string; note?: string; size?: number; ariaValue: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(value ?? 0)); return () => cancelAnimationFrame(id); }, [value]);
  const r = size / 2 - 5; const c = 2 * Math.PI * r;
  return (
    <div className="flex items-center gap-5" data-ring>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`${label} ${ariaValue}`} className="shrink-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--line)" strokeWidth={5} />
        {value !== null && <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={viz('primary700')} strokeWidth={5} strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.max(0, Math.min(1, shown)))} style={{ transition: 'stroke-dashoffset 900ms cubic-bezier(.2,.7,.2,1)' }} className="motion-reduce:transition-none" />}
      </svg>
      <div className="min-w-0"><div className="num text-[28px] font-[510] tracking-[-0.02em] text-fg">{ariaValue}</div><div className="text-[13px] text-fg">{label}</div>{note && <div className="text-xs text-fg-2">{note}</div>}</div>
    </div>
  );
}

/* ---------------------------------------------------------------- horizontal bars and bullets */

/** ranked horizontal bars; an optional reference per row (budget, capacity, target) is drawn as a light band and a tick */
export function HBars({
  rows, valueFormat, color, onSelect, labelWidth = 96,
}: {
  rows: Array<{ label: string; value: Value; emphasis?: boolean; reference?: number; role?: VizRole }>;
  valueFormat: (v: number) => string;
  color?: string;
  onSelect?: (index: number) => void;
  labelWidth?: number;
}) {
  const max = Math.max(0, ...rows.flatMap((r) => [isValue(r.value) ? r.value : 0, r.reference ?? 0])) || 1;
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((r, i) => {
        const c = r.role ? ROLES[r.role].color : color ?? viz('primary700');
        const Row = onSelect ? 'button' : 'div';
        return (
          <Row key={`${r.label}-${i}`} type={onSelect ? 'button' : undefined} onClick={onSelect ? () => onSelect(i) : undefined}
            className={cn('grid items-center gap-2 rounded-sm text-start text-xs', onSelect && 'hover:bg-surface-2')} style={{ gridTemplateColumns: `${labelWidth}px 1fr auto` }}
            title={`${r.label}: ${isValue(r.value) ? valueFormat(r.value) : missing}`}>
            <span className="truncate text-fg-2">{r.label}</span>
            <span className="relative h-2.5 overflow-hidden rounded-full" style={{ background: viz('neutral50') }}>
              {r.reference !== undefined && <span className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${(r.reference / max) * 100}%`, background: viz('primary100') }} />}
              {isValue(r.value) && <span className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${(Math.max(0, r.value) / max) * 100}%`, background: c, opacity: r.emphasis === false ? 0.55 : 1 }} />}
              {r.reference !== undefined && <span className="absolute inset-y-0 w-0.5" style={{ insetInlineStart: `calc(${(r.reference / max) * 100}% - 1px)`, background: viz('neutral700') }} />}
            </span>
            <span className="num min-w-14 text-end font-medium text-fg">{isValue(r.value) ? valueFormat(r.value) : missing}</span>
          </Row>
        );
      })}
    </div>
  );
}

/** budget versus actual, capacity versus use: the reference is the background, the actual the foreground, the target a tick;
 *  an actual beyond the reference turns to the variance colour of its meaning (over budget is bad, over target may be good) */
export function BulletChart({
  rows, valueFormat, higherIsBetter = false, labelWidth = 112,
}: {
  rows: Array<{ label: string; actual: Value; reference: number; target?: number; sub?: string }>;
  valueFormat: (v: number) => string;
  higherIsBetter?: boolean;
  labelWidth?: number;
}) {
  const max = Math.max(1, ...rows.flatMap((r) => [isValue(r.actual) ? r.actual : 0, r.reference, r.target ?? 0])) * 1.05;
  return (
    <div className="flex flex-col gap-2.5">
      {rows.map((r, i) => {
        const over = isValue(r.actual) && r.actual > r.reference;
        const c = over ? ROLES[varianceRole(r.actual as number - r.reference, higherIsBetter)].color : ROLES.actual.color;
        return (
          <div key={`${r.label}-${i}`} className="grid items-center gap-x-3 text-xs" style={{ gridTemplateColumns: `${labelWidth}px 1fr auto` }}>
            <span className="truncate text-fg-2" title={r.label}>{r.label}</span>
            <span className="relative h-3">
              <span className="absolute inset-y-0 start-0 rounded-[3px]" style={{ width: `${(r.reference / max) * 100}%`, background: viz('primary100') }} />
              {isValue(r.actual) && <span className="absolute start-0 top-[3px] h-1.5 rounded-[2px]" style={{ width: `${(Math.max(0, r.actual) / max) * 100}%`, background: c }} />}
              {r.target !== undefined && <span className="absolute -top-0.5 h-4 w-0.5" style={{ insetInlineStart: `calc(${(r.target / max) * 100}% - 1px)`, background: viz('neutral900') }} />}
            </span>
            <span className="num text-end"><span className="font-medium text-fg">{isValue(r.actual) ? valueFormat(r.actual) : missing}</span><span className="text-fg-3"> / {valueFormat(r.reference)}</span>{r.sub && <span className="block text-2xs text-fg-3">{r.sub}</span>}</span>
          </div>
        );
      })}
    </div>
  );
}

/** a single proportion (0..1); inside tables and cards */
export function ProgressBar({ value, role = 'actual', className, label }: { value: Value; role?: VizRole; className?: string; label?: string }) {
  const v = isValue(value) ? Math.max(0, Math.min(1, value)) : null;
  return (
    <span className={cn('relative block h-1.5 w-full overflow-hidden rounded-full', className)} style={{ background: viz('neutral100') }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={v === null ? undefined : Math.round(v * 100)} aria-label={label}>
      {v !== null && <span className="absolute inset-y-0 start-0 rounded-full" style={{ width: `${v * 100}%`, background: ROLES[role].color }} />}
    </span>
  );
}

/* ---------------------------------------------------------------- donut */

/** few parts of one whole; the main figure in the centre; the parts listed with value and share (no long legend) */
export function DonutChart({
  slices, size = 148, thickness = 16, center, valueFormat, pctFormat, ariaLabel, onSelect,
}: {
  slices: Array<{ label: string; value: Value; role?: VizRole; color?: string }>;
  size?: number; thickness?: number; center?: { value: string; label: string };
  valueFormat: (v: number) => string; pctFormat: (share: number) => string; ariaLabel: string; onSelect?: (index: number) => void;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const sh = useMemo(() => shares(slices.map((s) => s.value)), [slices]);
  const r = size / 2 - thickness / 2; const c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg width={size} height={size} role="img" aria-label={ariaLabel} className="shrink-0">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={viz('neutral50')} strokeWidth={thickness} />
        {slices.map((s, i) => {
          const len = sh[i]! * c; const gapPx = sh[i]! > 0 && sh.filter((x) => x > 0).length > 1 ? 1.5 : 0;
          const el = len > 0 ? (
            <circle key={s.label} cx={size / 2} cy={size / 2} r={r} fill="none" stroke={seriesColor(i, s.role, s.color)} strokeWidth={hover === i ? thickness + 3 : thickness}
              strokeDasharray={`${Math.max(0, len - gapPx)} ${c - Math.max(0, len - gapPx)}`} strokeDashoffset={-acc} transform={`rotate(-90 ${size / 2} ${size / 2})`}
              onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onClick={onSelect ? () => onSelect(i) : undefined} className={cn(onSelect && 'cursor-pointer')} />
          ) : null;
          acc += len;
          return el;
        })}
        {center && <>
          <text x={size / 2} y={size / 2 - 2} textAnchor="middle" className="num" fontSize={Math.round(Math.min(20, (size - 2 * thickness) * 0.17))} fontWeight={600} fill="var(--fg)">{hover !== null && isValue(slices[hover]!.value) ? valueFormat(slices[hover]!.value as number) : center.value}</text>
          <text x={size / 2} y={size / 2 + 16} textAnchor="middle" fontSize={11} fill="var(--fg-2)">{hover !== null ? slices[hover]!.label : center.label}</text>
        </>}
      </svg>
      <ul className="flex min-w-0 flex-1 flex-col gap-1.5 text-xs">
        {slices.map((s, i) => (
          <li key={s.label} className={cn('flex items-center gap-2 rounded px-1', hover === i && 'bg-surface-2')} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: seriesColor(i, s.role, s.color) }} />
            <span className="min-w-0 flex-1 truncate text-fg-2">{s.label}</span>
            <span className="num font-medium text-fg">{isValue(s.value) ? valueFormat(s.value) : missing}</span>
            <span className="num w-10 text-end text-fg-3">{pctFormat(sh[i]!)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------------------------------------------------------- waterfall */

/** from one total to another through its changes (cost bridge, cash flow, margin); increases and decreases take the
 *  colour of their meaning (an increase of cost is not good) */
export function WaterfallChart({
  steps, height = 200, valueFormat, yFormat, ariaLabel, higherIsBetter = true,
}: { steps: WaterfallStep[]; height?: number; valueFormat: (v: number) => string; yFormat: (v: number) => string; ariaLabel: string; higherIsBetter?: boolean }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const bars = waterfall(steps);
  const sc = niceScale(bars.flatMap((b) => [b.from, b.to]));
  const pad = { t: 16, r: 4, b: 22, l: 44 };
  const iw = Math.max(0, w - pad.l - pad.r); const ih = height - pad.t - pad.b;
  const y = (v: number) => pad.t + ih - ((v - sc.min) / (sc.max - sc.min || 1)) * ih;
  const band = bars.length ? iw / bars.length : 0; const bw = Math.min(44, band * 0.62);
  const every = labelStep(band, 64);
  return (
    <div ref={ref} dir="ltr" className="relative w-full select-none" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={ariaLabel}>
          {sc.ticks.map((v) => <g key={v}><line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke={v === 0 ? viz('axis') : viz('grid')} /><text x={pad.l - 6} y={y(v)} dy="0.32em" textAnchor="end" className="num" {...Y_TEXT}>{yFormat(v)}</text></g>)}
          {bars.map((b, i) => {
            const x = pad.l + band * i + (band - bw) / 2; const top = Math.min(y(b.from), y(b.to)); const h = Math.max(1, Math.abs(y(b.from) - y(b.to)));
            const color = b.kind === 'total' ? viz('neutral700') : ROLES[varianceRole(b.value, higherIsBetter)].color;
            return (
              <g key={`${b.label}-${i}`}>
                <rect x={x} y={top} width={bw} height={h} rx={2} fill={color} />
                {i < bars.length - 1 && <line x1={x + bw} x2={x + band} y1={y(b.to)} y2={y(b.to)} stroke={viz('neutral300')} strokeDasharray="2 2" />}
                <text x={x + bw / 2} y={top - 4} textAnchor="middle" className="num" fontSize={10} fill="var(--fg-2)">{b.kind === 'total' ? valueFormat(b.value) : `${b.value > 0 ? '+' : ''}${valueFormat(b.value)}`}</text>
                {((bars.length - 1 - i) % every === 0 || i === 0) && <text x={x + bw / 2} y={height - 6} textAnchor="middle" {...X_TEXT}>{b.label}</text>}
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- heat grid (risk matrix) */

/** a matrix whose cells carry a level: one of the engineering exceptions where distinct colours are kept on purpose
 *  (risk matrix, HAZOP ranking), always with the level written in the cell as well */
export function HeatGrid({
  rows, cols, cell, ariaLabel, rowTitle, colTitle,
}: {
  rows: string[]; cols: string[]; ariaLabel: string; rowTitle?: string; colTitle?: string;
  cell: (r: number, c: number) => { level: 'low' | 'medium' | 'high' | 'critical'; text?: string; count?: number; onClick?: () => void };
}) {
  /* the active palette's risk tokens; the level is written in every cell too */
  const bg = { low: viz('riskLow'), medium: viz('riskMedium'), high: viz('riskHigh'), critical: viz('riskCritical') } as const;
  const ink = { low: viz('riskInk'), medium: viz('riskInk'), high: viz('riskInkStrong'), critical: viz('riskInkStrong') } as const;
  return (
    /* a matrix keeps its axes whatever the reading direction: consequence grows to the right */
    <div role="table" aria-label={ariaLabel} dir="ltr" className="inline-grid gap-0.5 text-xs" style={{ gridTemplateColumns: `auto repeat(${cols.length}, minmax(44px, 1fr))` }}>
      {rowTitle && <div className="text-2xs text-fg-3" style={{ gridColumn: `1 / span ${cols.length + 1}` }}>{rowTitle}</div>}
      {rows.map((rl, r) => (
        <div key={rl} role="row" className="contents">
          <div role="rowheader" className="flex items-center pe-2 text-fg-2">{rl}</div>
          {cols.map((cl, c) => {
            const x = cell(r, c);
            return (
              <button key={cl} type="button" role="cell" onClick={x.onClick} disabled={!x.onClick} aria-label={`${rl} × ${cl}: ${x.text ?? x.level}${x.count ? ` (${x.count})` : ''}`}
                className={cn('flex h-10 flex-col items-center justify-center rounded-[3px] text-[10px] leading-tight', x.onClick && 'hover:ring-2 hover:ring-fg/30')} style={{ background: bg[x.level], color: ink[x.level] }}>
                {x.count ? <span className="num text-sm font-semibold">{x.count}</span> : null}<span className="opacity-75">{x.text}</span>
              </button>
            );
          })}
        </div>
      ))}
      <div />
      {cols.map((cl) => <div key={cl} className="pt-1 text-center text-fg-2">{cl}</div>)}
      {colTitle && <div className="text-center text-2xs text-fg-3" style={{ gridColumn: `2 / span ${cols.length}` }}>{colTitle}</div>}
    </div>
  );
}

/* ---------------------------------------------------------------- sparkline and KPI strip */

export function Sparkline({ values, width = 72, height = 20, color, role = 'actual', ariaLabel }: { values: Value[]; width?: number; height?: number; color?: string; role?: VizRole; ariaLabel?: string }) {
  const vs = values.filter(isValue);
  if (vs.length < 2) return <svg width={width} height={height} aria-hidden className="shrink-0" />;
  const min = Math.min(...vs); const max = Math.max(...vs);
  const x = (i: number) => (i / (values.length - 1)) * (width - 4) + 2;
  const y = (v: number) => height - 3 - ((v - min) / (max - min || 1)) * (height - 6);
  const last = values.length - 1 - [...values].reverse().findIndex(isValue);
  const c = color ?? ROLES[role].color;
  return (
    <svg width={width} height={height} className="shrink-0" role={ariaLabel ? 'img' : undefined} aria-label={ariaLabel} aria-hidden={ariaLabel ? undefined : true}>
      <path d={linePath(values, x, y)} fill="none" stroke={c} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(last)} cy={y(values[last] as number)} r={2} fill={c} />
    </svg>
  );
}

/** the main figures of a dashboard in one quiet row: typography and thin dividers, not a wall of cards */
export function KpiStrip({ items, className }: {
  items: Array<{ label: string; value: ReactNode; sub?: ReactNode; delta?: { text: string; role: VizRole }; spark?: Value[]; tone?: 'critical' | 'warning'; onClick?: () => void }>;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-wrap overflow-hidden rounded-lg border border-line bg-surface', className)}>
      {items.map((k) => {
        const Box = k.onClick ? 'button' : 'div';
        return (
          <Box key={k.label} type={k.onClick ? 'button' : undefined} onClick={k.onClick} className={cn('-ms-px flex min-w-[150px] flex-1 flex-col gap-1 border-s border-line px-4 py-3 text-start', k.onClick && 'hover:bg-surface-2')}>
            <span className="truncate text-xs text-fg-2">{k.label}</span>
            <span className="flex items-end justify-between gap-2">
              <span className={cn('num text-xl font-semibold leading-none', k.tone === 'critical' ? 'text-danger' : k.tone === 'warning' ? 'text-warning' : 'text-fg')}>{k.value}</span>
              {k.spark && <Sparkline values={k.spark} role={k.tone === 'critical' ? 'negative' : 'actual'} />}
            </span>
            {(k.sub || k.delta) && <span className="flex flex-wrap items-center gap-x-2 text-2xs text-fg-3">
              {k.delta && <span className="num font-medium" style={{ color: ROLES[k.delta.role].color }}>{k.delta.text}</span>}{k.sub}</span>}
          </Box>
        );
      })}
    </div>
  );
}
