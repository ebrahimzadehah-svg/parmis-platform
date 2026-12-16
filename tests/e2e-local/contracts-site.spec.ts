import { expect, test } from '@playwright/test';

/* F-11b-0 (ADR-093): a contract line bills from the site. Line A (concrete, "measured quantity") is linked to the foundations
   measured base by base; the certificate's site column shows what the rule bills from approved days and quality acceptance
   (375 m³, 2 bases waiting for acceptance), and one tap takes it as the quantity done (tools/dev/web-mock.mjs). */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
const CA = 'c0000000-0000-7000-8000-0000000000a1';
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: ['contracts'] } }).catch(() => undefined); await request.post(`${MOCK}/v1/__e2e/con-reset`); });
test.afterEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: [] } }).catch(() => undefined); });

test('F-11b-0: the Site tab links line A to its work with a factor; a new factor is sent', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Site' }).click();
  const line = page.locator('[data-site-line="A"]');
  await expect(line).toContainText('measured quantity');
  await expect(line.locator('[data-link-work="A"]')).toHaveValue('wk-conc');
  await expect(line.locator('[data-link-factor="A"]')).toHaveValue('25');
  await expect(line).toContainText('hold point');
  await line.locator('[data-link-factor="A"]').fill('30');
  await page.locator('[data-save-links]').click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-last-links`)).json())).toMatchObject({ links: [{ itemCode: 'A', workItemId: 'wk-conc', factor: '30', componentIds: null }], expectedVersion: 4 });
  /* unlinking leaves the line typed by hand */
  await line.locator('[data-link-work="A"]').selectOption('');
  await page.locator('[data-save-links]').click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-last-links`)).json()).links).toEqual([]);
});

test('F-11b-0: the certificate shows the site column with the places waiting for acceptance; one tap takes it as done', async ({ page }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.locator('[data-next]').click();
  await expect(page.locator('[data-site-col]')).toBeVisible();
  const cell = page.locator('[data-site-qty="A"]');
  await expect(cell).toContainText('375');
  await expect(cell).toContainText('2 waiting for acceptance');
  const done = page.getByLabel('Done to date A');
  await expect(done).toHaveValue('400');
  await cell.locator('[data-use-site="A"]').click();
  await expect(done).toHaveValue('375');
});

test('F-11b: an approved certificate shows its site column frozen at submission (150), never the live one (375)', async ({ page }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.locator('[data-cert="1"]').getByRole('button', { name: 'Open' }).click();
  await expect(page.locator('[data-site-frozen]')).toBeVisible();
  await expect(page.locator('[data-site-qty="A"]')).toContainText('150');
  await expect(page.locator('[data-site-qty="A"]')).not.toContainText('375');
  await expect(page.locator('[data-use-site="A"]')).toHaveCount(0);
});

test('F-11b: a subcontract certificate compares the claim with the site: proposal 375 for a claim of 400; beyond the site needs a reason', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-direction`, { data: { direction: 'subcontract' } });
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.locator('[data-next]').click();
  await expect(page.locator('[data-claim-col]')).toBeVisible();
  /* certificate 2 is at 400 done, the site bills 375: a reason is asked and saving waits for it */
  await expect(page.locator('[data-over-site-reason="A"]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.locator('[data-claim="A"]').fill('400');
  await expect(page.locator('[data-claim-proposal="A"]')).toContainText('Proposed 375');
  await expect(page.locator('[data-claim-proposal="A"]')).toContainText('25 more');
  await page.locator('[data-use-proposal="A"]').click();
  await expect(page.getByLabel('Done to date A')).toHaveValue('375');
  await expect(page.locator('[data-over-site-reason="A"]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
  /* certifying 390 again needs the reason */
  await page.getByLabel('Done to date A').fill('390');
  await expect(page.getByRole('button', { name: 'Save' })).toBeDisabled();
  await page.locator('[data-over-site-reason="A"]').fill('Measured jointly with the subcontractor, minutes M-7');
  await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
});

test('F-11b: the client\'s figure on an approved certificate: a cut needs its reason and the reference; it opens a dispute that is then settled', async ({ page, request }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.locator('[data-cert="1"]').getByRole('button', { name: 'Open' }).click();
  await page.locator('[data-client-figure]').click();
  const save = page.getByRole('button', { name: "Record the client's figure" });
  await expect(save).toBeDisabled();
  await page.locator('[data-client-val="A"]').fill('140');
  await page.getByLabel("Client's letter or reference").fill('EMP-L-17');
  await expect(save).toBeDisabled();
  await page.locator('[data-client-reason="A"]').fill('Joint survey: 140 m3');
  /* above our claim is refused on the page */
  await page.locator('[data-client-val="A"]').fill('160');
  await expect(page.locator('[data-client-above]')).toBeVisible();
  await expect(save).toBeDisabled();
  await page.locator('[data-client-val="A"]').fill('140');
  await save.click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-client`)).json())).toMatchObject({ ref: 'EMP-L-17', lines: [{ code: 'A', certified: '140', reason: 'Joint survey: 140 m3' }], expectedVersion: 3 });
  /* R-6: the correction is a credit note in finance, shown on the certificate */
  await expect(page.locator('[data-cert-invoice="SC-2"]')).toHaveText('Invoice SC-2');
  const d = page.locator('[data-dispute="A"]');
  await expect(d).toContainText('100');
  await expect(d.locator('[data-dispute-state]')).toHaveAttribute('data-dispute-state', 'open');
  await d.locator('[data-dispute-withdraw="A"]').click();
  await page.getByLabel('How it was settled').fill('Accepted the joint survey');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect(d.locator('[data-dispute-state]')).toHaveAttribute('data-dispute-state', 'withdrawn');
});

