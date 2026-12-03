/* The dependency-security gate (AUD-005; docs/security/DEPENDENCY_POLICY.md). Runs `npm audit` on the production
   dependencies and decides, with three distinct outcomes:
     exit 0  pass      no high or critical advisory, or each one is covered by a valid exception
     exit 1  blocked   a high or critical advisory with no valid exception
     exit 2  no scan   the audit could not run or its answer could not be read: never read as "no findings"
   Exceptions are in docs/security/DEPENDENCY_EXCEPTIONS.json: one per advisory, with the package, the reason, who is
   accountable and an expiry date (at most 90 days); an expired or incomplete exception covers nothing.
   Writes test-results/deps-gate.json as evidence. Usage: node tools/qa/deps-gate.mjs [--audit-json <file>] */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const BLOCKING = new Set(['high', 'critical']);
const MAX_DAYS = 90;
const args = process.argv.slice(2);
const fileArg = args.includes('--audit-json') ? args[args.indexOf('--audit-json') + 1] : null;
const today = new Date().toISOString().slice(0, 10);

function out(result) {
  mkdirSync('test-results', { recursive: true });
  writeFileSync('test-results/deps-gate.json', JSON.stringify({ at: new Date().toISOString(), ...result }, null, 2));
  console.log(`deps-gate: ${result.verdict}${result.reason ? ` — ${result.reason}` : ''}`);
  for (const f of result.blocking ?? []) console.log(`  BLOCKING ${f.severity} ${f.package}: ${f.title} (${f.id})`);
  for (const f of result.excepted ?? []) console.log(`  excepted ${f.severity} ${f.package}: ${f.id}, until ${f.until}, accountable ${f.owner}`);
  process.exit(result.verdict === 'pass' ? 0 : result.verdict === 'blocked' ? 1 : 2);
}

/* 1. the scan: a failure to run or to read it is "no scan", never "no findings" */
let report;
try {
  const raw = fileArg ? readFileSync(fileArg, 'utf8') : (() => {
    try { return execFileSync('npm', ['audit', '--omit=dev', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 }); }
    catch (e) { if (e.stdout) return String(e.stdout); throw e; } /* npm audit exits 1 when it finds something: the report is on stdout */
  })();
  report = JSON.parse(raw);
} catch (e) { out({ verdict: 'no-scan', reason: `the audit did not run or did not answer: ${String(e.message ?? e).split('\n')[0]}` }); }
if (report.error || !report.metadata?.vulnerabilities) out({ verdict: 'no-scan', reason: `the audit answered without a result${report.error ? `: ${report.error.summary ?? report.error.code}` : ''}` });

/* 2. the advisories of high or critical severity, one per advisory and package */
const findings = [];
for (const [pkg, v] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of v.via ?? []) {
    if (typeof via !== 'object' || !BLOCKING.has(via.severity)) continue;
    const id = String(via.url ?? via.source ?? '').split('/').pop() || String(via.source);
    findings.push({ id, package: pkg, severity: via.severity, title: via.title ?? '', range: via.range ?? '' });
  }
}

/* 3. the exceptions: complete, not expired, at most MAX_DAYS long */
const exFile = 'docs/security/DEPENDENCY_EXCEPTIONS.json';
const exceptions = existsSync(exFile) ? JSON.parse(readFileSync(exFile, 'utf8')).exceptions ?? [] : [];
const valid = (x) => x.id && x.package && x.reason && x.owner && x.approvedOn && x.until && x.until >= today
  && (Date.parse(x.until) - Date.parse(x.approvedOn)) / 86_400_000 <= MAX_DAYS;
const blocking = []; const excepted = [];
for (const f of findings) {
  const x = exceptions.find((e) => e.id === f.id && e.package === f.package);
  if (x && valid(x)) excepted.push({ ...f, until: x.until, owner: x.owner }); else blocking.push({ ...f, exception: x ? 'expired or incomplete' : null });
}
out({ verdict: blocking.length ? 'blocked' : 'pass', counts: report.metadata.vulnerabilities, blocking, excepted, exceptionsOnFile: exceptions.length });
