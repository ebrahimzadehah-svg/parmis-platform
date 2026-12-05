import { expect, test } from '@playwright/test';

/* ADR-082, the owner's request: the pages opened stay as tabs at the top, like a browser's, so one thing can be seen
   in two places; and one menu: a module's menu takes over the side menu. */

test('tabs: open from the menu with Ctrl or Cmd + click, switch, keep the place, duplicate, close', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await page.evaluate(() => localStorage.removeItem('pax.web.tabs'));
  await page.reload();
  const tabs = page.getByRole('tablist', { name: 'Open pages' });
  await expect(tabs.getByRole('tab')).toHaveCount(1);
  await expect(tabs.getByRole('tab', { selected: true })).toHaveText('Finance and accounting');

  /* Ctrl/Cmd + click on a section of the menu opens it in a new tab behind, the page stays */
  const nav = page.getByRole('navigation', { name: 'Finance sections' });
  await nav.getByRole('button', { name: 'Trial balance', exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await expect(tabs.getByRole('tab')).toHaveCount(2);
  await expect(page.locator('[data-finance-view="home"]')).toBeVisible();

  /* move inside the first tab: only that tab changes */
  await nav.getByRole('button', { name: 'Vouchers', exact: true }).click();
  await expect(page.locator('[data-finance-view="vouchers"]')).toBeVisible();

  /* switch to the second tab: its page opens */
  await tabs.getByRole('tab').nth(1).click();
  await expect(page.locator('[data-finance-view="trial"]')).toBeVisible();
  await expect(page).toHaveURL(/v=trial/);
  /* and back: the first tab kept its own page */
  await tabs.getByRole('tab').nth(0).click();
  await expect(page.locator('[data-finance-view="vouchers"]')).toBeVisible();

  /* + opens My day in a new tab */
  await page.locator('[data-new-tab]').click();
  await expect(tabs.getByRole('tab')).toHaveCount(3);
  await expect(page).toHaveURL(/#\/$/);

  /* tabs survive a reload of the browser page */
  await page.reload();
  await expect(tabs.getByRole('tab')).toHaveCount(3);

  /* duplicate a tab from its menu (right click), then close the others */
  await tabs.getByRole('tab').nth(0).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Duplicate in a new tab' }).click();
  await expect(tabs.getByRole('tab')).toHaveCount(4);
  await expect(page.locator('[data-finance-view="vouchers"]')).toBeVisible();
  await tabs.getByRole('tab', { selected: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Close other tabs' }).click();
  await expect(tabs.getByRole('tab')).toHaveCount(1);

  /* closing the active tab activates its neighbour; the last one has no close button */
  await nav.getByRole('button', { name: 'Statements', exact: true }).click({ modifiers: ['ControlOrMeta'] });
  await expect(tabs.getByRole('tab')).toHaveCount(2);
  await page.getByRole('button', { name: /^Close / }).first().click();
  await expect(tabs.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('button', { name: /^Close / })).toHaveCount(0);
  await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
});

test('tabs: a switched-to tab returns to where its page was scrolled', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 600 });
  await page.goto('/?lang=en#/finance');
  await page.evaluate(() => localStorage.removeItem('pax.web.tabs'));
  await page.reload();
  await expect(page.locator('[data-finance-home]')).toBeVisible();
  const main = page.locator('main');
  await main.evaluate((m) => { m.scrollTop = 400; });
  await expect.poll(() => main.evaluate((m) => m.scrollTop)).toBeGreaterThan(300);
  await page.locator('[data-new-tab]').click();
  await expect(page).toHaveURL(/#\/$/);
  await page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab').nth(0).click();
  await expect(page.locator('[data-finance-home]')).toBeVisible();
  await expect.poll(() => main.evaluate((m) => m.scrollTop), { timeout: 4000 }).toBeGreaterThan(300);
});

test('one menu: inside finance the side menu is the finance menu; All modules returns to the main menu', async ({ page }) => {
  await page.goto('/?lang=en#/finance');
  await expect(page.getByRole('navigation', { name: 'Finance sections' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
  await page.locator('[data-module-header]').getByRole('button', { name: 'All modules' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Finance sections' })).toHaveCount(0);
});

test('coloured heading icons (ADR-083, option A): the icon alone, in the colour of what the section is about', async ({ page }) => {
  await page.goto('/?lang=en#/');
  const kind = (title: string) => page.locator('h2').filter({ hasText: title }).first().locator('[data-heading-kind]').getAttribute('data-heading-kind');
  expect(await kind('My tasks')).toBe('work');
  expect(await kind('Latest notifications')).toBe('safety');
  expect(await kind('Modules in your subscription')).toBe('system');
  /* option A: no tile behind the icon, and its colour is the kind's colour, not the text's */
  const icon = page.locator('h2').filter({ hasText: 'My tasks' }).first().locator('[data-heading-kind]');
  const [color, bg, text] = await icon.evaluate((e) => [getComputedStyle(e).color, getComputedStyle(e).backgroundColor, getComputedStyle(e.closest('h2')!).color]);
  expect(bg).toBe('rgba(0, 0, 0, 0)');
  expect(color).not.toBe(text);
});

test('a project has one menu (ADR-086): its sections are in the side menu, the page has no tab bar, each section names its tab', async ({ page }) => {
  await page.goto('/?lang=en#/p/0193aaaa-0000-7000-8000-000000000101');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  /* the only tab list on the screen is the open pages */
  await expect(page.getByRole('tablist')).toHaveCount(1);
  await expect(page.getByRole('tablist', { name: 'Open pages' })).toBeVisible();
  const side = page.getByRole('navigation', { name: 'Main navigation' });
  await side.getByRole('button', { name: 'Team', exact: true }).click();
  await expect(page).toHaveURL(/tab=team/);
  await expect(side.getByRole('button', { name: 'Team', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab', { selected: true })).toHaveText('Team');
  await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
});
