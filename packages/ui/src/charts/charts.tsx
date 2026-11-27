import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../cn';

/* Hand-written SVG charts: one y-axis, thin horizontal gridlines, hover tooltip, legend for >= 2 series,
   time always left-to-right (the plot is dir="ltr" in Persian too; labels are localised by the caller).
   Series colours come from --chart-1..3 (fixed order, validated for colour-blind safety). */

export const SERIES = ['var(--chart-1)', 'var(--chart-2)', 'var(--chart-3)'] as const;

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceMax(v: number, ticks = 4) {
  const raw = v / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  return { max: step * ticks, step };
}

export function Legend({ items, className }: { items: Array<{ label: string; color: string; dashed?: boolean }>; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-fg-2', className)}>
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          {it.dashed ? (
            <svg width="14" height="6" aria-hidden><line x1="0" x2="14" y1="3" y2="3" stroke={it.color} strokeWidth="2" strokeDasharray="3 2" /></svg>
          ) : (
            <span aria-hidden className="h-2 w-2.5 rounded-[2px]" style={{ background: it.color }} />
          )}
          {it.label}
        </span>
      ))}
    </div>
  );
}

function Tip({ x, y, w, children }: { x: number; y: number; w: number; children: ReactNode }) {
  const left = Math.min(Math.max(x + 12, 4), w - 168);
  return (
    <div
      role="status"
      className="pointer-events-none absolute z-10 min-w-36 rounded-md border border-line bg-surface px-2.5 py-2 text-xs text-fg shadow-float"
      style={{ left, top: Math.max(0, y - 8) }}
    >
      {children}
    </div>
  );
}

export function TipRow({ color, label, value, dashed }: { color: string; label: string; value: string; dashed?: boolean }) {
  return (
    <div className="flex items-center gap-2 py-0.5">
      <span aria-hidden className={cn('h-0.5 w-2.5 rounded', dashed && 'opacity-70')} style={{ background: color }} />
      <span className="text-fg-2">{label}</span>
      <span className="num ms-auto ps-3 font-medium">{value}</span>
    </div>
  );
}

/* ---------------------------------------------------------------- grouped bar chart */

