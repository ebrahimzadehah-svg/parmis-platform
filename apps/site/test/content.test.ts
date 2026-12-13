import { CAPABILITIES } from '@pax/shared';
import { describe, expect, it } from 'vitest';
import { BLUEPRINT_EVENTS, EDGES, EVENTS, FLOWS, INDUSTRIES, MODULE_SLUGS, PAX_MODULES, PLATFORM } from '../src/content/catalog';
import { MODULE_PAGES } from '../src/content/module-pages';
import { PAGES, PLANS } from '../src/content/site-pages';
import { LANGS, UI, path } from '../src/i18n/ui';
import { SITE_CONFIG } from '../src/config';

/* Content rules of the public website (ADR-018; docs/website/WEBSITE_AUDIT.md; SEO_STRATEGY.md). */

const ALL = JSON.stringify([UI, PAX_MODULES, PLATFORM, EDGES, FLOWS, INDUSTRIES, MODULE_PAGES, PAGES, PLANS]);

/** every { en, fa, fr } object in a value, with its path */
function translations(v: unknown, at = '$', out: Array<[string, Record<string, unknown>]> = []) {
  if (Array.isArray(v)) v.forEach((x, i) => translations(x, `${at}[${i}]`, out));
  else if (v && typeof v === 'object') {
    const o = v as Record<string, unknown>;
    if ('en' in o && 'fa' in o && typeof o.en === 'string') out.push([at, o]);
    else for (const [k, x] of Object.entries(o)) translations(x, `${at}.${k}`, out);
  }
  return out;
}
const keys = (v: unknown, at = ''): string[] =>
  v && typeof v === 'object' && !Array.isArray(v) ? Object.entries(v).flatMap(([k, x]) => [`${at}.${k}`, ...keys(x, `${at}.${k}`)]) : [];

describe('catalogue and statuses', () => {
  it('has the 12 modules of ARCHITECTURE_BLUEPRINT §3-3 and the 8 of ADR-043, each a real module of the product map', () => {
    expect([...MODULE_SLUGS].sort()).toEqual(['company-management', 'contracts', 'correspondence', 'document-control', 'engineering', 'equipment', 'finance', 'hr', 'hse-quality', 'inventory', 'manufacturing', 'portfolio', 'power-generation', 'procurement', 'project-controls', 'risk', 'sales', 'site', 'subcontracts', 'trade']);
    for (const s of MODULE_SLUGS) expect(CAPABILITIES.some((c) => c.id === s), s).toBe(true);
  });
  it('is honest: nothing Available; modules with working screens in development (owner 1405/09/22), the rest planned', () => {
    const built = ['project-controls', 'finance', 'hr', 'site', 'engineering', 'document-control', 'procurement', 'inventory', 'contracts', 'equipment', 'hse-quality', 'correspondence', 'portfolio'];
    for (const m of PAX_MODULES) expect(m.status).toBe(built.includes(m.slug) ? 'in-development' : 'planned');
    for (const p of PLATFORM) expect(p.status).not.toBe('available');
  });
  it('uses only the domain events of ARCHITECTURE_BLUEPRINT §5', () => {
    const used = [...EDGES.map((e) => e.event), ...FLOWS.flatMap((f) => f.lanes.flat().map((s) => s.event)), ...EVENTS.map((e) => e.event)].filter(Boolean);
    for (const e of used) expect(BLUEPRINT_EVENTS as readonly string[]).toContain(e);
  });
  it('references only existing modules', () => {
    const s = new Set(MODULE_SLUGS);
    for (const e of EDGES) { expect(s.has(e.a)).toBe(true); expect(s.has(e.b)).toBe(true); }
    for (const i of INDUSTRIES) for (const m of i.start) expect(s.has(m)).toBe(true);
    for (const p of Object.values(MODULE_PAGES)) for (const u of p.uses) for (const m of u.with) expect(s.has(m), `${p.slug} → ${m}`).toBe(true);
  });
});

describe('pages', () => {
  it('has a page body for every module', () => {
    expect(Object.keys(MODULE_PAGES).sort()).toEqual([...MODULE_SLUGS].sort());
  });
  it('has every generic page, with legal notice and roadmap, and no free trial', () => {
    expect(PAGES.map((p) => p.slug).sort()).toEqual(['about', 'contact', 'demo', 'docs', 'early-access', 'help', 'industries', 'integrations', 'legal', 'platform', 'pricing', 'privacy', 'roadmap', 'security', 'solutions', 'terms'].sort());
  });
  it('has meta descriptions of a useful length in every language', () => {
    for (const p of PAGES) for (const l of LANGS) expect(p.description[l].length, `${p.slug}/${l}`).toBeGreaterThan(70);
  });
  it('plans carry no prices (announced at launch)', () => {
    expect(JSON.stringify(PLANS)).not.toMatch(/[€$£]|\d+\s?(EUR|IRR|USD)/);
  });
});

describe('languages', () => {
  it('translates every string into fa, en and fr (no fallback)', () => {
    for (const [at, o] of translations(JSON.parse(ALL))) for (const l of LANGS) expect(typeof o[l] === 'string' && (o[l] as string).trim().length > 0, `${at}.${l}`).toBe(true);
  });
  it('has the same UI keys in every language', () => {
    expect(keys(UI.fr)).toEqual(keys(UI.en));
    expect(keys(UI.fa)).toEqual(keys(UI.en));
  });
  it('has no internal jargon, over-claims or forbidden wording', () => {
    expect(ALL).not.toMatch(/\bPhase \d|parity|golden test|free trial|essai gratuit|آزمایش رایگان|30[- ]day|GDPR[- ]compliant|conforme au RGPD|bilingual|Parmis|Log in/i);
  });
});

describe('build configuration', () => {
  it('staging is the default and is not indexable', () => {
    expect(SITE_CONFIG.stage).toBe('staging');
    expect(SITE_CONFIG.indexable).toBe(false);
    expect(SITE_CONFIG.origin).toBe('https://staging.pax-parmis.fr');
    expect(SITE_CONFIG.previewConcepts).toBe(false);
  });
  it('builds language-prefixed paths with a trailing slash', () => {
    for (const l of LANGS) expect(path(l, 'modules/site')).toBe(`/${l}/modules/site/`);
    expect(path('fa')).toBe('/fa/');
  });
});
