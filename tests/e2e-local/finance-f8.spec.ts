import { expect, test } from '@playwright/test';

/* F-8, the professional general ledger (SEPIDAR_PARITY_MATRIX). */

test('GL-28: a rial amount is read back in toman, and the total in words in Persian', async ({ page }) => {
  await page.goto('/?lang=en#/finance/voucher/new?le=le1');
  const debit = page.getByRole('textbox', { name: 'Debit' }).first();
  await debit.fill('1200000');
  await expect(page.locator('[data-rial-hint]').first()).toContainText('120,000 toman');
  /* Persian: the total in words, so a toman typed for rials (ten times too small) is seen at once */
  await page.goto('/?lang=fa#/finance/voucher/new?le=le1');
  await page.getByRole('textbox', { name: 'بدهکار' }).first().fill('1200000');
  await expect(page.locator('tfoot [data-rial-hint]').first()).toContainText('یک میلیون و دویست هزار ریال');
  /* a euro book shows nothing of the kind */
  await page.goto('/?lang=en#/finance/voucher/new?le=le2');
  await page.getByRole('textbox', { name: 'Debit' }).first().fill('1200');
  await expect(page.locator('[data-rial-hint]')).toHaveCount(0);
});

test('GL-22: the trial balance in eight columns: opening, the period, their total and the closing balance, totals included', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=trial');
  await page.getByRole('radio', { name: '8 columns' }).click();
  const table = page.locator('[data-trial-cols="8"]');
  await expect(table.locator('thead th')).toHaveText(['Account', 'Opening debit', 'Opening credit', 'Period debit', 'Period credit', 'Total turnover debit', 'Total turnover credit', 'Closing debit', 'Closing credit']);
  /* the bank account: 2,000,000,000 at the start and 5,000,000,000 in the period make 7,000,000,000 */
  const bank = table.locator('tr', { has: page.locator('[data-trial-account="111001"]') });
  await expect(bank.locator('[data-turnover="debit"]')).toHaveText('7,000,000,000');
  await expect(bank.locator('[data-turnover="credit"]')).toHaveText('—');
  await expect(table.locator('tfoot [data-turnover="debit"]')).toHaveText('7,000,000,000');
  await expect(table.locator('tfoot [data-turnover="credit"]')).toHaveText('7,000,000,000');
  /* four columns leave out the opening balance and the turnover */
  await page.getByRole('radio', { name: '4 columns' }).click();
  await expect(page.locator('[data-trial-cols="4"] thead th')).toHaveCount(5);
  /* every level opens its ledger: a group row too */
  await page.getByRole('radio', { name: '8 columns' }).click();
  await page.locator('[data-trial-account="11"]').click();
  await expect(page).toHaveURL(/v=ledger&account=11&/);
});

test('GL-12: a voucher files its supporting documents; a posted voucher keeps them and only takes a late one', async ({ page }) => {
  await page.goto('/?lang=en#/finance/voucher/v2');
  const box = page.locator('[data-voucher-files]');
  await expect(box).toContainText('فاکتور-۱۱۸.pdf');
  await expect(box.getByRole('link', { name: 'فاکتور-۱۱۸.pdf' })).toHaveAttribute('href', /\/finance\/vouchers\/v2\/files\/0190a000-0000-7000-8000-0000000000f1$/);
  /* not posted: the file can be removed, and the change is filed at once */
  const removed = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/finance/vouchers/v2/files'));
  await box.getByRole('button', { name: 'Remove فاکتور-۱۱۸.pdf' }).click();
  expect((await removed).postDataJSON()).toEqual({ fileIds: [] });
  /* posted: no remove button, but a late document can be added */
  await page.goto('/?lang=en#/finance/voucher/v1');
  const kept = page.locator('[data-voucher-files]');
  await expect(kept).toContainText('its attachments stay');
  await expect(kept.getByRole('button', { name: /^Remove/ })).toHaveCount(0);
  const added = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/finance/vouchers/v1/files'));
  await kept.locator('input[type=file]').setInputFiles({ name: 'receipt.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n') });
  expect((await added).postDataJSON()).toEqual({ fileIds: ['0190a000-0000-7000-8000-0000000000f2', '0190a000-0000-7000-8000-0000000000f9'] });
});

