import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { BLUEPRINT_EVENTS } from '../src/content/catalog';
import { LANGS, UI } from '../src/i18n/ui';
import { SC } from '../src/showcase/i18n';
import { CHAPTER_STARTS, DURATION, POSTER_T, SCRIPT, TARGETS } from '../src/showcase/script';
import { ShowcaseApp } from '../src/showcase/ShowcaseApp';
import { format } from '../src/showcase/format';

/* Rules of the hero showcase concept (docs/website/PRODUCT_TOUR_STORYBOARD.md, MOTION_DESIGN_GUIDELINES.md). */

const shape = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(shape) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, shape(x)])) : typeof v;
const strings = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : []);

describe('hero showcase script', () => {
  it('lasts 15–25 s, is in time order and ends inside the loop', () => {
    expect(DURATION).toBeGreaterThanOrEqual(15000);
    expect(DURATION).toBeLessThanOrEqual(25000);
    for (let i = 1; i < SCRIPT.length; i++) expect(SCRIPT[i].t).toBeGreaterThanOrEqual(SCRIPT[i - 1].t);
    for (const s of SCRIPT) expect(s.t + ('d' in s ? s.d : 0)).toBeLessThan(DURATION - 500);
    expect(POSTER_T).toBeLessThan(DURATION);
  });
  it('has one caption per chapter in every language', () => {
    for (const l of LANGS) expect(SC[l].chapters).toHaveLength(CHAPTER_STARTS.length);
  });
  it('points only at hooks that the screen renders, in every language', () => {
    const used = new Set(SCRIPT.map((s) => (s.kind === 'move' ? s.to : s.kind === 'type' ? s.into : s.kind === 'count' || s.kind === 'tween' ? s.target : s.kind === 'camera' || s.kind === 'hover' ? (s.kind === 'camera' ? s.focus : s.on) : null)).filter(Boolean));
    expect(used.size).toBeGreaterThan(10);
    for (const t of used) expect(TARGETS).toContain(t);
    for (const lang of LANGS) {
      const html = renderToStaticMarkup(createElement(ShowcaseApp, { lang }));
      for (const t of TARGETS) expect(html, `${lang}: ${t}`).toContain(`data-sc="${t}"`);
      expect(html).toContain(`dir="${lang === 'fa' ? 'rtl' : 'ltr'}"`);
    }
  });
  it('counts end exactly on the server-rendered strings', () => {
    expect(format(630800, 'money', 'en')).toBe('€630,800');
    expect(format(630.8, 'moneyK', 'fr')).toBe('630,8 k€');
    expect(format(5, 'int', 'fa')).toBe('۵');
    expect(format(70, 'pct', 'fa')).toBe('۷۰٪');
  });
});

describe('hero showcase and PAX Intelligence copy', () => {
  it('has the same keys and list lengths in fa, en and fr', () => {
    expect(shape(SC.fa)).toEqual(shape(SC.en));
    expect(shape(SC.fr)).toEqual(shape(SC.en));
  });
  it('labels everything as a concept preview with synthetic data', () => {
    for (const l of LANGS) {
      expect(SC[l].frame.label).toContain(UI[l].preview.label);
      expect(SC[l].caption).toContain(UI[l].preview.label);
      expect(SC[l].ai.kicker).toContain(UI[l].preview.label);
    }
    expect(SC.en.ai.disclaimer).toMatch(/not an operational AI agent/);
    expect(SC.fr.ai.disclaimer).toMatch(/pas un agent d’IA opérationnel/);
    expect(SC.fa.ai.disclaimer).toMatch(/عامل هوش مصنوعی عملیاتی نیست/);
  });
  it('shows only domain events of ARCHITECTURE_BLUEPRINT §5', () => {
    const all = JSON.stringify(SC) + renderToStaticMarkup(createElement(ShowcaseApp, { lang: 'en' }));
    const events = all.match(/\b[a-z]+\.[a-z]+\.[a-z]+\b/g) ?? [];
    expect(events.length).toBeGreaterThan(0);
    for (const e of new Set(events)) expect(BLUEPRINT_EVENTS).toContain(e);
  });
  it('claims nothing that does not exist', () => {
    const all = strings(SC).join('\n');
    expect(all).not.toMatch(/risk assessment|corrective action|free trial|GDPR[- ]compliant|certified|\bavailable now\b/i);
    expect(SC.en.ai.lead).toMatch(/Nothing here is available yet/);
  });
});
