/* Library C-2 in the browser: forms are an available category; a ready-made form's preview shows its fields (sections
   as headings, required ones marked) in the reader's language, and says it is adopted on first use. */
import { expect, test } from '@playwright/test';

for (const [lang, title, field, note, kind] of [
  ['en', 'Leave request', 'Leave type', 'adopted from PAX automatically the first time', 'Choice'],
  ['fa', 'درخواست مرخصی', 'نوع مرخصی', 'بار اول که کسی در شرکت شما آن را پر کند', 'انتخابی'],
] as const) {
  test(`a library form shows its fields in ${lang}`, async ({ page }) => {
    await page.goto(`/?lang=${lang}#/library`);
    const card = page.locator('[data-library-item="form.leave"]');
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toContainText(title);
    await card.getByRole('button').last().click();
    const preview = page.locator('[data-library-preview="form.leave"]');
    await expect(preview).toBeVisible();
    const fields = preview.locator('[data-library-form-fields]');
    await expect(fields).toContainText(field);
    /* the kind of each field in the reader's language, not the internal name */
    await expect(fields).toContainText(kind);
    await expect(fields).not.toContainText('select');
    await expect(fields.locator('li')).toHaveCount(5);
    await expect(preview).toContainText(note);
    await page.screenshot({ path: test.info().outputPath(`library-form-${lang}.png`) });
  });
}

/* C-3b: before taking a newer PAX version, the Library Manager sees what it changes */
test('taking a newer version shows what it adds and changes before confirming', async ({ page }) => {
  await page.goto('/?lang=en#/library?view=mine');
  await page.getByRole('button', { name: /Take version 2/ }).first().click();
  const pv = page.locator('[data-library-update-preview]');
  await expect(pv.locator('[data-diff="added"]')).toContainText('Surface porosity within the acceptance level');
  await expect(pv.locator('[data-diff="changed"]')).toContainText('Undercut within the acceptance level');
  await expect(pv.locator('[data-missing-roles]')).toHaveCount(0);
  await expect(page.getByRole('dialog').getByRole('button', { name: /Take version 2/ })).toBeEnabled();
});

/* C-3b and AUD-LIB-004 in the page: a version that needs a role the company lacks cannot be taken; a recalled version
   the company adopted says so, with its reason */
test('a version that needs a missing role cannot be taken, and a recalled template says so with its reason', async ({ page }) => {
  await page.goto('/?lang=en#/library?view=mine');
  await expect(page.locator('[data-recalled]')).toContainText('Guardrail height check was wrong');
  const flight = page.locator('[data-in-flight]');
  await expect(flight).toContainText('(23)');
  await expect(flight.getByRole('button')).toHaveCount(20);
  await expect(flight).toContainText('and 3 more');
  await flight.getByRole('button', { name: 'QC-CHK-001' }).click();
  await expect(page).toHaveURL(/#\/quality\/checklist\/c1/);
  await page.goto('/?lang=en#/library?view=mine');
  await page.getByRole('button', { name: /Take version 2/ }).nth(1).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-missing-roles]')).toContainText('legal-counsel');
  await expect(dlg.locator('[data-diff="added"]')).toContainText('Legal review');
  await expect(dlg.getByRole('button', { name: /Take version 2/ })).toBeDisabled();
});

/* ADR-056: the leave register in the page: the views, a person without an account kept by name, a cancelled leave, and
   the link to its form */
