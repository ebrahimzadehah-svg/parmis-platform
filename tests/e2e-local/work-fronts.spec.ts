import { expect, test } from '@playwright/test';

/* Work fronts WF-1a in the browser (WORK-FRONTS.md; WORK-FRONTS-WF1-UI.md), against the mock whose rules are the real
   domain (@pax/domain work-fronts.ts): the board of crews × weeks, the move without dragging (UW-09) with the 120% reason
   (UW-17), the split of blocked cells (9.7), a constraint confirmed with its evidence, release, at risk decided by another
   (UW-11), and an always-blocking constraint refused even at risk. */
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
const P1 = '0193aaaa-0000-7000-8000-000000000101';
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/wf/reset')); });

test('the board shows crews and packages; a package moves to the bank and back, a week above 120% asks for a reason', async ({ page }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await expect(page.locator('[data-crew-row="C1"]')).toBeVisible();
  await expect(page.locator('[data-package="WF-0001"]')).toBeVisible();
  await page.locator('[data-package="WF-0002"] [data-move]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Week').selectOption({ index: 0 });
  await dlg.getByRole('button', { name: 'Move' }).click();
  await expect(page.locator('[data-crew-row="C1"] td').nth(1).locator('[data-package="WF-0002"]')).toBeVisible();
  /* a new 300 mh package into the crew's busy week: 280 + 300 > 120% of 224.4 */
  await page.locator('[data-new-package]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Package').fill('Big pull, route 9');
  await dlg.getByLabel('Estimated man-hours').fill('300');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await expect(page).toHaveURL(/#\/wp\//);
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await page.locator('[data-package="WF-0003"] [data-move]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Crew').selectOption({ label: 'C1 · اکیپ کابل ۱' });
  await dlg.getByLabel('Week').selectOption({ index: 1 });
  await dlg.getByRole('button', { name: 'Move' }).click();
  await expect(dlg.getByLabel('Why above 120% of the crew?')).toBeVisible();
  await dlg.getByLabel('Why above 120% of the crew?').fill('Two extra fitters join that week');
  await dlg.getByRole('button', { name: 'Move' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a blocked package splits 18 / 2; its constraint confirmed with evidence makes it ready; it is released', async ({ page }) => {
  await page.goto('/?lang=en#/wp/wp-1');
  await expect(page.locator('[data-release]')).toBeDisabled();
  await page.locator('[data-split]').click();
  await expect(page.locator('[data-scope]')).toContainText('18');
  await page.locator('[data-add-constraint]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Kind').selectOption('drawings');
  await dlg.getByLabel('What must be ready').fill('Cable schedule rev C issued');
  await dlg.locator('[data-from-source]').uncheck();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-constraint="drawings"]')).toContainText('To confirm');
  await page.locator('[data-constraint="drawings"] [data-confirm-constraint]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Evidence (reference)').fill('E-2104 rev C');
  await dlg.getByRole('button', { name: 'Confirm' }).click();
  await expect(page.locator('[data-constraint="drawings"]')).toContainText('Ready');
  await page.locator('[data-release]').click();
  await expect(page.locator('[data-status="released"]')).toBeVisible();
});

test('at risk: a reason of 20+ characters, then another person (the site manager) decides; an always-blocking permit is refused even at risk', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/wp/wp-1');
  await page.locator('[data-risk]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why release with this risk?').fill('tomorrow');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Why release with this risk?').fill('Scaffold tagged tomorrow at 7; pulling starts at 9');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-risk-pending]')).toBeVisible();
  await expect(page.locator('[data-approve-risk]')).toHaveCount(0);
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-approve-risk]').click();
  await expect(page.locator('[data-status="released"]')).toContainText('At risk');
  /* an always-blocking permit on a new package: refused even at risk */
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'planner' } });
  const r = await (await request.post(api(baseURL, `/site/projects/${P1}/work-packages`), { data: { title: 'Hot work on rack 4' } })).json();
  await request.post(api(baseURL, `/site/work-packages/${r.id}/constraints`), { data: { kind: 'permit', title: 'Hot work permit', alwaysBlocking: true } });
  await page.goto(`/?lang=en#/wp/${r.id}`);
  await page.locator('[data-risk]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why release with this risk?').fill('The permit is booked for Saturday morning');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByRole('alert').first()).toContainText('never released');
});

