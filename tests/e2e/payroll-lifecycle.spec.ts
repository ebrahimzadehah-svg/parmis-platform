/* ADR-097 (F-13) on STAGING: the payroll of Aban 1405 in demo-pay (tools/deploy/api-staging.sh demo ecosystem-payroll),
   on the real server and database, in the page:
   - the payroll officer calculates the month from the locked HR month, accepts the draft rule's warning with its reason
     and submits; the approve button stays off for him;
   - the payroll approver approves; the payslip shows the net and the why of the insurance line; the lists are made;
   - each run returns the month first if an earlier run left it approved (a posted month is never returned: the voucher
     is posted by the server selftest instead), so every run reuses the same month. */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const OFFICER = 'demo-pay.officer@example.invalid';
const APPROVER = 'demo-pay.approver@example.invalid';
const M = 'P1405-08';
interface Runs { items: { id: string; period: string; kind: string; state: string }[] }
interface Entities { items: { id: string; name: string }[] }

test('payroll on staging: calculate, accept, submit, approve by a second person, payslip with why, lists', async ({ browser }) => {
  const officer = await signedIn(browser, OFFICER);
  const oapi = await apiOf(officer);
  const le = ((await oapi.get('/hr/payroll/entities')) as Entities).items[0]!.id;
  let run = ((await oapi.get(`/hr/payroll/runs?legalEntityId=${le}`)) as Runs).items.find((x) => x.period === M && x.kind === 'monthly');
  if (run && run.state !== 'calculated') {
    expect(run.state, 'a posted month is not used by this test').not.toBe('posted');
    const approver0 = await signedIn(browser, APPROVER);
    await (await apiOf(approver0)).post(`/hr/payroll/runs/${run.id}/return`, { reason: 'E2E: the month is calculated again by this run' });
    await approver0.context().close();
  }
  await officer.goto(`/app/?lang=en#/payroll?le=${le}`);
  await expect(officer.getByRole('heading', { level: 1, name: 'Payroll' })).toBeVisible({ timeout: 30_000 });
  await officer.locator('[data-period-picker] select').selectOption(M);
  await expect(officer.locator('[data-hr-locked]')).toBeVisible({ timeout: 30_000 });
  await officer.getByTestId('payroll-calculate').click();
  await expect(officer.locator('[data-run-state="calculated"]')).toBeVisible({ timeout: 60_000 });
  await expect(officer.locator('[data-slip-row]')).toHaveCount(3);
  /* the worker on the minimum wage, married with two children, Aban (30 days): scenario A */
  await expect(officer.locator('[data-slip-row="کارگر نمونه یک"] [data-slip-net]')).toHaveText('240,878,715');
  const draft = officer.locator('[data-check="draft-rule"]');
  if (await draft.locator('[data-accept-check]').count()) {
    await officer.locator('[data-accept-check="draft-rule"]').click();
    await officer.getByLabel('Reason').fill('E2E: no official text found; two sevenths kept as the conservative default');
    await officer.getByRole('dialog').getByRole('button', { name: 'Accept with a reason' }).click();
  }
  await expect(officer.locator('[data-check="draft-rule"][data-accepted="yes"]')).toBeVisible({ timeout: 30_000 });
  await officer.getByTestId('payroll-submit').click();
  await expect(officer.locator('[data-run-state="submitted"]')).toBeVisible({ timeout: 30_000 });
  await expect(officer.getByTestId('payroll-approve')).toBeDisabled();
  const runId = officer.url().split('/run/')[1]!.split(/[?#]/)[0]!;

  const approver = await signedIn(browser, APPROVER);
  await approver.goto(`/app/?lang=en#/payroll/run/${runId}`);
  await approver.getByTestId('payroll-approve').click();
  await expect(approver.locator('[data-run-state="approved"]')).toBeVisible({ timeout: 30_000 });
  const dl = approver.waitForResponse((r) => r.url().includes('/sso-list') && r.status() === 200);
  await approver.locator('[data-list="sso-workers"]').click();
  await dl;
  await approver.locator('[data-open-slip="کارگر نمونه یک"]').click();
  await expect(approver.locator('[data-slip-net-big]')).toContainText('240,878,715', { timeout: 30_000 });
  await approver.locator('[data-why="sso-employee"]').click();
  await expect(approver.locator('[data-why-panel="sso-employee"]')).toContainText('223,255,500');
});
