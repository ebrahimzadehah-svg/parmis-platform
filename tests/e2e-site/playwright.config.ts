/* Browser tests of the PUBLIC WEBSITE build (apps/site/dist) in the installed Google Chrome (ADR-051).
   Build first: npm run build -w @pax/site (the product film's videos must be in apps/site/public/media, see
   marketing/film/README.md). Run: npx playwright test -c tests/e2e-site
   Evidence: screenshots and a trace of each test under test-results/e2e-site. */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/e2e-site',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: { channel: 'chrome', baseURL: 'http://127.0.0.1:5199', locale: 'en-GB', viewport: { width: 1440, height: 1000 }, trace: 'on', screenshot: 'on', video: 'off' },
  webServer: [
    { command: 'node serve.mjs 5199', port: 5199, reuseExistingServer: true },
  ],
});
