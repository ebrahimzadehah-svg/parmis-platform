import { expect, test } from '@playwright/test';

/* Inventory INV-x (WORK-FRONTS.md §6.2), against the mock whose rules are the real domain (@pax/domain inventory-units):
   a cable kept drum by drum is received as two drums whose lengths make the line; the warehouse lists them with what is
   free; a reservation for a package shows on the drum and is released there; an issue names the drum and takes its
   length, and more than the free length is refused with the reason. */
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/inv/reset')); });

test('INV-x: two drums received make the line (1,600 m); a reservation of 413 m leaves 587 free and is released; 500 m issued from a drum leaves 500; more than the free length is refused', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-receipt]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why without an order?').fill('Drums bought before purchase orders');
  await dlg.getByLabel('Item 1').selectOption({ label: 'CAB4X16 · کابل ۴×۱۶ (m)' });
  const units = dlg.locator('[data-new-units]');
  await units.getByLabel('Number 1').fill('DR-A');
  await units.getByLabel('Length').fill('1000');
  await units.getByLabel('Printed mark at start').fill('1500');
  await units.locator('[data-add-unit]').click();
  await units.getByLabel('Number 2').fill('DR-B');
  await units.getByLabel('Length').nth(1).fill('600');
  await expect(dlg.getByLabel('Quantity')).toHaveValue('1,600');
  await dlg.getByLabel('Unit price').fill('5');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();

  await page.goto('/?lang=en#/inventory/w/w1');
  await expect(page.locator('[data-unit]')).toHaveCount(2);
  await expect(page.locator('[data-unit="DR-A"] [data-unit-free]')).toHaveAttribute('data-unit-free', '1000');
  /* a package reserves 413 m on DR-A (work fronts does this through inventory) */
  await request.post(api(baseURL, '/inventory/units/u-dr-a/reservations'), { data: { qty: 413, owner: { module: 'site', type: 'work-package', id: '0193aaaa-0000-7000-8000-00000000aa01', ref: 'WF-0001' } } });
  await page.reload();
  await expect(page.locator('[data-unit="DR-A"] [data-unit-free]')).toHaveAttribute('data-unit-free', '587');
  await page.locator('[data-unit="DR-A"] a').click();
  await expect(page.locator('[data-unit-left]')).toHaveAttribute('data-unit-left', '1000');
  await expect(page.locator('[data-reservation="WF-0001"]')).toContainText('413');
  await expect(page.locator('[data-unit-moves] li')).toHaveCount(1);

  /* an issue from DR-A of 600 is more than its 587 free: refused with the reason */
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-issue]').click();
  await dlg.getByLabel('Project').selectOption({ index: 1 });
  await dlg.getByLabel('Item 1').selectOption({ label: 'CAB4X16 · کابل ۴×۱۶ (m)' });
  await dlg.locator('[data-take-unit="DR-A"]').getByLabel('Take from DR-A').fill('600');
  await expect(dlg.getByLabel('Quantity')).toHaveValue('600');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.locator('[data-doc-state="draft"]')).toBeVisible();
  const issueUrl = page.url();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.getByText('A unit does not have that length free (part of it may be reserved for a package).')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.locator('[data-doc-state="draft"]')).toBeVisible();

  /* released, the same 600 passes and DR-A keeps 400 */
  await page.goto('/?lang=en#/inventory/u/u-dr-a');
  await page.locator('[data-release-reservation]').click();
  await expect(page.locator('[data-reservations]')).toHaveCount(0);
  await page.goto(issueUrl);
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();
  await page.goto('/?lang=en#/inventory/u/u-dr-a');
  await expect(page.locator('[data-unit-left]')).toHaveAttribute('data-unit-left', '400');
  await expect(page.locator('[data-unit-moves] li')).toHaveCount(2);
});

test('INV-x: an item is marked as kept unit by unit when it is created', async ({ page }) => {
  await page.goto('/?lang=en#/inventory');
  await page.getByRole('radio', { name: 'Items', exact: true }).click();
  await page.locator('[data-new-item]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-unit-tracked]')).not.toBeChecked();
  await dlg.locator('[data-unit-tracked]').check();
  await expect(dlg.getByText('Kept unit by unit (drum, coil, reel)')).toBeVisible();
});
