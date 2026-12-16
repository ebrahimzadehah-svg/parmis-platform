/* Product readiness evidence (ADR-051, gate 7: "readiness information based on actual validation evidence").
   Runs the tests and reads the quality registers, then writes one evidence file the owner console shows:
   apps/console/public/qa/readiness.json (published with the console) and test-results/readiness.json.
   Nothing here is typed by hand: every number comes from a run made now, or from a register in the repository.
     node tools/qa/readiness.mjs              unit tests, browser tests (web and console), registers
     node tools/qa/readiness.mjs --selftest   also the server selftest on staging (over SSH; read-only report)
     node tools/qa/readiness.mjs --no-browser unit tests and registers only
   With --selftest the staging browser suite (tests/e2e) runs too. */
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { createJiti } from 'jiti';

const ROOT = new URL('../..', import.meta.url).pathname;
const args = new Set(process.argv.slice(2));
const sh = (cmd, a, opts = {}) => spawnSync(cmd, a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' }).trim();
const log = (m) => process.stderr.write(`readiness: ${m}\n`);

/* which module a test belongs to, from its file or its title */
const RULES = [
  [/finance|ledger|voucher/i, 'finance'], [/quality|ncr|checklist(?!-)|qc_/i, 'quality'],
  [/hse|incident|lesson|investigation|regulatory|validation|stage[- ]sheet|case|obligation|exposure/i, 'hse-quality'],
  [/procedure|workflow|actions|capa|calendar|deadline|escalat/i, 'workflow'], [/form/i, 'forms'],
  [/cpm|dcma|evm|schedul|lookahead|changes|resources|milestone|money|baseline|xer|msp|xlsx/i, 'project-controls'],
  [/site|daily|report-/i, 'site'], [/notification|email/i, 'notification'], [/numbering/i, 'numbering'], [/document|file/i, 'documents'],
  [/audit-chain|audit trail/i, 'audit'], [/entitlement|catalogue|capabilit|contract|profile|manifest|registry/i, 'platform'],
  [/identity|session|mfa|password|sign[- ]in|login|access/i, 'identity'], [/console/i, 'console'], [/company|member|role|project|unit|portfolio|legal/i, 'company-core'],
];
const moduleOf = (s, fallback = 'other') => RULES.find(([re]) => re.test(s))?.[1] ?? fallback;

/* ---------- unit tests (every workspace that has them) ---------- */
function unit() {
  const dir = join(tmpdir(), `pax-readiness-${process.pid}`); mkdirSync(dir, { recursive: true });
  const ws = ['@pax/db', '@pax/domain', '@pax/shared', '@pax/ui', '@pax/api', '@pax/console', '@pax/site', '@pax/ui-preview', '@pax/web'];
  const out = { total: 0, passed: 0, failed: 0, files: 0, byModule: {}, failures: [] };
  for (const w of ws) {
    const file = join(dir, `${w.replace('/', '_')}.json`);
    log(`unit tests ${w}`);
    sh('npm', ['run', 'test', '-w', w, '--', '--reporter=json', `--outputFile=${file}`]);
    if (!existsSync(file)) { out.failures.push({ where: w, title: 'the test run produced no result' }); continue; }
    const j = JSON.parse(readFileSync(file, 'utf8'));
    for (const f of j.testResults ?? []) {
      out.files++;
      const rel = relative(ROOT, f.name);
      const mod = w === '@pax/ui' ? 'design-system' : moduleOf(rel, w.replace('@pax/', ''));
      const m = (out.byModule[mod] ??= { total: 0, passed: 0, failed: 0 });
      for (const a of f.assertionResults ?? []) {
        out.total++; m.total++;
        if (a.status === 'passed') { out.passed++; m.passed++; }
        else if (a.status === 'failed') { out.failed++; m.failed++; out.failures.push({ where: rel, title: a.title }); }
      }
    }
  }
  rmSync(dir, { recursive: true, force: true });
  return out;
}

/* ---------- typecheck, CI's first gate (DEF-074: vitest runs without checking types) ---------- */
function typecheck() {
  log('typecheck');
  const r = sh('npm', ['run', 'typecheck']);
  const errors = `${r.stdout}${r.stderr}`.split('\n').filter((l) => /error TS\d+/.test(l));
  return { ok: r.status === 0, errors: errors.length, first: errors.slice(0, 10).map((l) => l.trim().slice(0, 300)) };
}

/* ---------- browser tests (Playwright, local synthetic environment) ---------- */
function browser(config, label, environment = 'local synthetic (real web app and real domain rules, faked storage)') {
  const file = join(tmpdir(), `pax-pw-${label}-${process.pid}.json`);
  log(`browser tests ${label}`);
  /* DEF-220: the web app's local tests on their own ports with fresh servers, never another session's running ones */
  const own = label === 'web' ? { MOCK_PORT: '3996', WEB_PORT: '5186', PAX_E2E_FRESH: '1' } : {};
  sh('npx', ['playwright', 'test', '-c', config, '--reporter=json'], { env: { ...process.env, ...own, PLAYWRIGHT_JSON_OUTPUT_NAME: file } });
  if (!existsSync(file)) return { label, total: 0, passed: 0, failed: 0, tests: [], error: 'no result' };
  const j = JSON.parse(readFileSync(file, 'utf8')); rmSync(file, { force: true });
  const tests = [];
  const walk = (s) => { for (const sp of s.specs ?? []) for (const t of sp.tests ?? []) { const r = t.results?.at(-1); tests.push({ title: sp.title, file: sp.file, status: r?.status ?? 'skipped', ms: r?.duration ?? 0, ...(r?.status && r.status !== 'passed' && r.status !== 'skipped' ? { error: String(r.errors?.[0]?.message ?? r.error?.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').filter(Boolean).slice(0, 3).join(' | ').slice(0, 400) } : {}) }); } for (const c of s.suites ?? []) walk(c); };
  for (const s of j.suites ?? []) walk(s);
  const passed = tests.filter((t) => t.status === 'passed').length;
  return { label, environment, total: tests.length, passed, failed: tests.length - passed,
    tests: tests.map((t) => ({ ...t, module: /console/.test(t.file) ? 'console' : /incident/.test(t.file) ? 'hse-quality' : /access/.test(t.file) ? 'company-core' : 'all pages' })) };
}

/* ---------- server selftest on staging (optional) ---------- */
function selftest() {
  log('server selftest on staging');
  const r = sh('tools/deploy/api-staging.sh', ['selftest']);
  const lines = `${r.stdout}\n${r.stderr}`.split('\n').filter((l) => /^(PASS|FAIL) {2}/.test(l));
  const checks = lines.map((l) => ({ ok: l.startsWith('PASS'), title: l.slice(6).split('  (')[0].trim() }));
  const byModule = {};
  for (const c of checks) { const m = (byModule[moduleOf(c.title, 'platform')] ??= { total: 0, passed: 0 }); m.total++; if (c.ok) m.passed++; }
  return { environment: 'staging (real server and database)', total: checks.length, passed: checks.filter((c) => c.ok).length, failures: checks.filter((c) => !c.ok).map((c) => c.title), byModule };
}

/* ---------- the dependency-security gate (AUD-005): pass, blocked or no scan; recorded, never assumed */
function dependencies() {
  log('dependency-security gate');
  const r = sh('node', ['tools/qa/deps-gate.mjs']);
  let d = null; try { d = JSON.parse(readFileSync(join(ROOT, 'test-results/deps-gate.json'), 'utf8')); } catch { /* recorded below as no scan */ }
  return { verdict: d?.verdict ?? 'no-scan', counts: d?.counts ?? null, blocking: d?.blocking ?? [], excepted: d?.excepted ?? [], exit: r.status ?? null };
}

/* ---------- registers ---------- */
function defects() {
  const md = readFileSync(join(ROOT, 'docs/quality/DEFECT_REGISTER.md'), 'utf8');
  const SEV = { 'بحرانی': 'critical', 'بالا': 'high', 'متوسط': 'medium', 'پایین': 'low' };
  const items = md.split('\n').filter((l) => /^\| DEF-\d+/.test(l)).map((l) => {
    const c = l.split('|').map((x) => x.trim());
    const sevText = c[2] ?? ''; const status = c[c.length - 2] ?? '';
    return { id: c[1], severity: Object.entries(SEV).find(([k]) => sevText.startsWith(k))?.[1] ?? 'medium', infrastructure: /زیرساخت/.test(sevText),
      state: /^رفع شد/.test(status) ? 'fixed' : /^باز/.test(status) ? 'open' : /^مستند/.test(status) ? 'documented' : 'open', summary: (c[3] ?? '').replace(/[`*]/g, '').slice(0, 220) };
  });
  return { total: items.length, open: items.filter((d) => d.state === 'open').length, openCritical: items.filter((d) => d.state === 'open' && d.severity === 'critical').length, items };
}
function gates() {
  const md = readFileSync(join(ROOT, 'docs/quality/PAX_QUALITY_ASSURANCE_FRAMEWORK.md'), 'utf8');
  return md.split('\n').filter((l) => /^\| [1-9] \|/.test(l)).map((l) => {
    const c = l.split('|').map((x) => x.trim());
    const s = c[3] ?? '';
    /* the register is Markdown: links keep their text, code marks and emphasis go */
    const plain = (x) => x.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[`*]/g, '');
    return { no: Number(c[1]), status: /بله/.test(s) ? 'met' : /بخشی/.test(s) ? 'partial' : 'not-met', evidenceFa: plain(c[4] ?? '').slice(0, 400) };
  });
}
async function validation() {
  const jiti = createJiti(import.meta.url);
  const dom = await jiti.import(join(ROOT, 'packages/domain/src/index.ts'));
  const items = dom.validationCatalogue();
  const byGroup = {};
  /* what PAX itself did with each rule; a specialist's validation is recorded per company on the server
     (hse_validation_reviews) and is never counted here */
  for (const i of items) { const g = (byGroup[i.group] ??= { total: 0, draft: 0, sourceChecked: 0, tested: 0 }); g.total++; if (i.shipped === 'draft') g.draft++; else if (i.shipped === 'tested') g.tested++; else g.sourceChecked++; }
  return { total: items.length, byGroup, note: 'Shipped status of each rule. Specialist validations are recorded per company in /hse/validation and are not counted here.' };
}

const started = Date.now();
const evidence = {
  generatedAt: new Date().toISOString(), commit: git('rev-parse', '--short', 'HEAD'), branch: git('rev-parse', '--abbrev-ref', 'HEAD'), dirty: git('status', '--porcelain') !== '',
  typecheck: typecheck(),
  unit: unit(),
  browser: args.has('--no-browser') ? [] : [browser('tests/e2e-local', 'web'), browser('tests/e2e-console', 'console'),
    ...(args.has('--selftest') ? [browser('tests/e2e', 'staging', 'staging (real server and database, synthetic demo accounts)')] : [])],
  selftest: args.has('--selftest') ? selftest() : null,
  defects: defects(), gates: gates(), dependencies: dependencies(), validation: await validation(),
};
evidence.durationS = Math.round((Date.now() - started) / 1000);
for (const p of ['apps/console/public/qa/readiness.json', 'test-results/readiness.json']) { mkdirSync(join(ROOT, p, '..'), { recursive: true }); writeFileSync(join(ROOT, p), JSON.stringify(evidence, null, 2)); }
const b = evidence.browser.map((x) => `${x.label} ${x.passed}/${x.total}`).join(', ');
log(`done in ${evidence.durationS}s — typecheck ${evidence.typecheck.ok ? 'passes' : `FAILS (${evidence.typecheck.errors})`}; unit ${evidence.unit.passed}/${evidence.unit.total}; browser ${b || 'not run'}; selftest ${evidence.selftest ? `${evidence.selftest.passed}/${evidence.selftest.total}` : 'not run'}; defects open ${evidence.defects.open}; dependencies ${evidence.dependencies.verdict}`);
