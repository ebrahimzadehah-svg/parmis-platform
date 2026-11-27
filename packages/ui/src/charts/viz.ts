/* PAX Visualization System, foundation (docs/design/VISUALIZATION_SYSTEM.md; ADR-045). One place for the colours of
   every chart (tonal sage and graphite, muted semantic colours, light and dark), the meaning of each series (actual,
   planned, budget, forecast...) and the pure arithmetic every chart shares (scales with a zero baseline, gaps for
   missing data, waterfall steps). Components never hard-code a colour: they ask for a role or a categorical index,
   so a change of theme here changes every chart of every module. */

/* ---------------------------------------------------------------- tokens */

export interface VizTokens {
  sage900: string; sage700: string; sage500: string; sage300: string; sage100: string; sage50: string;
  graphite900: string; graphite700: string; graphite500: string; graphite300: string; graphite100: string; graphite50: string;
  positive: string; warning: string; critical: string; info: string;
  grid: string; axis: string;
}

/* the owner's starting palette (amendment "Global Data Visualization", 4), one step darker for sage-500 so that a
   mark in it keeps 3:1 against the surface (WCAG 1.4.11) */
export const VIZ_LIGHT: VizTokens = {
  sage900: '#29483C', sage700: '#527565', sage500: '#728F7D', sage300: '#B4C7B9', sage100: '#DDE5DE', sage50: '#EEF1EE',
  graphite900: '#292D30', graphite700: '#50565A', graphite500: '#7A8185', graphite300: '#ABB0B3', graphite100: '#D8DBDD', graphite50: '#F0F1F2',
  positive: '#4F8A5B', warning: '#A87A2C', critical: '#B5524A', info: '#5A7394',
  grid: '#EDEFF0', axis: '#C9CDD0',
};
/* dark mode: the same ramps turned over (the strong tone is the light one) */
export const VIZ_DARK: VizTokens = {
  sage900: '#E3ECE5', sage700: '#8FB39E', sage500: '#6E917D', sage300: '#4B6556', sage100: '#2F3F36', sage50: '#222B26',
  graphite900: '#E6E8EA', graphite700: '#BCC1C4', graphite500: '#8E9599', graphite300: '#62686C', graphite100: '#3A3F42', graphite50: '#26292B',
  positive: '#7DB58A', warning: '#D4A85C', critical: '#DE857C', info: '#93A9C6',
  grid: '#232629', axis: '#3A3F42',
};
const kebab = (k: string) => k.replace(/([a-z])([0-9])/g, '$1-$2').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
/** CSS custom property of each token: sage700 -> --viz-sage-700 */
export const VIZ_VAR = Object.fromEntries(Object.keys(VIZ_LIGHT).map((k) => [k, `--viz-${kebab(k)}`])) as Record<keyof VizTokens, string>;
export const viz = (k: keyof VizTokens) => `var(${VIZ_VAR[k]})`;
/** tones that draw a meaningful mark on their own: 3:1 against the surface (the light tones are references and fills) */
export const VIZ_MARKS: (keyof VizTokens)[] = ['sage900', 'sage700', 'sage500', 'graphite900', 'graphite700', 'graphite500', 'positive', 'warning', 'critical', 'info'];

/* ---------------------------------------------------------------- semantic roles */

/** what a series means; the same meaning has the same look in every module */
export type VizRole =
  | 'actual' | 'planned' | 'budget' | 'committed' | 'forecast' | 'baseline' | 'historical'
  | 'positive' | 'negative' | 'warning' | 'info' | 'selected' | 'unselected' | 'neutral';
