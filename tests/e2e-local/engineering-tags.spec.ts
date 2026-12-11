import { expect, test, type APIRequestContext } from '@playwright/test';

/* E-2k (ADR-089): the tag register, the tags a document describes and the structured handover data, against the mock
   whose rules are the real domain (@pax/domain engineering-cfihos). The sample register has the foundation drawing
   A-ST-DWG-001 (d1) and the ventilation specification A-ME-SPC-002 (d2), among others. */

const P = '0193aaaa-0000-7000-8000-000000000101';
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eng/reset')); });
async function tag(request: APIRequestContext, b: string | undefined, number: string, description: string, tagClass: string | null = 'PUMP') {
  const r = await request.post(api(b, `/engineering/projects/${P}/tags`), { data: { number, description, tagClass } });
  expect(r.status()).toBe(201);
  return (await r.json()).id as string;
}

test('the register: a tag added as written on the plant, a duplicate refused with its reason, changed, found, made void with a reason', async ({ page }) => {
  await page.goto(`/?lang=en#/eng?project=${P}&view=tags`);
  await expect(page.getByRole('navigation', { name: 'Engineering sections' }).getByRole('button', { name: 'Tags', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('No tag yet.')).toBeVisible();
  await page.locator('[data-tag-add]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Tag number').fill(' p-101a ');
  await dlg.getByLabel('Description').fill('Feed pump A');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  const p101 = page.locator('[data-tag="P-101A"]');
  await expect(p101).toContainText('no class');
  /* the same number in other letters is the same tag */
  await page.locator('[data-tag-add]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Tag number').fill('P-101a');
  await dlg.getByLabel('Description').fill('Again');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toContainText('This tag number is already in the project.');
  await dlg.getByLabel('Tag number').fill('10-PT-001');
  await dlg.getByLabel('Description').fill('Discharge pressure transmitter');
  await dlg.getByLabel('Class (the client’s)').fill('PRESSURE-TRANSMITTER');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-tag="10-PT-001"]')).toContainText('PRESSURE-TRANSMITTER');
  /* changed: the class given */
  await p101.locator('[data-tag-edit]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Class (the client’s)').fill('PUMP-CENTRIFUGAL');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(p101).toContainText('PUMP-CENTRIFUGAL');
  /* found by its class */
  await page.locator('[data-tag-search]').fill('pressure-transmitter');
  await expect(page.locator('[data-tag]')).toHaveCount(1);
  await page.locator('[data-tag-search]').fill('zzz');
  await expect(page.getByText('No tag matches.')).toBeVisible();
  await page.locator('[data-tag-search]').fill('');
  /* made void, with a reason; it stays in the register */
  await page.locator('[data-tag="10-PT-001"] [data-tag-void]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Make void' })).toBeDisabled();
  await dlg.getByLabel('Reason').fill('Deleted from the P&ID rev C');
  await dlg.getByRole('button', { name: 'Make void' }).click();
  await expect(page.locator('[data-tag="10-PT-001"]')).toHaveAttribute('data-tag-state', 'void');
  await expect(page.locator('[data-tag="10-PT-001"]')).toContainText('Deleted from the P&ID rev C');
  await expect(page.locator('[data-tag="10-PT-001"] [data-tag-edit]')).toHaveCount(0);
});

test('a document describes tags: chosen on its page, counted in the register; a described tag keeps its number; a void tag is not chosen', async ({ page, request, baseURL }) => {
  const a = await tag(request, baseURL, 'P-101A', 'Feed pump A');
  await tag(request, baseURL, 'P-101B', 'Feed pump B');
  const v = await tag(request, baseURL, 'X-1', 'Old');
  const ver = (await (await request.get(api(baseURL, `/engineering/projects/${P}/tags`))).json()).items.find((x: { id: string }) => x.id === v).version;
  await request.post(api(baseURL, `/engineering/tags/${v}/void`), { data: { reason: 'Gone', expectedVersion: ver } });
  await page.goto('/?lang=en#/eng/doc/d1');
  await expect(page.locator('[data-doc-tags-none]')).toBeVisible();
  await page.locator('[data-doc-tags-edit]').click();
  const dlg = page.getByRole('dialog');
  /* only active tags are offered */
  await expect(dlg.locator('[data-choose-tags] li')).toHaveCount(2);
  await dlg.getByLabel('P-101A').check();
  await dlg.getByLabel('P-101B').check();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-doc-tags] [data-doc-tag]')).toHaveCount(2);
  await expect(page.locator('[data-doc-tag="P-101A"]')).toContainText('Feed pump A');
  /* one taken away */
  await page.locator('[data-doc-tags-edit]').click();
  await page.getByRole('dialog').getByLabel('P-101B').uncheck();
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-doc-tags] [data-doc-tag]')).toHaveCount(1);
  await page.goto(`/?lang=en#/eng?project=${P}&view=tags`);
  await expect(page.locator('[data-tag="P-101A"] td').nth(4)).toHaveText('1');
  await expect(page.locator('[data-tag="P-101B"] td').nth(4)).toHaveText('0');
  /* a described tag keeps its number */
  await page.locator('[data-tag="P-101A"] [data-tag-edit]').click();
  await page.getByRole('dialog').getByLabel('Tag number').fill('P-101C');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toContainText('Documents describe this tag: its number stays.');
  /* the server: a void tag is not linked */
  const r = await request.put(api(baseURL, '/engineering/documents/d1/tags'), { data: { tagIds: [a, v] } });
  expect(r.status()).toBe(400);
  expect(JSON.stringify(await r.json())).toContain('tag:link');
});

