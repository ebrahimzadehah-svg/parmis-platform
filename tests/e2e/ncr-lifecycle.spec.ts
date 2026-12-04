/* A nonconformity on STAGING (ADR-049, ADR-051 gate 3; TRACEABILITY_QUALITY Q-05, Q-06), on the real server, by two
   synthetic people of demo-epc:
     - the operations manager, site supervisor of EPC-01, reports it, proposes the disposition and does the rework;
     - quality control (someone other than its author) approves the disposition, verifies on site, records the cause
       and closes it.
   The author cannot approve or verify their own nonconformity. Each run leaves one closed "E2E …" nonconformity. */
import { expect, test, type Page } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);

const OPS = 'demo-epc.ops@example.invalid';
const QC = 'demo-epc.qc@example.invalid';
const card = (page: Page) => page.locator('section[data-next-action]');
const rail = (page: Page) => page.getByRole('navigation', { name: 'Where the nonconformity stands' });
/* the next stage reaches the other person's page after the procedure's background job, which this host runs once a minute
   (no persistent worker, ADR-007), later while the server is busy; as a person would, the page is reloaded until it
   shows, up to three minutes, and the failure says so plainly (DEF-048) */
async function reloadUntil(page: Page, title: string) {
  const until = Date.now() + 180_000;
  while (Date.now() < until) {
    await page.reload();
    if (await card(page).getByRole('heading', { name: title }).waitFor({ state: 'visible', timeout: 10_000 }).then(() => true).catch(() => false)) return;
    await page.waitForTimeout(5_000);
  }
  throw new Error(`the stage "${title}" did not reach the page within three minutes (the background job runs once a minute)`);
}

async function step(page: Page, title: string, button: string, fill?: (p: Page) => Promise<void>) {
  await expect(card(page).getByRole('heading', { name: title })).toBeVisible({ timeout: 30_000 });
  await card(page).getByRole('button', { name: button }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toBeVisible();
  if (fill) await fill(page);
  await dlg.locator('button[type="submit"]').click();
  await expect(dlg).toBeHidden();
}

test('a nonconformity on the real server: reported and proposed by the site, approved and verified by quality control, closed once its cause is recorded', async ({ browser }) => {
  const site = await signedIn(browser, OPS);
  const api = await apiOf(site);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  expect(project, 'the site supervisor sees EPC-01').toBeTruthy();
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const ncr = await api.post(`/quality/projects/${project.id}/ncrs`, {
    source: 'site', severity: 'major', title: `E2E weld undercut on the gas header ${stamp}`, description: 'Undercut of 1.2 mm on a butt weld of the 12" header (staging browser test, synthetic).',
    requirement: 'ASME B31.3 table 341.3.2: undercut at most 0.8 mm', containment: 'Spool tagged and kept off the rack',
  }) as { id: string };
  const url = `/app/?lang=en#/quality/ncr/${ncr.id}`;

  /* the site proposes the disposition; it cannot approve its own proposal */
  await site.goto(url);
  await expect(site.getByRole('heading', { level: 1, name: /E2E weld undercut/ })).toBeVisible({ timeout: 30_000 });
  await expect(rail(site).locator('[aria-current="step"]')).toContainText('Open');
  await step(site, 'Propose a disposition', 'Propose the disposition', async (p) => { await p.getByRole('dialog').getByLabel('Disposition').selectOption('rework'); });
  await expect(rail(site).locator('[aria-current="step"]')).toContainText('Disposition proposed');
  await expect(card(site).getByRole('button', { name: 'Approve the disposition' })).toHaveCount(0);
  /* nor through the API */
  const v = ((await api.get(`/quality/ncrs/${ncr.id}`)) as { version: number }).version;
  const self = await api.raw('post', `/quality/ncrs/${ncr.id}/step`, { step: 'approve', expectedVersion: v });
  expect(self.status(), await self.text()).toBe(403);

  /* quality control approves */
  const qc = await signedIn(browser, QC);
  await qc.goto(url);
  await step(qc, 'Approve or reject the proposal', 'Approve the disposition');

  /* the site does the rework */
  await reloadUntil(site, 'Carry out the disposition');
  await step(site, 'Carry out the disposition', 'Mark as done');

  /* quality control verifies on site; the close waits for the cause */
  await reloadUntil(qc, 'Verify on site');
  await step(qc, 'Verify on site', 'Verify');
  await expect(card(qc).getByRole('heading', { name: 'Close the nonconformity' })).toBeVisible();
  await expect(card(qc)).toHaveAttribute('data-next-action', 'blocked');
  await expect(card(qc).getByRole('button', { name: 'Close', exact: true })).toHaveCount(0);
  await card(qc).getByTestId('next-primary').click();
  await qc.getByRole('dialog').getByLabel('Cause').fill('Welder not qualified for the 5G position; the weld map did not name the welder (E2E)');
  await qc.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(qc.getByRole('dialog')).toBeHidden();
  await expect(card(qc)).toHaveAttribute('data-next-action', 'ready');
  await step(qc, 'Close the nonconformity', 'Close');
  await expect(card(qc).getByRole('heading', { name: 'Nonconformity closed' })).toBeVisible();
  await expect(rail(qc).locator('[aria-current="step"]')).toHaveCount(0);
  await qc.screenshot({ path: test.info().outputPath('staging-ncr-closed.png') });

  const closed = (await (await apiOf(qc)).get(`/quality/ncrs/${ncr.id}`)) as { state: string; cause: string | null };
  expect(closed.state).toBe('closed');
  expect(closed.cause).toContain('Welder not qualified');
  await site.context().close();
  await qc.context().close();
});
