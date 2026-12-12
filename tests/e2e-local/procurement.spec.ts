import { expect, test } from '@playwright/test';

/* Procurement P0 in the browser, against the mock (the server's rules are proved by the selftest): a requisition asked
   and approved by someone else; an order made from it, submitted, approved on the route (never by who prepared it),
   locked; a revision kept and approved again. */
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/prc/reset')); await request.post(api(baseURL, '/__e2e/inv/reset')); });

test('a requisition is asked, approved by another, and an order made from it goes through approval and is locked', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/procurement');
  await page.locator('[data-new-requisition]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Item 1').selectOption({ label: 'CEM · سیمان تیپ ۲' });
  await expect(dlg.getByLabel('Unit 1')).toHaveValue('کیسه');
  await dlg.getByLabel('Quantity 1').fill('50');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.locator('[data-req-state="draft"]')).toBeVisible();
  await page.locator('[data-submit-req]').click();
  await expect(page.locator('[data-req-state="submitted"]')).toBeVisible();
  /* who asked does not decide */
  await expect(page.locator('[data-approve-req]')).toHaveCount(0);
  await request.post(api(baseURL, '/__e2e/prc/as'), { data: { user: 'u-manager' } });
  await page.reload();
  await page.locator('[data-approve-req]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(page.locator('[data-req-state="approved"]')).toBeVisible();
  /* the buyer orders from it */
  await request.post(api(baseURL, '/__e2e/prc/as'), { data: { user: 'u-buyer' } });
  await page.reload();
  await page.locator('[data-order-from-req]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Supplier code').fill('SUP-1');
  await dlg.getByLabel(/^Supplier\s*\(/).fill('Cement Co');
  await dlg.getByLabel('Unit price 1').fill('20');
  await expect(dlg.locator('[data-order-total]')).toContainText('1,000');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.locator('[data-order-state="draft"]')).toBeVisible();
  await page.locator('[data-submit-order]').click();
  await expect(page.locator('[data-order-state="in-approval"]')).toBeVisible();
  await expect(page.locator('[data-in-approval]')).toBeVisible();
  const id = page.url().split('/o/')[1]!;
  /* the buyer cannot decide it on the route; the procurement manager does */
  expect((await request.post(api(baseURL, `/__e2e/prc/route/${id}`), { data: { approve: true, by: 'u-buyer' } })).status()).toBe(403);
  await request.post(api(baseURL, `/__e2e/prc/route/${id}`), { data: { approve: true, by: 'u-manager' } });
  await page.reload();
  await expect(page.locator('[data-order-state="approved"]')).toBeVisible();
  await expect(page.locator('[data-locked]')).toBeVisible();
  await expect(page.locator('[data-edit-order]')).toHaveCount(0);
  /* a revision: the approved one kept, edited, submitted again */
  await page.locator('[data-revise-order]').click();
  await page.getByRole('dialog').getByLabel('Why does the order change?').fill('Supplier can deliver only 40');
  await page.getByRole('dialog').getByRole('button', { name: 'Revise' }).click();
  await expect(page.locator('[data-order-state="draft"]')).toBeVisible();
  await expect(page.locator('[data-revisions]')).toContainText('rev 0');
  await page.locator('[data-edit-order]').click();
  await page.getByRole('dialog').getByLabel('Quantity 1').fill('40');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-order-line]')).toContainText('40');
  await page.locator('[data-submit-order]').click();
  await expect(page.locator('[data-order-state="in-approval"]')).toBeVisible();
});

test('in Persian on a phone: the order page reads right to left and stays on screen', async ({ page, request, baseURL }) => {
  const o = await (await request.post(api(baseURL, '/procurement/orders'), { data: { legalEntityId: '0193aaaa-0000-7000-8000-0000000000e1', supplierCode: 'SUP-1', supplierName: 'سیمان تهران', currency: 'IRR', lines: [{ description: 'سیمان تیپ ۲', unit: 'کیسه', qty: 50, unitPrice: 1200000 }] } })).json();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?lang=fa#/procurement/o/${o.id}`);
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('[data-order-state="draft"]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
  const box = await page.locator('[data-submit-order]').boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBeTruthy();
});

/* PRC-07 (internal audit): a second order to the same supplier warns of the first (split under a threshold) */
test('a second order to the same supplier shows the first one', async ({ page, request, baseURL }) => {
  const o = await (await request.post(api(baseURL, '/procurement/orders'), { data: { legalEntityId: '0193aaaa-0000-7000-8000-0000000000e1', supplierCode: 'SUP-1', supplierName: 'سیمان تهران', currency: 'IRR', lines: [{ description: 'Cement', unit: 'bag', qty: 10, unitPrice: 20 }] } })).json();
  await page.goto(`/?lang=en#/procurement/o/${o.id}`);
  await expect(page.locator('[data-split-warning]')).toContainText('PO-00001');
  const other = await (await request.post(api(baseURL, '/procurement/orders'), { data: { legalEntityId: '0193aaaa-0000-7000-8000-0000000000e1', supplierCode: 'SUP-9', currency: 'IRR', lines: [{ description: 'Sand', unit: 'm3', qty: 1, unitPrice: 5 }] } })).json();
  await page.goto(`/?lang=en#/procurement/o/${other.id}`);
  await expect(page.locator('[data-order-state="draft"]')).toBeVisible();
  await expect(page.locator('[data-split-warning]')).toHaveCount(0);
});
