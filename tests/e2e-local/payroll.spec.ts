import { expect as baseExpect, test, type Page } from '@playwright/test';

/* ADR-097 (F-13): Iranian payroll in the browser, on the local synthetic environment (tools/dev/mock-payroll-scenario.mjs,
   the real engine and the real rules pack). The officer calculates Azar 1405 from the locked HR month, accepts the draft
   rule's warning with its reason and submits; the approve button is not his; the approver approves and sends the voucher;
   the payslip of scenario A shows its net and the "why" of the insurance line; the lists come from the approved run; a
   decree below the minimum cannot be saved and a second person issues a decree; the settlement preview; the legal rules
   with their source; the employee sees no payroll. fa and mobile screenshots (UP-01, UP-12). */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 3998}`;
/* this Mac is shared by several sessions: patient waits, never sleeps */
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(180_000);
const role = (page: Page, r: 'officer' | 'approver' | 'employee') => page.request.post(`${MOCK}/v1/__e2e/pay/role`, { data: { role: r } });

test.beforeEach(async ({ page }) => {
  await page.request.post(`${MOCK}/v1/__e2e/pay/reset`);
});

test('payroll lifecycle: calculate from the locked month, accept, submit, approve by a second person, payslip with why, lists, voucher', async ({ page }) => {
  await role(page, 'officer');
  await page.goto('/?lang=en#/payroll');
  await expect(page.getByRole('heading', { level: 1, name: 'Payroll' })).toBeVisible();
  /* the HR menu has the payroll group */
  const nav = page.getByRole('navigation', { name: 'Human resources sections' });
  for (const name of ['Monthly payroll', 'Employment decrees', 'Final settlements', 'Legal rules', 'My payslips']) await expect(nav.getByRole('button', { name, exact: true })).toBeVisible();
  /* set-up steps: rules and decrees done, the HR month locked, no run yet */
  await expect(page.locator('[data-setup-step="rules"][data-done]')).toHaveCount(1);
  await expect(page.locator('[data-setup-step="run"][data-done]')).toHaveCount(0);
  await expect(page.locator('[data-period-picker="P1405-09"]')).toBeVisible();
  await expect(page.locator('[data-hr-locked]')).toBeVisible();
  /* direct sending to the portals is off */
  await expect(page.locator('[data-connector="ir-sso-portal"]')).toContainText('Off');

  await page.getByTestId('payroll-calculate').click();
  await expect(page).toHaveURL(/#\/payroll\/run\//);
  await expect(page.locator('[data-run-state="calculated"]')).toBeVisible();
  /* scenario A on Azar (30 days): net 240,878,715; the one who left on the 15th: 120,439,357 */
  await expect(page.locator('[data-slip-row="کارگر نمونه الف"] [data-slip-net]')).toHaveText('240,878,715');
  await expect(page.locator('[data-slip-row="کارگر نمونه ج"] [data-slip-net]')).toHaveText('120,439,357');
  /* the draft rule (2/7) is a warning: submit stays off until it is accepted with a reason */
  await expect(page.locator('[data-check="draft-rule"]')).toBeVisible();
  await expect(page.getByTestId('payroll-submit')).toBeDisabled();
  await page.locator('[data-accept-check="draft-rule"]').click();
  await page.getByLabel('Reason').fill('No official text found; two sevenths kept as the conservative default');
  await page.getByRole('dialog').getByRole('button', { name: 'Accept with a reason' }).click();
  await expect(page.locator('[data-check="draft-rule"][data-accepted="yes"]')).toBeVisible();
  /* masking the amounts and showing them again */
  await page.locator('[data-toggle-amounts]').click();
  await expect(page.locator('[data-slip-row="کارگر نمونه الف"] [data-slip-net]')).toHaveText('•••');
  await page.locator('[data-toggle-amounts]').click();
  await expect(page.locator('[data-waterfall] svg[role="img"]')).toBeVisible();
  await page.getByTestId('payroll-submit').click();
  await expect(page.locator('[data-run-state="submitted"]')).toBeVisible();
  /* the preparer cannot approve: no approve right, and the note says who does */
  await expect(page.getByTestId('payroll-approve')).toBeDisabled();

  await role(page, 'approver');
  await page.reload();
  await expect(page.getByTestId('payroll-approve')).toBeEnabled();
  await page.getByTestId('payroll-approve').click();
  await expect(page.locator('[data-run-state="approved"]')).toBeVisible();
  /* the lists come from the approved run */
  const dl = page.waitForResponse((r) => r.url().includes('/sso-list') && r.status() === 200);
  await page.locator('[data-list="sso-workers"]').click();
  await dl;
  await expect(page.locator('[data-list="tax"]')).toBeEnabled();
  /* the payslip of scenario A: its net in large figures and the why of the insurance line (UP-03) */
  await page.locator('[data-open-slip="کارگر نمونه الف"]').click();
  await expect(page.locator('[data-slip-net-big]')).toContainText('240,878,715');
  await page.locator('[data-why="sso-employee"]').click();
  const why = page.locator('[data-why-panel="sso-employee"]');
  await expect(why).toContainText('223,255,500');
  await expect(why.locator('[data-why-rule="ir.sso-employee"]')).toContainText('LR-SSO-01');
  await expect(page.locator('[data-draft-badge]')).toHaveCount(0);
  await page.goBack();
  await page.getByTestId('payroll-post').click();
  await expect(page.locator('[data-run-state="posted"]')).toBeVisible();
  await expect(page.locator('[data-open-voucher]')).toBeVisible();
  await page.screenshot({ path: 'test-results/e2e-local/payroll-run-en.png', fullPage: true });
});

test('payroll decrees: below the minimum is refused while typing; a second person issues a decree', async ({ page }) => {
  await role(page, 'officer');
  await page.goto('/?lang=en#/payroll/decrees');
  await expect(page.locator('[data-decree="کارگر نمونه الف#1"][data-state="issued"]')).toBeVisible();
  /* the officer wrote nothing here himself, but issuing is the approver's */
  await expect(page.locator('[data-issue-decree]')).toHaveCount(0);
  await page.getByTestId('decree-new').click();
  const form = page.locator('[data-decree-form]');
  await form.getByLabel('From').fill('2026-12-22');
  await form.getByLabel('Daily wage (rial)').fill('5000000');
  await expect(page.locator('[data-decree-floor="blocked"]')).toContainText('Below the minimum daily wage');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeDisabled();
  await form.getByLabel('Daily wage (rial)').fill('6000000');
  await expect(page.locator('[data-decree-floor="ok"]')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-decree$="#2"][data-state="draft"]')).toBeVisible();

  await role(page, 'approver');
  await page.reload();
  await page.locator('[data-issue-decree="تکنسین نمونه"]').click();
  await expect(page.locator('[data-decree="تکنسین نمونه#1"][data-state="issued"]')).toBeVisible();
});

test('payroll: settlement preview, legal rules with their source, an employee sees no payroll', async ({ page }) => {
  await role(page, 'officer');
  await page.goto('/?lang=en#/payroll/settlements');
  await page.getByTestId('settlement-new').click();
  const f = page.locator('[data-settlement-form]');
  await f.getByLabel('Employee', { exact: true }).selectOption({ label: 'کارگر نمونه ج' });
  await f.getByLabel('Last day').fill('2026-12-06');
  await f.getByLabel('Unused leave days').fill('5');
  await page.getByTestId('settlement-preview').click();
  await expect(page.locator('[data-settlement-preview] [data-line="severance"]')).toBeVisible();
  await expect(page.locator('[data-settlement-preview] [data-line="leave-buyout"]')).toContainText('27,709,250');
  await page.getByRole('dialog').getByRole('button', { name: 'Prepare' }).click();
  await expect(page.locator('[data-settlement="کارگر نمونه ج"][data-state="draft"]')).toBeVisible();
  await expect(page.locator('[data-approve-settlement]')).toHaveCount(0);

  await page.goto('/?lang=en#/payroll/rules');
  await expect(page.locator('[data-rule="ir.min-daily-wage"]')).toContainText('5,541,850');
  await expect(page.locator('[data-rule="ir.min-daily-wage"]')).toContainText('Directive 6682');
  await expect(page.locator('[data-rule="ir.tax-sso-deduction"][data-status="draft"]')).toBeVisible();

  await role(page, 'employee');
  await page.goto('/?lang=en#/payroll');
  await expect(page.locator('[data-payroll-runs]')).toHaveCount(0);
  await page.goto('/?lang=en#/payroll/mine');
  await expect(page.getByText('No payslip released for you yet.')).toBeVisible();
});

test('payroll in Persian and on a phone: Persian months and digits, no horizontal scroll (UP-01, UP-12)', async ({ page }) => {
  await role(page, 'officer');
  await page.goto('/?lang=fa#/payroll');
  await expect(page.locator('[data-period-picker="P1405-09"] select')).toContainText('آذر ۱۴۰۵');
  await page.getByTestId('payroll-calculate').click();
  await expect(page.locator('[data-slip-row="کارگر نمونه الف"] [data-slip-net]')).toHaveText('۲۴۰٬۸۷۸٬۷۱۵');
  await page.screenshot({ path: 'test-results/e2e-local/payroll-run-fa.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await expect(page.locator('[data-run-page]')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/e2e-local/payroll-run-fa-mobile.png', fullPage: true });
});

test('F-075: a decree worked out from an agreed net (residual wage); below the legal minimum there is none', async ({ page }) => {
  await role(page, 'officer');
  await page.goto('/?lang=en#/payroll/decrees');
  await page.getByTestId('decree-new').click();
  const form = page.locator('[data-decree-form]');
  await form.getByLabel('From').fill('2026-12-22');
  /* a valid wage typed first: only the failed work-out may keep Save off */
  await form.getByLabel('Daily wage (rial)').fill('6000000');
  await expect(page.locator('[data-decree-floor="ok"]')).toBeVisible();
  await page.locator('[data-agreed-net-on]').check();
  const box = page.locator('[data-agreed-net]');
  await box.getByLabel('Agreed monthly net (rial)').fill('100000000');
  await page.getByTestId('decree-solve').click();
  /* single, no children: minimum wage 166,255,500 + housing 30,000,000 + bon 22,000,000 − 7 % insurance = 202,977,615 */
  await expect(page.locator('[data-solve-result="below-minimum-net"]')).toContainText('202,977,615');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Save' })).toBeDisabled();
  await box.getByLabel('Agreed monthly net (rial)').fill('500000000');
  await page.getByTestId('decree-solve').click();
  await expect(page.locator('[data-solve-result="ok"]')).toBeVisible();
  /* the daily wage is filled by the solver; the floor check agrees */
  await expect(form.getByLabel('Daily wage (rial)')).not.toHaveValue('');
  await expect(page.locator('[data-decree-floor="ok"]')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-agreed="500000000"]')).toBeVisible();
  /* item mode without a company item says how to add one */
  await page.getByTestId('decree-new').click();
  await page.locator('[data-decree-form]').getByLabel('From').fill('2026-12-22');
  await page.locator('[data-agreed-net-on]').check();
  await page.locator('[data-agreed-net]').getByLabel('What is worked out').selectOption('item');
  await expect(page.getByTestId('decree-solve')).toBeDisabled();
});

test('F-077: an advance part and a loan instalment are deducted with their why; a penalty only once the company turns it on', async ({ page }) => {
  await role(page, 'officer');
  await page.request.post(`${MOCK}/v1/__e2e/pay/extras`, { data: { items: [
    { employeeId: 'e-a', code: 'advance', amount: '10000000', ref: { form: 'AD-14050712', part: '1/3' }, party: 'EMP-001' },
    { employeeId: 'e-a', code: 'loan', amount: '5000000', ref: { loan: 'SL-7', instalment: '2' }, party: 'EMP-001' },
    { employeeId: 'e-a', code: 'penalty', amount: '2000000', ref: { form: 'PN-3', type: 'late' } },
  ] } });
  /* off by default (Labour Code art. 45) */
  await page.goto('/?lang=en#/payroll/rules');
  await expect(page.locator('[data-penalty-deduct]')).not.toBeChecked();
  await page.goto('/?lang=en#/payroll');
  await page.getByTestId('payroll-calculate').click();
  await expect(page.locator('[data-slip-row="کارگر نمونه الف"] [data-slip-net]')).toHaveText('225,878,715');
  await page.locator('[data-open-slip="کارگر نمونه الف"]').click();
  await page.locator('[data-why="advance"]').click();
  await expect(page.locator('[data-why-panel="advance"]')).toContainText('1/3');
  await expect(page.locator('[data-slip-line="loan"]')).toContainText('5,000,000');
  await expect(page.locator('[data-slip-line="penalty"]')).toHaveCount(0);
  /* the company turns penalties on: the next calculation deducts it */
  await page.goto('/?lang=en#/payroll/rules');
  await page.locator('[data-penalty-deduct]').check();
  await expect(page.locator('[data-penalty-deduct]')).toBeChecked();
  await page.goto('/?lang=en#/payroll');
  await page.locator('[data-open-run]').first().click();
  await page.getByTestId('payroll-recalculate').click();
  await expect(page.locator('[data-slip-row="کارگر نمونه الف"] [data-slip-net]')).toHaveText('223,878,715');
});

test('F-071: a rotation 22/8 is set from a day; one reaching into a locked month is refused', async ({ page }) => {
  await role(page, 'officer');
  await page.goto('/?lang=en#/attendance?view=shifts');
  const row = page.locator('[data-rotation-row="کارگر نمونه الف"]');
  await expect(row.locator('[data-cycle=""]')).toBeVisible();
  await row.locator('[data-set-rotation]').click();
  await page.getByRole('dialog').getByLabel('From').fill('2026-12-01');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toContainText('locked');
  await page.getByRole('dialog').getByLabel('From').fill('2026-12-22');
  await page.getByRole('dialog').getByLabel('Cycle (work/rest)').selectOption('26/4');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(row.locator('[data-cycle="26/4"]')).toBeVisible();
});