export interface RoleStyle { color: string; dashed?: boolean; fill?: string; label?: 'strong' | 'muted' }
export const ROLES: Record<VizRole, RoleStyle> = {
  actual: { color: viz('sage700'), label: 'strong' },
  planned: { color: viz('graphite300'), label: 'muted' },
  budget: { color: viz('sage100'), label: 'muted' },
  committed: { color: viz('sage500') },
  forecast: { color: viz('sage700'), dashed: true },
  baseline: { color: viz('graphite500'), dashed: true, label: 'muted' },
  historical: { color: viz('graphite300'), label: 'muted' },
  positive: { color: viz('positive') },
  negative: { color: viz('critical') },
  warning: { color: viz('warning') },
  info: { color: viz('info') },
  selected: { color: viz('sage900'), label: 'strong' },
  unselected: { color: viz('graphite100'), label: 'muted' },
  neutral: { color: viz('graphite500') },
};
/** independent categories without a meaning: tonal steps that alternate sage and graphite so neighbours stay apart */
export const CATEGORICAL: string[] = [viz('sage700'), viz('graphite500'), viz('sage500'), viz('graphite700'), viz('sage300'), viz('graphite300'), viz('sage900')];
export const seriesColor = (i: number, role?: VizRole, color?: string) => color ?? (role ? ROLES[role].color : CATEGORICAL[i % CATEGORICAL.length]!);
export const seriesDashed = (role?: VizRole, dashed?: boolean) => dashed ?? (role ? !!ROLES[role].dashed : false);

/* a variance is good or bad by what is measured: more production is good, more cost than budget is not */
export const varianceRole = (delta: number, higherIsBetter: boolean): VizRole => (delta === 0 ? 'neutral' : (delta > 0) === higherIsBetter ? 'positive' : 'negative');

/* ---------------------------------------------------------------- arithmetic (data integrity, tested) */

export type Value = number | null | undefined;
export const isValue = (v: Value): v is number => typeof v === 'number' && Number.isFinite(v);

/** a scale that always includes zero (bars are compared from zero) and covers negatives; nice round ticks */
export function niceScale(values: readonly Value[], ticks = 4): { min: number; max: number; step: number; ticks: number[] } {
  const vs = values.filter(isValue);
  const hi = Math.max(0, ...vs); const lo = Math.min(0, ...vs);
  const span = hi - lo || 1;
  const raw = span / ticks;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-12) ?? raw;
  const min = lo < 0 ? Math.floor(lo / step - 1e-9) * step : 0;
  const max = hi > 0 ? Math.ceil(hi / step - 1e-9) * step : (lo < 0 ? 0 : step);
  const out: number[] = [];
  for (let v = min; v <= max + step / 2; v += step) out.push(Math.round(v / step) * step);
  return { min, max, step, ticks: out };
}

/** an SVG path through the points; a missing value breaks the line (never drawn as zero) */
export function linePath(values: readonly Value[], x: (i: number) => number, y: (v: number) => number): string {
  let d = ''; let open = false;
  values.forEach((v, i) => { if (!isValue(v)) { open = false; return; } d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`; open = true; });
  return d;
}
/** the closed area under each unbroken run of a line, down to the baseline */
export function areaPath(values: readonly Value[], x: (i: number) => number, y: (v: number) => number, base: number): string {
  let d = ''; let run: number[] = [];
  const flush = () => { if (run.length) { d += `M${x(run[0]!).toFixed(1)},${base.toFixed(1)}${run.map((i) => `L${x(i).toFixed(1)},${y(values[i] as number).toFixed(1)}`).join('')}L${x(run[run.length - 1]!).toFixed(1)},${base.toFixed(1)}Z`; run = []; } };
  values.forEach((v, i) => { if (isValue(v)) run.push(i); else flush(); });
  flush();
  return d;
}

export interface WaterfallStep { label: string; value: number; kind?: 'delta' | 'total' }
/** each step starts where the previous ended; a total step stands on zero and must equal the running sum */
export function waterfall(steps: readonly WaterfallStep[]): { label: string; from: number; to: number; kind: 'up' | 'down' | 'total'; value: number }[] {
  let run = 0;
  return steps.map((s) => {
    if (s.kind === 'total') { run = s.value; return { label: s.label, from: 0, to: s.value, kind: 'total' as const, value: s.value }; }
    const from = run; run += s.value;
    return { label: s.label, from, to: run, kind: s.value >= 0 ? 'up' as const : 'down' as const, value: s.value };
  });
}

/** shares of a whole for a donut; negatives and missing values are not parts of a whole */
export function shares(values: readonly Value[]): number[] {
  const vs = values.map((v) => (isValue(v) && v > 0 ? v : 0));
  const total = vs.reduce((a, b) => a + b, 0);
  return total ? vs.map((v) => v / total) : vs.map(() => 0);
}

/** every n-th label so that labels of narrow bands never run into each other; the last one is always shown */
export const labelStep = (band: number, minPx = 56) => (band > 0 ? Math.max(1, Math.ceil(minPx / band)) : 1);
