import { expect, test } from '@playwright/test';

/* E-2e (ADR-089; owner, 1405/09/16): approval deemed when the client's delay passes, in the browser, against the mock
   whose rules are the real domain (@pax/domain engineering deemedIssues). The sample transmittal A-TR-0001 asks the
   client to review the specification A-ME-SPC-002, due in a week. Off by default; on only with a code that counts as
   approval and the contract clause; never automatic. */

const api = (baseURL: string | undefined, p: string) => `${baseURL}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eng/reset')); });

async function switchOn(request: import('@playwright/test').APIRequestContext, baseURL: string | undefined) {
  const s = (await (await request.get(api(baseURL, '/engineering/projects/0193aaaa-0000-7000-8000-000000000101/settings'))).json()).settings;
  expect((await request.put(api(baseURL, '/engineering/projects/0193aaaa-0000-7000-8000-000000000101/settings'), { data: { ...s, deemed: { code: '2', clause: 'GC 5.3' } } })).status()).toBe(204);
}

test('the project switches it on with a code that counts as approval and the clause; refused without the clause', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=settings');
  const box = page.locator('[data-deemed-settings]');
  await expect(box.locator('[data-deemed-on]')).not.toBeChecked();
  await box.locator('[data-deemed-on]').check();
  /* only the codes that count as approval are offered (PAX set: 1 and 2) */
  const code = box.getByLabel('The code deemed given');
  await expect(code.locator('option')).toHaveCount(2);
  await expect(code).toHaveValue('1');
  await page.locator('[data-save-settings]').click();
  await expect(page.locator('[data-eng-settings]')).toContainText('Give the contract clause that provides for it.');
  await code.selectOption('2');
  await box.getByLabel('Contract clause').fill('GC 5.3');
  await page.locator('[data-save-settings]').click();
  await expect(page.locator('[data-eng-settings]')).not.toContainText('Give the contract clause');
  await page.reload();
  await expect(page.locator('[data-deemed-on]')).toBeChecked();
  await expect(page.locator('[data-deemed-settings]').getByLabel('Contract clause')).toHaveValue('GC 5.3');
});

test('off by default: a delay passed offers nothing', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/eng/age/t1'), { data: { days: 15 } });
  await page.goto('/?lang=en#/eng/tr/t1');
  /* overdue, as before E-2e; nothing more */
  await expect(page.locator('[data-eng-transmittal="A-TR-0001"]')).toContainText('Overdue');
  await expect(page.locator('[data-record-answer]')).toBeVisible();
  await expect(page.locator('[data-record-deemed]')).toHaveCount(0);
  await page.goto('/?lang=en#/eng?view=transmittals');
  await expect(page.locator('[data-transmittal="A-TR-0001"]')).toBeVisible();
  await expect(page.locator('[data-deemable]')).toHaveCount(0);
});

test('on: nothing while the delay runs, even on its last day; once passed, recorded with the clause, marked, and it stands', async ({ page, request, baseURL }) => {
  await switchOn(request, baseURL);
  /* the delay runs: the due day still belongs to the client */
  await page.goto('/?lang=en#/eng/tr/t1');
  await expect(page.locator('[data-tr-state="sent"]')).toBeVisible();
  await expect(page.locator('[data-record-deemed]')).toHaveCount(0);
  await request.post(api(baseURL, '/__e2e/eng/age/t1'), { data: { days: 7 } });
  await page.reload();
  await expect(page.locator('[data-tr-state="sent"]')).toBeVisible();
  await expect(page.locator('[data-record-deemed]')).toHaveCount(0);
  /* one more day: passed */
  await request.post(api(baseURL, '/__e2e/eng/age/t1'), { data: { days: 1 } });
  await page.goto('/?lang=en#/eng?view=transmittals');
  await expect(page.locator('[data-transmittal="A-TR-0001"] [data-deemable]')).toContainText('Deemed approval possible');
  await page.goto('/?lang=en#/eng/tr/t1');
  await page.locator('[data-record-deemed]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-deemed-intro]')).toContainText('GC 5.3');
  await expect(dlg.locator('[data-deemed-intro]')).toContainText('Approved with comments');
  await expect(dlg.locator('[data-deemed-pick="A-ME-SPC-002"] input')).toBeChecked();
  await expect(dlg).toContainText('contractual effect');
  /* nothing chosen, nothing recorded */
  await dlg.locator('[data-deemed-pick="A-ME-SPC-002"] input').uncheck();
  await expect(dlg.getByRole('button', { name: 'Record deemed approval' })).toBeDisabled();
  await dlg.locator('[data-deemed-pick="A-ME-SPC-002"] input').check();
  await dlg.getByRole('button', { name: 'Record deemed approval' }).click();
  await expect(dlg).toHaveCount(0);
  const line = page.locator('[data-tr-line="A-ME-SPC-002"]');
  await expect(line.locator('[data-code="2"]')).toBeVisible();
  await expect(line.locator('[data-deemed-line]')).toHaveText('deemed');
  await expect(line).toContainText('GC 5.3');
  await expect(page.locator('[data-tr-state="answered"]')).toBeVisible();
  await expect(page.locator('[data-record-deemed]')).toHaveCount(0);
  /* it stands: the answer dialog leaves the line alone, and the server refuses to overwrite it */
  await page.locator('[data-record-answer]').click();
  await expect(page.getByRole('dialog').locator('[data-answer-row="A-ME-SPC-002"]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  const tr = (await (await request.get(api(baseURL, '/engineering/transmittals/t1'))).json()).transmittal;
  const r = await request.post(api(baseURL, '/engineering/transmittals/t1/answer'), { data: { lines: [{ lineId: 'l1', code: '4', answeredOn: '2026-12-20' }], expectedVersion: tr.version } });
  expect(r.status()).toBe(409);
  /* the server says why a second deemed record is refused */
  const again = await request.post(api(baseURL, '/engineering/transmittals/t1/deemed'), { data: { lineIds: ['l1'], expectedVersion: tr.version } });
  expect(again.status()).toBe(409);
  expect(JSON.stringify(await again.json())).toContain('deemed:answered');
});

test('in Persian on a phone: the actions stay inside the card and the dialog reads right to left', async ({ page, request, baseURL }) => {
  await switchOn(request, baseURL);
  await request.post(api(baseURL, '/__e2e/eng/age/t1'), { data: { days: 15 } });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa#/eng/tr/t1');
  const header = page.locator('[data-eng-transmittal] header').first();
  await expect(page.locator('[data-record-deemed]')).toHaveText('ثبت تأیید با گذشتن مهلت');
  const card = await header.boundingBox();
  for (const b of await header.getByRole('button').all()) {
    const bb = (await b.boundingBox())!;
    expect(bb.x).toBeGreaterThanOrEqual(card!.x - 1);
    expect(bb.x + bb.width).toBeLessThanOrEqual(card!.x + card!.width + 1);
  }
  await page.locator('[data-record-deemed]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-deemed-intro]')).toContainText('GC 5.3');
  await expect(dlg.locator('[data-deemed-intro]')).toContainText('تأیید با نظر');
  expect(await dlg.evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
  await dlg.getByRole('button', { name: 'ثبت تأیید با گذشتن مهلت' }).click();
  /* DEF-072: the line's code and its deemed mark stay inside the card on a phone */
  const panel = (await page.locator('[data-tr-lines]').locator('xpath=ancestor::section[1]').boundingBox()) ?? (await page.locator('[data-tr-lines]').locator('..').boundingBox());
  for (const sel of ['[data-tr-line="A-ME-SPC-002"] [data-code="2"]', '[data-deemed-line]']) {
    const bb = (await page.locator(sel).boundingBox())!;
    expect(bb.x).toBeGreaterThanOrEqual(panel!.x - 1);
    expect(bb.x + bb.width).toBeLessThanOrEqual(panel!.x + panel!.width + 1);
  }
});
