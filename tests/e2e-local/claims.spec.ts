import { expect, test } from '@playwright/test';

/* F-015/F-052: the delay and loss claim of contract C-A (tools/dev/mock-claims-scenario.mjs, real domain rules). The
   contract page opens the claim; sources become events once; the late tabs read the schedule's facts; the money tab
   shows the heads with their basis and sends the settings; the brief prints the claim; every tab and button is used. */
/* the first page compiles the claim page on a cold dev server: room for it on a busy machine */
test.describe.configure({ timeout: 120_000 });
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
const CA = 'c0000000-0000-7000-8000-0000000000a1';
const last = async (request: import('@playwright/test').APIRequestContext) => (await (await request.get(`${MOCK}/v1/__mock/claim-last`)).json());
test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: ['contracts'] } }).catch(() => undefined);
  await request.post(`${MOCK}/v1/__e2e/con-reset`); await request.post(`${MOCK}/v1/__e2e/claim/reset`);
});
test.afterEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: [] } }).catch(() => undefined); });

test('F-052: the contract opens its claim; a confirmed stoppage becomes DL-01 once, filled from its source', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.locator('[data-open-claim]').click();
  await expect(page).toHaveURL(new RegExp(`#/contracts/${CA}/claim`));
  await expect(page.getByRole('heading', { name: 'Delay and loss claim' })).toBeVisible();
  const cand = page.locator('[data-cand="stoppage:A-STP-004"]');
  await expect(cand).toContainText('10 days');
  await cand.getByRole('button', { name: 'Add to the delay list' }).click();
  await expect.poll(async () => (await last(request)).source).toEqual({ source: 'stoppage', key: 'stp-1' });
  const row = page.locator('[data-event="DL-01"]');
  await expect(row).toContainText('A-STP-004');
  await expect(row.locator('[data-crit]')).toHaveAttribute('data-crit', 'critical');
  await expect(page.locator('[data-net="DL-01"]')).toHaveText('10');
  await expect(page.locator('[data-cand="stoppage:A-STP-004"]')).toHaveCount(0);
  /* the notice period has passed (14 days after 10 October): named, never hidden */
  await expect(page.locator('[data-warn="late-notice"]')).toContainText('DL-01');
  await expect(page.locator('[data-notice-late="DL-01"]')).toBeVisible();
  await expect(page.locator('[data-recorded]')).toHaveText('10');
  await expect(page.locator('[data-extension]')).toHaveText('10');
});

test('F-052: an event is edited (notice, concurrent days), submitted with the claim and decided by the client', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}/claim`);
  await page.locator('[data-cand="stoppage:A-STP-004"]').getByRole('button', { name: 'Add to the delay list' }).click();
  await page.locator('[data-edit="DL-01"]').click();
  await page.getByLabel('Concurrent').fill('2');
  await page.getByLabel('Notified on').fill('2026-10-12');
  await page.getByLabel('Letter number').fill('L-1405-77');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await last(request)).update).toMatchObject({ concurrentDays: 2, notifiedOn: '2026-10-12', noticeRef: 'L-1405-77', activityIds: ['a-found'], expectedVersion: 1 });
  await expect(page.locator('[data-state="DL-01"]')).toHaveText('Notified');
  await expect(page.locator('[data-net="DL-01"]')).toHaveText('8');
  await expect(page.locator('[data-warn="late-notice"]')).toHaveCount(0);
  /* the claim is saved once, then submitted */
  await page.getByRole('radio', { name: 'Claim and print' }).click();
  await expect(page.locator('[data-submit-claim]')).toBeDisabled();
  await page.locator('[data-save-text]').click();
  await expect.poll(async () => (await last(request)).save?.expectedVersion).toBe(0);
  await page.locator('[data-submit-claim]').click();
  await page.getByLabel('Letter number').fill('CLM-1');
  await page.getByRole('button', { name: 'Submit', exact: true }).click();
  await expect.poll(async () => (await last(request)).submit).toMatchObject({ ref: 'CLM-1', expectedVersion: 1 });
  await expect(page.locator('[data-claim-submitted]')).toContainText('CLM-1');
  /* the client's 6 days: partly accepted with its letter */
  await page.getByRole('radio', { name: /Delay events/ }).click();
  await expect(page.locator('[data-state="DL-01"]')).toHaveText('In the claim');
  await page.locator('[data-edit="DL-01"]').click();
  await page.getByLabel('State').selectOption('partial');
  await page.getByLabel("Client's days").fill('6');
  await page.getByLabel("Client's decision on").fill('2026-11-18');
  await page.getByLabel("Client's letter").fill('K-9');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await last(request)).state).toMatchObject({ state: 'partial', eotApproved: 6, decidedOn: '2026-11-18', decisionRef: 'K-9' });
  await expect(page.locator('[data-state="DL-01"]')).toHaveText('Partly accepted');
  await expect(page.locator('[data-approved]')).toHaveText('6');
  await expect(page.locator('[data-extension]')).toHaveText('6');
});

test('F-015: the late tabs: finished late, late now and milestones from the schedule; a cause is recorded from a late milestone', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}/claim`);
  await page.getByRole('radio', { name: /Late activities/ }).click();
  await expect(page.locator('[data-late-row="2.1"]')).toContainText('+14');
  await expect(page.locator('[data-late-row="2.1"] [data-missing="no-cause"]')).toBeVisible();
  await page.getByRole('radio', { name: /Late now/ }).click();
  await expect(page.locator('[data-late-row="2.2"]')).toContainText('+10');
  await expect(page.locator('[data-late-row="3.1"]')).toHaveCount(0);
  await page.getByRole('radio', { name: /Milestones/ }).click();
  await expect(page.locator('[data-late-row="M3"]')).toContainText('+19');
  await page.locator('[data-record-cause="M3"]').click();
  await expect.poll(async () => (await last(request)).source).toEqual({ source: 'activity', key: 'a-ms' });
  await expect(page.locator('[data-late-row="M3"] [data-missing="no-cause"]')).toHaveCount(0);
  await page.getByRole('radio', { name: /Delay events/ }).click();
  const row = page.locator('[data-event="DL-01"]');
  await expect(row).toContainText('Client');
  await expect(row.locator('[data-crit]')).toHaveAttribute('data-crit', 'float');
});