export function BarChart({
  data, series, height = 180, xLabel, yFormat, valueFormat, ariaLabel,
}: {
  data: Array<{ x: string; values: number[] }>;
  series: string[];
  height?: number;
  xLabel: (x: string) => string;
  yFormat: (v: number) => string;
  valueFormat: (v: number) => string;
  ariaLabel: string;
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { t: 8, r: 4, b: 22, l: 36 };
  const iw = Math.max(0, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const { max, step } = niceMax(Math.max(...data.flatMap((d) => d.values)));
  const band = data.length ? iw / data.length : 0;
  const gap = 2;
  const barW = Math.min(18, (band * 0.62 - gap * (series.length - 1)) / series.length);
  const labelEvery = band > 0 ? Math.max(1, Math.ceil(64 / band)) : 1;
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  return (
    <div ref={ref} dir="ltr" className="relative w-full select-none" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={ariaLabel} onMouseLeave={() => setHover(null)}>
          {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
              <text x={pad.l - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--fg-2)" className="num">{yFormat(v)}</text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = pad.l + band * i + band / 2;
            const groupW = barW * series.length + gap * (series.length - 1);
            return (
              <g key={d.x} onMouseEnter={() => setHover(i)}>
                <rect x={pad.l + band * i} y={pad.t} width={band} height={ih} fill={hover === i ? 'var(--surface-2)' : 'transparent'} />
                {d.values.map((v, s) => {
                  const x = cx - groupW / 2 + s * (barW + gap);
                  const top = y(v);
                  const h = pad.t + ih - top;
                  const r = Math.min(3, barW / 2, h);
                  return (
                    <path
                      key={s}
                      d={`M${x},${pad.t + ih} V${top + r} Q${x},${top} ${x + r},${top} H${x + barW - r} Q${x + barW},${top} ${x + barW},${top + r} V${pad.t + ih} Z`}
                      fill={SERIES[s]}
                    />
                  );
                })}
                {/* many narrow bars: label every few so the labels do not run into each other */}
                {(data.length - 1 - i) % labelEvery === 0 && <text x={cx} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--fg-2)">{xLabel(d.x)}</text>}
              </g>
            );
          })}
        </svg>
      )}
      {hover !== null && data[hover] && (
        <Tip x={pad.l + band * hover + band / 2} y={pad.t} w={w}>
          <div className="mb-1 font-medium">{xLabel(data[hover].x)}</div>
          {series.map((s, i) => <TipRow key={s} color={SERIES[i]} label={s} value={valueFormat(data[hover].values[i])} />)}
        </Tip>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- line chart (S-curve) */

export interface LineSeries {
  label: string;
  values: Array<number | undefined>;
  dashed?: boolean;
}

export function LineChart({
  xs, series, height = 220, xLabel, xTickEvery = 3, yFormat, valueFormat, ariaLabel, marker, yMax,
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
}) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const pad = { t: 10, r: 8, b: 22, l: 34 };
  const iw = Math.max(0, w - pad.l - pad.r);
  const ih = height - pad.t - pad.b;
  const { max, step } = niceMax(yMax ?? Math.max(...series.flatMap((s) => s.values.filter((v): v is number => v !== undefined))));
  const x = (i: number) => pad.l + (xs.length > 1 ? (i / (xs.length - 1)) * iw : 0);
  const y = (v: number) => pad.t + ih - (v / max) * ih;
  const path = (vals: Array<number | undefined>) =>
    vals.reduce<string>((acc, v, i) => (v === undefined ? acc : `${acc}${acc && vals[i - 1] !== undefined ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`), '');
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - rect.left - pad.l) / iw) * (xs.length - 1));
    setHover(i < 0 || i >= xs.length ? null : i);
  };
  return (
    <div ref={ref} dir="ltr" className="relative w-full select-none" style={{ height }}>
      {w > 0 && (
        <svg width={w} height={height} role="img" aria-label={ariaLabel} onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
          {Array.from({ length: Math.round(max / step) + 1 }, (_, i) => i * step).map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={w - pad.r} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeWidth={1} />
              <text x={pad.l - 6} y={y(v)} dy="0.32em" textAnchor="end" fontSize="11" fill="var(--fg-2)" className="num">{yFormat(v)}</text>
            </g>
          ))}
          {xs.map((d, i) => (i % xTickEvery === 0 ? <text key={d} x={x(i)} y={height - 6} textAnchor="middle" fontSize="11" fill="var(--fg-2)">{xLabel(d)}</text> : null))}
          {marker && (
            <g>
              <line x1={x(marker.index)} x2={x(marker.index)} y1={pad.t} y2={pad.t + ih} stroke="var(--fg-3)" strokeDasharray="2 3" />
              <text x={x(marker.index) + 4} y={pad.t + 9} fontSize="11" fill="var(--fg-2)">{marker.label}</text>
            </g>
          )}
          {series.map((s, i) => (
            <path key={s.label} d={path(s.values)} fill="none" stroke={SERIES[i]} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '5 4' : undefined} />
          ))}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--fg-3)" />
              {series.map((s, i) => {
                const v = s.values[hover];
                return v === undefined ? null : <circle key={s.label} cx={x(hover)} cy={y(v)} r={4} fill={SERIES[i]} stroke="var(--surface)" strokeWidth={2} />;
              })}
            </g>
          )}
        </svg>
      )}
      {hover !== null && (
        <Tip x={x(hover)} y={pad.t} w={w}>
          <div className="mb-1 font-medium">{xLabel(xs[hover])}</div>
          {series.map((s, i) =>
            s.values[hover] === undefined ? null : <TipRow key={s.label} color={SERIES[i]} label={s.label} value={valueFormat(s.values[hover]!)} dashed={s.dashed} />,
          )}
        </Tip>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- horizontal bars (aging) */

export function HBars({
  rows, valueFormat, color = SERIES[0],
}: { rows: Array<{ label: string; value: number; emphasis?: boolean }>; valueFormat: (v: number) => string; color?: string }) {
  const max = Math.max(...rows.map((r) => r.value));
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-1.5">
      {rows.map((r, i) => (
        <div
          key={r.label}
          className={cn('grid grid-cols-[88px_1fr_auto] items-center gap-2 rounded-sm text-xs', hover === i && 'bg-surface-2')}
          onMouseEnter={() => setHover(i)}
          onMouseLeave={() => setHover(null)}
          title={`${r.label}: ${valueFormat(r.value)}`}
        >
          <span className="truncate text-fg-2">{r.label}</span>
          <span className="h-3 overflow-hidden rounded-e-[3px]">
            <span className="block h-full rounded-e-[3px]" style={{ width: `${(r.value / max) * 100}%`, background: color, opacity: r.emphasis ? 1 : 0.55 }} />
          </span>
          <span className="num min-w-14 text-end font-medium text-fg">{valueFormat(r.value)}</span>
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- sparkline */

export function Sparkline({ values, width = 64, height = 20, color = SERIES[0] }: { values: number[]; width?: number; height?: number; color?: string }) {
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * (width - 2) + 1).toFixed(1)},${(height - 2 - ((v - min) / (max - min || 1)) * (height - 4)).toFixed(1)}`);
  return (
    <svg width={width} height={height} aria-hidden className="shrink-0">
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}
