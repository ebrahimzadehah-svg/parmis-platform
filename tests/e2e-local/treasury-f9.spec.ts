import { expect, test } from '@playwright/test';

/* F-9 treasury (SEPIDAR_PARITY_MATRIX TR-…). */

test('TR-05 and TR-12: a cheque carries its Sayad ID; a cheque in hand is replaced by a new one, and both stay linked', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await expect(page.locator('[data-cheque-row="CH-80"] [data-sayad]')).toContainText('1234567890123456');
  await expect(page.locator('[data-cheque-row="CH-81"] [data-replaced-by]')).toContainText('CH-95');
  await expect(page.locator('[data-cheque-row="CH-95"] [data-replaces]')).toContainText('CH-81');
  await expect(page.locator('[data-cheque-row="CH-81"] [data-cheque-state="replaced"]')).toBeVisible();
  /* replace CH-80: a bad Sayad ID cannot be sent; a good one goes with the new number, date and amount */
  await page.locator('[data-cheque-row="CH-80"] [data-step="replace"]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'New cheque number' }).fill('CH-99');
  await dialog.getByRole('textbox', { name: 'Sayad ID' }).fill('12345');
  await expect(dialog.getByRole('button', { name: 'Replace' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Sayad ID' }).fill('۱۲۳۴ ۵۶۷۸ ۹۰۱۲ ۳۴۵۷');
  await dialog.getByRole('textbox', { name: 'Amount' }).fill('2600000');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/cheques/00000000-0000-7000-8000-0000000000q2/replace'));
  await dialog.getByRole('button', { name: 'Replace' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ number: 'CH-99', sayadId: '1234567890123457', amount: '2600000', dueDate: '2026-06-01', expectedVersion: 1 });
});

test('TR-02: cheque books show their leaves used, spoiled and free; a spoiled leaf is recorded with its reason', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.getByRole('radio', { name: 'Issued' }).click();
  const book = page.locator('[data-cheque-books] [data-book="1001"]');
  await expect(book).toContainText('B/1001 – 1025');
  await expect(book.locator('[data-free]')).toHaveText('22');
  await expect(book).toContainText('1004');
  await book.getByRole('button', { name: 'Spoiled leaf' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Cheque no.' })).toHaveValue('1004');
  await dialog.getByRole('textbox', { name: 'Reason' }).fill('Torn');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/cheque-books/00000000-0000-7000-8000-0000000000k1/spoil'));
  await dialog.getByRole('button', { name: 'Spoiled leaf' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ number: '1004', reason: 'Torn' });
});