test('GL-10 and GL-09: a voucher is copied into a new one dated today; the descriptions written most are offered', async ({ page }) => {
  await page.goto('/?lang=en#/finance/voucher/v1');
  await page.getByRole('button', { name: 'Copy voucher' }).click();
  await expect(page).toHaveURL(/voucher\/new\?le=le1&copy=v1/);
  await expect(page.locator('[data-copied-from]')).toContainText('Copy of Voucher 1');
  await expect(page.getByRole('combobox', { name: 'Account' }).first()).toHaveValue('111001');
  await expect(page.getByRole('textbox', { name: 'Debit' }).first()).toHaveValue('5000000000');
  await expect(page.getByRole('combobox', { name: /^Description/ })).toHaveValue('افزایش سرمایه');
  await expect(page.getByLabel('Date')).toHaveValue(new Date().toISOString().slice(0, 10));
  /* saving makes a new voucher, never changes the original */
  const created = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/vouchers'));
  await page.getByRole('button', { name: 'Save as draft' }).click();
  expect((await created).postDataJSON().lines[0]).toMatchObject({ account: '111001', debit: '5000000000' });
  /* GL-09 */
  await page.goto('/?lang=en#/finance/voucher/new?le=le1');
  await expect(page.locator('#fin-desc option')).toHaveCount(2);
  await expect(page.locator('#fin-line-desc option[value="میلگرد فونداسیون"]')).toHaveCount(1);
  await expect(page.getByRole('combobox', { name: /^Description/ })).toHaveAttribute('list', 'fin-desc');
});

test('GL-07: the checked vouchers up to a date are posted at once; the ones that cannot be are listed with their reason', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=vouchers');
  await page.getByRole('button', { name: 'Post in bulk' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-batch-count]')).toContainText('2 checked vouchers');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/vouchers/post-batch'));
  await dialog.getByRole('button', { name: 'Post 2 vouchers' }).click();
  expect((await sent).postDataJSON()).toEqual({ to: new Date().toISOString().slice(0, 10) });
  const result = page.locator('[data-batch-result]');
  await expect(result).toContainText('Vouchers posted: 1.');
  await expect(result).toContainText('your own voucher; someone else posts it');
  await expect(result.getByRole('link', { name: 'Draft 5' })).toHaveAttribute('href', '#/finance/voucher/v5');
});

test('GL-15: a voucher made by another part of finance links back to where it came from', async ({ page }) => {
  await page.goto('/?lang=en#/finance/voucher/v2');
  const src = page.locator('[data-voucher-source]');
  await expect(src).toHaveText('From: Invoices');
  await src.click();
  await expect(page).toHaveURL(/v=invoices/);
  /* a voucher written by hand has none */
  await page.goto('/?lang=en#/finance/voucher/v1');
  await expect(page.locator('[data-voucher-source]')).toHaveCount(0);
});

test('GL-05: a line carries a tracking number and date, and the ledger follows one tracking number', async ({ page }) => {
  /* a saved voucher shows its tracking */
  await page.goto('/?lang=en#/finance/voucher/v2');
  await expect(page.getByRole('textbox', { name: 'Tracking no.' })).toHaveValue('INV-118');
  /* a new line takes one; without a number the date is not sent */
  await page.goto('/?lang=en#/finance/voucher/new?le=le1');
  await page.getByRole('combobox', { name: 'Account' }).first().fill('111001');
  await page.getByRole('textbox', { name: 'Debit' }).first().fill('100');
  await page.getByRole('combobox', { name: 'Account' }).nth(1).fill('311001');
  await page.getByRole('textbox', { name: 'Credit' }).nth(1).fill('100');
  await page.getByRole('button', { name: '+ tracking' }).first().click();
  await page.getByRole('textbox', { name: 'Tracking no.' }).fill('CHQ-4471');
  await page.getByLabel('Tracking date').fill('2026-05-01');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/vouchers'));
  await page.getByRole('button', { name: 'Save as draft' }).click();
  const lines = (await sent).postDataJSON().lines;
  expect(lines[0]).toMatchObject({ followNo: 'CHQ-4471', followDate: '2026-05-01' });
  expect(lines[1]).toMatchObject({ followNo: null, followDate: null });
  await expect(page).toHaveURL(/voucher\/v2$/);
  /* the ledger: the chip of a line filters the ledger by its tracking number */
  await page.goto('/?lang=en#/finance?le=le1&v=ledger&account=111001&from=2026-03-21&to=2026-12-31');
  const asked = page.waitForRequest((r) => r.url().includes('/ledger?') && r.url().includes('follow=CHQ-4471'));
  await page.locator('[data-follow-chip]').first().click();
  await asked;
  await expect(page.getByRole('textbox', { name: /^Tracking no\./ })).toHaveValue('CHQ-4471');
});

