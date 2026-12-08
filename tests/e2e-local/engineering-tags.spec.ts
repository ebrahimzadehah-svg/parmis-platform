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
