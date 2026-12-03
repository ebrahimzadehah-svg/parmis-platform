/* Gate 5 on STAGING (ADR-051) for the forms module: a company-wide business trip order goes from its draft to its
   approval on the real server and database, by two real (synthetic) people of the demonstration company demo-epc:
     - the operations manager writes the order and sends it for approval in the page;
     - the safety officer, who supervises the company-wide staff requests in this demonstration, approves it from the
       inbox (the administrator is not used: that role requires two-step sign-in, as it should).
   A company-wide request skips the project manager's stage (ADR-055); the test checks that too. The draft's fields
   are written through the API with the requester's own session (the editor itself is covered by the local suite and
   the page crawler); sending, deciding and the result are done in the page. Each run leaves one approved order
   titled "E2E …" in demo-epc (synthetic data, sandbox company). */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const HSE = 'demo-epc.hse@example.invalid';
const OPS = 'demo-epc.ops@example.invalid';

test('a business trip order on the real server: written, sent for approval, approved by the person the route names, and shown approved to its requester', async ({ browser }) => {
  const requester = await signedIn(browser, OPS);
  const api = await apiOf(requester);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const place = `E2E Le Havre port ${stamp}`;

  /* who would approve it: the supervisor, a real person (no fallback); the project manager's stage is skipped (ADR-055) */
  const preview = await api.post('/forms/route-preview', { form: 'mission', projectId: null, data: {} }) as { stages: { key: string; skipped: string | null; groups: { fallback: boolean }[] }[] };
  expect(preview.stages.find((s) => s.key === 'pm')?.skipped).toBe('condition');
  const sup = preview.stages.find((s) => s.key === 'supervisor');
  expect(sup?.skipped).toBeNull();
  expect(sup?.groups.some((g) => g.fallback), 'the supervisor stage names a person, not the administrators fallback').toBe(false);

  /* 1. the draft, then the requester sends it from the form's page */
  const draft = await api.post('/forms/submissions', { form: 'mission', projectId: null, data: { p: 'Fitter E2E (synthetic)', place, from: day(7), to: day(9), veh: 'company', why: 'Witness the pump factory acceptance test' } }) as { id: string };
  await requester.goto(`/app/?lang=en#/forms/${draft.id}`);
  await expect(requester.getByText('Draft', { exact: true }).first()).toBeVisible({ timeout: 30_000 });
  await requester.getByRole('button', { name: 'Send for approval' }).click();
  await expect(requester).toHaveURL(new RegExp(`#/forms/${draft.id}/edit`));
  await requester.getByRole('button', { name: 'Send for approval' }).click();
  await expect(requester.getByText(/^Sent: /).first()).toBeVisible({ timeout: 30_000 });
  const sent = await api.get(`/forms/submissions/${draft.id}`) as { status: string; number: string | null; title: string };
  expect(sent.status).toBe('in_approval');
  expect(sent.number, 'a sent order is numbered').toBeTruthy();

  /* 2. the safety officer finds it in the inbox and approves it */
  const approver = await signedIn(browser, HSE);
  await approver.goto('/app/?lang=en#/inbox');
  const item = approver.getByRole('button').filter({ hasText: place });
  await expect(item).toBeVisible({ timeout: 30_000 });
  await item.click();
  await expect(approver).toHaveURL(/#\/requests\//);
  await approver.getByLabel(/Comment/).fill('Approved for the factory acceptance test (E2E)');
  await approver.getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(approver.getByRole('button', { name: 'Approve', exact: true })).toHaveCount(0, { timeout: 30_000 });

  /* 3. the requester sees it approved, with the decision in its history */
  await requester.goto(`/app/?lang=en#/forms/${draft.id}`);
  await expect(requester.getByText(/^(Approved|Final)$/).first()).toBeVisible({ timeout: 30_000 });
  const done = await api.get(`/forms/submissions/${draft.id}`) as { status: string };
  expect(['approved', 'final']).toContain(done.status);
  /* the person who sent it could not approve it: the approver is another person */
  await requester.goto('/app/?lang=en#/inbox');
  await expect(requester.getByRole('button').filter({ hasText: place })).toHaveCount(0);

  await requester.context().close(); await approver.context().close();
});
