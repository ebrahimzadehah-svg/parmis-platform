import { expect, test, type Page } from '@playwright/test';

/* E-2a (ADR-089): vendor documents in the browser, against the mock whose rules are the real domain
   (tools/dev/mock-engineering-scenario.mjs, vendorRoutes; @pax/domain engineering-vendor). A package with the documents its
   vendor owes, what comes in waiting in the holding area, our code, the return to the vendor with its resubmission date. */

test.beforeEach(async ({ request, baseURL }) => { await request.post(`${baseURL}/api/v1/__e2e/eng/reset`); });
const pdf = { name: 'drawing.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') };
const past = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);

async function openPackage(page: Page) {
  await page.goto('/?lang=en#/eng?view=packages');
  await expect(page.getByRole('navigation', { name: 'Engineering sections' }).getByRole('button', { name: 'Vendor packages', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.locator('[data-new-package]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Purchase order').fill('PO-100');
  await dlg.getByLabel('Supplier').fill('Pump Co');
  await dlg.getByLabel('Package').fill('Process pumps');
  await dlg.getByLabel('Vendor resubmission (days)').fill('7');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-eng-package="PO-100"]')).toBeVisible();
}
async function addVdrl(page: Page, number: string, expected: string) {
  await page.locator('[data-add-vdrl]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Document number').fill(number);
  await dlg.getByLabel('Title').fill('Pump general arrangement');
  await dlg.getByLabel('Vendor\'s number').fill('PC-GA-7781');
  await dlg.getByLabel('Expected on').fill(expected);
  await dlg.getByRole('button', { name: 'Save' }).click();
}

test('a vendor package: the documents owed, late when nothing came; registered in the holding area, accepted, reviewed with our code, returned with the resubmission date', async ({ page }) => {
  await openPackage(page);
  await addVdrl(page, 'EP-ME-VD-001', past(10));
  /* the new line opens as a document; back to its package */
  await expect(page.locator('[data-eng-document="EP-ME-VD-001"]')).toBeVisible();
  await expect(page.locator('[data-doc-package]')).toContainText('PO-100');
  /* a vendor's document gets no revision typed by us: the action is to register what came in */
  await expect(page.locator('[data-new-revision]')).toHaveCount(0);
  await page.locator('[data-doc-package] a').click();
  /* ten days late (eleven once the server's day has turned) */
  await expect(page.locator('[data-vdrl-doc="EP-ME-VD-001"] [data-late]')).toHaveAttribute('data-late', /^1[01]$/);
  await expect(page.locator('[data-figure="late"]')).toHaveText('1');

  /* what came in: one line for the listed document */
  await page.locator('[data-receive]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Their transmittal number').fill('PC-T-0012');
  await dlg.locator('[data-incoming-line="1"]').getByLabel('Document', { exact: true }).selectOption({ label: 'EP-ME-VD-001 — Pump general arrangement' });
  await dlg.locator('[data-incoming-line="1"]').getByLabel('Revision').fill('a');
  await dlg.locator('[data-incoming-line="1"] input[type=file]').setInputFiles(pdf);
  await dlg.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.getByText('Registered as A-IN-0001')).toBeVisible();
  await expect(page.locator('[data-figure="holding"]')).toHaveText('1');

  /* the holding area: accepted into the register, waiting for our review */
  await page.goto('/?lang=en#/eng?view=incoming');
  await expect(page.locator('[data-hold="EP-ME-VD-001:A"]')).toBeVisible();
  await page.locator('[data-hold="EP-ME-VD-001:A"] [data-accept]').click();
  await expect(page.locator('[data-holding-empty]')).toBeVisible();
  await page.locator('[data-incoming-row="A-IN-0001"] [data-row-link]').click();
  await expect(page.locator('[data-in-line="EP-ME-VD-001:A"]')).toHaveAttribute('data-intake', 'accepted');
  await page.locator('[data-in-line="EP-ME-VD-001:A"] a').first().click();

  /* our code: one that asks for a new revision needs its comment */
  const review = page.locator('[data-vendor-review]');
  await expect(review).toBeVisible();
  await review.getByLabel('Code').selectOption('3');
  await expect(review.locator('[data-submit-review]')).toBeDisabled();
  await review.locator('[data-review-comments]').fill('Nozzle loads missing on sheet 2');
  await review.locator('[data-submit-review]').click();
  await expect(page.locator('[data-vendor-review]')).toHaveCount(0);
  await expect(page.locator('[data-revision="A"] [data-rev-code="3"]')).toContainText('Our code');
  await expect(page.getByText('Nozzle loads missing on sheet 2')).toBeVisible();

  /* back to the vendor: one return transmittal with our code, the resubmission due 7 days later */
  await page.locator('[data-go-package]').click();
  await page.locator('[data-give-back]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Sent on').fill(past(10));
  await dlg.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-returns] li')).toHaveCount(1);
  await expect(page.locator('[data-vdrl-doc="EP-ME-VD-001"] [data-our-code="3"]')).toBeVisible();
  await expect(page.locator('[data-vdrl-doc="EP-ME-VD-001"] [data-resubmit-overdue]')).toBeVisible();
  await expect(page.locator('[data-figure="overdue"]')).toHaveText('1');
  /* the return transmittal carries our codes and asks for no answer */
  await page.locator('[data-returns] a').first().click();
  await expect(page.locator('[data-return-note]')).toBeVisible();
  await expect(page.locator('[data-record-answer]')).toHaveCount(0);
  await expect(page.locator('[data-tr-line="EP-ME-VD-001"] [data-code="3"]')).toBeVisible();
});

