import { expect as baseExpect, test, type Page } from '@playwright/test';

/* F-070: the personnel file in the browser, on the local synthetic environment (tools/dev/mock-personnel-scenario.mjs,
   the real rules of @pax/domain personnel.ts). HR opens a worker's file from the employee list, a wrong national id is
   refused and the right one kept, the ID card is uploaded and its checklist line turns done, a medical copy past its
   date shows expired, a project code is set; a staff list is imported (preview: one new, one update, one error), then
   written; the payroll officer reads the file without any write button. fa and mobile screenshots. */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 3998}`;
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(180_000);
const P1 = '0193bbbb-0000-7000-8000-0000000000e1';
const role = (page: Page, r: 'hr' | 'officer') => page.request.post(`${MOCK}/v1/__e2e/personnel/role`, { data: { role: r } });
const pdf = { name: 'scan.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };

test.beforeEach(async ({ page }) => { await page.request.post(`${MOCK}/v1/__e2e/personnel/reset`); });

test('personnel file: profile checks, required documents, project code', async ({ page }) => {
  await role(page, 'hr');
  await page.goto('/?lang=en#/employees');
  const row = page.locator('[data-employee="کارگر نمونه یک"]');
  await expect(row.locator('[data-docs-missing]')).toBeVisible();
  await row.locator('[data-open-file]').click();
  await expect(page).toHaveURL(new RegExp(`#/employees/${P1}$`));
  await expect(page.locator(`[data-personnel="${P1}"]`)).toBeVisible();
  await expect(page.getByText('3 required documents missing')).toBeVisible();
  /* a national id with a wrong check digit is refused by the server, with its reason */
  const nid = page.getByLabel('National ID');
  await nid.fill('0012345678');
  await page.locator('[data-save-profile]').click();
  await expect(page.locator('[data-profile-error]')).toBeVisible();
  await nid.fill('۰۰۱۳۵۴۲۴۱۹');
  await page.getByLabel('IBAN').fill('IR82 0540 1026 8002 0817 9090 02');
  await page.getByLabel('Father\'s name').fill('محمد');
  await page.locator('[data-save-profile]').click();
  await expect(page.locator('[data-profile-error]')).toHaveCount(0);
  await page.reload();
  await expect(page.getByLabel('IBAN')).toHaveValue('IR820540102680020817909002');
  await expect(page.getByLabel('National ID')).toHaveValue('0013542419');
  await expect(page.getByLabel('Father\'s name')).toHaveValue('محمد');
  /* the ID card uploaded: its line is done */
  await expect(page.locator('[data-doc-type="id-card"]')).toHaveAttribute('data-state', 'missing');
  await page.locator('[data-add-doc="id-card"]').click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('[data-doc-file]').setInputFiles(pdf);
  await dlg.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.locator('[data-doc-type="id-card"]')).toHaveAttribute('data-state', 'ok');
  await expect(page.locator('[data-doc-type="id-card"] [data-download-doc]')).toHaveAttribute('href', /\/staff\/personnel\/.+\/docs\/.+\/file$/);
  /* a medical copy needs its date; one past its date is expired */
  await page.locator('[data-add-doc="medical"]').click();
  await dlg.locator('[data-doc-file]').setInputFiles(pdf);
  await expect(dlg.getByRole('button', { name: 'Upload', exact: true })).toBeDisabled();
  await dlg.getByLabel('Valid until').fill('2026-01-31');
  await dlg.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.locator('[data-doc-type="medical"]')).toHaveAttribute('data-state', 'expired');
  await expect(page.getByText('2 required documents missing')).toBeVisible();
  /* a document not required is never "missing" */
  await expect(page.locator('[data-doc-type="education"]')).toHaveAttribute('data-state', 'optional');
  /* the project code */
  await page.locator('[data-add-code]').click();
  await dlg.getByLabel('Code').fill('P-0001');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-code="P-100"]')).toContainText('P-0001');
});

test('staff list import: preview, then write; the officer only reads', async ({ page }) => {
  await role(page, 'hr');
  await page.goto('/?lang=en#/employees');
  await expect(page.locator('[data-employee]')).toHaveCount(2);
  await page.locator('[data-import-employees]').click();
  const dlg = page.getByRole('dialog');
  const csv = ['نام,نام خانوادگی,کد ملی,شماره بیمه,تاریخ استخدام,کد پرسنلی', 'کارگر,نمونه یک,0013542419,87654321,1400/01/15,', 'سارا,احمدی,0067749828,,1404/07/01,K-09', 'بد,کد,0012345678,,,'].join('\n');
  await dlg.locator('[data-import-file]').setInputFiles({ name: 'staff.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await expect(dlg.locator('[data-import-summary]')).toHaveText('1 new, 1 updated, 1 with errors (not written)');
  await expect(dlg.locator('[data-import-row="4"]')).toHaveAttribute('data-action', 'error');
  await expect(dlg.locator('[data-import-row="2"]')).toHaveAttribute('data-action', 'update');
  /* the preview wrote nothing */
  await expect(page.locator('[data-employee]')).toHaveCount(2);
  await dlg.getByRole('button', { name: 'Write 2 people' }).click();
  await expect(page.locator('[data-employee]')).toHaveCount(3);
  await expect(page.locator('[data-employee="سارا احمدی"]')).toBeVisible();
  /* the payroll officer reads the file; no write button anywhere */
  await role(page, 'officer');
  await page.goto(`/?lang=en#/employees/${P1}`);
  await expect(page.getByLabel('Insurance number')).toHaveValue('87654321');
  await expect(page.locator('[data-save-profile]')).toHaveCount(0);
  await expect(page.locator('[data-add-doc]')).toHaveCount(0);
  await expect(page.locator('[data-add-code]')).toHaveCount(0);
  await expect(page.getByLabel('Insurance number')).toBeDisabled();
  await page.goto('/?lang=en#/employees');
  await expect(page.locator('[data-import-employees]')).toHaveCount(0);
});

test('personnel file in Persian and on a phone', async ({ page }) => {
  await role(page, 'hr');
  await page.goto(`/?lang=fa#/employees/${P1}`);
  await expect(page.getByText('پرونده‌ی پرسنلی').first()).toBeVisible();
  await expect(page.locator('[data-doc-type="id-card"]')).toContainText('کارت ملی');
  await page.screenshot({ path: 'test-results/personnel-fa.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('[data-docs]')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/personnel-fa-mobile.png', fullPage: true });
});
