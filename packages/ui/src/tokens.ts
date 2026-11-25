/* PAX design tokens (DESIGN.md §3). Source of truth for every surface: public website, Platform Owner Console,
   Company Workspace, Module Workspaces, Project Workspace. Components never hard-code a colour, size or name.
   Owner brief 1405/09/05 (ADR-015): Carbon #08090A, Graphite #15181D, Snow #F7F8FA, Steel #8B949E, Emerald #168575;
   Inter (en, fr) and Vazirmatn (fa). Extra steps exist only where WCAG 2.2 AA requires them (DESIGN.md §3.1). */

/** Ten shades, lightest to darkest (Mantine colour tuple convention). */
export type Shades = readonly [string, string, string, string, string, string, string, string, string, string];

export const BRAND_COLORS = {
  carbon: '#08090A',
  graphite: '#15181D',
  snow: '#F7F8FA',
  steel: '#8B949E',
  emerald: '#168575',
} as const;

export interface Direction {
  id: 'pax';
  name: { fa: string; en: string };
  idea: { fa: string; en: string };
  primary: Shades;
  /** Shade for filled buttons and links in light mode: >= 4.5:1 with white. */
  primaryShadeLight: number;
  /** Shade for dark mode: >= 4.5:1 on Carbon and Graphite (filled buttons use Carbon text, via autoContrast). */
  primaryShadeDark: number;
  neutral: Shades;
  dark: Shades;
  radius: 'sm' | 'md';
  chart: { light: readonly [string, string, string]; dark: readonly [string, string, string] };
}

export const DIRECTIONS: Record<Direction['id'], Direction> = {
  pax: {
    id: 'pax',
    name: { fa: 'PAX', en: 'PAX' },
    idea: { fa: 'دقیق، کم‌رنگ و مهندسی‌شده: کربن، گرافیت، برفی، فولادی و زمردی', en: 'Precise, restrained and engineered: Carbon, Graphite, Snow, Steel and Emerald' },
    /* Emerald: #168575 = shade 6 (brand). Shade 5 #22A690 is the dark-mode accent (6.57:1 on Carbon). */
    primary: ['#EBF7F4', '#CFECE5', '#A6DCCF', '#74C7B5', '#3FB09A', '#22A690', '#168575', '#127A6C', '#0E5F54', '#0A4239'],
    primaryShadeLight: 6,
    primaryShadeDark: 5,
    /* Steel neutrals from Snow (1) to Graphite (9). Steel #8B949E (5) is for icons and borders only (3.08:1 on white);
       secondary text uses shade 6 #5E6A75 (5.53:1). */
    neutral: ['#FBFBFC', '#F7F8FA', '#EEF0F3', '#E2E5EA', '#C9CED6', '#8B949E', '#5E6A75', '#3D4550', '#22272E', '#15181D'],
    /* Dark surfaces: body Carbon (7), cards and inputs Graphite (6), dimmed text Steel (2). */
    dark: ['#ECEEF1', '#C1C7CF', '#8B949E', '#4B535D', '#2A2F37', '#1E2229', '#15181D', '#08090A', '#050506', '#000000'],
    radius: 'md',
    /* Validated with the data-viz checks, all pairs: light on white; dark on Graphite and Carbon. */
    chart: { light: ['#14907F', '#3B6FD4', '#C9671C'], dark: ['#22A690', '#5B8DEF', '#D4742A'] },
  },
};

/** Semantic status colours (never reused as chart series; always with icon + label). */
export const STATUS = {
  success: 'green',
  warning: 'yellow',
  danger: 'red',
  info: 'blue',
} as const;

/* Fonts: Inter (en, fr) and Vazirmatn (fa), both OFL, self-hosted (no third-party CDN). */
export const FONT_FA = {
  vazirmatn: { name: 'Vazirmatn', family: '"Vazirmatn Variable"' },
} as const;
export const FONT_EN = {
  inter: { name: 'Inter', family: '"Inter Variable"' },
} as const;
export type FontFa = keyof typeof FONT_FA;
export type FontEn = keyof typeof FONT_EN;

export function fontStack(locale: 'fa' | 'en' | 'fr', fa: FontFa, en: FontEn): string {
  const [first, second] = locale === 'fa' ? [FONT_FA[fa].family, FONT_EN[en].family] : [FONT_EN[en].family, FONT_FA[fa].family];
  return `${first}, ${second}, system-ui, -apple-system, "Segoe UI", sans-serif`;
}

export const FONT_MONO = 'ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace';

/** 4-px spacing grid (DESIGN.md §3.4). */
export const SPACE = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64, 20: 80, 24: 96 } as const;

/** Breakpoints in px (DESIGN.md §8). */
export const BREAKPOINTS = { xs: 480, sm: 768, md: 1024, lg: 1280, xl: 1536 } as const;

/** Motion: short and functional only (DESIGN.md §3.7). */
export const MOTION = { fast: '120ms', base: '180ms', slow: '240ms', ease: 'cubic-bezier(.2,0,0,1)' } as const;
