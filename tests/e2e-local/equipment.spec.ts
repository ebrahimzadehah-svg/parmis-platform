import { expect, test } from '@playwright/test';

/* Equipment P0 in the browser, against the mock whose rules are the real domain (@pax/domain equipment.ts): a crane
   whose certificate expired is not assigned until the HSE officer records a permission; the excavator is assigned, its
   hours recorded and never twice the same day; its meter never goes back; the preventive service falls due and its work
   order closed resets the plan. */
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eqp/reset')); });

test('an expired certificate blocks the crane until the HSE officer permits it; the manager then assigns it', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/equipment');
  await expect(page.locator('[data-machine="CR-02"] [data-cert="expired"]')).toBeVisible();
  await page.locator('[data-machine="CR-02"] a').click();
  await expect(page.locator('[data-expired-help]')).toBeVisible();
  await expect(page.locator('[data-permit]')).toHaveCount(0);
  await page.locator('[data-assign]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Assign to a project' }).click();
  await expect(dlg.getByText(/certificate of this machine has expired/i)).toBeVisible();
  await dlg.getByRole('button', { name: /Cancel/ }).click();
  /* the HSE officer */
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'hse' } });
  await page.reload();
  await expect(page.locator('[data-assign]')).toHaveCount(0);
  await page.locator('[data-permit]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why may it work?').fill('Inspection booked; operator certified');
  await dlg.getByLabel('Until').fill('2099-01-31');
  await dlg.getByRole('button', { name: 'Safety permission' }).click();
  await expect(page.locator('[data-expired-help]')).toContainText('Inspection booked');
  /* the manager assigns it */
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-assign]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to a project' }).click();
  await expect(page.locator('[data-machine-status="assigned"]')).toBeVisible();
  await expect(page.locator('[data-assignment-permit]')).toContainText('Inspection booked');
});

test('the excavator: assigned, hours once a day, the meter never back, the service due and reset by its work order', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  await expect(page.locator('[data-plan] [data-pm-state="due-soon"]')).toBeVisible();
  await page.locator('[data-assign]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to a project' }).click();
  await expect(page.locator('[data-machine-status="assigned"]')).toBeVisible();
  /* hours */
  await page.locator('[data-record-usage]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Work (h)').fill('8');
  await dlg.getByLabel(/^Idle/).fill('1');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-usage-row]')).toHaveCount(1);
  await page.locator('[data-record-usage]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Work (h)').fill('4');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByText(/already has hours that day/i)).toBeVisible();
  await dlg.getByRole('button', { name: /Cancel/ }).click();
  /* the meter */
  await page.locator('[data-read-meter]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Reading').fill('1230');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByText(/never goes back/i)).toBeVisible();
  await dlg.getByLabel('Reading').fill('1250');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-plan] [data-pm-state="due"]')).toBeVisible();
  /* the preventive work order resets the plan */
  await page.locator('[data-open-wo]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Kind').selectOption('preventive');
  await dlg.getByLabel('What is to be done').fill('Service 250 h');
  await dlg.getByRole('button', { name: 'Work order' }).click();
  await page.locator('[data-close-wo]').click();
  await page.getByRole('dialog').locator('button[type=submit]').click();
  await expect(page.locator('[data-plan] [data-pm-state="ok"]')).toBeVisible();
});

test('in Persian on a phone: the machine card reads right to left and stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa#/equipment/m-ex');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('[data-plans]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});
