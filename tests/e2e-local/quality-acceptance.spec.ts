import { expect, test } from '@playwright/test';

/* Q-x (ADR-093): acceptance by location and part. A work measured by place shows its grid (part × place), the hold-point
   part's done places waiting for inspection, and a request names the part and the places picked on the grid. */
const P1 = '0193aaaa-0000-7000-8000-000000000101';

test.beforeEach(async ({ request }) => { await request.post('/api/__e2e/q-reset'); });

test('quality Q-x: the grid of the solar tables, picking the waiting purlins, and the request carries the part and the places', async ({ page, request }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=quality`);
  await page.getByRole('button', { name: /PV-01/ }).first().click();
  const grid = page.locator('[data-qx-grid="location"]');
  await expect(grid).toBeVisible();
  /* posts 16 + rails 12 + purlins 10 done; purlins accepted on 8, so 2 wait */
  await expect(grid.locator('[data-qx-count="done"]')).toHaveAttribute('data-n', '38');
  await expect(grid.locator('[data-qx-count="accepted"]')).toHaveAttribute('data-n', '8');
  await expect(grid.locator('[data-qx-count="waiting"]')).toHaveAttribute('data-n', '2');
  const purl = grid.locator('[data-qx-row="PRL"]');
  await expect(purl.locator('[data-state="accepted"]')).toHaveCount(8);
  await expect(purl.locator('[data-qx-cell="T-09"]')).toHaveAttribute('data-state', 'done');
  /* nothing is picked until a part is chosen */
  await expect(purl.locator('[data-qx-cell="T-09"]')).toBeDisabled();
  await purl.locator('[data-qx-part="PRL"]').click();
  await expect(purl.locator('[data-qx-part="PRL"]')).toHaveAttribute('aria-pressed', 'true');
  await grid.locator('[data-qx-pick-waiting]').click();
  await expect(purl.locator('[aria-pressed="true"][data-qx-cell]')).toHaveCount(2);
  /* one more place picked by hand (not done yet is allowed: the inspector may come early) */
  await purl.locator('[data-qx-cell="T-11"]').click();
  /* a pending point of the plan, then the request */
  await page.locator('li', { hasText: 'اسلامپ' }).getByRole('checkbox').check();
  await expect(page.locator('[data-qx-picked="3"]')).toBeVisible();
  await page.getByRole('button', { name: /Request inspection of 1 point/ }).click();
  await expect.poll(async () => (await (await request.get('/api/__mock/q-last-post')).json())).toMatchObject({ componentId: 'qc-purl', pointIds: ['q3'] });
  const body = await (await request.get('/api/__mock/q-last-post')).json();
  expect(body.locationIds).toHaveLength(3);
  expect(body.location).toBeUndefined();
  expect(body.reinspect).toBeUndefined();
  /* after the request the three places show as asked */
  await expect(purl.locator('[data-state="requested"]')).toHaveCount(3);
  /* a place waiting for its inspection is not picked again */
  await expect(purl.locator('[data-qx-cell="T-09"]')).toBeDisabled();
});

test('quality Q-x (audit QX-01): quality control inspects an accepted place again, with a reason', async ({ page, request }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=quality`);
  await page.getByRole('button', { name: /PV-01/ }).first().click();
  const purl = page.locator('[data-qx-row="PRL"]');
  await purl.locator('[data-qx-part="PRL"]').click();
  await purl.locator('[data-qx-cell="T-01"]').click();
  await expect(purl.locator('[data-qx-cell="T-01"]')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('li', { hasText: 'اسلامپ' }).getByRole('checkbox').check();
  const reason = page.getByLabel(/Reason to inspect accepted places again/);
  await expect(reason).toBeVisible();
  await page.getByRole('button', { name: /Request inspection of 1 point/ }).click();
  await expect(page.getByText('Give the reason to inspect accepted places again.')).toBeVisible();
  expect(await (await request.get('/api/__mock/q-last-post')).json()).toEqual({});
  await reason.fill('Radiography found a crack');
  await page.getByRole('button', { name: /Request inspection of 1 point/ }).click();
  await expect.poll(async () => (await (await request.get('/api/__mock/q-last-post')).json())).toMatchObject({ componentId: 'qc-purl', reinspect: 'Radiography found a crack' });
});

test('quality Q-x (audit QX-01): a nonconformity on the picked places holds them', async ({ page, request }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=quality`);
  await page.getByRole('button', { name: /PV-01/ }).first().click();
  const grid = page.locator('[data-qx-grid="location"]');
  const purl = grid.locator('[data-qx-row="PRL"]');
  await purl.locator('[data-qx-part="PRL"]').click();
  await purl.locator('[data-qx-cell="T-03"]').click();
  await page.locator('[data-qx-ncr]').click();
  await expect(page.locator('[data-qx-ncr-places]')).toHaveText('T-03');
  await page.getByLabel('What is nonconforming').fill('Purlin bolts missing on T-03');
  await page.getByRole('button', { name: 'Raise a nonconformity', exact: true }).click();
  await expect.poll(async () => (await (await request.get('/api/__mock/q-last-ncr')).json())).toMatchObject({ componentId: 'qc-purl', title: 'Purlin bolts missing on T-03' });
  expect((await (await request.get('/api/__mock/q-last-ncr')).json()).locationIds).toHaveLength(1);
  await expect(purl.locator('[data-qx-cell="T-03"]')).toHaveAttribute('data-state', 'ncr');
  await expect(grid.locator('[data-qx-count="ncr"]')).toHaveAttribute('data-n', '1');
  await expect(grid.locator('[data-qx-count="accepted"]')).toHaveAttribute('data-n', '7');
});

test('quality Q-x: a work recorded by label keeps the free-text location and shows no grid', async ({ page, request }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=quality`);
  await page.getByRole('button', { name: /فونداسیون F1/ }).first().click();
  await expect(page.locator('[data-qx-grid]')).toHaveCount(0);
  await page.locator('li', { hasText: 'اسلامپ' }).getByRole('checkbox').check();
  await page.getByLabel(/Location/).fill('Axis A-C');
  await page.getByRole('button', { name: /Request inspection of 1 point/ }).click();
  await expect.poll(async () => (await (await request.get('/api/__mock/q-last-post')).json())).toMatchObject({ location: 'Axis A-C', pointIds: ['q3'] });
  const body = await (await request.get('/api/__mock/q-last-post')).json();
  expect(body.componentId).toBeUndefined();
  expect(body.locationIds).toBeUndefined();
});

test('quality Q-x: Persian phone: the grid fits and its squares are not cut', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/?lang=fa#/p/${P1}?tab=quality`);
  await page.getByRole('button', { name: /PV-01/ }).first().click();
  const grid = page.locator('[data-qx-grid="location"]');
  await expect(grid).toBeVisible();
  const box = await grid.boundingBox();
  expect(box!.width).toBeLessThanOrEqual(375);
  await expect(grid.locator('[data-qx-count="waiting"]')).toContainText('۲');
});