test('F-11b: the Site tab shows the four numbers; billing ahead of the work is a red warning and a contract liability', async ({ page }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Site' }).click();
  const r = page.locator('[data-recon]');
  await expect(r.locator('[data-recon-line="A"] [data-a]')).toHaveText('3,600');
  /* audit RC-01: line B (not linked) sits in its own row with C and D only, outside the position */
  await expect(r.locator('[data-recon-line="B"]')).toHaveCount(0);
  await expect(r.locator('[data-recon-unlinked]')).toContainText('450');
  await expect(r.locator('[data-recon-total]')).toContainText('4,000');
  await expect(r.locator('[data-over-billed]')).toContainText('400');
  await expect(r.locator('[data-liability]')).toContainText('400');
  /* audit RC-04: the certificate with the client is shown in flight */
  await expect(r.locator('[data-recon-pending]')).toContainText('Certificate 6 is with the client: 1,200');
  await expect(r.locator('[data-asset]')).toHaveCount(0);
  await expect(r.locator('[data-recon-partial]')).toBeVisible();
  /* §7.4: the retention the client keeps is shown as a contract asset beside the position */
  await expect(r.locator('[data-retention]')).toContainText('150');
  await expect(r.locator('[data-asset-total]')).toContainText('150');
});

test('§7.4: the project\'s cost at completion above the client contracts\' revenue is a red expected-loss warning; a currency without a rate is said', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-reset`);
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await expect(page.locator('[data-ceiling]')).toBeVisible();
  await expect(page.locator('[data-expected-loss]')).toHaveCount(0);
  await request.post(`${MOCK}/v1/__e2e/con-loss`, { data: { state: 'ok', currency: 'IRR', eac: '11000', revenue: '10000', loss: '1000', dataDate: '2026-07-31' } });
  await page.reload();
  await expect(page.locator('[data-expected-loss]')).toContainText('1,000');
  await expect(page.locator('[data-expected-loss]')).toContainText('11,000');
  await request.post(`${MOCK}/v1/__e2e/con-loss`, { data: { state: 'ok', currency: 'IRR', eac: '9000', revenue: '10000', loss: '0', dataDate: '2026-07-31' } });
  await page.reload();
  await expect(page.locator('[data-ceiling]')).toBeVisible();
  await expect(page.locator('[data-expected-loss]')).toHaveCount(0);
  await request.post(`${MOCK}/v1/__e2e/con-loss`, { data: { state: 'no-rate', currency: 'USD' } });
  await page.reload();
  await expect(page.locator('[data-loss-no-rate]')).toContainText('USD');
  await request.post(`${MOCK}/v1/__e2e/con-reset`);
});

test('F-11b: the output method books the period\'s position; once booked, the method is fixed', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-reset`);
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Site' }).click();
  const bar = page.locator('[data-position-bar]');
  await expect(bar.locator('[data-book-position]')).toHaveCount(0);
  await bar.getByRole('radio', { name: 'by work done (output method)' }).click();
  await expect(bar.locator('[data-book-position]')).toBeVisible();
  await bar.locator('[data-book-position]').click();
  await page.locator('[data-position-end]').fill('2026-07-31');
  await page.getByRole('dialog').getByRole('button', { name: 'Book the period\'s position' }).click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-last-position`)).json())).toEqual({ periodEnd: '2026-07-31' });
  await expect(bar.locator('[data-position-last]')).toContainText('2026');
  await expect(bar.locator('[data-revenue-method-fixed]')).toContainText('output method');
  await expect(bar.locator('[data-revenue-method]')).toHaveCount(0);
});

/* R-6: an approved certificate is an invoice in finance (its own voucher, no second one): the certificate shows it with
   what is still open and opens finance's invoices, where it is marked "from a contract" and has no credit-note button
   (it is corrected in the contract); the client's correction shows its credit note */
test('R-6: an approved certificate shows its finance invoice; in finance it is marked from a contract, with no credit note by hand', async ({ page }) => {
  await page.goto(`/?lang=en#/contracts/${CA}`);
  const inv = page.locator('[data-cert-invoice="S-7"]');
  await expect(inv).toHaveText('Invoice S-7');
  await expect(inv).toHaveAttribute('title', /1,080/);
  await expect(page.locator('[data-cert-invoice^="SC-"]')).toHaveCount(0);
  await inv.click();
  await expect(page).toHaveURL(/#\/finance\?le=le1&v=invoices/);
  const row = page.locator('[data-invoice-row="C-A/1"]');
  await expect(row.locator('[data-linked-source]')).toHaveText('from a contract');
  await expect(row.locator('[data-credit]')).toHaveCount(0);
  await expect(page.locator('[data-invoice-row="IPC-3"] [data-credit]')).toBeVisible();
});

