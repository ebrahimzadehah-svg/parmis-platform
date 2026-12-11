import { expect, test } from '@playwright/test';

/* F-9k (TR-28): payments in stages, held and released, the bank's balance against the batches. Against tools/dev/web-mock.mjs. */

test('a request paid in part shows what is left; a held one shows its reason and is released; another is held with a reason', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=payments');
  await expect(page.locator('[data-request-row="5"] [data-paid-part]')).toHaveText('paid 2,500,000, 3,500,000 left');
  const held = page.locator('[data-request-row="4"]');
  await expect(held.locator('[data-held]')).toContainText('Missing delivery note');
  let req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/payment-requests/00000000-0000-7000-8000-0000000000r4/hold'));
  await held.locator('[data-release]').click();
  expect((await req).postDataJSON()).toEqual({ hold: false, reason: null, expectedVersion: 3 });
  await page.locator('[data-request-row="5"] [data-hold]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Hold' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Reason (missing document, dispute…)' }).fill('Dispute on quantities');
  req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/payment-requests/00000000-0000-7000-8000-0000000000r5/hold'));
  await dlg.getByRole('button', { name: 'Hold' }).click();
  expect((await req).postDataJSON()).toEqual({ hold: true, reason: 'Dispute on quantities', expectedVersion: 4 });
});

test('a batch takes a stage of a request, never more than is left; a held one cannot be picked; beyond the bank\'s available funds it needs a reason', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=payments');
  await page.locator('[data-new-batch]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-funds]')).toHaveText('Balance 9,000,000 · in batches not yet paid 1,100,000 · available 7,900,000');
  await expect(dlg.locator('[data-batch-request="4"] input[type=checkbox]')).toBeDisabled();
  /* F-9l AU-20: why a row is off is said again */
  await expect(dlg.locator('[data-batch-request="1"]')).toContainText('bank change waiting');
  await dlg.locator('[data-batch-request="5"] input[type=checkbox]').check();
  const stage = dlg.getByRole('textbox', { name: 'Stage of request 5' });
  await stage.fill('3500001');
  await expect(dlg.locator('[data-stage-issue]')).toHaveText('more than is left');
  await expect(dlg.getByRole('button', { name: 'Make the batch' })).toBeDisabled();
  await stage.fill('1,000,000');
  await expect(dlg.locator('[data-batch-total]')).toHaveText('1,000,000');
  await expect(dlg.locator('[data-shortfall]')).toHaveCount(0);
  /* all that is left of two requests: 3,500,000 + 500,000… within the 7,900,000; then beyond with a larger stage */
  await stage.fill('');
  await dlg.locator('[data-batch-request="2"] input[type=checkbox]').check();
  await expect(dlg.locator('[data-batch-total]')).toHaveText('4,000,000');
  await expect(dlg.locator('[data-shortfall]')).toHaveCount(0);
  await page.route('**/v1/finance/entities/le1/payment-requests', async (r) => { const res = await r.fetch(); const j = await res.json(); j.banks[0].balance = '3000000'; j.banks[0].available = '1900000'; await r.fulfill({ response: res, json: j }); });
  await page.reload();
  await page.locator('[data-new-batch]').click();
  const d2 = page.getByRole('dialog');
  await d2.locator('[data-batch-request="5"] input[type=checkbox]').check();
  await expect(d2.locator('[data-shortfall]')).toContainText('1,600,000 beyond');
  await expect(d2.getByRole('button', { name: 'Make the batch' })).toBeDisabled();
  await d2.getByRole('textbox', { name: 'Reason to pay beyond the balance (credit line, funds arriving…)' }).fill('Credit line 1405-12');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/payment-batches'));
  await d2.getByRole('button', { name: 'Make the batch' }).click();
  expect((await req).postDataJSON()).toEqual({ treasuryId: '00000000-0000-7000-8000-0000000000b1', lines: [{ requestId: '00000000-0000-7000-8000-0000000000r5', amount: '3500000' }], overrideReason: 'Credit line 1405-12' });
});
