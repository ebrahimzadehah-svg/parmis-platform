import { describe, expect, it } from 'vitest';
import { contrast, createPaxTheme, DEFAULT_BRAND, DIRECTIONS, luminance, type Brand } from '../src';

const AA = 4.5;

describe.each(Object.values(DIRECTIONS))('direction $id', d => {
  it('filled buttons and links are readable in light mode (white text, white page)', () => {
    const c = d.primary[d.primaryShadeLight];
    expect(contrast(c, '#ffffff')).toBeGreaterThanOrEqual(AA);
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
  it('a second brand changes name, colours and fonts with no code change', () => {
    const other: Brand = { productName: { fa: 'سازه‌یار', en: 'Sazeyar' }, mark: 'S', logo: 'gantt', direction: 'violet', fontFa: 'estedad', fontEn: 'geist' };
    const a = createPaxTheme(DEFAULT_BRAND, 'fa');
    const b = createPaxTheme(other, 'en');
    expect((a.other as any).brand.productName.en).toBe('Pax');
    expect((b.other as any).brand.productName.en).toBe('Sazeyar');
    expect(a.colors!.brand![7]).not.toBe(b.colors!.brand![7]);
    expect(a.fontFamily).toMatch(/^"Vazirmatn Variable"/);
    expect(b.fontFamily).toMatch(/^"Geist Variable"/);
    expect(b.fontFamily).toContain('"Estedad Variable"');
  });
});

describe('theme overrides never contain undefined values', () => {
  it.each(['fa', 'en'] as const)('locale %s', l => {
    const th = createPaxTheme(DEFAULT_BRAND, l) as Record<string, unknown>;
    for (const [k, v] of Object.entries(th)) expect(v, k).not.toBeUndefined();
  });
});
