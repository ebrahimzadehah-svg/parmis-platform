/* Architecture rules checked in CI (ARCHITECTURE_BLUEPRINT section 1, PR-03):
   1. a module imports another module only through its public-api.ts;
   2. HTTP controllers stay thin: no database access, no infra imports (business logic lives in application services,
      which AI tools will call too, so behaviour never forks);
   3. modules do not read process.env or the filesystem directly (INFRASTRUCTURE_STRATEGY section 4). */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = resolve(__dirname, '../src');
const MODULES_DIR = join(SRC, 'modules');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}
const importsOf = (file: string) => [...readFileSync(file, 'utf8').matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);
const moduleOf = (file: string) => relative(MODULES_DIR, file).split(sep)[0]!;

/* Legacy spike migration keeps its original env read (database name); removed once the history is squashed */
const ENV_EXCEPTIONS = new Set(['platform/legacy-spike.ts']);
/* Reviewed cross-tenant paths (Database.unscoped): each reads by its own key only, documented in the file */
const UNSCOPED_ALLOWED = new Set([
  'company-core/application/company.service.ts', 'jobs/application/queue.service.ts', 'jobs/application/outbox.service.ts',
  'audit/application/audit.service.ts',
  /* Cron removal of unlinked files: reads files by status and time only */
  'documents/application/documents.service.ts',
]);

describe('architecture rules', () => {
  const moduleFiles = files(MODULES_DIR);

  it('cross-module imports go through public-api only', () => {
    const bad: string[] = [];
    for (const f of moduleFiles) {
      for (const spec of importsOf(f)) {
        if (!spec.startsWith('.')) continue;
        const target = resolve(f, '..', spec);
        if (!target.startsWith(MODULES_DIR + sep)) continue;
        if (moduleOf(target) !== moduleOf(f) && !/public-api$/.test(target)) bad.push(`${relative(SRC, f)} -> ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('controllers do not touch the database or infra directly', () => {
    const bad: string[] = [];
    for (const f of moduleFiles.filter((f) => f.includes(`${sep}http${sep}`))) {
      const src = readFileSync(f, 'utf8');
      for (const spec of importsOf(f)) if (/(^|\/)infra(\/|$)/.test(spec)) bad.push(`${relative(SRC, f)} imports ${spec}`);
      /* Health is the one platform probe allowed to run a constant query */
      if (!f.endsWith('health.controller.ts') && /\b(selectFrom|insertInto|updateTable|deleteFrom|sql`)/.test(src)) bad.push(`${relative(SRC, f)} queries the database`);
    }
    expect(bad).toEqual([]);
  });

  it('modules use kernel services instead of process.env and node:fs', () => {
    const bad: string[] = [];
    for (const f of moduleFiles) {
      const rel = relative(MODULES_DIR, f).split(sep).join('/');
      const src = readFileSync(f, 'utf8');
      if (/process\.env/.test(src)) bad.push(`${rel} reads process.env`);
      if (importsOf(f).some((s) => s === 'node:fs' || s === 'fs')) bad.push(`${rel} imports fs`);
      if (!ENV_EXCEPTIONS.has(rel) && /\bneed\(/.test(src)) bad.push(`${rel} reads environment variables`);
    }
    expect(bad).toEqual([]);
  });

  it('modules use raw sql only in migrations (TH-07; DATA_MODEL 1-3)', () => {
    const bad: string[] = [];
    for (const f of moduleFiles) {
      const rel = relative(MODULES_DIR, f).split(sep).join('/');
      if (rel.includes('/migrations/') || ENV_EXCEPTIONS.has(rel) || rel.endsWith('health.controller.ts')) continue;
      if (/import\s*\{[^}]*\bsql\b[^}]*\}\s*from\s*['"]kysely['"]/.test(readFileSync(f, 'utf8'))) bad.push(rel);
    }
    expect(bad).toEqual([]);
  });

  it('only platform and identity use the platform database; no module uses the unscoped handle (DATA_MODEL 1-3)', () => {
    const bad: string[] = [];
    for (const f of moduleFiles) {
      const rel = relative(MODULES_DIR, f).split(sep).join('/');
      if (rel.includes('/migrations/') || ENV_EXCEPTIONS.has(rel)) continue;
      const src = readFileSync(f, 'utf8');
      if (/\.platform\(\)/.test(src) && !/^(platform|identity)\//.test(rel)) bad.push(`${rel} uses the platform database`);
      if (/database\.db\b/.test(src) && !rel.endsWith('health.controller.ts')) bad.push(`${rel} uses the unscoped database`);
      if (/\.unscoped\(/.test(src) && !UNSCOPED_ALLOWED.has(rel)) bad.push(`${rel} uses the unscoped handle`);
    }
    expect(bad).toEqual([]);
  });

  /* PHASE4_PLAN 4.5 / TENANCY_MODEL 5: the console reads control-plane data only. It reaches other modules through public
     APIs, never a database handle. Of company-core and identity it may only set up a new company and its administrator
     (writes on the company's own setup, never reads of its operational records) and read aggregate sign-in counts; of
     jobs and audit only the health counts and the yes/no integrity of the audit chains (ADR-043 console). */
  it('the console reads no customer operational data', () => {
    const consoleFiles = moduleFiles.filter((f) => moduleOf(f) === 'console');
    const bad: string[] = [];
    const ALLOWED_MODULES = new Set(['platform', 'identity', 'company-core', 'console', 'jobs', 'audit']);
    const ALLOWED_CALLS: Record<string, RegExp> = {
      company: /^setupCompany$/, identity: /^(ensureAdminAccount|sendAdminWelcome|redeemPasswordReset|signIn|securityStats)$/,
      queue: /^health$/, outbox: /^health$/, audit: /^verify$/,
    };
    for (const f of consoleFiles) {
      const text = readFileSync(f, 'utf8');
      for (const spec of importsOf(f)) {
        if (/kernel\/db$/.test(spec) || spec.startsWith('@pax/db') || spec === 'kysely') bad.push(`${relative(SRC, f)} imports ${spec}`);
        const target = spec.startsWith('.') ? resolve(f, '..', spec) : '';
        if (target.startsWith(MODULES_DIR + sep) && !ALLOWED_MODULES.has(moduleOf(target))) bad.push(`${relative(SRC, f)} imports ${spec}`);
      }
      for (const [field, allowed] of Object.entries(ALLOWED_CALLS)) {
        for (const m of text.matchAll(new RegExp(`this\\.${field}\\.(\\w+)`, 'g'))) if (!allowed.test(m[1]!)) bad.push(`${relative(SRC, f)} calls ${field}.${m[1]}`);
      }
    }
    expect(consoleFiles.length).toBeGreaterThan(5);
    expect(bad).toEqual([]);
  });

  it('every module folder has a manifest and a public API', () => {
    for (const m of readdirSync(MODULES_DIR)) {
      expect(() => statSync(join(MODULES_DIR, m, 'manifest.ts')), `${m}/manifest.ts`).not.toThrow();
      expect(() => statSync(join(MODULES_DIR, m, 'public-api.ts')), `${m}/public-api.ts`).not.toThrow();
    }
  });
});
