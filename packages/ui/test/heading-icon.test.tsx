import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { Bell, CalendarDays, CheckCheck, FileText, FolderKanban, LayoutGrid, ShieldCheck, Users, Wallet } from 'lucide-react';
import { contrast, DARK, HEADING_KINDS, headingKindOf, LIGHT } from '../src';

/* Coloured heading icons (ADR-083, the owner's option A): the kind comes from the icon, each kind's colour is legible. */
const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
const block = (sel: string) => { const i = css.indexOf(`${sel} {`); return css.slice(i, css.indexOf('}', i)); };
const head = (sel: string, k: string) => block(sel).match(new RegExp(`--head-${k}: (#[0-9a-f]{6});`))?.[1];

describe('heading icons', () => {
  it('the kind is read from the icon: work, documents, money, time, safety, people, quality, system', () => {
    expect([FolderKanban, FileText, Wallet, CalendarDays, Bell, Users, CheckCheck, LayoutGrid, ShieldCheck].map((I) => headingKindOf(createElement(I))))
      .toEqual(['work', 'docs', 'money', 'time', 'safety', 'people', 'quality', 'system', 'quality']);
    expect(headingKindOf('text')).toBe('system');
  });
  it('every kind has a colour in light and dark, at least 3:1 against the surface; red is never one of them', () => {
    for (const k of HEADING_KINDS) {
      const l = head(':root', k); const d = head('[data-theme="dark"]', k);
      expect(l, `light ${k}`).toBeTruthy(); expect(d, `dark ${k}`).toBeTruthy();
      expect(contrast(l!, LIGHT.surface), `light ${k}`).toBeGreaterThanOrEqual(3);
      expect(contrast(d!, DARK.surface), `dark ${k}`).toBeGreaterThanOrEqual(3);
      expect([l, d]).not.toContain('#eb5757');
    }
  });
});
