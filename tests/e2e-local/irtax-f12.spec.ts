import { expect, test } from '@playwright/test';

/* F-12 (ADR-098): Iran's tax and statutory pages against tools/dev/web-mock.mjs (mock-irtax-scenario.mjs runs the real
   domain rules): the centre of records (export, receipts, the refused record prepared again, the chain), the purchase
   inbox (scenario E), the VAT return (scenario D), the quarterly file (scenario C), the statutory books (scenario I),
   the calendar and rules, the party's identifiers checked while typing, and the phone width. */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 3998}`;
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/tax/reset`); });
const go = (page: import('@playwright/test').Page, v: string, lang = 'en') => page.goto(`/?lang=${lang}#/finance?le=le1&v=${v}`);

test('the tax menu holds its five pages, each reached from the finance group', async ({ page }) => {
  await go(page, 'home');
  for (const v of ['tax-center', 'tax-inbox', 'tax-filings', 'legal-books', 'tax-calendar']) {
    await go(page, v);
    await expect(page.locator(`[data-finance-view="${v}"]`)).toBeVisible();
  }
});

test('the five pages at 1440 px in Persian (evidence screenshots)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const v of ['tax-center', 'tax-inbox', 'tax-filings', 'legal-books', 'tax-calendar']) {
    await go(page, v, 'fa');
    await expect(page.locator(`[data-finance-view="${v}"]`)).toBeVisible();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `test-results/irtax-screens/${v}-1440-fa.png`, fullPage: true });
  }
});

test('centre: ready records are exported once (the incomplete one cannot be), the receipts make them accepted; the same receipt again changes nothing', async ({ page }) => {
  await go(page, 'tax-center');
  await expect(page.locator('[data-tax-docs]')).toBeVisible();
  await expect(page.locator('[data-tax-doc="S-101"] [data-compliance="accepted"]')).toContainText('Accepted');
  await expect(page.locator('[data-tax-doc="S-104"] [data-compliance="incomplete"]')).toContainText('Incomplete');
  /* the tax number is shown in groups (UT-04) */
  await expect(page.locator('[data-tax-doc="S-103"] [data-tax-number]')).toHaveText(/^[A-Z0-9]{6} [0-9A-F]{5} [0-9A-F]{10} \d$/);
  await page.getByRole('radio', { name: 'Ready', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Choose S-103' }).check();
  await page.getByRole('checkbox', { name: 'Choose SC-1' }).check();
  await expect(page.locator('[data-bulk-bar]')).toContainText('2 chosen');
  const dl = page.waitForEvent('download');
  await page.locator('[data-export]').click();
  expect((await dl).suggestedFilename()).toMatch(/^moadian-.*\.(xlsx|json)$/);
  await page.getByRole('radio', { name: 'Sent, awaiting receipt' }).click();
  await expect(page.locator('[data-tax-doc]')).toHaveCount(2);
  await expect(page.locator('[data-batch="sent"]')).toHaveCount(1);
  /* the receipts, pasted from the system's answer */
  const tn = (await page.locator('[data-tax-doc="S-103"] [data-tax-number]').innerText()).replace(/ /g, '');
  await page.locator('[data-import-receipts]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Rows' }).fill(`${tn}\taccepted\tREF-103\t`);
  await dlg.getByRole('button', { name: 'Import 1' }).click();
  await expect(page.getByText('Recorded 1, same again 0')).toBeVisible();
  await page.getByRole('radio', { name: 'Accepted', exact: true }).click();
  await expect(page.locator('[data-tax-doc="S-103"]')).toBeVisible();
  await page.locator('[data-import-receipts]').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Rows' }).fill(`${tn}\taccepted\tREF-103\t`);
  await page.getByRole('dialog').getByRole('button', { name: 'Import 1' }).click();
  await expect(page.getByText('Recorded 0, same again 1')).toBeVisible();
});

test('centre: a rejected record says why in plain words, leads to the party, and is prepared again; the chain shows original and correction', async ({ page }) => {
  await go(page, 'tax-center');
  await page.locator('[data-tax-doc="S-102"] [data-open-doc]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-rejection="buyer-postal-code"]')).toContainText('postal code');
  await expect(dlg.getByRole('button', { name: 'Correct the party' })).toBeVisible();
  await dlg.locator('[data-recheck]').click();
  await expect(dlg.locator('[data-tax-doc-detail="ready"]')).toBeVisible();
  await dlg.getByRole('button', { name: 'Close' }).first().click();
  /* UT-06: the chain of scenario B, each node opens its record */
  await page.locator('[data-tax-doc="SC-1"] [data-open-doc]').click();
  const chain = page.getByRole('dialog').locator('[data-doc-chain] [data-chain-node]');
  await expect(chain).toHaveCount(2);
  await expect(chain.nth(0)).toContainText('Original');
  await expect(chain.nth(1)).toContainText('Correction');
  await expect(chain.nth(1)).toContainText('-220');
  await chain.nth(0).click();
  await expect(page.getByRole('dialog').locator('[data-tax-doc-detail="accepted"]')).toBeVisible();
});

