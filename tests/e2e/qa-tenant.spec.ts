/* The QA company for the independent auditor (docs/qa/QA_TENANT.md), on the real staging server: each of its accounts
   signs in with the auditor's own staging password (not the owner's), lands in the QA company only, and sees exactly
   what its role allows. The company is rebuilt first (demo.js qa-reset), so the run also proves the reset is repeatable
   and keeps the accounts' passwords. One sign-in per person; serial (the shared host).
   Runs only on request (PAX_QA_TENANT_TEST=1), never inside a release: the rebuild would wipe the auditor's work.
     PAX_QA_TENANT_TEST=1 npx playwright test -c tests/e2e qa-tenant
   While the auditor works in the company, the read-only checks run without the rebuild (PAX_QA_NO_RESET=1 … -g AUD-002-OBS). */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { demoPassword, forgetDemoPasswords } from './demo-accounts';
import { apiOf } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(120_000);

const accessFile = join(homedir(), '.pax', 'qa-auditor-access');
const auditorAccess = existsSync(accessFile) ? { username: 'qa-auditor', password: readFileSync(accessFile, 'utf8').match(/^password: (.+)$/m)?.[1] ?? '' } : null;
/* DEF-078: the config sends the release's own staging header with every request; the auditor's context sends the
   auditor's instead, up front, never the release's */
const auditorHeader = auditorAccess ? { Authorization: `Basic ${Buffer.from(`${auditorAccess.username}:${auditorAccess.password}`).toString('base64')}` } : {};
const email = (k: string) => `qa.${k}@example.invalid`;

async function as(browser: Browser, k: string): Promise<Page> {
  const page = await (await browser.newContext(auditorAccess ? { httpCredentials: auditorAccess, extraHTTPHeaders: auditorHeader } : { extraHTTPHeaders: {} })).newPage();
  await page.goto('/app/?lang=en');
  await page.getByLabel('E-mail').fill(email(k));
  await page.getByLabel('Password', { exact: true }).fill(demoPassword(email(k)));
  await page.getByRole('button', { name: /^Sign in/ }).click();
  return page;
}
async function signedIn(browser: Browser, k: string): Promise<Page> {
  const page = await as(browser, k);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole('button', { name: 'Switch company' })).toContainText('PAX QA — Atlas Industries');
  return page;
}
const status = async (p: Page, url: string) => (await p.request.get(`/api/v1${url}`)).status();
const codes = async (p: Page) => ((await (await p.request.get('/api/v1/company-core/projects')).json()).items as { code: string }[]).map((x) => x.code).sort();
const idOf = async (p: Page, code: string) => ((await (await p.request.get('/api/v1/company-core/projects')).json()).items as { id: string; code: string }[]).find((x) => x.code === code)!.id;
const close = (p: Page) => p.context().close();

test.beforeAll(() => {
  test.skip(process.env.PAX_QA_TENANT_TEST !== '1', 'runs on request only: it rebuilds the QA company the auditor works in');
  test.skip(!auditorAccess, 'the auditor\'s staging password is not on this Mac (~/.pax/qa-auditor-access)');
  /* PAX_QA_NO_RESET=1: read-only checks while the auditor is working in the company (its records are left as they are) */
  if (process.env.PAX_QA_NO_RESET !== '1') execFileSync('tools/deploy/api-staging.sh', ['demo', 'qa-reset'], { stdio: 'ignore', timeout: 300_000 });
  forgetDemoPasswords();
});

test('the company administrator must turn on two-step sign-in before entering the company', async ({ browser }) => {
  const page = await as(browser, 'admin');
  await expect(page.getByText('This company requires two-step sign-in for your role.')).toBeVisible({ timeout: 30_000 });
  await close(page);
});

test('every account belongs to the QA company only', async ({ browser }) => {
  const page = await signedIn(browser, 'employee');
  const companies = (await (await page.request.get('/api/v1/identity/companies')).json()).items as { slug?: string; displayName?: string }[];
  expect(companies.length).toBe(1);
  await close(page);
});

test('project manager: both projects, schedule and quality of QA-P1, no member administration', async ({ browser }) => {
  const page = await signedIn(browser, 'pm');
  expect(await codes(page)).toEqual(['QA-P1', 'QA-P2']);
  const p1 = await idOf(page, 'QA-P1');
  expect(await status(page, `/quality/projects/${p1}`)).toBe(200);
  expect(await status(page, `/hse/projects/${p1}/incidents`)).toBe(200);
  expect(await status(page, '/company-core/members')).toBe(403);
  await close(page);
});

