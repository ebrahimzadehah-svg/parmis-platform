import { execFileSync } from 'node:child_process';
import { expect, test, type APIRequestContext } from '@playwright/test';

/* E-2h (ADR-089): the QR stamp of a printed revision and the check it opens, against the mock whose rules are the real
   domain (@pax/domain qr, revisionCheck). The sample drawing A-ST-DWG-001 is at rev 0 (r2), issued for construction and
   approved by the client; rev A (r1) is superseded. On a Mac the stamp shown on the page is read back by the system's
   own QR reader (tools/qa/qr/decode.jxa.js). */

const P = '0193aaaa-0000-7000-8000-000000000101';
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eng/reset')); });
async function issueNext(request: APIRequestContext, b: string | undefined) {
  const r = await (await request.post(api(b, '/engineering/documents/d1/revisions'), { data: { fileIds: ['f-dwg'] } })).json();
  await request.post(api(b, `/engineering/revisions/${r.id}/submit`), { data: { expectedVersion: 1 } });
  await request.post(api(b, `/__e2e/eng/approve/${r.id}`));
  const t = await (await request.post(api(b, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose: 'IFC', lines: [{ revisionId: r.id }] } })).json();
  const v = (await (await request.get(api(b, `/engineering/transmittals/${t.id}`))).json()).transmittal.version;
  await request.post(api(b, `/engineering/transmittals/${t.id}/send`), { data: { sentOn: '2026-12-03', expectedVersion: v } });
  return { rev: r.id as string, code: r.code as string, tr: t.id as string };
}

test('the stamp of the current revision holds its check address, and a phone reads it', async ({ page }, info) => {
  await page.goto('/?lang=en#/eng/doc/d1');
  /* only the current revision has a stamp */
  await expect(page.locator('[data-revision="0"] [data-stamp]')).toBeVisible();
  await expect(page.locator('[data-revision="A"] [data-stamp]')).toHaveCount(0);
  await page.locator('[data-stamp="0"]').click();
  const qr = page.locator('[data-stamp-dialog] svg[data-qr]');
  await expect(qr).toHaveAttribute('data-qr', /#\/eng\/check\/r2$/);
  await expect(page.getByRole('dialog')).toContainText('Only people who see the project’s documents');
  if (process.platform === 'darwin') {
    const png = info.outputPath('stamp.png');
    await qr.screenshot({ path: png });
    const out = execFileSync('osascript', ['-l', 'JavaScript', 'tools/qa/qr/decode.jxa.js', png], { encoding: 'utf8' }).trim().split('\t')[1];
    expect(out).toBe(await qr.getAttribute('data-qr'));
  }
});

test('the check: current and usable; an earlier revision superseded with the one to use; after a new issue, the old one superseded and the new one waiting for the client', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/eng/check/r2');
  await expect(page.locator('[data-check="ok"] [data-check-title]')).toHaveText('Current — usable for construction');
  await expect(page.getByRole('link', { name: 'Open the document' })).toBeVisible();
  await page.goto('/?lang=en#/eng/check/r1');
  await expect(page.locator('[data-check-kind="superseded"] [data-check-title]')).toHaveText('Superseded — do not use');
  await expect(page.locator('[data-check-instead]')).toContainText('Use rev 0');
  const n = await issueNext(request, baseURL);
  await page.goto('/?lang=en#/eng/check/r2');
  await expect(page.locator('[data-check="stop"] [data-check-title]')).toHaveText('Superseded — do not use');
  await expect(page.locator('[data-check-instead]')).toContainText(`Use rev ${n.code}`);
  await page.goto(`/?lang=en#/eng/check/${n.rev}`);
  await expect(page.locator('[data-check="warn"] [data-check-title]')).toHaveText('Current, but not yet for construction');
  await expect(page.locator('[data-check-reason]')).toHaveText('Waiting for the client\'s approval');
  /* an unknown code says nothing */
  await page.goto('/?lang=en#/eng/check/r-unknown');
  await expect(page.locator('[data-check]')).toHaveCount(0);
  /* the transmittal's printed cover carries a code per line */
  await page.goto(`/?lang=en#/eng/tr/${n.tr}`);
  await expect(page.locator('[data-print-lines] svg[data-qr]')).toHaveCount(1);
  await expect(page.locator('[data-print-lines] svg[data-qr]')).toHaveAttribute('data-qr', new RegExp(`#/eng/check/${n.rev}$`));
});

test('in Persian on a phone: the check reads right to left', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa#/eng/check/r1');
  const box = page.locator('[data-check-kind="superseded"]');
  await expect(box.locator('[data-check-title]')).toHaveText('منسوخ؛ به کار نبرید');
  expect(await box.evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
});
