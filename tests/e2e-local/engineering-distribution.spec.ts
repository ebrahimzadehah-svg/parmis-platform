import { expect, test, type APIRequestContext } from '@playwright/test';

/* E-2f (ADR-089): the distribution of issued documents in the browser, against the mock whose rules are the real domain
   (@pax/domain engineering-distribution). The sample drawing A-ST-DWG-001 (structure) is at rev 0, issued for
   construction; the mock's user is «مدیر نمونه». */

const P = '0193aaaa-0000-7000-8000-000000000101';
const ME = '0193aaaa-0000-7000-8000-0000000000a1';
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eng/reset')); });

async function rule(request: APIRequestContext, b: string | undefined, data: Record<string, unknown>) {
  expect((await request.post(api(b, `/engineering/projects/${P}/distribution`), { data: { purposes: ['IFC'], role: 'information', medium: 'electronic', copies: null, ...data } })).status()).toBe(200);
}
/* a new revision of a document, approved inside the company and put on a draft transmittal */
async function ready(request: APIRequestContext, b: string | undefined, docId: string, purpose = 'IFC') {
  const r = await (await request.post(api(b, `/engineering/documents/${docId}/revisions`), { data: { fileIds: ['f-dwg'] } })).json();
  await request.post(api(b, `/engineering/revisions/${r.id}/submit`), { data: { expectedVersion: 1 } });
  await request.post(api(b, `/__e2e/eng/approve/${r.id}`));
  const t = await (await request.post(api(b, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose, lines: [{ revisionId: r.id }] } })).json();
  return { rev: r as { id: string; code: string }, tr: t.id as string };
}
async function send(request: APIRequestContext, b: string | undefined, tr: string, sentOn: string) {
  const v = (await (await request.get(api(b, `/engineering/transmittals/${tr}`))).json()).transmittal.version;
  expect((await request.post(api(b, `/engineering/transmittals/${tr}/send`), { data: { sentOn, expectedVersion: v } })).status()).toBe(200);
}

