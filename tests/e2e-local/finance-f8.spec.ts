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
