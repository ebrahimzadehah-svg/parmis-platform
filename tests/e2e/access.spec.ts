/* Scenario 7 in the browser (PERMISSION_MODEL T-01; LEGACY_ACCESS_TEST): a person limited to one project sees only that
   project in the switcher and in the project list, and a typed address of another project shows "not found", with no
   data. A read-only person of the whole company sees every project. One sign-in per person: the shared host rate-limits
   bursts of requests (o2switch Tiger Protect), so the suite stays small and serial. */
import { expect, test, type Browser, type Page } from '@playwright/test';
import { demoPassword } from './demo-accounts';

test.describe.configure({ mode: 'serial' });

async function signedIn(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/app/?lang=en');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Password', { exact: true }).fill(demoPassword(email));
  await page.getByRole('button', { name: /^Sign in/ }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible({ timeout: 20_000 });
  return page;
}

async function projects(page: Page): Promise<{ id: string; code: string }[]> {
  const r = await page.request.get('/api/v1/company-core/projects');
  expect(r.status()).toBe(200);
  return (await r.json()).items;
}

test('a subcontractor limited to one project sees only that project, in the list, the switcher and by address', async ({ browser }) => {
  const page = await signedIn(browser, 'demo.contractor@example.invalid');
  const mine = await projects(page);
  expect(mine.map((p) => p.code)).toEqual(['PS-1405-02']);

  // the sidebar's project list is the switcher since the shell redesign: only the one project is offered
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(nav.getByRole('button', { name: /PS-1405-02/ })).toHaveCount(1);
  await expect(page.getByText('PS-1405-01')).toHaveCount(0);
  // the company's project list shows it alone
  await nav.getByRole('button', { name: 'Projects', exact: true }).click();
  // the list is a table on a desktop screen (cards only on a phone): the project's own row, and no other row
  await expect(page.getByRole('main').getByRole('row', { name: /PS-1405-02/ })).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByRole('main').getByRole('rowgroup').last().getByRole('row')).toHaveCount(1);
  await expect(page.getByText('PS-1405-01')).toHaveCount(0);
  await nav.getByRole('button', { name: /PS-1405-02/ }).click();
  await expect(page).toHaveURL(/#\/p\/[0-9a-f-]{36}/);
  await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);

  const other = '00000000-0000-7000-8000-000000000000';
  await page.goto(`/app/#/p/${other}`);
  await expect(page.getByText('This project does not exist, or it is outside your access.')).toBeVisible({ timeout: 15_000 });
  expect((await page.request.get(`/api/v1/company-core/projects/${other}`)).status()).toBe(404);
  expect((await page.request.get('/api/v1/company-core/members')).status()).toBe(403);
  await page.context().close();
});

test('the engineer of two projects sees exactly those two', async ({ browser }) => {
  const page = await signedIn(browser, 'demo.engineer@example.invalid');
  expect((await projects(page)).map((p) => p.code).sort()).toEqual(['PS-1405-01', 'PS-1405-02']);
  await page.context().close();
});

test('a read-only auditor of the whole company sees every project but no member administration', async ({ browser }) => {
  const page = await signedIn(browser, 'demo.viewer@example.invalid');
  expect((await projects(page)).length).toBeGreaterThanOrEqual(5);
  expect((await page.request.get('/api/v1/company-core/members')).status()).toBe(403);
  await expect(page.getByRole('button', { name: 'Members' })).toHaveCount(0);
  await page.context().close();
});
