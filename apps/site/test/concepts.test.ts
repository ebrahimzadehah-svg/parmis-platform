import { describe, expect, it } from 'vitest';
import { EDGES, EVENTS, EXTRA, FLOWS, HOME, PAX_MODULES, PLATFORM } from '../src/concepts/content';
import { FINANCE } from '../src/concepts/finance-content';
import { MODULE_SLUGS } from '../src/content/catalog';

/* Honesty and scope rules for the website design concepts (docs/website/DESIGN_CONCEPTS.md, WEBSITE_AUDIT.md). */

const BLUEPRINT_EVENTS = [
  'site.report.approved', 'contracts.statement.approved', 'subcontracts.statement.approved', 'procurement.po.approved',
  'procurement.goods.received', 'finance.payment.posted', 'hr.payroll.finalized', 'workflow.request.decided',
];
const allCopy = JSON.stringify([HOME, EXTRA, FINANCE, PAX_MODULES, PLATFORM, FLOWS, EDGES]);

describe('design concepts content', () => {
  it('names only real modules of the site catalogue (the concepts were drawn with the first 12)', () => {
    for (const s of PAX_MODULES.map((m) => m.slug)) expect(MODULE_SLUGS).toContain(s);
  });
  it('shows no module or platform capability as Available', () => {
    for (const m of PAX_MODULES) expect(m.status).not.toBe('available');
    for (const p of PLATFORM) expect(p.status).not.toBe('available');
  });
  it('only uses domain events from ARCHITECTURE_BLUEPRINT §5', () => {
    const used = [...EDGES.map((e) => e.event), ...FLOWS.flatMap((f) => f.lanes.flat().map((s) => s.event)), ...EVENTS.map((e) => e.event)].filter(Boolean);
    for (const e of used) expect(BLUEPRINT_EVENTS).toContain(e);
  });
  it('connects only existing modules', () => {
    const slugs = new Set(PAX_MODULES.map((m) => m.slug));
    for (const e of EDGES) { expect(slugs.has(e.a)).toBe(true); expect(slugs.has(e.b)).toBe(true); }
  });
  it('has no internal jargon, prices, trials or compliance claims', () => {
    expect(allCopy).not.toMatch(/\bPhase \d|parity|golden test|free trial|30[- ]day|GDPR[- ]compliant|certified|Argon2|SSO/i);
  });
  it('says "Multilingual", never "Bilingual"', () => {
    expect(allCopy).not.toMatch(/bilingual/i);
  });
});
