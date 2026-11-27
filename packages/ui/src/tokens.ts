/* PAX design tokens as TypeScript constants (DESIGN.md §3). They mirror the CSS variables in styles.css, which is what
   components actually read; packages/ui/test checks that both stay identical and that every text pair meets WCAG 2.2 AA.
   Base: owner palette (ADR-015). UI accent: Emerald (ADR-017, which supersedes ADR-016 for the UI accent).
   The logo keeps its own colours (navy outline, Sky beam): see Logo.tsx. Logo colours are NOT the UI accent. */

/** The owner's suggested palette, as given in the brief (light mode). */
export const OWNER_PALETTE = {
  background: '#FAFAFA',
  surface: '#FFFFFF',
  sidebar: '#F4F4F5',
  border: '#E4E4E7',
  text: '#18181B',
  /** Brief value; 4.40:1 on Sidebar, so secondary text uses the AA step `fg2` instead (DESIGN.md §3.1). */
  textSecondary: '#71717A',
  emerald: '#168575',
} as const;

export interface ThemeTokens {
  bg: string;
  surface: string;
  surface2: string;
  surface3: string;
  sidebar: string;
  sidebarHover: string;
  sidebarActive: string;
  line: string;
  lineStrong: string;
  /** Boundary of form controls: >= 3:1 against surface and background (WCAG 1.4.11). */
  lineInput: string;
  fg: string;
  fg2: string;
  fg2Sidebar: string;
  /** Icons and decoration only, never text. */
  fg3: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  neutral: string;
  neutralSoft: string;
  purple: string;
  purpleSoft: string;
  accent: string;
  accentHover: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
  accentSoftStrong: string;
  focus: string;
  chart1: string;
  chart2: string;
  chart3: string;
}

export const LIGHT: ThemeTokens = {
  bg: '#FAFAFA',
  surface: '#FFFFFF',
  surface2: '#F4F4F5',
  surface3: '#ECECEE',
  sidebar: '#F4F4F5',
  sidebarHover: '#E9E9EC',
  sidebarActive: '#E4E4E7',
  line: '#E4E4E7',
  lineStrong: '#C9C9CF',
  lineInput: '#8F8F98',
  fg: '#18181B',
  fg2: '#6B6B73',
  fg2Sidebar: '#63636B',
  fg3: '#A1A1AA',
  success: '#15803D',
  successSoft: '#ECFDF3',
  warning: '#B45309',
  warningSoft: '#FFF7E6',
  danger: '#C42B2B',
  dangerSoft: '#FDF0F0',
  info: '#1D5FBF',
  infoSoft: '#EEF4FD',
  neutral: '#63636B',
  neutralSoft: '#F4F4F5',
  purple: '#7342C7',
  purpleSoft: '#F4EFFC',
  accent: '#168575',
  accentHover: '#127A6C',
  onAccent: '#FFFFFF',
  accentText: '#127A6C',
  accentSoft: '#E7F3F1',
  accentSoftStrong: '#CFE8E3',
  focus: '#168575',
  chart1: '#527568',
  chart2: '#627B8C',
  chart3: '#555D57',
};

export const DARK: ThemeTokens = {
  bg: '#09090B',
  surface: '#111113',
  surface2: '#18181B',
  surface3: '#222226',
  sidebar: '#0C0C0E',
  sidebarHover: '#18181B',
  sidebarActive: '#212125',
  line: '#27272A',
  lineStrong: '#3F3F46',
  lineInput: '#6B6B74',
  fg: '#FAFAFA',
  fg2: '#A1A1AA',
  fg2Sidebar: '#A1A1AA',
  fg3: '#63636B',
  success: '#4ADE80',
  successSoft: '#0F2418',
  warning: '#FBBF24',
  warningSoft: '#2A1F08',
  danger: '#F87171',
  dangerSoft: '#2C1213',
  info: '#6EA8FE',
  infoSoft: '#0F1D33',
  neutral: '#A1A1AA',
  neutralSoft: '#1C1C1F',
  purple: '#B195F5',
  purpleSoft: '#1F1730',
  accent: '#22A690',
  accentHover: '#2BB9A1',
  onAccent: '#09090B',
  accentText: '#2BB9A1',
  accentSoft: '#0E2622',
  accentSoftStrong: '#13362F',
  focus: '#22A690',
  chart1: '#9AB6A9',
  chart2: '#A3B5C1',
  chart3: '#C3C8C3',
};

/** CSS custom property behind each token (styles.css). */
export const CSS_VAR: Record<keyof ThemeTokens, string> = {
  bg: '--bg', surface: '--surface', surface2: '--surface-2', surface3: '--surface-3', sidebar: '--sidebar', sidebarHover: '--sidebar-hover',
  sidebarActive: '--sidebar-active', line: '--line', lineStrong: '--line-strong', lineInput: '--line-input', fg: '--fg', fg2: '--fg-2',
  fg2Sidebar: '--fg-2-sidebar', fg3: '--fg-3', success: '--success', successSoft: '--success-soft', warning: '--warning', warningSoft: '--warning-soft',
  danger: '--danger', dangerSoft: '--danger-soft', info: '--info', infoSoft: '--info-soft', neutral: '--neutral', neutralSoft: '--neutral-soft',
  purple: '--purple', purpleSoft: '--purple-soft', accent: '--accent', accentHover: '--accent-hover', onAccent: '--on-accent',
  accentText: '--accent-text', accentSoft: '--accent-soft', accentSoftStrong: '--accent-soft-strong', focus: '--focus',
  chart1: '--chart-1', chart2: '--chart-2', chart3: '--chart-3',
};