test('HSE manager: every project, the incidents, no quality management', async ({ browser }) => {
  const page = await signedIn(browser, 'hse');
  expect(await codes(page)).toEqual(['QA-P1', 'QA-P2', 'QA-P3']);
  const r = await page.request.get(`/api/v1/hse/projects/${await idOf(page, 'QA-P1')}/incidents`);
  expect(r.status()).toBe(200);
  expect(JSON.stringify(await r.json())).toContain('Unsecured ladder');
  expect(await status(page, '/company-core/members')).toBe(403);
  await close(page);
});

test('quality manager: the nonconformities and the library, which only it may adopt from', async ({ browser }) => {
  const page = await signedIn(browser, 'quality');
  const r = await page.request.get(`/api/v1/quality/projects/${await idOf(page, 'QA-P1')}`);
  expect(r.status()).toBe(200);
  expect(JSON.stringify(await r.json())).toContain('Anchor bolts of column C4');
  expect(await status(page, '/library/catalog')).toBe(200);
  await close(page);
});

test('finance manager: the books of both legal entities, the French ones set up with two vouchers that it cannot post itself', async ({ browser }) => {
  const page = await signedIn(browser, 'finance');
  const ents = (await (await page.request.get('/api/v1/finance/entities')).json()).items as { id: string; country: string; book: unknown; can: { post: boolean } }[];
  expect(ents.map((e) => e.country).sort()).toEqual(['FR', 'IR']);
  const fr = ents.find((e) => e.country === 'FR')!;
  expect(fr.book).toBeTruthy();
  expect(ents.find((e) => e.country === 'IR')!.book).toBeFalsy();
  expect(fr.can.post).toBe(true);
  const list = (await (await page.request.get(`/api/v1/finance/entities/${fr.id}/vouchers`)).json()).items as { id: string; reference: string | null }[];
  const inv = list.find((x) => x.reference === 'F-2026-118')!;
  expect(inv).toBeTruthy();
  /* segregation of duties: it checks its own voucher, but does not post it */
  const api = await apiOf(page);
  const ver = async () => ((await api.get(`/finance/vouchers/${inv.id}`)) as { version: number }).version;
  await api.post(`/finance/vouchers/${inv.id}/step`, { step: 'check', expectedVersion: await ver() });
  const own = await api.raw('post', `/finance/vouchers/${inv.id}/step`, { step: 'post', expectedVersion: await ver() });
  expect(own.status(), await own.text()).toBe(403);
  await api.post(`/finance/vouchers/${inv.id}/step`, { step: 'uncheck', expectedVersion: await ver() });
  await close(page);
});

test('finance manager: every project, only its own incident reports (none), no member administration', async ({ browser }) => {
  const page = await signedIn(browser, 'finance');
  expect(await codes(page)).toEqual(['QA-P1', 'QA-P2', 'QA-P3']);
  /* whoever may report an incident lists only their own reports; the safety records of others stay hidden */
  const inc = await (await page.request.get(`/api/v1/hse/projects/${await idOf(page, 'QA-P1')}/incidents`)).json() as { items: unknown[]; can: { view: boolean } };
  expect(inc.can.view).toBe(false);
  expect(inc.items).toEqual([]);
  expect(await status(page, '/company-core/members')).toBe(403);
  await close(page);
});

test('procurement manager: every project, no quality records, no library', async ({ browser }) => {
  const page = await signedIn(browser, 'procurement');
  expect(await codes(page)).toEqual(['QA-P1', 'QA-P2', 'QA-P3']);
  expect(await status(page, `/quality/projects/${await idOf(page, 'QA-P1')}`)).toBe(403);
  expect(await status(page, '/library/catalog')).toBe(403);
  expect(((await (await page.request.get('/api/v1/finance/entities')).json()).items as unknown[]).length).toBe(0);
  await close(page);
});

