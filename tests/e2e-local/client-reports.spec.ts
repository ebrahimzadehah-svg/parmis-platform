import { expect, test } from '@playwright/test';

/* F-013/F-028/F-111/F-080: the client reports of project A (tools/dev/mock-client-reports-scenario.mjs, real domain
   rules): the site page opens them; the weekly report's eight parts; the month's sections; the photo album by activity
   with its filter; the HSE report with its three signatures. Every tab and button is used. */
const P1 = '0193aaaa-0000-7000-8000-000000000101';
test.describe.configure({ timeout: 120_000 });

test('F-111: the weekly report of the week of 12 December: summary, finished, started, late, next, milestones, site, follow-ups', async ({ page }) => {
  await page.goto(`/?lang=en#/client-reports/${P1}`);
  await expect(page.getByRole('heading', { name: 'Client reports' })).toBeVisible({ timeout: 60_000 });
  await page.locator('[data-prev-week]').click();
  await expect(page.locator('[data-week-range]')).toContainText('12');
  const sum = page.locator('[data-week-summary]');
  await expect(sum).toContainText('28.5');
  await expect(sum).toContainText('34');
  await expect(sum).toContainText('-5.5');
  await expect(sum).toContainText('2.5');
  await expect(page.locator('[data-acts="finished"] [data-act="2.1"]')).toBeVisible();
  await expect(page.locator('[data-acts="started"] [data-act="2.2"]')).toBeVisible();
  await expect(page.locator('[data-acts="late"] [data-act="2.3"]')).toContainText('+9');
  await expect(page.locator('[data-acts="next"] [data-act="3.1"]')).toBeVisible();
  await expect(page.locator('[data-acts="milestones"] [data-act="M2"]')).toBeVisible();
  await expect(page.locator('[data-site-facts]')).toContainText('248');
  await expect(page.locator('[data-follow]')).toContainText('3 letters');
  await expect(page.locator('[data-print-week]')).toBeEnabled();
});

test('F-013: the month\'s sections: manpower by day, stoppages, HSE, engineering, materials summed, photos', async ({ page }) => {
  await page.goto(`/?lang=en#/client-reports/${P1}`);
  await page.getByRole('radio', { name: 'Monthly sections' }).click();
  await expect(page.locator('[data-manpower]')).toContainText('14', { timeout: 60_000 });
  await expect(page.locator('[data-stop="A-STP-007"]')).toContainText('5');
  await expect(page.locator('[data-month-hse]')).toContainText('1 near misses');
  await expect(page.locator('[data-month-eng]')).toContainText('6 revisions issued');
  await expect(page.locator('[data-month-deliveries]')).toContainText('12.5');
  await expect(page.locator('[data-month-receipts]')).toContainText('GRN-0012');
  await expect(page.locator('[data-month-progress]')).toContainText('28.5');
  /* another month has none of December's reports */
  await page.locator('[data-prev-month]').click();
  await expect(page.locator('[data-month-range]')).not.toContainText('Dec');
  await expect(page.locator('[data-month-stoppages]')).toHaveCount(0);
});

test('F-028: the photo album groups photos by activity, general last, and filters to one activity', async ({ page }) => {
  await page.goto(`/?lang=en#/client-reports/${P1}`);
  await page.getByRole('radio', { name: 'Photo album' }).click();
  await expect(page.locator('[data-album-group="2.1"] img')).toHaveCount(2, { timeout: 60_000 });
  await expect(page.locator('[data-album-group="2.2"] img')).toHaveCount(1);
  await expect(page.locator('[data-album-group="general"] img')).toHaveCount(1);
  await page.locator('[data-album-filter]').selectOption('a2');
  await expect(page.locator('[data-album-group="2.1"]')).toHaveCount(0);
  await expect(page.locator('[data-album-group="2.2"] img')).toHaveAttribute('src', '/api/v1/site/reports/dr-10/photos/ph-3');
});

test('F-080: the monthly HSE report reads the incident register for the project and carries three signatures', async ({ page }) => {
  await page.goto(`/?lang=en#/client-reports/${P1}`);
  await page.getByRole('radio', { name: 'HSE report' }).click();
  const r = page.locator('[data-hse-report]');
  await expect(r.locator('[data-hse-hours]')).toContainText('61,200', { timeout: 60_000 });
  await expect(r.locator('[data-hse-lti]')).toHaveText('1');
  await expect(r.locator('[data-hse-rates]')).toContainText('6.54');
  for (const s of ['HSE officer', 'Site manager', 'Project manager']) await expect(r).toContainText(s);
});

test('F-111 fa: the weekly report reads in Persian and the site page opens it', async ({ page }) => {
  await page.goto(`/?lang=fa#/client-reports/${P1}`);
  await expect(page.getByRole('heading', { name: 'گزارش‌های کارفرما' })).toBeVisible({ timeout: 60_000 });
  await expect(page.getByText('۱. خلاصه')).toBeVisible();
  await page.screenshot({ path: 'test-results/e2e-local/client-reports-fa.png', fullPage: true });
});