/** Legacy chart tones (first three categories of the default palette); new charts use the roles and palettes of charts/viz.ts (ADR-045). */
export const CHART = {
  light: [LIGHT.chart1, LIGHT.chart2, LIGHT.chart3],
  dark: [DARK.chart1, DARK.chart2, DARK.chart3],
} as const;

/** Text / background pairs the components actually use; all must reach 4.5:1 (AA, normal text). */
export const TEXT_PAIRS: ReadonlyArray<readonly [keyof ThemeTokens, keyof ThemeTokens]> = [
  ['fg', 'bg'], ['fg', 'surface'], ['fg', 'surface2'], ['fg', 'sidebar'],
  ['fg2', 'bg'], ['fg2', 'surface'], ['fg2', 'surface2'], ['fg2Sidebar', 'sidebar'], ['fg2Sidebar', 'sidebarHover'], ['fg2Sidebar', 'sidebarActive'],
  ['accentText', 'bg'], ['accentText', 'surface'], ['accentText', 'accentSoft'], ['onAccent', 'accent'], ['onAccent', 'accentHover'],
  ['success', 'successSoft'], ['warning', 'warningSoft'], ['danger', 'dangerSoft'], ['info', 'infoSoft'], ['neutral', 'neutralSoft'], ['purple', 'purpleSoft'],
  ['success', 'surface'], ['warning', 'surface'], ['danger', 'surface'], ['info', 'surface'], ['purple', 'surface'],
];

/** Non-text pairs (focus ring, form-control boundaries, chart marks): 3:1 (WCAG 1.4.11). */
export const NON_TEXT_PAIRS: ReadonlyArray<readonly [keyof ThemeTokens, keyof ThemeTokens]> = [
  ['focus', 'surface'], ['focus', 'bg'], ['lineInput', 'surface'], ['lineInput', 'bg'], ['accent', 'surface'],
  ['chart1', 'surface'], ['chart2', 'surface'], ['chart3', 'surface'],
];

/* Typography: Inter (en, fr) and Vazirmatn (fa), variable, OFL, self-hosted. */
export const FONT_FAMILY = { en: '"Inter Variable"', fa: '"Vazirmatn Variable"' } as const;
export const FONT_MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';

/** Font stack for a locale: Latin first in every locale (Inter has no Arabic script, so Persian falls through to Vazirmatn). */
export function fontStack(_locale: 'fa' | 'en' | 'fr' = 'fa'): string {
  return `${FONT_FAMILY.en}, ${FONT_FAMILY.fa}, ui-sans-serif, system-ui, sans-serif`;
}

/** Type ramp (px): size / line height. Weights 400, 500, 600 only. */
export const TYPE = {
  '2xs': [11, 16], xs: [12, 16], sm: [13, 20], base: [14, 20], lg: [16, 24], xl: [20, 28], '2xl': [24, 32],
} as const;
export const WEIGHTS = [400, 500, 600] as const;

/** 4-px spacing grid. */
export const SPACE = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

/** Radii (px): nothing larger except avatars and pills. */
export const RADIUS = { xs: 3, sm: 4, md: 6, lg: 8 } as const;

/** Density modes: row height, control height, cell padding (px). */
export const DENSITY = {
  comfortable: { row: 36, control: 32, cell: 12 },
  compact: { row: 30, control: 28, cell: 10 },
} as const;

/** Layout constants of the application shell (px). */
export const SHELL = { sidebar: 240, rail: 52, topBar: 44, pageGutter: 24, sheetMin: 480, sheetMax: 640 } as const;

/** Breakpoints (px). */
export const BREAKPOINTS = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 } as const;

/** Motion: short and functional only. */
export const MOTION = { fast: '120ms', base: '140ms', sheet: '180ms', ease: 'cubic-bezier(.2,.8,.2,1)' } as const;

/** Navigation surfaces of the application shell (ADR-033, alternative B "Premium Hybrid"): a graphite sidebar beside a
    light workspace. Independent of the content tokens so the workspace keeps its light surfaces. */
export const NAV = {
  light: { bg: '#15171C', fg: '#E7E8EA', fg2: '#9A9CA3', hover: '#1F2228', active: '#262A31', activeFg: '#FFFFFF', line: '#262931', tile: '#22A690' },
  dark: { bg: '#0A0B0D', fg: '#E7E8EA', fg2: '#9A9CA3', hover: '#18181B', active: '#1D2026', activeFg: '#FFFFFF', line: '#1F1F23', tile: '#22A690' },
} as const;
export const NAV_VAR = { bg: '--nav-bg', fg: '--nav-fg', fg2: '--nav-fg-2', hover: '--nav-hover', active: '--nav-active', activeFg: '--nav-active-fg', line: '--nav-line', tile: '--nav-tile' } as const;
