import { expect, test } from '@playwright/test';

/* F-9f: card settlement controls (AUD-008 TR-03: POS-03 cutoff, POS-04 exact totals, POS-06 reversal, POS-07 history,
   POS-08 code lock). Against tools/dev/web-mock.mjs. */
const dayBefore = (iso: string) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() - 1); return d.toISOString().slice(0, 10); };

test('POS-03, POS-04: a cutoff picks the receipts; totals beyond floating point stay exact', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=pos');
  await page.locator('[data-pos="POS1"] [data-pos-settle]').click();
  let dlg = page.getByRole('dialog');
  const today = new Date().toISOString().slice(0, 10);
  await expect(dlg.getByLabel('Receipts up to')).toHaveValue(dayBefore(today));
  /* a cutoff of 30 November takes the first receipt only; the second cannot be ticked */
  await dlg.getByLabel('Receipts up to').fill('2026-11-30');
  await expect(dlg.getByRole('checkbox', { name: 'TR-501' })).toBeChecked();
  await expect(dlg.getByRole('checkbox', { name: 'TR-502' })).not.toBeChecked();
  await expect(dlg.getByRole('checkbox', { name: 'TR-502' })).toBeDisabled();
  await expect(dlg.locator('[data-settle-totals] [data-gross]')).toHaveText('1,000,000');
  await dlg.getByLabel('Date', { exact: true }).fill('2026-12-06');
  await expect(dlg.getByLabel('Receipts up to')).toHaveValue('2026-12-05');
  await dlg.getByLabel('Receipts up to').fill('2026-11-30');
  const st = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/settle'));
  await dlg.getByRole('button', { name: 'Settle' }).click();
  expect((await st).postDataJSON()).toEqual({ date: '2026-12-06', cutoff: '2026-11-30', receiptIds: ['00000000-0000-7000-8000-0000000000r1'], fee: null, reference: null });
  /* 9,007,199,254,740,993 + 2, exactly (a floating-point sum would show …996) */
  await page.locator('[data-pos="POS2"] [data-pos-settle]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-settle-totals] [data-gross]')).toHaveText('9,007,199,254,740,995');
  await expect(dlg.locator('[data-settle-totals] [data-net]')).toHaveText('9,007,199,254,740,995');
});

test('POS-06, POS-07: a settlement is reversed with a reason; a reversed one shows its reversal; the whole history opens', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=pos');
  const term = page.locator('[data-pos="POS1"]');
  await expect(term.locator('[data-pos-settlement]')).toHaveCount(5);
  const reversed = term.locator('[data-pos-settlement="reversed"]');
  await expect(reversed.locator('[data-reversed]')).toContainText('reversed on');
  await expect(reversed.locator('[data-pos-reverse]')).toHaveCount(0);
  await term.locator('[data-pos-settlement="active"]').first().locator('[data-pos-reverse]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Reverse' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Reason' }).fill('settled twice by the bank');
  await dlg.getByLabel('Date').fill('2026-12-01');
  const rv = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/pos-settlements/ps1/reverse'));
  await dlg.getByRole('button', { name: 'Reverse' }).click();
  expect((await rv).postDataJSON()).toEqual({ date: '2026-12-01', reason: 'settled twice by the bank' });
  await expect(dlg).toBeHidden();
  /* the history: all seven */
  await term.locator('[data-pos-history]').click();
  await expect(term.locator('[data-pos-settlement]')).toHaveCount(7);
  await term.locator('[data-pos-history]').click();
  await expect(term.locator('[data-pos-settlement]')).toHaveCount(5);
});

test('POS-06: without the treasury right a settlement cannot be reversed or made', async ({ page }) => {
  await page.route('**/v1/finance/entities/le1/pos-terminals', async (r) => { const res = await r.fetch(); const j = await res.json(); j.can = { write: false, manage: false }; await r.fulfill({ response: res, json: j }); });
  await page.goto('/?lang=en#/finance?le=le1&v=pos');
  const term = page.locator('[data-pos="POS1"]');
  await expect(term.locator('[data-pos-settlement]').first()).toBeVisible();
  await expect(term.locator('[data-pos-reverse]')).toHaveCount(0);
  await expect(term.locator('[data-pos-settle]')).toHaveCount(0);
});

test('POS-08: the code and the clearing account cannot change while receipts are open', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=pos');
  await page.locator('[data-pos="POS1"] [data-pos-edit]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('textbox', { name: 'Code' })).toBeDisabled();
  await expect(dlg.getByRole('textbox', { name: 'Clearing account (in transit)' })).toBeDisabled();
  await expect(dlg.locator('[data-code-locked]')).toBeVisible();
  await expect(dlg.getByRole('textbox', { name: 'Name' })).toBeEnabled();
});
