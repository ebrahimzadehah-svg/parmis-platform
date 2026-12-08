import { expect, test } from '@playwright/test';

/* F-9 treasury (SEPIDAR_PARITY_MATRIX TR-…). */

test('TR-05 and TR-12: a cheque carries its Sayad ID; a cheque in hand is replaced by a new one, and both stay linked', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await expect(page.locator('[data-cheque-row="CH-80"] [data-sayad]')).toContainText('1234567890123456');
  await expect(page.locator('[data-cheque-row="CH-81"] [data-replaced-by]')).toContainText('CH-95');
  await expect(page.locator('[data-cheque-row="CH-95"] [data-replaces]')).toContainText('CH-81');
  await expect(page.locator('[data-cheque-row="CH-81"] [data-cheque-state="replaced"]')).toBeVisible();
  /* replace CH-80: a bad Sayad ID cannot be sent; a good one goes with the new number, date and amount */
  await page.locator('[data-cheque-row="CH-80"] [data-step="replace"]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'New cheque number' }).fill('CH-99');
  await dialog.getByRole('textbox', { name: 'Sayad ID' }).fill('12345');
  await expect(dialog.getByRole('button', { name: 'Replace' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Sayad ID' }).fill('۱۲۳۴ ۵۶۷۸ ۹۰۱۲ ۳۴۵۷');
  await dialog.getByRole('textbox', { name: 'Amount' }).fill('2600000');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/cheques/00000000-0000-7000-8000-0000000000q2/replace'));
  await dialog.getByRole('button', { name: 'Replace' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ number: 'CH-99', sayadId: '1234567890123457', amount: '2600000', dueDate: '2026-06-01', expectedVersion: 1 });
});

test('TR-02: cheque books show their leaves used, spoiled and free; a spoiled leaf is recorded with its reason', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=cheques');
  await page.getByRole('radio', { name: 'Issued' }).click();
  const book = page.locator('[data-cheque-books] [data-book="1001"]');
  await expect(book).toContainText('B/1001 – 1025');
  await expect(book.locator('[data-free]')).toHaveText('22');
  await expect(book).toContainText('1004');
  await book.getByRole('button', { name: 'Spoiled leaf' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Cheque no.' })).toHaveValue('1004');
  await dialog.getByRole('textbox', { name: 'Reason' }).fill('Torn');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/cheque-books/00000000-0000-7000-8000-0000000000k1/spoil'));
  await dialog.getByRole('button', { name: 'Spoiled leaf' }).click();
  expect((await sent).postDataJSON()).toMatchObject({ number: '1004', reason: 'Torn' });
});

test('TR-23 and TR-24: guarantees given and received apart from cash cheques; one about to expire is flagged; extend, reduce and forfeit send what they should', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=guarantees');
  await expect(page.locator('[data-guarantees-expiring]')).toContainText('1 guarantee(s) expire within 30 days');
  const bg = page.locator('[data-guarantee="BG-4471"]');
  await expect(bg).toContainText('Bank guarantee');
  await expect(bg).toContainText('Performance');
  await expect(bg).toContainText('of 800,000,000');
  await expect(bg).toContainText('collateral 80,000,000');
  await expect(bg.locator('[data-expiry]')).toHaveClass(/text-warning/);
  await bg.getByRole('button', { name: 'BG-4471' }).click();
  await expect(page.locator('[data-guarantee-history]')).toContainText('Reduced');
  /* extension: only a later date can be sent */
  await bg.locator('[data-gstep="extend"]').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('New expiry').fill('2026-12-10');
  await expect(dialog.getByRole('button', { name: 'Extend' })).toBeDisabled();
  await dialog.getByLabel('New expiry').fill('2027-06-20');
  const ext = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/guarantees/00000000-0000-7000-8000-0000000000g1/step'));
  await dialog.getByRole('button', { name: 'Extend' }).click();
  expect((await ext).postDataJSON()).toMatchObject({ step: 'extend', expiresOn: '2027-06-20', amount: null, expectedVersion: 2 });
  /* forfeiture: at most the current amount, booked to an expense account */
  await bg.locator('[data-gstep="forfeit"]').click();
  await expect(dialog.getByRole('textbox', { name: 'Amount paid or collected' })).toHaveValue('600000000');
  await dialog.getByRole('textbox', { name: 'Amount paid or collected' }).fill('700000000');
  await expect(dialog.getByRole('button', { name: 'Forfeit' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Amount paid or collected' }).fill('250000000');
  const ff = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/step'));
  await dialog.getByRole('button', { name: 'Forfeit' }).click();
  expect((await ff).postDataJSON()).toMatchObject({ step: 'forfeit', amount: '250000000', resultAccount: '511110' });
  /* received: a guarantee cheque, kept apart */
  await page.getByRole('radio', { name: 'Received' }).click();
  await expect(page.locator('[data-guarantee="GC-12"]')).toContainText('Guarantee cheque');
});

test('TR-03: a card receipt goes on a terminal; a settlement takes the picked receipts, the fee from the terminal rate (or the bank figure) and the net', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=treasury');
  await expect(page.locator('[data-pos-txn="POS1"]')).toContainText('Awaiting settlement');
  /* a card receipt is sent with the terminal and the terminal's bank */
  await page.locator('[data-new-receipt]').click();
  let dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox', { name: 'Method' }).selectOption('card');
  await expect(dialog.getByRole('combobox', { name: 'Card terminal' })).toBeVisible();
  await dialog.getByRole('textbox', { name: 'Account credited' }).fill('111201');
  await dialog.getByRole('textbox', { name: 'Amount' }).fill('750000');
  const rec = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/treasury/txns'));
  await dialog.getByRole('button', { name: 'Record' }).click();
  expect((await rec).postDataJSON()).toMatchObject({ kind: 'receipt', method: 'card', posTerminalId: '00000000-0000-7000-8000-0000000000p1', treasuryId: '00000000-0000-7000-8000-0000000000b1', amount: '750000' });

  await page.goto('/?lang=en#/finance?le=le1&v=pos');
  const term = page.locator('[data-pos="POS1"]');
  /* F-9f: the count and total come from the server (three open, two listed) */
  await expect(term.locator('[data-pos-open="3"]')).toContainText('3 receipts · 3,500,000');
  await expect(term.locator('[data-pos-showing]')).toHaveText('showing 2 of 3 open receipts');
  await expect(term.locator('[data-pos-settlement]').first().locator('[data-net]')).toHaveText('7,960,000');
  await term.locator('[data-pos-settle]').click();
  dialog = page.getByRole('dialog');
  const totals = dialog.locator('[data-settle-totals]');
  /* both picked: 0.5% of 3,000,000 = 15,000 */
  await expect(totals.locator('[data-fee]')).toHaveText('15,000');
  await expect(totals.locator('[data-net]')).toHaveText('2,985,000');
  /* only the first: 5,000 fee */
  await dialog.getByRole('checkbox', { name: 'TR-502' }).uncheck();
  await expect(totals.locator('[data-gross]')).toHaveText('1,000,000');
  await expect(totals.locator('[data-net]')).toHaveText('995,000');
  /* the bank's own fee figure wins */
  await dialog.getByRole('textbox', { name: 'Fee' }).fill('6000');
  await expect(totals.locator('[data-net]')).toHaveText('994,000');
  await dialog.getByRole('textbox', { name: 'Settlement reference' }).fill('SH-91');
  const st = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/pos-terminals/00000000-0000-7000-8000-0000000000p1/settle'));
  await dialog.getByRole('button', { name: 'Settle' }).click();
  expect((await st).postDataJSON()).toMatchObject({ receiptIds: ['00000000-0000-7000-8000-0000000000r1'], fee: '6000', reference: 'SH-91' });
});

test('TR-17: a party that both buys and sells is netted; many sales invoices against a purchase invoice, never more than either side', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=netting');
  await page.getByRole('combobox', { name: 'Party' }).selectOption('C-010');
  const n = page.locator('[data-netting]');
  await expect(n.locator('[data-receivable-open]')).toHaveText('9,000,000');
  await expect(n.locator('[data-payable-open]')).toHaveText('5,000,000');
  await expect(n.locator('[data-nettable]')).toHaveText('5,000,000');
  await expect(n.getByRole('textbox', { name: 'Amount netted' })).toHaveValue('5000000');
  /* more than we owe the party cannot be sent */
  await n.getByRole('textbox', { name: 'Amount netted' }).fill('5000001');
  await expect(n.locator('[data-netting-submit]')).toBeDisabled();
  await n.getByRole('textbox', { name: 'Amount netted' }).fill('5000000');
  /* fill the sales side oldest due first: 4,000,000 then 1,000,000; the purchase side by hand */
  await n.locator('[data-netting-side="sales"] [data-fill-side]').click();
  await expect(n.locator('[data-netting-side="sales"] [data-side-sum]')).toHaveText('Total: 5,000,000');
  await n.getByRole('textbox', { name: 'Settled by this netting 12' }).fill('5000001');
  await expect(n.locator('[data-netting-submit]')).toBeDisabled();
  await n.getByRole('textbox', { name: 'Settled by this netting 12' }).fill('5000000');
  const sent = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/netting'));
  await n.locator('[data-netting-submit]').click();
  expect((await sent).postDataJSON()).toMatchObject({ partyCode: 'C-010', amount: '5000000', receivableAccount: '111201', payableAccount: '211001',
    sales: [{ invoiceId: '00000000-0000-7000-8000-0000000000s1', amount: '4000000' }, { invoiceId: '00000000-0000-7000-8000-0000000000s2', amount: '1000000' }],
    purchases: [{ invoiceId: '00000000-0000-7000-8000-0000000000u1', amount: '5000000' }] });
  await expect(n.locator('[data-netting-history]')).toContainText('2 invoices');
});

test('TR-22 and TR-25: a loan with its schedule; the add dialog previews the bank formula; an instalment is paid with a late penalty; an early settlement pays the principal left', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=loans');
  const loan = page.locator('[data-loan="L-77"]');
  await expect(loan.locator('[data-left]')).toHaveText('845,490');
  await expect(loan.locator('[data-overdue="1"]')).toContainText('1 overdue');
  await expect(loan.locator('[data-next-total]')).toHaveText('91,680');
  await loan.getByRole('button', { name: 'L-77' }).click();
  await expect(page.locator('[data-schedule] [data-inst="2"]')).toContainText('+2,000');
  await expect(page.locator('[data-schedule] [data-inst]')).toHaveCount(5);
  /* pay the third instalment: the schedule's interest, plus a late penalty */
  await loan.locator('[data-loan-pay]').click();
  let dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('textbox', { name: 'Interest' })).toHaveValue('12683');
  await dialog.getByRole('textbox', { name: 'Late penalty' }).fill('1500');
  await expect(dialog.locator('[data-pay-total]')).toHaveText('93,180');
  const paid = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/loans/00000000-0000-7000-8000-0000000000l1/pay'));
  await dialog.getByRole('button', { name: 'Pay instalment' }).click();
  expect((await paid).postDataJSON()).toMatchObject({ interest: '12683', penalty: '1500', treasuryId: null, expectedVersion: 3 });
  /* settle early: all the principal left, no future interest */
  await loan.locator('[data-loan-settle]').click();
  dialog = page.getByRole('dialog');
  await expect(dialog.locator('[data-pay-principal]')).toHaveText('845,490');
  await expect(dialog.locator('[data-pay-total]')).toHaveText('845,490');
  const st = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/loans/00000000-0000-7000-8000-0000000000l1/settle'));
  await dialog.getByRole('button', { name: 'Settle early' }).click();
  expect((await st).postDataJSON()).toMatchObject({ interest: '0', penalty: null });
  /* a new loan: the preview follows the bank formula (18% a year, 12 months: 91,680 a month) */
  await page.locator('[data-new-loan]').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Contract number' }).fill('L-90');
  await dialog.getByRole('textbox', { name: 'Principal' }).fill('1,000,000');
  await dialog.getByLabel('Date the loan is paid out').fill('2026-12-01');
  await dialog.getByLabel('First instalment due').fill('2026-12-01');
  await expect(dialog.getByRole('button', { name: 'Record' })).toBeDisabled();
  await dialog.getByLabel('First instalment due').fill('2027-01-01');
  await expect(dialog.locator('[data-preview-first]')).toHaveText('91,680');
  await expect(dialog.locator('[data-loan-preview] [data-inst]')).toHaveCount(12);
  const add = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/finance/entities/le1/loans'));
  await dialog.getByRole('button', { name: 'Record' }).click();
  expect((await add).postDataJSON()).toMatchObject({ direction: 'borrowed', kind: 'bank', number: 'L-90', principal: '1000000', ratePct: '18', method: 'annuity', count: 12, everyMonths: 1, startOn: '2026-12-01', firstDue: '2027-01-01', disbursed: true });
  /* a staff loan needs whom it is lent to */
  await page.getByRole('radio', { name: 'Lent (owed to us)' }).click();
  await expect(page.locator('[data-loan="SL-3"]')).toBeVisible();
  await page.locator('[data-new-loan]').click();
  dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Contract number' }).fill('SL-4');
  await dialog.getByRole('textbox', { name: 'Principal' }).fill('5000000');
  await dialog.getByLabel('First instalment due').fill('2027-02-01');
  await expect(dialog.getByRole('button', { name: 'Record' })).toBeDisabled();
  await dialog.getByRole('textbox', { name: 'Detail (person or party)' }).fill('E-104');
  await expect(dialog.getByRole('button', { name: 'Record' })).toBeEnabled();
});

test('TR-21 and TR-19: the cash forecast carries today\'s cash through the weeks; a kind switched off can show a shortage; the calendar lists past-due items apart and opens each one', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=forecast');
  await expect(page.locator('[data-opening]')).toHaveText('2,000,000');
  await expect(page.locator('[data-overdue-net]')).toHaveText('500,000');
  /* week 1: 2,000,000 + 500,000 (past due) − 3,000,000 + 1,000,000 = 500,000; week 2: − 400,000; week 3: + 2,500,000 */
  const rows = page.locator('[data-forecast] [data-row]');
  await expect(rows.nth(0).locator('[data-balance]')).toHaveText('500,000');
  await expect(rows.nth(1).locator('[data-balance]')).toHaveText('100,000');
  await expect(rows.nth(2).locator('[data-balance]')).toHaveText('2,600,000');
  await expect(page.locator('[data-lowest]')).toHaveText('100,000');
  await expect(page.locator('[data-short]')).toHaveCount(0);
  /* without the sales invoice, the first week goes short */
  await page.locator('[data-kind="invoice-in"]').uncheck();
  await expect(rows.nth(0).locator('[data-balance]')).toHaveText('-500,000');
  await expect(page.locator('[data-short]')).toBeVisible();
  /* months of the Persian calendar: Azar ends on 21 December */
  await page.getByRole('radio', { name: 'Monthly' }).click();
  await expect(rows).toHaveCount(2);
  /* the calendar */
  await page.getByRole('radio', { name: 'Due calendar' }).click();
  await expect(page.locator('[data-cal-late]')).toContainText('1 past due');
  await expect(page.locator('[data-cal-late] [data-cal-item="CH-80"]')).toBeVisible();
  const day20 = page.locator('[data-cal-day="2026-12-20"]');
  await expect(day20.locator('[data-cal-item]')).toHaveCount(2);
  await expect(day20).toContainText('Guarantee given expires');
  await page.locator('[data-cal-day="2026-12-15"]').getByRole('button', { name: 'L-77 #3' }).click();
  await expect(page).toHaveURL(/v=loans/);
});
