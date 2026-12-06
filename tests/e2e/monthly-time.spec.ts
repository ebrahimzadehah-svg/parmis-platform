/* ADR-059 on STAGING: monthly time records of the HR module (beta, demo-epc), on the real server and database:
   - the operations manager, line manager of the quality engineer, approves her month from "Monthly time" in the page;
     the approved summary is kept;
   - HR cannot lock the month while other people's months are not approved.
   - ADR-074: at the end the manager withdraws the approval in the page (with a reason), which leaves the month as it
     was, so every run reuses the same month (DEF-046: approving one month per run used up the 24 months searched).
   Each run takes the latest past month of the quality engineer that is free or approved without certification. */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const OPS = 'demo-epc.ops@example.invalid';
const HRM = 'demo-epc.hrm@example.invalid';

interface Months { locked: boolean; items: { ref: string; name: string; summary: { conflicts: number }; approved: unknown | null; certified: unknown | null; canApprove: boolean }[] }

test('monthly time: the line manager approves a month in the page; the lock waits for every month', async ({ browser }) => {
  const mgr = await signedIn(browser, OPS);
  const api = await apiOf(mgr);
  /* the latest past month whose month of the quality engineer is free to approve */
  const now = new Date();
  let month = ''; let line: Months['items'][number] | undefined;
  for (let back = 1; back <= 24 && !line; back++) {
    month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
    const m = await api.get(`/hr/months?month=${month}&view=team`) as Months;
    line = m.items.find((x) => x.name === 'Quality engineer (synthetic)' && !x.certified && x.canApprove && !x.summary.conflicts && !m.locked);
  }
  expect(line, 'a past month of the quality engineer to approve').toBeTruthy();
  /* a month left approved by an earlier run (before ADR-074) is set free first */
  if (line!.approved) await api.post('/hr/months/withdraw', { month, person: line!.ref, reason: 'E2E: set the month free for this run' });

  await mgr.goto(`/app/?lang=en#/attendance?view=months&month=${month}`);
  const row = mgr.locator('[data-month-row="Quality engineer (synthetic)"]');
  await expect(row).toBeVisible({ timeout: 30_000 });
  await row.getByRole('button', { name: 'Approve the month' }).click();
  await expect(row).toContainText('Approved', { timeout: 30_000 });
  const after = await api.get(`/hr/months?month=${month}&view=team`) as Months;
  expect(after.items.find((x) => x.ref === line!.ref)?.approved).toBeTruthy();
  /* he does not see (nor approve) his own month here */
  expect(after.items.some((x) => x.name === 'Operations manager (synthetic)')).toBe(false);

  /* HR cannot lock while other months wait */
  const hr = await signedIn(browser, HRM);
  const hapi = await apiOf(hr);
  const lock = await hapi.raw('post', '/hr/months/lock', { month });
  expect(lock.status()).toBe(409);
  expect(await lock.text()).toContain('months-not-approved');

  /* ADR-074: the manager withdraws the approval in the page, with its reason; the month waits again */
  await mgr.reload();
  await expect(row).toContainText('Approved', { timeout: 30_000 });
  await row.locator('[data-withdraw]').click();
  const dlg = mgr.getByRole('dialog');
  await dlg.getByLabel('Reason').fill('E2E: approval withdrawn at the end of the run');
  /* DEF-076: wait for the withdrawal's own answer before polling the month */
  const withdrawn = mgr.waitForResponse((r) => r.request().method() === 'POST' && r.url().endsWith('/hr/months/withdraw'), { timeout: 60_000 });
  await dlg.getByRole('button', { name: 'Withdraw approval' }).click();
  expect((await withdrawn).ok()).toBe(true);
  await expect(dlg).toBeHidden();
  await expect.poll(async () => ((await api.get(`/hr/months?month=${month}&view=team`)) as Months).items.find((x) => x.ref === line!.ref)?.approved ?? null, { timeout: 30_000 }).toBeNull();

  await mgr.context().close(); await hr.context().close();
});
