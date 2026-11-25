import { describe, expect, it } from 'vitest';
import { BRAND_COLORS, contrast, createPaxTheme, DEFAULT_BRAND, DIRECTIONS, luminance, type Brand } from '../src';

const AA = 4.5;

describe.each(Object.values(DIRECTIONS))('direction $id', d => {
  it('links and indicators are readable in light mode (white and Snow pages)', () => {
    const c = d.primary[d.primaryShadeLight];
    expect(contrast(c, '#ffffff')).toBeGreaterThanOrEqual(AA);
    expect(contrast(c, '#F7F8FA')).toBeGreaterThanOrEqual(AA);
  });
  it('filled buttons: Carbon text on the button shade', () => {
    expect(contrast(d.primary[d.buttonShade], '#08090A')).toBeGreaterThanOrEqual(AA);
    expect(contrast(d.primary[d.buttonShade - 1], '#08090A')).toBeGreaterThanOrEqual(AA);
  });
  it('primary colour is readable on the dark-mode page', () => {
    expect(contrast(d.primary[d.primaryShadeDark], d.dark[7])).toBeGreaterThanOrEqual(AA);
  });
  it('body and secondary text are readable in light mode', () => {
    expect(contrast(d.neutral[9], '#ffffff')).toBeGreaterThanOrEqual(7);
    expect(contrast(d.neutral[6], '#ffffff')).toBeGreaterThanOrEqual(AA);
  });
  it('body text is readable in dark mode', () => {
    expect(contrast(d.dark[0], d.dark[7])).toBeGreaterThanOrEqual(7);
  });
  it('shades go from light to dark', () => {
    const l = d.primary.map((x: string) => luminance(x));
    for (let i = 1; i < l.length; i++) expect(l[i]).toBeLessThan(l[i - 1]);
  });
});

describe('brand is configuration, not code (Master Prompt §6, TD-17)', () => {
  it('a second brand changes name and fonts follow the locale, with no code change', () => {
    const other: Brand = { ...DEFAULT_BRAND, productName: { fa: 'سازه‌یار', en: 'Sazeyar' } };
    const a = createPaxTheme(DEFAULT_BRAND, 'fa');
    const b = createPaxTheme(other, 'en');
    const c = createPaxTheme(other, 'fr');
    expect((a.other as any).brand.productName.en).toBe('PAX');
    expect((b.other as any).brand.productName.en).toBe('Sazeyar');
    expect(a.fontFamily).toMatch(/^"Vazirmatn Variable"/);
    expect(b.fontFamily).toMatch(/^"Inter Variable"/);
    expect(c.fontFamily).toMatch(/^"Inter Variable"/);
  });
});

describe('owner palette (ADR-015, ADR-016)', () => {
  it('uses the brief colours and the logo blue unchanged', () => {
    const d = DIRECTIONS.pax;
    expect(d.primary[4]).toBe(BRAND_COLORS.sky);
    expect(d.primary[d.buttonShade]).toBe(BRAND_COLORS.sky);
    expect(d.neutral[1]).toBe(BRAND_COLORS.snow);
    expect(d.neutral[5]).toBe(BRAND_COLORS.steel);
    expect(d.neutral[9]).toBe(BRAND_COLORS.graphite);
    expect(d.dark[6]).toBe(BRAND_COLORS.graphite);
    expect(d.dark[7]).toBe(BRAND_COLORS.carbon);
  });
  it('dark-mode accent is readable on Graphite cards too', () => {
    const d = DIRECTIONS.pax;
    expect(contrast(d.primary[d.primaryShadeDark], d.dark[6])).toBeGreaterThanOrEqual(AA);
  });
  it('Steel is not used for text on light surfaces (3.08:1), secondary text step is', () => {
    expect(contrast(BRAND_COLORS.steel, '#ffffff')).toBeLessThan(AA);
    expect(contrast(DIRECTIONS.pax.neutral[6], BRAND_COLORS.snow)).toBeGreaterThanOrEqual(AA);
  });
});

describe('theme overrides never contain undefined values', () => {
  it.each(['fa', 'en'] as const)('locale %s', l => {
    const th = createPaxTheme(DEFAULT_BRAND, l) as Record<string, unknown>;
    for (const [k, v] of Object.entries(th)) expect(v, k).not.toBeUndefined();
  });
});
