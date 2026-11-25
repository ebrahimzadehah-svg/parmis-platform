/* Design tokens (Phase 2, deliverable 2.2).
   Everything visual that a customer or a future rebrand may change lives here as data:
   product name, palette direction, fonts, radius. No component hard-codes a colour or a name (TD-17). */

/** Ten shades, lightest to darkest (the Mantine colour tuple convention). */
export type Shades = readonly [string, string, string, string, string, string, string, string, string, string];

export interface Direction {
  id: 'teal26' | 'steel' | 'blue' | 'violet' | 'emerald' | 'ember';
  name: { fa: string; en: string };
  idea: { fa: string; en: string };
  /** Brand colour. */
  primary: Shades;
  /** Shade index used for filled buttons and links in light mode; must give >= 4.5:1 with white (WCAG AA). */
  primaryShadeLight: number;
  /** Shade index used in dark mode; must give >= 4.5:1 against the dark background. */
  primaryShadeDark: number;
  /** Neutrals for text, borders and surfaces (light mode). */
  neutral: Shades;
  /** Dark-mode surfaces, lightest to darkest (Mantine `dark` tuple). */
  dark: Shades;
  radius: 'sm' | 'md' | 'lg';
  /** Chart series, fixed order, validated with the data-viz checks (VISUAL_IDENTITY §4). */
  chart: { light: readonly [string, string, string]; dark: readonly [string, string, string] };
}

/* Neutral sets shared by several directions */
const SLATE: Shades = ['#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#94a3b8', '#64748b', '#475569', '#334155', '#1e293b', '#0f172a'];
const SLATE_DARK: Shades = ['#c9d1db', '#a7b1bf', '#7c8899', '#566273', '#3a4554', '#2a3340', '#1f2731', '#171e26', '#11171e', '#0b1015'];
const ZINC: Shades = ['#fafafa', '#f4f4f5', '#e4e4e7', '#d4d4d8', '#a1a1aa', '#71717a', '#52525b', '#3f3f46', '#27272a', '#18181b'];
const ZINC_DARK: Shades = ['#e4e4e7', '#c4c4cc', '#9a9aa4', '#6b6b75', '#46464f', '#2e2e35', '#232328', '#18181c', '#111114', '#0a0a0c'];
/* Reference chart palette, first three slots (all-pairs safe in both modes) */
const REF_CHART = { light: ['#2a78d6', '#eb6834', '#1baf7a'], dark: ['#3987e5', '#d95926', '#199e70'] } as const;

