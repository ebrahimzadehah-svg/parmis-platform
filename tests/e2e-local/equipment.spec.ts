import { expect, test } from '@playwright/test';

/* Equipment P0 in the browser, against the mock whose rules are the real domain (@pax/domain equipment.ts): a crane
   whose certificate expired is not assigned until the HSE officer records a permission; the excavator is assigned, its
   hours recorded and never twice the same day; its meter never goes back; the preventive service falls due and its work
   order closed resets the plan. */
const api = (b: string | undefined, p: string) => `${b}/api/v1${p}`;
test.beforeEach(async ({ request, baseURL }) => { await request.post(api(baseURL, '/__e2e/eqp/reset')); });

test('an expired certificate blocks the crane until the HSE officer permits it; the manager then assigns it', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/equipment');
  await expect(page.locator('[data-machine="CR-02"] [data-cert="expired"]')).toBeVisible();
  await page.locator('[data-machine="CR-02"] a').click();
  await expect(page.locator('[data-expired-help]')).toBeVisible();
  await expect(page.locator('[data-permit]')).toHaveCount(0);
  await page.locator('[data-assign]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByRole('button', { name: 'Assign to a project' }).click();
  await expect(dlg.getByText(/certificate of this machine has expired/i)).toBeVisible();
  await dlg.getByRole('button', { name: /Cancel/ }).click();
  /* the HSE officer */
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'hse' } });
  await page.reload();
  await expect(page.locator('[data-assign]')).toHaveCount(0);
  await page.locator('[data-permit]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why may it work?').fill('Inspection booked; operator certified');
  /* EQP-03: at most 30 days */
  await dlg.getByLabel('Until').fill('2099-01-31');
  await dlg.getByRole('button', { name: 'Safety permission' }).click();
  await expect(dlg.getByRole('alert').first()).toBeVisible();
  await dlg.getByLabel('Until').fill(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10));
  await dlg.getByRole('button', { name: 'Safety permission' }).click();
  await expect(page.locator('[data-expired-help]')).toContainText('Inspection booked');
  /* the manager assigns it */
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'manager' } });
  await page.reload();
  await page.locator('[data-assign]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to a project' }).click();
  await expect(page.locator('[data-machine-status="assigned"]')).toBeVisible();
  await expect(page.locator('[data-assignment-permit]')).toContainText('Inspection booked');
});

test('the excavator: assigned, hours once a day, the meter never back, the service due and reset by its work order', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  await expect(page.locator('[data-plan] [data-pm-state="due-soon"]')).toBeVisible();
  await page.locator('[data-assign]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to a project' }).click();
  await expect(page.locator('[data-machine-status="assigned"]')).toBeVisible();
  /* hours */
  await page.locator('[data-record-usage]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Work (h)').fill('8');
  await dlg.getByLabel(/^Idle/).fill('1');
  await dlg.getByRole('button', { name: 'Save' }).click();
  /* today's row, besides the line the daily report proposed on 20 Nov (a count alone passed on the list before it reloaded) */
  const todayIso = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  await expect(page.locator(`[data-usage-row="${todayIso}"]`)).toHaveCount(1);
  await expect(page.locator('[data-usage-row]')).toHaveCount(2);
  await page.locator('[data-record-usage]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Work (h)').fill('4');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByText(/already has hours that day/i)).toBeVisible();
  await dlg.getByRole('button', { name: /Cancel/ }).click();
  /* the meter */
  await page.locator('[data-read-meter]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Reading').fill('1230');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByText(/never goes back/i)).toBeVisible();
  await dlg.getByLabel('Reading').fill('1250');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-plan] [data-pm-state="due"]')).toBeVisible();
  /* the preventive work order resets the plan */
  await page.locator('[data-open-wo]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Kind').selectOption('preventive');
  await dlg.getByLabel('What is to be done').fill('Service 250 h');
  await dlg.getByRole('button', { name: 'Work order' }).click();
  await page.locator('[data-close-wo]').click();
  await page.getByRole('dialog').locator('button[type=submit]').click();
  await expect(page.locator('[data-plan] [data-pm-state="ok"]')).toBeVisible();
});

test('in Persian on a phone: the machine card reads right to left and stays on screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa#/equipment/m-ex');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('[data-plans]')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(1);
});

