/* Browser tests of the web app on the LOCAL synthetic environment (ADR-051, decision 6): the real web app (Vite) in
   the installed Google Chrome, against tools/dev/web-mock.mjs, whose incident scenario runs the real domain rules
   (packages/domain) with a faked storage. Reproducible, no external service, no real data. It is a test of the user
   interface and of the domain rules in the browser, NOT an end-to-end test of the real server and database: that one
   is tests/e2e on staging, waiting for the owner's decision on the host's bot protection (OA-5.2).
   Run: npx playwright test -c tests/e2e-local   (starts both servers, or reuses running ones)
   Evidence: screenshots and a trace of each test under test-results/e2e-local. */
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/e2e-local',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: '../../test-results/e2e-local-report', open: 'never' }]],
  use: { channel: 'chrome', baseURL: 'http://localhost:5188', locale: 'en-GB', viewport: { width: 1440, height: 1000 }, trace: 'on', screenshot: 'on', video: 'off' },
  webServer: [
    { command: 'node tools/dev/web-mock.mjs', cwd: '../..', port: 3998, reuseExistingServer: true },
    { command: 'npm run dev -w @pax/web', cwd: '../..', port: 5188, reuseExistingServer: true, env: { PAX_API_DEV: 'http://127.0.0.1:3998' } },
  ],
});
