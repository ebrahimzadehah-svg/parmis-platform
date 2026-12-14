import { expect, test, type Page } from '@playwright/test';

/* Inventory P0 (docs/research/rnd/INVENTORY-PURCHASING.md), against the mock whose rules are the real domain
   (@pax/domain inventory.ts): the main lifecycle in the browser. An item is added; receipts of 100 × 10 and 100 × 14
   average 12; 50 issued to a project cost 600; the stock card keeps the running balance; an issue beyond the stock is
   refused with the reason; the inventory manager reverses a document, a storekeeper is not offered it. */

const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/inv/reset')); });

async function receive(page: Page, qty: string, price: string) {
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-receipt]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why without an order?').fill('Bought before purchase orders');
  await dlg.getByLabel('Item 1').selectOption({ label: 'CEM · سیمان تیپ ۲ (کیسه)' });
  await dlg.getByLabel('Quantity').fill(qty);
  await dlg.getByLabel('Unit price').fill(price);
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.locator('[data-doc-state="draft"]')).toBeVisible();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();
}

test('warehouses and items: a new item is added and found', async ({ page }) => {
  await page.goto('/?lang=en#/inventory');
  await expect(page.locator('[data-warehouse="WH1"]')).toBeVisible();
  await page.getByRole('radio', { name: 'Items', exact: true }).click();
  await page.locator('[data-new-item]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Code').fill('pipe4');
  await dlg.getByLabel('Name', { exact: true }).fill('Steel pipe 4"');
  await dlg.getByLabel('Unit', { exact: true }).fill('m');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await expect(page.locator('[data-item="PIPE4"]')).toBeVisible();
  await page.getByLabel('Search items').fill('PIPE');
  await expect(page.locator('[data-item]')).toHaveCount(1);
});

test('receipts average 12; 50 issued to the project cost 600; the card keeps the balance; beyond the stock is refused', async ({ page }) => {
  await receive(page, '100', '10');
  await expect(page.locator('[data-voucher-link]')).toBeVisible();
  await receive(page, '100', '14');
  await page.goto('/?lang=en#/inventory/w/w1');
  const row = page.locator('[data-stock-row="CEM"]');
  await expect(row).toContainText('200');
  await expect(row).toContainText('12');
  await expect(row).toContainText('2,400');
  /* issue 50 to the project */
  await page.locator('[data-new-issue]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Project').selectOption({ label: 'A · برج مسکونی الف' });
  await dlg.getByLabel('Item 1').selectOption({ label: 'CEM · سیمان تیپ ۲ (کیسه)' });
  await dlg.getByLabel('Quantity').fill('50');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await expect(page.locator('[data-line="CEM"]')).toContainText('valued when posted');
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-line="CEM"]')).toContainText('600');
  /* the card */
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-stock-row="CEM"] a').click();
  await expect(page.locator('[data-move]')).toHaveCount(3);
  await expect(page.locator('[data-move="issue"]')).toContainText('150');
  await expect(page.locator('[data-move="issue"]')).toContainText('1,800');
  /* beyond the stock: refused, the draft stays */
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-issue]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Project').selectOption({ label: 'A · برج مسکونی الف' });
  await dlg.getByLabel('Item 1').selectOption({ label: 'CEM · سیمان تیپ ۲ (کیسه)' });
  await dlg.getByLabel('Quantity').fill('151');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await page.locator('[data-post]').click();
  const confirm = page.getByRole('dialog');
  await confirm.getByRole('button', { name: 'Post' }).click();
  await expect(confirm.getByText('Not enough stock for this document').first()).toBeVisible();
  await confirm.getByRole('button', { name: /Cancel|Close/ }).first().click();
  await expect(page.locator('[data-doc-state="draft"]')).toBeVisible();
});