test('GL-14: a voucher prints on A4 line by line or in summary at the general-ledger level, with its total in words and its signatures', async ({ page }) => {
  await page.goto('/?lang=fa#/finance/voucher/v2');
  await page.evaluate(() => { window.print = () => undefined; });
  const doc = page.locator('[data-print-voucher]');
  await page.getByRole('button', { name: 'چاپ', exact: true }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(doc).toBeVisible();
  await expect(doc).toHaveAttribute('data-print-voucher', 'full');
  await expect(doc.locator('[data-print-lines] tbody tr')).toHaveCount(2);
  await expect(doc.locator('[data-print-lines] tbody tr').first()).toContainText('511101');
  await expect(doc.locator('[data-print-lines] tbody tr').nth(1)).toContainText('#INV-118');
  await expect(doc.locator('[data-print-words]')).toContainText('یک میلیارد و دویست میلیون ریال');
  /* signed as far as it went: written and checked, not posted */
  const sig = doc.locator('[data-print-signature]');
  await expect(sig).toHaveCount(3);
  await expect(sig.nth(0)).toContainText('سارا احمدی');
  await expect(sig.nth(1)).toContainText('سارا احمدی');
  await expect(sig.nth(2)).not.toContainText('سارا احمدی');
  /* the summary: one line per general-ledger account and side */
  await page.emulateMedia({ media: 'screen' });
  await expect(doc).toBeHidden();
  await page.getByRole('button', { name: 'چاپ خلاصه (سطح کل)' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(doc).toHaveAttribute('data-print-voucher', 'summary');
  const rows = doc.locator('[data-print-lines] tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.first()).toContainText('5111');
  await expect(rows.first()).toContainText('هزینه‌های مستقیم پیمان');
  await expect(rows.nth(1)).toContainText('2110');
});

test('GL-16: a voucher is saved as a recurring template; a due one is made into a new voucher that names its template', async ({ page }) => {
  /* save as template, every month on the 1st */
  await page.goto('/?lang=en#/finance/voucher/v1');
  await page.getByRole('button', { name: 'Save as template' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Template name' }).fill('Office rent');
  await dialog.getByLabel('Recurring (every few months)').check();
  await dialog.getByRole('textbox', { name: 'Day of the month' }).fill('1');
  const saved = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/templates'));
  await dialog.getByRole('button', { name: 'Save' }).click();
  expect((await saved).postDataJSON()).toEqual({ name: 'Office rent', fromVoucher: 'v1', recurrence: { everyMonths: 1, day: 1 } });
  /* the templates: the due one is flagged and made into a voucher */
  await page.goto('/?lang=en#/finance?le=le1&v=templates');
  await expect(page.locator('[data-templates-due]')).toContainText('1 recurring vouchers are due');
  const row = page.locator('[data-template="اجاره‌ی دفتر"]');
  await expect(row).toContainText('every 1 month(s), day 1');
  await expect(row).toContainText('due');
  await row.getByRole('button', { name: 'Make voucher' }).click();
  await expect(page).toHaveURL(/voucher\/new\?le=le1&template=0190a000-0000-7000-8000-0000000000a1/);
  await expect(page.locator('[data-from-template]')).toContainText('اجاره‌ی دفتر');
  await expect(page.getByRole('combobox', { name: 'Account' }).first()).toHaveValue('511101');
  const made = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/vouchers'));
  await page.getByRole('button', { name: 'Save as draft' }).click();
  const body = (await made).postDataJSON();
  expect(body.templateId).toBe('0190a000-0000-7000-8000-0000000000a1');
  expect(body.lines[0]).toMatchObject({ account: '511101', debit: '90000000' });
  expect(body.description).toBe('اجاره‌ی ماهانه‌ی دفتر مرکزی');
});

test('GL-20: opening balances pasted from another program are read, the unreadable rows named, and saved as the opening voucher', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=opening');
  const box = page.locator('[data-opening]');
  await expect(box).toContainText('1405');
  await page.getByLabel('Paste from a spreadsheet or the earlier program\'s trial balance').fill('account\tdetails\tdebit\tcredit\n111001\tB01\t5,000,000\t\n311001\t\t\t5,000,000\nxyz\t\t1\t\n');
  await page.getByRole('button', { name: 'Read the rows' }).click();
  await expect(page.locator('[data-opening-issues]')).toContainText('row 4 (account code)');
  await expect(box.getByRole('textbox', { name: 'Account' })).toHaveCount(2);
  await expect(box.getByRole('textbox', { name: 'Account' }).first()).toHaveValue('111001');
  await expect(page.locator('[data-opening-check]')).toContainText('balanced');
  /* an unbalanced change cannot be saved */
  await box.getByRole('textbox', { name: 'Credit' }).nth(1).fill('4000000');
  await expect(page.getByRole('button', { name: 'Save the opening voucher' })).toBeDisabled();
  await box.getByRole('textbox', { name: 'Credit' }).nth(1).fill('5000000');
  const sent = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/finance/entities/le1/opening'));
  await page.getByRole('button', { name: 'Save the opening voucher' }).click();
  expect((await sent).postDataJSON()).toEqual({ lines: [
    { account: '111001', details: ['B01'], debit: '5000000', credit: '0' },
    { account: '311001', details: [null], debit: '0', credit: '5000000' }] });
  await expect(page).toHaveURL(/#\/finance\/voucher\/v2$/);
});
