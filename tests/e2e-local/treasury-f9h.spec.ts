import { expect, test } from '@playwright/test';

/* F-9h: many cheques at once (TR-06 series, TR-10 one step for many and the deposit slip, TR-16 average due date, TR-20
   the report) and TR-13 (our cheque given back by the payee). Against tools/dev/web-mock.mjs. */

test('TR-16, TR-10: picked cheques show their exact total and average due date; one step for all; the deposit slip prints them', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.locator('[data-cheque-row="CH-80"] [data-pick]').check();
  await page.locator('[data-cheque-row="CH-95"] [data-pick]').check();
  const bar = page.locator('[data-picked]');
  await expect(bar.locator('[data-picked-sum]')).toHaveText('2 picked · 6,700,000');
  /* 2,500,000 due 1 June and 4,200,000 due 10 July: 39 days × 4.2 / 6.7 ≈ 24 days after 1 June */
  await expect(bar.locator('[data-average-due]')).toContainText('25 Jun 2026');
  /* both in hand: deposit and clear for all, not bounce */
  await expect(bar.locator('[data-batch]')).toHaveCount(2);
  await expect(bar.locator('[data-batch="bounce"]')).toHaveCount(0);
  /* adding a cheque at the bank leaves no step common to all, and no deposit slip */
  await page.locator('[data-cheque-row="CH-77"] [data-pick]').check();
  await expect(bar.locator('[data-batch]')).toHaveCount(1);
  await expect(bar.locator('[data-batch="clear"]')).toBeVisible();
  await expect(bar.locator('[data-slip]')).toHaveCount(0);
  await page.locator('[data-cheque-row="CH-77"] [data-pick]').uncheck();
  /* the deposit slip lists the two with their total */
  await page.evaluate(() => { (window as unknown as { print: () => void }).print = () => { document.body.dataset.printed = document.querySelector('[data-slip-table]')?.textContent ?? 'none'; }; });
  await bar.locator('[data-slip]').click();
  await expect(page.locator('body')).toHaveAttribute('data-printed', /CH-80.*CH-95.*6,700,000/);
  /* deposit both at once */
  await bar.locator('[data-batch="deposit"]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-batch-list] li')).toHaveCount(2);
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/cheques/batch-step'));
  await dlg.getByRole('button', { name: 'Deposit' }).click();
  expect((await req).postDataJSON()).toMatchObject({ step: 'deposit', treasuryId: '00000000-0000-7000-8000-0000000000b1', items: [{ id: '00000000-0000-7000-8000-0000000000q2', expectedVersion: 1 }, { id: '00000000-0000-7000-8000-0000000000q4', expectedVersion: 1 }] });
  await expect(page.getByText('1 done, 1 not done')).toBeVisible();
  await expect(bar).toHaveCount(0);
});

test('TR-06: a series of cheques is previewed and sent as one; a bad series cannot be sent', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.locator('[data-new-series]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'First number' }).fill('000100');
  await dlg.getByRole('textbox', { name: 'How many' }).fill('3');
  await dlg.getByLabel('First due date').fill('2026-01-31');
  await dlg.getByRole('combobox', { name: 'Amount' }).selectOption('total');
  await dlg.getByRole('textbox', { name: 'Total, split evenly' }).fill('1,000,000');
  const rows = dlg.locator('[data-series-preview] tbody tr');
  await expect(rows).toHaveCount(3);
  await expect(dlg.locator('[data-series-row="000102"]')).toContainText('31 Mar 2026');
  await expect(dlg.locator('[data-series-row="000102"]')).toContainText('333,334');
  await expect(dlg.locator('[data-series-row="000101"]')).toContainText('28 Feb 2026');
  await dlg.getByRole('textbox', { name: 'How many' }).fill('0');
  await expect(dlg.getByRole('button', { name: 'Series' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'How many' }).fill('3');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/cheques/series'));
  await dlg.getByRole('button', { name: 'Record 3 cheques' }).click();
  expect((await req).postDataJSON()).toMatchObject({ plan: { firstNumber: '000100', count: 3, firstDue: '2026-01-31', everyMonths: 1, total: '1000000' }, direction: 'received', partyAccount: '111201', treasuryId: null });
});

test('F-9m AU-H1: in a Persian book the series keeps the Persian day of the month (10 Shahrivar → 10 Mehr → 10 Aban)', async ({ page }) => {
  await page.route('**/v1/finance/entities/le1/treasury', async (r) => { const res = await r.fetch(); const j = await res.json(); j.book.calendar = 'persian'; await r.fulfill({ response: res, json: j }); });
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.locator('[data-new-series]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'First number' }).fill('000100');
  await dlg.getByRole('textbox', { name: 'How many' }).fill('3');
  await dlg.getByLabel('First due date').fill('2026-09-01');
  await dlg.getByRole('textbox', { name: 'Amount of each' }).fill('1,000');
  await expect(dlg.locator('[data-series-row="000101"]')).toContainText('2 Oct 2026');
  await expect(dlg.locator('[data-series-row="000102"]')).toContainText('1 Nov 2026');
});

test('TR-20: the report splits cheques in hand, at the bank and ours by due or not', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.getByRole('radio', { name: 'Report' }).click();
  await page.getByLabel('Due by').fill('2026-06-15');
  const t = page.locator('[data-report-table]');
  await expect(t.locator('[data-report-row="in-hand"] [data-col="due"]')).toContainText('2,500,000');
  await expect(t.locator('[data-report-row="in-hand"] [data-col="notDue"]')).toContainText('4,200,000');
  await expect(t.locator('[data-report-row="in-hand"] [data-col="total"]')).toHaveText('6,700,000');
  await expect(t.locator('[data-report-row="at-bank"] [data-col="due"]')).toContainText('9,000,000');
  await expect(t.locator('[data-report-row="payable"] [data-col="notDue"]')).toContainText('400,000');
  await expect(t.locator('[data-report-row="payable"] [data-col="due"]')).toContainText('0');
});

test('TR-13: our cheque given back by the payee', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.getByRole('radio', { name: 'Issued' }).click();
  const row = page.locator('[data-cheque-row="001003"]');
  await expect(row.locator('[data-step="return"]')).toHaveText('Given back by the payee');
  await row.locator('[data-step="return"]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('the debt to the payee comes back');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/cheques/00000000-0000-7000-8000-0000000000q7/step'));
  await dlg.getByRole('button', { name: 'Given back by the payee' }).click();
  expect((await req).postDataJSON()).toMatchObject({ step: 'return', expectedVersion: 1 });
});
