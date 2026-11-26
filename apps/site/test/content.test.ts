import { describe, expect, it } from 'vitest';
import { MODULES } from '../src/content/modules';
import { PAGES, PLANS } from '../src/content/pages';
import { LANGS, UI, path } from '../src/i18n/ui';
import { SITE_CONFIG } from '../src/config';

/* Content rules from docs/phase2/SITEMAP.md. */

describe('site content', () => {
  it('has the 12 modules of SITEMAP §3, each in development until its parity gate', () => {
    expect(MODULES.map((m) => m.slug).sort()).toEqual([
      'company-management', 'contracts', 'correspondence', 'engineering', 'equipment', 'finance', 'hr', 'hse-quality', 'procurement', 'project-controls', 'site', 'subcontracts',
    ]);
    for (const m of MODULES) expect(m.status).toBe('in-development');
  });
  it('"works with" links point to existing modules', () => {
    const slugs = new Set(MODULES.map((m) => m.slug));
    for (const m of MODULES) for (const c of m.connects) expect(slugs.has(c), `${m.slug} → ${c}`).toBe(true);
  });
  it('has every generic page of SITEMAP §2', () => {
    expect(PAGES.map((p) => p.slug).sort()).toEqual(
      ['about', 'contact', 'demo', 'docs', 'help', 'industries', 'integrations', 'platform', 'pricing', 'privacy', 'security', 'solutions', 'terms', 'trial'].sort(),
    );
  });
  it('plans carry no prices (announced at launch)', () => {
    expect(JSON.stringify(PLANS)).not.toMatch(/[€$£]|\d+\s?(EUR|IRR|USD)/);
  });
  it('French marks untranslated pages; Persian and English do not need the notice', () => {
    expect(UI.fr.translationPending).not.toBe('');
    expect(UI.fa.translationPending).toBe('');
  });
  it('staging is not indexable', () => {
    expect(SITE_CONFIG.indexable).toBe(false);
  });
  it('builds language-prefixed paths with a trailing slash', () => {
    for (const l of LANGS) expect(path(l, 'modules/site')).toBe(`/${l}/modules/site/`);
    expect(path('fa')).toBe('/fa/');
  });
});
