/* Builds the Mantine theme from a Brand and a locale (DESIGN.md §3, §4). Components only ever read the theme. */
import { createTheme, defaultVariantColorsResolver, type CSSVariablesResolver, type MantineColorsTuple, type MantineThemeOverride, type VariantColorsResolver } from '@mantine/core';
import type { Brand } from './brand';
import { BREAKPOINTS, DIRECTIONS, FONT_MONO, fontStack, type Direction } from './tokens';

export type Locale = 'fa' | 'en' | 'fr';

export function directionOf(brand: Brand): Direction {
  return DIRECTIONS[brand.direction];
}

export function createPaxTheme(brand: Brand, locale: Locale): MantineThemeOverride {
  const d = directionOf(brand);
  const tuple = (s: readonly string[]) => [...s] as unknown as MantineColorsTuple;
  const fa = locale === 'fa';
  return createTheme({
    primaryColor: 'brand',
    primaryShade: { light: d.primaryShadeLight as any, dark: d.primaryShadeDark as any },
    autoContrast: true,
    luminanceThreshold: 0.25,
    /* Primary filled buttons: the exact logo blue with Carbon text in both modes (ADR-016) */
    variantColorResolver: skyButtons(d.primary, d.buttonShade),
    colors: { brand: tuple(d.primary), gray: tuple(d.neutral), dark: tuple(d.dark) },
    white: '#FFFFFF',
    black: '#08090A',
    fontFamily: fontStack(locale, brand.fontFa, brand.fontEn),
    fontFamilyMonospace: FONT_MONO,
    /* Dense enterprise scale: 14 px body (DESIGN.md §3.2) */
    fontSizes: { xs: '12px', sm: '13px', md: '14px', lg: '16px', xl: '18px' },
    lineHeights: fa ? { xs: '1.6', sm: '1.65', md: '1.7', lg: '1.7', xl: '1.6' } : { xs: '1.4', sm: '1.45', md: '1.5', lg: '1.5', xl: '1.4' },
    headings: {
      fontFamily: fontStack(locale, brand.fontFa, brand.fontEn),
      fontWeight: '600',
      sizes: {
        h1: { fontSize: '32px', lineHeight: fa ? '1.45' : '1.2' },
        h2: { fontSize: '24px', lineHeight: fa ? '1.5' : '1.25' },
        h3: { fontSize: '20px', lineHeight: fa ? '1.5' : '1.3' },
        h4: { fontSize: '16px', lineHeight: fa ? '1.55' : '1.35' },
        h5: { fontSize: '14px', lineHeight: fa ? '1.6' : '1.4' },
        h6: { fontSize: '13px', lineHeight: fa ? '1.6' : '1.4' },
      },
    },
    /* Small radii: no oversized rounded cards (DESIGN.md §3.5) */
    radius: { xs: '2px', sm: '4px', md: '6px', lg: '8px', xl: '12px' },
    defaultRadius: d.radius,
    spacing: { xs: '8px', sm: '12px', md: '16px', lg: '24px', xl: '32px' },
    breakpoints: { xs: `${BREAKPOINTS.xs / 16}em`, sm: `${BREAKPOINTS.sm / 16}em`, md: `${BREAKPOINTS.md / 16}em`, lg: `${BREAKPOINTS.lg / 16}em`, xl: `${BREAKPOINTS.xl / 16}em` },
    /* Elevation only for floating layers (menus, popovers, dialogs); surfaces use 1-px borders (DESIGN.md §3.6) */
    shadows: {
      xs: 'none', sm: 'none',
      md: '0 4px 16px rgba(8, 9, 10, 0.08), 0 1px 3px rgba(8, 9, 10, 0.06)',
      lg: '0 12px 32px rgba(8, 9, 10, 0.12), 0 2px 6px rgba(8, 9, 10, 0.06)',
      xl: '0 24px 48px rgba(8, 9, 10, 0.16)',
    },
    cursorType: 'pointer',
    focusRing: 'auto',
    components: {
      Card: { defaultProps: { radius: 'lg', shadow: 'none', withBorder: true, padding: 'lg' } },
      Paper: { defaultProps: { radius: 'lg', shadow: 'none' } },
      Button: { defaultProps: { radius: 'md' } },
      Menu: { defaultProps: { shadow: 'md', radius: 'md' } },
      Popover: { defaultProps: { shadow: 'md', radius: 'md' } },
      Modal: { defaultProps: { shadow: 'lg', radius: 'lg' } },
      Tooltip: { defaultProps: { radius: 'sm' } },
    },
    other: { brand, locale, direction: d.id },
  });
}

function skyButtons(primary: readonly string[], shade: number): VariantColorsResolver {
  return input => {
    const base = defaultVariantColorsResolver(input);
    const isPrimary = !input.color || input.color === 'brand' || input.color === input.theme.primaryColor;
    if (input.variant === 'filled' && isPrimary) {
      return { ...base, background: primary[shade], hover: primary[shade - 1], color: '#08090A', hoverColor: '#08090A', border: '1px solid transparent' };
    }
    return base;
  };
}

/** Page background Snow in light mode, Carbon in dark mode; borders from the neutral scale (DESIGN.md §3.1). */
export const paxCssVariablesResolver: CSSVariablesResolver = () => ({
  variables: { '--pax-motion-fast': '120ms', '--pax-motion-base': '180ms', '--pax-ease': 'cubic-bezier(.2,0,0,1)' },
  light: {
    '--mantine-color-body': '#F7F8FA',
    '--mantine-color-default-border': '#E2E5EA',
    '--mantine-color-dimmed': '#5E6A75',
    '--mantine-color-text': '#15181D',
  },
  dark: {
    '--mantine-color-body': '#08090A',
    '--mantine-color-default-border': '#2A2F37',
    '--mantine-color-dimmed': '#8B949E',
    '--mantine-color-text': '#ECEEF1',
  },
});