/* EQP-01 (internal audit): a renewed certificate of the same kind supersedes the expired one and lifts the block */
test('a renewed certificate lifts the block; the old one shows superseded', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-cr');
  await expect(page.locator('[data-cert-expired]')).toBeVisible();
  await page.locator('[data-add-cert]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Kind').fill('بازرسی فنی بالابر');
  await dlg.getByLabel('Valid until').fill('2027-12-31');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-cert-expired]')).toHaveCount(0);
  await expect(page.locator('[data-certificates]')).toContainText('Superseded');
  await page.locator('[data-assign]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to a project' }).click();
  await expect(page.locator('[data-machine-status="assigned"]')).toBeVisible();
});

/* EQP-UI1: the assignment is ended from the card, and the machine can then be assigned again */
test('an assignment is ended from the card; the machine is assignable again', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  await page.locator('[data-assign]').click();
  await page.getByRole('dialog').getByLabel('From').fill(new Date(Date.now() - 10 * 86_400_000).toISOString().slice(0, 10));
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to a project' }).click();
  await page.locator('[data-end-assignment]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Ends on').fill(new Date(Date.now() - 86_400_000).toISOString().slice(0, 10));
  await dlg.getByRole('button', { name: 'End the assignment' }).click();
  await expect(page.locator('[data-machine-status="available"]')).toBeVisible();
  await expect(page.locator('[data-assign]')).toBeVisible();
});

/* EQP-R1 (audit recheck): an assignment whose end date has passed no longer holds the machine, without anyone ending it */
test('an assignment past its end date frees the machine on its own', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  await page.locator('[data-assign]').click();
  const dlg = page.getByRole('dialog');
  const d = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  await dlg.getByLabel('From').fill(d(-10));
  await dlg.getByLabel('To').fill(d(-2));
  await dlg.getByRole('button', { name: 'Assign to a project' }).click();
  await expect(page.locator('[data-machine-status="available"]')).toBeVisible();
  await expect(page.locator('[data-assign]')).toBeVisible();
  await expect(page.locator('[data-record-usage]')).toHaveCount(0);
  await expect(page.locator('[data-end-assignment]')).toHaveCount(0);
});

/* EQP low: a known class shows translated in Persian */
test('the machine class shows translated in Persian', async ({ page }) => {
  await page.goto('/?lang=fa#/equipment');
  await expect(page.getByRole('cell', { name: 'بیل مکانیکی', exact: true })).toBeVisible();
  await expect(page.getByRole('cell', { name: 'excavator', exact: true })).toHaveCount(0);
});

/* Equipment P1: a proposed hour line is accepted; another person's draft rate is approved; the hire of the period is
   the accepted hours at the approved rate (8 h × 1,000 + 1 idle h × 30% = 8,300); an amendment adds a band */
test('proposed hours are accepted, a rate approved, and the hire computed', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  await expect(page.locator('[data-usage-row="2026-11-20"] [data-from-report]')).toHaveText('from the daily report');
  await page.locator('[data-usage-row="2026-11-20"] [data-accept-usage]').click();
  await expect(page.locator('[data-usage-row="2026-11-20"]')).toContainText('Accepted');
  await page.locator('[data-rate="draft"] [data-approve-rate]').click();
  await expect(page.locator('[data-rate="approved"]')).toBeVisible();
  await page.locator('[data-hire]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('From').fill('2026-11-01');
  await dlg.getByLabel('To').fill('2026-11-30');
  await dlg.getByRole('button', { name: 'Compute' }).click();
  await expect(dlg.locator('[data-hire-amount]')).toHaveText('8,300');
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  /* an approved rate is amended from a later day, with its reason */
  await page.locator('[data-amend-rate]').click();
  const am = page.getByRole('dialog');
  await am.getByLabel('From').fill('2027-01-01');
  await am.getByLabel('Rate', { exact: true }).fill('1200');
  await am.getByLabel('Reason').fill('Fuel price index, January');
  await am.getByRole('button', { name: 'Amend from a day' }).click();
  await expect(page.locator('[data-rate="approved"]')).toContainText('2 bands');
  /* my own draft is approved by someone else */
  await page.locator('[data-new-rate]').click();
  const nr = page.getByRole('dialog');
  await nr.getByLabel('Rate for').selectOption({ index: 1 });
  await nr.getByLabel('Rate', { exact: true }).fill('900');
  await nr.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-rate="draft"]')).toContainText('another person approves it');
  await expect(page.locator('[data-rate="draft"] [data-approve-rate]')).toHaveCount(0);
});

