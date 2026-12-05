import { expect, test } from '@playwright/test';

/* AUD-002 / DEF-055: the rows of a register opened with the mouse only. The key cell of each row is now a real link:
   Tab reaches it with a visible ring, Enter opens the record, Back returns to the same filtered register; the voucher
   register's filters (search, period, state) live in the address and reach the server. */

test('vouchers: Tab to the number, Enter opens it, Back keeps the filters', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=vouchers&state=checked&from=2026-04-01&to=2026-04-30');
  const links = page.locator('main table [data-row-link]');
  await expect(links.first()).toBeVisible();
  await expect(links.nth(1)).toHaveAttribute('href', '#/finance/voucher/v2');
  /* every row has its link */
  await expect(links).toHaveCount(await page.locator('main table tbody tr').count());
  await links.nth(1).focus();
  await page.keyboard.press('Shift+Tab'); await page.keyboard.press('Tab');
  await expect(links.nth(1)).toBeFocused();
  expect(await links.nth(1).evaluate((a) => a.matches(':focus-visible') && getComputedStyle(a).boxShadow !== 'none')).toBe(true);
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/#\/finance\/voucher\/v2$/);
  await page.goBack();
  await expect(page).toHaveURL(/state=checked/);
  await expect(page).toHaveURL(/from=2026-04-01/);
  await expect(page.getByLabel('From')).toHaveValue('2026-04-01');
});

test('vouchers: the search reaches the server and stays in the address', async ({ page }) => {
  await page.goto('/?lang=en#/finance?le=le1&v=vouchers');
  const req = page.waitForRequest((r) => r.url().includes('/vouchers?') && r.url().includes('q=rebar'));
  await page.getByRole('textbox', { name: 'Search', exact: true }).fill('rebar');
  await req;
  await expect(page).toHaveURL(/q=rebar/);
});

test('the other registers: their key cell is a link or a button, reachable by Tab', async ({ page }) => {
  for (const url of ['/?lang=en#/hse', '/?lang=en#/quality']) {
    await page.goto(url);
    const link = page.locator('main table [data-row-link]').first();
    await expect(link).toBeVisible();
    expect(await link.evaluate((a) => a.tagName === 'A' || a.tagName === 'BUTTON')).toBe(true);
  }
});