test('WF-1b: drawings read from engineering show each drawing’s reason; a sourced item has no confirm button and the release stays closed', async ({ page }) => {
  await page.goto('/?lang=en#/wp/wp-1');
  await page.locator('[data-add-constraint]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Kind').selectOption('drawings');
  await dlg.getByLabel('What must be ready').fill('Routing drawings, unit 100');
  await expect(dlg.locator('[data-from-source]')).toBeChecked();
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Drawing numbers').fill('E-2104, E-2105');
  await dlg.getByRole('button', { name: 'Save' }).click();
  const row = page.locator('[data-constraint="drawings"]');
  await expect(row.locator('[data-source="eng"]')).toBeVisible();
  await expect(row.locator('[data-detail]')).toContainText('E-2105');
  await expect(row.locator('[data-detail]')).toContainText('waiting for the client');
  await expect(row.locator('[data-confirm-constraint]')).toHaveCount(0);
  await expect(page.locator('[data-release]')).toBeDisabled();
});

test('WF-1c: the board shows last week’s PPC on packages (4 of 5, materials); closing with work left asks for the reason; the weekly plan shows the packages’ PPC', async ({ page, request, baseURL }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  const tile = page.locator('[data-ppc]');
  await expect(tile).toHaveAttribute('data-ppc', '0.8');
  await expect(tile).toContainText('80');
  await expect(tile).toContainText('Materials');
  await page.goto('/?lang=en#/wp/wp-2');
  await page.locator('[data-close-carry]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-miss-reason]')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Close and carry the rest' }).click();
  await expect(dlg.locator('[data-miss-reason]')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Close and carry the rest' })).toBeDisabled();
  await dlg.getByLabel('Why was the rest not done?').selectOption('materials');
  await dlg.getByRole('button', { name: 'Close and carry the rest' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-status="closed"]')).toBeVisible();
  /* the weekly plan belongs to project controls: a company with it reads the packages through its registry */
  await request.post(api(baseURL, '/__e2e/modules'), { data: { add: ['project-controls'] } });
  try {
    await page.goto(`/?lang=en#/p/${P1}?tab=lookahead`);
    await page.reload();
    await expect(page.locator('[data-package-ppc]')).toHaveAttribute('data-package-ppc', '0.8');
    await expect(page.locator('[data-package-ppc]')).toContainText('Work packages (PPC)');
  } finally { await request.post(api(baseURL, '/__e2e/modules'), { data: { add: [] } }); }
});

test('E15: the package prints as a work sheet: a released one says so with its scope, readiness and QR; one not released is marked not for work', async ({ page }) => {
  await page.goto('/?lang=en#/wp/wp-2');
  const sheet = page.locator('[data-print-document]');
  await expect(page.locator('[data-print-package]')).toBeVisible();
  await expect(sheet.locator('[data-sheet-state]')).toHaveAttribute('data-sheet-state', 'released');
  await expect(sheet).toContainText('Work package sheet');
  await expect(sheet).toContainText('Released for work');
  await expect(sheet.locator('[data-sheet-scope] tbody tr').first()).toContainText('EL-310');
  await expect(sheet.locator('[data-qr]')).toHaveAttribute('data-qr', /#\/wp\/wp-2$/);
  await page.emulateMedia({ media: 'print' });
  await expect(sheet).toBeVisible();
  await page.emulateMedia({ media: 'screen' });
  await page.goto('/?lang=en#/wp/wp-1');
  await expect(page.locator('[data-print-document] [data-sheet-state]')).toHaveAttribute('data-sheet-state', 'not-released');
  await expect(page.locator('[data-print-document]')).toContainText('NOT RELEASED — NOT FOR WORK');
  await expect(page.locator('[data-print-document] [data-sheet-readiness] tr')).toHaveCount(1);
});

test('WF-1: the daily report offers the cells of released packages in one tap; a cell of a suspended package is warned', async ({ page, request }) => {
  const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
  await request.post(`${MOCK}/v1/__e2e/site-reset`);
  await page.goto('/?lang=en#/dr/dr-1');
  const work = page.getByRole('combobox', { name: /Work/ });
  await page.getByRole('button', { name: 'Add a work row' }).click();
  await work.last().selectOption('wi-3');
  const keys = page.locator('[data-measure-keys]').last();
  /* a package of another part of the same work is not offered */
  await keys.locator('[data-component]').selectOption('cp-t');
  await expect(keys.locator('[data-report-package="WF-0007"]')).toHaveCount(0);
  await keys.locator('[data-component]').selectOption('cp-m');
  await keys.locator('[data-report-package="WF-0007"]').click();
  await expect(keys.locator('[data-tags]')).toHaveValue('PT-101, PT-102, PT-103, PT-104, PT-105, PT-106');
  await expect(keys.locator('[data-tag-count]')).toHaveText('6 tags');
  await expect(keys.locator('[data-suspended-cells]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add a work row' }).click();
  await work.last().selectOption('wi-4');
  const places = page.locator('[data-measure-keys]').last();
  await places.locator('[data-component]').selectOption('cp-p');
  await expect(places.locator('[data-report-package="WF-0008"]')).toBeDisabled();
  await places.locator('[data-place="T-4"]').click();
  await expect(places.locator('[data-suspended-cells]')).toContainText('WF-0008');
  await places.locator('[data-place="T-4"]').click();
  await expect(places.locator('[data-suspended-cells]')).toHaveCount(0);
});

test('WF-1 quality: prior work read from quality shows the cells whose hold point (tray) is not accepted; it has no confirm button', async ({ page }) => {
  await page.goto('/?lang=en#/wp/wp-1');
  await page.locator('[data-add-constraint]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Kind').selectOption('predecessor');
  await expect(dlg.locator('[data-pred-source]')).toBeVisible();
  await dlg.getByLabel('Read from').selectOption('qc');
  await dlg.getByLabel('What must be ready').fill('Tray inspected before pulling');
  await dlg.getByRole('button', { name: 'Save' }).click();
  const row = page.locator('[data-constraint="predecessor"]');
  await expect(row.locator('[data-source="qc"]')).toHaveText('from quality');
  await expect(row.locator('[data-detail] li')).toHaveCount(20);
  await expect(row.locator('[data-detail] li.text-danger')).toHaveCount(10);
  await expect(row.locator('[data-detail]')).toContainText('C11 · waits for TRY accepted');
  await expect(row.locator('[data-confirm-constraint]')).toHaveCount(0);
  await expect(page.locator('[data-release]')).toBeDisabled();
});

test('WF-2: a proposal asks for the norm first (sample), packs 30 tags of 14 mh into crew-weeks of 224.4 (16 + 14) as drafts; one is accepted, one discarded', async ({ page }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  /* §4.3: one released package of 60 mh against a crew-week of 224.4 is 0.27 weeks of ready work: red */
  await expect(page.locator('[data-backlog-band="red"]')).toContainText('0.27 weeks of ready work');
  await page.locator('[data-propose]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Work').selectOption('wi-3');
  await dlg.getByLabel('Part').selectOption('cp-m');
  await expect(dlg.locator('[data-norm-missing]')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Propose' })).toBeDisabled();
  await dlg.getByLabel('Man-hours per cell').fill('14');
  await expect(dlg.locator('[data-norm-sample]')).toBeChecked();
  await dlg.getByRole('button', { name: 'Propose' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('2 packages proposed (0 waiting for a hold point)')).toBeVisible();
  await expect(page.locator('[data-package="WF-0003"]')).toBeVisible();
  await expect(page.locator('[data-package="WF-0004"]')).toBeVisible();
  /* the norm is kept: a second proposal shows it, marked sample, and finds nothing left */
  await page.locator('[data-propose]').click();
  await dlg.getByLabel('Work').selectOption('wi-3');
  await dlg.getByLabel('Part').selectOption('cp-m');
  await expect(dlg.locator('[data-norm]')).toContainText('14');
  await expect(dlg.locator('[data-norm]')).toContainText('sample');
  await dlg.getByRole('button', { name: 'Propose' }).click();
  await expect(page.getByText('0 packages proposed (0 waiting for a hold point)')).toBeVisible();
  await page.goto('/?lang=en#/wp/wp-wf-0003');
  await expect(page.locator('[data-status="draft"]')).toBeVisible();
  await expect(page.locator('[data-scope]')).toContainText('16');
  await page.locator('[data-accept-draft]').click();
  await expect(page.locator('[data-status="preparing"]')).toBeVisible();
  await page.goto('/?lang=en#/wp/wp-wf-0004');
  await expect(page.locator('[data-scope]')).toContainText('14');
  await page.locator('[data-discard-draft]').click();
  await expect(page.locator('[data-status="cancelled"]')).toBeVisible();
});

test('WF-2 §9.6: the released package shows earned against present hours with its band and the day out of reason', async ({ page }) => {
  await page.goto('/?lang=en#/wp/wp-2');
  const strip = page.locator('[data-productivity]');
  /* 4 × 14 + 2 × 14 = 84 earned; 48 + 10 × 2/4 = 53 present → 1.58, check the data; the second day (56 on 10) is out of reason */
  await expect(strip).toContainText('84 earned / 53 present man-hours');
  await expect(strip.locator('[data-factor]')).toHaveAttribute('data-factor', '1.58');
  await expect(strip).toContainText('check the data');
  await expect(strip.locator('[data-unreasonable]')).toBeVisible();
  await page.goto('/?lang=en#/wp/wp-1');
  await expect(page.locator('[data-productivity]')).toHaveCount(0);
});