test('the inventory manager reverses a posted document at the same values; a storekeeper is not offered it', async ({ page, request, baseURL }) => {
  await receive(page, '100', '10');
  const url = page.url();
  await page.locator('[data-reverse]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why is it reversed?').fill('Received twice by mistake');
  await dlg.getByRole('button', { name: 'Reverse' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();
  await expect(page.getByText('Reversal').first()).toBeVisible();
  await page.goto('/?lang=en#/inventory/w/w1');
  await expect(page.locator('[data-stock-row="CEM"]')).toHaveCount(0);
  await expect(page.locator('[data-documents]')).toContainText('Reversed');
  /* a storekeeper: no reverse, no new warehouse, and his own receipt without an order is posted by someone else (INV-10) */
  await receive(page, '10', '10');
  const posted = page.url();
  await request.post(api(baseURL, '/__e2e/inv/role'), { data: { role: 'keeper' } });
  await page.goto(posted);
  await page.reload();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();
  await expect(page.locator('[data-reverse]')).toHaveCount(0);
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-receipt]').click();
  const r = page.getByRole('dialog');
  await r.getByLabel('Why without an order?').fill('Local purchase');
  await r.getByLabel('Item 1').selectOption({ label: 'CEM · سیمان تیپ ۲ (کیسه)' });
  await r.getByLabel('Quantity').fill('5');
  await r.getByLabel('Unit price').fill('10');
  await r.getByRole('button', { name: 'Save as draft' }).click();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.getByRole('dialog').getByText(/someone other than|not allowed|permission/i).first()).toBeVisible();
  await page.goto('/?lang=en#/inventory');
  await expect(page.locator('[data-new-warehouse]')).toHaveCount(0);
  void url;
});

test('in Persian on a phone: the stock and the document read right to left and stay on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await receive(page, '100', '10');
  await page.goto('/?lang=fa#/inventory/w/w1');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('[data-stock-row="CEM"]')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  for (const sel of ['[data-new-receipt]', '[data-new-issue]']) {
    const box = await page.locator(sel).boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBeTruthy();
  }
});

/* INV-04 (internal audit): a storekeeper, who may not set up warehouses, still chooses the project an issue goes to */
test('a storekeeper issues to a project from the central warehouse', async ({ page, request, baseURL }) => {
  await receive(page, '100', '10');
  await request.post(api(baseURL, '/__e2e/inv/role'), { data: { role: 'keeper' } });
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-issue]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Project').selectOption({ label: 'A · برج مسکونی الف' });
  await dlg.getByLabel('Item 1').selectOption({ label: 'CEM · سیمان تیپ ۲ (کیسه)' });
  await dlg.getByLabel('Quantity').fill('10');
  await expect(dlg.getByRole('button', { name: 'Save as draft' })).toBeEnabled();
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();
});

/* INV-05 (internal audit): a return to the supplier starts from its receipt, leaves at that receipt's price, and never beyond it */
test('a return to the supplier from its receipt, at its price, capped at what was received', async ({ page }) => {
  await receive(page, '10', '100');
  await receive(page, '10', '200');
  await page.locator('[data-return-supplier]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Quantity CEM').fill('11');
  await expect(dlg.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
  await dlg.getByLabel('Quantity CEM').fill('10');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();
  await expect(page.locator('[data-line="CEM"]')).toContainText('2,000');
  await page.goto('/?lang=en#/inventory/w/w1');
  await expect(page.locator('[data-stock-row="CEM"]')).toContainText('1,000');
});

/* procurement P0: a receipt against an approved order, at the order's price, never beyond what is left (DEF-150 at the API) */
test('a receipt against a purchase order takes its price and never more than is left', async ({ page }) => {
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-receipt]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Against a purchase order').selectOption({ label: 'PO-00001 · سیمان تهران' });
  await expect(dlg.getByLabel('Why without an order?')).toHaveCount(0);
  await expect(dlg.locator('[data-order-lines]')).toContainText('50');
  await dlg.getByLabel('Quantity سیمان تیپ ۲').fill('51');
  await expect(dlg.getByRole('button', { name: 'Save as draft' })).toBeDisabled();
  await dlg.getByLabel('Quantity سیمان تیپ ۲').fill('30');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();
  await expect(page.locator('[data-line="CEM"]')).toContainText('600');
  /* 20 left on the order now */
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-receipt]').click();
  await page.getByRole('dialog').getByLabel('Against a purchase order').selectOption({ label: 'PO-00001 · سیمان تهران' });
  await expect(page.getByRole('dialog').locator('[data-order-lines]')).toContainText('20');
});
