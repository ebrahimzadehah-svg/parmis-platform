/* ADR-056 on STAGING: staff self-service and the line manager, in the page, on the real server and database.
   The safety officer of demo-epc holds no forms role: they file their own leave from "Forms" › "New personal request";
   the name is theirs and cannot be changed; the first approval goes to their line manager (the operations manager), who
   approves it from the inbox; the request then moves on to HR. Each run leaves one leave request "E2E …" in demo-epc
   (synthetic data, sandbox company). The leave register itself is checked by the selftest and the local suite. */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const HSE = 'demo-epc.hse@example.invalid';
const OPS = 'demo-epc.ops@example.invalid';

test('an employee without a forms role files their own leave; their line manager approves it from the inbox', async ({ browser }) => {
  const emp = await signedIn(browser, HSE);
  const api = await apiOf(emp);
  const access = await api.get('/company-core/me/access') as { permissions: string[]; selfService?: boolean };
  expect(access.permissions).not.toContain('forms.entry.create');
  expect(access.selfService).toBe(true);
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const why = `E2E family visit ${new Date().toISOString().slice(0, 16).replace('T', ' ')}`;

  /* Forms is in the menu; the new request offers the personal forms only */
  await emp.goto('/app/?lang=en#/forms');
  await emp.getByRole('button', { name: 'New personal request' }).click();
  const dlg = emp.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: /Leave request/ })).toBeVisible();
  await expect(dlg.getByRole('button', { name: /Transmittal/ })).toHaveCount(0);
  await dlg.getByRole('button', { name: /Leave request/ }).click();
  await expect(emp).toHaveURL(/#\/forms\/new/);
  /* the person is the employee and is not editable */
  await expect(emp.locator('[data-locked-person]')).toContainText('HSE officer (synthetic)');
  await emp.getByLabel('Leave type').selectOption('annual');
  await emp.getByLabel('From').fill(day(20));
  await emp.getByLabel('To').fill(day(21));
  await emp.getByLabel('Description').fill(why);
  await emp.getByRole('button', { name: 'Send for approval' }).click();
  await expect(emp.getByText(/^Sent: /).first()).toBeVisible({ timeout: 30_000 });

  /* the line manager finds it in the inbox and approves it */
  const mgr = await signedIn(browser, OPS);
  await mgr.goto('/app/?lang=en#/inbox');
  const item = mgr.getByRole('button').filter({ hasText: 'HSE officer (synthetic)' }).filter({ hasText: /Leave/ }).first();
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
