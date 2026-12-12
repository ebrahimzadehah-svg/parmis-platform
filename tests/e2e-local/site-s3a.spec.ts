import { expect, test } from '@playwright/test';

/* Site S-3a (research docs/research/rnd/SITE-DAILY-REPORT.md §4, scenarios A and B): faster entry in the daily report.
   Today's activities from the schedule, the ready ones first and a blocked one marked; a work row from a tap; a crew
   kept and reused; counts with − and +; a quantity copied from the last two days flagged. Against tools/dev/web-mock.mjs. */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/site-reset`).catch(() => undefined); });

test('today\'s activities: ready first, the blocked one marked; a tap adds the work of the list tied to it; a blocked one warns but is added', async ({ page }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  const today = page.locator('[data-today]');
  await expect(today.locator('[data-today-act]')).toHaveCount(2);
  await expect(today.locator('[data-today-act]').first()).toHaveAttribute('data-today-act', 'A-120');
  await expect(today.locator('[data-today-act="A-130"] [data-blocked]')).toBeVisible();
  await expect(today.locator('[data-today-act="A-100"]')).toHaveCount(0);
  await today.locator('[data-today-act="A-120"]').click();
  await expect(page.getByRole('combobox', { name: /Work/ }).first()).toHaveValue('wi-1');
  await today.locator('[data-today-act="A-130"]').click();
  await expect(page.getByText('A-130 is waiting for A-120: check it can start')).toBeVisible();
});

test('the quantity copied from the last two days is flagged; another value is not', async ({ page }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  await page.locator('[data-today-act="A-120"]').click();
  const qty = page.locator('input[type=number][inputmode=decimal]').first();
  await qty.fill('12');
  await expect(page.locator('[data-repeat]')).toHaveText('Same as the last two days: measured again?');
  await qty.fill('14');
  await expect(page.locator('[data-repeat]')).toHaveCount(0);
});

test('a crew is kept once and added again in one tap; counts move with − and +', async ({ page }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  await page.getByRole('button', { name: 'Add a work row' }).click();
  /* the foreman picked from the members */
  await page.getByRole('combobox', { name: 'Foreman' }).first().selectOption({ index: 1 });
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().includes('/company-core/me/settings/site.crews.'));
  await page.locator('[data-save-crew]').first().click();
  expect((await put).postDataJSON().value[0]).toMatchObject({ kind: 'crew', helpers: [] });
  await page.reload();
  await page.locator('[data-crews] [data-crew]').first().click();
  await expect(page.locator('[data-save-crew]')).toHaveCount(1);
  /* the machine count with + and − */
  const st = page.locator('[data-stepper]').first();
  await st.getByRole('button', { name: /One more/ }).click();
  await expect(st.locator('input')).toHaveValue('2');
  await st.getByRole('button', { name: /One less/ }).click();
  await st.getByRole('button', { name: /One less/ }).click();
  await expect(st.locator('input')).toHaveValue('0');
  await expect(st.getByRole('button', { name: /One less/ })).toBeDisabled();
});

test('on a phone the fields and buttons are at least 44 px high and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa#/dr/dr-1');
  await page.locator('[data-today-act="A-120"]').click();
  const h = await page.locator('[data-today-act]').first().evaluate((e) => e.getBoundingClientRect().height);
  expect(h).toBeGreaterThanOrEqual(44);
  const qh = await page.locator('input[type=number][inputmode=decimal]').first().evaluate((e) => e.getBoundingClientRect().height);
  expect(qh).toBeGreaterThanOrEqual(44);
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth]);
  expect(sw).toBeLessThanOrEqual(cw);
});

test('S-3b: the site day bar; approving with a unit that sent nothing needs a note, then the day shows approved', async ({ page }) => {
  await page.goto('/?lang=en#/p/0193aaaa-0000-7000-8000-000000000101?tab=daily&view=day&date=2026-06-10');
  const bar = page.locator('[data-day-bar]');
  await expect(bar).toHaveAttribute('data-day-state', 'open');
  await bar.locator('[data-approve-day]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-day-missing]')).toHaveText('1 unit(s) sent nothing today.');
  await expect(dlg.getByRole('button', { name: 'Approve the day' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Why some units sent nothing' }).fill('The second unit was idle');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/days/2026-06-10/approve'));
  await dlg.getByRole('button', { name: 'Approve the day' }).click();
  expect((await req).postDataJSON()).toEqual({ note: 'The second unit was idle', expectedVersion: 1 });
  await expect(bar).toHaveAttribute('data-day-state', 'approved');
  await expect(bar.locator('[data-reopen-day]')).toBeVisible();
});

test('S-3b: the site diary records an oral instruction at its time; once the day is approved the diary is closed', async ({ page }) => {
  await page.goto('/?lang=en#/p/0193aaaa-0000-7000-8000-000000000101?tab=daily&view=day&date=2026-06-10');
  const form = page.locator('[data-diary-form]');
  await form.getByRole('textbox', { name: 'Time' }).fill('09:30');
  await form.getByRole('combobox', { name: 'Kind' }).selectOption('oral-instruction');
  await form.getByRole('textbox', { name: 'What happened' }).fill('Stop pouring at axis 4');
  await form.getByRole('textbox', { name: 'Who (optional)' }).fill('Client engineer');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/days/2026-06-10/diary'));
  await form.locator('[data-diary-add]').click();
  const body = (await req).postDataJSON();
  expect(body).toMatchObject({ kind: 'oral-instruction', text: 'Stop pouring at axis 4', party: 'Client engineer' });
  expect(body.at).toMatch(/^2026-06-10T09:30:00[+-]\d{2}:\d{2}$/);
  await expect(page.locator('[data-diary-entry="oral-instruction"]')).toContainText('Stop pouring at axis 4');
  /* approve the day: the diary closes */
  await page.locator('[data-approve-day]').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Why some units sent nothing' }).fill('Second unit idle');
  await page.getByRole('dialog').getByRole('button', { name: 'Approve the day' }).click();
  await expect(page.locator('[data-diary-closed]')).toBeVisible();
  await expect(page.locator('[data-diary-form]')).toHaveCount(0);
});

test('S-3b: the site manager reminds the units that sent nothing, once per visit', async ({ page }) => {
  await page.goto('/?lang=en#/p/0193aaaa-0000-7000-8000-000000000101?tab=daily&view=day&date=2026-06-10');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/days/2026-06-10/remind'));
  await page.locator('[data-remind]').click();
  await req;
  await expect(page.getByText('1 reporter(s) reminded')).toBeVisible();
  await expect(page.locator('[data-remind]')).toBeDisabled();
});

/* S-3d-1 (ADR-093): a work tracked by tag takes a part and a range of tags, the count comes from the register; a work
   tracked by place takes a part and places picked one by one or a whole row; the report sends keys, never weights */
test('a tag range counts only the tags of the register; picking places of a row by one tap; the report sends keys only', async ({ page, request }) => {
  await page.goto('/?lang=en#/dr/dr-1');
  const addRow = async () => { await page.getByRole('button', { name: 'Add a work row' }).click(); };
  await addRow();
  const work = page.getByRole('combobox', { name: /Work/ });
  await work.last().selectOption('wi-3');
  const keys = page.locator('[data-measure-keys]').last();
  await keys.locator('[data-component]').selectOption('cp-m');
  await keys.locator('[data-tags]').fill('PT-101..PT-112, PT-105, PT-999');
  await keys.locator('[data-tags]').blur();
  await expect(keys.locator('[data-tag-count]')).toHaveText('12 tags · not in the register: PT-999');
  await keys.locator('[data-tags]').fill('PT-101..PT-112, PT-105');
  await keys.locator('[data-tags]').blur();
  await expect(keys.locator('[data-tag-count]')).toHaveText('12 tags');

  await addRow();
  await work.last().selectOption('wi-4');
  const places = page.locator('[data-measure-keys]').last();
  await places.locator('[data-component]').selectOption('cp-p');
  await places.locator('[data-place-group="R-A"]').click();
  await expect(places.locator('[data-place-count]')).toHaveText('3 places');
  await places.locator('[data-place="T-2"]').click();
  await places.locator('[data-place="T-4"]').click();
  await expect(places.locator('[data-place-count]')).toHaveText('3 places');
  await expect(places.locator('[data-place="T-2"]')).toHaveAttribute('aria-pressed', 'false');

  await page.getByRole('button', { name: 'Save now' }).click();
  await expect.poll(async () => ((await (await request.get(`${MOCK}/v1/__mock/site-last-put`)).json()).content?.work ?? []).length).toBe(2);
  const sent = (await (await request.get(`${MOCK}/v1/__mock/site-last-put`)).json()).content.work as Record<string, unknown>[];
  expect(sent[0]).toMatchObject({ workItemId: 'wi-3', componentId: 'cp-m', tags: ['PT-101..PT-112', 'PT-105'] });
  expect(new Set(sent[1]!.locationIds as string[])).toEqual(new Set(['loc-t1', 'loc-t3', 'loc-t4']));
  for (const w of sent) { expect(w).not.toHaveProperty('weight'); expect(w).not.toHaveProperty('percent'); }
});

/* S-3d-1 set-up: a row and its tables in one step (a clash with codes in use refused before saving); a work moved to
   tag tracking with its parts in order and a hold point, and its tags from a range (only the new ones added) */
test('the site manager makes a row of tables in one step and sets a work to tags with parts and a tag range', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/site-manage`);
  await page.goto('/?lang=en#/p/0193aaaa-0000-7000-8000-000000000101?tab=daily&view=settings');
  const panel = page.locator('[data-places-panel]');
  await expect(panel.locator('[data-place-row="R-A"]')).toBeVisible();
  await page.locator('[data-make-places]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-make-clash]')).toContainText('R-A');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Group code').fill('R-C');
  await dlg.getByLabel('Place code prefix').fill('C-');
  await dlg.getByLabel('To', { exact: true }).fill('6');
  await expect(dlg.locator('[data-make-preview]')).toHaveText('6 places: C-1 … C-6');
  await expect(dlg.locator('[data-make-clash]')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(panel.locator('[data-place-row="R-C"] >> text=C-6')).toBeVisible();
  await expect(panel.locator('[data-place-row="R-C"] >> text=C-1')).toBeVisible();

  await page.locator('[data-track-edit="W-02"]').click();
  const td = page.getByRole('dialog');
  await td.getByRole('radio', { name: 'Tag', exact: true }).click();
  await td.locator('[data-add-part]').click();
  await td.locator('[data-part="0"]').getByLabel('Code').fill('MNT');
  await td.locator('[data-part="0"]').getByLabel('Name').fill('Mounting');
  await td.locator('[data-add-part]').click();
  await td.locator('[data-part="1"]').getByLabel('Code').fill('TRM');
  await td.locator('[data-part="1"]').getByLabel('Name').fill('Termination');
  await td.locator('[data-part="1"]').getByRole('checkbox').click();
  await td.locator('[data-tag-range]').fill('FT-201..FT-215, FT-210');
  await expect(td.locator('[data-tag-preview]')).toHaveText('15 listed · 15 new · 0 in the register');
  await td.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('15 tags added, 0 were there')).toBeVisible();
  const row = page.locator('[data-track-row="W-02"]');
  await expect(row).toContainText('Tag');
  await expect(row).toContainText('2 parts');
  await expect(row).toContainText('15 tags');
  await page.locator('[data-track-edit="W-02"]').click();
  const again = page.getByRole('dialog');
  await expect(again.locator('[data-part="0"]').getByLabel('Code')).toHaveValue('MNT');
  await expect(again.locator('[data-part="1"]').getByRole('checkbox')).toBeChecked();
  await expect(again.locator('[data-part="0"]').getByRole('checkbox')).not.toBeChecked();
  await again.locator('[data-tag-range]').fill('FT-214..FT-220');
  await expect(again.locator('[data-tag-preview]')).toHaveText('7 listed · 5 new · 15 in the register');
  await again.getByRole('button', { name: 'Save' }).click();
  await expect(page.getByText('5 tags added, 2 were there')).toBeVisible();
  await expect(row).toContainText('20 tags');
});
