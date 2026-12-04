/* PAX Visualization System, foundation (docs/design/VISUALIZATION_SYSTEM.md; ADR-045). One place for the colours of
   every chart (palettes with a default and alternatives for comparison, light and dark), the meaning of each series (actual,
   planned, budget, forecast...) and the pure arithmetic every chart shares (scales with a zero baseline, gaps for
   missing data, waterfall steps). Components never hard-code a colour: they ask for a role or a categorical index,
   so a change of theme here changes every chart of every module. */

/* ---------------------------------------------------------------- tokens and palettes */

export interface VizTokens {
  primary900: string; primary700: string; primary500: string; primary300: string; primary100: string; primary50: string;
  neutral900: string; neutral700: string; neutral500: string; neutral300: string; neutral100: string; neutral50: string;
  secondary900: string; secondary700: string; secondary500: string; secondary300: string; secondary100: string;
  positive: string; warning: string; critical: string; info: string;
  grid: string; axis: string;
  /** independent categories, in order */
  cat1: string; cat2: string; cat3: string; cat4: string; cat5: string; cat6: string; cat7: string; cat8: string;
  /** ordered safety severity, most severe first */
  ord1: string; ord2: string; ord3: string; ord4: string;
  /** cells of a risk matrix and the ink written on them (riskInk on low and medium, riskInkStrong on high and critical) */
  riskLow: string; riskMedium: string; riskHigh: string; riskCritical: string; riskInk: string; riskInkStrong: string;
}
export interface VizPalette { id: string; name: { fa: string; en: string; fr: string }; source: string; light: VizTokens; dark: VizTokens }

/* Refined (default, the owner's brief of 1405/09/06): Mineral Sage as the analytical family, Warm Stone for budgets,
   baselines, history and background series, Slate Blue only where more differentiation is needed, muted semantic
   colours, and muted amber to red for safety severity. Tonal first: categories alternate sage and slate and change
   lightness every second step, so that the first four stay apart under protanopia and deuteranopia too (Viénot 1999
   simulation, CIELAB distance 16 or more; tested). The dark theme turns each ramp over (the strong tone is the light one). */
const REFINED_LIGHT: VizTokens = {
  primary900: '#29473E', primary700: '#527568', primary500: '#87A397', primary300: '#B8CBC1', primary100: '#E5ECE7', primary50: '#F2F5F3',
  neutral900: '#252A27', neutral700: '#555D57', neutral500: '#8B928C', neutral300: '#D6DAD5', neutral100: '#E9ECE8', neutral50: '#F7F8F6',
  secondary900: '#3C5060', secondary700: '#627B8C', secondary500: '#96AAB7', secondary300: '#C4D0D8', secondary100: '#E8EDF0',
  positive: '#4F8064', warning: '#B58B47', critical: '#B45550', info: '#627B8C',
  grid: '#ECEEEB', axis: '#D6DAD5',
  cat1: '#527568', cat2: '#627B8C', cat3: '#B8CBC1', cat4: '#3C5060', cat5: '#8B928C', cat6: '#29473E', cat7: '#96AAB7', cat8: '#555D57',
  ord1: '#7E3A36', ord2: '#B45550', ord3: '#B58B47', ord4: '#E2D0A8',
  riskLow: '#E5ECE7', riskMedium: '#EFD9A6', riskHigh: '#DDAE6E', riskCritical: '#C97C75', riskInk: '#252A27', riskInkStrong: '#252A27',
};
const REFINED_DARK: VizTokens = {
  primary900: '#E5ECE7', primary700: '#9AB6A9', primary500: '#6B8C7E', primary300: '#3A5248', primary100: '#202C27', primary50: '#18201C',
  neutral900: '#F0F1EF', neutral700: '#C3C8C3', neutral500: '#8E958F', neutral300: '#454B47', neutral100: '#2B302D', neutral50: '#1D201E',
  secondary900: '#E8EDF0', secondary700: '#A3B5C1', secondary500: '#71899A', secondary300: '#3A4A56', secondary100: '#232C33',
  positive: '#82B496', warning: '#D6AE6C', critical: '#DB8780', info: '#A3B5C1',
  grid: '#232724', axis: '#3A403C',
  cat1: '#9AB6A9', cat2: '#71899A', cat3: '#3A5248', cat4: '#E8EDF0', cat5: '#8E958F', cat6: '#C3C8C3', cat7: '#6B8C7E', cat8: '#A3B5C1',
  ord1: '#E59A93', ord2: '#C7655F', ord3: '#D6AE6C', ord4: '#5A5040',
  riskLow: '#22302A', riskMedium: '#544829', riskHigh: '#B08850', riskCritical: '#E08F87', riskInk: '#F0F1EF', riskInkStrong: '#18201C',
};

