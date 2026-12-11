import { expect, test } from '@playwright/test';

/* The progress rules standard (docs/quality/audits/PROGRESS_RULES_STANDARD.md section 3), against the mock whose rules
   are the real domain: a draft earns nothing, the internal check 20% on a drawing; a document without budgeted or
   standard hours is flagged "No weight"; the project's settings offer the standard's tables. */

const P = '0193aaaa-0000-7000-8000-000000000101';
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eng/reset')); });

test('a draft earns nothing, the internal check 20%; a document with no weight is flagged', async ({ page, request, baseURL }) => {
  const d = await (await request.post(api(baseURL, `/engineering/projects/${P}/documents`), { data: { number: 'A-ST-DWG-090', title: 'Pile layout', discipline: 'ST', docType: 'drawing', originator: 'own' } })).json();
  const r = await (await request.post(api(baseURL, `/engineering/documents/${d.id}/revisions`), { data: { fileIds: ['f-dwg'] } })).json();
  await page.goto('/?lang=en#/eng?view=register');
  const row = page.locator('tr', { hasText: 'A-ST-DWG-090' });
  await expect(row).toContainText('0%');
  await expect(row.locator('[data-no-weight]')).toBeVisible();
  /* the sample documents carry budgeted hours: no flag */
  await expect(page.locator('tr', { hasText: 'A-ST-DWG-001' }).locator('[data-no-weight]')).toHaveCount(0);
  await request.post(api(baseURL, `/engineering/revisions/${r.id}/submit`), { data: { expectedVersion: 1 } });
  await page.reload();
  await expect(page.locator('tr', { hasText: 'A-ST-DWG-090' })).toContainText('20%');
});

test('the settings offer the standard\'s tables; choosing one fills the credits', async ({ page }) => {
  await page.goto('/?lang=en#/eng?view=settings');
  const preset = page.getByLabel('Start from…').last();
  await expect(preset.locator('option', { hasText: 'PAX calculations and reports' })).toHaveCount(1);
  await expect(preset.locator('option', { hasText: 'PAX earlier table (frozen baselines)' })).toHaveCount(1);
  await preset.selectOption({ label: 'PAX drawings, as built in engineering (IFC 90, ABD 100)' });
  /* the default row: started 0, internal check 20 … for construction 90, as built 100 */
  await expect.poll(async () => (await page.locator('[data-credits] tbody tr').first().locator('input').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value))).join(' ')).toBe('0 20 50 70 85 90 100');
});

test('a code 2 on an IFR stays at 50%; with "no IFA stage" on, it is the approval (85%)', async ({ page, request, baseURL }) => {
  const d = await (await request.post(api(baseURL, `/engineering/projects/${P}/documents`), { data: { number: 'A-ST-DWG-091', title: 'Pile cap', discipline: 'ST', docType: 'drawing', originator: 'own', weight: 2 } })).json();
  const r = await (await request.post(api(baseURL, `/engineering/documents/${d.id}/revisions`), { data: { fileIds: ['f-dwg'] } })).json();
  await request.post(api(baseURL, `/engineering/revisions/${r.id}/submit`), { data: { expectedVersion: 1 } });
  await request.post(api(baseURL, `/__e2e/eng/approve/${r.id}`));
  const t = await (await request.post(api(baseURL, `/engineering/projects/${P}/transmittals`), { data: { recipient: 'Client', via: 'email', purpose: 'IFR', lines: [{ revisionId: r.id }] } })).json();
  const tv = async () => (await (await request.get(api(baseURL, `/engineering/transmittals/${t.id}`))).json()).transmittal;
  await request.post(api(baseURL, `/engineering/transmittals/${t.id}/send`), { data: { sentOn: new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10), expectedVersion: (await tv()).version } });
  const x = await tv();
  await request.post(api(baseURL, `/engineering/transmittals/${t.id}/answer`), { data: { lines: [{ lineId: x.lines[0].id, code: '2', answeredOn: x.sentOn }], expectedVersion: x.version } });
  await page.goto('/?lang=en#/eng?view=register');
  await expect(page.locator('[data-doc="A-ST-DWG-091"]')).toContainText('50%');
  await page.goto('/?lang=en#/eng?view=settings');
  await page.locator('[data-approval-on-ifr]').check();
  await page.locator('[data-save-settings]').click();
  await page.reload();
  await expect(page.locator('[data-approval-on-ifr]')).toBeChecked();
  await page.goto('/?lang=en#/eng?view=register');
  await expect(page.locator('[data-doc="A-ST-DWG-091"]')).toContainText('85%');
});