/* rates are sensitive: a recorder sees no rates panel */
test('a recorder sees no rates', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'recorder' } });
  await page.goto('/?lang=en#/equipment/m-ex');
  await expect(page.locator('[data-usage]')).toBeVisible();
  await expect(page.locator('[data-rates], [data-new-rate]')).toHaveCount(0);
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'manager' } });
});

/* EQP lows: the company keeps a list of certificate kinds (manager) and the longest permission (HSE) */
test('settings: a list of certificate kinds, and the longest permission set by HSE', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  let dlg = page.getByRole('dialog');
  await dlg.locator('[data-cert-kinds]').fill('بازرسی فنی بالابر\nبیمه');
  await expect(dlg.getByLabel('Longest safety permission (days)')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  /* the certificate dialog now offers the list only */
  await page.goto('/?lang=en#/equipment/m-cr');
  await page.locator('[data-add-cert]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Kind').selectOption('بازرسی فنی بالابر');
  await dlg.getByLabel('Valid until').fill('2027-12-31');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-cert-expired]')).toHaveCount(0);
  /* HSE sets the longest permission to 10 days; the permission dialog says so and refuses 20 */
  await request.post(api(baseURL, '/__e2e/eqp/reset'));
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'hse' } });
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-cert-kinds]')).toHaveCount(0);
  await dlg.getByLabel('Longest safety permission (days)').fill('10');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/?lang=en#/equipment/m-cr');
  await page.locator('[data-permit]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('At most 10 days.');
  await dlg.getByLabel('Why may it work?').fill('Inspection booked for next week, crane under supervision');
  await dlg.getByLabel('Until').fill(new Date(Date.now() + 20 * 86_400_000).toISOString().slice(0, 10));
  await dlg.getByRole('button', { name: 'Safety permission' }).click();
  await expect(dlg.getByRole('alert').first()).toBeVisible();
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'manager' } });
});

/* EQP2-01 (audit): a certificate written before the list, in another spelling, is renewed as its own kind and lifts the block */
test('a free-text certificate is renewed after a list of kinds is set, and the block lifts', async ({ page }) => {
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  await page.getByRole('dialog').locator('[data-cert-kinds]').fill('Lifting inspection');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.goto('/?lang=en#/equipment/m-cr');
  await expect(page.locator('[data-cert-expired]')).toBeVisible();
  await page.locator('[data-certificate="بازرسی فنی بالابر"] [data-renew-cert]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByLabel('Kind')).toHaveValue('بازرسی فنی بالابر');
  await expect(dlg.getByLabel('Kind').locator('option', { hasText: 'on this machine: renews it' })).toHaveCount(1);
  await dlg.getByLabel('Valid until').fill('2027-12-31');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-cert-expired]')).toHaveCount(0);
});

/* EQP2-02 (audit): above 30 days HSE says why */
test('a permission limit above 30 days needs a reason', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'hse' } });
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Longest safety permission (days)').fill('45');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Why more than 30 days?').fill('Inspections booked six weeks out this winter');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'manager' } });
});

/* DR-01 (audit): the report's hours on a day that already has entered hours: accepting asks whether they replace them */
test('accepting report hours on a day with entered hours asks to replace them or give a reason', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/equipment/machines/m-ex/assign'), { data: { projectId: '0193aaaa-0000-7000-8000-000000000101', from: '2026-11-01' } });
  await request.post(api(baseURL, '/equipment/machines/m-ex/usage'), { data: { projectId: '0193aaaa-0000-7000-8000-000000000101', day: '2026-11-20', work: 9 } });
  await page.goto('/?lang=en#/equipment/m-ex');
  await page.locator('[data-usage-row="2026-11-20"] [data-accept-usage]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toContainText('This machine already has hours that day');
  await dlg.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-usage-row="2026-11-20"]').filter({ hasText: 'Replaced' })).toHaveCount(1);
  await expect(page.locator('[data-usage-row="2026-11-20"]').filter({ hasText: 'Accepted' })).toHaveCount(1);
});