test('the handover data: the gaps named, the client\'s classes mapped, and the tables with the class, the revisions and the links', async ({ page, request, baseURL }) => {
  const a = await tag(request, baseURL, 'P-101A', 'Feed pump A');
  await tag(request, baseURL, 'P-102', 'Spare pump', null);
  await request.put(api(baseURL, '/engineering/documents/d1/tags'), { data: { tagIds: [a] } });
  await page.goto(`/?lang=en#/eng?project=${P}&view=handover`);
  const box = page.locator('[data-handover-data]');
  await expect(box.locator('[data-data-count="tags"]')).toHaveText('2');
  await expect(box.locator('[data-data-count="links"]')).toHaveText('1');
  await expect(box.locator('[data-data-gap="unmapped"]')).toContainText('Drawing');
  await expect(box.locator('[data-data-gap="tagsWithoutClass"]')).toContainText('P-102');
  await expect(box.locator('[data-data-gap="tagsWithoutDocument"]')).toContainText('P-102');
  await expect(box.locator('[data-data-gap="tagsWithoutDocument"]')).not.toContainText('P-101A');
  await expect(box.locator('[data-data-zip]')).toHaveAttribute('href', `/api/v1/engineering/projects/${P}/handover-data/zip`);
  /* the client's classes: a bad code refused with its reason, then every type mapped */
  await box.locator('[data-map-classes]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Drawing').fill('=HYPERLINK()');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByRole('alert')).toBeVisible();
  const fields = dlg.locator('input');
  for (let i = 0; i < await fields.count(); i++) await fields.nth(i).fill(`CL-${i}`);
  await dlg.getByLabel('Drawing').fill('DWG');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(box.locator('[data-data-gap="unmapped"]')).toHaveCount(0);
  /* what the ZIP holds */
  const tables = await (await request.get(api(baseURL, '/__e2e/eng/handover-tables'))).json() as { name: string; header: string[]; rows: (string | null)[][] }[];
  const docs = tables.find((t) => t.name === 'documents.csv')!;
  const d1 = docs.rows.find((r) => r[1] === 'A-ST-DWG-001')!;
  expect(d1[docs.header.indexOf('document_class')]).toBe('DWG');
  expect(tables.find((t) => t.name === 'document-tags.csv')!.rows).toEqual([['A-ST-DWG-001', 'P-101A']]);
  expect(tables.find((t) => t.name === 'tags.csv')!.rows.map((r) => r[1])).toEqual(['P-101A', 'P-102']);
  expect(tables.find((t) => t.name === 'document-revisions.csv')!.rows.some((r) => r[0] === 'A-ST-DWG-001')).toBe(true);
});

