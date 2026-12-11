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
  await expect(leaf.locator('[data-cheque-field="amount"]')).toHaveText('۴۰۰٬۰۰۰#');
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
  /* F-9l AU-19: Persian digits typed in the layout are read */
  await start.fill('۱۷۰');
  await expect(dlg.locator('[data-layout-issue]')).toHaveText('Amount is outside the leaf.');
  await start.fill('۱۲۵٫۵');
  await expect(dlg.locator('[data-layout-issue]')).toHaveCount(0);
  /* F-9l AU-12: the date is the book's (Persian calendar) though the screen is in English */
  await expect(leaf.locator('[data-cheque-field="date"]')).toContainText('۱۴۰۵');
  /* printing (F-9l AU-02, AU-11): the print is recorded first; under print media the leaf alone is at the page's top-left corner */
  await page.emulateMedia({ media: 'print' });
  await page.evaluate(() => { (window as unknown as { print: () => void }).print = () => { const c = document.getElementById('pax-cheque'); const r = c?.querySelector('[data-cheque-leaf="print"]')?.getBoundingClientRect(); const dlgShown = [...document.querySelectorAll('[role=dialog]')].some((d) => getComputedStyle(d).display !== 'none' && (d as HTMLElement).offsetParent !== null); document.body.dataset.printed = `${c?.parentElement === document.body}|${Math.round(r?.left ?? -1)},${Math.round(r?.top ?? -1)}|${dlgShown}|${c?.querySelector('style')?.textContent?.match(/size: [^;]+/)?.[0]}|${c?.querySelector('[data-cheque-field="words"]')?.textContent}`; }; });
  const rec = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/cheques/00000000-0000-7000-8000-0000000000q7/printed'));
  await dlg.getByRole('button', { name: 'Print' }).click();
  expect((await rec).postDataJSON()).toEqual({ payee: 'پیمانکار البرز', reason: null });
  await expect(page.locator('body')).toHaveAttribute('data-printed', 'true|0,0|false|size: 180mm 80mm|چهارصد هزار ریال');
  await page.emulateMedia({ media: 'screen' });
});

test('F-9l AU-11: a cheque printed before is reprinted only with a reason; a payee other than its party is flagged; read-only users see no print button', async ({ page }) => {
  await page.route('**/v1/finance/entities/le1/cheques?direction=issued*', async (r) => { const res = await r.fetch(); const j = await res.json(); j.items[0].printCount = 2; await r.fulfill({ response: res, json: j }); });
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.getByRole('radio', { name: 'Issued' }).click();
  await expect(page.locator('[data-cheque-row="001003"] [data-print-count]')).toHaveText('×2');
  await page.locator('[data-cheque-row="001003"] [data-print-cheque]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-printed-before]')).toHaveText('Printed 2 time(s) already.');
  await expect(dlg.getByRole('button', { name: 'Print again' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Pay to' }).fill('Someone else');
  await expect(dlg.locator('[data-payee-differs]')).toBeVisible();
  await dlg.getByRole('textbox', { name: 'Why print again (jammed, spoilt leaf…)' }).fill('jammed');
  await expect(dlg.getByRole('button', { name: 'Print again' })).toBeEnabled();
});

test('F-9l AU-11: without the treasury right there is no print button', async ({ page }) => {
  await page.route('**/v1/finance/entities/le1/cheques?direction=issued*', async (r) => { const res = await r.fetch(); const j = await res.json(); j.can = { write: false }; await r.fulfill({ response: res, json: j }); });
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.getByRole('radio', { name: 'Issued' }).click();
  await expect(page.locator('[data-cheque-row="001003"]')).toBeVisible();
  await expect(page.locator('[data-cheque-row="001003"] [data-print-cheque]')).toHaveCount(0);
});

test('F-9l AU-10: a cash discount is cancelled with its reason', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=invoices');
  await page.locator('[data-discount]').first().click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('[data-cancel-discount]').click();
  await expect(dlg.locator('[data-confirm-cancel]')).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Why cancel' }).fill('granted by mistake');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/invoices/00000000-0000-7000-8000-0000000000i1/discounts/d1/cancel'));
  await dlg.locator('[data-confirm-cancel]').click();
  expect((await req).postDataJSON()).toMatchObject({ reason: 'granted by mistake' });
});
