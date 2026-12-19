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

test('WF-3: a pasted schedule with a size outside the catalogue is refused by row; fixed, revision 1 lists the cables with their cut lengths; revision 2 shows what changed', async ({ page }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await page.locator('[data-cables-link]').click();
  await expect(page).toHaveURL(/#\/cables\//);
  const paste = page.locator('[data-paste]');
  await paste.fill('tag,from,to,size,route,design\nK1,MCC-1,P-101,CAB4X16,T1,410\nK2,MCC-1,P-101,CAB9X9,T1,330');
  await page.locator('[data-import-go]').click();
  await expect(page.locator('[data-import-errors]')).toContainText('K2:not-in-catalogue');
  await paste.fill('K1\tMCC-1\tP-101\tCAB4X16\tT1\t410\nK2\tMCC-1\tP-999\tCAB4X16\tT1\t330\nK3\tMCC-1\tP-101\tCAB4X16\tT1\t290');
  await expect(page.locator('[data-import-go]')).toContainText('Import 3 cables');
  await page.locator('[data-import-go]').click();
  await expect(page.locator('[data-cable]')).toHaveCount(3);
  await expect(page.locator('[data-cable="K1"]')).toContainText('413');
  await expect(page.locator('[data-warnings]')).toContainText('K2 unknown end');
  await paste.fill('K1\tMCC-1\tP-101\tCAB4X16\tT1\t420\nK3\tMCC-1\tP-101\tCAB4X16\tT1\t290\nK4\tMCC-1\tP-101\tCAB4X16\tT2\t100');
  await page.locator('[data-import-go]').click();
  await expect(page.locator('[data-diff]')).toContainText('1 added, 1 removed, 1 changed');
  await expect(page.locator('[data-cable="K2"]')).toHaveClass(/line-through/);
});

test('WF-3 §9.2: the package shows its cutting plan on two drums with no waste; who prepared it cannot approve it; another person approves it', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/wp/wp-2');
  const plan = page.locator('[data-cut-plan]');
  await expect(plan.locator('[data-drum]')).toHaveCount(2);
  await expect(plan).toContainText('2 drums, 2 new, 0 m waste');
  /* AUD-RD #16: 1,485 m of cuts cannot go on fewer than both drums (1,000 + 600) */
  await expect(plan.locator('[data-bound]')).toHaveAttribute('data-bound', '2');
  await expect(plan).toContainText('at least 2 drums by any plan');
  await expect(plan.locator('[data-unplaced]')).toHaveCount(0);
  await page.locator('[data-save-plan]').click();
  await expect(page.locator('[data-approve-plan]')).toBeDisabled();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-approve-plan]').click();
  await expect(page.getByText('Plan approved: the length is reserved on each drum')).toBeVisible();
  await expect(plan).toContainText('plan 1 approved');
});

test('WF-3 §9.4: on the approved plan a cut is recorded from the printed marks (1,234 → 937 = 297 m); the same cable again is refused; 945 would be short and is refused', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/wp/wp-2');
  await page.locator('[data-save-plan]').click();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-approve-plan]').click();
  await page.locator('[data-cut="K3"]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Mark before (m)').fill('1234');
  await dlg.getByLabel('Mark after (m)').fill('945');
  await expect(dlg.locator('[data-cut-length]')).toHaveAttribute('data-cut-length', '289');
  await dlg.getByRole('button', { name: 'Record the cut' }).click();
  await expect(dlg.getByText('Too short to terminate both ends.')).toBeVisible();
  await dlg.getByLabel('Mark after (m)').fill('937');
  await expect(dlg.locator('[data-cut-length]')).toContainText('297');
  await dlg.getByRole('button', { name: 'Record the cut' }).click();
  await expect(page.getByText('Cut: 297 m taken off the drum')).toBeVisible();
  await page.locator('[data-cut="K3"]').click();
  dlg = page.getByRole('dialog');
  await dlg.locator('[data-unreadable]').check();
  await dlg.getByLabel('Length (m)').fill('297');
  await expect(dlg.getByRole('button', { name: 'Record the cut' })).toBeDisabled();
  await dlg.getByLabel('Why the marks cannot be read').fill('Sheath marks worn off');
  await dlg.getByRole('button', { name: 'Record the cut' }).click();
  await expect(dlg.getByText('This cable is already cut.')).toBeVisible();
});

