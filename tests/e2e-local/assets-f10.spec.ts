import { expect, test } from '@playwright/test';

/* F-10a fixed-asset register (SEPIDAR_PARITY_MATRIX FA-02, FA-03, FA-05, FA-10). */

test('FA-02, FA-03, FA-10: a class fills in a new asset and its tag; an opening asset carries what it depreciated before; land is not depreciated', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  const laptop = page.locator('[data-asset-row="IT-9"]');
  await expect(laptop.locator('[data-tag]')).toHaveText('IT-0009');
  await expect(laptop).toContainText('Opening');
  await expect(laptop.locator('[data-accumulated]')).toHaveText('200,000');
  await expect(page.locator('[data-asset-row="L-1"]')).toContainText('Not depreciated');
  await laptop.click();
  await expect(page.locator('[data-moves]')).toContainText('Sara K. → Reza A.');
  /* a vehicle from its class, already in the books: 720,000 over 72 months, 12 used, 120,000 depreciated: 10,000 a month */
  await page.locator('[data-new-asset]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByRole('combobox', { name: 'Class' }).selectOption({ label: 'VEH · Vehicles' });
  await expect(dlg.getByRole('textbox', { name: 'Life (months)' })).toHaveValue('72');
  await expect(dlg.getByRole('textbox', { name: 'Asset account' })).toHaveValue('121005');
  await expect(dlg.getByText('automatic: VEH-0003')).toBeVisible();
  await dlg.getByRole('textbox', { name: 'Code', exact: true }).fill('V-10');
  await dlg.getByRole('textbox', { name: 'Name', exact: true }).fill('Dump truck');
  await dlg.getByRole('textbox', { name: 'Cost', exact: true }).fill('720,000');
  await dlg.getByLabel('In service on').fill('2025-03-21');
  await dlg.locator('[data-opening-asset]').check();
  await dlg.getByRole('textbox', { name: 'Depreciation accumulated before PAX' }).fill('120000');
  await dlg.getByRole('textbox', { name: 'Months already used' }).fill('12');
  await dlg.getByLabel('First day in PAX').fill('2026-03-21');
  await expect(dlg.locator('[data-first-depreciation]')).toHaveText('First period: 10,000.');
  /* more depreciated than depreciable cannot be sent */
  await dlg.getByRole('textbox', { name: 'Depreciation accumulated before PAX' }).fill('720001');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Depreciation accumulated before PAX' }).fill('120000');
  /* F-10c: the whole life used with 600,000 still to depreciate cannot be sent; fully depreciated can */
  await dlg.getByRole('textbox', { name: 'Months already used' }).fill('72');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Depreciation accumulated before PAX' }).fill('720000');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeEnabled();
  await dlg.getByRole('textbox', { name: 'Depreciation accumulated before PAX' }).fill('120000');
  await dlg.getByRole('textbox', { name: 'Months already used' }).fill('12');
  const made = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/assets'));
  await dlg.getByRole('button', { name: 'Save' }).click();
  expect((await made).postDataJSON()).toMatchObject({ code: 'V-10', classId: '00000000-0000-7000-8000-0000000000c1', tag: null, depreciable: true, assetAccount: '121005', accumulatedAccount: '121104', expenseAccount: '611304', lifeMonths: 72, cost: '720000', openingAccumulated: '120000', openingMonths: 12, depreciateFrom: '2026-03-21' });
  /* land: no method, no depreciation accounts */
  await page.locator('[data-new-asset]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByRole('combobox', { name: 'Class' }).selectOption({ label: 'LAND · Land' });
  await expect(dlg.locator('[data-land]')).toBeChecked();
  await expect(dlg.getByRole('textbox', { name: 'Life (months)' })).toHaveCount(0);
  await dlg.getByRole('textbox', { name: 'Code', exact: true }).fill('L-2');
  await dlg.getByRole('textbox', { name: 'Name', exact: true }).fill('Yard');
  await dlg.getByRole('textbox', { name: 'Cost', exact: true }).fill('5000000');
  const land = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/assets'));
  await dlg.getByRole('button', { name: 'Save' }).click();
  expect((await land).postDataJSON()).toMatchObject({ code: 'L-2', depreciable: false, assetAccount: '121001', accumulatedAccount: '', expenseAccount: '' });
});

test('FA-05: an asset moves to another custodian, place or cost centre; what each person holds, for an employee leaving', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  await page.locator('[data-asset-row="IT-9"] [data-move]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Move' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Custodian' }).fill('Mina T.');
  await dlg.getByRole('textbox', { name: 'Cost centre (detail)' }).fill('CC-SITE4');
  const moved = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/assets/fa3/move'));
  await dlg.getByRole('button', { name: 'Move' }).click();
  expect((await moved).postDataJSON()).toMatchObject({ custodian: 'Mina T.', location: 'Head office', details: ['CC-SITE4'], expectedVersion: 2 });
  await page.getByRole('radio', { name: 'Held by people' }).click();
  const reza = page.locator('[data-held-by="Reza A."]');
  await expect(reza.locator('[data-held-sum]')).toHaveText('2 asset(s) · book value 1,600,000');
  await expect(reza).toContainText('IT-0009');
  await expect(page.locator('[data-held-by="none"]')).toContainText('Site plot');
  await expect(page.locator('[data-held]')).not.toContainText('Pickup truck');
});

test('FA-03 and FA-02: opening assets pasted from a spreadsheet are checked before sending; classes show their next tag', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=assets');
  await page.locator('[data-import-assets]').click();
  const dlg = page.getByRole('dialog');
  const box = dlg.getByRole('textbox', { name: 'Pasted rows' });
  await box.fill('Code\tName\tClass\tCost\tAccumulated\tMonths\tIn service\nV-20\tTipper\tVEH\t1,000,000\t200000\t14\t2025-01-10\tReza A.\tSite 4\nV-21\tLoader\tVEH\t500\t900\t2\t2025-01-10\nX-1\tPress\tMAC\t100\t0\t0\t2025-01-10');
  await expect(dlg.locator('[data-issue="3"]')).toContainText('accumulated depreciation above the cost');
  await expect(dlg.locator('[data-unknown-class="MAC"]')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Import from a spreadsheet' })).toBeDisabled();
  await box.fill('V-20\tTipper\tVEH\t1,000,000\t200000\t14\t2025-01-10\tReza A.\tSite 4\nL-5\tPlot\tLAND\t۳۰۰۰\t0\t0\t2019-05-01');
  await expect(dlg.locator('[data-ready]')).toHaveText('2 row(s) ready');
  await dlg.getByLabel('First day in PAX').fill('2026-03-21');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/assets/import'));
  await dlg.getByRole('button', { name: 'Import from a spreadsheet' }).click();
  expect((await sent).postDataJSON()).toEqual({ depreciateFrom: '2026-03-21', rows: [
    { code: 'V-20', name: 'Tipper', cls: 'VEH', cost: '1000000', accumulated: '200000', monthsUsed: 14, inService: '2025-01-10', custodian: 'Reza A.', location: 'Site 4' },
    { code: 'L-5', name: 'Plot', cls: 'LAND', cost: '3000', accumulated: '0', monthsUsed: 0, inService: '2019-05-01', custodian: null, location: null }] });
  await page.getByRole('radio', { name: 'Classes' }).click();
  await expect(page.locator('[data-class="VEH"] [data-next-tag]')).toHaveText('VEH-0003');
  await expect(page.locator('[data-class="LAND"]')).toContainText('Not depreciated');
  await page.locator('[data-new-class]').click();
  const c = page.getByRole('dialog');
  await c.getByRole('textbox', { name: 'Class code' }).fill('IT');
  await c.getByRole('textbox', { name: 'Name', exact: true }).fill('Computers');
  await c.getByRole('textbox', { name: 'Tag prefix' }).fill('IT-');
  await expect(c.getByRole('button', { name: 'Save' })).toBeDisabled();
  await c.getByRole('textbox', { name: 'Tag prefix' }).fill('IT');
  await c.getByRole('textbox', { name: 'Life (months)' }).fill('36');
  const cls = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/asset-classes'));
  await c.getByRole('button', { name: 'Save' }).click();
  expect((await cls).postDataJSON()).toMatchObject({ code: 'IT', tagPrefix: 'IT', depreciable: true, method: 'straight', lifeMonths: 36 });
});