/* ADR-095: the monthly internal hire: a preview, then posted to finance; run again, nothing (only differences are posted) */
test('the monthly hire is previewed, posted, and a second run posts nothing', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  await page.locator('[data-usage-row="2026-11-20"] [data-accept-usage]').click();
  await page.locator('[data-rate="draft"] [data-approve-rate]').click();
  await expect(page.locator('[data-rate="approved"]')).toBeVisible();
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-hire-run]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('A day in the period').fill('2026-11-15');
  await dlg.getByRole('button', { name: 'Preview' }).click();
  await expect(dlg.locator('[data-hire-run-result="preview"] [data-hire-line-amount]')).toHaveText('8,300 IRR');
  await dlg.getByRole('button', { name: 'Post to finance' }).click();
  await expect(dlg.locator('[data-hire-posted]')).toBeVisible();
  await dlg.getByRole('button', { name: 'Preview' }).click();
  await expect(dlg.locator('[data-hire-nothing]')).toBeVisible();
});

/* E-07 (UE-01, UE-02): the manager sets the excavator's daily checklist; the operator checks it item by item; a failed
   critical item stops the machine ("do not operate", a work order opens) */
test('a daily check with a failed critical item stops the machine', async ({ page }) => {
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  const st = page.getByRole('dialog');
  await st.getByLabel('Daily checklist for the class').fill('excavator');
  await st.locator('[data-checklist-lines]').fill('! Brakes hold\nLights work');
  await st.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=en#/equipment/m-ex');
  await page.locator('[data-daily-check]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-check-item]')).toHaveText('Brakes hold');
  const box = await dlg.locator('[data-check-defect]').boundingBox();
  expect(box!.height).toBeGreaterThanOrEqual(48);
  await dlg.locator('[data-check-defect]').click();
  await dlg.getByLabel('What is wrong?').fill('pedal goes to the floor');
  await dlg.locator('[data-check-next]').click();
  await dlg.locator('[data-check-ok]').click();
  await dlg.getByRole('button', { name: 'Save the check' }).click();
  await expect(dlg.locator('[data-check-done="critical"]')).toBeVisible();
  await dlg.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('[data-do-not-operate]')).toContainText('Brakes hold: pedal goes to the floor');
  await expect(page.locator('[data-machine-status="down"]')).toBeVisible();
  await expect(page.locator('[data-inspection="critical"]')).toHaveCount(1);
});

/* E-10: the fuel norm set on the machine; fills rated fill to fill; one above the norm by more than 30% flagged; a meter
   below the last fill refused */
test('fuel fills are rated against the norm, and a meter going back is refused', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  await page.locator('[data-edit-machine]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Fuel norm (litres per meter unit)').fill('18');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const fill = async (d: string, litres: string, meter: string) => {
    await page.locator('[data-record-fuel]').click();
    dlg = page.getByRole('dialog');
    await dlg.getByLabel('Day').fill(d);
    await dlg.getByLabel('Litres', { exact: true }).fill(litres);
    await dlg.getByLabel('Meter at the fill').fill(meter);
    await dlg.getByRole('button', { name: 'Save' }).click();
  };
  await fill('2026-12-01', '150', '1240'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await fill('2026-12-03', '160', '1250'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await fill('2026-12-05', '300', '1260'); await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-fuel-row="2026-12-03"]')).toContainText('16');
  await expect(page.locator('[data-fuel-row="2026-12-05"] [data-fuel-anomaly="yes"]')).toContainText('30');
  await fill('2026-12-06', '50', '1200');
  await expect(page.getByRole('dialog').getByRole('alert').first()).toBeVisible();
});

/* E07-04: a company that requires the daily check refuses work hours on a day without one */
test('with the daily check required, work hours need a check that day', async ({ page }) => {
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  const st = page.getByRole('dialog');
  await st.locator('[data-require-check]').check();
  await st.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goto('/?lang=en#/equipment/m-ex');
  await page.locator('[data-assign]').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assign to a project' }).click();
  await page.locator('[data-record-usage]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Work (h)').fill('8');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg.getByRole('alert').first()).toBeVisible();
});

/* FUEL-01..03 (audit): a partial fill adds to the next full one; after a meter replacement, fills start again from the
   new meter; a fill entered late fits between its neighbours by day */
