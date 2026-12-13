import { expect, test } from '@playwright/test';

/* F-11a (ADR-090): contracts and progress certificates. Against tools/dev/web-mock.mjs (scenario A of the research: a
   contract of 10,000 with the client, certificate 1 approved at 1,500, certificate 2 a draft). */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: ['contracts'] } }).catch(() => undefined); });
test.afterEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: [] } }).catch(() => undefined); });

test('the list opens the contract; its hero shows the ceiling, the certified amount and the next step', async ({ page }) => {
  await page.goto('/?lang=en#/contracts');
  await expect(page.getByRole('heading', { name: 'Contracts', level: 1 })).toBeVisible();
  const row = page.locator('[data-contract-row="C-A"]');
  await expect(row).toContainText('10,000');
  await expect(row.locator('[data-open-cert]')).toHaveText('certificate open');
  await row.click();
  await expect(page.locator('[data-ceiling]')).toHaveText('10,000');
  await expect(page.locator('[data-certified]')).toContainText('1,500');
  await expect(page.locator('[data-next]')).toHaveText('Certificate 2: Draft');
  await expect(page.locator('[data-cert="1"] [data-voucher]')).toHaveAttribute('href', '#/finance/voucher/v-con-1');
  /* the other tabs open */
  await page.getByRole('radio', { name: 'Items' }).click();
  await expect(page.locator('[data-item="A"]')).toContainText('1,000');
  await page.getByRole('radio', { name: 'Deductions' }).click();
  await expect(page.locator('[data-draft-rates]')).toBeVisible();
  await page.getByRole('radio', { name: 'Revisions' }).click();
  await expect(page.getByText('No revision.')).toBeVisible();
});

test('certificate 2 at 4,000 to date: the ladder shows only the 2,500 difference and the net 1,800, like the server (UI-06); beyond the quantity it says why and cannot be submitted', async ({ page }) => {
  await page.goto(`/?lang=en#/contracts/c0000000-0000-7000-8000-0000000000a1`);
  await page.locator('[data-open-cert="2"]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-gross-to-date]')).toHaveText('4,000');
  await expect(dlg.locator('[data-gross-current]')).toHaveText('2,500');
  await expect(dlg.locator('[data-ded="RET"]')).toContainText('250');
  await expect(dlg.locator('[data-ded="ADV"]')).toContainText('500');
  await expect(dlg.locator('[data-net]')).toHaveText('1,800');
  /* Persian digits are read too */
  await dlg.getByRole('textbox', { name: 'Done to date A' }).fill('۱۰۰۱');
  await expect(dlg.locator('[data-cert-issue="over-quantity"]')).toBeVisible();
  await expect(dlg.locator('[data-submit-cert]')).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Done to date A' }).fill('400');
  /* F-11b: 400 is beyond what the site bills (375): submitting waits for the reason */
  await expect(dlg.locator('[data-submit-cert]')).toBeDisabled();
  await dlg.locator('[data-over-site-reason="A"]').fill('Measured with the client on site, minutes M-3');
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/contracts/certificates/cert-2'));
  const sub = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/contracts/certificates/cert-2/submit'));
  await dlg.locator('[data-submit-cert]').click();
  expect((await put).postDataJSON()).toMatchObject({ lines: [{ code: 'A', done: '400', reason: 'Measured with the client on site, minutes M-3' }], expectedVersion: 1 });
  await sub;
});

test('a submitted certificate: its preparer cannot approve it; someone else sends it back only with a note, or approves it', async ({ page }) => {
  const C = '**/v1/contracts/c0000000-0000-7000-8000-0000000000a1';
  const as = (mine: boolean) => page.route(C, async (r) => { const res = await r.fetch(); const j = await res.json(); j.certificates[1] = { ...j.certificates[1], state: 'submitted', version: 2, preparedByMe: mine }; await r.fulfill({ response: res, json: j }); });
  await as(true);
  await page.goto(`/?lang=en#/contracts/c0000000-0000-7000-8000-0000000000a1`);
  await page.locator('[data-open-cert="2"]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-not-yours]')).toBeVisible();
  await expect(dlg.locator('[data-approve-cert]')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.unroute(C); await as(false);
  await page.reload();
  await page.locator('[data-open-cert="2"]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-return-cert]')).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'Note (needed to send back)' }).fill('quantities to check');
  await expect(dlg.locator('[data-return-cert]')).toBeEnabled();
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/contracts/certificates/cert-2/decision'));
  await dlg.locator('[data-approve-cert]').click();
  expect((await req).postDataJSON()).toEqual({ approve: true, note: 'quantities to check', expectedVersion: 2 });
});

test('a new contract: the project gives its legal entity and currency', async ({ page }) => {
  await page.goto('/?lang=en#/contracts');
  await page.locator('[data-new-contract]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Code', exact: true }).fill('C-NEW');
  await dlg.getByRole('textbox', { name: 'Title', exact: true }).fill('Facade works');
  await dlg.getByRole('textbox', { name: 'Party code' }).fill('SUB-9');
  await dlg.getByRole('combobox', { name: 'Direction' }).selectOption('subcontract');
  await dlg.getByRole('textbox', { name: 'Contract amount (IRR)' }).fill('2,500,000');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/v1/contracts'));
  await dlg.getByRole('button', { name: 'Create' }).click();
  expect((await req).postDataJSON()).toMatchObject({ legalEntityId: 'le1', projectId: '0193aaaa-0000-7000-8000-000000000101', direction: 'subcontract', code: 'C-NEW', partyCode: 'SUB-9', currency: 'IRR', initialAmount: '2500000' });
});
