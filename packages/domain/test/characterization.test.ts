/* Runs the SAME golden-master scenarios that were recorded from the legacy app
   (tests/characterization/scenarios/*.js) against this package, and compares
   with the recorded outputs (tests/characterization/golden/*.json).
   Each scenario is plain JavaScript that calls legacy function names as
   globals; here those names are bound to this package's exports. */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as domain from '../src/index';

const ROOT = resolve(__dirname, '../../..');
const SCEN = join(ROOT, 'tests/characterization/scenarios');
const GOLD = join(ROOT, 'tests/characterization/golden');

/* identical to the normalisation used when the golden files were recorded (tools/legacy/run_core.py) */
function norm(v: unknown): unknown {
  if (v === undefined) return null;
  if (typeof v === 'number') { if (v === Infinity) return '+Infinity'; if (v === -Infinity) return '-Infinity'; if (v !== v) return 'NaN'; return v; }
  if (v === null || typeof v !== 'object') return v;
  if (v instanceof Map) { const o: Record<string, unknown> = {}; v.forEach((x, k) => { o[String(k)] = norm(x); }); return o; }
  if (v instanceof Set) return Array.from(v).map(norm);
  if (ArrayBuffer.isView(v)) return Array.from(v as unknown as ArrayLike<unknown>);
  if (Array.isArray(v)) return v.map(norm);
  const out: Record<string, unknown> = {};
  Object.keys(v as object).forEach(k => { const x = (v as Record<string, unknown>)[k]; if (typeof x !== 'function') out[k] = norm(x); });
  return out;
}

function runScenario(file: string): unknown {
  const src = readFileSync(join(SCEN, file), 'utf8');
  const names = Object.keys(domain);
  const fn = new Function(...names, src + '\n;return scenario();');
  return JSON.parse(JSON.stringify(norm(fn(...names.map(n => (domain as Record<string, unknown>)[n])))));
}

describe('legacy calculation core — golden master', () => {
  for (const file of readdirSync(SCEN).filter(f => f.endsWith('.js') && !f.startsWith('.')).sort()) {
    it(file, () => {
      const golden = JSON.parse(readFileSync(join(GOLD, file.replace(/\.js$/, '.json')), 'utf8'));
      domain.PREF.cal = 'j'; domain.PREF.fa = true;
      expect(runScenario(file)).toEqual(golden);
    });
  }
});