/* The owner's earlier palette (five muted families, the brown one removed), kept for comparison in the Lab. */
const FAMILIES_LIGHT: VizTokens = {
  primary900: '#254D49', primary700: '#477B72', primary500: '#83A69B', primary300: '#B9D0C6', primary100: '#E5EDE8', primary50: '#F2F6F4',
  neutral900: '#292D30', neutral700: '#50565A', neutral500: '#7A8185', neutral300: '#ABB0B3', neutral100: '#D8DBDD', neutral50: '#F0F1F2',
  secondary900: '#30465C', secondary700: '#57758E', secondary500: '#8CA5B8', secondary300: '#C0D0DC', secondary100: '#E8EDF2',
  positive: '#4F8A5B', warning: '#A87A2C', critical: '#B5524A', info: '#57758E',
  grid: '#EDEFF0', axis: '#C9CDD0',
  cat1: '#477B72', cat2: '#646D91', cat3: '#737E57', cat4: '#57758E', cat5: '#648477', cat6: '#254D49', cat7: '#3C405D', cat8: '#454D35',
  ord1: '#662506', ord2: '#CC4C02', ord3: '#FB9A29', ord4: '#FEE391',
  riskLow: '#E5EDE8', riskMedium: '#FEE391', riskHigh: '#FB9A29', riskCritical: '#CC4C02', riskInk: '#292D30', riskInkStrong: '#FFFFFF',
};
const FAMILIES_DARK: VizTokens = {
  primary900: '#E5EDE8', primary700: '#83A69B', primary500: '#477B72', primary300: '#2F524D', primary100: '#1C302D', primary50: '#162220',
  neutral900: '#E6E8EA', neutral700: '#BCC1C4', neutral500: '#8E9599', neutral300: '#62686C', neutral100: '#3A3F42', neutral50: '#26292B',
  secondary900: '#E8EDF2', secondary700: '#8CA5B8', secondary500: '#57758E', secondary300: '#30465C', secondary100: '#1E2A36',
  positive: '#7DB58A', warning: '#D4A85C', critical: '#DE857C', info: '#8CA5B8',
  grid: '#232629', axis: '#3A3F42',
  cat1: '#83A69B', cat2: '#959EBB', cat3: '#A0AA88', cat4: '#8CA5B8', cat5: '#96ADA0', cat6: '#477B72', cat7: '#646D91', cat8: '#737E57',
  ord1: '#CC4C02', ord2: '#FB9A29', ord3: '#FEC44F', ord4: '#FFF7BC',
  riskLow: '#1C302D', riskMedium: '#5C4A1C', riskHigh: '#8A5414', riskCritical: '#A33C0A', riskInk: '#E6E8EA', riskInkStrong: '#E6E8EA',
};

/* Paul Tol, "Colour Schemes", SRON/EPS/TN/09-002 issue 3.2 (18 August 2021): "muted" for categories (in the order the
   note recommends) and "YlOrBr" for order, both colour-blind safe; values read from the note. Kept for comparison. */
export const TOL_MUTED = { rose: '#CC6677', indigo: '#332288', sand: '#DDCC77', green: '#117733', cyan: '#88CCEE', wine: '#882255', teal: '#44AA99', olive: '#999933', purple: '#AA4499' } as const;
export const TOL_YLORBR = ['#FFFFE5', '#FFF7BC', '#FEE391', '#FEC44F', '#FB9A29', '#EC7014', '#CC4C02', '#993404', '#662506'] as const;
const TOL_LIGHT: VizTokens = { ...FAMILIES_LIGHT,
  cat1: TOL_MUTED.rose, cat2: TOL_MUTED.indigo, cat3: TOL_MUTED.sand, cat4: TOL_MUTED.green, cat5: TOL_MUTED.cyan, cat6: TOL_MUTED.wine, cat7: TOL_MUTED.teal, cat8: TOL_MUTED.olive };