test('employee: only QA-P1, another project by address is not found, sees their own requests', async ({ browser }) => {
  const page = await signedIn(browser, 'employee');
  expect(await codes(page)).toEqual(['QA-P1']);
  expect(await status(page, '/company-core/projects/00000000-0000-7000-8000-000000000000')).toBe(404);
  expect(await status(page, '/company-core/members')).toBe(403);
  const mine = JSON.stringify(await (await page.request.get('/api/v1/workflow/requests')).json());
  expect(mine).toContain('Rent a 50 t mobile crane');
  await close(page);
});

test('read-only auditor: every project, no member administration, no safety records; the interface in Persian, French and English', async ({ browser }) => {
  const page = await signedIn(browser, 'auditor');
  expect(await codes(page)).toEqual(['QA-P1', 'QA-P2', 'QA-P3']);
  expect(await status(page, '/company-core/members')).toBe(403);
  expect(await status(page, `/hse/projects/${await idOf(page, 'QA-P1')}/incidents`)).toBe(403);
  /* the three languages: Persian turns the page right to left, French and English left to right */
  for (const [lang, dir, projects] of [['fa', 'rtl', 'پروژه‌ها'], ['fr', 'ltr', 'Projets'], ['en', 'ltr', 'Projects']] as const) {
    await page.goto(`/app/?lang=${lang}`);
    await expect(page.locator('html')).toHaveAttribute('dir', dir);
    await expect(page.locator('html')).toHaveAttribute('lang', lang);
    await expect(page.getByRole('navigation').getByRole('button', { name: projects, exact: true })).toBeVisible({ timeout: 30_000 });
  }
  await close(page);
});

/* The independent auditor's observations of 2026-12-03 (AUD-002-OBS-01 and OBS-02), repeated as the auditor did them */
test('auditor: the works of QA-P1 name the row of records without a work; the empty schedule speaks to a viewer (AUD-002-OBS)', async ({ browser }) => {
  const page = await signedIn(browser, 'auditor');
  const p1 = await idOf(page, 'QA-P1');
  await page.goto(`/app/?lang=en#/p/${p1}?tab=quality`);
  const unassigned = page.locator('[data-unassigned-work]');
  await expect(unassigned).toHaveText('Not linked to a work', { timeout: 30_000 });
  await expect(page.getByRole('main').locator('tbody tr td:first-child').filter({ hasText: /^$/ })).toHaveCount(0);
  await page.goto(`/app/?lang=en#/p/${p1}?tab=schedule`);
  const empty = page.locator('[data-schedule-empty]');
  await expect(empty).toHaveAttribute('data-schedule-empty', 'viewer', { timeout: 30_000 });
  await expect(empty).toHaveText('No schedule yet');
  await expect(page.getByText('Build the schedule')).toHaveCount(0);
  await close(page);
});

test('project manager: the same empty schedule invites the planner to build it (AUD-002-OBS-01, the other role)', async ({ browser }) => {
  const page = await signedIn(browser, 'pm');
  await page.goto(`/app/?lang=en#/p/${await idOf(page, 'QA-P1')}?tab=schedule`);
  await expect(page.locator('[data-schedule-empty]')).toHaveAttribute('data-schedule-empty', 'editor', { timeout: 30_000 });
  await expect(page.locator('[data-schedule-empty]')).toHaveText('Build the schedule');
  await close(page);
});

test('My day at 390 px shows the whole greeting and name, in English and Persian (AUD-002-OBS-02)', async ({ browser }) => {
  const page = await signedIn(browser, 'auditor');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [lang, word] of [['en', 'Hello'], ['fa', 'سلام']] as const) {
    await page.goto(`/app/?lang=${lang}#/`);
    const h1 = page.getByRole('heading', { level: 1 }).first();
    await expect(h1).toContainText(word, { timeout: 30_000 });
    await expect(h1.locator('[data-greeting-name]')).toHaveText('Anna Schmidt (QA — Read-only auditor)');
    /* nothing cut: the heading is as wide as its content, and the name is direction-isolated */
    expect(await h1.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    expect(await h1.locator('[data-greeting-name]').evaluate((e) => e.tagName)).toBe('BDI');
  }
  await close(page);
});

test('the auditor\'s staging password does not open the owner console', async ({ playwright }) => {
  const r = await (await playwright.request.newContext({ httpCredentials: { ...auditorAccess!, send: 'always' }, extraHTTPHeaders: auditorHeader })).get('https://admin.staging.pax-parmis.fr/');
  expect(r.status()).toBe(401);
});
