import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { smoothPath, VIZ_MARKS, VIZ_PALETTES, TOL_MUTED, TOL_YLORBR, areaPath, contrast, linePath, niceScale, ordinal, shares, varianceRole, vizCss, waterfall } from '../src';

/* The visualization system (ADR-045): the palette CSS is generated from the TypeScript tokens and kept equal; marks
   keep 3:1 against the surface in both themes; colours stay apart under colour-vision deficiency; the arithmetic
   every chart shares keeps the data honest. */

const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');

/* sRGB -> CIELAB, with the Viénot, Brettel and Mollon (1999) simulation of protanopia and deuteranopia in linear RGB */
const lin = (c: number) => { const x = c / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const VIENOT = { protan: [[0.11238, 0.88762, 0], [0.11238, 0.88762, 0], [0.00401, -0.00401, 1]], deutan: [[0.29275, 0.70725, 0], [0.29275, 0.70725, 0], [-0.02234, 0.02234, 1]] } as const;
function lab(h: string, cvd?: keyof typeof VIENOT): number[] {
  let [r, g, b] = rgb(h).map(lin) as [number, number, number];
  if (cvd) [r, g, b] = VIENOT[cvd].map((row) => Math.max(0, row[0] * r + row[1] * g + row[2] * b)) as [number, number, number];
  const X = r * 0.4124 + g * 0.3576 + b * 0.1805; const Y = r * 0.2126 + g * 0.7152 + b * 0.0722; const Z = r * 0.0193 + g * 0.1192 + b * 0.9505;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X / 0.95047) - f(Y)), 200 * (f(Y) - f(Z / 1.08883))];
}
const minDistance = (cs: string[]) => {
  let m = Infinity;
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) for (const k of [undefined, 'protan', 'deutan'] as const) {
    const a = lab(cs[i]!, k); const b = lab(cs[j]!, k); m = Math.min(m, Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!));
  }
  return m;
};
const refined = VIZ_PALETTES.find((p) => p.id === 'refined')!;
const night = VIZ_PALETTES[0]!;

describe('visualization palettes', () => {
  it('the stylesheet carries exactly the CSS generated from the tokens', () => {
    const a = css.indexOf('/* viz:begin'); const b = css.indexOf('/* viz:end */');
    expect(css.slice(css.indexOf('\n', a) + 1, b).trim()).toBe(vizCss().trim());
  });
  it('the default is Indigo night (ADR-080): calm grey for the whole, yellow for started, indigo for done', () => {
    expect(night.id).toBe('night');
    expect([night.dark.neutral500, night.dark.warning, night.dark.primary700]).toEqual(['#62666D', '#F0BF00', '#7C83F2']);
    expect([night.light.neutral500, night.light.warning, night.light.primary700]).toEqual(['#8A8F98', '#A67C00', '#5E6AD2']);
  });
  it('the earlier refined palette stays available: Mineral Sage, Warm Stone, Slate Blue and the given semantic colours', () => {
    expect(refined.id).toBe('refined');
    const t = refined.light;
    expect([t.primary900, t.primary700, t.primary500, t.primary300, t.primary100]).toEqual(['#29473E', '#527568', '#87A397', '#B8CBC1', '#E5ECE7']);
    expect([t.neutral900, t.neutral700, t.neutral500, t.neutral300, t.neutral50]).toEqual(['#252A27', '#555D57', '#8B928C', '#D6DAD5', '#F7F8F6']);
    expect([t.secondary900, t.secondary700, t.secondary500, t.secondary300, t.secondary100]).toEqual(['#3C5060', '#627B8C', '#96AAB7', '#C4D0D8', '#E8EDF0']);
    expect([t.positive, t.warning, t.critical, t.info]).toEqual(['#4F8064', '#B58B47', '#B45550', '#627B8C']);
  });
  it('the alternatives stay available for comparison, Tol as published (SRON/EPS/TN/09-002 issue 3.2)', () => {
    expect(VIZ_PALETTES.map((p) => p.id)).toEqual(['night', 'refined', 'families', 'tol']);
    expect(Object.values(TOL_MUTED)).toEqual(['#CC6677', '#332288', '#DDCC77', '#117733', '#88CCEE', '#882255', '#44AA99', '#999933', '#AA4499']);
    expect(TOL_YLORBR).toEqual(['#FFFFE5', '#FFF7BC', '#FEE391', '#FEC44F', '#FB9A29', '#EC7014', '#CC4C02', '#993404', '#662506']);
    expect(ordinal(3)).toEqual(['var(--viz-ord-1)', 'var(--viz-ord-2)', 'var(--viz-ord-3)']);
  });
  it('every tone that draws a mark on its own keeps 3:1 against the surface in both themes (WCAG 1.4.11)', () => {
    for (const p of [refined, night]) for (const k of VIZ_MARKS) {
      expect(contrast(p.light[k], '#FFFFFF'), `${p.id} light ${k}`).toBeGreaterThanOrEqual(3);
      expect(contrast(p.dark[k], '#111113'), `${p.id} dark ${k}`).toBeGreaterThanOrEqual(3);
    }
  });
  it('colours stay apart under protanopia and deuteranopia (CIELAB distance)', () => {
    for (const t of [refined.light, refined.dark, night.light, night.dark]) {
      expect(minDistance([t.cat1, t.cat2, t.cat3, t.cat4]), 'first four categories').toBeGreaterThanOrEqual(12);
      expect(minDistance([t.cat1, t.cat2, t.cat3, t.cat4, t.cat5, t.cat6]), 'six categories').toBeGreaterThanOrEqual(8);
      expect(minDistance([t.ord1, t.ord2, t.ord3, t.ord4]), 'severity levels').toBeGreaterThanOrEqual(12);
      expect(minDistance([t.primary700, t.primary500, t.neutral300]), 'actual, planned, budget').toBeGreaterThanOrEqual(12);
      expect(minDistance([t.riskLow, t.riskMedium, t.riskHigh, t.riskCritical]), 'risk levels').toBeGreaterThanOrEqual(10);
    }
  });
  it('the words of a risk matrix are readable on every level', () => {
    for (const t of [refined.light, refined.dark, night.light, night.dark]) {
      for (const c of [t.riskLow, t.riskMedium]) expect(contrast(t.riskInk, c), c).toBeGreaterThanOrEqual(4.5);
      for (const c of [t.riskHigh, t.riskCritical]) expect(contrast(t.riskInkStrong, c), c).toBeGreaterThanOrEqual(4.5);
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
    expect(linePath([1, null, 3], (i) => i, (v) => v)).toBe('M0.0,1.0M2.0,3.0');
    expect(areaPath([1, 2, null, 4], (i) => i, (v) => v, 0).match(/Z/g)).toHaveLength(2);
  });
  it('a smooth curve passes through every value, never overshoots a flat run, and breaks at a missing value', () => {
    const d = smoothPath([0, 10, 10, 20], (i) => i * 10, (v) => v);
    expect(d.startsWith('M0.0,0.0')).toBe(true);
    for (const p of ['10.0,10.0', '20.0,10.0', '30.0,20.0']) expect(d).toContain(p);
    /* the flat run between 10 and 20 stays flat: its control points keep y = 10 */
    expect(d).toContain('C13.3,10.0 16.7,10.0 20.0,10.0');
    expect(smoothPath([1, 2, null, 3, 4], (i) => i, (v) => v).match(/M/g)).toHaveLength(2);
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
