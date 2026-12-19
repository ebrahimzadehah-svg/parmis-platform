/* Gate 5 on STAGING (ADR-051) for risk management (F-012): the planner of EPC-01 records a threat in the browser with its
   assessment, response and quantification on an activity, finds it in the register and in the matrix, runs the Monte
   Carlo analysis and reads P50/P80; the quality engineer (who only views the schedule) reads the register and cannot
   record. The risk is removed at the end (synthetic data, sandbox company). */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const PLANNER = 'demo-epc.planner@example.invalid';
const QC = 'demo-epc.qc@example.invalid';

interface Risks { items: { id: string; number: string; title: string; status: string; days: { ml: number } | null }[]; latest: { p50Finish: string; p80Finish: string; iterations: number } | null; canManage: boolean }

test('risk on the real server: recorded in the browser, in the register and the matrix, analysed by Monte Carlo; a viewer cannot record', async ({ browser }) => {
  const planner = await signedIn(browser, PLANNER);
  const api = await apiOf(planner);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  const title = `Late delivery of the compressor (e2e ${Date.now()})`;

  await planner.goto(`/app/?lang=en#/p/${project.id}?tab=risks`);
  const page = planner.locator('[data-risks]');
  await expect(page).toBeVisible();
  await planner.getByRole('button', { name: 'New risk' }).click();
  const dlg = planner.locator('[data-risk-dialog]');
  await dlg.getByLabel('Title (cause → event → effect)').fill(title);
  await dlg.getByLabel('Category').selectOption('procurement');
  await dlg.getByLabel('Probability', { exact: true }).selectOption('4');
  await dlg.getByLabel('Impact on time').selectOption('5');
  /* 4 × 5 = 20: critical, said in the dialog before saving */
  await expect(dlg.locator('[data-dialog-level]')).toHaveAttribute('data-dialog-level', 'critical');
  await dlg.getByLabel('Strategy').selectOption('mitigate');
  await dlg.getByLabel('Chance of occurrence (%)').fill('70');
  await dlg.getByLabel('Effect on time (working days) Least').fill('5');
  await dlg.getByLabel('Effect on time (working days) Most likely').fill('10');
  await dlg.getByLabel('Effect on time (working days) Most', { exact: true }).fill('20');
  await dlg.getByLabel('Add an activity').selectOption({ index: 1 });
  await dlg.locator('[data-save-risk]').click();

  await expect.poll(async () => ((await api.get(`/project-controls/projects/${project.id}/risks`)) as Risks).items.find((x) => x.title === title)?.days?.ml, { timeout: 30_000 }).toBe(10);
  const mine = ((await api.get(`/project-controls/projects/${project.id}/risks`)) as Risks).items.find((x) => x.title === title)!;
  await expect(planner.locator(`[data-risk="${mine.number}"]`)).toContainText(title);
  await expect(planner.locator(`[data-risk="${mine.number}"] [data-level]`)).toHaveAttribute('data-level', 'critical');

  /* the matrix: the cell probability 4 × impact 5 holds it */
  await planner.getByRole('radio', { name: 'Matrix' }).click();
  await planner.locator('[data-matrix="before"]').getByRole('cell', { name: /^4 · Likely × 5 · Severe/ }).click();
  await expect(planner.locator('[data-matrix-cell]')).toContainText(title);

  /* the analysis on the server */
  await planner.getByRole('radio', { name: 'Analysis' }).click();
  await planner.locator('[data-run-simulation]').click();
  await expect(planner.locator('[data-sim-result] [data-p80]')).toBeVisible({ timeout: 60_000 });
  const after = (await api.get(`/project-controls/projects/${project.id}/risks`)) as Risks;
  expect(after.latest).toBeTruthy();
  expect(after.latest!.p80Finish >= after.latest!.p50Finish).toBe(true);
  await expect(planner.locator('[data-sim-drivers]')).toContainText(mine.number);

  /* the quality engineer reads the register and cannot record */
  const viewer = await signedIn(browser, QC);
  const vapi = await apiOf(viewer);
  const read = (await vapi.get(`/project-controls/projects/${project.id}/risks`)) as Risks;
  expect(read.canManage).toBe(false);
  expect(read.items.some((x) => x.id === mine.id)).toBe(true);
  expect((await vapi.raw('post', `/project-controls/projects/${project.id}/risks/simulate`, {})).status()).toBe(403);
  await viewer.goto(`/app/?lang=en#/p/${project.id}?tab=risks`);
  await expect(viewer.locator(`[data-risk="${mine.number}"]`)).toBeVisible();
  await expect(viewer.getByRole('button', { name: 'New risk' })).toHaveCount(0);

  /* tidy: the test's risk is removed */
  const del = await planner.request.delete(`/api/v1/project-controls/projects/${project.id}/risks/${mine.id}`, { headers: { 'x-csrf-token': (await (await planner.request.get('/api/v1/identity/sessions/current')).json()).csrfToken, origin: 'https://staging.pax-parmis.fr' } });
  expect(del.status()).toBe(204);
  await planner.context().close(); await viewer.context().close();
});
