/* Library C-2 in the browser: forms are an available category; a ready-made form's preview shows its fields (sections
   as headings, required ones marked) in the reader's language, and says it is adopted on first use. */
import { expect, test } from '@playwright/test';

/* ADR-078: a part of finance is opened through its module in the side menu (the module opens when it is closed) */
/* ADR-082: the finance menu is the side menu itself, every section listed under its group */
async function financeView(page: import('@playwright/test').Page, group: string, view: string) {
  const nav = page.getByRole('navigation', { name: 'Finance sections' });
  await expect(nav.locator('[data-nav-group]').filter({ hasText: group }).first()).toBeVisible();
  await nav.getByRole('button', { name: view, exact: true }).click();
}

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
  /* AUD-001: 25 records across two recalled versions: one group per version, each with its own reason and count, a
     short preview, and every record reachable page by page with no loss and no repetition */
  const v1 = page.locator('[data-recall-version="1"]'); const v2 = page.locator('[data-recall-version="2"]');
  await expect(v1).toContainText('Guardrail height check was wrong');
  await expect(v2).toContainText('Toe-board check missing');
  await expect(v1.locator('[data-in-flight]')).toContainText('(20)');
  await expect(v2.locator('[data-in-flight]')).toContainText('(5)');
  await expect(v1.locator('[data-in-flight] li')).toHaveCount(5);
  await expect(v2.locator('[data-recall-more]')).toHaveCount(0);
  await v1.locator('[data-recall-more]').click();
  await expect(v1.locator('[data-in-flight] li')).toHaveCount(20);
  await expect(v1.locator('[data-recall-more]')).toHaveCount(0);
  const labels = await page.locator('[data-in-flight] li').allTextContents();
  expect(labels.length).toBe(25);
  expect(new Set(labels).size).toBe(25);
  await v1.getByRole('link', { name: 'QC-CHK-020' }).click();
  await expect(page).toHaveURL(/#\/quality\/checklist\/c20/);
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

/* ADR-061: attendance exceptions: every reason of a day and what each source says; the line manager decides with a
   reason (sent with the hours); the person's explanation is saved; a stale decision is marked; settled days on request */
test('exceptions: every reason, the sources, a decision with its reason, an explanation, a stale decision, settled days', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/hr/exceptions?')) urls.push(r.url()); });
  await page.goto('/?lang=en#/attendance?view=exceptions&month=2027-03');
  const sara = page.locator('[data-exception="Sara Karimi|2027-03-05"]');
  await expect(sara.locator('[data-reason]')).toHaveCount(2);
  await expect(sara.locator('[data-reason="hours-differ"]')).toBeVisible();
  await expect(sara.locator('[data-sources]')).toContainText('Present · 8 h');
  await expect(sara.locator('[data-sources]')).toContainText('1 · 6 h');
  await expect(sara.locator('[data-explanation]')).toContainText('Called in for the pour');
  await expect(sara.getByRole('button', { name: 'Explain' })).toHaveCount(0);
  let decided: unknown = null;
  await page.route('**/v1/hr/exceptions/decision', async (r) => { decided = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await sara.getByRole('button', { name: 'Decide' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Hours').fill('7');
  const submit = dlg.getByRole('button', { name: 'Decide' });
  await expect(submit).toBeDisabled();
  await dlg.getByLabel('Reason (required)').fill('Worked the pour, confirmed by the foreman');
  await submit.click();
  await expect.poll(() => decided).toEqual({ ref: 'u2', date: '2027-03-05', status: 'present', hours: 7, reason: 'Worked the pour, confirmed by the foreman' });
  /* the stale decision and the person's explanation */
  const reza = page.locator('[data-exception="Reza Ahmadi (site worker)|2027-03-09"]');
  await expect(reza.locator('[data-decision]')).toContainText('no longer applies');
  let explained: unknown = null;
  await page.route('**/v1/hr/exceptions/explanation', async (r) => { explained = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await reza.getByRole('button', { name: 'Explain' }).click();
  await page.getByRole('dialog').getByLabel('Explanation').fill('Left by the back gate, no reader there');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => explained).toEqual({ ref: 'emp:00000000-0000-7000-8000-0000000000e1', date: '2027-03-09', text: 'Left by the back gate, no reader there' });
  /* settled days on request; my own scope */
  await page.locator('[data-show-settled]').check();
  await expect(page.locator('[data-exception="Sara Karimi|2027-03-12"] [data-settled]')).toBeVisible();
  await page.getByRole('radiogroup', { name: 'Attendance exceptions' }).getByRole('radio', { name: 'My days' }).click();
  await expect.poll(() => urls.some((u) => u.includes('view=mine') && u.includes('settled=1'))).toBe(true);
});

/* ADR-062: the two stages of the month: the manager's approval and HR's payroll certification (sent); the export versions */
test('monthly time: a month approved by the manager is certified for payroll; the export versions are listed', async ({ page }) => {
  await page.goto('/?lang=en#/attendance?view=months&month=2027-03');
  const ali = page.locator('[data-month-row="Ali Rahimi"]');
  await expect(ali).toContainText('Approved');
  await expect(ali).toContainText('Not certified');
  await expect(page.locator('[data-month-row="Sara Karimi"] [data-certify]')).toHaveCount(0);
  let sent: unknown = null;
  await page.route('**/v1/hr/months/certify', async (r) => { sent = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await ali.locator('[data-certify]').click();
  await expect.poll(() => sent).toEqual({ month: '2027-03', person: 'u3' });
  await expect(page.locator('[data-exports] [data-export-no]')).toHaveCount(2);
  await expect(page.locator('[data-export-no="2"]')).toContainText('Version 2');
});

/* ADR-063: shifts (a night shift's planned hours), an assignment from a date to a cost centre (sent), the allocation */
test('shifts: a new night shift, an assignment to a cost centre from a date, the month\'s allocation', async ({ page }) => {
  await page.goto('/?lang=en#/attendance?view=shifts');
  await expect(page.locator('[data-shift-row="N"]')).toContainText('8');
  let shift: unknown = null;
  await page.route('**/v1/hr/shifts', async (r) => { if (r.request().method() === 'POST') { shift = r.request().postDataJSON(); await r.fulfill({ status: 200, body: '{"id":"x"}', contentType: 'application/json' }); } else await r.fallback(); });
  await page.locator('[data-new-shift]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Code').fill('E');
  await dlg.getByLabel('Name').fill('Evening');
  await dlg.getByLabel('Start').fill('14:00');
  await dlg.getByLabel('End').fill('23:00');
  await dlg.getByLabel('Break (min)').fill('60');
  await expect(dlg).toContainText('Planned hours: 8');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => shift).toEqual({ id: null, code: 'E', name: 'Evening', start: '14:00', end: '23:00', breakMinutes: 60, active: true, expectedVersion: null });
  let asg: unknown = null;
  await page.route('**/v1/hr/assignments', async (r) => { if (r.request().method() === 'PUT') { asg = r.request().postDataJSON(); await r.fulfill({ status: 204 }); } else await r.fallback(); });
  await expect(page.locator('[data-assignment-row="Sara Karimi"]')).toContainText('EPC-01');
  await page.locator('[data-assignment-row="Reza Ahmadi (site worker)"]').getByRole('button', { name: 'Assign' }).click();
  const a = page.getByRole('dialog');
  await a.getByLabel('From').fill('2027-04-01');
  await a.getByLabel('Shift').selectOption({ label: 'N · Night' });
  await a.getByLabel('Hours go to').selectOption('cc');
  await expect(a.getByRole('button', { name: 'Save' })).toBeDisabled();
  await a.getByLabel('Cost centre').fill('WORKSHOP');
  await a.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => asg).toEqual({ ref: 'emp:00000000-0000-7000-8000-0000000000e1', from: '2027-04-01', shiftId: '00000000-0000-7000-8000-0000000000s2', projectId: null, costCenter: 'WORKSHOP' });
  /* ADR-084: the HR pages are in the HR menu (one menu) */
  await page.getByRole('navigation', { name: 'Human resources sections' }).getByRole('button', { name: 'Allocation', exact: true }).click();
  const sara = page.locator('[data-allocation-row="Sara Karimi"]');
  await expect(sara).toContainText('+6');
  await expect(sara.locator('[data-line="cc:WS"]')).toContainText('32');
  await expect(page.locator('[data-allocation-row="Reza Ahmadi (site worker)"] [data-line="unassigned"]')).toContainText('Unassigned');
});

/* ADR-064: treasury: the banks with their posted balances, a receipt recorded (sent), a cheque deposited (sent with its
   bank and version), a cheque's history, only allowed steps offered */
test('treasury: balances, a receipt, a cheque deposited, its history and its allowed steps', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Receipts and payments', 'Treasury');
  await expect(page.locator('[data-treasury-row="B01"] [data-balance]')).toContainText('11,100,000');
  let txn: unknown = null;
  await page.route('**/v1/finance/entities/le1/treasury/txns', async (r) => { if (r.request().method() === 'POST') { txn = r.request().postDataJSON(); await r.fulfill({ status: 201, body: '{"id":"x","voucherId":"v9"}', contentType: 'application/json' }); } else await r.fallback(); });
  await page.locator('[data-new-receipt]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Date').fill('2026-05-12');
  await dlg.getByLabel('Account credited').fill('111201');
  await dlg.getByLabel('Detail (party)').fill('C-010');
  await expect(dlg.getByRole('button', { name: 'Record' })).toBeDisabled();
  await dlg.getByLabel('Amount').fill('1,250,000');
  await dlg.getByLabel('Reference').fill('INV-12');
  await dlg.getByRole('button', { name: 'Record' }).click();
  await expect.poll(() => txn).toEqual({ kind: 'receipt', date: '2026-05-12', treasuryId: '00000000-0000-7000-8000-0000000000b1', toTreasuryId: null, counterAccount: '111201', counterDetails: ['C-010'], amount: '1250000', method: 'transfer', reference: 'INV-12', description: null });
  await financeView(page, 'Receipts and payments', 'Cheques');
  const ch77 = page.locator('[data-cheque-row="CH-77"]');
  await expect(ch77.locator('[data-step]')).toHaveCount(2);
  await expect(ch77.locator('[data-step="deposit"]')).toHaveCount(0);
  await ch77.getByRole('button', { name: 'CH-77' }).click();
  await expect(page.locator('[data-cheque-history]')).toContainText('Deposited');
  let step: unknown = null;
  await page.route('**/v1/finance/cheques/*/step', async (r) => { step = r.request().postDataJSON(); await r.fulfill({ status: 200, body: '{"state":"in-collection","voucherId":"v9"}', contentType: 'application/json' }); });
  await page.locator('[data-cheque-row="CH-80"] [data-step="deposit"]').click();
  const sd = page.getByRole('dialog');
  await sd.getByLabel('Date').fill('2026-05-15');
  await sd.getByRole('button', { name: 'Deposit' }).click();
  await expect.poll(() => step).toEqual({ step: 'deposit', date: '2026-05-15', treasuryId: '00000000-0000-7000-8000-0000000000b1', endorseeAccount: null, endorseeDetails: [], note: null, expectedVersion: 1 });
});

/* ADR-065: reconciliation: the difference against the statement balance typed; a statement line matched by hand with a
   book line (sent); a statement previewed (its rejected row with its line) then imported */
test('bank reconciliation: the difference, a match by hand, a statement previewed then imported', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Receipts and payments', 'Bank reconciliation');
  await page.getByLabel('Statement balance').fill('11,450,000');
  await expect(page.locator('[data-rec-difference]')).toContainText('0');
  await page.getByLabel('Statement balance').fill('11400000');
  await expect(page.locator('[data-rec-difference]')).toContainText('-50,000');
  let pair: unknown = null;
  await page.route('**/v1/finance/entities/le1/banks/*/match', async (r) => { pair = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await expect(page.locator('[data-match]')).toHaveCount(0);
  await page.locator('[data-statement-line="-400000"] input[type=checkbox]').check();
  await page.locator('[data-book-line="-400000"] input[type=checkbox]').check();
  await page.locator('[data-match]').click();
  await expect.poll(() => pair).toEqual({ statementLineId: '00000000-0000-7000-8000-0000000000s8', voucherLineId: '00000000-0000-7000-8000-0000000000k1' });
  const bodies: string[] = [];
  page.on('request', (r) => { if (r.url().includes('/statement') && r.method() === 'POST') bodies.push(r.url().endsWith('/preview') ? 'preview' : 'import'); });
  await expect(page.locator('[data-statement-import]')).toBeDisabled();
  await page.locator('[data-statement-file]').setInputFiles({ name: 'may.csv', mimeType: 'text/csv', buffer: Buffer.from('date,amount,description,reference\n2026-05-05,3000000,Transfer,INV-9\n') });
  await page.locator('[data-statement-preview]').click();
  await expect(page.locator('[data-statement-rejects]')).toContainText('unreadable date');
  await page.locator('[data-statement-import]').click();
  await expect(page.locator('[data-statement-result="imported"]')).toContainText('Matched: 3');
  expect(bodies).toEqual(['preview', 'import']);
});

/* ADR-066: a sales invoice written with the totals the server will compute (VAT on a line, retention and insurance),
   sent; a draft issued with its version; a party's bank change approved by another person; the aging by bucket */
test('invoices: totals while writing, a draft issued, a bank change approved, the aging', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Sales and purchases', 'Invoices');
  await expect(page.locator('[data-invoice-row="IPC-3"]')).toContainText('26,350,000');
  let sent: unknown = null;
  await page.route('**/v1/finance/entities/le1/invoices', async (r) => { if (r.request().method() === 'POST') { sent = r.request().postDataJSON(); await r.fulfill({ status: 201, body: '{"id":"x"}', contentType: 'application/json' }); } else await r.fallback(); });
  await page.locator('[data-new-invoice]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Party').selectOption('C-010');
  await dlg.getByLabel('Date', { exact: true }).fill('2026-05-20');
  await dlg.getByLabel('Line 1').fill('Concrete works');
  await dlg.getByLabel('Qty 1').fill('120');
  await dlg.getByLabel('Unit price 1').fill('250,000');
  await dlg.getByRole('button', { name: 'Add a line' }).click();
  await dlg.getByLabel('Line 2').fill('Exempt item');
  await dlg.getByLabel('Unit price 2').fill('1000000');
  await dlg.getByLabel('Tax 2').selectOption('');
  await dlg.getByLabel(/سپرده/).check();
  await dlg.getByLabel(/کسر بیمه/).check();
  await expect(dlg.locator('[data-payable]')).toHaveText('29,350,000');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => (sent as { lines?: unknown[] } | null)?.lines?.length).toBe(2);
  expect(sent).toMatchObject({ kind: 'sales', partyCode: 'C-010', partyAccount: '111201', deductions: ['RET', 'INS'], lines: [{ description: 'Concrete works', quantity: '120', unitPrice: '250000', account: '411003', taxes: ['VAT'] }, { description: 'Exempt item', quantity: '1', unitPrice: '1000000', taxes: [] }] });
  let issued: unknown = null;
  await page.route('**/v1/finance/invoices/*/issue', async (r) => { issued = r.request().postDataJSON(); await r.fulfill({ status: 200, body: '{"number":2,"voucherId":"v9"}', contentType: 'application/json' }); });
  await page.locator('[data-invoice-row="IPC-4"] [data-issue]').click();
  await expect.poll(() => issued).toEqual({ expectedVersion: 1 });
  await financeView(page, 'Sales and purchases', 'Parties');
  let bank: unknown = null;
  await page.route('**/v1/finance/entities/le1/parties/*/bank', async (r) => { bank = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-party-row="C-010"] [data-approve-bank]').click();
  await expect.poll(() => bank).toEqual({ approve: true });
  await financeView(page, 'Sales and purchases', 'Aging');
  await expect(page.locator('[data-aging-row="C-010"] [data-bucket="31-60"]')).toContainText('26,350,000');
});

/* ADR-067: petty cash: a fund asking to be topped up; a claim written (total shown, sent); a submitted claim reviewed:
   a rejected line needs its reason before approving (decisions sent) */
test('petty cash: a claim written, a submitted claim reviewed line by line', async ({ page }) => {
  await page.goto('/?lang=en#/petty-cash');
  await expect(page.locator('[data-fund="T01"] [data-needs-topup]')).toBeVisible();
  await expect(page.locator('[data-claim-row="1"]')).toContainText('Personal expense');
  let saved: unknown = null;
  await page.route('**/v1/finance/petty/funds/*/claims', async (r) => { if (r.request().method() === 'POST') { saved = r.request().postDataJSON(); await r.fulfill({ status: 200, body: '{"id":"x"}', contentType: 'application/json' }); } else await r.fallback(); });
  await page.locator('[data-new-claim]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Date 1').fill('2026-05-30');
  await dlg.getByLabel('Description 1').fill('Gloves');
  await dlg.getByLabel('Amount 1').fill('25,000');
  await dlg.getByLabel('Receipt no. 1').fill('R-9');
  await expect(dlg.locator('[data-claim-total]')).toHaveText('25,000');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => saved).toEqual({ id: null, expectedVersion: null, lines: [{ date: '2026-05-30', description: 'Gloves', amount: '25000', account: '511108', details: [null], receipt: 'R-9' }] });
  let reviewed: unknown = null;
  await page.route('**/v1/finance/petty/claims/*/review', async (r) => { reviewed = r.request().postDataJSON(); await r.fulfill({ status: 200, body: '{"voucherId":"v9"}', contentType: 'application/json' }); });
  await page.locator('[data-claim-row="2"] [data-review-claim]').click();
  const rv = page.getByRole('dialog');
  await rv.getByLabel('Decision 2').selectOption('rejected');
  await expect(rv.getByRole('button', { name: 'Approve' })).toBeDisabled();
  await expect(rv.locator('[data-review-accepted]')).toHaveText('60,000');
  await rv.getByLabel('Reason 2').fill('Not a site expense');
  await rv.getByRole('button', { name: 'Approve' }).click();
  await expect.poll(() => reviewed).toEqual({ decisions: [{ decision: 'accepted', reason: null }, { decision: 'rejected', reason: 'Not a site expense' }], action: 'approve', note: null, expectedVersion: 2 });
});

/* ADR-068: payments: a waiting request approved (sent); a batch of approved requests (a payee with a bank change
   waiting cannot be ticked); an exported batch recorded as paid with its date and version */
test('payments: approve a request, make a batch without the payee whose bank change waits, record a batch paid', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Receipts and payments', 'Payments');
  let decided: unknown = null;
  await page.route('**/v1/finance/payment-requests/*/decide', async (r) => { decided = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-request-row="3"] [data-approve-request]').click();
  await expect.poll(() => decided).toEqual({ approve: true, reason: null, expectedVersion: 1 });
  let batch: unknown = null;
  await page.route('**/v1/finance/entities/le1/payment-batches', async (r) => { if (r.request().method() === 'POST') { batch = r.request().postDataJSON(); await r.fulfill({ status: 201, body: '{"id":"x","number":2}', contentType: 'application/json' }); } else await r.fallback(); });
  await page.locator('[data-new-batch]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-batch-request="1"] input[type=checkbox]')).toBeDisabled();
  await dlg.locator('[data-batch-request="2"] input[type=checkbox]').check();
  await dlg.getByRole('button', { name: 'Make the batch' }).click();
  await expect.poll(() => batch).toEqual({ treasuryId: '00000000-0000-7000-8000-0000000000b1', lines: [{ requestId: '00000000-0000-7000-8000-0000000000r2', amount: '500000' }], overrideReason: null });
  let paid: unknown = null;
  await page.route('**/v1/finance/payment-batches/*/paid', async (r) => { paid = r.request().postDataJSON(); await r.fulfill({ status: 200, body: '{"payments":1}', contentType: 'application/json' }); });
  await page.locator('[data-batch-row="1"] [data-mark-paid]').click();
  await page.getByRole('dialog').getByLabel('Paid on').fill('2026-05-31');
  await page.getByRole('dialog').getByRole('button', { name: 'Record as paid' }).click();
  await expect.poll(() => paid).toEqual({ date: '2026-05-31', expectedVersion: 2 });
});

/* ADR-069: amortization: a schedule's progress and booked periods; a new schedule shows its per-period amounts and is
   sent; booking through a date is sent */
test('amortization: progress, a new schedule with its plan, booking through a date', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Assets and accruals', 'Amortization');
  await expect(page.locator('[data-amortization-row="Annual site insurance"] [data-progress]')).toHaveText('2 / 12');
  let created: unknown = null;
  await page.route('**/v1/finance/entities/le1/amortizations', async (r) => { if (r.request().method() === 'POST') { created = r.request().postDataJSON(); await r.fulfill({ status: 201, body: '{"id":"x"}', contentType: 'application/json' }); } else await r.fallback(); });
  await page.locator('[data-new-amortization]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Description').fill('Office rent paid ahead');
  await dlg.getByLabel('Total').fill('1000');
  await dlg.getByLabel('Periods').fill('3');
  await dlg.getByLabel('Start').fill('2026-05-01');
  await expect(dlg.locator('[data-plan]')).toHaveText('2 periods of 333, then 334.');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => created).toEqual({ kind: 'expense', description: 'Office rent paid ahead', total: '1000', periods: 3, startDate: '2026-05-01', balanceAccount: '111504', resultAccount: '611109', details: [null] });
  let booked: unknown = null;
  await page.route('**/v1/finance/entities/le1/amortizations/book', async (r) => { booked = r.request().postDataJSON(); await r.fulfill({ status: 200, body: '{"booked":1,"closed":0,"waiting":0}', contentType: 'application/json' }); });
  await page.getByLabel('Through').fill('2026-07-22');
  await page.locator('[data-book-amortization]').click();
  await expect.poll(() => booked).toEqual({ through: '2026-07-22' });
});

