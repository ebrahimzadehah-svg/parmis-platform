/* Design tokens (Phase 2, deliverable 2.2).
   Everything visual that a customer or a future rebrand may change lives here as data:
   product name, palette direction, fonts, radius. No component hard-codes a colour or a name (TD-17). */

/** Ten shades, lightest to darkest (the Mantine colour tuple convention). */
export type Shades = readonly [string, string, string, string, string, string, string, string, string, string];

export interface Direction {
  id: 'steel' | 'earth' | 'indigo';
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
  radius: 'xs' | 'sm' | 'md';
}

export const DIRECTIONS: Record<Direction['id'], Direction> = {
  steel: {
    id: 'steel',
    name: { fa: 'فولاد و فیروزه‌ای', en: 'Steel & Teal' },
    idea: { fa: 'آرام، فنی و قابل اعتماد؛ مناسب کاربر مالی و مدیریتی که ساعت‌ها با جدول کار می‌کند', en: 'Calm, technical and trustworthy; suits finance and management users who work with tables for hours' },
    primary: ['#e6f6f5', '#c4eae7', '#9cdad5', '#6cc6be', '#40b2a8', '#209c91', '#15847a', '#106b63', '#0d544e', '#093d39'],
    primaryShadeLight: 7,
    primaryShadeDark: 4,
    neutral: ['#f8fafc', '#f1f5f9', '#e2e8f0', '#cbd5e1', '#94a3b8', '#64748b', '#475569', '#334155', '#1e293b', '#0f172a'],
    dark: ['#c9d1db', '#a7b1bf', '#7c8899', '#566273', '#3a4554', '#2a3340', '#1f2731', '#171e26', '#11171e', '#0b1015'],
    radius: 'sm',
  },
  earth: {
    id: 'earth',
    name: { fa: 'خاک و کهربا', en: 'Earth & Amber' },
    idea: { fa: 'گرم و نزدیک به کارگاه و مصالح؛ هویت متمایز صنعت ساخت، با رنگ اصلی تیره برای خوانایی', en: 'Warm and close to the site and its materials; a distinct construction identity, with a dark main colour for legibility' },
    primary: ['#fdf4e8', '#f9e2c4', '#f2c992', '#eaab5a', '#e09030', '#c97a1a', '#a96415', '#874f12', '#673d10', '#4a2c0c'],
    primaryShadeLight: 7,
    primaryShadeDark: 4,
    neutral: ['#fafaf9', '#f5f5f4', '#e7e5e4', '#d6d3d1', '#a8a29e', '#78716c', '#57534e', '#44403c', '#292524', '#1c1917'],
    dark: ['#d6d3d1', '#b5afa9', '#8a837c', '#625b55', '#47413c', '#35302c', '#292521', '#1f1c19', '#171513', '#100e0d'],
    radius: 'xs',
  },
  indigo: {
    id: 'indigo',
    name: { fa: 'نیلی دقیق', en: 'Precision Indigo' },
    idea: { fa: 'شفاف و امروزی، نزدیک به محصولات SaaS بین‌المللی؛ کمترین ریسک برای بازار خارجی', en: 'Clear and contemporary, close to international SaaS products; the lowest-risk choice for foreign markets' },
    primary: ['#eef0fb', '#d7dbf5', '#b4bcec', '#8b98e1', '#6877d6', '#4b5bcb', '#3c4ab4', '#303b92', '#262f72', '#1c2253'],
    primaryShadeLight: 6,
    primaryShadeDark: 3,
    neutral: ['#f9fafb', '#f3f4f6', '#e5e7eb', '#d1d5db', '#9ca3af', '#6b7280', '#4b5563', '#374151', '#1f2937', '#111827'],
    dark: ['#d1d5db', '#adb3bd', '#818896', '#5a6170', '#404654', '#2f3440', '#232731', '#1a1d25', '#13151b', '#0c0e12'],
    radius: 'md',
  },
};

/** Semantic status colours shared by all directions (each chosen to pass AA as text on white at shade 7). */
export const STATUS = {
  success: 'green',
  warning: 'yellow',
  danger: 'red',
  info: 'blue',
} as const;

export const FONTS = {
  fa: '"Vazirmatn", "Inter", system-ui, sans-serif',
  en: '"Inter", "Vazirmatn", system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
};

/* Chart series colours (categorical, fixed order, never cycled). Slot 1 is the brand teal, re-stepped so it reads as
   a colour and not grey. Validated with the data-viz six checks (lightness band, chroma floor, CVD and normal-vision
   separation, contrast) on white and on dark[7]: all pass. Max three series per chart (all-pairs safe); more -> "Other". */
export const CHART = {
  light: ['#0f9488', '#eb6834', '#2a78d6'],
  dark: ['#1aa396', '#d95926', '#3987e5'],
} as const;
