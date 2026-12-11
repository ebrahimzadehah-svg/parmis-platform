import { expect, test, type Page } from '@playwright/test';

/* F-9i (TR-15): many to many, booking a statement line, the reconciliation statement, rows pasted from a spreadsheet.
   Against tools/dev/web-mock.mjs. */
const open = async (page: Page) => { await page.goto('/?lang=en#/finance?le=le1&v=reconciliation'); await expect(page.locator('[data-rec-summary]')).toBeVisible(); };

test('two receipts credited by the bank as one deposit are matched as a group, only when the totals are the same', async ({ page }) => {
  await open(page);
  await page.locator('[data-statement-line="750000"] input[type=checkbox]').check();
  await page.locator('[data-book-line="500000"] input[type=checkbox]').check();
  await expect(page.locator('[data-pick-sums]')).toHaveText('statement 750,000 · books 500,000');
  await expect(page.locator('[data-match]')).toBeDisabled();
  await page.locator('[data-book-line="250000"] input[type=checkbox]').check();
  await expect(page.locator('[data-match]')).toHaveText('Match as a group');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/match-group'));
  await page.locator('[data-match]').click();
  expect((await req).postDataJSON()).toEqual({ statementLineIds: ['00000000-0000-7000-8000-0000000000s7'], voucherLineIds: ['00000000-0000-7000-8000-0000000000k3', '00000000-0000-7000-8000-0000000000k4'] });
  /* a group already made, undone */
  const g = page.locator('[data-groups] [data-group]');
  await expect(g).toContainText('1 statement line(s) with 2 book line(s)');
  await expect(g).toContainText('1,200,000');
  const un = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/unmatch-group'));
  await g.locator('[data-unmatch-group]').click();
  expect((await un).postDataJSON()).toEqual({ groupId: 'grp1' });
});

test('a bank fee the books do not have is booked from its line, once; a booked one waits for its voucher', async ({ page }) => {
  await open(page);
  await expect(page.locator('[data-statement-line="-12000"] [data-booked]')).toHaveText('Booked, to post');
  await expect(page.locator('[data-statement-line="-12000"] [data-book-it]')).toHaveCount(0);
  await page.locator('[data-statement-line="-50000"] [data-book-it]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('textbox', { name: 'Expense account' })).toHaveValue('621002');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().includes('/statement-lines/00000000-0000-7000-8000-0000000000s9/book'));
  await dlg.getByRole('button', { name: 'Book' }).click();
  expect((await req).postDataJSON()).toEqual({ account: '621002', details: [null], description: 'Bank fee' });
  /* money in: an income account */
  await page.locator('[data-statement-line="750000"] [data-book-it]').click();
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Income account' })).toHaveValue('621109');
});

test('the reconciliation statement prints the four kinds of open items from the book balance to the bank balance', async ({ page }) => {
  await open(page);
  await page.evaluate(() => { (window as unknown as { print: () => void }).print = () => { document.body.dataset.printed = document.querySelector('[data-rec-statement]')?.textContent ?? 'none'; }; });
  await page.locator('[data-print-rec]').click();
  /* 11,100,000 − 750,000 + 400,000 + 750,000 − 462,000 = 11,038,000 in the books' terms; the mock's implied figure is its own */
  await expect(page.locator('body')).toHaveAttribute('data-printed', /Book balance.*11,100,000.*− Deposits not yet credited by the bank.*− 750,000\+ Payments and cheques not yet paid by the bank.*\+ 400,000\+ Credited by the bank, not in the books.*\+ 750,000− Debited by the bank, not in the books.*− 462,000/);
});

test('rows copied from a spreadsheet are read as tab-separated', async ({ page }) => {
  await open(page);
  await page.locator('[data-paste-statement]').click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('[data-paste-area]').fill('date\tamount\tdescription\treference\n2026-05-05\t3000000\tTransfer\tINV-9\n');
  await dlg.getByRole('button', { name: 'Use these rows' }).click();
  await expect(page.locator('[data-statement-head]')).toContainText('2026-05-05\t3000000');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/statement/preview'));
  await page.locator('[data-statement-preview]').click();
  const b = (await req).postDataJSON() as { fileName: string; mapping: { delimiter: string } };
  expect(b.fileName).toBe('pasted.tsv'); expect(b.mapping.delimiter).toBe('\t');
});
