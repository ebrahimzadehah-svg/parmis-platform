import { expect, test } from '@playwright/test';

/* PC-x (ADR-093): progress of works measured by place, by their parts (R&D scenario 7.1: posts 80, rails 60, purlins done 50
   but accepted 40 of 100 tables, weights 50/30/20 → 66%); project controls sets the weights (tools/dev/mock-progress-scenario.mjs). */
const P1 = '0193aaaa-0000-7000-8000-000000000101';
const modules = (request: import('@playwright/test').APIRequestContext, baseURL: string | undefined, b: { add?: string[]; drop?: string[] }) => request.post(`${baseURL}/api/v1/__e2e/modules`, { data: b });

test.beforeEach(async ({ request, baseURL }) => {
  await request.post(`${baseURL}/api/v1/__e2e/pgp/reset`);
  await modules(request, baseURL, { add: ['project-controls'] });
});
test.afterEach(async ({ request, baseURL }) => { await modules(request, baseURL, {}); });

test('PC-x: the solar tables earn 66% by their parts; the hold-point purlins count only where accepted; new weights are sent and shown', async ({ page, request, baseURL }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=progress`);
  const box = page.locator('[data-credit-by-place]');
  await expect(box).toBeVisible();
  const work = box.locator('[data-credit-work="PV-01"]');
  await expect(work.locator('[data-credit]')).toHaveAttribute('data-credit', '66');
  await expect(work.locator('[data-credit-part="PRL"] [data-credited]')).toHaveAttribute('data-credited', '40');
  await expect(work.locator('[data-credit-part="PRL"]')).toContainText('10 waiting for acceptance');
  await expect(work.locator('[data-credit-part="PST"]')).not.toContainText('waiting');
  await work.locator('[data-credit-edit="PV-01"]').click();
  await page.getByLabel('PRL · پرلین').fill('40');
  await page.getByLabel(/^Reason/).fill('Purlins re-priced');
  await page.getByRole('button', { name: 'Save the weights' }).click();
  await expect.poll(async () => (await (await request.get(`${baseURL}/api/v1/__mock/credit-last-put`)).json())).toMatchObject({ weights: { pst: 50, rl: 30, prl: 40 }, reason: 'Purlins re-priced', expected: { pst: 50, rl: 30, prl: 20 } });
  /* (80×50 + 60×30 + 40×40) / (100 × 120) = 61.67% */
  await expect(work.locator('[data-credit]')).toHaveAttribute('data-credit', '61.67');
});

test('PC-x (audit PCX-02): with a baseline the weights are frozen: hidden from a controller without the baseline right, and a reason is required', async ({ page, request, baseURL }) => {
  await request.post(`${baseURL}/api/v1/__e2e/credit-frozen`, { data: { frozen: true, baseline: false } });
  await page.goto(`/?lang=en#/p/${P1}?tab=progress`);
  const box = page.locator('[data-credit-by-place]');
  await expect(box.locator('[data-credit-frozen]')).toBeVisible();
  await expect(box.locator('[data-credit-edit="PV-01"]')).toHaveCount(0);
  await request.post(`${baseURL}/api/v1/__e2e/credit-frozen`, { data: { frozen: true, baseline: true } });
  await page.reload();
  await box.locator('[data-credit-edit="PV-01"]').click();
  await page.getByLabel('PRL · پرلین').fill('25');
  await expect(page.getByRole('button', { name: 'Save the weights' })).toBeDisabled();
  await page.getByLabel(/^Reason/).fill('Change order CO-12');
  await expect(page.getByRole('button', { name: 'Save the weights' })).toBeEnabled();
});

test('PC-x: Persian phone: the section fits', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`/?lang=fa#/p/${P1}?tab=progress`);
  const box = page.locator('[data-credit-by-place]');
  await expect(box).toBeVisible();
  expect((await box.boundingBox())!.width).toBeLessThanOrEqual(375);
  await expect(box.locator('[data-credit-work="PV-01"]')).toContainText('۶۶');
});