test('F-052: the late answer and the discrepancy become events; the contractor\'s own event is not claimable; a recorded event is removed', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}/claim`);
  await page.locator('[data-cand="letter:OUT-1405-055"]').getByRole('button', { name: 'Add to the delay list' }).click();
  await expect(page.locator('[data-event="DL-01"]')).toContainText('OUT-1405-055');
  await expect(page.locator('[data-event="DL-01"]')).toContainText('10 days');
  await page.locator('[data-cand="discrepancy:dr-9:ch-1"]').getByRole('button', { name: 'Add to the delay list' }).click();
  await expect(page.locator('[data-event="DL-02"]')).toContainText('A-DR-0091');
  await page.locator('[data-new-event]').click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Event', exact: true }).fill('Our crane broke');
  await page.getByLabel('Cause').selectOption('contractor');
  await page.getByLabel('From', { exact: true }).fill('2026-10-05');
  await page.getByRole('dialog').locator('input[type=date]').nth(1).fill('2026-10-07');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await last(request)).create).toMatchObject({ title: 'Our crane broke', cause: 'contractor', from: '2026-10-05', to: '2026-10-07' });
  await expect(page.locator('[data-net="DL-03"]')).toHaveText('0');
  await page.locator('[data-edit="DL-03"]').click();
  await page.locator('[data-remove-event]').click();
  await expect(page.locator('[data-event="DL-03"]')).toHaveCount(0);
});

test('F-052: the money tab shows each head with its basis; head office follows the paid days; settings are sent; the print carries the heads', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}/claim`);
  await page.locator('[data-cand="stoppage:A-STP-004"]').getByRole('button', { name: 'Add to the delay list' }).click();
  await page.getByRole('radio', { name: 'Loss and expense' }).click();
  /* 10 000 × 7 % × 10 ÷ 365 = 19.18 → 19; site 20 a day × 30.44 a month × 10 days ÷ 30.44 = 200 */
  await expect(page.locator('[data-head-amount="head-office"]')).toHaveText('19');
  await expect(page.locator('[data-head-amount="site"]')).toHaveText('200');
  await expect(page.locator('[data-head-missing="costs"]')).toContainText('claimable flag');
  await expect(page.locator('[data-head-missing="idle"]')).toContainText('type the amount');
  await page.locator('[data-head-value="idle"]').fill('150');
  await page.locator('[data-setting="headOfficePct"]').fill('8');
  await page.locator('[data-add-deduction]').click();
  await page.locator('[data-deduction-title="0"]').fill('Penalty');
  await page.locator('[data-deduction-amount="0"]').fill('50');
  await page.locator('[data-save-claim]').click();
  await expect.poll(async () => (await last(request)).save).toMatchObject({ settings: { headOfficePct: '8' }, deductions: [{ title: 'Penalty', amount: '50' }], expectedVersion: 0 });
  const saved = (await last(request)).save;
  expect(saved.heads.find((h: { kind: string }) => h.kind === 'idle')).toMatchObject({ value: '150', mode: 'manual', on: true });
  /* 10 000 × 8 % × 10 ÷ 365 = 21.9 → 22; finance paid late 1 080 × 42 days × 20 % ÷ 365 = 24.9 → 25 */
  await expect(page.locator('[data-head-amount="head-office"]')).toHaveText('22');
  await expect(page.locator('[data-fin="C-A/1"]')).toContainText('42');
  await expect(page.locator('[data-gross]')).toHaveText('397');
  await expect(page.locator('[data-net-total]')).toContainText('347');
  await page.getByRole('radio', { name: 'Claim and print' }).click();
  await expect(page.locator('[data-print-head="idle"]')).toContainText('150');
  await expect(page.locator('[data-print-event="DL-01"]')).toContainText('A-STP-004');
  await expect(page.locator('[data-print-net]')).toContainText('347');
});

test('F-052 fa: the claim reads in Persian, right to left', async ({ page }) => {
  await page.goto(`/?lang=fa#/contracts/${CA}/claim`);
  await expect(page.getByRole('heading', { name: 'لایحهٔ تأخیرات و ضرر و زیان' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('[data-cand="stoppage:A-STP-004"]')).toContainText('افزودن به فهرست تأخیرات');
  await page.screenshot({ path: 'test-results/e2e-local/claim-fa.png', fullPage: true });
});
