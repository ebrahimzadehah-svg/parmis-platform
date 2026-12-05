import { expect, test } from '@playwright/test';

/* ADR-089 (the owner, 1405/09/15): progress that site's daily reports and engineering's documents propose waits for
   project controls before the schedule changes; modules stay independent (tools/dev/mock-progress-scenario.mjs). */

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const modules = (request: import('@playwright/test').APIRequestContext, baseURL: string | undefined, b: { add?: string[]; drop?: string[] }) => request.post(`${baseURL}/api/v1/__e2e/modules`, { data: b });

test.beforeEach(async ({ request, baseURL }) => {
  await request.post(`${baseURL}/api/v1/__e2e/pgp/reset`);
  await request.post(`${baseURL}/api/v1/__e2e/eng/reset`);
  await modules(request, baseURL, { add: ['project-controls'] });
});
test.afterEach(async ({ request, baseURL }) => { await modules(request, baseURL, {}); });

test('the proposals wait for project controls: each source, what each document says, approval updates and keeps the record', async ({ page }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=progress`);
  const box = page.locator('[data-progress-proposals]');
  await expect(box).toBeVisible();
  await expect(box.locator('[data-proposal]')).toHaveCount(3);
  await expect(box.locator('[data-proposal="E1"]')).toHaveAttribute('data-source', 'engineering');
  await expect(box.locator('[data-proposal="C1"]')).toContainText('report 1405-0142');
  /* a report taken back lowers the progress: it is said, and counted */
  await expect(box.locator('[data-proposal="C2"] [data-proposed]')).toContainText('lower');
  /* what each document of the activity says */
  await box.locator('[data-proposal="E1"]').getByRole('button', { name: '2 documents' }).click();
  await expect(box.locator('[data-proposal-docs] li')).toHaveCount(2);
  await expect(box.locator('[data-proposal-docs]')).toContainText('A-ST-DWG-001');
  /* nothing chosen, nothing to approve */
  await expect(box.locator('[data-approve]')).toBeDisabled();
  await box.getByRole('checkbox', { name: 'Select E1' }).check();
  await box.getByRole('checkbox', { name: 'Select C1' }).check();
  await box.locator('[data-approve]').click();
  await expect(page.getByText('2 approved: the schedule is updated.')).toBeVisible();
  await expect(box.locator('[data-proposal]')).toHaveCount(1);
  await box.getByRole('radio', { name: 'Decided' }).click();
  await expect(box.locator('[data-decided][data-state="approved"]')).toHaveCount(2);
  await expect(box.locator('[data-decided="E1"]')).toContainText('40%');
  await expect(box.locator('[data-decided="E1"]')).toContainText('60%');
});

test('a rejection needs its reason and leaves the schedule as it is', async ({ page }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=progress`);
  const box = page.locator('[data-progress-proposals]');
  await box.getByRole('checkbox', { name: 'Select C2' }).check();
  await box.locator('[data-reject]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Reject' })).toBeDisabled();
  await dlg.getByLabel('Reason').fill('Quantities not yet checked by the supervisor');
  await dlg.getByRole('button', { name: 'Reject' }).click();
  await expect(box.locator('[data-proposal="C2"]')).toHaveCount(0);
  await box.getByRole('radio', { name: 'Decided' }).click();
  await expect(box.locator('[data-decided="C2"]')).toHaveAttribute('data-state', 'rejected');
  await expect(box.locator('[data-decided="C2"]')).toContainText('Quantities not yet checked');
});

test('each project chooses how a source reaches the schedule', async ({ page }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=progress`);
  const eng = page.locator('[data-policy="engineering"]');
  await expect(eng.getByRole('radio', { name: 'Project controls approves' })).toHaveAttribute('aria-checked', 'true');
  await eng.getByRole('radio', { name: 'Applies at once' }).click();
  await expect(page.getByText('Saved')).toBeVisible();
  await page.reload();
  await expect(page.locator('[data-policy="engineering"]').getByRole('radio', { name: 'Applies at once' })).toHaveAttribute('aria-checked', 'true');
});

test('modules stay independent: only the sources the company has; project controls alone records by hand; engineering alone links to nothing', async ({ page, request, baseURL }) => {
  await modules(request, baseURL, { add: ['project-controls'], drop: ['engineering'] });
  await page.goto(`/?lang=en#/p/${P1}?tab=progress`);
  const box = page.locator('[data-progress-proposals]');
  await expect(box.locator('[data-proposal]')).toHaveCount(2);
  await expect(box.locator('[data-proposal][data-source="engineering"]')).toHaveCount(0);
  await expect(page.locator('[data-policy]')).toHaveCount(1);

  await modules(request, baseURL, { add: ['project-controls'], drop: ['engineering', 'site'] });
  await page.reload();
  await expect(page.getByText('The company has no module that reports progress')).toBeVisible();

  /* engineering without project controls: the document form offers no schedule activity */
  await modules(request, baseURL, { drop: ['project-controls'] });
  await page.goto('/?lang=en#/eng?view=register');
  await page.getByRole('button', { name: 'Register a document' }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByLabel('Title')).toBeVisible();
  await expect(dlg.getByLabel('Schedule activity')).toHaveCount(0);
});

test('in Persian: the page, its menu entry and the figures', async ({ page }) => {
  await page.goto(`/?lang=fa#/p/${P1}?tab=progress`);
  await expect(page.getByText('پیشنهادهای منتظر').first()).toBeVisible();
  await expect(page.locator('[data-proposal="E1"]')).toContainText('مدارک مهندسی');
  await expect(page.getByRole('button', { name: 'تأیید پیشرفت' }).first()).toBeVisible();
});