test('WF-3d §6.7, §9.5 (E9, E10; AUD #19): the project sets the insulation acceptance; a test before the termination is refused; below the limit it fails by itself and proposes a nonconformity on the cable; at the limit it passes', async ({ page, request, baseURL }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await page.locator('[data-cables-link]').click();
  await page.locator('[data-paste]').fill('K1\tMCC-1\tP-101\tCAB4X16\tT1\t410\nK2\tMCC-1\tP-101\tCAB4X16\tT1\t330\nK3\tMCC-1\tP-101\tCAB4X16\tT1\t290');
  await page.locator('[data-import-go]').click();
  await expect(page.locator('[data-cable]')).toHaveCount(3);
  /* no acceptance yet: no test can be recorded */
  await expect(page.locator('[data-no-rule]')).toBeVisible();
  await expect(page.locator('[data-test]')).toHaveCount(0);
  const set = page.locator('[data-test-settings]');
  await set.getByLabel('Test part').selectOption({ label: 'INS · Insulation test' });
  await set.getByLabel('Least insulation resistance (MΩ)').fill('100');
  await set.getByLabel('Test voltage (V)').fill('1000');
  await set.getByLabel('Source (specification, standard)').fill('Project spec E-001 §7');
  await set.locator('[data-save-settings]').click();
  await expect(page.locator('[data-rule]')).toContainText('Acceptance: at least 100 MΩ at 1,000 V');
  /* K1 cut with every step before the test; K2 cut but not terminated; K3 not cut (no test button) */
  await request.post(api(baseURL, '/__e2e/wf/cable-steps'), { data: { tag: 'K1', done: ['PUL', 'GLD', 'TRM'] } });
  await request.post(api(baseURL, '/__e2e/wf/cable-steps'), { data: { tag: 'K2', done: ['PUL', 'GLD'] } });
  await page.reload();
  await expect(page.locator('[data-steps="K1"] [data-done="1"]')).toHaveCount(3);
  await expect(page.locator('[data-test="K3"]')).toHaveCount(0);
  await page.locator('[data-test="K2"]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Readings (MΩ, separated by spaces; over the range: >2000)').fill('500 400');
  await dlg.getByRole('button', { name: 'Test' }).click();
  await expect(dlg.getByText('The earlier steps of this cable are not done yet (a test comes after the termination).')).toBeVisible();
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  /* E9: 80 MΩ under 100 fails by itself; a nonconformity on K1's test step is proposed and raised */
  await page.locator('[data-test="K1"]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Test voltage (V)').fill('500');
  await dlg.getByLabel('Readings (MΩ, separated by spaces; over the range: >2000)').fill('500 80 900');
  await expect(dlg.locator('[data-lowest]')).toHaveAttribute('data-lowest', '80');
  await dlg.getByRole('button', { name: 'Test' }).click();
  await expect(dlg.getByText('The test voltage is below what the project requires.')).toBeVisible();
  await dlg.getByLabel('Test voltage (V)').fill('1000');
  await dlg.getByRole('button', { name: 'Test' }).click();
  await expect(page.getByText('Failed: lowest 80 MΩ, under 100 MΩ')).toBeVisible();
  dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('Failed test of K1: raise a nonconformity?');
  await dlg.getByRole('button', { name: 'Raise the nonconformity' }).click();
  await expect(page.getByText('Nonconformity raised')).toBeVisible();
  /* the quality mock keeps the nonconformity raised */
  const ncr = await (await request.get(api(baseURL, '/__mock/q-last-ncr'))).json();
  expect(ncr).toMatchObject({ componentId: 'st-ins', tags: ['K1'], severity: 'major', source: 'site', requirement: 'Project spec E-001 §7' });
  expect(ncr.title).toContain('Insulation test K1: Failed: lowest 80 MΩ');
  await expect(page.locator('[data-cable="K1"] [data-test-result="fail"]')).toBeVisible();
  /* AUD #19: the project requires a linked instrument; none, then an expired one, are refused; "<200" (under the
     instrument's range) cannot prove 100 MΩ: not decided, never a pass, and no nonconformity */
  await page.locator('[data-instrument-required-box]').check();
  await page.locator('[data-save-settings]').click();
  await expect(page.locator('[data-instrument-required]')).toBeVisible();
  await page.locator('[data-test="K1"]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Readings (MΩ, separated by spaces; over the range: >2000)').fill('<200 500');
  await dlg.getByRole('button', { name: 'Test' }).click();
  await expect(dlg.getByText('Name the instrument (its equipment code): the project requires it.')).toBeVisible();
  await dlg.getByLabel('Instrument', { exact: true }).fill('MEG-OLD');
  await dlg.getByRole('button', { name: 'Test' }).click();
  await expect(dlg.getByText('The instrument’s certificate has expired: the test cannot be recorded with it.')).toBeVisible();
  await dlg.getByLabel('Instrument', { exact: true }).fill('MEG-1');
  await dlg.getByRole('button', { name: 'Test' }).click();
  await expect(page.getByText('Not decided: a reading at the instrument’s range cannot prove the limit.', { exact: false })).toBeVisible();
  await expect(page.locator('[data-cable="K1"] [data-test-result="indeterminate"]')).toBeVisible();
  /* after the repair, at the limit it passes ('>2000' over the range proves the limit) */
  await page.locator('[data-test="K1"]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Instrument', { exact: true }).fill('MEG-1');
  await dlg.getByLabel('Readings (MΩ, separated by spaces; over the range: >2000)').fill('100 >2000');
  await dlg.getByRole('button', { name: 'Test' }).click();
  await expect(page.getByText('Passed: lowest 100 MΩ')).toBeVisible();
  await expect(page.locator('[data-cable="K1"] [data-test-result="pass"]')).toBeVisible();
});

test('WF-3e §9.3 (E13): 4,450 m needed against 3,900 m free shows 550 m short (one drum), needed 21 days before the fourth package starts; the three earlier packages are served; a draft requisition is made', async ({ page, request, baseURL }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await page.locator('[data-cables-link]').click();
  await page.locator('[data-paste]').fill('K1\tMCC-1\tP-101\tCAB4X16\tT1\t410');
  await page.locator('[data-import-go]').click();
  const sh = page.locator('[data-short="CAB4X16"]');
  await expect(sh).toContainText('CAB4X16: 4,450 needed, 3,900 free — 550 short (1 drums of 1,000)');
  const d = new Date(); d.setDate(d.getDate() + 30 - 21);
  const needBy = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await expect(sh.locator('[data-need-by]')).toHaveAttribute('data-need-by', needBy);
  await expect(sh.locator('[data-need-by]')).toHaveAttribute('data-late', '0');
  await expect(sh.locator('[data-red="1"]')).toHaveCount(1);
  await expect(sh.locator('[data-pkg="WF-0014"]')).toHaveAttribute('data-red', '1');
  await sh.locator('[data-draft-request]').click();
  await expect(page.getByText('Requisition drafted: complete it in procurement')).toBeVisible();
  /* kept by procurement as a draft of the one who asked */
  const reqs = (await (await request.get(api(baseURL, '/procurement/requisitions'))).json()).items.filter((r: { note: string | null }) => r.note?.includes('WF-0014'));
  expect(reqs).toHaveLength(1);
  expect(reqs[0]).toMatchObject({ neededOn: needBy, state: 'draft', lines: [{ itemId: 'it-cab', qty: 1000, unit: 'm' }] });
});