/* ADR-070: project costs into the books: the to-do view hides what is booked; every state shows; booking through a date
   is sent and what was not booked is listed with its reason; a rule is sent as typed; a rule is removed */
test('project costs: states, booking and its failures, rules', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Projects and budget', 'Project costs');
  await expect(page.locator('[data-cost-row="Cement delivery"]')).toHaveAttribute('data-state', 'ready');
  await expect(page.locator('[data-cost-row="Steel rebar"]')).toContainText('booked 4,000,000');
  await expect(page.locator('[data-cost-row="Earthworks subcontract"]')).toHaveCount(0);
  await expect(page.locator('[data-cost-removed]')).toHaveCount(1);
  await expect(page.locator('[data-count="removed"]')).toContainText('Removed after booking · 1');
  await page.getByRole('radio', { name: 'All', exact: true }).click();
  await expect(page.locator('[data-cost-row="Earthworks subcontract"]')).toHaveAttribute('data-state', 'booked');
  await page.locator('[data-cost-row="Earthworks subcontract"] [data-cost-voucher]').click();
  await expect(page).toHaveURL(/#\/finance\/voucher\/v2$/);
  await page.goBack();
  await financeView(page, 'Projects and budget', 'Project costs');
  let booked: unknown = null;
  await page.route('**/v1/finance/entities/le1/project-costs/book', async (r) => { booked = r.request().postDataJSON(); await r.fulfill({ status: 200, body: JSON.stringify({ booked: 1, corrected: 2, unchanged: 0, failed: [{ id: 'k1', reason: 'period-closed' }] }), contentType: 'application/json' }); });
  await page.getByLabel('Through').fill('2026-06-10');
  await page.locator('[data-book-costs]').click();
  await expect.poll(() => booked).toEqual({ through: '2026-06-10' });
  await expect(page.locator('[data-cost-failed]')).toContainText('SP · Cement delivery — its period is closed');
  let rule: unknown = null;
  await page.route('**/v1/finance/entities/le1/project-costs/rules', async (r) => { rule = r.request().postDataJSON(); await r.fulfill({ status: 201, body: '{"id":"r2"}', contentType: 'application/json' }); });
  await page.locator('[data-new-cost-rule]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Project', { exact: true }).selectOption('p1');
  await dlg.getByLabel('Cost account').fill('SUB');
  await dlg.getByLabel('Expense account').fill('511103');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => rule).toEqual({ projectId: 'p1', costCode: 'SUB', debitAccount: '511103', advanceAccount: '111502', creditAccount: '211101', projectDetail: true });
  let removed = '';
  await page.route('**/v1/finance/entities/le1/project-costs/rules/r1', async (r) => { removed = r.request().method(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-cost-rule="*|*"] [data-remove-cost-rule]').click();
  await expect.poll(() => removed).toBe('DELETE');
});

/* ADR-071: closing the year: what is missing is shown and the preparation waits for it; prepared, the vouchers show
   with their states; once posted, closing the year asks for confirmation and is sent; a closed year has no period
   buttons and shows its vouchers */
test('year end: missing steps, prepared vouchers, final close with confirmation', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Accounting', 'Fiscal periods');
  const open = page.locator('[data-year-closing="open"]');
  await expect(open.locator('[data-year-result]')).toHaveText('profit 1,500,000');
  await expect(open.locator('[data-year-missing]')).toContainText('1 period(s) still open');
  await expect(open.locator('[data-year-missing]')).toContainText('2 voucher(s) not posted yet');
  await expect(open.locator('[data-prepare-closing]')).toBeDisabled();
  await expect(page.locator('[data-year-closing="closed"]')).toContainText('Year closed');
  await expect(page.getByRole('button', { name: 'Reopen' })).toHaveCount(0);
  let posted = false;
  await page.route('**/v1/finance/entities/le1/years/y1/closing', async (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ year: 1405, state: 'open', openPeriods: 0, waiting: 0, prepared: true, plan: { result: '1500000', resultLines: 4, closingLines: 5, balanced: true }, can: { manage: true },
    vouchers: [{ id: 'v2', part: 'result', state: 'posted', date: '2027-03-20', number: 40 }, { id: 'v3', part: 'closing', state: posted ? 'posted' : 'checked', date: '2027-03-20', number: null }, { id: 'v4', part: 'opening', state: 'draft', date: '2027-03-21', number: null }] }) }));
  await page.reload();
  await financeView(page, 'Accounting', 'Fiscal periods');
  await expect(page.locator('[data-year-voucher="closing"]')).toContainText('Checked');
  await expect(page.locator('[data-close-year]')).toHaveCount(0);
  await expect(page.locator('[data-withdraw-closing]')).toHaveCount(0);
  posted = true;
  await page.reload();
  await financeView(page, 'Accounting', 'Fiscal periods');
  let closed = '';
  await page.route('**/v1/finance/entities/le1/years/y1/closing/close', async (r) => { closed = r.request().method(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-close-year]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('This is final');
  expect(closed).toBe('');
  await dlg.getByRole('button', { name: 'Close the year' }).click();
  await expect.poll(() => closed).toBe('POST');
});

