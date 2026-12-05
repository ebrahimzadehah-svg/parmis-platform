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