test('WF-4a (WORK-FRONTS-WF4.md §2, §3, §7.1, §7.5): class and lines, welders and qualifications; a weld list naming an unknown line is refused; an unqualified welder and a size outside the range are refused; W-07 records a 6" weld (6 of 15 diameter-inches); a welded weld changed by the next revision is red', async ({ page }) => {
  const d = new Date(Date.now() - 60 * 86_400_000);
  const tested = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await page.locator('[data-piping-link]').click();
  await expect(page).toHaveURL(/#\/piping\//);
  const cls = page.locator('[data-classes]');
  await cls.getByLabel('Class', { exact: true }).fill('A1');
  await cls.getByLabel('Processes (GTAW SMAW)').fill('GTAW SMAW');
  await cls.getByLabel('Material group').fill('P1');
  await cls.getByLabel('NDT % (butt welds)').fill('10');
  await cls.getByLabel('Test pressure (bar)').fill('15');
  await cls.locator('[data-save-class]').click();
  await expect(cls.locator('[data-class="A1"]')).toContainText('GTAW + SMAW · P1 · 10 % RT · test 15 bar');
  await cls.locator('[data-lines-paste]').fill('A1-1001, Z9');
  await cls.locator('[data-save-lines]').click();
  await expect(page.getByText('A line names a class the project does not have.')).toBeVisible();
  await cls.locator('[data-lines-paste]').fill('A1-1001, A1\nA1-1002, A1');
  await cls.locator('[data-save-lines]').click();
  await expect(cls.locator('[data-class="A1"]')).toContainText('2 lines');
  /* welders and qualifications */
  const wds = page.locator('[data-welders]');
  for (const [s, n] of [['W-07', 'Welder seven'], ['W-12', 'Welder twelve']]) { await wds.getByLabel('Stamp').fill(s); await wds.getByLabel('Name').fill(n); await wds.locator('[data-save-welder]').click(); await expect(wds.locator(`[data-welder="${s}"]`)).toBeVisible(); }
  for (const [s, mat, min, max] of [['W-07', 'P1', '2', '24'], ['W-12', 'P8', '0.5', '48']]) {
    await wds.locator(`[data-add-qual="${s}"]`).click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Process').fill('GTAW'); await dlg.getByLabel('Material group').fill(mat); await dlg.getByLabel('From (inch)').fill(min); await dlg.getByLabel('To (inch)').fill(max); await dlg.getByLabel('Tested on').fill(tested);
    await dlg.getByRole('button', { name: 'Add a qualification' }).click();
    await expect(wds.locator(`[data-qual="${s}:GTAW:${mat}"]`)).toHaveAttribute('data-qual-today', 'ok');
  }
  /* the weld list */
  const paste = page.locator('[data-weld-paste]');
  await paste.fill('A1-9999-W01\tA1-9999\t\tBW\t6\t40\tP1');
  await page.locator('[data-weld-import-go]').click();
  await expect(page.locator('[data-weld-errors]')).toContainText('A1-9999-W01:unknown-line');
  await paste.fill('A1-1001-W01\tA1-1001\t\tBW\t6\t40\tP1\nA1-1001-W02\tA1-1001\t\tBW\t1\t80\tP1\nA1-1001-W03\tA1-1001\t\tBW\t6\t40\tP1\nA1-1002-W01\tA1-1002\t\tBW\t2\t80\tP1');
  await page.locator('[data-weld-import-go]').click();
  await expect(page.locator('[data-weld]')).toHaveCount(4);
  await expect(page.locator('[data-di-done]')).toHaveAttribute('data-di-done', '0');
  /* E16: W-12 (P8) refused on P1; W-07 records W01; 1" is outside W-07's range */
  await page.locator('[data-record="A1-1001-W01"]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Stamp').selectOption('W-12');
  await dlg.getByRole('button', { name: 'Record the weld' }).click();
  await expect(dlg.getByText('The welder is not qualified for this weld today (process, material, size, continuity or suspension).')).toBeVisible();
  await dlg.getByLabel('Stamp').selectOption('W-07');
  /* AUD-RD #13: the lot and the pass readings; three of four readings block the record; 20 V, 100 A, 100 mm, 60 s → 1.2 kJ/mm */
  await dlg.getByLabel('Consumable lot (optional)').fill('ER70S-6 L2291');
  await dlg.getByLabel('Volts').fill('20'); await dlg.getByLabel('Amps').fill('100'); await dlg.getByLabel('Length (mm)').fill('100');
  await expect(dlg.getByRole('button', { name: 'Record the weld' })).toBeDisabled();
  await dlg.getByLabel('Time (s)').fill('60');
  await dlg.getByRole('button', { name: 'Record the weld' }).click();
  await expect(page.locator('[data-weld="A1-1001-W01"] [data-weld-state]')).toHaveAttribute('data-weld-state', 'welded');
  await expect(page.locator('[data-weld-welders="A1-1001-W01"]')).toContainText('W-07 (GTAW) · ER70S-6 L2291 · 1.2 kJ/mm');
  await expect(page.locator('[data-di-done]')).toHaveAttribute('data-di-done', '6');
  await expect(page.locator('[data-di-percent]')).toHaveAttribute('data-di-percent', '40');
  await expect(page.locator('[data-record="A1-1001-W01"]')).toHaveCount(0);
  await page.locator('[data-record="A1-1001-W02"]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Stamp').selectOption('W-07');
  await dlg.getByRole('button', { name: 'Record the weld' }).click();
  await expect(dlg.getByText('The welder is not qualified for this weld today (process, material, size, continuity or suspension).')).toBeVisible();
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(wds.locator('[data-welder="W-07"]')).toContainText('last GTAW weld');
  /* E23: revision 2 makes the welded W01 8": red */
  await paste.fill('A1-1001-W01\tA1-1001\t\tBW\t8\t40\tP1\nA1-1001-W02\tA1-1001\t\tBW\t1\t80\tP1\nA1-1001-W03\tA1-1001\t\tBW\t6\t40\tP1\nA1-1002-W01\tA1-1002\t\tBW\t2\t80\tP1');
  await page.locator('[data-weld-import-go]').click();
  await expect(page.locator('[data-weld-diff]')).toContainText('0 added, 0 removed, 1 changed');
  await expect(page.locator('[data-weld="A1-1001-W01"] [data-weld-red]')).toBeVisible();
});

test('WF-4b (WORK-FRONTS-WF4.md §4, §7.3; E19, E20): 4 welds of W-07 at 10 % → 1 chosen; a substitution needs a reason; a reject calls two tracers by itself; a rejected tracer calls the rest of the lot; the repair is re-examined and accepted; W-07\'s repair rate warns', async ({ page, request, baseURL }) => {
  const d = new Date(Date.now() - 60 * 86_400_000);
  const tested = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const put = (p: string, data: unknown) => request.put(api(baseURL, p), { data });
  const post = (p: string, data: unknown = {}) => request.post(api(baseURL, p), { data });
  await put(`/site/projects/${P1}/piping/classes`, { code: 'A1', processes: ['GTAW'], material: 'P1', ndtBw: 10, ndtMethod: 'RT' });
  await put(`/site/projects/${P1}/piping/lines`, { rows: [{ line: 'A1-1001', classCode: 'A1' }] });
  await put(`/site/projects/${P1}/welders`, { stamp: 'W-07', name: 'Welder seven' });
  await post('/site/welders/wd-W-07/quals', { process: 'GTAW', material: 'P1', sizeMin: 2, sizeMax: 24, testedOn: tested });
  const tags = ['W01', 'W02', 'W03', 'W04', 'W05'].map((x) => `A1-1001-${x}`);
  await post(`/site/projects/${P1}/welds/import`, { workItemId: 'wi-3', rows: tags.map((tag) => ({ tag, line: 'A1-1001', type: 'BW', size: 6, material: 'P1' })) });
  for (const tag of tags.slice(0, 4)) await post(`/site/welds/wl-${tag}/record`, { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
  await page.goto(`/?lang=en#/piping/${P1}`);
  const ndt = page.locator('[data-ndt]');
  await page.locator('[data-ndt-select]').click();
  await expect(page.getByText('Chosen by the rules')).toBeVisible();
  const lot = ndt.locator('[data-lot="A1|W-07|BW"]');
  await expect(lot).toContainText('4 welds, 10 % → 1');
  await expect(lot.locator('[data-ndt-reason="random"]')).toHaveCount(1);
  /* E19: a substitution needs a reason of 10 characters */
  const first = await lot.locator('[data-ndt-reason="random"]').getAttribute('data-ndt-rec');
  await lot.locator(`[data-ndt-sub="${first}"]`).click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why').fill('short');
  await expect(dlg.getByRole('button', { name: 'Replace' })).toBeDisabled();
  await dlg.getByLabel('Why').fill('Access blocked by scaffold');
  await dlg.getByRole('button', { name: 'Replace' }).click();
  await expect(lot).toContainText(`instead of ${first}`);
  const picked = (await lot.locator('[data-ndt-reason="random"]').getAttribute('data-ndt-rec'))!;
  expect(picked).not.toBe(first);
  /* E20: a reject calls two tracers by itself */
  await lot.locator(`[data-ndt-result-go="${picked}"]`).click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Result').selectOption('reject');
  await dlg.getByLabel('Report number').fill('RT-002');
  await dlg.getByRole('button', { name: 'Result' }).click();
  await expect(page.getByText('Rejected: 2 more welds called')).toBeVisible();
  await expect(lot.locator('[data-ndt-reason="tracer"]')).toHaveCount(2);
  /* a rejected tracer calls the rest of the lot (1 left) */
  const tr = (await lot.locator('[data-ndt-reason="tracer"]').first().getAttribute('data-ndt-rec'))!;
  await lot.locator(`[data-ndt-result-go="${tr}"]`).click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Result').selectOption('reject');
  await dlg.getByLabel('Report number').fill('RT-003');
  await dlg.getByRole('button', { name: 'Result' }).click();
  await expect(page.getByText('Rejected: 1 more welds called')).toBeVisible();
  /* AUD-RD #17: 2 of 4 welds examined (50 %), 2 of 4 required examinations done (50 %), none accepted at the first (0 %) */
  await expect(lot.locator('[data-cover]')).toHaveAttribute('data-cover', '50|50|0');
  await expect(lot.locator('[data-ndt-reason="full"]')).toHaveCount(1);
  /* the repair is re-examined and accepted: the weld is welded again */
  await page.locator(`[data-repaired="${picked}"]`).click();
  await expect(page.getByText('Re-examination asked')).toBeVisible();
  await lot.locator(`[data-ndt-reason="repair"] >> nth=0`).locator('button').first().click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Report number').fill('RT-002-R1');
  await dlg.getByRole('button', { name: 'Result' }).click();
  await expect(page.locator(`[data-weld="${picked}"] [data-weld-state]`)).toHaveAttribute('data-weld-state', 'welded');
  await expect(page.locator('[data-rate="W-07"]')).toHaveAttribute('data-warn', '1');
  await expect(page.locator('[data-rate="W-07"]')).toContainText('2 of 2 rejected (100 %)');
  /* AUD-RD #13: first-pass yield by unique welds: both first examinations rejected */
  await expect(page.locator('[data-fpy]')).toHaveAttribute('data-fpy', '0');
});

test('WF-4c (WORK-FRONTS-WF4.md §5, §7.4; E21, E22; AUD-RD #29): a pack is not ready while a weld is not welded or its heat treatment is missing (each named); W01 of unknown thickness under the class’s 19 mm waits for the engineer’s decision; the heat-treatment record is reviewed against the procedure, a rejected cycle kept, the recorder cannot accept, the hardness readings are asked before the acceptance; a flange joint’s bolt evidence (75 % then complete) submitted and accepted by another person before release (AUD-RD #26); ready, 14 bar under the class\'s 15 is refused; 15 bar passes', async ({ page, request, baseURL }) => {
  test.slow();
  const d = new Date(Date.now() - 60 * 86_400_000);
  const tested = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const put = (p: string, data: unknown) => request.put(api(baseURL, p), { data });
  const post = (p: string, data: unknown = {}) => request.post(api(baseURL, p), { data });
  await put(`/site/projects/${P1}/piping/classes`, { code: 'A1', processes: ['GTAW'], material: 'P1', testBar: 15, pwhtMm: 19, hardnessMax: 248, hardnessScale: 'HV10' });
  await put(`/site/projects/${P1}/piping/lines`, { rows: [{ line: 'A1-1003', classCode: 'A1' }] });
  await put(`/site/projects/${P1}/welders`, { stamp: 'W-07', name: 'Welder seven' });
  await post('/site/welders/wd-W-07/quals', { process: 'GTAW', material: 'P1', sizeMin: 2, sizeMax: 24, testedOn: tested });
  await post(`/site/projects/${P1}/welds/import`, { workItemId: 'wi-3', rows: [{ tag: 'A1-1003-W01', line: 'A1-1003', type: 'BW', size: 6, material: 'P1' }, { tag: 'A1-1003-W02', line: 'A1-1003', type: 'BW', size: 6, material: 'P1', pwht: true }] });
  await post('/site/welds/wl-A1-1003-W01/record', { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
  await page.goto(`/?lang=en#/piping/${P1}`);
  const packs = page.locator('[data-packs]');
  await packs.getByLabel('Pack').fill('TP-01');
  await packs.getByLabel('Lines').fill('A1-1003');
  await packs.locator('[data-save-pack]').click();
  const tp = packs.locator('[data-pack="TP-01"]');
  await expect(tp).toHaveAttribute('data-pack-ready', '0');
  await expect(tp.locator('[data-pack-gaps]')).toContainText('A1-1003-W02: not welded');
  /* AUD-RD #29 (D3): the class needs heat treatment from 19 mm and W01's thickness is not known: the engineer decides */
  await expect(tp.locator('[data-pack-gaps]')).toContainText('A1-1003-W01: heat treatment not decided');
  await expect(page.locator('[data-pwht-need="A1-1003-W01"]')).toHaveAttribute('data-need', 'unknown');
  await page.locator('[data-pwht-decide="A1-1003-W01"]').click();
  const dd = page.getByRole('dialog');
  await dd.getByLabel('Decision').selectOption('exempt');
  await dd.getByLabel('Reason (thickness measured, specification, engineer’s note)').fill('measured 8 mm');
  await dd.getByRole('button', { name: 'Decide' }).click();
  await expect(page.locator('[data-pwht-need="A1-1003-W01"]')).toHaveAttribute('data-need', 'not-required');
  await expect(tp.locator('[data-pack-gaps]')).not.toContainText('heat treatment not decided');
  /* welded, its heat treatment is still missing */
  await page.locator('[data-record="A1-1003-W02"]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Record the weld' }).click();
  await expect(tp.locator('[data-pack-gaps]')).toContainText('A1-1003-W02: heat treatment missing');
  /* AUD-RD #29: the engineer's procedure (synthetic numbers, not a recipe); a record out of band is reviewed and
     rejected by another person, kept; a new cycle in band, the recorder cannot accept it, another person does */
  const pp = page.locator('[data-pwht-procs]');
  for (const [l, v] of [['Procedure', 'HT-1'], ['Lower limit (°C)', '90'], ['Upper limit (°C)', '110'], ['Holding (min)', '20'], ['Largest gap (min)', '10'], ['Uncertainty (± °C)', '0'], ['Channels (TC1 TC2)', 'A B'], ['Source (specification, standard)', 'synthetic test procedure']]) await pp.getByLabel(l, { exact: true }).fill(v);
  await pp.locator('[data-save-pwht-proc]').click();
  await expect(pp.locator('[data-pwht-proc="HT-1"]')).toContainText('r1');
  const rec = ['0,A,100', '10,A,102', '20,A,104', '30,A,105', '0,B,99', '10,B,101', '30,B,103'];
  await page.locator('[data-pwht="A1-1003-W02"]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Chart number').fill('PWHT-77');
  await dlg.locator('[data-pwht-trace]').fill([...rec, '20,B,112'].join('\n'));
  await dlg.getByRole('button', { name: 'Record the cycle' }).click();
  await expect(page.getByText('Cycle recorded: out of band')).toBeVisible();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.locator('[data-pwht="A1-1003-W02"]').click();
  dlg = page.getByRole('dialog');
  const c1 = dlg.locator('[data-pwht-cycle="1"]');
  await expect(c1).toHaveAttribute('data-verdict', 'rejected');
  await expect(c1.locator('[data-pwht-result]')).toContainText('longest run in band 10 min (procedure 20)');
  await expect(c1.locator('[data-pwht-result]')).toContainText('B@20′ 112°');
  await expect(c1.locator('[data-pwht-accept="1"]')).toBeDisabled();
  await c1.getByLabel('Note (what was checked, or why rejected)').fill('B above band at 20 min');
  await c1.locator('[data-pwht-reject="1"]').click();
  await expect(dlg.locator('[data-pwht-cycle="1"]')).toHaveAttribute('data-review', 'rejected');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'planner' } });
  await page.locator('[data-pwht="A1-1003-W02"]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Chart number').fill('PWHT-78');
  await dlg.locator('[data-pwht-trace]').fill([...rec, '20,B,103'].join('\n'));
  await dlg.getByRole('button', { name: 'Record the cycle' }).click();
  await expect(page.getByText('Cycle recorded: record in band')).toBeVisible();
  await page.locator('[data-pwht="A1-1003-W02"]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-pwht-cycle="1"]')).toHaveAttribute('data-review', 'rejected');
  await expect(dlg.locator('[data-pwht-cycle="2"]')).toHaveAttribute('data-verdict', 'accepted');
  await expect(dlg.locator('[data-pwht-cycle="2"]')).toContainText('Reviewed by someone other than who recorded it.');
  await expect(dlg.locator('[data-pwht-accept="2"]')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(tp.locator('[data-pack-gaps]')).toContainText('A1-1003-W02: heat treatment missing');
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.locator('[data-pwht="A1-1003-W02"]').click();
  /* the class's hardness maximum (248 HV10): readings are needed before the acceptance */
  await expect(page.getByRole('dialog').locator('[data-pwht-accept="2"]')).toBeDisabled();
  await page.getByRole('dialog').getByLabel('Hardness readings (at most 248 HV10)').fill('230 236');
  await page.getByRole('dialog').locator('[data-pwht-accept="2"]').click();
  await expect(page.getByText('Heat treatment accepted')).toBeVisible();
  await page.keyboard.press('Escape');
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'planner' } });
  await page.reload();
  await expect(page.locator('[data-pwht-done="A1-1003-W02"]')).toBeVisible();
  await expect(tp).toHaveAttribute('data-pack-ready', '1');
  /* E22: 14 bar refused; 15 passes */
  await tp.locator('[data-pack-test="TP-01"]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Test pressure (bar)').fill('14');
  await dlg.getByLabel('Held (minutes)').fill('30');
  await dlg.getByLabel('Gauge').fill('PG-11');
  await dlg.getByLabel('Calibration certificate').fill('CAL-2026-11');
  await dlg.getByRole('button', { name: 'Record the test' }).click();
  await expect(dlg.getByText('The pressure is below the class’s test pressure.')).toBeVisible();
  await dlg.getByLabel('Test pressure (bar)').fill('15');
  await dlg.getByRole('button', { name: 'Record the test' }).click();
  await expect(page.getByText('Pack passed its test')).toBeVisible();
  await expect(tp).toHaveAttribute('data-pack-state', 'passed');
  await expect(tp.locator('[data-pack-test]')).toHaveCount(0);
  await expect(tp.locator('[data-attempts]')).toHaveAttribute('data-attempts', 'P');
  /* AUD-RD #26: a joint of the line (4 bolts) under the bolting procedure (synthetic: target 100, 95-105, one pass);
     99, 105, 106 and one missing cannot be submitted; C corrected to 103 and D 100 can; who submitted cannot review */
  const fl = page.locator('[data-flanges]');
  for (const [l, v] of [['Procedure', 'BT-1'], ['Unit', 'u'], ['Target', '100'], ['Lower limit', '95'], ['Upper limit', '105'], ['Final pass', '1'], ['Source (specification, standard)', 'synthetic bolting procedure']]) await fl.getByLabel(l, { exact: true }).fill(v);
  await fl.locator('[data-save-bolting]').click();
  await expect(fl.locator('[data-bolting-proc="BT-1"]')).toContainText('r1');
  await fl.locator('[data-joints-paste]').fill('J-101, A1-1003, ISO-1003-01, 6, 300, 4');
  await fl.locator('[data-import-joints]').click();
  await expect(fl.locator('[data-joint="J-101"]')).toHaveAttribute('data-joint-state', 'none');
  await expect(tp.locator('[data-joints-open]')).toContainText('J-101');
  await fl.locator('[data-open-joint="J-101"]').click();
  let jd = page.getByRole('dialog');
  for (const [l, v] of [['Gasket', 'G-7'], ['Bolt lot', 'B-9'], ['Tool', 'TW-3'], ['Calibration certificate', 'CAL-TW-3']]) await jd.getByLabel(l, { exact: true }).fill(v);
  await jd.getByRole('button', { name: 'Start the cycle' }).click();
  await expect(fl.locator('[data-joint="J-101"]')).toHaveAttribute('data-joint-state', 'final:open');
  await fl.locator('[data-open-joint="J-101"]').click();
  jd = page.getByRole('dialog');
  for (const [b, v] of [['1', '99'], ['2', '105'], ['3', '106']]) await jd.getByLabel(`Value for bolt ${b}`).fill(v);
  await jd.locator('[data-save-readings]').click();
  await expect(jd.locator('[data-flg-evidence]')).toContainText('coverage 75 % · 2 within · 1 outside · 1 missing');
  await expect(jd.locator('[data-bolt="3"]')).toHaveAttribute('data-bolt-state', 'outside');
  await expect(jd.locator('[data-submit-cycle]')).toBeDisabled();
  await jd.getByLabel('Value for bolt 3').fill('103');
  await jd.getByLabel('Value for bolt 4').fill('100');
  await jd.locator('[data-save-readings]').click();
  await expect(jd.locator('[data-flg-evidence]')).toContainText('coverage 100 % · 4 within');
  await jd.locator('[data-submit-cycle]').click();
  await expect(jd.locator('[data-flg-cycle="1"]')).toHaveAttribute('data-flg-state', 'submitted');
  await expect(jd.getByText('Reviewed by someone other than who submitted it.')).toBeVisible();
  await jd.getByRole('button', { name: 'Cancel' }).click();
  /* AUD-RD #24: a blind put back and verified by another person before the pack is released for service */
  const rs = tp.locator('[data-reinstate="TP-01"]');
  await rs.getByLabel('Item').fill('BL-1');
  await rs.locator('[data-add-item]').click();
  await expect(rs.locator('[data-release-pack]')).toBeDisabled();
  await rs.locator('[data-reinstate-item="BL-1"]').click();
  await expect(rs.locator('[data-item="BL-1"]')).toHaveAttribute('data-item-state', 'reinstated');
  /* the one who put it back cannot verify it: refused, it stays unverified */
  await rs.locator('[data-verify="BL-1"]').click();
  await page.reload();
  await expect(page.locator('[data-reinstate="TP-01"] [data-item="BL-1"]')).toHaveAttribute('data-item-state', 'reinstated');
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-reinstate="TP-01"] [data-verify="BL-1"]').click();
  await expect(page.locator('[data-reinstate="TP-01"] [data-item="BL-1"]')).toHaveAttribute('data-item-state', 'verified');
  /* the pack is released only once the joint's final assembly is accepted (by another person) */
  await expect(page.locator('[data-reinstate="TP-01"] [data-release-pack]')).toBeDisabled();
  await page.locator('[data-open-joint="J-101"]').click();
  await page.getByRole('dialog').locator('[data-flg-accept]').click();
  await expect(page.locator('[data-joint="J-101"]')).toHaveAttribute('data-joint-state', 'final:accepted');
  await page.keyboard.press('Escape');
  await page.locator('[data-reinstate="TP-01"] [data-release-pack]').click();
  await expect(page.locator('[data-pack="TP-01"]')).toHaveAttribute('data-pack-state', 'released');
});

