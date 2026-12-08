import { expect, test, type Page } from '@playwright/test';

/* E-2i (ADR-089): markup on the sheet, against the mock whose rules are the real domain (@pax/domain engineering-markup).
   The hook gives the sample drawing A-ST-DWG-001 two image sheets: rev 1 (superseded) and rev 2 (issued), one sheet
   each, named after their revision. Boxes are fractions of the sheet, so they are checked against the sheet's own box. */

const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
const POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws:; object-src 'none'";
test.beforeEach(async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/eng/reset'));
  /* the app's own security policy: the sheet is drawn without blob: URLs */
  await page.route(/\/\?lang=(en|fa)$/, async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': POLICY } }); });
});
async function drag(page: Page, from: [number, number], to: [number, number]) {
  const layer = page.locator('[data-mark-layer]');
  const b = (await layer.boundingBox())!;
  await page.mouse.move(b.x + b.width * from[0], b.y + b.height * from[1]);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * ((from[0] + to[0]) / 2), b.y + b.height * ((from[1] + to[1]) / 2));
  await page.mouse.move(b.x + b.width * to[0], b.y + b.height * to[1]);
  await page.mouse.up();
  return b;
}

test('a box drawn on the sheet becomes a comment at its place; a click is not a box; the server refuses a place off the sheet', async ({ page, request, baseURL }) => {
  const s = await (await request.post(api(baseURL, '/__e2e/eng/sheets/d1'), { data: {} })).json() as { a: string; b: string };
  await page.goto('/?lang=en'); await page.evaluate(() => { location.hash = '#/eng/doc/d1'; });
  await page.locator('[data-revision="2"] [data-open-sheet]').click();
  await expect(page.locator('[data-sheet-page="2"]')).toBeVisible();
  await expect(page.locator('[data-sheet-canvas="ready"]')).toBeVisible();
  await expect(page.locator('[data-draw-hint]')).toBeVisible();
  /* a click alone opens nothing */
  const layer = page.locator('[data-mark-layer]');
  const lb = (await layer.boundingBox())!;
  await page.mouse.click(lb.x + lb.width / 2, lb.y + lb.height / 2);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  /* a drag from right-bottom to left-top: the box is the same */
  const b = await drag(page, [0.6, 0.7], [0.4, 0.5]);
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('Comment at this place');
  await dlg.getByLabel('Comment').fill('Show the door swing');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  const mark = page.locator('[data-mark="1"]');
  await expect(mark).toHaveAttribute('data-mark-state', 'open');
  const mb = (await mark.boundingBox())!;
  expect(Math.abs(mb.x - (b.x + b.width * 0.4))).toBeLessThan(4);
  expect(Math.abs(mb.y - (b.y + b.height * 0.5))).toBeLessThan(4);
  expect(Math.abs(mb.width - b.width * 0.2)).toBeLessThan(4);
  expect(Math.abs(mb.height - b.height * 0.2)).toBeLessThan(4);
  /* the list says where it is; clicking the box picks it in the list */
  const item = page.locator('[data-sheet-comments="mine"] [data-sheet-comment="1"]');
  await expect(item).toContainText('Show the door swing');
  await expect(item.locator('[data-show-mark]')).toHaveText('page 1');
  await mark.click();
  await expect(item).toHaveClass(/border-accent/);
  /* the document page links the comment to its place */
  await page.evaluate(() => { location.hash = '#/eng/doc/d1'; });
  await page.locator('[data-comments="2"] [data-comment="1"] [data-comment-mark]').click();
  await expect(page.locator('[data-mark="1"]')).toBeVisible();
  /* the server: an image has one page; a box off the sheet; not a file of this revision */
  const fileB = `${s.b}-f`;
  for (const [mk, issue] of [[{ fileId: fileB, page: 2, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, 'mark:page'], [{ fileId: fileB, page: 1, x: 0.9, y: 0.1, w: 0.2, h: 0.2 }, 'mark:box'], [{ fileId: `${s.a}-f`, page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, 'mark:file']] as const) {
    const r = await request.post(api(baseURL, `/engineering/revisions/${s.b}/comments`), { data: { source: 'internal', text: 'x', mark: mk } });
    expect(r.status()).toBe(400);
    expect(JSON.stringify(await r.json())).toContain(issue);
  }
});

test('the earlier revision\'s comments on the new sheet: at their place, dashed; checked and closed, or reopened', async ({ page, request, baseURL }) => {
  const s = await (await request.post(api(baseURL, '/__e2e/eng/sheets/d1'), { data: {} })).json() as { a: string; b: string };
  /* two comments on rev 1 with their place, answered by the author */
  for (const [text, x] of [['Move the wall at axis 3', 0.1], ['Add the plant room door', 0.6]] as const) {
    await request.post(api(baseURL, `/engineering/revisions/${s.a}/comments`), { data: { source: 'client', text, mark: { fileId: `${s.a}-f`, page: 1, x, y: 0.2, w: 0.2, h: 0.3 } } });
  }
  const doc = await (await request.get(api(baseURL, '/engineering/documents/d1'))).json() as { comments: { id: string; revisionId: string; text: string; version: number }[] };
  for (const c of doc.comments.filter((x) => x.revisionId === s.a && x.text !== 'Show the door to the plant room')) {
    await request.post(api(baseURL, `/engineering/comments/${c.id}/step`), { data: { step: 'answer', response: 'Done', responseKind: 'accepted', expectedVersion: c.version } });
  }
  await page.goto('/?lang=en'); await page.evaluate((r) => { location.hash = `#/eng/sheet/d1?rev=${r}`; }, s.b);
  await expect(page.locator('[data-sheet-canvas="ready"]')).toBeVisible();
  const list = page.locator('[data-sheet-comments="earlier"]');
  await expect(list.locator('li')).toHaveCount(3);
  /* the comment without a place is listed, not drawn */
  await expect(list.locator('[data-sheet-comment="1"] [data-show-mark]')).toHaveText('no place on this sheet');
  const wall = page.locator('[data-mark="1·2"]');
  await expect(wall).toHaveAttribute('data-mark-carried', 'yes');
  await expect(wall).toHaveAttribute('data-mark-state', 'answered');
  await expect(wall).toHaveClass(/border-dashed/);
  await list.locator('[data-sheet-comment="2"] [data-close-comment]').click();
  await expect(wall).toHaveAttribute('data-mark-state', 'closed');
  await list.locator('[data-sheet-comment="3"] [data-reopen-comment]').click();
  await expect(page.locator('[data-mark="1·3"]')).toHaveAttribute('data-mark-state', 'open');
  /* on the earlier revision itself they are its own comments, not carried */
  await page.getByLabel('Revision').selectOption({ label: 'Rev. 1' });
  await expect(page.locator('[data-sheet-page="1"]')).toBeVisible();
  await expect(page.locator('[data-mark="2"]')).not.toHaveAttribute('data-mark-carried', 'yes');
  await expect(page.locator('[data-sheet-comments="earlier"]')).toHaveCount(0);
});

test('in Persian on a phone: the sheet fits the screen, a box is drawn by touch-size drag and the list reads right to left', async ({ page, request, baseURL }) => {
  const s = await (await request.post(api(baseURL, '/__e2e/eng/sheets/d1'), { data: {} })).json() as { a: string; b: string };
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa'); await page.evaluate((r) => { location.hash = `#/eng/sheet/d1?rev=${r}`; }, s.b);
  await expect(page.locator('[data-sheet-canvas="ready"]')).toBeVisible();
  /* DEF-080: the document number in the title is not broken at its hyphens */
  const lines = await page.locator('h1').evaluate((h) => { const t = h.firstChild!; const i = t.textContent!.indexOf('A'); const r = document.createRange(); r.setStart(t, i); r.setEnd(t, i + 12); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
  expect(lines).toBe(1);
  const cv = (await page.locator('[data-sheet-canvas]').boundingBox())!;
  expect(cv.x).toBeGreaterThanOrEqual(0);
  expect(cv.x + cv.width).toBeLessThanOrEqual(390);
  await drag(page, [0.2, 0.2], [0.5, 0.6]);
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('نظر برای این جا');
  await dlg.getByLabel('نظر', { exact: true }).fill('ابعاد در را بنویسید');
  await dlg.getByRole('button', { name: 'ذخیره' }).click();
  const item = page.locator('[data-sheet-comments="mine"] [data-sheet-comment="1"]');
  await expect(item.locator('[data-show-mark]')).toHaveText('برگ ۱');
  expect(await item.evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
});

test('on a PDF sheet drawn by pdf.js under the app\'s security policy: the box is kept with its page', async ({ page, request, baseURL }) => {
  const s = await (await request.post(api(baseURL, '/__e2e/eng/sheets/d1'), { data: { pdf: true } })).json() as { a: string; b: string };
  await page.goto('/?lang=en'); await page.evaluate((r) => { location.hash = `#/eng/sheet/d1?rev=${r}`; }, s.b);
  await expect(page.locator('[data-sheet-canvas="ready"]')).toBeVisible();
  await expect(page.locator('[data-sheet-page="2"]')).toContainText('Page 1 of 1');
  await drag(page, [0.7, 0.1], [0.9, 0.3]);
  await page.getByRole('dialog').getByLabel('Comment').fill('Dimension the added line');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-mark="1"]')).toBeVisible();
  const doc = await (await request.get(api(baseURL, '/engineering/documents/d1'))).json() as { comments: { revisionId: string; mark: { fileId: string; page: number; x: number; w: number } | null }[] };
  const m = doc.comments.find((c) => c.revisionId === s.b)!.mark!;
  expect(m).toMatchObject({ fileId: `${s.b}-f`, page: 1 });
  expect(m.x).toBeCloseTo(0.7, 1); expect(m.w).toBeCloseTo(0.2, 1);
});

test('the client\'s reviewer in PAX marks the sheet: the boxes go with the document\'s answer and reach the company\'s sheet at their place (E-2j)', async ({ page, request, baseURL }) => {
  const P = '0193aaaa-0000-7000-8000-000000000101';
  const st = (await (await request.get(api(baseURL, `/engineering/projects/${P}/settings`))).json()).settings;
  await request.put(api(baseURL, `/engineering/projects/${P}/settings`), { data: { ...st, externalReview: true } });
  /* a revision of the drawing, approved inside the company, sent to the client in PAX */
  const r = await (await request.post(api(baseURL, '/engineering/documents/d1/revisions'), { data: { fileIds: ['f-dwg'] } })).json();
  await request.post(api(baseURL, `/engineering/revisions/${r.id}/submit`), { data: { expectedVersion: 1 } });
  await request.post(api(baseURL, `/__e2e/eng/approve/${r.id}`));
  const { fileId } = await (await request.post(api(baseURL, `/__e2e/eng/sheet-file/${r.id}`))).json();
  /* and the specification on the same transmittal */
  const r2 = await (await request.post(api(baseURL, '/engineering/documents/d2/revisions'), { data: { fileIds: ['f-spc'] } })).json();
  await request.post(api(baseURL, `/engineering/revisions/${r2.id}/submit`), { data: { expectedVersion: 1 } });
  await request.post(api(baseURL, `/__e2e/eng/approve/${r2.id}`));
  const t = await (await request.post(api(baseURL, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'pax', purpose: 'IFA', lines: [{ revisionId: r.id }, { revisionId: r2.id }] } })).json();
  const v = (await (await request.get(api(baseURL, `/engineering/transmittals/${t.id}`))).json()).transmittal.version;
  await request.post(api(baseURL, `/engineering/transmittals/${t.id}/send`), { data: { sentOn: '2026-12-07', expectedVersion: v } });
  /* the reviewer draws two boxes and removes one */
  await page.goto('/?lang=en'); await page.evaluate((id) => { location.hash = `#/eng/review/${id}`; }, t.id);
  await page.locator('[data-review-mark="A-ST-DWG-001"]').click();
  await expect(page.locator('[data-review-sheet] [data-sheet-canvas="ready"]')).toBeVisible();
  for (const [from, to, text] of [[[0.1, 0.1], [0.3, 0.3], 'Typo in the title block'], [[0.45, 0.2], [0.55, 0.8], 'Wall thickness to be 300 mm']] as const) {
    await drag(page, [from[0], from[1]], [to[0], to[1]]);
    await page.getByRole('dialog').getByLabel('Comment', { exact: true }).fill(text);
    await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  }
  await expect(page.locator('[data-review-marks="2"]')).toBeVisible();
  await page.locator('[data-review-mark-item="1"] [data-review-mark-remove]').click();
  await expect(page.locator('[data-review-marks="1"]')).toBeVisible();
  await expect(page.locator('[data-review-sheet] [data-mark]')).toHaveCount(1);
  /* marks without a code are not sent, even when another document has its code */
  await page.getByLabel('Code A-ME-SPC-002').selectOption('1');
  await expect(page.locator('[data-review-need-code]')).toBeVisible();
  await expect(page.locator('[data-review-submit]')).toBeDisabled();
  await page.getByLabel('Code A-ST-DWG-001').selectOption('3');
  await expect(page.locator('[data-review-need-code]')).toHaveCount(0);
  await page.locator('[data-review-submit]').click();
  await expect(page.locator('[data-review-line="A-ST-DWG-001"]')).toContainText('Wall thickness to be 300 mm');
  await expect(page.locator('[data-review-sheet]')).toHaveCount(0);
  /* in the company: the client's comment at its place on the sheet */
  await page.evaluate((id) => { location.hash = `#/eng/sheet/d1?rev=${id}`; }, r.id);
  await expect(page.locator('[data-sheet-canvas="ready"]')).toBeVisible();
  const item = page.locator('[data-sheet-comments="mine"] [data-sheet-comment="1"]');
  await expect(item).toContainText('Wall thickness to be 300 mm');
  await expect(item).toContainText('Client');
  await expect(page.locator('[data-mark="1"]')).toHaveAttribute('data-mark-state', 'open');
  /* the server refuses a box on a file that is not on the line */
  const t2 = (await (await request.get(api(baseURL, `/engineering/review/transmittals/${t.id}`))).json()).transmittal;
  const line = t2.lines.find((l: { number: string }) => l.number === 'A-ST-DWG-001');
  expect(line.clientCode).toBe('3');
  const bad = await request.post(api(baseURL, `/engineering/review/transmittals/${t.id}/answer`), { data: { lines: [{ lineId: line.id, code: '1', marks: [{ text: 'x', mark: { fileId: 'nope', page: 1, x: 0.1, y: 0.1, w: 0.2, h: 0.2 } }] }], expectedVersion: t2.version } });
  expect(bad.status()).toBe(400);
  expect(JSON.stringify(await bad.json())).toContain('mark:file');
  expect(fileId).toBeTruthy();
});
