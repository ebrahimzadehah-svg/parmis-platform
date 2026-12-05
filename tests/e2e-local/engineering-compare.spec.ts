import { expect, test } from '@playwright/test';

/* E-2c (ADR-089): comparing two revisions in the browser. The mock gives a drawing two image sheets (the later moves a
   wall and adds a door); the overlay is computed in the page by @pax/domain drawing-compare. */

/* the app's own security policy (tools/csp): images only from itself and data:, no frames or images of blob: URLs; the
   dev server's inline module scripts and eval are allowed here only because Vite needs them in development */
const POLICY = "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' ws:; object-src 'none'";
test.beforeEach(async ({ page, request, baseURL }) => {
  await request.post(`${baseURL}/api/v1/__e2e/eng/reset`);
  await page.route(/\/\?lang=(en|fa)$/, async (route) => { const r = await route.fetch(); await route.fulfill({ response: r, headers: { ...r.headers(), 'content-security-policy': POLICY } }); });
});

test('two revisions overlaid: two changed areas boxed, the earlier and later sheets on their own, and what explains the change', async ({ page, request, baseURL }) => {
  await request.post(`${baseURL}/api/v1/__e2e/eng/sheets/d1`, { data: {} });
  await page.goto('/?lang=en'); await page.evaluate(() => { location.hash = '#/eng/doc/d1'; });
  await page.locator('[data-compare-revisions]').click();
  await expect(page.locator('[data-compare="1:2"]')).toBeVisible();
  await expect(page.locator('[data-regions]')).toHaveAttribute('data-regions', '2');
  await expect(page.locator('[data-overlay]')).toContainText('2 changed areas');
  /* the overlay carries the earlier sheet's marks in red and the later's in blue */
  const colours = await page.locator('[data-overlay-canvas]').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data; let red = 0; let blue = 0;
    for (let i = 0; i < d.length; i += 4) { if (d[i] === 220 && d[i + 1] === 38) red++; if (d[i] === 37 && d[i + 2] === 235) blue++; }
    return { red, blue };
  });
  expect(colours.red).toBeGreaterThan(100);
  expect(colours.blue).toBeGreaterThan(100);
  await page.getByRole('radio', { name: 'Rev. 2 only' }).click();
  await expect(page.getByRole('radio', { name: 'Rev. 2 only' })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('[data-change-reasons]')).toContainText('door D-14 added');
  await expect(page.locator('[data-cmp-comments]')).toContainText('Show the door to the plant room');
  await expect(page.locator('[data-cmp-comments]')).toContainText('Door D-14 added');
});

test('identical files are said so and nothing is boxed', async ({ page, request, baseURL }) => {
  const r = await (await request.post(`${baseURL}/api/v1/__e2e/eng/sheets/d1`, { data: { same: true } })).json();
  await page.goto('/?lang=en'); await page.evaluate((h) => { location.hash = h; }, `#/eng/cmp/d1?a=${r.a}&b=${r.b}`);
  await expect(page.locator('[data-same-files]')).toBeVisible();
  await expect(page.locator('[data-regions]')).toHaveAttribute('data-regions', '0');
  await expect(page.locator('[data-overlay]')).toContainText('No change found');
});

test('choosing other revisions keeps them in the address; a revision without a file is said so', async ({ page, request, baseURL }) => {
  const r = await (await request.post(`${baseURL}/api/v1/__e2e/eng/sheets/d1`, { data: {} })).json();
  await page.goto('/?lang=en'); await page.evaluate((h) => { location.hash = h; }, `#/eng/cmp/d1?a=${r.a}&b=${r.b}`);
  await page.getByLabel('Earlier revision').selectOption({ label: 'Rev. A' });
  await expect(page).toHaveURL(/a=r1/);
  await expect(page.getByText('One of the revisions has no file.')).toBeVisible();
});

test('in Persian: the comparison reads right to left', async ({ page, request, baseURL }) => {
  const r = await (await request.post(`${baseURL}/api/v1/__e2e/eng/sheets/d1`, { data: {} })).json();
  await page.goto('/?lang=fa'); await page.evaluate((h) => { location.hash = h; }, `#/eng/cmp/d1?a=${r.a}&b=${r.b}`);
  await expect(page.locator('[data-overlay]')).toContainText('۲ ناحیه‌ی تغییرکرده');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('PDF sheets overlaid under the app\'s security policy: drawn by pdf.js, one moved line and one added line found', async ({ page, request, baseURL }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text()); });
  const r = await (await request.post(`${baseURL}/api/v1/__e2e/eng/sheets/d1`, { data: { pdf: true } })).json();
  await page.goto('/?lang=en');
  await page.evaluate((h) => { location.hash = h; }, `#/eng/cmp/d1?a=${r.a}&b=${r.b}`);
  await expect(page.locator('[data-overlay]')).toHaveAttribute('data-pages', '1', { timeout: 20_000 });
  await expect(page.locator('[data-regions]')).toHaveAttribute('data-regions', '2');
  await page.getByRole('radio', { name: 'Side by side' }).click();
  await expect(page.locator('[data-side-by-side] canvas')).toHaveCount(2);
  expect(errors).toEqual([]);
});
