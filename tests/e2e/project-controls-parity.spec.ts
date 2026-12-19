/* Gate 5 on STAGING (ADR-051) for track 1 of the legacy parity (project controls): the planner of EPC-01 uses, on the
   real server and database, the three-level progress weights (draft, approval, a stage reached proposed for approval),
   the project cash flow (assumptions saved, the monthly table, the Excel copy), the CEO view of all projects, the
   people-and-machines page, the milestone evidence files, and the schedule grid's legacy tools (filters, duplicate
   block, grouping, link mode). Synthetic data in the sandbox company; nothing the other scenarios read is left changed
   (the duplicate is undone, the stage proposal rejected, the evidence file removed). */
import { expect, test, type Page } from '@playwright/test';
import { demoPassword } from './demo-accounts';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const PLANNER = 'demo-epc.planner@example.invalid';
type Act = { id: string; code: string; phase?: string | null; [k: string]: unknown };
interface Sched { schedule: { version: number; startDate: string; calendar: string; holidays: string[]; deadline: string | null; dataDate: string | null; weightMode?: string } | null; activities: Act[] }

/* a sensitive step may ask for the password again (step-up): answered with the demo account's own */
async function stepUpIfAsked(page: Page) {
  const dlg = page.getByRole('dialog').filter({ has: page.getByLabel('Password') });
  if (await dlg.isVisible({ timeout: 3000 }).catch(() => false)) { await dlg.getByLabel('Password').fill(demoPassword(PLANNER)); await dlg.getByRole('button', { name: 'Confirm' }).click(); }
}

test('progress weights: sections, draft, approval and a stage reached proposed for approval', async ({ browser }) => {
  const planner = await signedIn(browser, PLANNER);
  const api = await apiOf(planner);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  const base = `/project-controls/projects/${project.id}`;
  /* setup: the two activities of EPC-01 are construction (section C) */
  const s = (await api.get(`${base}/schedule`)) as Sched;
  if (s.activities.some((a) => ['A100', 'A200'].includes(a.code) && a.phase !== 'C')) {
    await api.put(`${base}/schedule`, { version: s.schedule!.version, startDate: s.schedule!.startDate, calendar: s.schedule!.calendar, holidays: s.schedule!.holidays, deadline: s.schedule!.deadline, dataDate: s.schedule!.dataDate,
      activities: s.activities.map(({ result: _r, ...a }) => (['A100', 'A200'].includes(a.code) ? { ...a, phase: 'C' } : a)) });
  }
  const before = await api.get(`${base}/progress-weights`) as { current: { number: number } | null };

  await planner.goto(`/app/?lang=en#/p/${project.id}?tab=weights`);
  await expect(planner.locator('[data-weights]')).toBeVisible();
  await planner.getByLabel('Activities share their unit by').selectOption('equal');
  if (before.current) await planner.getByLabel('Why the weights change').fill(`e2e ${new Date().toISOString().slice(0, 16)}`);
  await planner.locator('[data-save-weights]').click();
  await expect(planner.getByText('Saved.').first()).toBeVisible();
  /* only section C holds activities: it takes 100 %, A100 and A200 half each */
  await expect(planner.locator('[data-weights-table] [data-phase="C"]')).toHaveAttribute('data-weight', '100');
  await planner.locator('[data-approve-weights]').click();
  await planner.getByLabel('Reference (letter, minutes)').fill('MOM-E2E');
  await planner.getByRole('dialog').getByRole('button', { name: 'Approve and lock' }).click();
  await stepUpIfAsked(planner);
  await expect(planner.locator('[data-weight-history] [data-status="approved"]')).toHaveCount(1, { timeout: 30_000 });
  const after = await api.get(`${base}/progress-weights`) as { current: { number: number; reference: string }; inForce: { weights: Record<string, number> } };
  expect(after.current.reference).toBe('MOM-E2E');
  expect(Object.values(after.inForce.weights).map((v) => Math.round(v * 100))).toEqual([50, 50]);

  /* a procurement stage reached on A200 waits for project controls' approval */
  const form = planner.locator('[data-stage-mark-form]');
  await form.getByLabel('Activity').selectOption(s.activities.find((a) => a.code === 'A200')!.id);
  await form.getByLabel('Kind').selectOption('procurement');
  await form.getByLabel('Stage').selectOption('po');
  await form.getByLabel('Reference').fill('PO-E2E');
  await form.locator('[data-record-stage]').click();
  await expect(planner.getByText(/proposed for approval/)).toBeVisible();
  const props = await api.get(`${base}/schedule/proposals`) as { pending: { id: string; source: string; code: string; percent: number }[] };
  const mine = props.pending.find((x) => x.source === 'stages' && x.code === 'A200');
  expect(mine?.percent).toBe(25);
  /* tidy: rejected, so the schedule keeps its progress */
  await api.post(`${base}/schedule/proposals/decide`, { ids: [mine!.id], decision: 'reject', note: 'e2e: tidy' });
  await planner.context().close();
});