test('the matrix: a colleague for action on paper (refused without copies), an outside party for information; changed and removed', async ({ page }) => {
  await page.goto(`/?lang=en#/eng?project=${P}&view=distribution`);
  await expect(page.getByRole('navigation', { name: 'Engineering sections' }).getByRole('button', { name: 'Distribution matrix', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('No rule yet')).toBeVisible();
  await page.locator('[data-dist-add]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Choose a colleague').selectOption({ label: 'مدیر نمونه' });
  await dlg.getByLabel('Discipline').selectOption('ST');
  await dlg.getByLabel('For', { exact: true }).selectOption('action');
  await dlg.getByLabel('Copy', { exact: true }).selectOption('paper');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toContainText('Paper needs a number of copies (1 to 50)');
  await expect(dlg.getByRole('alert')).toHaveCount(1);
  await dlg.getByLabel('Paper copies').fill('2');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  const mine = page.locator('[data-dist-rule="مدیر نمونه"]');
  await expect(mine).toContainText('ST');
  await expect(mine).toContainText('Action');
  await expect(mine).toContainText('Paper × 2');
  await expect(mine).toContainText('IFC');
  /* an outside party, any discipline, any purpose */
  await page.locator('[data-dist-add]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('A party outside PAX').check();
  await dlg.getByLabel('Recipient’s name').fill('Client site office');
  await dlg.locator('[data-dist-purposes] input[type="checkbox"]').first().check();
  await dlg.locator('[data-dist-purposes] input[type="checkbox"]').first().uncheck();
  await dlg.locator('[data-dist-purposes] label', { hasText: 'IFC' }).locator('input').uncheck();
  await dlg.getByRole('button', { name: 'Save' }).click();
  const client = page.locator('[data-dist-rule="Client site office"]');
  await expect(client).toContainText('Any purpose');
  await expect(client).toContainText('A party outside PAX');
  /* changed, then removed */
  await client.getByRole('button', { name: 'Change the rule' }).click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('For', { exact: true }).selectOption('action');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(client).toContainText('Action');
  await client.getByRole('button', { name: 'Remove' }).click();
  await expect(page.locator('[data-dist-rule="Client site office"]')).toHaveCount(0);
  await expect(mine).toBeVisible();
});

test('issued: copies to the matrix, receipts (an outside one recorded with its date), my copy acknowledged; the next revision supersedes it and it stops opening', async ({ page, request, baseURL }) => {
  await rule(request, baseURL, { recipientUserId: ME, discipline: 'ST', role: 'action', medium: 'paper', copies: 2 });
  await rule(request, baseURL, { recipientName: 'Client site office', purposes: [] });
  /* an electrical colleague's rule does not match a structural drawing */
  await rule(request, baseURL, { recipientUserId: '0193aaaa-0000-7000-8000-0000000000a2', discipline: 'EL' });
  const a = await ready(request, baseURL, 'd1');
  await page.goto(`/?lang=en#/eng/tr/${a.tr}`);
  /* a draft makes no copies */
  await expect(page.locator('[data-tr-copies]')).toHaveCount(0);
  await send(request, baseURL, a.tr, '2026-12-01');
  await page.reload();
  const copies = page.locator('[data-tr-copies] tbody tr');
  await expect(copies).toHaveCount(2);
  await expect(page.locator('[data-tr-copy="مدیر نمونه|A-ST-DWG-001"]')).toContainText('Paper × 2');
  const outside = page.locator('[data-tr-copy="Client site office|A-ST-DWG-001"]');
  await expect(outside.locator('[data-copy-state="awaiting"]')).toBeVisible();
  /* only an outside party's receipt is recorded by document control */
  await expect(page.locator('[data-tr-copy="مدیر نمونه|A-ST-DWG-001"] [data-record-receipt]')).toHaveCount(0);
  await outside.locator('[data-record-receipt]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Received on').fill('2026-11-30');
  await dlg.getByLabel('Receipt or letter reference').fill('CSO-118');
  await dlg.getByRole('button', { name: 'Record receipt' }).click();
  await expect(dlg).toContainText('The receipt is dated between the day it was sent and today.');
  await dlg.getByLabel('Received on').fill('2026-12-02');
  await dlg.getByRole('button', { name: 'Record receipt' }).click();
  await expect(outside.locator('[data-copy-state="acknowledged"]')).toBeVisible();
  await expect(outside).toContainText('CSO-118');
  /* the module home asks me for my receipt */
  await page.goto(`/?lang=en#/eng?project=${P}`);
  await page.locator('[data-work-item="copy"]').click();
  /* my copies: open it, acknowledge it */
  const my = page.locator(`[data-my-copy="A-ST-DWG-001|${a.rev.code}"]`);
  await expect(my.locator('[data-copy-state="awaiting"]')).toBeVisible();
  await expect(my.getByRole('link', { name: /f-dwg/ })).toHaveAttribute('href', /\/engineering\/copies\/.+\/files\/f-dwg$/);
  await my.locator('[data-ack]').click();
  await expect(my.locator('[data-copy-state="acknowledged"]')).toBeVisible();
  await expect(my.locator('[data-ack]')).toHaveCount(0);
  /* the next revision issued for construction: the copy of the earlier one is superseded and no longer opens */
  const b = await ready(request, baseURL, 'd1');
  await send(request, baseURL, b.tr, '2026-12-04');
  await page.reload();
  await expect(my.locator('[data-copy-state="superseded"]')).toBeVisible();
  await expect(my.locator('[data-do-not-use]')).toContainText(`rev ${b.rev.code} replaces it`);
  await expect(my.getByRole('link')).toHaveCount(0);
  const next = page.locator(`[data-my-copy="A-ST-DWG-001|${b.rev.code}"]`);
  await expect(next.locator('[data-copy-state="awaiting"]')).toBeVisible();
  /* the document shows who holds which revision */
  await page.goto('/?lang=en#/eng/doc/d1');
  await expect(page.locator('[data-doc-copies] li')).toHaveCount(4);
  await expect(page.locator('[data-doc-copies] [data-copy-state="superseded"]')).toHaveCount(2);
  /* the server refuses a receipt for a superseded copy */
  const mineNow = (await (await request.get(api(baseURL, '/engineering/copies/mine'))).json()).items as { id: string; state: string; version: number }[];
  const old = mineNow.find((c) => c.state === 'superseded')!;
  const r = await request.post(api(baseURL, `/engineering/copies/${old.id}/ack`), { data: { expectedVersion: old.version } });
  expect(r.status()).toBe(409);
});

test('a transmittal nobody in the matrix receives says so', async ({ page }) => {
  await page.goto('/?lang=en#/eng/tr/t1');
  await expect(page.locator('[data-copies-none]')).toHaveText('The distribution matrix sent this transmittal to nobody.');
});

test('in Persian on a phone: my copies read right to left and the receipt button stays inside its card', async ({ page, request, baseURL }) => {
  await rule(request, baseURL, { recipientUserId: ME });
  const a = await ready(request, baseURL, 'd1');
  await send(request, baseURL, a.tr, '2026-12-01');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa#/eng/copies');
  const card = page.locator(`[data-my-copy="A-ST-DWG-001|${a.rev.code}"]`);
  await expect(card.locator('[data-ack]')).toHaveText('رسید را تأیید می‌کنم');
  expect(await card.evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
  const box = (await card.boundingBox())!; const btn = (await card.locator('[data-ack]').boundingBox())!;
  expect(btn.x).toBeGreaterThanOrEqual(box.x - 1);
  expect(btn.x + btn.width).toBeLessThanOrEqual(box.x + box.width + 1);
  /* DEF-075: the document's number and title take the card's width, not a narrow column beside the badges */
  const title = (await card.getByText('نقشه‌ی فونداسیون').boundingBox())!;
  expect(title.width).toBeGreaterThan(box.width * 0.3);
  const num = (await card.locator('bdi', { hasText: 'A-ST-DWG-001' }).boundingBox())!;
  expect(num.height).toBeLessThan(40);
  /* the matrix counts copies in Persian digits */
  await rule(request, baseURL, { recipientName: 'دفتر کارگاه', medium: 'paper', copies: 2 });
  await page.goto(`/?lang=fa#/eng?project=${P}&view=distribution`);
  await expect(page.locator('[data-dist-rule="دفتر کارگاه"]')).toContainText('کاغذی × ۲');
});
