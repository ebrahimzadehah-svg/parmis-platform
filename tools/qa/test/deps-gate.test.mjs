/* The dependency gate's three outcomes (AUD-005), on fixed audit answers: a scan that fails is never "no findings", a
   high advisory blocks, a valid exception lets it pass, an expired one does not. Run: node --test tools/qa/test/deps-gate.test.mjs
   (the file, not the folder: Node 24 on CI does not take a folder) */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const GATE = resolve('tools/qa/deps-gate.mjs');
const day = (d) => new Date(Date.now() + d * 86_400_000).toISOString().slice(0, 10);
const high = { auditReportVersion: 2, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 1, critical: 0, total: 1 } },
  vulnerabilities: { 'left-pad': { severity: 'high', via: [{ source: 1, url: 'https://github.com/advisories/GHSA-test-0001', severity: 'high', title: 'Synthetic advisory', range: '<2.0.0' }] } } };
const clean = { auditReportVersion: 2, metadata: { vulnerabilities: { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 } }, vulnerabilities: {} };

function run(audit, exceptions) {
  const dir = mkdtempSync(join(tmpdir(), 'deps-gate-'));
  mkdirSync(join(dir, 'docs/security'), { recursive: true });
  if (exceptions) writeFileSync(join(dir, 'docs/security/DEPENDENCY_EXCEPTIONS.json'), JSON.stringify({ exceptions }));
  writeFileSync(join(dir, 'audit.json'), typeof audit === 'string' ? audit : JSON.stringify(audit));
  try { execFileSync('node', [GATE, '--audit-json', 'audit.json'], { cwd: dir, stdio: 'pipe' }); return 0; } catch (e) { return e.status; }
}
const ex = (o) => ({ id: 'GHSA-test-0001', package: 'left-pad', reason: 'Not reachable: used only by a build script', owner: 'Owner (PAX)', approvedOn: day(-1), until: day(30), ...o });

test('no high or critical advisory: pass', () => assert.equal(run(clean), 0));
test('a high advisory without an exception blocks', () => assert.equal(run(high), 1));
test('a valid, time-limited exception lets it pass', () => assert.equal(run(high, [ex({})]), 0));
test('an expired exception covers nothing', () => assert.equal(run(high, [ex({ approvedOn: day(-40), until: day(-1) })]), 1));
test('an exception longer than 90 days or without an accountable person covers nothing', () => {
  assert.equal(run(high, [ex({ until: day(120) })]), 1);
  assert.equal(run(high, [ex({ owner: '' })]), 1);
});
test('a scan that failed or gave no result is "no scan", never a pass', () => {
  assert.equal(run('not json'), 2);
  assert.equal(run({ error: { code: 'ENOTFOUND', summary: 'registry unreachable' } }), 2);
});