test('in Persian on a phone: the tag register reads right to left and its table stays inside the screen', async ({ page, request, baseURL }) => {
  await tag(request, baseURL, '10-PT-001', 'ترانسمیتر فشار خروجی پمپ', 'PRESSURE-TRANSMITTER');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/?lang=fa#/eng?project=${P}&view=tags`);
  const row = page.locator('[data-tag="10-PT-001"]');
  await expect(row).toContainText('ترانسمیتر فشار خروجی پمپ');
  expect(await page.locator('[data-tags]').evaluate((e) => getComputedStyle(e).direction)).toBe('rtl');
  /* DEF-084: the panel's title keeps its room beside the actions, and the actions stay inside the screen */
  const title = (await page.getByText('فهرست تگ‌ها', { exact: true }).boundingBox())!;
  expect(title.width).toBeGreaterThan(50);
  for (const sel of ['[data-tag-export]', '[data-tag-import]', '[data-tag-add]']) { const b = (await page.locator(sel).boundingBox())!; expect(b.x).toBeGreaterThanOrEqual(0); expect(b.x + b.width).toBeLessThanOrEqual(390); }
  /* the page itself never scrolls sideways; the table scrolls in its own box, and a description is not a word per line */
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  expect((await row.locator('td').nth(1).boundingBox())!.height).toBeLessThan(60);
  /* DEF-083: the handover data's download and class buttons stay inside the screen */
  await page.goto(`/?lang=fa#/eng?project=${P}&view=handover`);
  for (const sel of ['[data-data-zip]', '[data-map-classes]']) {
    const b = (await page.locator(sel).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width).toBeLessThanOrEqual(390);
  }
});

/* E-2l: the class from the reference library of the PAX library (the mock's reference library is made up, in the shape
   of the CFIHOS one: no publisher's data is in PAX's code or tests) */
