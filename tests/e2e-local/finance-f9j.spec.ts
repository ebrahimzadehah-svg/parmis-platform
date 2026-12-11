import { expect, test } from '@playwright/test';

/* F-9j: the cash discount on an invoice (TR-07) and the printed cheque (TR-14). Against tools/dev/web-mock.mjs. */

test('TR-07: the terms suggest the discount when paid in time; never more than is open; sent with its account', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=invoices');
  await page.locator('[data-discount]').first().click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-open]')).toHaveText('Open: 26,350,000');
  await expect(dlg.locator('[data-discounts]')).toContainText('3,000,000');
  await dlg.getByRole('textbox', { name: 'Discount (%)' }).fill('2');
  await dlg.getByLabel('Date', { exact: true }).fill('2026-05-30');
  await expect(dlg.locator('[data-suggested]')).toHaveText('By the terms: 527,000');
  await dlg.getByLabel('Date', { exact: true }).fill('2026-06-05');
  await expect(dlg.locator('[data-suggested]')).toHaveText('Paid after the terms: no discount suggested.');
  await dlg.getByRole('textbox', { name: 'Discount amount' }).fill('30000000');
  await expect(dlg.locator('[data-over]')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Cash discount' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Discount amount' }).fill('');
  await dlg.getByLabel('Date', { exact: true }).fill('2026-05-30');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/invoices/00000000-0000-7000-8000-0000000000i1/discount'));
  await dlg.getByRole('button', { name: 'Cash discount' }).click();
  expect((await req).postDataJSON()).toEqual({ date: '2026-05-30', amount: '527000', account: '621104', note: null, expectedVersion: 2 });
});

test('TR-14: an issued cheque prints on its leaf with the amount in Persian words; the layout is checked and saved; the print sizes the page to the leaf', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.getByRole('radio', { name: 'Issued' }).click();
  await page.locator('[data-cheque-row="001003"] [data-print-cheque]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-words]')).toHaveText('چهارصد هزار ریال');
  const leaf = dlg.locator('[data-cheque-leaf="screen"]');
  await expect(leaf.locator('[data-cheque-field="payee"]')).toHaveText('پیمانکار البرز');
  await expect(leaf.locator('[data-cheque-field="amount"]')).toHaveText('400,000#');
  await expect(leaf.locator('[data-cheque-field="sayad"]')).toHaveText('1234123412341234');
  /* the layout: a field pushed off the leaf cannot be saved */
  await dlg.locator('[data-layout] summary').click();
  const start = dlg.getByRole('textbox', { name: 'Amount From left (mm)' });
  await start.fill('170');
  await expect(dlg.locator('[data-layout-issue]')).toHaveText('Amount is outside the leaf.');
  await expect(dlg.locator('[data-save-layout]')).toBeDisabled();
  await expect(dlg.getByRole('button', { name: 'Print' })).toBeDisabled();
  await start.fill('130');
  const req = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/treasury/00000000-0000-7000-8000-0000000000b1/cheque-layout'));
  await dlg.locator('[data-save-layout]').click();
  const body = (await req).postDataJSON() as { layout: { width: number; fields: { amount: { start: number } } } };
  expect(body.layout.width).toBe(180); expect(body.layout.fields.amount.start).toBe(130);
  /* printing: the page is the leaf's size, the leaf alone is shown */
  await page.evaluate(() => { (window as unknown as { print: () => void }).print = () => { const c = document.getElementById('pax-cheque'); document.body.dataset.printed = `${c?.querySelector('style')?.textContent?.match(/size: [^;]+/)?.[0]}|${c?.querySelector('[data-cheque-field="words"]')?.textContent}`; }; });
  await dlg.getByRole('button', { name: 'Print' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'size: 180mm 80mm|چهارصد هزار ریال');
});
