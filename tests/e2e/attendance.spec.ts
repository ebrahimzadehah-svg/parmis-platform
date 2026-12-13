/* ADR-058 on STAGING: daily attendance of the HR module (beta, granted to demo-epc by `demo ecosystem-operations`), on
   the real server and database:
     - the HR officer enters the day in the page: the planner absent, everyone else present by default;
     - a daily site report of the same day names the planner as foreman; its approval (by the unit's approver) becomes his
       presence through the report's event;
     - the month then shows that day as a conflict for a person to settle, never settled by itself.
   Each run uses a past day not used before by the previous runs it can see, and leaves one approved report and one
   day entry in demo-epc (synthetic data, sandbox company). */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);

const HRM = 'demo-epc.hrm@example.invalid';
const QC = 'demo-epc.qc@example.invalid';
const OPS = 'demo-epc.ops@example.invalid';

interface Month { dates: string[]; people: { ref: string; name: string; days: Record<string, { status: string; conflict: string | null }> }[] }

test('attendance: the daily entry says absent, an approved daily report says present: the day is a conflict', async ({ browser }) => {
  const hrm = await signedIn(browser, HRM);
  const api = await apiOf(hrm);
  const people = (await api.get('/company-core/people') as { items: { userId: string; displayName: string | null }[] }).items;
  const planner = people.find((p) => p.displayName === 'Planner (synthetic)')!;
  expect(planner, 'the planner exists (demo ecosystem-operations)').toBeTruthy();

  /* a past working day whose entry has not marked the planner absent yet (each run takes the next one back) */
  /* this month or one of the 35 before it (DEF-195: every staging release takes one day, so six months ran out) */
  const today = new Date().toISOString().slice(0, 10);
  let month = ''; let D: string | undefined;
  for (let back = 0; back < 36 && !D; back++) {
    const first = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)) - 1 - back, 1));
    month = first.toISOString().slice(0, 7);
    const m0 = await api.get(`/hr/attendance/month?month=${month}&view=all`) as Month;
    const mine = m0.people.find((p) => p.ref === planner.userId)!;
    D = [...m0.dates].reverse().find((d) => d < today && mine.days[d] && !['off', 'absent', 'leave', 'mission'].includes(mine.days[d]!.status) && !mine.days[d]!.conflict);
  }
  expect(D, 'a free past working day in the last three years').toBeTruthy();

  /* 1. the HR officer's daily entry in the page: the planner absent */
  await hrm.goto('/app/?lang=en#/attendance?view=entry');
  await hrm.getByLabel('Date', { exact: true }).fill(D!);
  await expect(hrm.locator('[data-entry-row="Planner (synthetic)"]')).toBeVisible({ timeout: 30_000 });
  await hrm.getByLabel('Status · Planner (synthetic)').selectOption('absent');
  await hrm.locator('[data-save-attendance]').click();
  await expect.poll(async () => ((await api.get(`/hr/attendance/month?month=${month}&view=all`)) as Month).people.find((p) => p.ref === planner.userId)?.days[D!]?.status, { timeout: 30_000 }).toBe('absent');

  /* 2. the daily report of that day names him as foreman; the unit's approver approves it */
  const reporter = await signedIn(browser, QC);
  const rapi = await apiOf(reporter);
  const project = ((await rapi.get('/company-core/projects')).items as { id: string; code: string }[]).find((p) => p.code === 'EPC-01')!;
  const unit = (await rapi.get(`/site/projects/${project.id}`) as { units: { id: string; key: string }[] }).units.find((u) => u.key === 'C.MAIN')!;
  const r = await rapi.post(`/site/projects/${project.id}/reports`, { unitId: unit.id, date: D }) as { id: string };
  const draft = await rapi.get(`/site/reports/${r.id}`) as { version: number; content: Record<string, unknown> };
  await rapi.put(`/site/reports/${r.id}`, { expectedVersion: draft.version, content: { ...draft.content, work: [{ id: crypto.randomUUID(), kind: 'crew', free: { title: 'E2E survey of the pipe rack', unit: 'm' }, quantity: 40, hours: 6, foreman: planner.userId, helpers: [] }] } });
  const v = (await rapi.get(`/site/reports/${r.id}`) as { version: number }).version;
  await rapi.post(`/site/reports/${r.id}/submit`, { expectedVersion: v });
  const sent = await rapi.get(`/site/reports/${r.id}`) as { request: { id: string; round: number; currentStage: string } };
  const approver = await signedIn(browser, OPS);
  await approver.goto(`/app/?lang=en#/requests/${sent.request.id}`);
  await approver.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect.poll(async () => ((await rapi.get(`/site/reports/${r.id}`)) as { status: string }).status, { timeout: 30_000 }).toBe('approved');

  /* 3. the report's approval reaches attendance (its event, delivered within a minute or two): a conflict, not a choice */
  await expect.poll(async () => ((await api.get(`/hr/attendance/month?month=${month}&view=all`)) as Month).people.find((p) => p.ref === planner.userId)?.days[D!]?.conflict, { timeout: 180_000, intervals: [5_000] }).toBe('absent-but-reported');
  await hrm.goto(`/app/?lang=en#/attendance?view=all&month=${month}`);
  await expect(hrm.locator(`[data-attendance-row="Planner (synthetic)"] [data-day="${D}"]`)).toHaveAttribute('data-conflict', 'absent-but-reported', { timeout: 30_000 });

  await hrm.context().close(); await reporter.context().close(); await approver.context().close();
});