const TOL_DARK: VizTokens = { ...FAMILIES_DARK,
  cat1: TOL_MUTED.rose, cat2: TOL_MUTED.sand, cat3: TOL_MUTED.cyan, cat4: TOL_MUTED.teal, cat5: TOL_MUTED.olive, cat6: TOL_MUTED.purple, cat7: TOL_MUTED.green, cat8: TOL_MUTED.indigo };

/* Indigo night (the owner, 1405/09/14: "the colours of this chart on linear.app are beautiful, use them"). The family
   the owner pointed at: graphite surfaces, a calm grey for the whole (scope, budget), warm yellow for what has started,
   indigo for what is done, with a soft indigo fill; red and green only for a change that is bad or good. Values are
   PAX's own, tuned for 3:1 marks and colour-vision distance (tested like the default). */
const NIGHT_LIGHT: VizTokens = {
  primary900: '#2E3592', primary700: '#5E6AD2', primary500: '#9298E6', primary300: '#C6C9F4', primary100: '#ECEDFC', primary50: '#F5F6FE',
  neutral900: '#1B1C1F', neutral700: '#4C4F57', neutral500: '#8A8F98', neutral300: '#D3D5DA', neutral100: '#EBECEF', neutral50: '#F7F8F8',
  secondary900: '#06545E', secondary700: '#0A8494', secondary500: '#4FC0CF', secondary300: '#B5E6EC', secondary100: '#E3F6F8',
  positive: '#1F8A3A', warning: '#A67C00', critical: '#D23F3F', info: '#0A8494',
  grid: '#EEEFF2', axis: '#D3D5DA',
  cat1: '#5E6AD2', cat2: '#A67C00', cat3: '#0A8494', cat4: '#2E3592', cat5: '#F4A47E', cat6: '#145C28', cat7: '#8A8F98', cat8: '#8B5CD6',
  ord1: '#9E2620', ord2: '#E0622E', ord3: '#D9A400', ord4: '#F3E3A6',
  riskLow: '#E6F4EA', riskMedium: '#F7E7A6', riskHigh: '#F4B183', riskCritical: '#E58A8A', riskInk: '#1B1C1F', riskInkStrong: '#1B1C1F',
};
const NIGHT_DARK: VizTokens = {
  primary900: '#D3D6FF', primary700: '#7C83F2', primary500: '#4A52A8', primary300: '#363B78', primary100: '#1E2040', primary50: '#16172B',
  neutral900: '#F7F8F8', neutral700: '#D0D6E0', neutral500: '#62666D', neutral300: '#3E4046', neutral100: '#232326', neutral50: '#1C1C1F',
  secondary900: '#D5F6FA', secondary700: '#4FC9D9', secondary500: '#00A3B5', secondary300: '#0E4F58', secondary100: '#0D2A2F',
  positive: '#3DBA5E', warning: '#F0BF00', critical: '#EB5757', info: '#4FC9D9',
  grid: '#1F2023', axis: '#34343A',
  cat1: '#7C83F2', cat2: '#F0BF00', cat3: '#4FC9D9', cat4: '#E8E9FF', cat5: '#FC7840', cat6: '#3DBA5E', cat7: '#8A8F98', cat8: '#B78CF0',
  ord1: '#FF8A80', ord2: '#FC7840', ord3: '#F0BF00', ord4: '#5A4E1E',
  riskLow: '#1B2A22', riskMedium: '#4A3F12', riskHigh: '#E09A5C', riskCritical: '#F08C8C', riskInk: '#F7F8F8', riskInkStrong: '#16172B',
};

