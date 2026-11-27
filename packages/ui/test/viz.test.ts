import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VIZ_DARK, VIZ_LIGHT, VIZ_MARKS, VIZ_VAR, areaPath, contrast, linePath, niceScale, shares, varianceRole, waterfall } from '../src';

/* The visualization system (ADR-045): tokens in CSS equal the TypeScript ones, marks keep 3:1 against the surface in
   both themes, and the arithmetic every chart shares keeps the data honest. */

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const block = (selector: string) => {
  const start = css.indexOf(`\n${selector} {`);
  const body = css.slice(start, css.indexOf('\n}', start));
  return Object.fromEntries([...body.matchAll(/(--viz-[\w-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]!.toUpperCase()]));
};

describe('visualization tokens', () => {
  it('the CSS variables are the TypeScript tokens, light and dark', () => {
    const light = block(':root'); const dark = block('[data-theme="dark"]');
    for (const [k, v] of Object.entries(VIZ_LIGHT)) expect(light[VIZ_VAR[k as keyof typeof VIZ_LIGHT]]).toBe(v.toUpperCase());
    for (const [k, v] of Object.entries(VIZ_DARK)) expect(dark[VIZ_VAR[k as keyof typeof VIZ_DARK]]).toBe(v.toUpperCase());
  });
  it('every tone that draws a mark on its own keeps 3:1 against the surface (WCAG 1.4.11)', () => {
    for (const k of VIZ_MARKS) {
      expect(contrast(VIZ_LIGHT[k], '#FFFFFF'), `light ${k}`).toBeGreaterThanOrEqual(3);
      expect(contrast(VIZ_DARK[k], '#111113'), `dark ${k}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe('chart arithmetic (data integrity)', () => {
  it('bars always start at zero, even when every value is far from it', () => {
    const s = niceScale([940, 960, 980]);
    expect(s.min).toBe(0);
    expect(s.max).toBeGreaterThanOrEqual(980);
    expect(s.ticks[0]).toBe(0);
  });
  it('negative values are covered and zero stays a tick', () => {
    const s = niceScale([-35, 120]);
    expect(s.min).toBeLessThanOrEqual(-35);
    expect(s.max).toBeGreaterThanOrEqual(120);
    expect(s.ticks).toContain(0);
  });
  it('an empty or all-missing series still has a sane scale', () => {
    expect(niceScale([]).max).toBeGreaterThan(0);
    expect(niceScale([null, undefined]).min).toBe(0);
  });
  it('a missing value breaks the line instead of falling to zero', () => {
    const d = linePath([1, null, 3], (i) => i, (v) => v);
    expect(d).toBe('M0.0,1.0M2.0,3.0');
    expect(areaPath([1, 2, null, 4], (i) => i, (v) => v, 0).match(/Z/g)).toHaveLength(2);
  });
  it('a waterfall runs from total to total through its steps', () => {
    const w = waterfall([{ label: 'Budget', value: 100, kind: 'total' }, { label: 'Labour', value: 20 }, { label: 'Savings', value: -15 }, { label: 'Forecast', value: 105, kind: 'total' }]);
    expect(w.map((b) => [b.from, b.to])).toEqual([[0, 100], [100, 120], [120, 105], [0, 105]]);
    expect(w[2]!.kind).toBe('down');
  });
  it('shares of a whole ignore negative and missing parts and never divide by zero', () => {
    expect(shares([30, null, -5, 10])).toEqual([0.75, 0, 0, 0.25]);
    expect(shares([0, 0])).toEqual([0, 0]);
  });
  it('a variance is good or bad by its meaning', () => {
    expect(varianceRole(12, true)).toBe('positive');
    expect(varianceRole(12, false)).toBe('negative');
    expect(varianceRole(0, false)).toBe('neutral');
  });
});
