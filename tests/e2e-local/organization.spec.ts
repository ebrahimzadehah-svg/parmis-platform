import { expect as baseExpect, test, type Page } from '@playwright/test';

/* F-078: the organisation in the browser, on the local synthetic environment (tools/dev/mock-personnel-scenario.mjs, the
   real chart rules of @pax/domain org-chart.ts). The project chart shows the manager, the supervisor under them and the
   welders' seats under the supervisor, the holder of the day and the vacant seats; a position moved to report to the
   manager steps up a level; a loop is refused with its reason; a day before the positions shows none; a new job and a
   position based on it; a proposed assignment approved fills its seat; an assignment ended stays as history; the
   payroll officer only reads. fa and mobile screenshots: the chart scrolls in its own box, the page does not. */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? 3998}`;
const expect = baseExpect.configure({ timeout: 20_000 });
test.setTimeout(180_000);
const role = (page: Page, r: 'hr' | 'officer') => page.request.post(`${MOCK}/v1/__e2e/personnel/role`, { data: { role: r } });
const x = async (page: Page, key: string) => (await page.locator(`[data-tree-node="${key}"]`).boundingBox())!.x;

test.beforeEach(async ({ page }) => { await page.request.post(`${MOCK}/v1/__e2e/personnel/reset`); });

test('org chart: levels, holders, vacant seats, reports-to change, loop refused, a past day', async ({ page }) => {
  await role(page, 'hr');
  await page.goto('/?lang=en#/organization');
  const nav = page.getByRole('navigation', { name: 'Human resources sections' });
  for (const name of ['Organisation chart', 'Positions and jobs', 'Assignments']) await expect(nav.getByRole('button', { name, exact: true })).toBeVisible();
  await expect(page.locator('[data-figure="positions"]')).toHaveText('3');
  await expect(page.locator('[data-figure="seats"]')).toHaveText('5');
  await expect(page.locator('[data-figure="filled"]')).toHaveText('1');
  await expect(page.locator('[data-figure="vacant"]')).toHaveText('4');
  const weld = page.locator('[data-tree-node="po-w"]');
  await expect(weld).toContainText('Welder');
  await expect(weld).toContainText('کارگر نمونه یک');
  await expect(weld).toContainText('2');
  await expect(page.locator('[data-tree-node="po-su"]')).toContainText('Vacant');
  /* three levels, each further along the reading direction */
  const [xPm, xSu, xW] = [await x(page, 'po-pm'), await x(page, 'po-su'), await x(page, 'po-w')];
  expect(xPm).toBeLessThan(xSu); expect(xSu).toBeLessThan(xW);
  /* the welders' seats moved to report to the manager: one level up */
  await weld.click();
  await expect(page.locator('[data-org-detail="WD-01"]')).toContainText('3 seats, 2 vacant');
  await page.locator('[data-reports-to]').getByRole('combobox').selectOption({ label: 'PM-01' });
  await expect.poll(() => x(page, 'po-w')).toBe(xSu);
  /* the manager cannot report to the welders (a loop): refused with its reason, the chart unchanged */
  await page.locator('[data-tree-node="po-pm"]').click();
  await page.locator('[data-reports-to]').getByRole('combobox').selectOption({ label: 'WD-01' });
  await expect(page.getByText('A position cannot report to itself or to one of its own subordinates.')).toBeVisible();
  expect(await x(page, 'po-pm')).toBe(xPm);
  /* a day before the positions began: none */
  await page.getByRole('textbox', { name: 'On', exact: true }).fill('2025-06-01');
  await expect(page.locator('[data-org-empty]')).toBeVisible();
  await expect(page.locator('[data-figure="positions"]')).toHaveText('0');
});

test('positions and jobs, then assignments: approve fills the seat, end keeps history; the officer only reads', async ({ page }) => {
  await role(page, 'hr');
  await page.goto('/?lang=en#/organization/positions');
  await expect(page.locator('[data-position]')).toHaveCount(3);
  await expect(page.locator('[data-position="WD-01"] [data-occupied]')).toHaveText('1 / 3');
  await page.locator('[data-add-job]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Job code').fill('J-SV');
  await dlg.getByLabel('Title (Persian)').fill('نقشه‌بردار');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-job="J-SV"]')).toContainText('نقشه‌بردار');
  await page.locator('[data-add-position]').click();
  await dlg.getByLabel('Position').fill('SV-01');
  await dlg.getByLabel('Job').selectOption({ label: 'J-SV · نقشه‌بردار' });
  await dlg.getByLabel('Reports to').selectOption({ label: 'PM-01' });
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-position="SV-01"]')).toBeVisible();
  await expect(page.locator('[data-reports-to-select="SV-01"]')).toHaveValue(/.+/);
  /* the assignments: the proposal for the supervisor approved, the seat filled on the chart */
  await page.goto('/?lang=en#/organization/assignments');
  const draft = page.locator('[data-assignment="کارگر نمونه دو|SU-01"]');
  await expect(draft).toHaveAttribute('data-life', 'draft');
  await draft.locator('[data-approve-assignment]').click();
  await expect(draft).toHaveAttribute('data-life', 'effective');
  /* ending the welder's assignment: a new row in force to its last day, the old one kept as corrected */
  await page.locator('[data-assignment="کارگر نمونه یک|WD-01"][data-life="effective"] [data-end-assignment]').click();
  await dlg.getByLabel('Reason').fill('end of the welding works');
  await dlg.getByRole('button', { name: 'End' }).click();
  await expect(page.locator('[data-assignment="کارگر نمونه یک|WD-01"][data-life="superseded"]')).toHaveCount(1);
  await page.goto('/?lang=en#/organization');
  await expect(page.locator('[data-tree-node="po-su"]')).toContainText('کارگر نمونه دو');
  await expect(page.locator('[data-figure="positions"]')).toHaveText('4');
  /* the payroll officer reads; nothing to change */
  await role(page, 'officer');
  await page.reload();
  await page.locator('[data-tree-node="po-pm"]').click();
  await expect(page.locator('[data-org-detail="PM-01"]')).toBeVisible();
  await expect(page.locator('[data-reports-to]')).toHaveCount(0);
  await page.goto('/?lang=en#/organization/positions');
  await expect(page.locator('[data-position]')).toHaveCount(4);
  await expect(page.locator('[data-add-position], [data-add-job], [data-reports-to-select]')).toHaveCount(0);
  await page.goto('/?lang=en#/organization/assignments');
  await expect(page.locator('[data-assignment]').first()).toBeVisible();
  await expect(page.locator('[data-add-assignment], [data-approve-assignment], [data-end-assignment]')).toHaveCount(0);
});

test('organisation chart in Persian and on a phone', async ({ page }) => {
  await role(page, 'hr');
  await page.goto('/?lang=fa#/organization');
  await expect(page.locator('[data-tree-node="po-w"]')).toContainText('جوشکار');
  /* right to left: the root stands at the right */
  expect(await x(page, 'po-pm')).toBeGreaterThan(await x(page, 'po-w'));
  /* the branch from the manager to the supervisor runs in the gap between their cards, mirrored too */
  const pm = (await page.locator('[data-tree-node="po-pm"]').boundingBox())!; const su = (await page.locator('[data-tree-node="po-su"]').boundingBox())!;
  const edge = (await page.locator('[data-org-tree] svg path').first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
  expect(edge.left).toBeGreaterThanOrEqual(su.x + su.width - 1);
  expect(edge.right).toBeLessThanOrEqual(pm.x + 1);
  await page.screenshot({ path: 'test-results/org-chart-fa.png', fullPage: true });
  await page.setViewportSize({ width: 375, height: 812 });
  await expect(page.locator('[data-org-tree]')).toBeVisible();
  /* the section switcher scrolls in its own box: its last tab can be reached */
  await page.locator('[data-org-tabs]').getByRole('radio', { name: 'انتصاب‌ها' }).scrollIntoViewIfNeeded();
  await expect(page.locator('[data-org-tabs]').getByRole('radio', { name: 'انتصاب‌ها' })).toBeInViewport();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.screenshot({ path: 'test-results/org-chart-fa-mobile.png', fullPage: true });
});