export const VIZ_PALETTES: readonly VizPalette[] = [
  { id: 'night', name: { fa: 'نیلی شب (پیش‌فرض)', en: 'Indigo night (default)', fr: 'Indigo nuit (par défaut)' }, source: 'Owner 1405/09/14 (ADR-080): the chart colours liked on linear.app, values tuned for PAX', light: NIGHT_LIGHT, dark: NIGHT_DARK },
  { id: 'refined', name: { fa: 'پالت آرام (پیشین)', en: 'Refined (earlier default)', fr: 'Affinée (ancienne)' }, source: 'Owner brief 1405/09/06: Mineral Sage, Warm Stone, Slate Blue', light: REFINED_LIGHT, dark: REFINED_DARK },
  { id: 'families', name: { fa: 'پنج خانواده', en: 'Five families', fr: 'Cinq familles' }, source: 'Owner palette 1405/09/06 (taupe removed); severity Tol YlOrBr', light: FAMILIES_LIGHT, dark: FAMILIES_DARK },
  { id: 'tol', name: { fa: 'پاول تول', en: 'Paul Tol', fr: 'Paul Tol' }, source: 'Paul Tol, SRON/EPS/TN/09-002 issue 3.2: muted and YlOrBr', light: TOL_LIGHT, dark: TOL_DARK },
];
export const VIZ_LIGHT: VizTokens = NIGHT_LIGHT;
export const VIZ_DARK: VizTokens = NIGHT_DARK;

const kebab = (k: string) => k.replace(/([a-z])([0-9])/g, '$1-$2').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
/** CSS custom property of each token: primary700 -> --viz-primary-700, riskLow -> --viz-risk-low */
export const VIZ_VAR = Object.fromEntries(Object.keys(VIZ_LIGHT).map((k) => [k, `--viz-${kebab(k)}`])) as Record<keyof VizTokens, string>;
export const viz = (k: keyof VizTokens) => `var(${VIZ_VAR[k]})`;
/** tones that draw a meaningful mark on their own: 3:1 against the surface (the light tones are references and fills) */
export const VIZ_MARKS: (keyof VizTokens)[] = ['primary900', 'primary700', 'neutral900', 'neutral700', 'secondary900', 'secondary700', 'positive', 'warning', 'critical', 'info', 'cat1', 'cat2', 'ord1', 'ord2'];

/** the CSS of every palette (styles.css carries it between the viz markers; a test keeps the two equal) */
export function vizCss(): string {
  const block = (sel: string, t: VizTokens) => `${sel} {\n${(Object.keys(t) as (keyof VizTokens)[]).map((k) => `  ${VIZ_VAR[k]}: ${t[k].toLowerCase()};`).join('\n')}\n}`;
  const [def, ...alts] = VIZ_PALETTES;
  return [
    block(':root', def!.light), block('[data-theme="dark"]', def!.dark),
    ...alts.flatMap((p) => [block(`[data-viz-palette="${p.id}"]`, p.light), block(`[data-theme="dark"] [data-viz-palette="${p.id}"],\n[data-viz-palette="${p.id}"][data-theme="dark"]`, p.dark)]),
    block(`[data-viz-palette="${def!.id}"]`, def!.light), block(`[data-theme="dark"] [data-viz-palette="${def!.id}"],\n[data-viz-palette="${def!.id}"][data-theme="dark"]`, def!.dark),
  ].join('\n');
}

export const CAT_VAR = Array.from({ length: 8 }, (_, i) => `--viz-cat-${i + 1}`);
export const ORD_VAR = Array.from({ length: 4 }, (_, i) => `--viz-ord-${i + 1}`);
/** n ordered levels, most severe first (n up to 4) */
export const ordinal = (n: number) => ORD_VAR.slice(0, Math.max(1, Math.min(4, n))).map((v) => `var(${v})`);

/* ---------------------------------------------------------------- semantic roles */

/** what a series means; the same meaning has the same look in every module */
export type VizRole =
  | 'actual' | 'planned' | 'budget' | 'committed' | 'forecast' | 'baseline' | 'historical'
  | 'positive' | 'negative' | 'warning' | 'info' | 'selected' | 'unselected' | 'neutral';
