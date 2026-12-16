/* Browser tests of the web app on the LOCAL synthetic environment (ADR-051, decision 6): the real web app (Vite) in
   the installed Google Chrome, against tools/dev/web-mock.mjs, whose incident scenario runs the real domain rules
   (packages/domain) with a faked storage. Reproducible, no external service, no real data. It is a test of the user
   interface and of the domain rules in the browser, NOT an end-to-end test of the real server and database: that one
   is tests/e2e on staging, waiting for the owner's decision on the host's bot protection (OA-5.2).
   Run: npx playwright test -c tests/e2e-local   (starts both servers, or reuses running ones)
   Evidence: screenshots and a trace of each test under test-results/e2e-local. */
import { defineConfig } from '@playwright/test';

/* DEF-220: the ports may be chosen (MOCK_PORT, WEB_PORT) and PAX_E2E_FRESH starts its own servers instead of reusing
   whatever listens there. Several sessions share this Mac: the release's readiness run had reused another worktree's
   mock and web server (other code), and failed from the middle on. Readiness runs on its own ports, always fresh. */
const MOCK = Number(process.env.MOCK_PORT ?? 3998);
const WEB = Number(process.env.WEB_PORT ?? 5188);
const reuse = !process.env.PAX_E2E_FRESH;

export default defineConfig({
  testDir: '.',
  outputDir: '../../test-results/e2e-local',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: '../../test-results/e2e-local-report', open: 'never' }]],
  use: { channel: 'chrome', baseURL: `http://localhost:${WEB}`, locale: 'en-GB', viewport: { width: 1440, height: 1000 }, trace: 'on', screenshot: 'on', video: 'off' },
  webServer: [
    { command: 'node tools/dev/web-mock.mjs', cwd: '../..', port: MOCK, reuseExistingServer: reuse, env: { MOCK_PORT: String(MOCK) } },
    { command: WEB === 5188 ? 'npm run dev -w @pax/web' : `npx -w @pax/web vite --host 127.0.0.1 --port ${WEB} --strictPort`, cwd: '../..', port: WEB, reuseExistingServer: reuse, env: { PAX_API_DEV: `http://127.0.0.1:${MOCK}` } },
  ],
});
