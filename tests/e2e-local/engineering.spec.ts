import { expect, test } from '@playwright/test';

/* ADR-089: engineering and document control in the browser, against the mock whose rules are the real domain
   (tools/dev/mock-engineering-scenario.mjs). One module, one menu; a drawing from registration to "usable for
   construction"; the client's code 3 opens a comment that blocks the next revision until answered. */

test.beforeEach(async ({ request, baseURL }) => { await request.post(`${baseURL}/api/v1/__e2e/eng/reset`); });

test('the module: one menu, the home with its figures, ring, disciplines, work and connections', async ({ page }) => {
  await page.goto('/?lang=en#/eng');
  const nav = page.getByRole('navigation', { name: 'Engineering sections' });
  await expect(nav).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
  await expect(page).toHaveURL(/project=/);
  await expect(page.locator('[data-now-line]')).toBeVisible();
  await expect(page.locator('[data-eng-home]')).toBeVisible();
  await expect(page.locator('[data-figure="with-client"]')).toHaveText('1');
  await expect(page.locator('[data-figure="construction"]')).toHaveText('1');
  await expect(page.locator('[data-eng-ring] [data-ring]')).toBeVisible();
  await expect(page.locator('[data-links] [data-flow] > svg > path')).toHaveCount(3);
  for (const [name, view] of [['Document register (MDR)', 'register'], ['Transmittals', 'transmittals'], ['Comment sheet', 'comments'], ['For construction', 'construction'], ['Project settings', 'settings']] as const) {
    await nav.getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`view=${view}`));
    await expect(nav.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
  }
});

test('a drawing from registration to usable for construction, through review, transmittals and the client\'s answers', async ({ page, baseURL }) => {
  await page.goto('/?lang=en#/eng?view=register');
  await page.locator('[data-new-doc]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Document number').fill('a-ar-dwg-010');
  await dlg.getByLabel('Title').fill('Ground floor plan');
  await dlg.getByLabel('Discipline').selectOption('AR');
  /* ADR-089: its progress drives an activity of the schedule */
  await dlg.getByLabel('Schedule activity').selectOption({ label: 'E1 — طراحی سازه' });
  await dlg.getByRole('button', { name: 'Save' }).click();
  /* the number is written in capitals; the new document opens */
  await expect(page.locator('[data-eng-document="A-AR-DWG-010"]')).toBeVisible();
  await expect(page.locator('[data-not-usable="not-issued"]')).toBeVisible();
  await expect(page.locator('[data-doc-activity]')).toContainText('E1');

  /* revision A with its file */
  await page.locator('[data-new-revision]').click();
  await expect(page.getByRole('dialog').getByLabel('Revision code')).toHaveValue('A');
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'A-AR-DWG-010-A.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await page.getByRole('dialog').getByRole('button', { name: 'Save the revision' }).click();
  await expect(page.locator('[data-revision="A"]')).toBeVisible();
  await page.locator('[data-submit]').click();
  await expect(page.locator('[data-status="internal-review"]').first()).toBeVisible();

  /* the approval engine approves (lead, then project manager); the revision waits for a transmittal */
  const docId = (await page.url()).split('/').pop()!;
  const revs = await (await page.request.get(`${baseURL}/api/v1/engineering/documents/${docId}`)).json();
  await page.request.post(`${baseURL}/api/v1/__e2e/eng/approve/${revs.revisions[0].id}`);
  await page.reload();
  await expect(page.locator('[data-status="ready"]').first()).toBeVisible();

  /* a transmittal for approval: numbered when sent, 14 days to answer */
  await page.goto('/?lang=en#/eng?view=transmittals');
  await expect(page.locator('[data-ready]')).toContainText('A-AR-DWG-010');
  await page.locator('[data-new-transmittal]').click();
  await page.getByRole('dialog').getByLabel('To').fill('Client engineering');
  await page.getByRole('dialog').getByLabel('Purpose').selectOption('IFA');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-eng-transmittal="draft"]')).toBeVisible();
  await page.locator('[data-send]').click();
  /* sent yesterday, so the 14 days to answer have not run out whatever day the test runs (a fixed date aged into overdue) */
  const y = new Date(Date.now() - 86_400_000);
  await page.getByRole('dialog').getByLabel('Sent on').fill(`${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`);
  await page.getByRole('dialog').getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-eng-transmittal="A-TR-0002"]')).toBeVisible();
  await expect(page.locator('[data-tr-state="sent"]')).toBeVisible();

  /* the client answers 3 with a comment: it goes to the comment sheet and blocks the next revision */
  await page.locator('[data-record-answer]').click();
  const ans = page.getByRole('dialog');
  await ans.getByLabel('Code A-AR-DWG-010').selectOption('3');
  await ans.getByLabel('Client\'s comment (goes to the comment sheet)').fill('Stair width below the code');
  await ans.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-code="3"]')).toBeVisible();
  await page.locator('[data-tr-line="A-AR-DWG-010"] a').click();
  await expect(page.locator('[data-status="revise-resubmit"]').first()).toBeVisible();
  await expect(page.locator('[data-comment-state="open"]')).toHaveCount(1);
  await page.locator('[data-new-revision]').click();
  await expect(page.getByRole('dialog').getByLabel('Revision code')).toHaveValue('B');
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'B.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await page.getByRole('dialog').getByRole('button', { name: 'Save the revision' }).click();
  await page.locator('[data-submit]').click();
  await expect(page.getByText('Answer every comment of the previous revision first')).toBeVisible();

  /* answered, then B goes to review, is approved and issued for construction: A is superseded */
  await page.locator('[data-answer-comment]').click();
  await page.getByRole('dialog').getByLabel('Answer').fill('Stair widened to 1.20 m');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-comment-state="answered"]')).toHaveCount(1);
  await page.locator('[data-submit]').click();
  const revs2 = await (await page.request.get(`${baseURL}/api/v1/engineering/documents/${docId}`)).json();
  await page.request.post(`${baseURL}/api/v1/__e2e/eng/approve/${revs2.revisions.at(-1).id}`);
  await page.goto('/?lang=en#/eng?view=transmittals');
  await page.locator('[data-new-transmittal]').click();
  await page.getByRole('dialog').getByLabel('To').fill('Client engineering');
  await page.getByRole('dialog').getByLabel('Purpose').selectOption('IFC');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.locator('[data-send]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-eng-transmittal="A-TR-0003"]')).toBeVisible();

  /* waiting for the client's approval, then usable for construction */
  await page.goto('/?lang=en#/eng?view=construction');
  await expect(page.locator('[data-construction-doc="A-AR-DWG-010"]')).toHaveAttribute('data-usable', 'no');
  await page.goto('/?lang=en#/eng?view=transmittals');
  await page.locator('[data-transmittal="A-TR-0003"] [data-row-link]').click();
  await page.locator('[data-record-answer]').click();
  await page.getByRole('dialog').getByLabel('Code A-AR-DWG-010').selectOption('1');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.goto('/?lang=en#/eng?view=construction');
  await expect(page.locator('[data-construction-doc="A-AR-DWG-010"]')).toHaveAttribute('data-usable', 'yes');
  await expect(page.locator('[data-construction-doc="A-AR-DWG-010"]')).toContainText('rev. B');
  await page.goto(`/?lang=en#/eng/doc/${docId}`);
  await expect(page.locator('[data-revision="A"]')).toContainText('Superseded');
  // DEF-060: the history names each step in the reader's words, never the stored key
  await expect(page.locator('[data-history]')).toContainText('Registered');
  await expect(page.locator('[data-history]')).toContainText('Sent for internal review');
  await expect(page.locator('[data-history]')).not.toContainText(' register ');
});