test('the leave register lists approved leave with its form, a cancelled one marked, by view', async ({ page }) => {
  await page.goto('/?lang=en#/leave?view=all');
  const table = page.locator('[data-leave-table]');
  await expect(table.locator('[data-leave-row]')).toHaveCount(2);
  await expect(table).toContainText('Sara Karimi');
  await expect(table).toContainText('Reza Ahmadi (site worker)');
  await expect(table).toContainText('Annual leave');
  await expect(table.locator('[data-leave-row]').nth(1)).toContainText('Cancelled');
  await page.getByRole('button', { name: 'LV-0007' }).click();
  await expect(page).toHaveURL(/#\/forms\/f-lv1/);
});

/* ADR-057: the employee records: with and without an account, the line manager, adding a worker without an account */
test('the employee records list people with and without an account; HR adds a worker without one', async ({ page }) => {
  await page.goto('/?lang=en#/employees');
  const table = page.locator('[data-employees]');
  await expect(table.locator('[data-employee="Reza Ahmadi (site worker)"]')).toContainText('No account');
  await expect(table.locator('[data-employee="Sara Karimi"]')).toContainText('Has an account');
  await page.locator('[data-add-employee]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Full name').fill('Ali Rostami');
  await dlg.getByLabel(/Staff code/).fill('W-018');
  let sent: unknown = null;
  await page.route('**/v1/staff/employees', async (r) => { if (r.request().method() === 'POST') { sent = r.request().postDataJSON(); await r.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"x"}' }); } else await r.fallback(); });
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent).toMatchObject({ fullName: 'Ali Rostami', staffCode: 'W-018' });
});

/* ADR-057 H-1: my balance; HR's balances (a negative one marked), a correction with its reason; the draft rule */
test('leave balances: mine, everyone\'s for HR with a correction, and the draft leave rule', async ({ page }) => {
  await page.goto('/?lang=en#/leave');
  await expect(page.locator('[data-balance="annual"]')).toContainText('9');
  await expect(page.locator('[data-my-balance]')).toContainText('not confirmed this rule yet');
  await page.goto('/?lang=en#/leave?view=balances');
  const worker = page.locator('[data-balance-row="Reza Ahmadi (site worker)"]');
  await expect(worker.locator('td.text-danger')).toContainText('-2.8');
  await expect(page.locator('[data-rule="annual"]')).toContainText('Draft');
  let sent: unknown = null;
  await page.route('**/v1/staff/leave/adjustments', async (r) => { sent = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await worker.getByRole('button', { name: 'Opening balance or correction' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel(/Days/).fill('6');
  await dlg.getByLabel('Reason').fill('Balance from the paper register');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => sent).toMatchObject({ person: 'emp:00000000-0000-7000-8000-0000000000e1', type: 'annual', kind: 'opening', days: 6, reason: 'Balance from the paper register' });
});

/* ADR-058: the attendance month (statuses, a conflict marked) and the daily entry (exceptions only, sent) */
test('attendance: the month shows each day and marks a conflict; the daily entry sends the exceptions', async ({ page }) => {
  await page.goto('/?lang=en#/attendance?view=all&month=2027-03');
  const sara = page.locator('[data-attendance-row="Sara Karimi"]');
  await expect(sara.locator('[data-day="2027-03-05"]')).toHaveAttribute('data-conflict', 'absent-but-reported');
  await expect(sara.locator('[data-day="2027-03-10"]')).toHaveAttribute('data-status', 'leave');
  await expect(page.locator('[data-attendance-row="Reza Ahmadi (site worker)"] [data-day="2027-03-03"]')).toHaveAttribute('data-status', 'absent');
  await page.goto('/?lang=en#/attendance?view=entry');
  let sent: unknown = null;
  await page.route('**/v1/hr/attendance/sheet', async (r) => { if (r.request().method() === 'PUT') { sent = r.request().postDataJSON(); await r.fulfill({ status: 204 }); } else await r.fallback(); });
  await page.getByLabel('Status · Reza Ahmadi (site worker)').selectOption('sick');
  await page.locator('[data-save-attendance]').click();
  await expect.poll(() => (sent as { lines?: { ref: string; kind: string; hours: number | null }[] } | null)?.lines).toEqual([
    { ref: 'u2', kind: 'present', hours: 8 }, { ref: 'emp:00000000-0000-7000-8000-0000000000e1', kind: 'sick', hours: null },
  ]);
});

/* ADR-059: monthly time: a month with a conflict cannot be approved; another is approved (sent) */
test('monthly time: a month with conflicts cannot be approved; another month is approved', async ({ page }) => {
  await page.goto('/?lang=en#/attendance?view=months&month=2027-03');
  await expect(page.locator('[data-month-row="Sara Karimi"]').getByRole('button', { name: 'Approve the month' })).toBeDisabled();
  let sent: unknown = null;
  await page.route('**/v1/hr/months/approve', async (r) => { sent = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-month-row="Reza Ahmadi (site worker)"]').getByRole('button', { name: 'Approve the month' }).click();
  await expect.poll(() => sent).toEqual({ month: '2027-03', person: 'emp:00000000-0000-7000-8000-0000000000e1' });
  await expect(page.locator('[data-month-row="Reza Ahmadi (site worker)"]')).toContainText('6');
});

/* ADR-060: time-clock import: the last mapping is the starting point; the file is previewed (rows rejected with their
   line, the unknown badge named), then imported with the same mapping; a changed mapping needs a new preview; a badge
   is assigned; an earlier import shows its rejected rows */
test('time clock: preview, then import; a changed mapping needs a new preview; badges and rejected rows', async ({ page }) => {
  await page.goto('/?lang=en#/attendance?view=clock');
  await expect(page.getByLabel('Separator')).toHaveValue(';');
  await expect(page.getByLabel('Code for in')).toHaveValue('E');
  await expect(page.locator('[data-clock-import]')).toBeDisabled();
  await page.locator('[data-clock-file]').setInputFiles({ name: 'march.csv', mimeType: 'text/csv', buffer: Buffer.from('badge;date;time;dir\n101;20/03/2027;08:00;E\n101;20/03/2027;16:30;S\n999;20/03/2027;08:00;E\n101;BAD;08:00;E\n') });
  await expect(page.locator('[data-clock-head]')).toContainText('march.csv');
  const bodies: { url: string; body: { fileName: string; mapping: { delimiter: string; inCode: string } } }[] = [];
  page.on('request', (r) => { if (r.url().includes('/hr/clock/') && r.method() === 'POST') bodies.push({ url: r.url(), body: r.postDataJSON() }); });
  await page.locator('[data-clock-preview]').click();
  await expect(page.locator('[data-clock-result="preview"]')).toBeVisible();
  await expect(page.locator('[data-clock-rejects]')).toContainText('unreadable date');
  await expect(page.locator('[data-clock-rejects]')).toContainText('5');
  await expect(page.locator('[data-clock-unknown]')).toContainText('999');
  await expect(page.locator('[data-clock-loose]')).toContainText('in without out');
  /* a changed mapping: the preview no longer stands */
  await page.getByLabel('Code for in').fill('I');
  await expect(page.locator('[data-clock-import]')).toBeDisabled();
  await page.getByLabel('Code for in').fill('E');
  await page.locator('[data-clock-preview]').click();
  await page.locator('[data-clock-import]').click();
  await expect(page.locator('[data-clock-result="imported"]')).toBeVisible();
  await expect(page.locator('[data-clock-import]')).toBeDisabled();
  expect(bodies.map((b) => b.url.replace(/.*\/hr\/clock\//, ''))).toEqual(['preview', 'preview', 'imports']);
  expect(bodies[2]!.body).toMatchObject({ fileName: 'march.csv', mapping: { delimiter: ';', inCode: 'E' } });
  /* the unknown badge is assigned */
  let badge: unknown = null;
  await page.route('**/v1/hr/clock/badges', async (r) => { if (r.request().method() === 'PUT') { badge = r.request().postDataJSON(); await r.fulfill({ status: 204 }); } else await r.fallback(); });
  await page.getByLabel('Person · 999').selectOption({ label: 'Reza Ahmadi (site worker)' });
  await expect.poll(() => badge).toEqual({ badge: '999', ref: 'emp:00000000-0000-7000-8000-0000000000e1' });
  /* a new badge */
  await page.getByLabel('New badge', { exact: true }).fill('A-7');
  await page.getByLabel('Person · New badge').selectOption({ label: 'Sara Karimi' });
  await expect.poll(() => badge).toEqual({ badge: 'A-7', ref: 'u2' });
  /* an earlier import's rejected rows */
  await page.locator('[data-import-row="february.csv"]').getByRole('button', { name: 'Rejected rows' }).click();
  await expect(page.locator('[data-import-rejects]')).toContainText('31/02/2027');
  await page.locator('[data-import-row="february.csv"]').getByRole('button', { name: 'Hide' }).click();
  await expect(page.locator('[data-import-rejects]')).toHaveCount(0);
});
