import { expect, test, type APIRequestContext } from '@playwright/test';

/* DEF-130 (internal audit E2-01): the client's answer is given once. Against the mock whose rule is the real domain
   (@pax/domain answerChange): a line already answered keeps its code; a correction needs a reason; a code the client's
   own reviewer signed in PAX is never corrected by document control. */

const P = '0193aaaa-0000-7000-8000-000000000101';
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eng/reset')); });
async function sent(request: APIRequestContext, b: string | undefined, via = 'email') {
  const r = await (await request.post(api(b, '/engineering/documents/d1/revisions'), { data: { fileIds: ['f-dwg'] } })).json();
  await request.post(api(b, `/engineering/revisions/${r.id}/submit`), { data: { expectedVersion: 1 } });
  await request.post(api(b, `/__e2e/eng/approve/${r.id}`));
  const t = await (await request.post(api(b, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via, purpose: 'IFA', lines: [{ revisionId: r.id }] } })).json();
  const v = (await (await request.get(api(b, `/engineering/transmittals/${t.id}`))).json()).transmittal.version;
  await request.post(api(b, `/engineering/transmittals/${t.id}/send`), { data: { sentOn: '2026-12-03', expectedVersion: v } });
  return t.id as string;
}
const trOf = async (request: APIRequestContext, b: string | undefined, id: string) => (await (await request.get(api(b, `/engineering/transmittals/${id}`))).json()).transmittal;

test('an answered line keeps its code; a correction needs a reason and is kept; the same code again changes nothing', async ({ page, request, baseURL }) => {
  const id = await sent(request, baseURL);
  let t = await trOf(request, baseURL, id);
  await request.post(api(baseURL, `/engineering/transmittals/${id}/answer`), { data: { lines: [{ lineId: t.lines[0].id, code: '4', answeredOn: '2026-12-05' }], expectedVersion: t.version } });
  await page.goto(`/?lang=en#/eng/tr/${id}`);
  await expect(page.locator('[data-tr-line] [data-code="4"]')).toBeVisible();
  await page.locator('[data-record-answer]').click();
  const dlg = page.getByRole('dialog');
  /* the answered code is locked until "correct" is chosen */
  await expect(dlg.getByLabel(/^Code /)).toBeDisabled();
  await dlg.locator('[data-correct-toggle]').check();
  await dlg.getByLabel(/^Code /).selectOption('1');
  /* no reason, no save */
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Why is it corrected?').fill('short');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Why is it corrected?').fill('Client letter CL-12 corrects the code');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.locator('[data-tr-line] [data-code="1"]')).toBeVisible();
  /* the server refuses a correction without a reason, and takes the same code again as no change */
  t = await trOf(request, baseURL, id);
  const noReason = await request.post(api(baseURL, `/engineering/transmittals/${id}/answer`), { data: { lines: [{ lineId: t.lines[0].id, code: '3', answeredOn: '2026-12-06' }], expectedVersion: t.version } });
  expect(noReason.status()).toBe(409);
  expect(JSON.stringify(await noReason.json())).toContain('answer:reason');
  const same = await request.post(api(baseURL, `/engineering/transmittals/${id}/answer`), { data: { lines: [{ lineId: t.lines[0].id, code: '1', answeredOn: '2026-12-06' }], expectedVersion: t.version } });
  expect(same.status()).toBe(204);
});

test('a code the client\'s reviewer signed in PAX is never corrected by document control', async ({ request, baseURL }) => {
  const st = (await (await request.get(api(baseURL, `/engineering/projects/${P}/settings`))).json()).settings;
  await request.put(api(baseURL, `/engineering/projects/${P}/settings`), { data: { ...st, externalReview: true } });
  const id = await sent(request, baseURL, 'pax');
  let t = await trOf(request, baseURL, id);
  await request.post(api(baseURL, `/engineering/review/transmittals/${id}/answer`), { data: { lines: [{ lineId: t.lines[0].id, code: '4' }], expectedVersion: t.version } });
  t = await trOf(request, baseURL, id);
  const r = await request.post(api(baseURL, `/engineering/transmittals/${id}/answer`), { data: { lines: [{ lineId: t.lines[0].id, code: '1', answeredOn: '2026-12-06', correction: 'We would like it to be approved' }], expectedVersion: t.version } });
  expect(r.status()).toBe(409);
  expect(JSON.stringify(await r.json())).toContain('answer:client-signed');
});

/* DEF-131 recheck (internal audit): a transmittal registered more than three days after it was sent, where the project
   deems approval given once the delay passes, needs a reason and the sending evidence, and is flagged. */
test('registered late with deemed approval on: reason and evidence asked, then flagged; off, nothing is asked', async ({ page, request, baseURL }) => {
  const st = (await (await request.get(api(baseURL, `/engineering/projects/${P}/settings`))).json()).settings;
  await request.put(api(baseURL, `/engineering/projects/${P}/settings`), { data: { ...st, deemed: { code: '2', clause: 'GC 5.3' } } });
  const r = await (await request.post(api(baseURL, '/engineering/documents/d1/revisions'), { data: { fileIds: ['f-dwg'] } })).json();
  await request.post(api(baseURL, `/engineering/revisions/${r.id}/submit`), { data: { expectedVersion: 1 } });
  await request.post(api(baseURL, `/__e2e/eng/approve/${r.id}`));
  const t = await (await request.post(api(baseURL, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose: 'IFA', lines: [{ revisionId: r.id }] } })).json();
  const back = new Date(Date.now() + 14 * 3600_000 - 30 * 86_400_000).toISOString().slice(0, 10);
  /* the server refuses without them */
  const v = (await trOf(request, baseURL, t.id)).version;
  const bare = await request.post(api(baseURL, `/engineering/transmittals/${t.id}/send`), { data: { sentOn: back, expectedVersion: v } });
  expect(bare.status()).toBe(400);
  expect(JSON.stringify(await bare.json())).toContain('send:sent-late:evidence');
  await page.goto(`/?lang=en#/eng/tr/${t.id}`);
  await page.locator('[data-send]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-late-send]')).toHaveCount(0);
  await dlg.getByLabel('Sent on').fill(back);
  await expect(dlg.locator('[data-late-send]')).toBeVisible();
  const send = dlg.getByRole('button', { name: 'Send', exact: true });
  await expect(send).toBeDisabled();
  await dlg.getByLabel('Why is it registered late?').fill('E-mailed a month ago, registered late');
  await expect(send).toBeDisabled();
  await dlg.locator('[data-late-send] input[type=file]').setInputFiles({ name: 'sent-mail.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 mail') });
  await expect(send).toBeEnabled();
  await send.click();
  await expect(dlg).toHaveCount(0);
  await expect(page.locator('[data-late-flag]')).toBeVisible();
  await page.goto('/?lang=en#/eng?view=transmittals');
  await expect(page.locator(`[data-transmittal] [data-late-flag]`).first()).toBeVisible();
});