test('a tag\'s class from the reference library: searched, chosen, its required documents covered by the documents mapped to them', async ({ page, request, baseURL }) => {
  await page.goto(`/?lang=en#/eng?project=${P}&view=tags`);
  await page.locator('[data-tag-add]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Tag number').fill('P-101A');
  await dlg.getByLabel('Description').fill('Feed pump A');
  /* one letter does not search; two words find the class */
  const picker = dlg.locator('[data-ref-picker="tag-class"] input');
  await picker.fill('p');
  await expect(dlg.locator('[data-ref-hits]')).toHaveCount(0);
  await picker.fill('pump centrifugal');
  await expect(dlg.locator('[data-ref-hit]')).toHaveCount(1);
  await dlg.locator('[data-ref-hit="RC-301"]').click();
  await expect(dlg.locator('[data-class-chosen="RC-301"]')).toContainText('centrifugal pump');
  /* chosen from the library, the class is not typed by hand */
  await expect(dlg.getByLabel('Class (the client’s)')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  const row = page.locator('[data-tag="P-101A"]');
  await expect(row.locator('[data-tag-class="RC-301"]')).toHaveText('centrifugal pump');
  /* the data sheet describes it, and its type is mapped to the class's data sheet type by short code */
  const id = (await (await request.get(api(baseURL, `/engineering/projects/${P}/tags`))).json()).items[0].id;
  await request.put(api(baseURL, '/engineering/documents/d1/tags'), { data: { tagIds: [id] } });
  await request.put(api(baseURL, `/engineering/projects/${P}/handover-data/classes`), { data: { classes: { drawing: 'GA1' } } });
  await page.reload();
  await row.locator('[data-tag-class]').click();
  const cd = page.locator('[data-class-dialog]');
  await expect(cd).toContainText('A made-up test class');
  await expect(cd.locator('[data-class-props] li')).toHaveCount(2);
  await expect(cd.locator('[data-class-doc="RD-2"]')).toHaveAttribute('data-covered', 'yes');
  await expect(cd.locator('[data-class-doc="RD-2"]')).toContainText('A-ST-DWG-001');
  await expect(cd.locator('[data-class-doc="RD-1"]')).toHaveAttribute('data-covered', 'no');
  await expect(cd.locator('[data-class-docs]')).toContainText('(1/3)');
  await page.keyboard.press('Escape');
  /* the handover data carries the class code */
  const tables = await (await request.get(api(baseURL, '/__e2e/eng/handover-tables'))).json() as { name: string; header: string[]; rows: (string | null)[][] }[];
  const tags = tables.find((t) => t.name === 'tags.csv')!;
  expect(tags.rows[0]![tags.header.indexOf('tag_class_code')]).toBe('RC-301');
  /* a code that is not in the library is refused */
  const bad = await request.post(api(baseURL, `/engineering/projects/${P}/tags`), { data: { number: 'X-9', description: 'x', classCode: 'NOPE' } });
  expect(JSON.stringify(await bad.json())).toContain('tag:class-code');
});

test('the client\'s document classes chosen from the reference library; without it, the class is typed by hand', async ({ page, request, baseURL }) => {
  await page.goto(`/?lang=en#/eng?project=${P}&view=handover`);
  await page.locator('[data-map-classes]').click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('[data-find-doctype="drawing"]').click();
  await dlg.locator('[data-ref-picker="document-type"] input').fill('general arrangement');
  await dlg.locator('[data-ref-hit="RD-2"]').click();
  await expect(dlg.getByLabel('Drawing')).toHaveValue('RD-2');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  expect((await (await request.get(api(baseURL, `/engineering/projects/${P}/handover-data`))).json()).classes.drawing).toBe('RD-2');
  /* a company without the reference library types the class */
  await request.post(api(baseURL, '/__e2e/eng/reference-off'));
  await page.goto(`/?lang=en#/eng?project=${P}&view=tags`);
  await page.locator('[data-tag-add]').click();
  await expect(page.getByRole('dialog').locator('[data-class-pick]')).toHaveCount(0);
  await expect(page.getByRole('dialog').getByLabel('Class (the client’s)')).toBeVisible();
});

test('E-2m: a tag\'s class from DEXPI when the library has both sources; its properties shown, no required documents', async ({ page }) => {
  await page.goto(`/?lang=en#/eng?project=${P}&view=tags`);
  await page.locator('[data-tag-add]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Tag number').fill('W-1');
  await dlg.getByLabel('Description').fill('Spinner');
  /* CFIHOS first; DEXPI chosen */
  await expect(dlg.locator('[data-ref-picker="tag-class"]')).toBeVisible();
  await dlg.getByRole('radio', { name: /^DEXPI/ }).click();
  await dlg.locator('[data-ref-picker="dexpi-class"] input').fill('spinning');
  await dlg.locator('[data-ref-hit="dexpi:ProcessEquipment.SpinningWidget"]').click();
  await expect(dlg.locator('[data-class-chosen="dexpi:ProcessEquipment.SpinningWidget"]')).toContainText('spinning widget');
  /* once chosen, the source is not offered again until the class is removed */
  await expect(dlg.getByRole('radio', { name: /^DEXPI/ })).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Save' }).click();
  await page.locator('[data-tag="W-1"] [data-tag-class]').click();
  const cd = page.locator('[data-class-dialog]');
  await expect(cd).toContainText('A made-up DEXPI-shaped class.');
  await expect(cd.locator('[data-class-props] li')).toHaveText(['design speed']);
  await expect(cd.locator('[data-class-dexpi]')).toBeVisible();
  await expect(cd.locator('[data-class-docs]')).toHaveCount(0);
  await expect(cd).toContainText('CC BY 4.0');
});

test('E-2n: the register to Excel and back: a Persian sheet imported with a preview that names each problem row, documents linked, nothing twice', async ({ page, request, baseURL }) => {
  await tag(request, baseURL, 'P-101A', 'Feed pump A');
  const old = await tag(request, baseURL, 'X-9', 'Removed');
  await request.post(api(baseURL, `/engineering/tags/${old}/void`), { data: { reason: 'Gone', expectedVersion: 1 } });
  await page.goto(`/?lang=en#/eng?project=${P}&view=tags`);
  const dl = page.waitForEvent('download');
  await page.locator('[data-tag-export]').click();
  expect((await dl).suggestedFilename()).toBe('TAGS-A.xlsx');
  const { writeXlsx, readXlsx, tagsFromRows } = await import('../../packages/domain/src/index');
  /* what was downloaded reads back as the same register */
  const sheet = (await readXlsx(require('node:fs').readFileSync(await (await dl).path()))).rows;
  expect(tagsFromRows(sheet).tags.map((t) => t.number)).toEqual(['P-101A', 'X-9']);
  /* a void tag says so in the sheet */
  const st = sheet[0]!.indexOf('State');
  expect(sheet.find((r) => r[0] === 'X-9')![st]).toBe('Void');
  expect(sheet.find((r) => r[0] === 'P-101A')![st] ?? '').toBe('');
  /* a sheet as an engineer keeps it: Persian headers and digits, one new tag linked to two documents with a library class, one already there, three bad rows */
  const xlsx = writeXlsx([{ name: 'Tags', rows: [
    ['شماره‌ی تگ', 'شرح', 'کد کلاس', 'رشته', 'مدارک'],
    ['p-۱۰۲', 'پمپ تغذیه‌ی B', 'RC-301', 'ME', 'A-ST-DWG-001; A-ME-SPC-002'],
    ['P-101A', 'Already there', '', '', ''],
    ['P-103', 'Unknown class', 'NOPE', '', ''],
    ['P-104', 'Unknown document', '', '', 'Z-999'],
    ['P-102', 'Twice in the sheet', '', '', ''],
  ] }]);
  await page.locator('[data-tag-import]').click();
  await page.locator('[data-tag-import-file]').setInputFiles({ name: 'tags.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(xlsx) });
  await expect(page.locator('[data-will-create]')).toHaveText('1');
  await expect(page.locator('[data-links]')).toHaveText('2');
  await expect(page.locator('[data-exists]')).toHaveText('1');
  await expect(page.locator('[data-issue="4:class-code"]')).toContainText('Row 4');
  await expect(page.locator('[data-issue="5:unknown-document"]')).toBeVisible();
  await expect(page.locator('[data-issue="6:duplicate"]')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Import 1 tags' }).click();
  const row = page.locator('[data-tag="P-102"]');
  await expect(row).toContainText('پمپ تغذیه‌ی B');
  await expect(row.locator('[data-tag-class="RC-301"]')).toHaveText('centrifugal pump');
  await expect(row.locator('td').nth(4)).toHaveText('2');
  /* the same sheet again creates nothing */
  await page.locator('[data-tag-import]').click();
  await page.locator('[data-tag-import-file]').setInputFiles({ name: 'tags.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(xlsx) });
  await expect(page.locator('[data-will-create]')).toHaveText('0');
  await expect(page.locator('[data-exists]')).toHaveText('2');
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Import 0 tags' })).toBeDisabled();
});

test('E-2o: a tag\'s property values: the class\'s properties filled, a number checked, sent in the handover data; a classed tag without values is a gap', async ({ page, request, baseURL }) => {
  const id = (await (await request.post(api(baseURL, `/engineering/projects/${P}/tags`), { data: { number: 'P-101A', description: 'Feed pump A', classCode: 'RC-301' } })).json()).id as string;
  await page.goto(`/?lang=en#/eng?project=${P}&view=handover`);
  await expect(page.locator('[data-data-gap="tagsWithoutValues"]')).toContainText('P-101A');
  await page.goto(`/?lang=en#/eng?project=${P}&view=tags`);
  await page.locator('[data-tag-values="P-101A"]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-value]')).toHaveCount(2);
  /* rated flow is a number: a word is refused at its field */
  await dlg.locator('#v-RP-1').fill('about 120');
  await dlg.locator('#v-RP-2').fill('16');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.locator('[data-value-error="RP-1"]')).toHaveText('This property takes a number.');
  await expect(dlg.locator('[data-value-error="RP-2"]')).toHaveCount(0);
  await dlg.locator('#v-RP-1').fill('۱۲۰٫۵');
  /* E-2p: a unit of the reference library, by its name or UNECE code; the symbol is written */
  await dlg.locator('[data-find-unit="RP-2"]').click();
  await dlg.locator('[data-ref-picker="unit"] input').fill('kpa');
  await expect(dlg.locator('[data-ref-hit="RU-2"]')).toContainText('KPA');
  await dlg.locator('[data-ref-hit="RU-2"]').click();
  await expect(dlg.getByLabel('Unit design pressure', { exact: true })).toHaveValue('kPa');
  await expect(dlg.locator('[data-ref-picker="unit"]')).toHaveCount(0);
  await dlg.getByLabel('Unit design pressure', { exact: true }).fill('barg');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toHaveCount(0);
  await expect(page.locator('[data-tag-values="P-101A"]')).toHaveText('2');
  /* the unit of the class is kept when none is written; the values go to the fifth table */
  const tables = await (await request.get(api(baseURL, '/__e2e/eng/handover-tables'))).json() as { name: string; rows: (string | null)[][] }[];
  expect(tables.find((t) => t.name === 'tag-properties.csv')!.rows).toEqual([['P-101A', 'RP-1', 'rated flow', '۱۲۰٫۵', 'cubic metre per hour'], ['P-101A', 'RP-2', 'design pressure', '16', 'barg']]);
  await page.goto(`/?lang=en#/eng?project=${P}&view=handover`);
  await expect(page.locator('[data-data-gap="tagsWithoutValues"]')).toHaveCount(0);
  /* a property not of the class is refused by the server */
  const r = await request.put(api(baseURL, `/engineering/tags/${id}/values`), { data: { values: [{ property: 'RP-9', value: '1' }] } });
  expect(JSON.stringify(await r.json())).toContain('value:RP-9:property');
});
