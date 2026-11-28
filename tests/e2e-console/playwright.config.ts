/* Browser tests of the PAX Owner Console on the local synthetic environment (ADR-051): the real console (Vite) in the
   installed Google Chrome against tools/dev/console-mock.mjs. Run: npx playwright test -c tests/e2e-console */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/e2e-console',
  timeout: 120_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  use: { channel: 'chrome', baseURL: 'http://localhost:5189', locale: 'en-GB', viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  webServer: [
    { command: 'node tools/dev/console-mock.mjs', cwd: '../..', port: 3999, reuseExistingServer: true },
    { command: 'npm run dev -w @pax/console', cwd: '../..', port: 5189, reuseExistingServer: true, env: { PAX_API_DEV: 'http://127.0.0.1:3999' } },
  ],
});
