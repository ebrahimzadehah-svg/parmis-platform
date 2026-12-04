import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  CHART, CSS_VAR, DARK, DEFAULT_BRAND, DENSITY, LIGHT, LOGO_COLORS, NAV, NAV_VAR, NON_TEXT_PAIRS, OWNER_PALETTE, RADIUS, SPACE, TEXT_PAIRS, contrast,
  type ThemeTokens,
} from '../src';

/* The design system (ADR-017: Option A, Emerald accent) is checked here:
   palette values, CSS = TypeScript tokens, WCAG 2.2 AA for every text/background pair, logo colours. */

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`\n${selector} {`);
  if (start < 0) throw new Error(`missing ${selector}`);
  const body = css.slice(start, css.indexOf('\n}', start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[m[1]] = m[2].toUpperCase();
  return vars;
}

const THEMES: Record<'light' | 'dark', ThemeTokens> = { light: LIGHT, dark: DARK };
const cssVars = { light: block(':root'), dark: { ...block(':root'), ...block('[data-theme="dark"]') } };

describe('owner palette and accent (ADR-015, ADR-017)', () => {
  it('light mode uses the owner palette unchanged', () => {
    expect(LIGHT.bg).toBe(OWNER_PALETTE.background);
    expect(LIGHT.surface).toBe(OWNER_PALETTE.surface);
    expect(LIGHT.sidebar).toBe(OWNER_PALETTE.sidebar);
    expect(LIGHT.line).toBe(OWNER_PALETTE.border);
    expect(LIGHT.fg).toBe(OWNER_PALETTE.text);
  });
  it('accent is Emerald #168575 with its AA steps', () => {
    expect(LIGHT.accent).toBe('#168575');
    expect(LIGHT.accent).toBe(OWNER_PALETTE.emerald);
    expect(LIGHT.accentText).toBe('#127A6C');
    expect(LIGHT.onAccent).toBe('#FFFFFF');
    expect(DARK.accent).toBe('#22A690');
    expect(DARK.onAccent).toBe('#09090B');
  });
  it('the brief secondary text #71717A fails on the sidebar, so the AA step #6B6B73 is used', () => {
    expect(contrast(OWNER_PALETTE.textSecondary, OWNER_PALETTE.sidebar)).toBeLessThan(4.5);
    expect(LIGHT.fg2).toBe('#6B6B73');
    expect(contrast(LIGHT.fg2, LIGHT.sidebar)).toBeGreaterThanOrEqual(4.5);
  });
  it('the decorative border is too faint for form controls, so controls use the input-border token', () => {
    expect(contrast(LIGHT.line, LIGHT.surface)).toBeLessThan(3);
    expect(contrast(LIGHT.lineInput, LIGHT.surface)).toBeGreaterThanOrEqual(3);
  });
  it('dark mode base values', () => {
    expect([DARK.bg, DARK.surface, DARK.sidebar, DARK.line, DARK.fg, DARK.fg2]).toEqual(['#08090A', '#0F1011', '#08090A', '#222326', '#F7F8F8', '#8A8F98']);
  });
  it('chart palette in fixed order', () => {
    expect(CHART.light).toEqual(['#5E6AD2', '#A67C00', '#0A8494']);
    expect(CHART.dark).toEqual(['#7C83F2', '#F0BF00', '#4FC9D9']);
  });
  it('there is no second accent in the stylesheet (Sky is logo-only)', () => {
    expect(css).not.toMatch(/data-accent/);
    expect(css.toLowerCase()).not.toContain('#5daef4');
  });
});

describe.each(['light', 'dark'] as const)('%s theme', (mode) => {
  const t = THEMES[mode];
  it('styles.css matches tokens.ts for every token', () => {
    for (const [k, v] of Object.entries(CSS_VAR) as Array<[keyof ThemeTokens, string]>) {
      expect(cssVars[mode][v], `${k} (${v})`).toBe(t[k]);
    }
  });
  it.each(TEXT_PAIRS)('text %s on %s >= 4.5:1', (fg, bg) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(NON_TEXT_PAIRS)('non-text %s on %s >= 3:1', (fg, bg) => {
    expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(3);
  });
});

describe('logo keeps its own colours (not the UI accent)', () => {
  it('navy outline and the website teal beam (ADR-026), white outline on dark', () => {
    expect(LOGO_COLORS.light).toEqual({ ink: '#0f2533', accent: '#0d9488' });
    expect(LOGO_COLORS.dark).toEqual({ ink: '#ffffff', accent: '#2dd4bf' });
    expect(LOGO_COLORS.light.accent).not.toBe(LIGHT.accent.toLowerCase());
  });
  it('the teal beam stands out as a graphic on both backgrounds (>= 3:1, WCAG 1.4.11)', () => {
    expect(contrast(LOGO_COLORS.light.accent, '#FFFFFF')).toBeGreaterThanOrEqual(3);
    expect(contrast(LOGO_COLORS.dark.accent, '#131B26')).toBeGreaterThanOrEqual(3);
  });
  it('the navy outline stays legible on the light background', () => {
    expect(contrast(LOGO_COLORS.light.ink, LIGHT.bg)).toBeGreaterThanOrEqual(7);
  });
});

describe('scales and brand', () => {
  it('spacing is on the 4-px grid and radii stay small', () => {
    for (const v of Object.values(SPACE)) expect(v % 4).toBe(0);
    expect(Math.max(...Object.values(RADIUS))).toBeLessThanOrEqual(8);
  });
  it('density rows 30–36 px and controls 28–32 px', () => {
    expect(DENSITY.comfortable).toMatchObject({ row: 36, control: 32 });
    expect(DENSITY.compact).toMatchObject({ row: 30, control: 28 });
  });
  it('brand is configuration (renamable without code changes)', () => {
    expect(DEFAULT_BRAND.productName.en).toBe('PAX');
    expect(DEFAULT_BRAND.slogan.en).toBe('From Strategy to Execution.');
    const other = { ...DEFAULT_BRAND, productName: { fa: 'سازه‌یار', en: 'Sazeyar' } };
    expect(other.descriptor).toBe(DEFAULT_BRAND.descriptor);
  });
});

describe('navigation surfaces (ADR-033)', () => {
  it.each(['light', 'dark'] as const)('%s: stylesheet equals NAV and text reaches AA on every navigation surface', (mode) => {
    const n = NAV[mode];
    for (const [k, v] of Object.entries(NAV_VAR) as Array<[keyof typeof NAV_VAR, string]>) {
      expect(cssVars[mode][v], `${k} (${v})`).toBe(n[k]);
    }
    for (const bg of [n.bg, n.hover, n.active]) {
      expect(contrast(n.fg, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(n.fg2, bg)).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(n.activeFg, n.active)).toBeGreaterThanOrEqual(4.5);
  });
});