test('a line is refused only with its reason and stays out of the register; the client\'s document for information is current at once', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=incoming');
  await page.locator('[data-register-incoming]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('From').selectOption('client');
  await dlg.getByLabel('Sender').fill('Client engineering');
  const l1 = dlg.locator('[data-incoming-line="1"]');
  await l1.getByLabel('Number').fill('cl-spec-01');
  await l1.getByLabel('Title').fill('Painting specification');
  await l1.getByLabel('Revision').fill('0');
  await l1.getByLabel('Sent for').selectOption('IFI');
  await l1.locator('input[type=file]').setInputFiles(pdf);
  await dlg.locator('[data-add-line]').click();
  const l2 = dlg.locator('[data-incoming-line="2"]');
  await l2.getByLabel('Number').fill('CL-SPEC-02');
  await l2.getByLabel('Title').fill('Insulation specification');
  await l2.getByLabel('Revision').fill('A');
  await l2.getByLabel('Sent for').selectOption('IFI');
  await l2.locator('input[type=file]').setInputFiles(pdf);
  await dlg.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(page.locator('[data-hold]')).toHaveCount(2);

  /* refused: the reason is required, nothing enters the register */
  await page.locator('[data-hold="CL-SPEC-02:A"] [data-refuse]').click();
  const rd = page.getByRole('dialog');
  await expect(rd.getByRole('button', { name: 'Refuse' })).toBeDisabled();
  await rd.getByLabel('Reason').fill('Unsigned copy, resend');
  await rd.getByRole('button', { name: 'Refuse' }).click();
  await page.locator('[data-hold="CL-SPEC-01:0"] [data-accept]').click();
  await expect(page.locator('[data-holding-empty]')).toBeVisible();
  await page.goto('/?lang=en#/eng?view=register');
  await expect(page.locator('[data-doc="CL-SPEC-01"]')).toBeVisible();
  await expect(page.locator('[data-doc="CL-SPEC-02"]')).toHaveCount(0);
  await page.locator('[data-doc="CL-SPEC-01"] [data-row-link]').click();
  await expect(page.locator('[data-revision="0"]')).toContainText('Current');
  await expect(page.locator('[data-vendor-review]')).toHaveCount(0);
  /* the refusal and its reason stay on the incoming transmittal */
  await page.goto('/?lang=en#/eng?view=incoming');
  await page.locator('[data-incoming-row="A-IN-0001"] [data-row-link]').click();
  await expect(page.locator('[data-in-line="CL-SPEC-02:A"]')).toHaveAttribute('data-intake', 'refused');
  await expect(page.locator('[data-in-line="CL-SPEC-02:A"]')).toContainText('Unsigned copy, resend');
});

test('the same revision twice on one incoming transmittal is named in the reader\'s words, line by line', async ({ page }) => {
  await openPackage(page);
  await addVdrl(page, 'EP-ME-VD-002', past(1));
  await page.locator('[data-doc-package] a').click();
  await page.locator('[data-receive]').click();
  const dlg = page.getByRole('dialog');
  for (const n of [1, 2]) {
    if (n === 2) await dlg.locator('[data-add-line]').click();
    const l = dlg.locator(`[data-incoming-line="${n}"]`);
    await l.getByLabel('Document', { exact: true }).selectOption({ label: 'EP-ME-VD-002 — Pump general arrangement' });
    await l.getByLabel('Revision').fill('A');
    await l.locator('input[type=file]').setInputFiles(pdf);
  }
  await dlg.getByRole('button', { name: 'Register', exact: true }).click();
  await expect(dlg.getByText('Document 2: the same revision appears twice')).toBeVisible();
});

test('in Persian: the packages, a package and the holding area read right to left', async ({ page }) => {
  await openPackage(page);
  await page.goto('/?lang=fa#/eng?view=packages');
  await expect(page.locator('[data-package="PO-100"]')).toBeVisible();
  await expect(page.getByText('مدارک لازم').first()).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.goto('/?lang=fa#/eng?view=incoming');
  await expect(page.getByText('محوطه‌ی انتظار').first()).toBeVisible();
});