test('WF-4d (WORK-FRONTS-WF4.md §10): the stock is set (6 m bars, 3 mm saw, 500 mm remnant; 3000 × 1500 sheets, no kerf); a cut list with a mark twice is refused; IPE200 takes 3 bars (67.78 %), PL10 2 sheets (66.67 %); who prepared the plan cannot approve it; after the cut list changed the plan is refused; prepared again, another person approves it', async ({ page, request, baseURL }) => {
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await page.locator('[data-steel-link]').click();
  await expect(page).toHaveURL(/#\/steel\//);
  const st = page.locator('[data-steel-settings]');
  await expect(st).toContainText('defaults: set your own');
  for (const [l, v] of [['Bar length (mm)', '6000'], ['Saw kerf (mm)', '3'], ['Usable remnant from (mm)', '500'], ['Sheet width (mm)', '3000'], ['Sheet height (mm)', '1500'], ['Torch kerf (mm)', '0']]) await st.getByLabel(l).fill(v);
  await st.locator('[data-steel-settings-save]').click();
  await expect(st).toContainText('Bars 6,000 mm · sheets 3,000 × 1,500 mm · kerf 3 mm · remnant from 500 mm');
  const paste = page.locator('[data-steel-paste]');
  await paste.fill('A1\tIPE200\tS275\t2500\t2\nA1\tIPE200\tS275\t1800\t3');
  await page.locator('[data-steel-import-go]').click();
  await expect(page.locator('[data-steel-errors]')).toContainText('A1:duplicate');
  const list = 'A1\tIPE200\tS275\t2500\t2\nB1\tIPE200\tS275\t1800\t3\nC1\tIPE200\tS275\t900\t2\nP1\tPL10\tS275\t1500x1000\t4';
  await paste.fill(list);
  await page.locator('[data-steel-import-go]').click();
  await expect(page.locator('[data-part]')).toHaveCount(4);
  const plan = page.locator('[data-steel-plan]');
  await expect(plan.locator('[data-group="IPE200 S275"]')).toHaveAttribute('data-yield', '67.78');
  await expect(plan.locator('[data-group="IPE200 S275"] [data-bar]')).toHaveCount(3);
  await expect(plan.locator('[data-group="IPE200 S275"]')).toContainText('91 mm waste');
  await expect(plan.locator('[data-group="PL10 S275"]')).toHaveAttribute('data-yield', '66.67');
  await expect(plan.locator('[data-steel-buy]')).toContainText('PL10 S275 × 2');
  /* RD-1: weights from the shared reference: IPE200 22.36 kg/m, plates 78.5 kg/m² */
  await expect(plan.locator('[data-group="IPE200 S275"] [data-weight]')).toHaveAttribute('data-weight', '272.8');
  await expect(plan.locator('[data-group="IPE200 S275"] [data-weight]')).toContainText('IPE 200: 22.36 kg/m · parts 272.8 kg · to buy 402.5 kg');
  await expect(plan.locator('[data-group="PL10 S275"] [data-weight]')).toHaveAttribute('data-weight', '471');
  await expect(plan.locator('[data-kg-buy]')).toHaveAttribute('data-kg-buy', '1109');
  await page.locator('[data-steel-save]').click();
  await expect(page.locator('[data-steel-approve]')).toBeDisabled();
  await paste.fill(list.replace('900\t2', '900\t3'));
  await page.locator('[data-steel-import-go]').click();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-steel-approve]').click();
  await expect(page.getByText('The cut list changed since: prepare the plan again.')).toBeVisible();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'planner' } });
  await page.reload();
  await page.locator('[data-steel-save]').click();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-steel-approve]').click();
  await expect(page.getByText('Plan approved')).toBeVisible();
  await expect(plan.locator('[data-steel-approved]')).toContainText('plan 2 approved');
  /* a section the reference does not know gets no weight, and the total to buy is not given */
  await paste.fill(`${list}\nZ1\tXYZ123\tS275\t1000\t1`);
  await page.locator('[data-steel-import-go]').click();
  await expect(plan.locator('[data-group="XYZ123 S275"] [data-weight-issue]')).toHaveAttribute('data-weight-issue', 'unknown');
  await expect(plan.locator('[data-kg-buy]')).toHaveCount(0);
});

