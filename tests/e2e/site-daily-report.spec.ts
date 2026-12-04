/* Gate 5 on STAGING (ADR-051) for the site module: a daily site report goes from its draft to its approval on the real
   server and database, by two real (synthetic) people of demo-epc (set up by `demo ecosystem-operations`):
     - the quality engineer, reporter of the unit C.MAIN of EPC-01, writes the day and sends it for approval in the page;
     - the operations manager, approver of the unit, approves it from his inbox.
   The day's content is written through the API with the reporter's own session (the report editor is covered by the
   local suite and the page crawler); sending, deciding and the result are done in the page. Each run leaves one
   approved report in demo-epc (synthetic data, sandbox company). */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const QC = 'demo-epc.qc@example.invalid';
const OPS = 'demo-epc.ops@example.invalid';

test('a daily site report on the real server: written by the unit\'s reporter, sent, approved by its approver, shown approved', async ({ browser }) => {
  const reporter = await signedIn(browser, QC);
  const api = await apiOf(reporter);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  expect(project, 'demo-epc has its project EPC-01').toBeTruthy();
  const site = await api.get(`/site/projects/${project.id}`) as { units: { id: string; key: string }[] };
  const unit = site.units.find((u) => u.key === 'C.MAIN')!;
  expect(unit, 'the unit C.MAIN exists (demo ecosystem-operations)').toBeTruthy();

  /* 1. the day, written by the reporter: one crew line (a work outside the list, with its unit and foreman) */
  const date = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const stamp = new Date().toISOString().slice(11, 16);
  const r = await api.post(`/site/projects/${project.id}/reports`, { unitId: unit.id, date }) as { id: string };
  const draft = await api.get(`/site/reports/${r.id}`) as { version: number; content: Record<string, unknown> };
  await api.put(`/site/reports/${r.id}`, { expectedVersion: draft.version, content: {
    ...draft.content,
    work: [{ id: crypto.randomUUID(), kind: 'crew', free: { title: `E2E pipe support welding ${stamp}`, unit: 'pcs' }, quantity: 12, hours: 8, foreman: 'Foreman E2E (synthetic)', helpers: ['Welder E2E (synthetic)'] }],
  } });

  /* 2. the reporter sends it from the report page */
  await reporter.goto(`/app/?lang=en#/dr/${r.id}`);
  await reporter.getByRole('button', { name: 'Send for approval' }).first().click();
  const confirm = reporter.getByRole('dialog');
  await confirm.getByRole('button', { name: 'Send for approval' }).click();
  await expect.poll(async () => ((await api.get(`/site/reports/${r.id}`)) as { status: string }).status, { timeout: 30_000 }).toBe('submitted');
  const sent = await api.get(`/site/reports/${r.id}`) as { request: { id: string } | null; number: string | null };
  expect(sent.number, 'a sent report is numbered').toBeTruthy();

  /* 3. the approver: the report waits in his inbox; he approves it */
  const approver = await signedIn(browser, OPS);
  /* the approval task reaches the approver's inbox shortly after the sending (DEF-042 class: the scenario waits for it
     through the API first, then opens the page, as a person who reloads would) */
  const approverApi = await apiOf(approver);
  await expect.poll(async () => ((await approverApi.get('/workflow/inbox')) as { items: { title: string }[] }).items.some((i) => i.title.includes(sent.number!)), { message: `the approval task of ${sent.number} in the approver's inbox`, timeout: 90_000, intervals: [2_000, 5_000] }).toBe(true);
  await approver.goto('/app/?lang=en#/inbox');
  await expect(approver.getByRole('button').filter({ hasText: sent.number! })).toBeVisible({ timeout: 30_000 });
  await approver.getByRole('button').filter({ hasText: sent.number! }).click();
  await expect(approver).toHaveURL(/#\/requests\//);
  await approver.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(approver.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0, { timeout: 30_000 });

  /* 4. the reporter sees it approved */
  await expect.poll(async () => ((await api.get(`/site/reports/${r.id}`)) as { status: string }).status, { timeout: 30_000 }).toBe('approved');
  await reporter.goto(`/app/?lang=en#/dr/${r.id}`);
  await expect(reporter.getByText('Approved', { exact: true }).first()).toBeVisible({ timeout: 30_000 });

  await reporter.context().close(); await approver.context().close();
});