/* R-3, C-07: the advance installments on the Deductions tab: paid to date, recovered (the 300 of certificate 1) and
   outstanding; an installment planned by someone else is invoiced in finance, one planned by me is not; a new one is
   planned with its amount, due date and condition, and a planned one removed */
test('R-3: advances: paid, recovered and outstanding; another\'s installment invoiced, mine not; one planned and one removed', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: true, paid: '500', list: [
    { id: 'adv-1', number: 1, amount: '1000', dueDate: '2026-05-10', condition: 'On mobilisation', state: 'invoiced', invoice: { id: 'inv-a1', label: 'S-8', open: '500' }, plannedByMe: false },
    { id: 'adv-2', number: 2, amount: '1000', dueDate: '2026-08-01', condition: null, state: 'planned', invoice: null, plannedByMe: false },
    { id: 'adv-3', number: 3, amount: '200', dueDate: '2026-09-01', condition: null, state: 'planned', invoice: null, plannedByMe: true }] } });
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Deductions' }).click();
  const p = page.locator('[data-advances]');
  await expect(p.locator('[data-adv-paid]')).toHaveText('500');
  await expect(p.locator('[data-adv-recovered]')).toHaveText('300');
  await expect(p.locator('[data-adv-outstanding]')).toHaveText('200');
  await expect(p.locator('[data-adv-invoice="S-8"]')).toHaveAttribute('title', /500/);
  await expect(p.locator('[data-adv-issue="3"]')).toHaveCount(0);
  /* an invoiced installment is never removed */
  await expect(p.locator('[data-adv-remove="1"]')).toHaveCount(0);
  await expect(p.locator('[data-advance="3"] [data-adv-not-yours]')).toBeVisible();
  await p.locator('[data-adv-issue="2"]').click();
  await expect(p.locator('[data-adv-invoice="S-9"]')).toBeVisible();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-adv`)).json()).issued).toBe('adv-2');
  await p.locator('[data-adv-remove="3"]').click();
  await expect(p.locator('[data-advance="3"]')).toHaveCount(0);
  await p.locator('[data-add-advance]').click();
  await page.getByLabel('Amount (IRR)').fill('250');
  await page.getByLabel('Condition').fill('Second mobilisation');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-adv`)).json()).added).toMatchObject({ amount: '250', condition: 'Second mobilisation' });
  await expect(p.locator('[data-advance="3"]')).toContainText('250');
});

/* R-3: the advance guarantee: each installment names its guarantee (or none); the advice against the outstanding: reduce
   to it, release once recovered, what is short, an expiring guarantee; the choice lists only the party's active advance
   guarantees and is sent, or taken away */