test('WF-4e (WORK-FRONTS-WF4.md §11): the norm shows what the closed packages taught (one outlier set aside) and it is adopted; with two packages it teaches nothing yet; a 3D viewer address must be https with {ref}; a tag of the package then opens its object', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/wf/learned'), { data: { samples: [{ id: 'a', hours: 140, cells: 10 }, { id: 'b', hours: 150, cells: 10 }, { id: 'c', hours: 130, cells: 10 }, { id: 'd', hours: 75, cells: 5 }, { id: 'x', hours: 200, cells: 4 }] } });
  await request.put(api(baseURL, `/site/projects/${P1}/norms`), { data: { workItemId: 'wi-3', componentId: 'cp-m', mhPerCell: 14, factor: 1, sample: true } });
  await page.goto(`/?lang=en#/p/${P1}?tab=fronts`);
  await page.locator('[data-propose]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Work').selectOption('wi-3');
  await dlg.getByLabel('Part').selectOption('cp-m');
  await expect(dlg.locator('[data-learned]')).toContainText('Learned from this project: 14.14 man-hours a cell (4 closed packages, 1 set aside)');
  await dlg.locator('[data-adopt-learned]').click();
  await expect(dlg.locator('[data-norm]')).toContainText('14.14');
  await expect(dlg.locator('[data-norm]')).not.toContainText('sample');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await request.post(api(baseURL, '/__e2e/wf/learned'), { data: { samples: [{ id: 'a', hours: 140, cells: 10 }, { id: 'b', hours: 150, cells: 10 }] } });
  await page.reload();
  await page.locator('[data-propose]').click();
  await dlg.getByLabel('Work').selectOption('wi-3');
  await dlg.getByLabel('Part').selectOption('cp-m');
  await expect(dlg.locator('[data-learned]')).toContainText('Learned so far from 2 closed packages: at least three are needed');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  /* the 3D model link */
  await page.locator('[data-model-link]').click();
  const m = page.getByRole('dialog');
  await m.getByLabel('Viewer address').fill('http://viewer.example/{ref}');
  await m.getByRole('button', { name: 'Save' }).click();
  await expect(m.getByText('An https address with {ref} where the object goes.')).toBeVisible();
  await m.getByLabel('Viewer address').fill('https://viewer.example/m?select={ref}');
  await m.locator('[data-model-rows]').fill('C1, 3f2a-c1\nC2, 3f2a-c2');
  await m.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('2 tags linked')).toBeVisible();
  await page.goto('/?lang=en#/wp/wp-1');
  await expect(page.locator('[data-model-tag="C1"]')).toHaveAttribute('href', 'https://viewer.example/m?select=3f2a-c1');
  await expect(page.locator('[data-model-tag="C3"]')).toHaveCount(0);
});

