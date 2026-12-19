import { expect, test } from '@playwright/test';

/* F-020 (legacy drnat.js, dr.js): the daily report by the unit's nature, against tools/dev/web-mock.mjs. A unit saved
   before the nature parts shows its phase's defaults (piecework, quality forms of the day); the day's inspections come
   from quality, never typed; a subcontractor's work names a line of its signed subcontract with what was reported up to
   yesterday; piecework is sent with the report; the print carries the status columns (today, to date, total, %). */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
test.describe.configure({ timeout: 120_000 });
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/site-reset`).catch(() => undefined); });
const lastPut = async (request: import('@playwright/test').APIRequestContext) => (await (await request.get(`${MOCK}/v1/__mock/site-last-put`)).json());

test('F-020: the day\'s inspections and NCR are read from quality; the unit shows piecework by its phase', async ({ page }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  const q = page.locator('[data-feed="quality"]');
  /* the first page compiles on a cold dev server */
  await expect(q).toBeVisible({ timeout: 60_000 });
  await expect(q.locator('[data-feed-row="A-IR-0012"]')).toContainText('Inspection');
  await expect(q.locator('[data-feed-row="A-IR-0012"]')).toContainText('accepted');
  await expect(q.locator('[data-feed-row="A-NCR-0004"] a')).toHaveAttribute('href', '#/quality/ncr/n4');
  await expect(page.locator('[data-piecework]')).toBeVisible();
  /* letters and purchasing are not parts of a construction unit by default */
  await expect(page.locator('[data-feed="letters"]')).toHaveCount(0);
});

test('F-020: piecework rows are sent with the report (person by name, job, quantity)', async ({ page, request }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  await page.locator('[data-add-piece]').click();
  const row = page.locator('[data-piece="0"]');
  await row.getByRole('combobox').selectOption('__other');
  await row.locator('input').first().fill('Ali Formworker');
  await page.locator('[data-piece-work="0"]').fill('Formwork of row 3 footings');
  await page.locator('[data-piece-qty="0"]').fill('12');
  await page.locator('[data-piece-unit="0"]').fill('m2');
  await expect.poll(async () => (await lastPut(request)).content?.piecework, { timeout: 20_000 }).toEqual([expect.objectContaining({ person: 'Ali Formworker', work: 'Formwork of row 3 footings', quantity: 12, unit: 'm2' })]);
});

test('F-020: a subcontractor\'s work names a line of its signed subcontract and shows what was reported up to yesterday', async ({ page, request }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  await page.getByRole('button', { name: /Add a work row|work row/i }).first().click();
  await page.getByRole('radio', { name: 'Subcontractor' }).first().click();
  await page.locator('[data-sub-contract]').selectOption('sc-1');
  await page.locator('[data-sub-item]').selectOption('B2');
  await expect(page.locator('[data-sub-done]')).toContainText('40 of 100 kg');
  await page.locator('input[type=number][inputmode=decimal]').first().fill('15');
  await expect.poll(async () => (await lastPut(request)).content?.work?.[0], { timeout: 20_000 }).toMatchObject({ kind: 'subcontract', contractId: 'sc-1', contractItem: 'B2', quantity: 15, subcontractor: 'پیمانکار آرماتور' });
});

test('F-020: the print carries today, to date, total and percent for a work of the list', async ({ page }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  await page.locator('[data-today-act="A-120"]').click();
  await page.locator('input[type=number][inputmode=decimal]').first().fill('10');
  const row = page.locator('[data-print-row="W-01"]');
  /* approved before the day 150 + today 10 = 160 of 500 = 32 % */
  await expect(row).toContainText('160');
  await expect(row).toContainText('500');
  await expect(page.locator('[data-print-pct="W-01"]')).toHaveText('32٪');
});

test('F-020 fa: the nature parts read in Persian', async ({ page }) => {
  await page.goto('/?lang=fa#/dr/dr-1');
  await expect(page.getByText('بازرسی‌ها و فرم‌های کیفیت این روز')).toBeVisible();
  await expect(page.getByText('کار کنترات', { exact: true })).toBeVisible();
  await page.screenshot({ path: 'test-results/e2e-local/site-f020-fa.png', fullPage: true });
});
