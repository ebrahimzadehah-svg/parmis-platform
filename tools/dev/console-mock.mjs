/* A stand-in API for the PAX Owner Console (development and the auditor's crawl only). Synthetic data only: no real
   company, person or record. The shapes follow apps/console/src/lib/types.ts and the console pages, and the module
   list is the real catalogue of packages/shared (loaded with jiti), so the console is exercised as on the server.
   Start: node tools/dev/console-mock.mjs (port 3999), then PAX_API_DEV=http://127.0.0.1:3999 npm run dev -w @pax/console. */
import http from 'node:http';
import { createJiti } from 'jiti';

const jiti = createJiti(import.meta.url);
const shared = await jiti.import('../../packages/shared/src/index.ts');
const now = new Date().toISOString();
const ago = (h) => new Date(Date.now() - h * 36e5).toISOString();
const T = (en, fa, fr) => ({ en, fa, fr });
const BUILT = ['platform', 'identity', 'company-core', 'console', 'workflow', 'forms', 'numbering', 'documents', 'notification', 'audit', 'jobs', 'project-controls', 'site', 'hse-quality', 'quality', 'finance'];
const BETA = ['site', 'hse-quality', 'quality'];
const modules = Object.entries(shared.MODULE_CATALOGUE).map(([key, m], i) => ({
  key, kind: m.kind, family: m.family ?? null, name: T(key, key, key), availability: BETA.includes(key) ? 'beta' : BUILT.includes(key) && m.kind !== 'business' ? 'ga' : 'planned',
  sold: false, hasCode: BUILT.includes(key), requires: m.requires ?? [], sort: i,
}));
const families = [{ key: 'projects', name: T('Projects and construction', 'پروژه و ساخت', 'Projets et construction'), description: null, status: 'active', sort: 1 }];
const items = [{ code: 'demo-suite', kind: 'bundle', status: 'draft', audience: 'internal', bundleType: 'suite', family: 'projects', name: T('Demo suite', 'بسته‌ی نمایشی', 'Suite de démonstration'), description: null, sort: 1, version: 1, versions: 1, content: { modules: ['hse-quality', 'quality'] }, note: null, companies: 1 }];
const tenants = [{ id: 't1', slug: 'demo', name: 'PAX Demo (synthetic)', status: 'active', kind: 'demo', country: 'FR', locale: 'fa', createdAt: ago(240), activatedAt: ago(239), subscriptionStatus: 'trialing', usage: { users: 6 } }];
const ev = (i, kind) => ({ id: `e${i}`, staffId: 's1', staffName: 'Owner', email: 'owner@example.invalid', kind, succeeded: true, detail: null, at: ago(i) });
const snapshot = { accessMode: 'full', modules: Object.fromEntries(BUILT.map((k) => [k, { state: 'enabled', source: 'plan' }])), features: [], limits: { users: 25 }, flags: [] };

