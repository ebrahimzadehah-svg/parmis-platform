/* Gate 5 on STAGING (ADR-051) for project controls: the planner of EPC-01 (project controller, set up by
   `demo ecosystem-operations`) records progress in the schedule workspace on the real server and database: a data date,
   the actual start and percent of an activity, saved; the schedule reads it back, and someone who only views the
   schedule cannot change it. Each run moves the data date and the progress of A100 (synthetic data, sandbox company). */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const PLANNER = 'demo-epc.planner@example.invalid';
const QC = 'demo-epc.qc@example.invalid';

interface Sched { schedule: { version: number; dataDate: string | null } | null; activities: { id: string; code: string; progress?: number; actualStart?: string | null }[] }

test('progress on the real server: the planner sets the data date and the progress of an activity; it is kept; a viewer cannot change it', async ({ browser }) => {
  const planner = await signedIn(browser, PLANNER);
  const api = await apiOf(planner);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  const before = await api.get(`/project-controls/projects/${project.id}/schedule`) as Sched;
  const a100 = before.activities.find((a) => a.code === 'A100')!;
  expect(a100, 'EPC-01 has its schedule (demo ecosystem-operations)').toBeTruthy();
  /* a value different from the last run, so the save is a real change */
  const pct = ((a100.progress ?? 0) + 15) % 90 + 5;
  const dataDate = new Date().toISOString().slice(0, 10);

  await planner.goto(`/app/?lang=en#/p/${project.id}?tab=schedule`);
  await planner.getByLabel('Data date').first().fill(dataDate);
  await planner.getByText('A100', { exact: true }).first().click();
  await planner.getByRole('tab', { name: 'Progress' }).click();
  if (!a100.actualStart) await planner.getByLabel('Actual start').fill('2026-09-01');
  await planner.getByRole('spinbutton', { name: 'Actual %' }).fill(String(pct));
  await planner.getByRole('button', { name: /^Save/ }).first().click();

  await expect.poll(async () => ((await api.get(`/project-controls/projects/${project.id}/schedule`)) as Sched).activities.find((a) => a.code === 'A100')?.progress, { timeout: 30_000 }).toBe(pct);
  const after = await api.get(`/project-controls/projects/${project.id}/schedule`) as Sched;
  expect(after.schedule?.dataDate).toBe(dataDate);
  expect(after.schedule!.version).toBeGreaterThan(before.schedule!.version);

  /* the quality engineer views the schedule but cannot record progress */
  const viewer = await signedIn(browser, QC);
  const vapi = await apiOf(viewer);
  const refused = await vapi.raw('put', `/project-controls/projects/${project.id}/schedule/progress`, { version: after.schedule!.version, dataDate, items: [{ id: a100.id, progress: 99, actualStart: '2026-09-01', actualFinish: null }] });
  expect(refused.status()).toBe(403);
  await viewer.goto(`/app/?lang=en#/p/${project.id}?tab=schedule`);
  await expect(viewer.getByRole('button', { name: /^Save/ })).toHaveCount(0);

  await planner.context().close(); await viewer.context().close();
});