test('the register keeps its filters in the address and every row opens from the keyboard', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=register&disc=ME');
  await expect(page.locator('[data-doc]')).toHaveCount(1);
  const link = page.locator('[data-doc="A-ME-SPC-002"] [data-row-link]');
  await link.focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-eng-document="A-ME-SPC-002"]')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/disc=ME/);
  await expect(page.locator('[data-doc]')).toHaveCount(1);
});

test('the module in Persian and French: labels of the codes and states are translated', async ({ page }) => {
  for (const [lang, txt] of [['fa', 'نزد کارفرما'], ['fr', 'Chez le client']] as const) {
    await page.goto(`/?lang=${lang}#/eng?view=register`);
    await expect(page.locator('[data-doc="A-ME-SPC-002"] [data-status]')).toContainText(txt);
  }
});

test('the project\'s client codes: an owner\'s A-E set, and the answer form offers exactly those codes', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=settings');
  await expect(page.locator('[data-code-row]')).toHaveCount(5);
  await page.locator('[data-code-preset]').selectOption('abcde');
  await expect(page.locator('[data-code-row="E"]')).toBeVisible();
  /* E means "review not required": the work may proceed and it counts as approval */
  await expect(page.locator('[data-code-row="E"]').getByLabel('Work may proceed')).toBeChecked();
  await expect(page.locator('[data-code-row="E"]').getByLabel('Counts as approval')).toBeChecked();
  /* the EXPRO drawing table: issued for construction is 80% */
  await page.locator('[data-credit-preset]').selectOption('expro-drawing');
  await expect(page.locator('[data-credit-row="default"]').getByLabel('For construction All types')).toHaveValue('80');
  await page.locator('[data-save-settings]').click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  /* the transmittal with the client offers A..E, not 1..4 */
  await page.goto('/?lang=en#/eng?view=transmittals');
  await page.locator('[data-transmittal="A-TR-0001"] [data-row-link]').click();
  await page.locator('[data-record-answer]').click();
  const opts = await page.getByRole('dialog').getByLabel('Code A-ME-SPC-002').locator('option').allTextContents();
  expect(opts.slice(1).map((o) => o.split(' ')[0])).toEqual(['A', 'B', 'C', 'D', 'E']);
});

