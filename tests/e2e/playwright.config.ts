/* End-to-end tests of the web app on STAGING (PHASE5_PLAN 5.4). They use the installed Google Chrome (no browser
   download) and the synthetic demo accounts of the staging demo company (tools/deploy/api-staging.sh demo seed), whose
   passwords stay on the host: the run reads them over SSH into memory and never prints or stores them.
   Run: npx playwright test -c tests/e2e
   Status (1405/09/08): runs; the owner switched the host bot protection off for the staging hosts only (OA-5.2), and staging asks for its password (read here from ~/.pax/staging-access). Scenarios 7, 8 and 11 are covered at API level by the selftest. */
import { defineConfig } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/* Staging asks for a password first (owner decision 1405/09/08); the local copy is ~/.pax/staging-access (user:password,
   mode 600, never in the repository) */
const accessFile = join(homedir(), '.pax', 'staging-access');
const access = existsSync(accessFile) ? readFileSync(accessFile, 'utf8').trim() : '';
/* DEF-078: sent up front, and only to the staging origin. Waiting for the 401 challenge on every new page made the
   staging gate answer 401 many times per run, and the host's firewall twice blocked the owner's IP during a release */
const base = process.env.PAX_E2E_BASE ?? 'https://staging.pax-parmis.fr';
const httpCredentials = access ? { username: access.split(':')[0]!, password: access.slice(access.indexOf(':') + 1), origin: new URL(base).origin } : undefined;
/* httpCredentials' send: 'always' covers only API requests, not the browser's own; the header goes with every request of
   the context instead. Safe here: the app loads nothing from another host, and these tests visit only the staging one */
const extraHTTPHeaders = access ? { Authorization: `Basic ${Buffer.from(access).toString('base64')}` } : undefined;

export default defineConfig({
  testDir: '.',
  /* the QA company's test rebuilds the company the auditor works in: only on request, never in a release */
  testIgnore: process.env.PAX_QA_TENANT_TEST === '1' ? [] : ['qa-tenant.spec.ts'],
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: { channel: 'chrome', baseURL: base, locale: 'en-GB', httpCredentials, extraHTTPHeaders, trace: 'off', screenshot: 'off', video: 'off' },
});
