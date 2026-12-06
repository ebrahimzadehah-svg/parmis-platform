import { expect, test, type Page } from '@playwright/test';

/* F-10b: the life of a fixed asset (SEPIDAR_PARITY_MATRIX FA-06, FA-07, FA-08, FA-09, FA-11, FA-12). Against
   tools/dev/web-mock.mjs: each test reads what the page shows and the request it sends. */

const bodyOf = async (page: Page, url: RegExp, act: () => Promise<void>) => {
  const req = page.waitForRequest((r) => url.test(r.url()) && r.method() !== 'GET');
  await act();
  return (await req).postDataJSON() as Record<string, unknown>;
};

test('FA-12, FA-06: the card shows the cost with its improvement, the idle period at 30%, booked and planned periods; an improvement is sent with its voucher and months', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  const row = page.locator('[data-asset-row="M-01"]');
  await expect(row.locator('[data-cost]')).toHaveText('1,500,000');
  await row.click();
  const card = page.locator('[data-asset-card="M-01"]');
  await expect(card.locator('[data-cost-now]')).toHaveText('1,500,000');
  await expect(card.locator('[data-method-now]')).toHaveText('Straight line');
  await expect(card).toContainText('Life left (months): 14');
  await expect(card.locator('[data-event="improvement"]')).toContainText('300,000');
  await expect(card.locator('[data-event="improvement"]')).toContainText('new motor');
  await expect(card.locator('[data-event="idle"]')).toContainText('expert report 77');
  const first = card.locator('[data-period="2027-04-20"]');
  await expect(first.locator('[data-share]')).toHaveText('30%');
  await expect(first).toHaveAttribute('data-booked', 'yes');
  await expect(card.locator('[data-period="2027-07-22"]')).toHaveAttribute('data-booked', 'no');
  await expect(card.locator('[data-period="2027-07-22"]')).toContainText('Planned');
  await expect(card.locator('[data-plan-stop="end"]')).toBeVisible();
  /* an improvement: the account is needed only when a voucher is made */
  await card.locator('[data-improve]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Amount' }).fill('250,000');
  await dlg.getByRole('textbox', { name: 'Months added to the life' }).fill('4');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.locator('[data-make-voucher]').uncheck();
  await expect(dlg.getByRole('textbox', { name: 'Account credited' })).toHaveCount(0);
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeEnabled();
  await dlg.locator('[data-make-voucher]').check();
  await dlg.getByRole('textbox', { name: 'Account credited' }).fill('211001');
  await dlg.getByLabel('Date').fill('2027-07-01');
  const b = await bodyOf(page, /\/finance\/assets\/fa1\/improvements$/, () => dlg.getByRole('button', { name: 'Save' }).click());
  expect(b).toEqual({ date: '2027-07-01', amount: '250000', voucher: true, creditAccount: '211001', creditDetail: null, lifeAdd: 4, note: null, expectedVersion: 3 });
  await expect(dlg).toBeHidden();
});

test('FA-08, FA-09: a change of method from the first day of an open year; an idle asset is used again; an idle date not six months old is refused here', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  await page.locator('[data-asset-row="M-01"]').click();
  const card = page.locator('[data-asset-card="M-01"]');
  await card.locator('[data-change-method]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('combobox', { name: 'First day of the year' })).toHaveValue('2026-03-21');
  await dlg.getByRole('combobox', { name: 'Method' }).selectOption({ label: 'Declining balance' });
  await dlg.getByRole('textbox', { name: 'Yearly rate (%)' }).fill('20');
  let b = await bodyOf(page, /\/finance\/assets\/fa1\/changes$/, () => dlg.getByRole('button', { name: 'Save' }).click());
  expect(b).toEqual({ date: '2026-03-21', method: 'declining', lifeMonths: null, rate: '20', units: null, note: null, expectedVersion: 3 });
  await expect(dlg).toBeHidden();
  /* idle: the expert's finding and more than six months */
  await card.locator('[data-idle]').click();
  dlg = page.getByRole('dialog');
  const recent = new Date(Date.now() - 30 * 86400_000).toISOString().slice(0, 10);
  await dlg.getByLabel('Idle since').fill(recent);
  await dlg.getByRole('textbox', { name: "Expert's finding (report, number)" }).fill('expert report 90');
  await expect(dlg.locator('[data-idle-short]')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Idle since').fill('2025-12-01');
  await expect(dlg.locator('[data-idle-short]')).toHaveCount(0);
  b = await bodyOf(page, /\/finance\/assets\/fa1\/idle$/, () => dlg.getByRole('button', { name: 'Save' }).click());
  expect(b).toEqual({ from: '2025-12-01', note: 'expert report 90', expectedVersion: 3 });
  /* the laptop is idle: its badge, and it is used again */
  const laptop = page.locator('[data-asset-row="IT-9"]');
  await expect(laptop.locator('[data-idle-badge]')).toHaveText('Idle');
  await laptop.click();
  await page.locator('[data-asset-card="IT-9"] [data-reuse]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Date').fill('2026-12-01');
  b = await bodyOf(page, /\/finance\/assets\/fa3\/reuse$/, () => dlg.getByRole('button', { name: 'Used again' }).click());
  expect(b).toEqual({ date: '2026-12-01', expectedVersion: 2 });
});

test('FA-07: units of production: the method on a new asset, the card waits for the missing units, the units of a period are sent', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  const row = page.locator('[data-asset-row="CR-2"]');
  await expect(row).toContainText('units of production, 10,000 units');
  await row.click();
  const card = page.locator('[data-asset-card="CR-2"]');
  await expect(card).toContainText('Units left: 9,000');
  await expect(card.locator('[data-plan-stop="units-missing"]')).toBeVisible();
  await expect(card.locator('[data-period="2027-04-20"] [data-share]')).toHaveText('600 Units');
  const form = card.locator('[data-units-form]');
  await expect(form.getByRole('combobox', { name: 'Period' })).toHaveValue('2027-06-21');
  await expect(form.locator('[data-save-units]')).toBeDisabled();
  await form.getByRole('textbox', { name: 'Units' }).fill('0');
  const b = await bodyOf(page, /\/finance\/assets\/fa5\/units$/, () => form.locator('[data-save-units]').click());
  expect(b).toEqual({ periodEnd: '2027-06-21', units: '0' });
  await expect(page.getByText('Units saved.')).toBeVisible();
  /* a new asset by units of production needs its total units */
  await page.locator('[data-new-asset]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Code', exact: true }).fill('CR-3');
  await dlg.getByRole('textbox', { name: 'Name', exact: true }).fill('Second crusher');
  await dlg.getByRole('textbox', { name: 'Cost', exact: true }).fill('900000');
  await dlg.getByRole('combobox', { name: 'Method' }).selectOption({ label: 'Units of production' });
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Units of the whole life' }).fill('5000');
  await dlg.getByLabel('In service on').fill('2027-03-21');
  const n = await bodyOf(page, /\/finance\/entities\/le1\/assets$/, () => dlg.getByRole('button', { name: 'Save' }).click());
  expect(n).toMatchObject({ code: 'CR-3', method: 'units', unitsTotal: '5000', lifeMonths: null, rate: null });
});

