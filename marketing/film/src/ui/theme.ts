/* PAX dark theme, copied from DESIGN.md §3.2 and packages/ui/src/charts/viz.ts (dark). Logo colours from Logo.tsx
   (LOGO_COLORS.dark). The film adds one thing: light. The UI itself keeps the product's real colours. */
export const T = {
  bg: '#09090B',
  surface: '#111113',
  surface2: '#18181B',
  surface3: '#222226',
  sidebar: '#0C0C0E',
  line: '#27272A',
  lineStrong: '#3F3F46',
  fg: '#FAFAFA',
  fg2: '#A1A1AA',
  fg3: '#63636B',
  accent: '#22A690',
  accentText: '#2BB9A1',
  accentSoft: '#0E2622',
  success: '#4ADE80',
  successSoft: '#0F2418',
  warning: '#FBBF24',
  warningSoft: '#2A1F08',
  danger: '#F87171',
  dangerSoft: '#2C1213',
  info: '#6EA8FE',
  infoSoft: '#0F1D33',
  // viz (dark)
  vizPrimary: '#6B8C7E',
  vizPrimaryHi: '#9AB6A9',
  vizCritical: '#DB8780',
  vizBaseline: '#454B47',
  vizGrid: '#232724',
  vizSecondary: '#71899A',
  // logo (dark)
  logoInk: '#FFFFFF',
  logoBeam: '#2DD4BF',
};

export const FONT = '"Inter Variable", "Vazirmatn Variable", system-ui, sans-serif';
export const num: React.CSSProperties = { fontVariantNumeric: 'tabular-nums' };
