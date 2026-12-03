/* ADR-056 on STAGING: staff self-service and the line manager, in the page, on the real server and database.
   The quality engineer of demo-epc files their own leave in the page; the first approval goes to their line manager
   (the operations manager), not to a role holder: he approves it from the inbox, and the request moves on to HR. The
   self-service path of an employee with no forms role at all is checked by the selftest (every demo person holds one). Each run leaves one leave request "E2E …" in demo-epc
   (synthetic data, sandbox company). The leave register itself is checked by the selftest and the local suite. */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const QC = 'demo-epc.qc@example.invalid';
const OPS = 'demo-epc.ops@example.invalid';

test('an employee files their own leave; their line manager, not a role holder, approves it from the inbox', async ({ browser }) => {
  const emp = await signedIn(browser, QC);
  const api = await apiOf(emp);
  const access = await api.get('/company-core/me/access') as { selfService?: boolean };
  expect(access.selfService).toBe(true);
  /* the route names the line manager */
  const me = (await api.get('/identity/sessions/current') as { user: { id: string } }).user.id;
  const pv = await api.post('/forms/route-preview', { form: 'leave', projectId: null, data: { p: me } }) as { stages: { key: string; groups: { members: string[]; fallback: boolean }[] }[]; names: Record<string, string | null> };
  const first = pv.stages.find((s) => s.key === 'supervisor')!;
  expect(first.groups.flatMap((g) => g.members).map((u) => pv.names[u])).toEqual(['Operations manager (synthetic)']);
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const why = `E2E family visit ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;

  /* from the leave register: "Request leave" opens the leave form */
  await emp.goto('/app/?lang=en#/leave');
  await emp.getByRole('button', { name: 'Request leave' }).click();
  await expect(emp).toHaveURL(/#\/forms\/new/);
  await emp.getByLabel('Leave type').selectOption('annual');
  await emp.getByRole('textbox', { name: /^From/ }).fill(day(20));
  await emp.getByLabel('To', { exact: true }).fill(day(21));
  await emp.getByLabel('Description', { exact: true }).fill(why);
  await emp.getByRole('button', { name: 'Send for approval' }).click();
  await expect(emp.getByText(/^Sent: /).first()).toBeVisible({ timeout: 30_000 });

  /* the line manager finds it in the inbox and approves it */
  const mgr = await signedIn(browser, OPS);
  await mgr.goto('/app/?lang=en#/inbox');
  const item = mgr.getByRole('button').filter({ hasText: 'Quality engineer (synthetic)' }).filter({ hasText: /Leave/ }).first();
  await expect(item).toBeVisible({ timeout: 30_000 });
  await item.click();
  await expect(mgr).toHaveURL(/#\/requests\//);
  await expect(mgr.getByText(why)).toBeVisible({ timeout: 30_000 });
  await mgr.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(mgr.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0, { timeout: 30_000 });

  /* the employee sees the manager's approval; the request goes on to HR */
  const mine = (await api.get('/forms/submissions') as { items: { id: string; title: string; status: string }[] }).items;
  const sent = mine.find((x) => x.status === 'in_approval' || x.status === 'approved');
  expect(sent, 'the leave request is in the employee\'s list').toBeTruthy();
  const d = await api.get(`/forms/submissions/${sent!.id}`) as { data: { p: string }; request: { currentStage: string | null; route: { key: string }[] } | null };
  expect(d.request?.currentStage).not.toBe('supervisor');

  await emp.context().close(); await mgr.context().close();
});