test('a code set that stops the work while counting as approval is refused with its reason', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=settings');
  const first = page.locator('[data-code-row="1"]');
  await first.getByLabel('Work may proceed').uncheck();
  await page.locator('[data-save-settings]').click();
  await expect(page.locator('[data-eng-settings] [role="alert"]')).toBeVisible();
});

test('the register to Excel and back: download, then import with a preview that names each problem row', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=register');
  const dl = page.waitForEvent('download');
  await page.locator('[data-export-mdr]').click();
  expect((await dl).suggestedFilename()).toBe('MDR-A.xlsx');
  /* a sheet as a document controller keeps it: Persian headers, one new drawing, one already in the project, one bad row */
  const { writeXlsx } = await import('../../packages/domain/src/io/xlsx');
  const xlsx = writeXlsx([{ name: 'MDR', rows: [
    ['شماره مدرک', 'عنوان', 'رشته', 'نوع', 'کد فعالیت'],
    ['A-CV-DWG-020', 'نقشه‌ی محوطه', 'CV', 'نقشه', 'E1'],
    ['A-ST-DWG-001', 'Already there', 'ST', 'drawing', ''],
    ['A-CV-DWG-021', 'Bad type', 'CV', 'poster', ''],
  ] }]);
  await page.locator('[data-import-mdr]').click();
  await page.locator('[data-import-file]').setInputFiles({ name: 'mdr.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(xlsx) });
  await expect(page.locator('[data-will-create]')).toHaveText('1');
  await expect(page.locator('[data-exists]')).toHaveText('1');
  await expect(page.locator('[data-issue-list]')).toContainText('Row 4');
  await page.getByRole('dialog').getByRole('button', { name: 'Import 1 documents' }).click();
  await expect(page.locator('[data-doc="A-CV-DWG-020"]')).toBeVisible();
});

test('the transmittal prints on A4 with its lines and the receipt boxes', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=transmittals');
  await page.locator('[data-transmittal="A-TR-0001"] [data-row-link]').click();
  await expect(page.locator('[data-eng-transmittal="A-TR-0001"]')).toBeVisible();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('[data-print-lines]')).toBeVisible();
  await expect(page.locator('[data-print-lines]')).toContainText('A-ME-SPC-002');
  await expect(page.getByText('Received by (name, date, signature)')).toBeVisible();
});

test('the client\'s reviewer in PAX: the project\'s option, a transmittal sent in PAX, answered by the reviewer, signed', async ({ page, baseURL }) => {
  /* without the option, "in PAX" is not offered */
  await page.goto('/?lang=en#/eng?view=settings');
  await page.locator('[data-external-review]').check();
  await page.locator('[data-save-settings]').click();
  await expect(page.getByText('Settings saved')).toBeVisible();
  /* an approved revision sent in PAX */
  await page.goto('/?lang=en#/eng?view=register');
  await page.locator('[data-doc="A-ME-SPC-002"] [data-row-link]').click();
  await page.locator('[data-new-revision]').click();
  await page.getByRole('dialog').locator('input[type=file]').setInputFiles({ name: 'B.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
  await page.getByRole('dialog').getByRole('button', { name: 'Save the revision' }).click();
  await page.locator('[data-submit]').click();
  const docId = page.url().split('/').pop()!;
  const det = await (await page.request.get(`${baseURL}/api/v1/engineering/documents/${docId}`)).json();
  await page.request.post(`${baseURL}/api/v1/__e2e/eng/approve/${det.revisions.at(-1).id}`);
  await page.goto('/?lang=en#/eng?view=transmittals');
  await page.locator('[data-new-transmittal]').click();
  await page.getByRole('dialog').getByLabel('To').fill('Client review team');
  await expect(page.getByRole('dialog').getByLabel('Sent by')).toHaveValue('pax');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.locator('[data-send]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-tr-state="sent"]')).toBeVisible();
  /* the reviewer's page: the transmittal, its file, the answer with a comment */
  await page.goto('/?lang=en#/eng/review');
  await page.locator('[data-review-item="A-TR-0002"] [data-row-link]').click();
  await expect(page.locator('[data-review-line="A-ME-SPC-002"]')).toBeVisible();
  await page.getByLabel('Code A-ME-SPC-002').selectOption('2');
  await page.getByLabel('Comment (optional) A-ME-SPC-002').fill('Duct sizes to be confirmed');
  await page.locator('[data-review-submit]').click();
  await expect(page.locator('[data-review-line="A-ME-SPC-002"]')).toContainText('Approved with comments');
  /* back in the document: the answer is signed in the reviewer's own session */
  await page.goto(`/?lang=en#/eng/doc/${docId}`);
  await expect(page.locator('[data-signature="client-answer"]')).toContainText('in their own session');
});