test('cash flow: the assumptions are kept, the months show in and out, the Excel copy downloads', async ({ browser }) => {
  const planner = await signedIn(browser, PLANNER);
  const api = await apiOf(planner);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  await planner.goto(`/app/?lang=en#/p/${project.id}?tab=cashflow`);
  const page = planner.locator('[data-cashflow]');
  await expect(page).toBeVisible();
  const value = String(1_000_000 + (Date.now() % 1000));
  await page.getByLabel(/^Contract value/).fill(value);
  await page.getByLabel('Retention (%)').fill('5');
  await page.getByLabel('Client pays after (days)').fill('30');
  await page.locator('[data-save-cashflow]').click();
  await expect.poll(async () => ((await api.get(`/project-controls/projects/${project.id}/cashflow`)) as { settings: { contractValue: number } }).settings.contractValue, { timeout: 30_000 }).toBe(Number(value));
  await expect(page.locator('[data-cashflow-table] [data-month]').first()).toBeVisible();
  const dl = planner.waitForEvent('download');
  await page.locator('[data-cashflow-excel]').click();
  expect((await dl).suggestedFilename()).toMatch(/cashflow\.xlsx$/);
  await planner.context().close();
});

test('the CEO view lists EPC-01 with its progress; people and machines and the milestone evidence files work', async ({ browser }) => {
  const planner = await signedIn(browser, PLANNER);
  const api = await apiOf(planner);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  await planner.goto('/app/?lang=en#/m/project-controls/portfolio');
  await expect(planner.locator('[data-portfolio] [data-project="EPC-01"]')).toBeVisible();
  const pf = await api.get('/project-controls/portfolio') as { items: { code: string; hasSchedule: boolean }[] };
  expect(pf.items.find((x) => x.code === 'EPC-01')?.hasSchedule).toBe(true);

  await planner.goto(`/app/?lang=en#/p/${project.id}?tab=actuals`);
  await expect(planner.locator('[data-actuals]')).toBeVisible();
  const ra = await api.get(`/project-controls/projects/${project.id}/resource-actuals?from=2026-09-01&to=2026-12-31`) as { source: boolean; days: unknown[] };
  expect(ra.source).toBe(true);

  /* evidence: a file uploaded on the milestone M900, kept, then removed */
  const s = (await api.get(`/project-controls/projects/${project.id}/schedule`)) as Sched;
  const m900 = s.activities.find((a) => a.code === 'M900')!;
  if (s.schedule?.dataDate) {
    await planner.goto(`/app/?lang=en#/p/${project.id}?tab=milestones`);
    await planner.getByRole('row', { name: /M900/ }).getByRole('button', { name: /Record/ }).click();
    const dlg = planner.getByRole('dialog');
    await dlg.locator('[data-evidence-files] input[type="file"]').setInputFiles({ name: 'evidence-e2e.txt', mimeType: 'text/plain', buffer: Buffer.from('synthetic evidence') });
    await expect(dlg.getByText('evidence-e2e.txt')).toBeVisible({ timeout: 30_000 });
    await dlg.getByRole('button', { name: /clear the date/ }).click().catch(() => undefined);
    await dlg.getByRole('button', { name: /^Record/ }).last().click();
    await expect.poll(async () => ((await api.get(`/project-controls/projects/${project.id}/activities/${m900.id}/evidence`)) as { items: { name: string }[] }).items.map((x) => x.name), { timeout: 30_000 }).toContain('evidence-e2e.txt');
    await api.put(`/project-controls/projects/${project.id}/activities/${m900.id}/evidence`, { fileIds: [] });
  }
  await planner.context().close();
});

test('the schedule grid: legacy filters, duplicate a block (undone), group by status, link mode', async ({ browser }) => {
  const planner = await signedIn(browser, PLANNER);
  const api = await apiOf(planner);
  const project = ((await api.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  await planner.goto(`/app/?lang=en#/p/${project.id}?tab=schedule`);
  await expect(planner.getByText('A100', { exact: true }).first()).toBeVisible();
  /* a legacy filter */
  await planner.getByRole('button', { name: 'All', exact: true }).click();
  await planner.getByRole('menuitem', { name: 'Not finished' }).click();
  await expect(planner.getByRole('button', { name: 'Not finished' })).toBeVisible();
  await planner.getByRole('button', { name: 'Not finished' }).click();
  await planner.getByRole('menuitem', { name: 'All', exact: true }).click();
  /* duplicate the block of A100, then undo */
  await planner.getByText('A100', { exact: true }).first().click();
  await planner.getByRole('button', { name: 'Duplicate the block' }).click();
  await expect(planner.getByText('A100-C', { exact: true }).first()).toBeVisible();
  await planner.getByRole('button', { name: /^Undo/ }).click();
  await expect(planner.getByText('A100-C', { exact: true })).toHaveCount(0);
  /* group by status */
  await planner.getByRole('button', { name: 'Group' }).click();
  await planner.getByRole('menuitem', { name: 'By status' }).click();
  await expect(planner.locator('[data-group-row]').first()).toBeVisible();
  await planner.getByRole('button', { name: 'By status' }).click();
  await planner.getByRole('menuitem', { name: 'WBS order' }).click();
  /* link mode switches the bars to drawing links */
  await planner.getByRole('button', { name: /Link mode/ }).click();
  await expect(planner.locator('[data-link-mode="on"]')).toBeVisible();
  await planner.context().close();
});