/* ADR-072: revaluation: the preview shows each account's difference; a missing rate blocks the run and is named; the
   run sends the date and the gain/loss accounts; a rate is sent as typed (Persian digits and separators cleaned) */
test('fx revaluation: preview, missing rate, run, rate entry', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Assets and accruals', 'Exchange');
  await page.getByLabel('Date', { exact: true }).fill('2027-04-30');
  await expect(page.locator('[data-fx-row="111002"] [data-fx-adjustment]')).toHaveText('3,000,000');
  await expect(page.locator('[data-fx-row="211003"]')).toContainText('S-1');
  await expect(page.locator('[data-fx-row="211003"] [data-fx-adjustment]')).toHaveText('-1,000,000');
  let ran: unknown = null;
  await page.route('**/v1/finance/entities/le1/fx/revalue', async (r) => { ran = r.request().postDataJSON(); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"voucherId":"v9","lines":3}' }); });
  await page.locator('[data-fx-run]').click();
  await expect.poll(() => ran).toEqual({ date: '2027-04-30', gainAccount: '621101', lossAccount: '621101' });
  await page.getByLabel('Date', { exact: true }).fill('2027-04-29');
  await expect(page.locator('[data-fx-missing]')).toContainText('USD');
  await expect(page.locator('[data-fx-run]')).toBeDisabled();
  let rate: unknown = null;
  await page.route('**/v1/finance/entities/le1/fx/rates', async (r) => { rate = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-new-rate]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Currency').selectOption('USD');
  await dlg.getByLabel('Date').fill('2027-04-29');
  await dlg.getByLabel('Rate').fill('۱۱۸٬۵۰۰');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => rate).toEqual({ currency: 'USD', date: '2027-04-29', rate: '118500', source: null });
});

