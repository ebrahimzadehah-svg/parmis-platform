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

test('TR-23 and TR-24: guarantees given and received apart from cash cheques; one about to expire is flagged; extend, reduce and forfeit send what they should', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=guarantees');
  await expect(page.locator('[data-guarantees-expiring]')).toContainText('1 guarantee(s) expire within 30 days');
  const bg = page.locator('[data-guarantee="BG-4471"]');
  await expect(bg).toContainText('Bank guarantee');
  await expect(bg).toContainText('Performance');
  await expect(bg).toContainText('of 800,000,000');
  await expect(bg).toContainText('collateral 80,000,000');
  await expect(bg.locator('[data-expiry]')).toHaveClass(/text-warning/);
  await bg.getByRole('button', { name: 'BG-4471' }).click();
  await expect(page.locator('[data-guarantee-history]')).toContainText('Reduced');
  /* extension: only a later date can be sent */
  await bg.locator('[data-gstep="extend"]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('New expiry').fill('2026-12-10');
  await expect(dialog.getByRole('button', { name: 'Extend' })).toBeDisabled();
  await dialog.getByLabel('New expiry').fill('2027-06-20');
  const ext = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/guarantees/00000000-0000-7000-8000-0000000000g1/step'));
  await dialog.getByRole('button', { name: 'Extend' }).click();
  expect((await ext).postDataJSON()).toMatchObject({ step: 'extend', expiresOn: '2027-06-20', amount: null, expectedVersion: 2 });
  /* forfeiture: at most the current amount, booked to an expense account */
  await bg.locator('[data-gstep="forfeit"]').click();
  await expect(dialog.getByRole('textbox', { name: 'Amount paid or collected' })).toHaveValue('600000000');
  await dialog.getByRole('textbox', { name: 'Amount paid or collected' }).fill('700000000');
  await expect(dialog.getByRole('button', { name: 'Forfeit' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Amount paid or collected' }).fill('250000000');
  const ff = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/step'));
  await dialog.getByRole('button', { name: 'Forfeit' }).click();
  expect((await ff).postDataJSON()).toMatchObject({ step: 'forfeit', amount: '250000000', resultAccount: '511110' });
  /* received: a guarantee cheque, kept apart */
  await page.getByRole('radio', { name: 'Received' }).click();
  await expect(page.locator('[data-guarantee="GC-12"]')).toContainText('Guarantee cheque');
});
