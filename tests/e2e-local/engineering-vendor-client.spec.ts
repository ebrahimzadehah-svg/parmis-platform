import { expect, test } from '@playwright/test';

/* E-2g (ADR-089): a vendor's document on to the client and the client's answer back to the vendor, against the mock whose
   rules are the real domain (@pax/domain engineering-vendor forwardIssues, toReturn). The hook gives package PO-4410 with
   the pump datasheet A-ME-DAT-090 rev 001, received and reviewed with our code; the vendor resubmits within 7 days. */

const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
const P = '0193aaaa-0000-7000-8000-000000000101';
/* DEF-218: the dates are days before today, never fixed ones that age into overdue (as DEF-216) */
const ago = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
const plus = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eng/reset')); });

test('our code back to the vendor; on to the client; the client\'s answer back to the vendor with its resubmission date; then nothing more goes back', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/eng/vendor-reviewed'), { data: { code: '2' } });
  /* our code goes back first */
  await page.goto('/?lang=en#/eng/pkg/pk9');
  const doc = page.locator('[data-vdrl-doc="A-ME-DAT-090"]');
  await expect(doc).toContainText('ready to go back');
  await page.locator('[data-give-back]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-return-line="A-ME-DAT-090"]')).toContainText('Approved with comments');
  await expect(dlg.locator('[data-client-answer]')).toHaveCount(0);
  await dlg.getByLabel('Sent on').fill(ago(4));
  await dlg.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-returns] li')).toHaveCount(1);
  await expect(page.locator('[data-give-back]')).toHaveCount(0);
  /* on to the client: offered among what is ready, with its package and our code */
  await page.goto(`/?lang=en#/eng?project=${P}&view=transmittals`);
  await expect(page.locator('[data-ready] [data-vendor-tag="PO-4410"]')).toHaveText('Vendor · PO-4410 · our code 2');
  await page.locator('[data-new-transmittal]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-forward-help]')).toBeVisible();
  await dlg.getByLabel('To').fill('Client engineering');
  await dlg.getByLabel('Purpose').selectOption('IFA');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-eng-transmittal="draft"]')).toBeVisible();
  await page.locator('[data-send]').click();
  await page.getByRole('dialog').getByLabel('Sent on').fill(ago(3));
  await page.getByRole('dialog').getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-tr-state="sent"]')).toBeVisible();
  const trUrl = page.url();
  /* no longer offered, and the package says it is with the client */
  await page.goto(`/?lang=en#/eng?project=${P}&view=transmittals`);
  await expect(page.locator('[data-ready] [data-vendor-tag]')).toHaveCount(0);
  await page.goto('/?lang=en#/eng/pkg/pk9');
  await expect(doc.locator('[data-with-client]')).toHaveText('with the client');
  /* the client asks for a new revision */
  await page.goto(trUrl);
  await page.locator('[data-record-answer]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Code A-ME-DAT-090').selectOption('3');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-tr-line="A-ME-DAT-090"] [data-code="3"]')).toBeVisible();
  /* the client's answer goes back to the vendor: the deciding code, and the vendor's new due date */
  await page.goto('/?lang=en#/eng/pkg/pk9');
  await expect(doc.locator('[data-client-back]')).toContainText('the client’s answer');
  await expect(doc.locator('[data-client-code="3"]')).toContainText('Revise and resubmit');
  await expect(doc.locator('[data-our-code="2"]')).toBeVisible();
  await page.locator('[data-give-back]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-return-line="A-ME-DAT-090"]')).toContainText('Revise and resubmit');
  await expect(dlg.locator('[data-client-answer]')).toBeVisible();
  await dlg.getByLabel('Sent on').fill(ago(1));
  await dlg.getByRole('button', { name: 'Send' }).click();
  await expect(page.locator('[data-returns] li')).toHaveCount(2);
  await expect(page.locator('[data-give-back]')).toHaveCount(0);
  /* the newest return carries the client's code and the vendor's due date: 7 days after the day it was sent */
  await expect(page.locator('[data-returns] li').first()).toContainText(/12\/2026|2026/);
  await page.locator('[data-returns] a').first().click();
  await expect(page.locator('[data-tr-line="A-ME-DAT-090"] [data-code="3"]')).toBeVisible();
  const ret = (await (await request.get(api(baseURL, '/engineering/packages/pk9'))).json()).returns[0];
  expect(ret.dueOn).toBe(plus(ago(1), 7));
});

test('not on to the client: a code that stops the work, a document the client does not review, nor twice', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/eng/vendor-reviewed'), { data: { code: '3' } });
  await page.goto(`/?lang=en#/eng?project=${P}&view=transmittals`);
  await expect(page.locator('[data-ready] [data-vendor-tag]')).toHaveCount(0);
  /* the server says why */
  let r = await request.post(api(baseURL, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose: 'IFA', lines: [{ revisionId: 'rv9' }] } });
  expect(r.status()).toBe(400);
  expect(JSON.stringify(await r.json())).toContain('forward:not-proceed');
  await request.post(api(baseURL, '/__e2e/eng/reset'));
  await request.post(api(baseURL, '/__e2e/eng/vendor-reviewed'), { data: { code: '1', clientReview: false } });
  await page.reload();
  await expect(page.locator('[data-ready] [data-vendor-tag]')).toHaveCount(0);
  r = await request.post(api(baseURL, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose: 'IFA', lines: [{ revisionId: 'rv9' }] } });
  expect(JSON.stringify(await r.json())).toContain('forward:no-client-review');
  await request.post(api(baseURL, '/__e2e/eng/reset'));
  await request.post(api(baseURL, '/__e2e/eng/vendor-reviewed'), { data: { code: '1' } });
  expect((await request.post(api(baseURL, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose: 'IFA', lines: [{ revisionId: 'rv9' }] } })).status()).toBe(201);
  r = await request.post(api(baseURL, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose: 'IFA', lines: [{ revisionId: 'rv9' }] } });
  expect(JSON.stringify(await r.json())).toContain('forward:forwarded');
});

test('in Persian: the vendor tag of a document ready for the client reads right to left', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/eng/vendor-reviewed'), { data: { code: '1' } });
  await page.goto(`/?lang=fa#/eng?project=${P}&view=transmittals`);
  const tag = page.locator('[data-ready] [data-vendor-tag="PO-4410"]');
  await expect(tag).toHaveText('فروشنده · PO-4410 · کد ما 1');
  expect(await tag.evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
});