export interface RoleStyle {
  color: string;
  /** a dash pattern for lines (forecast dashes, baseline dots) */
  dash?: string;
  /** line width; the actual is the strongest line */
  width?: number;
  /** bars of a forecast are hatched, so they read as not yet real without colour */
  pattern?: 'hatch';
  label?: 'strong' | 'muted';
}
/* Actual, planned and forecast differ by colour hierarchy AND by line style, width and pattern, never by colour alone */
export const ROLES: Record<VizRole, RoleStyle> = {
  actual: { color: viz('primary700'), width: 2.25, label: 'strong' },
  planned: { color: viz('primary500'), width: 1.5, label: 'muted' },
  budget: { color: viz('neutral300'), width: 1.5, label: 'muted' },
  committed: { color: viz('secondary700'), width: 1.75 },
  forecast: { color: viz('primary700'), dash: '5 4', width: 1.75, pattern: 'hatch' },
  baseline: { color: viz('neutral700'), dash: '1.5 3', width: 1.5, label: 'muted' },
  historical: { color: viz('neutral500'), width: 1.5, label: 'muted' },
  positive: { color: viz('positive') },
  negative: { color: viz('critical') },
  warning: { color: viz('warning') },
  info: { color: viz('info') },
  selected: { color: viz('primary900'), width: 2.5, label: 'strong' },
  unselected: { color: viz('neutral300'), width: 1.25, label: 'muted' },
  neutral: { color: viz('neutral500') },
};
/** independent categories without a meaning: --viz-cat-1..8 of the active palette */
export const CATEGORICAL: string[] = CAT_VAR.map((v) => `var(${v})`);
export const seriesColor = (i: number, role?: VizRole, color?: string) => color ?? (role ? ROLES[role].color : CATEGORICAL[i % CATEGORICAL.length]!);
export const seriesDash = (role?: VizRole, dashed?: boolean) => (dashed ? '5 4' : dashed === false ? undefined : role ? ROLES[role].dash : undefined);
export const seriesDashed = (role?: VizRole, dashed?: boolean) => !!seriesDash(role, dashed);
export const seriesWidth = (role?: VizRole) => (role ? ROLES[role].width : undefined) ?? 1.75;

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

/** a smooth curve through the points that never overshoots them (monotone cubic, Fritsch and Carlson 1980): a running
 *  total drawn smooth still never seems to go down or past a value it did not reach; a missing value breaks the curve */
export function smoothPath(values: readonly Value[], x: (i: number) => number, y: (v: number) => number): string {
  let d = ''; let run: number[] = [];
  const flush = () => {
    const n = run.length;
    if (n === 1) d += `M${x(run[0]!).toFixed(1)},${y(values[run[0]!] as number).toFixed(1)}`;
    if (n >= 2) {
      const px = run.map(x); const py = run.map((i) => y(values[i] as number));
      const dx = px.slice(1).map((v, k) => v - px[k]!); const m = py.slice(1).map((v, k) => (v - py[k]!) / (dx[k] || 1));
      const t = px.map((_, k) => (k === 0 ? m[0]! : k === n - 1 ? m[n - 2]! : m[k - 1]! * m[k]! <= 0 ? 0 : (m[k - 1]! + m[k]!) / 2));
      for (let k = 0; k < n - 1; k++) {
        if (m[k] === 0) { t[k] = 0; t[k + 1] = 0; continue; }
        const a = t[k]! / m[k]!; const b = t[k + 1]! / m[k]!; const h = a * a + b * b;
        if (h > 9) { const s3 = 3 / Math.sqrt(h); t[k] = s3 * a * m[k]!; t[k + 1] = s3 * b * m[k]!; }
      }
      d += `M${px[0]!.toFixed(1)},${py[0]!.toFixed(1)}`;
      for (let k = 0; k < n - 1; k++) {
        const h = dx[k]! / 3;
        d += `C${(px[k]! + h).toFixed(1)},${(py[k]! + t[k]! * h).toFixed(1)} ${(px[k + 1]! - h).toFixed(1)},${(py[k + 1]! - t[k + 1]! * h).toFixed(1)} ${px[k + 1]!.toFixed(1)},${py[k + 1]!.toFixed(1)}`;
      }
    }
    run = [];
  };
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