test('R-3 guarantee: named per installment; reduce, release, short and expiring advice; chosen among the party\'s advance guarantees', async ({ page, request }) => {
  const G1 = { id: 'g-1', number: 'BG-ADV-1', issuer: 'Bank Melli', current: '300', expiresOn: '2027-12-31', state: 'active' };
  const G2 = { id: 'g-2', number: 'BG-ADV-2', issuer: null, current: '50', expiresOn: '2027-01-05', state: 'active' };
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: true, paid: '200', candidates: [G1, G2], advice: { cover: '300', reduceTo: '100', releasable: false, short: null, expiring: false },
    list: [{ id: 'adv-1', number: 1, amount: '300', dueDate: '2026-06-01', condition: null, state: 'invoiced', invoice: null, plannedByMe: false, guarantee: G1 },
      { id: 'adv-2', number: 2, amount: '50', dueDate: '2026-09-01', condition: null, state: 'planned', invoice: null, plannedByMe: false, guarantee: null }] } });
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Deductions' }).click();
  const p = page.locator('[data-advances]');
  await expect(p.locator('[data-advance="1"] [data-adv-guarantee]')).toHaveText('Guarantee BG-ADV-1 · 300 IRR · until 31 Dec 2027');
  await expect(p.locator('[data-advance="1"] [data-adv-guarantee]')).toHaveAttribute('href', '#/finance?le=le1&v=guarantees');
  await expect(p.locator('[data-advance="2"] [data-adv-no-guarantee]')).toBeVisible();
  await expect(p.locator('[data-adv-reduce]')).toHaveAttribute('data-adv-reduce', '100');
  await expect(p.locator('[data-adv-reduce]')).toContainText('reduce the guarantee to the advance outstanding, 100 IRR');
  await expect(p.locator('[data-adv-releasable]')).toHaveCount(0);
  await expect(p.locator('[data-adv-short]')).toHaveCount(0);
  /* choose the second guarantee for installment 2: only the party's advance guarantees; unchanged cannot be saved */
  await p.locator('[data-adv-pick-guarantee="2"]').click();
  const save = page.getByRole('dialog').getByRole('button', { name: 'Save' });
  await expect(save).toBeDisabled();
  const sel = page.locator('[data-adv-guarantee-select] select');
  expect(await sel.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).toEqual(['', 'g-1', 'g-2']);
  await sel.selectOption('g-2');
  await save.click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-adv`)).json()).guarantee).toEqual({ id: 'adv-2', guaranteeId: 'g-2' });
  await expect(p.locator('[data-advance="2"] [data-adv-guarantee]')).toContainText('BG-ADV-2');
  /* taken away from installment 1 */
  await p.locator('[data-adv-pick-guarantee="1"]').click();
  await page.locator('[data-adv-guarantee-select] select').selectOption('');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-adv`)).json()).guarantee).toEqual({ id: 'adv-1', guaranteeId: null });
  /* the other advices */
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: false, paid: '300', advice: { cover: '50', reduceTo: null, releasable: false, short: '250', expiring: true }, list: [] } });
  await page.reload();
  await page.getByRole('radio', { name: 'Deductions' }).click();
  await expect(p.locator('[data-adv-short]')).toHaveAttribute('data-adv-short', '250');
  await expect(p.locator('[data-adv-expiring]')).toBeVisible();
  await expect(p.locator('[data-adv-reduce]')).toHaveCount(0);
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: false, paid: '300', advice: { cover: '300', reduceTo: null, releasable: true, short: null, expiring: false }, list: [{ id: 'adv-1', number: 1, amount: '300', dueDate: '2026-06-01', condition: null, state: 'invoiced', invoice: null, plannedByMe: false, guarantee: G1 }] } });
  await page.reload();
  await page.getByRole('radio', { name: 'Deductions' }).click();
  await expect(p.locator('[data-adv-releasable]')).toBeVisible();
  await expect(p.locator('[data-adv-expiring]')).toHaveCount(0);
  await expect(p.locator('[data-adv-pick-guarantee="1"]')).toHaveCount(0);
});

/* C-08: the deposits held (150 retention, 75 insurance) with what is released and still held; a release asked with its
   condition and evidence, never above what is held; another's request approved (booked and invoiced in finance), one
   refused only with its reason; my own request not approved by me */
