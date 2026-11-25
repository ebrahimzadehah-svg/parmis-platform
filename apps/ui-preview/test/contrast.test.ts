import { describe, expect, it } from 'vitest';
import css from '../src/styles.css?raw';

/* WCAG 2.2 AA contrast for the token pairs the UI actually uses, in all four theme × accent combinations. */

function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`missing ${selector}`);
  const body = css.slice(start, css.indexOf('}', start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[m[1]] = m[2].toLowerCase();
  return vars;
}

const root = block(':root');
const themes = {
  'light/emerald': root,
  'light/sky': { ...root, ...block('[data-accent="sky"]') },
  'dark/emerald': { ...root, ...block('[data-theme="dark"]') },
  'dark/sky': { ...root, ...block('[data-theme="dark"]'), ...block('[data-theme="dark"][data-accent="sky"]') },
};

function lum(hex: string) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function ratio(a: string, b: string) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const TEXT: Array<[string, string]> = [
  ['fg', 'bg'], ['fg', 'surface'], ['fg-2', 'bg'], ['fg-2', 'surface'], ['fg-2', 'surface-2'], ['fg-2-sidebar', 'sidebar'], ['fg-2-sidebar', 'sidebar-hover'],
  ['accent-text', 'bg'], ['accent-text', 'surface'], ['accent-text', 'accent-soft'], ['on-accent', 'accent'], ['on-accent', 'accent-hover'],
  ['success', 'success-soft'], ['warning', 'warning-soft'], ['danger', 'danger-soft'], ['info', 'info-soft'], ['neutral', 'neutral-soft'], ['purple', 'purple-soft'],
  ['success', 'surface'], ['warning', 'surface'], ['danger', 'surface'], ['info', 'surface'],
];
const NON_TEXT: Array<[string, string]> = [['focus', 'surface'], ['focus', 'bg'], ['line-input', 'surface'], ['line-input', 'bg']];
/* Chart series colours are the owner's fixed, CVD-validated palette (brief); light Sky slot 3 #1BAF7A is 2.9:1 on white,
   so every chart also carries a legend, tooltips and labels (identity is never colour alone). */

describe.each(Object.entries(themes))('%s', (_, v) => {
  it.each(TEXT)('text %s on %s ≥ 4.5:1', (fg, bg) => {
    expect(ratio(v[fg], v[bg])).toBeGreaterThanOrEqual(4.5);
  });
  it.each(NON_TEXT)('non-text %s on %s ≥ 3:1', (fg, bg) => {
    expect(ratio(v[fg], v[bg])).toBeGreaterThanOrEqual(3);
  });
});

it('Sky is never used as text on light surfaces (2.38:1 on white)', () => {
  expect(ratio('#5daef4', '#ffffff')).toBeLessThan(3);
  expect(themes['light/sky']['accent-text']).not.toBe('#5daef4');
});
