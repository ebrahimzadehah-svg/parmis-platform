/* ADR-059 on STAGING: monthly time records of the HR module (beta, demo-epc), on the real server and database:
   - the operations manager, line manager of the quality engineer, approves her month from "Monthly time" in the page;
     the approved summary is kept;
   - HR cannot lock the month while other people's months are not approved.
   Each run approves the quality engineer's month for the latest past month not yet approved (synthetic data). */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const OPS = 'demo-epc.ops@example.invalid';
const HRM = 'demo-epc.hrm@example.invalid';

interface Months { locked: boolean; items: { ref: string; name: string; summary: { conflicts: number }; approved: unknown | null; canApprove: boolean }[] }

test('monthly time: the line manager approves a month in the page; the lock waits for every month', async ({ browser }) => {
  const mgr = await signedIn(browser, OPS);
  const api = await apiOf(mgr);
  /* the latest past month whose month of the quality engineer is free to approve */
  const now = new Date();
  let month = ''; let line: Months['items'][number] | undefined;
  for (let back = 1; back <= 24 && !line; back++) {
    month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1)).toISOString().slice(0, 7);
    const m = await api.get(`/hr/months?month=${month}&view=team`) as Months;
    line = m.items.find((x) => x.name === 'Quality engineer (synthetic)' && !x.approved && x.canApprove && !x.summary.conflicts && !m.locked);
  }
  expect(line, 'a past month of the quality engineer to approve').toBeTruthy();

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

  await mgr.context().close(); await hr.context().close();
});