test('C-08: deposits: held, released and still held; a release asked, another\'s approved or refused with a reason, mine not by me', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: true, paid: null, list: [] } });
  await request.post(`${MOCK}/v1/__e2e/con-rel`, { data: [
    { id: 'rel-1', number: 1, kind: 'retention', amount: '50', date: '2026-08-01', condition: 'provisional-acceptance', evidence: 'Minutes PV-12', state: 'requested', note: null, invoice: null, requestedByMe: false },
    { id: 'rel-2', number: 2, kind: 'insurance', amount: '25', date: '2026-08-02', condition: 'clearance', evidence: 'SSO letter 4411', state: 'requested', note: null, invoice: null, requestedByMe: false }] });
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Deductions' }).click();
  const p = page.locator('[data-deposits]');
  await expect(p.locator('[data-held="retention"]')).toHaveText('150');
  await expect(p.locator('[data-left="retention"]')).toHaveText('150');
  await p.locator('[data-release-approve="1"]').click();
  await expect(p.locator('[data-release="1"] [data-release-state]')).toHaveAttribute('data-release-state', 'approved');
  await expect(p.locator('[data-release-invoice="S-10"]')).toBeVisible();
  await expect(p.locator('[data-released="retention"]')).toHaveText('50');
  await expect(p.locator('[data-left="retention"]')).toHaveText('100');
  /* refused only with a reason */
  await p.locator('[data-release-refuse="2"]').click();
  const refuse = page.getByRole('dialog').getByRole('button', { name: 'Refuse' });
  await expect(refuse).toBeDisabled();
  await page.getByLabel('Why is it refused?').fill('The clearance letter is for another contract');
  await refuse.click();
  await expect(p.locator('[data-release="2"] [data-release-state]')).toHaveAttribute('data-release-state', 'rejected');
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-rel`)).json()).decided).toMatchObject({ id: 'rel-2', approve: false, note: 'The clearance letter is for another contract' });
  await expect(p.locator('[data-left="insurance"]')).toHaveText('75');
  /* a new request: above what is still held is refused on the page; within it, sent with condition and evidence */
  await p.locator('[data-ask-release="retention"]').click();
  const send = page.getByRole('button', { name: 'Send the request' });
  await page.getByLabel('Amount (IRR)').fill('101');
  await page.getByLabel('Evidence (minutes, clearance letter)').fill('Final acceptance minutes PV-30');
  await expect(page.getByText('More than is still held')).toBeVisible();
  await expect(send).toBeDisabled();
  await page.getByLabel('Amount (IRR)').fill('100');
  await page.getByLabel('Condition').selectOption('final-acceptance');
  await send.click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-rel`)).json()).asked).toMatchObject({ kind: 'retention', amount: '100', condition: 'final-acceptance', evidence: 'Final acceptance minutes PV-30' });
  await expect(p.locator('[data-release="3"] [data-release-not-yours]')).toBeVisible();
  await expect(p.locator('[data-release-approve="3"]')).toHaveCount(0);
});

/* C-08 «روش»: how a deposit leaves. With the client only release or forfeit; with a subcontractor also offset against
   their debt (its debt named), and the insurance deposit paid to social security while no clearance is approved. Only a
   release is invoiced; the others are booked with no invoice */
