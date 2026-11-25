/* Builds the Mantine theme from a Brand and a locale. Components only ever read the theme. */
import { createTheme, type MantineColorsTuple, type MantineThemeOverride } from '@mantine/core';
import type { Brand } from './brand';
import { DIRECTIONS, FONTS, type Direction } from './tokens';

export type Locale = 'fa' | 'en';

export function directionOf(brand: Brand): Direction {
  return DIRECTIONS[brand.direction];
}

export function createParmisTheme(brand: Brand, locale: Locale): MantineThemeOverride {
  const d = directionOf(brand);
  const tuple = (s: readonly string[]) => [...s] as unknown as MantineColorsTuple;
  return createTheme({
    primaryColor: 'brand',
    primaryShade: { light: d.primaryShadeLight as any, dark: d.primaryShadeDark as any },
    colors: { brand: tuple(d.primary), gray: tuple(d.neutral), dark: tuple(d.dark) },
    fontFamily: FONTS[locale],
    fontFamilyMonospace: FONTS.mono,
    headings: { fontFamily: FONTS[locale], fontWeight: '700' },
    defaultRadius: d.radius,
    /* Persian script needs more line height than Latin for legibility. Never pass an undefined key:
       Mantine merges overrides shallowly and an undefined value wipes its default (crash in LTR). */
    ...(locale === 'fa' ? { lineHeights: { xs: '1.6', sm: '1.7', md: '1.75', lg: '1.75', xl: '1.8' } } : {}),
    cursorType: 'pointer',
    focusRing: 'auto',
    other: { brand, locale, direction: d.id },
  });
}
