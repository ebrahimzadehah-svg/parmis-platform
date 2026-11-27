/* End-to-end tests of the web app on STAGING (PHASE5_PLAN 5.4). They use the installed Google Chrome (no browser
   download) and the synthetic demo accounts of the staging demo company (tools/deploy/api-staging.sh demo seed), whose
   passwords stay on the host: the run reads them over SSH into memory and never prints or stores them.
   Run: npx playwright test -c tests/e2e
   Status (1405/09/06): the shared host's bot protection (o2switch Tiger Protect) answers 429 to the automated browser;
   the suite waits for the owner's decision (OA-5.2). Scenarios 7, 8 and 11 are covered at API level by the selftest. */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: { channel: 'chrome', baseURL: process.env.PAX_E2E_BASE ?? 'https://staging.pax-parmis.fr', locale: 'en-GB', trace: 'off', screenshot: 'off', video: 'off' },
});