test('C-08 methods: offered by direction, kind and clearance; offset names the debt; only a release is invoiced', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: true, paid: null, list: [] } });
  const opts = async () => page.locator('[data-release-method-select] select option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value));
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await page.getByRole('radio', { name: 'Deductions' }).click();
  const p = page.locator('[data-deposits]');
  await p.locator('[data-ask-release="insurance"]').click();
  expect(await opts()).toEqual(['release', 'forfeit']);
  await page.keyboard.press('Escape');
  /* a subcontractor: retention may be offset, not paid to social security; insurance may be */
  await request.post(`${MOCK}/v1/__e2e/con-direction`, { data: { direction: 'subcontract' } });
  await request.post(`${MOCK}/v1/__e2e/con-rel`, { data: [
    { id: 'rel-1', number: 1, kind: 'retention', method: 'offset', amount: '40', date: '2026-08-01', condition: 'other', evidence: 'Back-charge S-55', state: 'requested', note: null, invoice: null, requestedByMe: false }] });
  await page.reload();
  await page.getByRole('radio', { name: 'Deductions' }).click();
  await expect(p.locator('[data-release="1"] [data-release-method]')).toHaveText('Offset against the subcontractor’s debt');
  await p.locator('[data-release-approve="1"]').click();
  await expect(page.getByText('Approved and booked in finance')).toBeVisible();
  await expect(p.locator('[data-release="1"] [data-release-state]')).toHaveAttribute('data-release-state', 'approved');
  await expect(p.locator('[data-release="1"] [data-release-invoice]')).toHaveCount(0);
  await expect(p.locator('[data-left="retention"]')).toHaveText('110');
  await p.locator('[data-ask-release="retention"]').click();
  expect(await opts()).toEqual(['release', 'offset', 'forfeit']);
  await page.locator('[data-release-method-select] select').selectOption('offset');
  await expect(page.locator('[data-release-method-hint="offset"]')).toBeVisible();
  await page.getByLabel('Amount (IRR)').fill('60');
  await page.getByLabel('The subcontractor’s debt offset (voucher or invoice number)').fill('Back-charge S-56');
  await page.getByRole('button', { name: 'Send the request' }).click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-rel`)).json()).asked).toMatchObject({ kind: 'retention', method: 'offset', amount: '60', evidence: 'Back-charge S-56' });
  await p.locator('[data-ask-release="insurance"]').click();
  expect(await opts()).toEqual(['release', 'offset', 'forfeit', 'ssa']);
  await page.keyboard.press('Escape');
  /* a clearance approved: the insurance deposit goes back to the subcontractor, no longer to social security */
  await request.post(`${MOCK}/v1/__e2e/con-clr`, { data: { final: false, overdue: false, list: [
    { id: 'clr-1', number: 1, date: '2026-11-01', letterRef: 'SSO-1405-778', branch: null, note: null, state: 'approved', decisionNote: null, recordedByMe: false }] } });
  await page.reload();
  await page.getByRole('radio', { name: 'Deductions' }).click();
  await p.locator('[data-ask-release="insurance"]').click();
  expect(await opts()).toEqual(['release', 'offset', 'forfeit']);
});

/* C-09: a subcontract's final installment is held until its clearance: the certificate says so; a clearance recorded by
   someone else is approved here (mine is not), a refusal needs its reason; once approved the hold goes; a year after the
   end with none, a red reminder; the draft certificate is marked as the final installment */
test('C-09: final installment held until the clearance; another\'s clearance approved, mine not; a year late is red; a draft marked final', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-direction`, { data: { direction: 'subcontract' } });
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: true, paid: null, list: [] } });
  await request.post(`${MOCK}/v1/__e2e/con-clr`, { data: { final: true, overdue: true, list: [
    { id: 'clr-1', number: 1, date: '2026-11-01', letterRef: 'SSO-1405-778', branch: 'Branch 12', note: null, state: 'recorded', decisionNote: null, recordedByMe: false },
    { id: 'clr-2', number: 2, date: '2026-11-02', letterRef: 'SSO-1405-779', branch: null, note: null, state: 'recorded', decisionNote: null, recordedByMe: true }] } });
  await page.goto(`/?lang=en#/contracts/${CA}`);
  await expect(page.locator('[data-cert="1"] [data-cert-held]')).toContainText('Held until clearance');
  const p = page.locator('[data-clearances]');
  await expect(p.locator('[data-cleared]')).toHaveAttribute('data-cleared', 'no');
  await expect(p.locator('[data-clearance-overdue]')).toBeVisible();
  await expect(p.locator('[data-clearance-approve="2"]')).toHaveCount(0);
  await expect(p.locator('[data-clearance="2"] [data-clearance-not-yours]')).toBeVisible();
  /* a refusal needs its reason */
  await p.locator('[data-clearance-refuse="1"]').click();
  const refuse = page.getByRole('dialog').getByRole('button', { name: 'Refuse' });
  await expect(refuse).toBeDisabled();
  await page.keyboard.press('Escape');
  await p.locator('[data-clearance-approve="1"]').click();
  await expect(p.locator('[data-clearance="1"] [data-clearance-state]')).toHaveAttribute('data-clearance-state', 'approved');
  await expect(p.locator('[data-cleared]')).toHaveAttribute('data-cleared', 'yes');
  await expect(p.locator('[data-clearance-overdue]')).toHaveCount(0);
  await expect(page.locator('[data-cert="1"] [data-cert-held]')).toHaveCount(0);
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-clr`)).json()).decided).toMatchObject({ id: 'clr-1', approve: true });
  /* record a new one */
  await p.locator('[data-add-clearance]').click();
  await page.getByLabel('Letter number').fill('SSO-1405-900');
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-clr`)).json()).recorded).toMatchObject({ letterRef: 'SSO-1405-900' });
  /* the draft certificate is marked as the final installment */
  await page.locator('[data-cert="2"]').getByRole('button', { name: 'Open' }).click();
  await page.locator('[data-final-installment]').check();
  /* beyond the site (400 for 375) needs its reason before saving (F-11b) */
  await page.locator('[data-over-site-reason="A"]').fill('Measured jointly with the subcontractor, minutes M-7');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-clr`)).json()).certPut).toMatchObject({ finalInstallment: true });
});

/* C-09 one letter, several contracts: a clearance of another contract that covers this one shows here and lifts the hold
   once approved; a new letter may also cover the subcontractor's other contracts (only those offered), sent with them */
test('C-09 scope: covered by another contract\'s letter; a new letter also covers the subcontractor\'s other contracts', async ({ page, request }) => {
  await request.post(`${MOCK}/v1/__e2e/con-direction`, { data: { direction: 'subcontract' } });
  await request.post(`${MOCK}/v1/__e2e/con-adv`, { data: { manage: true, paid: null, list: [] } });
  await request.post(`${MOCK}/v1/__e2e/con-clr`, { data: { final: true, list: [], covering: [{ id: 'clr-9', number: 1, date: '2026-11-25', letterRef: 'SSO-1405-778', state: 'recorded', contractId: 'c-2', contractCode: 'S-CLR' }],
    others: [{ id: 'c-3', code: 'S-CLR2', title: 'Piping' }, { id: 'c-4', code: 'S-CLR3', title: 'Painting' }] } });
  await page.goto(`/?lang=en#/contracts/${CA}`);
  const p = page.locator('[data-clearances]');
  await expect(p.locator('[data-clearance-covering="S-CLR"]')).toContainText('Letter SSO-1405-778 of contract S-CLR also covers this contract');
  await expect(p.locator('[data-clearance-covering="S-CLR"] a')).toHaveAttribute('href', '#/contracts/c-2');
  await expect(p.locator('[data-cleared]')).toHaveAttribute('data-cleared', 'no');
  /* a new letter for this contract and one other of the same subcontractor */
  await p.locator('[data-add-clearance]').click();
  await expect(page.locator('[data-clearance-scope-option]')).toHaveCount(2);
  await page.getByLabel('Letter number').fill('SSO-1405-901');
  await page.locator('[data-clearance-scope-option="S-CLR3"]').check();
  await page.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => (await (await request.get(`${MOCK}/v1/__mock/con-clr`)).json()).recorded).toMatchObject({ letterRef: 'SSO-1405-901', alsoCovers: ['c-4'] });
  await expect(p.locator('[data-clearance="1"] [data-clearance-also]')).toHaveText('This letter also covers S-CLR3');
  /* the covering letter approved: this contract is cleared */
  await request.post(`${MOCK}/v1/__e2e/con-clr`, { data: { final: true, list: [], covering: [{ id: 'clr-9', number: 1, date: '2026-11-25', letterRef: 'SSO-1405-778', state: 'approved', contractId: 'c-2', contractCode: 'S-CLR' }] } });
  await page.reload();
  await expect(p.locator('[data-cleared]')).toHaveAttribute('data-cleared', 'yes');
  await expect(p.locator('[data-clearance="1"]')).toHaveCount(0);
  await expect(p.getByText('No clearance yet.')).toHaveCount(0);
});

/* C-09: in finance, a held invoice says so (a final installment until its clearance) */
test('C-09: finance marks an invoice held by its contract', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=invoices');
  await page.getByRole('radio', { name: 'Purchase' }).click();
  const row = page.locator('[data-invoice-row="S-CLR/3"]');
  await expect(row.locator('[data-invoice-held]')).toHaveAttribute('data-invoice-held', 'clearance');
  await expect(row.locator('[data-invoice-held]')).toContainText('Held');
});

/* ---------- F-11a: contracts and progress certificates (moved here from contracts.spec.ts: DEF-214, both files share the
   mock's one contract, so they run in one worker, one test after another; scenario A of the research: a contract of 10,000
   with the client, certificate 1 approved at 1,500, certificate 2 a draft) ---------- */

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