test('AUD-RD #46: a bonded GRE joint under the adopted method (synthetic: 20 min mix to application, cure 90–110 for 20 min); applied at 21 min with B out of band, the attempt shows both issues and cannot be accepted; rejected by another person and kept; the next attempt (17 min, in band) has no issue and is accepted by another person; the joint counts once', async ({ page, request, baseURL }) => {
  const put = (p: string, data: unknown) => request.put(api(baseURL, p), { data });
  await put(`/site/projects/${P1}/piping/classes`, { code: 'G1', processes: ['BOND'], material: 'GRE' });
  await put(`/site/projects/${P1}/piping/lines`, { rows: [{ line: 'G1-0001', classCode: 'G1' }] });
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'planner' } });
  await page.goto(`/?lang=en#/piping/${P1}`);
  const bp = page.locator('[data-bonded]');
  for (const [l, v] of [['Method', 'GR-1'], ['Series', 'S-2000'], ['Kit code', 'K-30'], ['Mix to application (min)', '20'], ['Cure lower (°C)', '90'], ['Cure upper (°C)', '110'], ['Cure holding (min)', '20'], ['Largest gap (min)', '10'], ['Channels (A B)', 'A B'], ['Source (specification, standard)', 'synthetic adhesive method']]) await bp.getByLabel(l, { exact: true }).fill(v);
  await bp.locator('[data-save-bond-method]').click();
  await expect(bp.locator('[data-bond-method="GR-1"]')).toContainText('r1');
  await bp.locator('[data-bond-paste]').fill('J01, G1-0001, ISO-G1, 4, S-2000\nJ02, G1-0001, ISO-G1, 4, S-2000');
  await bp.locator('[data-import-bond]').click();
  await expect(bp.locator('[data-bond-joint="J02"]')).toHaveAttribute('data-bond-state', 'none');
  const attempt = async (applied: string, b20: string) => {
    await bp.locator('[data-open-bond="J02"]').click();
    const d = page.getByRole('dialog');
    for (const [l, v] of [['Kit lot', 'L-1'], ['Kit series', 'S-2000'], ['Kit code', 'K-30'], ['Kit expiry (YYYY-MM-DD)', '2099-03-31'], ['Fitter', 'F-1'], ['Qualification', 'Q-1'], ['Mixed at (time with offset)', '2026-12-17T08:00:00Z'], ['Applied at (time with offset)', applied]]) await d.getByLabel(l, { exact: true }).fill(v);
    await d.locator('[data-bond-trace]').fill(['0,A,95', '10,A,100', '20,A,105', '30,A,100', '0,B,96', '10,B,101', `20,B,${b20}`, '30,B,100'].join('\n'));
    await d.getByRole('button', { name: 'Record the attempt' }).click();
  };
  await attempt('2026-12-17T08:21:00Z', '115');
  await expect(page.getByText('Attempt recorded with 2 issue(s): it cannot be accepted')).toBeVisible();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-open-bond="J02"]').click();
  let d = page.getByRole('dialog');
  const a1 = d.locator('[data-bond-attempt="1"]');
  await expect(a1.locator('[data-bond-issues]')).toContainText('applied after the allowed time');
  await expect(a1.locator('[data-bond-issues]')).toContainText('cure out of band');
  await expect(a1).toContainText('21 min from mix to application (method ≤ 20)');
  await expect(d.locator('[data-bond-accept]')).toBeDisabled();
  await d.getByLabel('Note (required to reject)').fill('late application and B above band');
  await d.locator('[data-bond-reject]').click();
  await expect(d.locator('[data-bond-attempt="1"]')).toHaveAttribute('data-bond-attempt-state', 'rejected');
  await d.getByRole('button', { name: 'Cancel' }).click();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'planner' } });
  await page.reload();
  await attempt('2026-12-17T08:17:00Z', '105');
  await expect(page.getByText('Attempt recorded, no issue')).toBeVisible();
  await page.locator('[data-open-bond="J02"]').click();
  d = page.getByRole('dialog');
  await expect(d.locator('[data-bond-attempt="2"] [data-bond-issues]')).toContainText('no issue');
  await expect(d.getByText('Reviewed by someone other than who recorded it.')).toBeVisible();
  await d.getByRole('button', { name: 'Cancel' }).click();
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-open-bond="J02"]').click();
  await page.getByRole('dialog').locator('[data-bond-accept]').click();
  await expect(page.locator('[data-bond-joint="J02"]')).toHaveAttribute('data-bond-state', 'accepted');
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-bond-accepted]')).toHaveAttribute('data-bond-accepted', '1');
  await request.post(api(baseURL, '/__e2e/wf/role'), { data: { role: 'planner' } });
});

