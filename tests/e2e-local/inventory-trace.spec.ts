import { expect, test } from '@playwright/test';

/* AUD-RD #20 (MAT-1), against the mock whose rules are the real domain (@pax/domain material-trace): a pipe kept by heat
   is received with its maker and heat and waits pending; a certificate covering the heat is recorded; quality control
   releases it (the storekeeper cannot); a cut keeps every millimetre (one off is refused before it is sent), a piece whose
   mark was not transferred waits on hold until QC verifies it; revoking the certificate shows what it touches first and
   holds the released pieces. Roles switched with POST /__e2e/inv/role (manager, qc). */
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/inv/reset')); });

test('AUD-RD #20: pipe received pending with its heat, certificate, QC release, a cut kept to the millimetre, a mark verified by a second person, and a revocation that holds the released pieces', async ({ page, request, baseURL }) => {
  test.slow();
  const role = (r: string) => request.post(api(baseURL, '/__e2e/inv/role'), { data: { role: r } });
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-new-receipt]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why without an order?').fill('Pipe bought before purchase orders');
  await dlg.getByLabel('Item 1').selectOption({ label: 'LP6 · لوله ۶ اینچ (m)' });
  const units = dlg.locator('[data-new-units]');
  await units.getByLabel('Number 1').fill('P-1');
  await units.getByLabel('Length').fill('12');
  const heat = units.locator('[data-unit-heat="1"]');
  await heat.getByLabel('Maker').fill('Acme Steel');
  await heat.getByLabel('Heat').fill('H-1');
  await dlg.getByLabel('Unit price').fill('100');
  await dlg.getByRole('button', { name: 'Save as draft' }).click();
  await page.locator('[data-post]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Post' }).click();
  await expect(page.locator('[data-doc-state="posted"]')).toBeVisible();

  /* pending with its heat; issuing it is refused by the server */
  await page.goto('/?lang=en#/inventory/w/w1');
  await expect(page.locator('[data-unit="P-1"] [data-quality]')).toHaveAttribute('data-quality', 'pending');
  await expect(page.locator('[data-unit="P-1"]')).toContainText('H-1');

  /* a certificate covering the heat (keyed with other case and spaces) */
  await page.locator('[data-new-certificate]').click();
  await dlg.getByLabel('Issuer').fill('Acme Steel');
  await dlg.getByLabel('Number', { exact: true }).fill('MTC-77');
  await dlg.locator('[data-cert-heats]').fill(' acme  steel; h-1; P265GH');
  await dlg.locator('[data-cert-file-input]').setInputFiles({ name: 'MTC-77.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 synthetic') });
  await expect(dlg.locator('[data-cert-file-name]')).not.toHaveAttribute('data-cert-file-name', '');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-certificate="MTC-77"]')).toContainText('H-1');
  await expect(page.locator('[data-certificate="MTC-77"] [data-cert-file]')).toHaveAttribute('href', /\/inventory\/certificates\/.+\/files\//);

  /* the storekeeper/manager sees no release; QC releases */
  await page.goto('/?lang=en#/inventory/u/u-p-1');
  await expect(page.locator('[data-heat]')).toContainText('H-1');
  await expect(page.locator('[data-unit-certificate="MTC-77"]')).toBeVisible();
  await expect(page.locator('[data-release-piece]')).toHaveCount(0);
  await role('qc');
  await page.reload();
  await expect(page.locator('[data-release-blockers]')).toHaveCount(0);
  await page.locator('[data-release-piece]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Release' }).click();
  await expect(page.locator('[data-unit-trace] [data-quality="released"]')).toBeVisible();

  /* the cut: 4500 (mark transferred) + 3500 (not) + remnant + 10 kerf; one millimetre off cannot be sent */
  await role('manager');
  await page.reload();
  await page.locator('[data-cut-piece]').click();
  const c1 = dlg.locator('[data-cut-child="1"]');
  await c1.getByLabel('mm').fill('4500');
  await c1.locator('[data-cut-marked]').check();
  await dlg.locator('[data-cut-add]').click();
  await dlg.locator('[data-cut-child="2"]').getByLabel('mm').fill('3500');
  const rem = dlg.locator('[data-cut-remnant]');
  await rem.getByLabel('mm').fill('3991');
  await rem.getByRole('checkbox').check();
  await dlg.getByLabel('Kerf (mm)').fill('10');
  await expect(dlg.locator('[data-cut-balance]')).toHaveAttribute('data-cut-balance', '1');
  await expect(dlg.getByRole('button', { name: 'Cut', exact: true })).toBeDisabled();
  await rem.getByLabel('mm').fill('3990');
  await expect(dlg.locator('[data-cut-balance]')).toHaveAttribute('data-cut-balance', '0');
  await dlg.getByRole('button', { name: 'Cut', exact: true }).click();
  await expect(page.getByText('Cut recorded; a scrap document is drafted for the loss')).toBeVisible();
  await expect(page.locator('[data-unit-children] [data-child]')).toHaveCount(4);
  await expect(page.locator('[data-child="P-1-A"] [data-quality]')).toHaveAttribute('data-quality', 'released');
  await expect(page.locator('[data-child="P-1-B"] [data-quality]')).toHaveAttribute('data-quality', 'hold');
  /* the A4 cut card: the pieces and the millimetre ledger, printed with the boxes signed by hand */
  await page.evaluate(() => { window.print = () => {}; });
  await page.locator('[data-print-cut-card]').click();
  await expect(page.locator('[data-cut-card-ledger]')).toHaveText('12,000 = 4,500 + 3,500 + 3,990 + 10 (Kerf (mm))');
  await expect(page.locator('[data-cut-card-pieces] tbody tr')).toHaveCount(3);

  /* the piece with an unverified mark: release blocked until QC verifies it */
  await role('qc');
  await page.goto('/?lang=en#/inventory/u/u-p-1-b');
  await expect(page.locator('[data-blocker="mark-unverified"]')).toBeVisible();
  await expect(page.locator('[data-release-piece]')).toBeDisabled();
  await expect(page.locator('[data-parent]')).toContainText('P-1');
  await page.locator('[data-verify-mark]').click();
  await expect(page.locator('[data-release-piece]')).toBeEnabled();
  await page.locator('[data-release-piece]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Release' }).click();
  await expect(page.locator('[data-unit-trace] [data-quality="released"]')).toBeVisible();

  /* revoking: the impact first (the heat, its pieces), then the reason; released pieces go on hold */
  await page.goto('/?lang=en#/inventory/w/w1');
  await page.locator('[data-certificate="MTC-77"] [data-revoke-certificate]').click();
  await expect(dlg.locator('[data-impact-heats]')).toHaveAttribute('data-impact-heats', '1');
  await expect(dlg.locator('[data-impact-unit="P-1-A"]')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Revoke' })).toBeDisabled();
  await dlg.getByLabel('Reason').fill('Mill withdrew the certificate');
  await dlg.getByRole('button', { name: 'Revoke' }).click();
  await expect(page.getByText('Certificate revoked; 3 pieces on hold')).toBeVisible();
  await expect(page.locator('[data-certificate="MTC-77"]')).toContainText('Revoked');
  await page.goto('/?lang=en#/inventory/u/u-p-1-a');
  await expect(page.locator('[data-unit-trace] [data-quality="hold"]')).toBeVisible();
  await expect(page.locator('[data-quality-history]')).toContainText('Certificate revoked');
});
