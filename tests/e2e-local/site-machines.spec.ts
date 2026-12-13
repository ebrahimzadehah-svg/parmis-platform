import { expect, test } from '@playwright/test';

/* Site × equipment: a daily-report machine line may name a machine of the register (assigned to the project that day); it
   then counts one, and its hours are proposed to equipment on approval. Without equipment the section is as before. */
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/site-reset'));
  await request.post(api(baseURL, '/__e2e/eqp/reset'));
  await request.post(api(baseURL, '/__e2e/modules'), { data: {} });
});

test('a machine of the register is named on a line: it counts one and is sent with the report', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/equipment/machines/m-ex/assign'), { data: { projectId: '0193aaaa-0000-7000-8000-000000000101', from: '2026-06-01' } });
  await page.goto('/?lang=en#/dr/dr-1');
  await page.getByRole('button', { name: 'Add a machine' }).click();
  const pick = page.locator('[data-machine-pick]').last();
  await expect(pick.locator('option')).toHaveCount(2);
  await pick.selectOption({ label: 'EX-01 · بیل مکانیکی کوماتسو' });
  await expect(page.locator('[data-machine-count]').last()).toHaveText('1');
  await page.getByRole('button', { name: 'Save' }).first().click();
  await expect.poll(async () => (await (await request.get(api(baseURL, '/__mock/site-last-put'))).json()).content?.equipment?.at(-1)?.machineId).toBe('m-ex');
});

test('without equipment the machine section is as before: no register column', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/equipment/machines/m-ex/assign'), { data: { projectId: '0193aaaa-0000-7000-8000-000000000101', from: '2026-06-01' } });
  await request.post(api(baseURL, '/__e2e/modules'), { data: { drop: ['equipment'] } });
  await page.goto('/?lang=en#/dr/dr-1');
  await page.getByRole('button', { name: 'Add a machine' }).click();
  await expect(page.locator('[data-machine-pick]')).toHaveCount(0);
  await expect(page.getByText('Machine of the register')).toHaveCount(0);
});
