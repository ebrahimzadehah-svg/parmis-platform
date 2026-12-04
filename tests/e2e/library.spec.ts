/* The library on STAGING (ADR-054, step C-1; AUD-LIB-010). The synthetic company "e2e-library" is rebuilt before each
   run (tools/deploy/api-staging.sh demo e2e-library-reset; only that synthetic company is removed), so every run covers:
   the global PAX checklists offered with their honest validity; a site supervisor (not Library Manager) who previews
   but cannot adopt, in the page and at the API; quality control (Library Manager) who previews and adopts, which makes
   the company's checklist template; adopting again creates nothing; the company's library lists it as up to date; and a
   complete checklist filled from the adopted template and submitted on the company's project. */
import { execFileSync } from 'node:child_process';
import { expect, test } from '@playwright/test';
import { forgetDemoPasswords } from './demo-accounts';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const QC = 'e2e-library.qc@example.invalid';
const OPS = 'e2e-library.ops@example.invalid';
const KEY = 'checklist.concrete-pour-readiness';

test.beforeAll(() => {
  execFileSync('bash', ['tools/deploy/api-staging.sh', 'demo', 'e2e-library-reset'], { stdio: ['ignore', 'pipe', 'pipe'], timeout: 180_000 });
  forgetDemoPasswords();
});

test('first adoption by the Library Manager, refused to others, then a whole checklist filled from the adopted template', async ({ browser }) => {
  /* the site supervisor may look, not adopt */
  const ops = await signedIn(browser, OPS);
  await ops.goto('/app/?lang=en#/library');
  /* the four base checklists and, since C-2, the twenty ready-made forms */
  await expect(ops.locator('[data-library-item^="checklist."]')).toHaveCount(4, { timeout: 30_000 });
  await expect(ops.locator('[data-library-item^="form."]')).toHaveCount(20);
  await ops.locator(`[data-library-item="${KEY}"]`).getByRole('button', { name: 'Preview' }).click();
  const opsPreview = ops.locator(`[data-library-preview="${KEY}"]`);
  await expect(opsPreview.getByRole('heading', { name: /^Formwork/ })).toBeVisible();
  await expect(opsPreview.getByText('Only the Library Manager adopts templates.')).toBeVisible();
  await expect(ops.getByTestId('library-adopt')).toHaveCount(0);
  expect((await (await apiOf(ops)).raw('post', `/library/items/${KEY}/adopt`, { versionNo: 1 })).status()).toBe(403);
  await ops.context().close();

  /* quality control, Library Manager: the PAX library with honest validity and the coming categories */
  const qc = await signedIn(browser, QC);
  await qc.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Library', exact: true }).click();
  const card = qc.locator(`[data-library-item="${KEY}"]`);
  await expect(card.getByText(/Draft — not reviewed by a specialist/)).toBeVisible({ timeout: 30_000 });
  await expect(card.getByText(/Adopted/)).toHaveCount(0);
  await qc.getByRole('radio', { name: /Forms/ }).click();
  await expect(qc.getByText('Coming').first()).toBeVisible();
  await qc.getByRole('radio', { name: 'All' }).click();

  /* first adoption, in the page */
  await card.getByRole('button', { name: 'Preview' }).click();
  await qc.locator(`[data-library-preview="${KEY}"]`).getByTestId('library-adopt').click();
  await qc.getByRole('dialog', { name: /Adopt/ }).getByRole('button', { name: 'Adopt' }).click();
  await expect(qc).toHaveURL(/#\/quality\/template\/[0-9a-f-]{36}/, { timeout: 30_000 });
  await expect(qc.getByRole('textbox', { name: 'Name' })).toHaveValue('Concrete pour readiness', { timeout: 30_000 });
  await expect(qc.locator('input[value="Cover spacers in place for the specified cover"]')).toHaveCount(1);
  const api = await apiOf(qc);
  expect(((await api.post(`/library/items/${KEY}/adopt`, { versionNo: 1 })) as { created: boolean }).created).toBe(false);
  await qc.goto('/app/?lang=en#/library?view=mine');
  await expect(qc.locator(`[data-library-mine-item="${KEY}"]`).getByText('Up to date')).toBeVisible({ timeout: 30_000 });

  /* a whole checklist from the adopted template, on the company's project */
  const project = ((await api.get('/company-core/projects')) as { items: { id: string; code: string }[] }).items.find((p) => p.code === 'E2E-01')!;
  await qc.goto(`/app/?lang=en#/p/${project.id}?tab=quality`);
  await qc.getByRole('radio', { name: 'Checklists' }).click();
  await qc.getByRole('button', { name: 'Fill a checklist' }).click();
  const start = qc.getByRole('dialog');
  await expect(start.getByLabel('Template')).toContainText('Concrete pour readiness (v1)');
  await start.getByRole('button', { name: 'Start' }).click();
  await expect(qc).toHaveURL(/#\/quality\/checklist\/[0-9a-f-]{36}/, { timeout: 30_000 });
  const pass = qc.getByRole('button', { name: 'Pass', exact: true });
  await expect(pass.first()).toBeVisible();
  const n = await pass.count();
  expect(n).toBe(10);
  for (let i = 0; i < n; i++) await pass.nth(i).click();
  await expect(qc.getByText('Ready to submit')).toBeVisible();
  await qc.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect(qc.getByText('Passed').first()).toBeVisible({ timeout: 30_000 });
  await qc.screenshot({ path: test.info().outputPath('staging-library-checklist-passed.png') });
  /* the checklist keeps the version of the adopted template */
  const lists = (await api.get(`/quality/projects/${project.id}/records`)) as { checklists: { templateVersion: number; state: string; result: string }[] };
  expect(lists.checklists.some((c) => c.templateVersion === 1 && c.state === 'submitted' && c.result === 'pass')).toBe(true);
  await qc.context().close();
});
