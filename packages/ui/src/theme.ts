/* Builds the Mantine theme from a Brand and a locale. Components only ever read the theme. */
import { createTheme, type MantineColorsTuple, type MantineThemeOverride } from '@mantine/core';
import type { Brand } from './brand';
import { DIRECTIONS, FONT_MONO, fontStack, type Direction } from './tokens';

export type Locale = 'fa' | 'en';

export function directionOf(brand: Brand): Direction {
  return DIRECTIONS[brand.direction];
}

export function createPaxTheme(brand: Brand, locale: Locale): MantineThemeOverride {
  const d = directionOf(brand);
  const tuple = (s: readonly string[]) => [...s] as unknown as MantineColorsTuple;
  return createTheme({
    primaryColor: 'brand',
    primaryShade: { light: d.primaryShadeLight as any, dark: d.primaryShadeDark as any },
    colors: { brand: tuple(d.primary), gray: tuple(d.neutral), dark: tuple(d.dark) },
    fontFamily: fontStack(locale, brand.fontFa, brand.fontEn),
    fontFamilyMonospace: FONT_MONO,
    headings: { fontFamily: fontStack(locale, brand.fontFa, brand.fontEn), fontWeight: '650' },
    defaultRadius: d.radius,
    /* Modern surface style: soft shadows and rounder cards instead of heavy borders */
    shadows: { xs: '0 1px 2px rgba(16,24,40,.05)', sm: '0 1px 3px rgba(16,24,40,.08), 0 1px 2px rgba(16,24,40,.04)', md: '0 6px 16px -4px rgba(16,24,40,.10), 0 2px 6px -2px rgba(16,24,40,.06)' },
    components: {
      Card: { defaultProps: { radius: d.radius === 'md' ? 'lg' : 'xl', shadow: 'sm' } },
      Paper: { defaultProps: { radius: d.radius } },
      Button: { defaultProps: { radius: d.radius } },
    },
    /* Persian script needs more line height than Latin for legibility. Never pass an undefined key:
       Mantine merges overrides shallowly and an undefined value wipes its default (crash in LTR). */
    ...(locale === 'fa' ? { lineHeights: { xs: '1.6', sm: '1.7', md: '1.75', lg: '1.75', xl: '1.8' } } : {}),
    cursorType: 'pointer',
    focusRing: 'auto',
    other: { brand, locale, direction: d.id },
  });
}