test('inbox (scenario E): three groups; "accept all exact pairs" accepts only the one; refusing asks a reason; the deadline near is shown', async ({ page }) => {
  await go(page, 'tax-inbox');
  await expect(page.locator('[data-inbox-group="exact"] [data-inbox-row]')).toHaveCount(1);
  await expect(page.locator('[data-inbox-group="amount-differs"] [data-inbox-row]')).toHaveCount(1);
  await expect(page.locator('[data-inbox-group="none"] [data-inbox-row]')).toHaveCount(1);
  await expect(page.locator('[data-inbox-row="TNE3000000000000000003"] [data-reply-due="near"]')).toBeVisible();
  await page.locator('[data-accept-exact]').click();
  await expect(page.locator('[data-inbox-row="TND1000000000000000001"]')).toContainText('Accepted');
  await expect(page.locator('[data-inbox-row="TNE3000000000000000003"]')).not.toContainText('Accepted');
  await page.locator('[data-inbox-row="TNE3000000000000000003"] [data-decide="reject"]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('textbox', { name: 'Reason' })).toHaveValue('The amount differs from our invoice');
  await dlg.getByRole('textbox', { name: 'Reason' }).fill('');
  await expect(dlg.getByRole('button', { name: 'Refuse' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Reason' }).fill('Amount 10 more than our invoice');
  await dlg.getByRole('button', { name: 'Refuse' }).click();
  await expect(page.locator('[data-inbox-row="TNE3000000000000000003"]')).toContainText('Refused');
  await expect(page.locator('[data-only-books]')).toContainText('P-2');
});

test('VAT return (scenario D): payable 130 and 50 not yet deductible, the waterfall drawn by the charts layer; adjusted with a reason; made final', async ({ page }) => {
  await go(page, 'tax-filings');
  await expect(page.locator('[data-vat-return="draft"] [data-payable]')).toHaveText('130');
  await expect(page.locator('[data-input-gap="50"]')).toBeVisible();
  await expect(page.locator('[data-waiting]')).toContainText('P-2');
  await expect(page.getByRole('img', { name: 'From output VAT to the amount payable' })).toBeVisible();
  await page.locator('[data-adjust="carried"]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Figure' }).fill('0');
  await expect(dlg.getByRole('button', { name: 'Adjust' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Reason' }).fill('No credit carried after all');
  await dlg.getByRole('button', { name: 'Adjust' }).click();
  await expect(page.locator('[data-payable]')).toHaveText('150');
  await page.locator('[data-finalize]').click();
  await expect(page.locator('[data-vat-return="final"]')).toBeVisible();
  const dl = page.waitForEvent('download');
  await page.locator('[data-export-xlsx]').click();
  expect((await dl).suggestedFilename()).toMatch(/^vat-.*-final\.xlsx$/);
});

test('quarterly file (scenario C): 100 registered, 40 reportable, 60 unresolved, the one reportable row in the file; the year end proposes 50 of legal reserve', async ({ page }) => {
  await go(page, 'tax-filings');
  await page.getByRole('combobox', { name: 'Year' }).selectOption('1405');
  await page.getByRole('combobox', { name: 'Quarter' }).selectOption('2');
  await page.getByRole('radio', { name: 'Quarterly file' }).click();
  await expect(page.locator('[data-ttms-class="registered"] [data-value]')).toHaveText('100');
  await expect(page.locator('[data-ttms-class="reportable"] [data-value]')).toHaveText('40');
  await expect(page.locator('[data-ttms-class="unresolved"] [data-value]')).toHaveText('60');
  await expect(page.locator('[data-ttms-file] tbody tr')).toHaveCount(1);
  await page.getByRole('radio', { name: 'Year end' }).click();
  await expect(page.locator('[data-reserve-amount]')).toHaveText('50');
  await page.locator('[data-propose="reserve"]').click();
  await expect(page.getByText('A draft voucher is proposed')).toBeVisible();
});

test('statutory books (scenario I): pages bring the total of the page before; the seal code is recorded; the electronic books export says when the seal is missing', async ({ page }) => {
  await go(page, 'legal-books');
  await page.getByRole('combobox', { name: 'Rows per page' }).selectOption('20');
  await expect(page.locator('[data-journal-page]')).toHaveCount(1);
  await expect(page.locator('[data-journal-total]')).toContainText('debit 3,300');
  const dl = page.waitForEvent('download');
  await page.locator('[data-ebooks]').click();
  expect((await dl).suggestedFilename()).toMatch(/^ebooks-.*\.csv$/);
  await expect(page.getByText('The seal tracking code of this year is not recorded.')).toBeVisible();
  await page.locator('[data-seal-year="1405"] [data-seal]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Tracking code' }).fill('SEAL-1405-0001');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-seal-year="1405"]')).toContainText('SEAL-1405-0001');
  await expect(page.locator('[data-exports] [data-export-stale="false"]')).toHaveCount(1);
});

test('calendar: deadlines from the library with their rule, the draft rule marked; the company rates', async ({ page }) => {
  await go(page, 'tax-calendar');
  await expect(page.locator('[data-deadline-rail] [data-deadline]').first()).toBeVisible();
  await expect(page.locator('[data-rule="LR-TAX-12"]')).toContainText('draft');
  await expect(page.locator('[data-rule="LR-TAX-01"]')).toContainText('10%');
  await page.locator('[data-add-rate]').click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('UT-03: the party’s national ID with a wrong check digit gets its message while typing; Persian digits are the same value; the postal code is checked', async ({ page }) => {
  await go(page, 'parties');
  await page.getByRole('button', { name: /New party/ }).click();
  const box = page.locator('[data-party-tax]');
  await box.getByRole('combobox', { name: 'Type' }).selectOption('natural');
  const id = box.getByRole('textbox', { name: 'National ID' });
  await id.fill('0012345678');
  await expect(box.locator('[data-id-field="bad"]')).toContainText('check digit');
  await id.fill('۰۰۱۲۳۴۵۶۷۹');
  await expect(box.locator('[data-id-field="ok"]').first()).toBeVisible();
  await box.getByRole('textbox', { name: 'Postal code' }).fill('123456789');
  await expect(box.locator('[data-id-field="bad"]')).toContainText('ten digits');
});

test('UT-01: the five pages have no horizontal scroll at 390 px, in Persian', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const v of ['tax-center', 'tax-inbox', 'tax-filings', 'legal-books', 'tax-calendar']) {
    await go(page, v, 'fa');
    await expect(page.locator(`[data-finance-view="${v}"]`)).toBeVisible();
    await page.waitForTimeout(300);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, v).toBeLessThanOrEqual(1);
    /* DEF-225: the page hero's buttons wrap inside the screen instead of being cut off */
    for (const b of await page.locator('main header.rounded-2xl button:visible').all()) { const box = (await b.boundingBox())!; expect(box.x, `${v} hero button`).toBeGreaterThanOrEqual(0); expect(box.x + box.width, `${v} hero button`).toBeLessThanOrEqual(391); }
    await page.screenshot({ path: `test-results/irtax-screens/${v}-390-fa.png`, fullPage: true });
  }
});
