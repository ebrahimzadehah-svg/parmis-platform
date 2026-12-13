import { expect, test } from '@playwright/test';

/* F-11b-0 (ADR-093): a contract line bills from the site. Line A (concrete, "measured quantity") is linked to the foundations
   measured base by base; the certificate's site column shows what the rule bills from approved days and quality acceptance
   (375 m³, 2 bases waiting for acceptance), and one tap takes it as the quantity done (tools/dev/web-mock.mjs). */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
const CA = 'c0000000-0000-7000-8000-0000000000a1';
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: ['contracts'] } }).catch(() => undefined); await request.post(`${MOCK}/v1/__e2e/con-reset`); });
test.afterEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: [] } }).catch(() => undefined); });

test('F-11b-0: the Site tab links line A to its work with a factor; a new factor is sent', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Site' }).click();
  const line = page.locator('[data-site-line="A"]');
  await expect(line).toContainText('measured quantity');
  await expect(line.locator('[data-link-work="A"]')).toHaveValue('wk-conc');
  await expect(line.locator('[data-link-factor="A"]')).toHaveValue('25');
  await expect(line).toContainText('hold point');
  await line.locator('[data-link-factor="A"]').fill('30');
  await page.locator('[data-save-links]').click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-last-links`)).json())).toMatchObject({ links: [{ itemCode: 'A', workItemId: 'wk-conc', factor: '30', componentIds: null }], expectedVersion: 4 });
  /* unlinking leaves the line typed by hand */
  await line.locator('[data-link-work="A"]').selectOption('');
  await page.locator('[data-save-links]').click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-last-links`)).json()).links).toEqual([]);
});

test('F-11b-0: the certificate shows the site column with the places waiting for acceptance; one tap takes it as done', async ({ page }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.locator('[data-next]').click();
  await expect(page.locator('[data-site-col]')).toBeVisible();
  const cell = page.locator('[data-site-qty="A"]');
  await expect(cell).toContainText('375');
  await expect(cell).toContainText('2 waiting for acceptance');
  const done = page.getByLabel('Done to date A');
  await expect(done).toHaveValue('400');
  await cell.locator('[data-use-site="A"]').click();
  await expect(done).toHaveValue('375');
});

test('F-11b: an approved certificate shows its site column frozen at submission (150), never the live one (375)', async ({ page }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.locator('[data-cert="1"]').getByRole('button', { name: 'Open' }).click();
  await expect(page.locator('[data-site-frozen]')).toBeVisible();
  await expect(page.locator('[data-site-qty="A"]')).toContainText('150');
  await expect(page.locator('[data-site-qty="A"]')).not.toContainText('375');
  await expect(page.locator('[data-use-site="A"]')).toHaveCount(0);
});