test('AUD-RD #20: the two pieces a weld joins, named by their stock numbers; coverage of welds made (both ends released with a certificate in force): one of two covered, the gap named; an unknown piece refused', async ({ page, request, baseURL }) => {
  const d = new Date(Date.now() - 60 * 86_400_000);
  const tested = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const put = (p: string, data: unknown) => request.put(api(baseURL, p), { data });
  const post = (p: string, data: unknown = {}) => request.post(api(baseURL, p), { data });
  await put(`/site/projects/${P1}/piping/classes`, { code: 'A1', processes: ['GTAW'], material: 'P1' });
  await put(`/site/projects/${P1}/piping/lines`, { rows: [{ line: 'A1-1004', classCode: 'A1' }] });
  await put(`/site/projects/${P1}/welders`, { stamp: 'W-07', name: 'Welder seven' });
  await post('/site/welders/wd-W-07/quals', { process: 'GTAW', material: 'P1', sizeMin: 2, sizeMax: 24, testedOn: tested });
  await post(`/site/projects/${P1}/welds/import`, { workItemId: 'wi-3', rows: [{ tag: 'A1-1004-W01', line: 'A1-1004', type: 'BW', size: 6, material: 'P1' }, { tag: 'A1-1004-W02', line: 'A1-1004', type: 'BW', size: 6, material: 'P1' }] });
  await post('/site/welds/wl-A1-1004-W01/record', { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
  await post('/site/welds/wl-A1-1004-W02/record', { welders: [{ stamp: 'W-07', process: 'GTAW' }] });
  await page.goto(`/?lang=en#/piping/${P1}`);
  await expect(page.locator('[data-trace-coverage]')).toHaveAttribute('data-trace-coverage', '0');
  const dlg = page.getByRole('dialog');
  await page.locator('[data-ends="A1-1004-W01"]').click();
  await dlg.getByLabel('Piece 1').fill('SP-1');
  await dlg.getByLabel('Piece 2').fill('SP-9');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByText('A weld joins two known pieces of the project (number unknown, ambiguous or twice).')).toBeVisible();
  await dlg.getByLabel('Piece 2').fill('SP-2');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-weld-ends="A1-1004-W01"] [data-end="SP-2"]')).toBeVisible();
  await page.locator('[data-ends="A1-1004-W02"]').click();
  await dlg.getByLabel('Piece 1').fill('SP-2');
  await dlg.getByLabel('Piece 2').fill('SP-3');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-weld-ends="A1-1004-W02"] [data-end="SP-3"]')).toHaveAttribute('data-end-quality', 'hold');
  await expect(page.locator('[data-trace-coverage]')).toHaveAttribute('data-trace-coverage', '50');
  await expect(page.locator('[data-trace-gap="A1-1004-W02"]')).toContainText('no certificate in force');
  await expect(page.locator('[data-trace-gap="A1-1004-W01"]')).toHaveCount(0);
});