/* ADR-073: fixed assets: the register's figures; a new asset shows its first period's depreciation and is sent; the
   depreciation is booked through a date; a disposal shows the gain or loss before it is sent; a disposed asset has no
   disposal button */
test('fixed assets: register, new asset, depreciation, disposal with its result', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Assets and accruals', 'Fixed assets');
  /* F-10b: the book value counts the 300,000 improvement (1,500,000 − 300,000) */
  await expect(page.locator('[data-asset-row="M-01"] [data-book-value]')).toHaveText('1,200,000');
  await expect(page.locator('[data-asset-row="V-07"]')).toContainText('Disposed');
  await expect(page.locator('[data-asset-row="V-07"] [data-dispose]')).toHaveCount(0);
  let created: Record<string, unknown> | null = null;
  await page.route('**/v1/finance/entities/le1/assets', async (r) => { if (r.request().method() === 'POST') { created = r.request().postDataJSON(); await r.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"x"}' }); } else await r.fallback(); });
  await page.locator('[data-new-asset]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Code', { exact: true }).fill('C-02');
  await dlg.getByLabel('Name', { exact: true }).fill('Crane');
  await dlg.getByLabel('Cost', { exact: true }).fill('۶۰۰٬۰۰۰');
  await dlg.getByLabel('Life (months)').fill('24');
  await dlg.getByLabel('In service on').fill('2027-05-02');
  await expect(dlg.locator('[data-first-depreciation]')).toHaveText('First period: 25,000.');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => created).toMatchObject({ code: 'C-02', name: 'Crane', cost: '600000', residual: '0', method: 'straight', lifeMonths: 24, rate: null, inService: '2027-05-02', startRule: 'same', assetAccount: '121004', accumulatedAccount: '121103', expenseAccount: '611303' });
  let dep: unknown = null;
  await page.route('**/v1/finance/entities/le1/assets/depreciate', async (r) => { dep = r.request().postDataJSON(); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"vouchers":1,"lines":2,"closed":0,"waiting":0}' }); });
  await page.getByLabel('Through').fill('2027-07-22');
  await page.locator('[data-depreciate]').click();
  await expect.poll(() => dep).toEqual({ through: '2027-07-22' });
  let disposed: unknown = null;
  await page.route('**/v1/finance/assets/fa1/dispose', async (r) => { disposed = r.request().postDataJSON(); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"voucherId":"v9","result":"100000"}' }); });
  await page.locator('[data-asset-row="M-01"] [data-dispose]').click();
  const d2 = page.getByRole('dialog');
  await d2.getByLabel('Date').fill('2027-08-10');
  await d2.getByLabel('Proceeds (0 to scrap)').fill('1000000');
  await expect(d2.locator('[data-disposal-result]')).toHaveText('Book value 1,200,000: loss 200,000');
  await d2.getByLabel('Proceeds (0 to scrap)').fill('0');
  await expect(d2.locator('[data-disposal-result]')).toHaveText('Book value 1,200,000: loss 1,200,000');
  await d2.getByLabel('Proceeds (0 to scrap)').fill('1000000');
  await d2.getByRole('button', { name: 'Dispose' }).click();
  await expect.poll(() => disposed).toEqual({ date: '2027-08-10', reason: 'sale', proceeds: '1000000', proceedsAccount: '111001', gainAccount: '621102', lossAccount: '621102', note: null, expectedVersion: 3 });
});

/* ADR-074: an approval made by mistake is withdrawn with its reason (only on an approved month not yet certified) */
test('monthly time: an approval made by mistake is withdrawn with its reason', async ({ page }) => {
  await page.goto('/?lang=en#/attendance?view=months&month=2027-03');
  await expect(page.locator('[data-month-row="Sara Karimi"] [data-withdraw]')).toHaveCount(0);
  let sent: unknown = null;
  await page.route('**/v1/hr/months/withdraw', async (r) => { sent = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-month-row="Ali Rahimi"] [data-withdraw]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Withdraw approval' })).toBeDisabled();
  await dlg.getByLabel('Reason').fill('Approved the wrong person');
  await dlg.getByRole('button', { name: 'Withdraw approval' }).click();
  await expect.poll(() => sent).toEqual({ month: '2027-03', person: 'u3', reason: 'Approved the wrong person' });
});

/* ADR-075: profit and loss per project: the company's totals, each project's result and margin (a loss in red, no
   margin without income), the row without a project, the accounts behind a project, the range sent to the server */
test('project P&L: totals, rows, margin, accounts, range', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (q) => { if (q.url().includes('/project-pnl?')) asked.push(new URL(q.url()).search); });
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Projects and budget', 'Project P&L');
  await expect(page.locator('[data-total="result"]')).toHaveText('1,000,000');
  await expect(page.locator('[data-pnl-row="PRJ-A"] [data-margin]')).toHaveText('34%');
  await expect(page.locator('[data-pnl-row="PRJ-B"] [data-result]')).toHaveClass(/text-danger/);
  await expect(page.locator('[data-pnl-row="PRJ-B"] [data-margin]')).toHaveText('—');
  await expect(page.locator('[data-pnl-row="—"]')).toContainText('Without a project');
  await page.locator('[data-pnl-row="PRJ-A"]').click();
  await expect(page.locator('[data-pnl-accounts] li')).toHaveCount(3);
  await expect(page.locator('[data-pnl-accounts]')).toContainText('511103 · Subcontractors · Expense 500,000');
  await expect(page.getByRole('img', { name: 'Income and expense per project' }).or(page.locator('[aria-label="Income and expense per project"]')).first()).toBeVisible();
  await page.locator('input[aria-label="From"]').fill('2026-03-21');
  await page.locator('input[aria-label="To"]').fill('2027-03-20');
  await expect.poll(() => asked.at(-1)).toBe('?from=2026-03-21&to=2027-03-20');
});

/* ADR-076: budgets: the draft version opens on budget against actual (an income below its budget is unfavourable),
   what no line covers is shown, the draft of someone else is approved, its lines are edited (sent as typed), the
   approved version is revised with a reason */
test('budget: against actual, approval, lines, revision', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Projects and budget', 'Budget');
  await expect(page.locator('[data-compare-row="611303|PRJ-A"] [data-used]')).toHaveText('33.3%');
  await expect(page.locator('[data-compare-row="411001|"]')).toHaveAttribute('data-unfavourable', 'yes');
  await expect(page.locator('[data-budget-outside]')).toContainText('621101');
  let approved: unknown = null;
  await page.route('**/v1/finance/budgets/b2/approve', async (r) => { approved = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-approve-budget]').click();
  await expect.poll(() => approved).toEqual({ expectedVersion: 4 });
  let lines: unknown = null;
  await page.route('**/v1/finance/budgets/b2/lines', async (r) => { lines = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-edit-budget]').click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('[data-add-line]').click();
  await dlg.getByLabel('Account').nth(2).fill('611101');
  await dlg.getByLabel('Yearly amount').nth(2).fill('۶۰۰٬۰۰۰');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => lines).toEqual({ expectedVersion: 4, lines: [{ account: '611303', project: 'PRJ-A', annual: '2400000', amounts: null }, { account: '411001', project: null, annual: '24000000', amounts: null }, { account: '611101', project: null, annual: '600000', amounts: null }] });
  let revised: unknown = null;
  await page.route('**/v1/finance/budgets/b1/revise', async (r) => { revised = r.request().postDataJSON(); await r.fulfill({ status: 201, contentType: 'application/json', body: '{"id":"b3"}' }); });
  await page.locator('[data-budget="Operating|1"]').click();
  await expect(page.locator('[data-approve-budget]')).toHaveCount(0);
  await page.locator('[data-revise-budget]').click();
  const d2 = page.getByRole('dialog');
  await d2.getByLabel('Reason').fill('New contract signed');
  await d2.getByRole('button', { name: 'Revise' }).click();
  await expect.poll(() => revised).toEqual({ reason: 'New contract signed' });
});

/* ADR-077: the draft of the Iranian performance declaration: the tables from the books with the accounts behind each
   line, the warnings and the adjustments with their reasons; an adjustment (with its reason) and a line's accounts are
   sent; the draft is made final; the Excel file downloads; a final declaration only reopens */
test('tax return: tables, warnings, adjustment, mapping, final, Excel', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await financeView(page, 'Statutory reports', 'Tax return (Iran)');
  await expect(page.locator('[data-form-line="t14.revenue"] [data-value="movement"]')).toHaveText('4,000,000');
  await expect(page.locator('[data-form-line="t14.revenue"]')).toContainText('411001');
  await expect(page.locator('[data-form-line="t14.tax"]')).toContainText('adjusted');
  await expect(page.locator('[data-form-line="t14.after-tax"] [data-adjust]')).toHaveCount(0);
  await expect(page.locator('[data-warning="uncovered"]')).toContainText('t14:699999');
  await expect(page.locator('[data-t10-row="PRJ-A"]')).toContainText('1,000,000');
  await expect(page.locator('[data-banks]')).toContainText('11,500,000');
  let adj: unknown = null;
  await page.route('**/v1/finance/entities/le1/tax-returns/y1/adjustments', async (r) => { adj = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-form-line="t14.wages"] [data-adjust]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('2,500,000');
  await dlg.getByLabel('Figure').fill('۲٬۴۰۰٬۰۰۰');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Reason').fill('Directors fees moved to their own line');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => adj).toEqual({ table: 't14', line: 'wages', measure: 'movement', value: '2400000', reason: 'Directors fees moved to their own line', expectedVersion: 3 });
  let map: unknown = null;
  await page.route('**/v1/finance/entities/le1/report-mappings', async (r) => { map = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-form-line="t14.wages"] [data-map]').click();
  await page.getByRole('dialog').getByLabel('Account prefixes').fill('6110 611101');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => map).toEqual({ table: 't14', line: 'wages', prefixes: ['6110', '611101'] });
  /* part B: the rate reads as a percentage and is adjusted within 0..100; a referenced or computed line is not */
  await expect(page.locator('[data-form-line="b.rate"] [data-value="movement"]')).toHaveText('25%');
  await expect(page.locator('[data-form-line="b.pre-tax"] [data-adjust]')).toHaveCount(0);
  await expect(page.locator('[data-form-line="b.tax"] [data-adjust]')).toHaveCount(0);
  await page.locator('[data-form-line="b.rate"] [data-adjust]').click();
  await page.getByRole('dialog').getByLabel('Figure').fill('125');
  await page.getByRole('dialog').getByLabel('Reason').fill('Checking the limit of the rate');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.getByRole('dialog').getByLabel('Figure').fill('18.75');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect.poll(() => adj).toEqual({ table: 'b', line: 'rate', measure: 'movement', value: '18.75', reason: 'Checking the limit of the rate', expectedVersion: 3 });
  const dl = page.waitForEvent('download');
  await page.locator('[data-export-xlsx]').click();
  expect((await dl).suggestedFilename()).toBe('declaration-1405-draft.xlsx');
  let fin: unknown = null;
  await page.route('**/v1/finance/entities/le1/tax-returns/y1/finalize', async (r) => { fin = r.request().postDataJSON(); await r.fulfill({ status: 204 }); });
  await page.locator('[data-finalize]').click();
  await expect.poll(() => fin).toEqual({ expectedVersion: 3 });
  await page.getByLabel('Fiscal year').selectOption({ label: '1,404' });
  await expect(page.locator('[data-tax-return="final"]')).toBeVisible();
  await expect(page.locator('[data-adjust]')).toHaveCount(0);
  await expect(page.locator('[data-reopen]')).toBeVisible();
});

/* ADR-078: the home of finance: the figures (a loss in red), the work waiting with its count (none shown at zero) and
   a click to where it is done with the filter applied; the side menu keeps one module open; the statutory module holds
   only the book's own country (the Iranian declaration is not offered to a French company, ADR-079) */
test('finance home: figures, progress, ratio, work, activity, connections, one module open, statutory reports by country', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await expect(page.locator('[data-finance-view="home"]')).toBeVisible();
  await expect(page.locator('[data-figure="cash"]')).toHaveText('18,500,000');
  await expect(page.locator('[data-figure="receivable"]')).toHaveText('7,200,000');
  await expect(page.locator('[data-work-item="vouchers-to-check"]')).toContainText('3');
  await expect(page.locator('[data-work-item="vouchers-to-post"]')).toHaveCount(0);
  /* ADR-083: the line of the moment: the sky first (a sun or tonight's moon), the greeting, the time, the date, and
     Tehran's time when the reader is elsewhere (the books are Iranian) */
  const nowLine = page.locator('[data-now-line]');
  await expect(nowLine.locator('svg[data-moon], svg[data-sun]')).toHaveCount(1);
  await expect(nowLine).toContainText(/Good (morning|afternoon|evening), /);
  await expect(nowLine).toContainText(/\d{1,2}:\d{2}/);
  /* ADR-081: the period's vouchers moving to posted, with today's figures (mock: day 20 of 31) */
  const prog = page.locator('[data-progress]');
  await expect(prog.getByRole('img', { name: 'This period’s vouchers' })).toBeVisible();
  await expect(prog).toContainText('116');
  await expect(prog).toContainText('77');
  await expect(prog).toContainText('67');
  /* the ratio with its figures: 6,000,000 of 7,200,000 not overdue */
  await expect(page.locator('[data-ring]')).toContainText('83%');
  await expect(page.locator('[data-ring]')).toContainText('Receivables not overdue');
  /* the latest in the books, each opening its voucher */
  const act = page.locator('[data-activity]');
  await expect(act).toContainText('Sara Accountant');
  await expect(act).toContainText('posted');
  await expect(act).toContainText('Voucher 124');
  /* what reaches the books: every branch is drawn (the middle one too) and each tile opens its section */
  const links = page.locator('[data-links]');
  await expect(links.locator('[data-flow] > svg > path')).toHaveCount(4);
  for (const [name, view] of [['Project costs', 'project-costs'], ['Invoices', 'invoices'], ['Reconciliation', 'reconciliation']] as const) {
    await page.locator('[data-links]').getByRole('button', { name: new RegExp(name) }).click();
    await expect(page.locator(`[data-finance-view="${view}"]`)).toBeVisible();
    await page.goto('/?lang=en#/finance');
  }
  await act.getByRole('button', { name: /Draft 2/ }).click();
  await expect(page).toHaveURL(/#\/finance\/voucher\/v2/);
  await expect(page.getByRole('heading', { name: 'Draft 2', level: 1 })).toBeVisible();
  await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
  /* DEF-052: when the window narrows to a phone's width after the page has drawn, every card shrinks with it (the
     chart kept its wide drawing and held its card wider than the screen) */
  await page.goto('/?lang=fa#/finance');
  await expect(page.locator('[data-progress]')).toBeVisible();
  await page.waitForTimeout(300);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.waitForTimeout(500);
  const boxes = await page.locator('[data-finance-home] section').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
  for (const [l, r] of boxes) { expect(l).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(375); }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/?lang=en#/finance');
  await page.locator('[data-work-item="vouchers-to-check"]').click();
  await expect(page.locator('[data-finance-view="vouchers"]')).toBeVisible();
  await expect(page).toHaveURL(/v=vouchers/);
  await expect(page).toHaveURL(/state=draft/);
  /* ADR-082: one menu: the finance menu is in the side menu, the main menu is not shown beside it, and the page has no menu of its own */
  const nav = page.getByRole('navigation', { name: 'Finance sections' });
  await expect(nav.getByRole('button', { name: 'Vouchers', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
  await expect(page.locator('[data-finance-nav]')).toHaveCount(0);
  await expect(page.locator('[data-module-header]')).toContainText('All modules');
  await nav.getByRole('button', { name: 'Trial balance', exact: true }).click();
  await expect(page.locator('[data-finance-view="trial"]')).toBeVisible();
  await page.locator('[data-trial-account="111001"]').click();
  await expect(page.locator('[data-finance-view="ledger"]')).toBeVisible();
  await expect(page).toHaveURL(/account=111001/);
  await expect(nav.locator('[data-nav-group="statutory"]')).toHaveCount(1);
  await page.goto('/?lang=en#/finance?le=le2&v=tax-return');
  await expect(page.locator('[data-finance-view="home"]')).toBeVisible();
  await expect(nav.locator('[data-nav-group="statutory"]')).toHaveCount(0);
});