test('fuel: partial fills, a replaced meter and a late fill', async ({ page }) => {
  await page.goto('/?lang=en#/equipment/m-ex');
  const fill = async (d: string, litres: string, meter: string, full = true) => {
    await page.locator('[data-record-fuel]').click();
    const dlg = page.getByRole('dialog');
    await dlg.getByLabel('Day').fill(d); await dlg.getByLabel('Litres', { exact: true }).fill(litres); await dlg.getByLabel('Meter at the fill').fill(meter);
    if (!full) await dlg.locator('[data-fuel-full]').uncheck();
    await dlg.getByRole('button', { name: 'Save' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  };
  await fill('2026-12-01', '150', '1240');
  await fill('2026-12-02', '60', '1244', false);
  await fill('2026-12-03', '100', '1250');
  await expect(page.locator('[data-fuel-row="2026-12-02"] [data-fuel-partial]')).toBeVisible();
  await expect(page.locator('[data-fuel-row="2026-12-03"]')).toContainText('16');
  await page.locator('[data-read-meter]').click();
  const md = page.getByRole('dialog');
  await md.getByLabel('Day').fill('2026-12-04');
  await md.getByLabel('Reading').fill('0');
  await md.locator('[data-meter-replaced]').check();
  await md.getByLabel('Why was it replaced?').fill('Cluster replaced after a fault');
  await md.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  /* after the replacement, a fill at 12 h on the new meter is accepted */
  await fill('2026-12-05', '40', '12');
  await expect(page.locator('[data-fuel-row="2026-12-05"]')).toBeVisible();
});

/* E-09: a hired loader's term on the service line of its purchase order; it stands idle with no hours (alert); 10 hours
   accepted become a receipt of 10 h on the order (20,000), and receiving again gives nothing new */
test('external hire: the term on a service PO line, the idle alert, and hours received on the order', async ({ page, request, baseURL }) => {
  await request.post(api(baseURL, '/equipment/machines/m-hr/assign'), { data: { projectId: '0193aaaa-0000-7000-8000-000000000101', from: '2026-11-01' } });
  await page.goto('/?lang=en#/equipment/m-hr');
  await page.locator('[data-hire-term]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Idle alert after (days)').fill('3');
  await dlg.getByLabel('Hire starts').fill('2026-11-01');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('[data-hire-term-summary]')).toContainText('PO-0007');
  await expect(page.locator('[data-idle-alert]')).toBeVisible();
  await request.post(api(baseURL, '/equipment/machines/m-hr/usage'), { data: { projectId: '0193aaaa-0000-7000-8000-000000000101', day: '2026-11-10', work: 10 } });
  await page.locator('[data-receive-hours]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('A day in the period').fill('2026-11-15');
  await dlg.getByRole('button', { name: 'Preview' }).click();
  await expect(dlg.locator('[data-receipt-diff]')).toContainText('20,000');
  await dlg.getByRole('button', { name: 'Receive on the order' }).click();
  await expect(dlg.locator('[data-receipt-done]')).toBeVisible();
  await dlg.getByRole('button', { name: 'Preview' }).click();
  await expect(dlg.locator('[data-receipt-nothing]')).toBeVisible();
});

/* AUD #32: a kind no safety permission covers (a gas detector's calibration): HSE ticks it; the permission is then refused
   and the machine stays blocked; taking it off asks why */
test('a certificate kind never covered by a safety permission: HSE sets it, the permission is refused', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  let dlg = page.getByRole('dialog');
  await dlg.locator('[data-cert-kinds]').fill('بازرسی فنی بالابر\nبیمه');
  await expect(dlg.locator('[data-no-permit-kinds]')).toHaveCount(0); /* the manager does not set it */
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'hse' } });
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-no-permit-kinds]')).toContainText('Never covered by a safety permission');
  await dlg.locator('[data-no-permit-kind="بازرسی فنی بالابر"]').check();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  /* the crane's expired lifting inspection can no longer be covered */
  await page.goto('/?lang=en#/equipment/m-cr');
  await page.locator('[data-permit]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Why may it work?').fill('Inspection booked for next week, crane under supervision');
  await dlg.getByLabel('Until').fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
  await dlg.getByRole('button', { name: 'Safety permission' }).click();
  await expect(dlg.getByText(/never lets a safety permission cover/)).toBeVisible();
  await dlg.getByRole('button', { name: /Cancel/ }).click();
  /* taking the kind off asks why */
  await page.goto('/?lang=en#/equipment');
  await page.locator('[data-eqp-settings]').click();
  dlg = page.getByRole('dialog');
  await dlg.locator('[data-no-permit-kind="بازرسی فنی بالابر"]').uncheck();
  await expect(dlg.getByLabel('Why may this kind again be covered by a safety permission?')).toBeVisible();
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await request.post(api(baseURL, '/__e2e/eqp/role'), { data: { role: 'manager' } });
});