export const DIRECTIONS: Record<Direction['id'], Direction> = {
  /* 2026 trend direction (owner request, 1405/09/05), from the year's two reference colour forecasts:
     WGSN x Coloro Colour of the Year 2026 "Transformative Teal" (Coloro 092-37-14, a deep blue-green, used here as
     the brand colour), Pantone Color of the Year 2026 "Cloud Dancer" (PANTONE 11-4201, #F0EEE9, the light page
     background), WGSN key colour "Fresh Purple" (chart accent), and a dark-first navy (#0b1622) matching the logo. */
  teal26: {
    id: 'teal26',
    name: { fa: 'فیروزه‌ای ۲۰۲۶', en: 'Teal 2026' },
    idea: { fa: 'رنگ‌های سال ۲۰۲۶: Transformative Teal (رنگ سال WGSN و Coloro) با Cloud Dancer (رنگ سال Pantone) و سرمه‌ای تیره، هم‌خانواده با لوگو', en: 'The 2026 colours: Transformative Teal (WGSN x Coloro colour of the year) with Cloud Dancer (Pantone colour of the year) and deep navy, matching the logo' },
    primary: ['#e7f6f4', '#c6eae5', '#99d8cf', '#66c2b7', '#38a99e', '#1a9087', '#11766f', '#0e5f5a', '#0c4b48', '#093735'],
    primaryShadeLight: 6, primaryShadeDark: 4,
    /* warm neutrals built on Cloud Dancer (#f0eee9 = shade 1) */
    neutral: ['#faf9f6', '#f0eee9', '#e3e0d9', '#cfcac1', '#a8a297', '#78726a', '#57524b', '#403c37', '#2a2724', '#1a1816'],
    dark: ['#d3dbe4', '#aeb9c7', '#808ea0', '#596779', '#3b4859', '#263344', '#172232', '#0b1622', '#08111a', '#050b11'],
    radius: 'lg',
    chart: { light: ['#0f9488', '#8a4fd8', '#c9671c'], dark: ['#1aa396', '#9672ec', '#d4742a'] },
  },
  steel: {
    id: 'steel',
    name: { fa: 'فولاد و فیروزه‌ای', en: 'Steel & Teal' },
    idea: { fa: 'آرام و فنی؛ انتخاب قبلی (ADR-013)', en: 'Calm and technical; the previous choice (ADR-013)' },
    primary: ['#e6f6f5', '#c4eae7', '#9cdad5', '#6cc6be', '#40b2a8', '#209c91', '#15847a', '#106b63', '#0d544e', '#093d39'],
    primaryShadeLight: 7, primaryShadeDark: 4, neutral: SLATE, dark: SLATE_DARK, radius: 'md',
    chart: { light: ['#0f9488', '#eb6834', '#2a78d6'], dark: ['#1aa396', '#d95926', '#3987e5'] },
  },
  blue: {
    id: 'blue',
    name: { fa: 'آبی برقی', en: 'Electric Blue' },
    idea: { fa: 'زنده و امروزی، رایج در محصولات SaaS جدید؛ زمینه‌ی خاکستری سرد', en: 'Vivid and current, common in new SaaS products; cool grey base' },
    primary: ['#eff4ff', '#dbe6fe', '#bfd3fe', '#93b4fd', '#6090fa', '#3b6ef6', '#2552eb', '#1d41d8', '#1e36af', '#1e318a'],
    primaryShadeLight: 6, primaryShadeDark: 4, neutral: ZINC, dark: ZINC_DARK, radius: 'lg', chart: REF_CHART,
  },
  violet: {
    id: 'violet',
    name: { fa: 'بنفش', en: 'Violet' },
    idea: { fa: 'متمایز و خلاق؛ در صنعت ساخت کمتر دیده می‌شود، پس به یاد می‌ماند', en: 'Distinct and creative; rare in construction software, so memorable' },
    primary: ['#f5f3ff', '#ede9fe', '#ddd6fe', '#c4b5fd', '#a78bfa', '#8b5cf6', '#7c3aed', '#6d28d9', '#5b21b6', '#4c1d95'],
    primaryShadeLight: 6, primaryShadeDark: 4, neutral: ZINC, dark: ZINC_DARK, radius: 'lg', chart: REF_CHART,
  },
  emerald: {
    id: 'emerald',
    name: { fa: 'زمردی', en: 'Emerald' },
    idea: { fa: 'تازه و مثبت؛ تداعی رشد و پیشرفت پروژه', en: 'Fresh and positive; suggests growth and progress' },
    primary: ['#ecfdf5', '#d1fae5', '#a7f3d0', '#6ee7b7', '#34d399', '#10b981', '#059669', '#047857', '#065f46', '#064e3b'],
    primaryShadeLight: 7, primaryShadeDark: 4, neutral: SLATE, dark: SLATE_DARK, radius: 'lg', chart: REF_CHART,
  },
  ember: {
    id: 'ember',
    name: { fa: 'نارنجی آتشین', en: 'Ember' },
    idea: { fa: 'پرانرژی و نزدیک به رنگ ایمنی کارگاه؛ با زمینه‌ی تیره‌ی جوهری', en: 'Energetic, close to site-safety orange; on an ink-dark base' },
    primary: ['#fff7ed', '#ffedd5', '#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12'],
    primaryShadeLight: 7, primaryShadeDark: 4, neutral: ZINC, dark: ZINC_DARK, radius: 'md', chart: REF_CHART,
  },
};

/** Semantic status colours shared by all directions (each chosen to pass AA as text on white at shade 7). */
export const STATUS = {
  success: 'green',
  warning: 'yellow',
  danger: 'red',
  info: 'blue',
} as const;

/* Font options. All OFL (free for commercial use), self-hosted from npm, full Persian coverage (U+0600-06FF). */
export const FONT_FA = {
  vazirmatn: { name: 'Vazirmatn', family: '"Vazirmatn Variable"' },
  estedad: { name: 'Estedad', family: '"Estedad Variable"' },
  plex: { name: 'IBM Plex Sans Arabic', family: '"IBM Plex Sans Arabic"' },
  readex: { name: 'Readex Pro', family: '"Readex Pro Variable"' },
  alexandria: { name: 'Alexandria', family: '"Alexandria Variable"' },
} as const;
export const FONT_EN = {
  inter: { name: 'Inter', family: '"Inter Variable"' },
  geist: { name: 'Geist', family: '"Geist Variable"' },
} as const;
export type FontFa = keyof typeof FONT_FA;
export type FontEn = keyof typeof FONT_EN;

export function fontStack(locale: 'fa' | 'en', fa: FontFa, en: FontEn): string {
  const [first, second] = locale === 'fa' ? [FONT_FA[fa].family, FONT_EN[en].family] : [FONT_EN[en].family, FONT_FA[fa].family];
  return `${first}, ${second}, system-ui, sans-serif`;
}

export const FONT_MONO = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
