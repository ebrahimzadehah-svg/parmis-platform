import { expect, test } from '@playwright/test';

/* F-9n: the internal audit of F-9e and F-9g: a cheque settles invoices (AU-E1); a guarantee with a claim not settled is
   released only when the claim is said to be withdrawn (AU-G3). Against tools/dev/web-mock.mjs. */

test('AU-E1: a received cheque is offered to settle the sales invoices of its party', async ({ page }) => {
  await page.route('**/v1/finance/entities/le1/allocations', (r) => r.fulfill({ status: 204 }));
  await page.goto('/?lang=en#/finance?le=le1&v=invoices');
  await page.locator('[data-allocate]').click();
  const dlg = page.getByRole('dialog');
  const pick = dlg.getByRole('combobox', { name: 'Receipt or received cheque' });
  await expect(pick.locator('option', { hasText: 'Cheque CH-77' })).toHaveCount(1);
  const value = await pick.locator('option', { hasText: 'Cheque CH-77' }).getAttribute('value');
  await pick.selectOption(value!);
  await dlg.getByRole('textbox', { name: 'Amount IPC-3' }).fill('9000000');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/allocations'));
  await dlg.getByRole('button', { name: 'Allocate' }).click();
  expect((await req).postDataJSON()).toEqual({ txnId: '00000000-0000-7000-8000-0000000000q1', parts: [{ invoiceId: '00000000-0000-7000-8000-0000000000i1', amount: '9000000' }] });
});

test('AU-G3: a guarantee with a claim not settled is released only once the claim is said to be withdrawn', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=guarantees');
  await page.locator('[data-guarantee="BG-4471"] [data-gstep="release"]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-claim-withdrawn]')).toContainText('100,000,000');
  const go = dlg.getByRole('button', { name: 'Release' });
  await expect(go).toBeDisabled();
  await dlg.locator('[data-claim-withdrawn] input').check();
  await expect(go).toBeEnabled();
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/finance/guarantees/') && r.url().endsWith('/step'));
  await go.click();
  expect((await req).postDataJSON()).toMatchObject({ step: 'release', claimWithdrawn: true });
});