test('FA-11: theft with an insurance claim, a donation, an exchange with cash paid: the gain or loss is shown before sending', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  const row = page.locator('[data-asset-row="M-01"]');
  await row.locator('[data-dispose]').click();
  const dlg = page.getByRole('dialog');
  /* book value 1,500,000 − 300,000 = 1,200,000 */
  await dlg.getByRole('combobox', { name: 'Reason' }).selectOption({ label: 'Theft' });
  await dlg.getByRole('textbox', { name: 'Insurance claim' }).fill('1,000,000');
  await expect(dlg.getByRole('textbox', { name: 'Claim account (receivable)' })).toBeVisible();
  await expect(dlg.locator('[data-disposal-result]')).toContainText('loss 200,000');
  await dlg.getByRole('combobox', { name: 'Reason' }).selectOption({ label: 'Donation' });
  await expect(dlg.getByRole('textbox', { name: 'Insurance claim' })).toHaveCount(0);
  await expect(dlg.getByRole('textbox', { name: 'Proceeds (0 to scrap)' })).toHaveCount(0);
  await expect(dlg.locator('[data-disposal-result]')).toContainText('loss 1,200,000');
  /* exchange: a vehicle worth 1,400,000, 300,000 paid: 1,400,000 − 300,000 − 1,200,000 = −100,000 */
  await dlg.getByRole('combobox', { name: 'Reason' }).selectOption({ label: 'Exchange' });
  const ex = dlg.locator('[data-exchange]');
  await ex.getByRole('textbox', { name: 'Its code' }).fill('V-20');
  await ex.getByRole('textbox', { name: 'Its name' }).fill('Loader');
  await ex.getByRole('textbox', { name: 'Its fair value' }).fill('1400000');
  await expect(dlg.locator('[data-disposal-result]')).toContainText('gain 200,000');
  await ex.getByRole('combobox', { name: 'Cash' }).selectOption({ label: 'Paid' });
  await expect(dlg.getByRole('button', { name: 'Dispose' })).toBeDisabled();
  await ex.getByRole('textbox', { name: 'Cash amount' }).fill('300000');
  await expect(dlg.locator('[data-disposal-result]')).toContainText('loss 100,000');
  await dlg.getByLabel('Date').fill('2027-07-01');
  const b = await bodyOf(page, /\/finance\/assets\/fa1\/dispose$/, () => dlg.getByRole('button', { name: 'Dispose' }).click());
  expect(b).toEqual({ date: '2027-07-01', reason: 'exchange', proceeds: '0', proceedsAccount: null, gainAccount: '621102', lossAccount: '621102', note: null, expectedVersion: 3,
    received: { code: 'V-20', name: 'Loader', classId: '00000000-0000-7000-8000-0000000000c1', value: '1400000' }, cash: { amount: '300000', direction: 'out', account: '111001' } });
  /* an asset that left shows how it left; one disposed before F-10b, simply disposed */
  await expect(page.locator('[data-asset-row="GN-1"] [data-state="theft"]')).toHaveText('Theft');
  await expect(page.locator('[data-asset-row="V-07"] [data-state="disposed"]')).toHaveText('Disposed');
});

test('FA-12: the roll-forward per class, with its total', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  await page.getByRole('radio', { name: 'Roll-forward' }).click();
  const tbl = page.locator('[data-roll-table]');
  await expect(tbl.locator('[data-roll-row="MAC · Machinery"] [data-col="additions"]')).toHaveText('3,500,000');
  await expect(tbl.locator('[data-roll-row="VEH · Vehicles"] [data-col="costOut"]')).toHaveText('800,000');
  await expect(tbl.locator('[data-roll-total] [data-col="netClose"]')).toHaveText('3,080,000');
  await expect(tbl.locator('[data-roll-total] [data-col="charge"]')).toHaveText('460,000');
  const req = page.waitForRequest((r) => r.url().includes('/assets/rollforward?from=2027-03-21&to='));
  await page.getByLabel('From').fill('2027-03-21');
  await req;
});