const routes = [
  ['GET', /^\/console\/auth\/sessions\/current$/, () => [200, { staff: { id: 's1', email: 'owner@example.invalid', displayName: 'Owner', role: 'owner', mfaEnrolled: true }, mfaPending: false, csrfToken: 'x' }]],
  ['GET', /^\/console\/overview$/, () => [200, { companies: { total: 1, byStatus: { active: 1 }, byKind: { demo: 1 } }, modules: { ga: 12, beta: 3, planned: 9 }, items: { draft: 1 }, families: 1, recent: [ev(1, 'catalogue.item.saved'), ev(2, 'staff.sign-in')] }]],
  ['GET', /^\/console\/catalogue$/, () => [200, { families, modules, features: [], limits: [{ key: 'users', unit: 'count', enforcement: 'hard' }], items }]],
  ['GET', /^\/console\/catalogue\/items\/[^/]+\/versions$/, () => [200, { items: [{ version: 1, note: null, createdAt: ago(48), content: items[0].content }] }]],
  /* the global library (ADR-054) */
  ['GET', /^\/console\/library$/, () => [200, { items: [{ id: 'l1', key: 'checklist.concrete-pour-readiness', category: 'checklist', module: 'quality', title: { en: 'Concrete pour readiness', fr: 'Autorisation de bétonnage', fa: 'آمادگی بتن‌ریزی' }, summary: null, tags: [], industries: ['construction'], countries: ['INTL'], status: 'active', currentVersionNo: 1, latest: { versionNo: 2, state: 'in-review', validity: 'draft' } }] }]],
  ['GET', /^\/console\/library\/[^/]+$/, () => [200, { id: 'l1', key: 'checklist.concrete-pour-readiness', category: 'checklist', module: 'quality', title: { en: 'Concrete pour readiness', fr: 'Autorisation de bétonnage', fa: 'آمادگی بتن‌ریزی' }, summary: null, tags: [], industries: ['construction'], countries: ['INTL'], status: 'active', currentVersionNo: 1,
    versions: [
      { versionNo: 2, changeKind: 'minor', changeNote: { en: 'Clearer texts', fr: '', fa: '' }, payloadType: 'checklist@1', hash: 'a'.repeat(64), meta: { references: [], jurisdictions: ['INTL'], industries: [], languages: ['en'], dependencies: { modules: ['quality'], items: [] } }, validity: 'draft', state: 'in-review', author: 's2', authorLabel: null, reviewer: null, publisher: null, publishedAt: null, note: null, payload: { sections: [{ title: 'Formwork', items: [{ id: 'a', text: 'Formwork clean', type: 'pass-fail', required: true }] }] }, reviews: [] },
      { versionNo: 1, changeKind: 'major', changeNote: { en: 'First version', fr: '', fa: '' }, payloadType: 'checklist@1', hash: 'b'.repeat(64), meta: { references: [{ standard: 'ISO 9001', edition: '2015', clause: null }], jurisdictions: ['INTL'], industries: [], languages: ['en'], dependencies: { modules: ['quality'], items: [] } }, validity: 'draft', state: 'published', author: null, authorLabel: 'system-import', reviewer: null, publisher: null, publishedAt: ago(48), note: null, payload: { sections: [] }, reviews: [] },
    ] }]],
  ['GET', /^\/console\/tenants$/, () => [200, { items: tenants }]],
  ['GET', /^\/console\/tenants\?/, () => [200, { items: tenants }]],
  ['GET', /^\/console\/tenants\/[^/]+\/entitlements$/, () => [200, { effective: { ...snapshot, current: { ...snapshot, version: 3 } }, items: [], overlaps: {}, overrides: [], flags: [] }]],
  ['GET', /^\/console\/tenants\/[^/]+$/, () => [200, { ...tenants[0], legalName: 'PAX Demo SAS (synthetic)', timezone: 'Europe/Paris', currency: 'EUR', subscription: { status: 'trialing', since: ago(239), trialEndsAt: null }, history: [{ from: 'provisioning', to: 'active', reason: 'setup done', at: ago(239) }], provisioning: null }]],
  ['GET', /^\/console\/system\/modules$/, () => [200, { adoption: Object.fromEntries(BUILT.map((k) => [k, { enabled: 1, readOnly: 0, blocked: 0 }])), running: BUILT.map((k) => `${k}@0.1.0`) }]],
  ['GET', /^\/console\/system\/health$/, () => [200, { release: 'mock', bootAt: ago(1), node: 'v24', uptimeS: 3600,
    queue: { byStatus: { queued: 2, succeeded: 40 }, due: 0, oldestDueAt: null, retrying: 0, stuck: 0, succeeded24h: 40, failed24h: [] },
    outbox: { pending: 0, oldestPendingAt: null, failing: 0, published24h: 12, deadLetters: [] },
    security: { users: { active: 6 }, lockedNow: 0, activeWithMfa: 6, sessions: { total: 3, mfa: 3 }, attempts7d: [{ kind: 'password', succeeded: true, count: 14 }], failureReasons7d: [], noisySources24h: 0, daily: [{ day: now.slice(0, 10), ok: 3, failed: 0 }] },
    ai: { module: null, providers: [], tools: 0, companiesSwitchedOn: 0 } }]],
  ['GET', /^\/console\/system\/usage$/, () => [200, { items: [{ tenantId: 't1', name: tenants[0].name, slug: 'demo', status: 'active', kind: 'demo', accessMode: 'full', limits: [{ key: 'users', used: 6, limit: 25 }] }] }]],
  ['GET', /^\/console\/system\/releases$/, () => [200, { current: { release: 'mock', bootAt: ago(1), modules: BUILT }, items: [{ release: 'mock', app: 'api', node: 'v24', modules: BUILT, firstBootAt: ago(1), lastBootAt: ago(1), boots: 1 }] }]],
  ['GET', /^\/console\/events/, () => [200, { items: [ev(1, 'catalogue.item.saved'), ev(3, 'tenant.created')] }]],
  ['GET', /^\/console\/flags$/, () => [200, { items: [{ key: 'ai.enabled', description: 'AI assistant', default: false, kinds: [], companies: [] }] }]],
  ['GET', /^\/console\/staff$/, () => [200, { items: [{ id: 's1', email: 'owner@example.invalid', displayName: 'Owner', role: 'owner', status: 'active', mfaEnrolled: true, createdAt: ago(400), lastSignInAt: ago(1) }] }]],
  ['GET', /^\/platform\/health$/, () => [200, { ok: true, release: 'mock', node: 'v24', db: { ok: true, version: 'mock' } }]],
  ['POST', /^\/console\/system\/audit-check$/, () => [200, { checkedAt: now, items: [{ tenantId: 't1', name: tenants[0].name, ok: true, seals: 4 }] }]],
  ['GET', /./, () => [200, { items: [] }]],
  ['POST', /./, () => [200, { ok: true }]], ['PUT', /./, () => [204, null]], ['DELETE', /./, () => [204, null]],
];
http.createServer((req, res) => {
  let raw = ''; req.on('data', (c) => { raw += c; }); req.on('end', () => {
    const path = req.url.replace(/^\/v1/, '');
    const r = routes.find(([m, re]) => m === req.method && re.test(path));
    const [status, body] = r ? r[2](path, raw) : [204, null];
    res.writeHead(status, { 'content-type': 'application/json' });
    res.end(body === null ? '' : JSON.stringify(body));
  });
}).listen(3999, '127.0.0.1');
