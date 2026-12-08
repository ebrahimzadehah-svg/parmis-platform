import { expect, test } from '@playwright/test';

/* F-9g (AUD-008 TR-11, TR-24): a cheque the supplier gives back; a demand on a guarantee and its partial settlement.
   Against tools/dev/web-mock.mjs. */

test('TR-11: an endorsed cheque given back by the supplier; a Sayad cheque says whether Sayad confirms the transfer back', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  const sayad = page.locator('tr', { hasText: 'CH-90' });
  await sayad.locator('[data-step="unendorse"]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('the endorsement is reversed on the same supplier');
  await expect(dlg.getByRole('button', { name: 'Given back by the supplier' })).toBeDisabled();
  await expect(dlg.getByRole('combobox', { name: 'Ownership in the Sayad system' }).locator('option')).toHaveText(['—', 'Transfer back confirmed in Sayad', 'Not confirmed yet']);
  await dlg.getByRole('combobox', { name: 'Ownership in the Sayad system' }).selectOption('pending');
  let req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/cheques/00000000-0000-7000-8000-0000000000q5/step'));
  await dlg.getByRole('button', { name: 'Given back by the supplier' }).click();
  let b = (await req).postDataJSON();
  expect(b).toMatchObject({ step: 'unendorse', ownership: 'pending', endorseeAccount: null, expectedVersion: 2 });
  /* a legacy cheque: not a Sayad cheque, sent as such */
  await page.locator('tr', { hasText: 'CH-60' }).locator('[data-step="unendorse"]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('combobox', { name: 'Ownership in the Sayad system' })).toHaveValue('not-applicable');
  req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/cheques/00000000-0000-7000-8000-0000000000q6/step'));
  await dlg.getByRole('button', { name: 'Given back by the supplier' }).click();
  b = (await req).postDataJSON();
  expect(b).toMatchObject({ step: 'unendorse', ownership: 'not-applicable' });
});

test('TR-24: a demand within what is not claimed; a partial settlement from the collateral and the bank, the rest stays', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=guarantees');
  const bg = page.locator('[data-guarantee="BG-4471"]');
  /* 600,000,000 live, 100,000,000 already demanded: at most 500,000,000 more */
  await bg.locator('[data-gstep="demand"]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-demanded]')).toHaveText('Demanded and not yet settled: 100,000,000');
  await dlg.getByRole('textbox', { name: 'Amount demanded' }).fill('500000001');
  await expect(dlg.getByRole('button', { name: 'Demand' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Amount demanded' }).fill('50000000');
  let req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/step'));
  await dlg.getByRole('button', { name: 'Demand' }).click();
  expect((await req).postDataJSON()).toMatchObject({ step: 'demand', amount: '50000000', resultAccount: null, treasuryId: null });
  await expect(dlg).toBeHidden();
  /* settled in part: 300,000,000, 80,000,000 of it from the collateral */
  await bg.locator('[data-gstep="settle"]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Amount the bank confirms' }).fill('300000000');
  await dlg.getByRole('textbox', { name: 'Of which from the collateral (up to 80,000,000)' }).fill('90000000');
  await expect(dlg.getByRole('button', { name: 'Settle part' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Of which from the collateral (up to 80,000,000)' }).fill('80000000');
  req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/step'));
  await dlg.getByRole('button', { name: 'Settle part' }).click();
  expect((await req).postDataJSON()).toMatchObject({ step: 'settle', amount: '300000000', collateralUsed: '80000000', resultAccount: '511110', treasuryId: '00000000-0000-7000-8000-0000000000b1' });
});
