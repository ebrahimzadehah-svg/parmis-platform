import { expect, test } from '@playwright/test';

/* ADR-084: human resources as one module (the visual audit of 1405/09/14 found its parts scattered in the main menu and
   its module page empty): one HR menu takes over the side menu, a home with the figures and the work waiting, every
   page of employees, time and leave reached from the menu; who is shown stays a filter of the page. */

test('HR is one module: its home, its menu, its pages; attendance and employees are no longer in the main menu', async ({ page }) => {
  await page.goto('/?lang=en#/');
  const main = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(main.getByRole('button', { name: 'Attendance' })).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'Employees', exact: true })).toHaveCount(0);
  await expect(main.getByRole('button', { name: 'Leave' })).toHaveCount(1); /* everyone's own leave stays in My work */
  await main.getByRole('button', { name: 'Human resources' }).click();
  await expect(page).toHaveURL(/#\/hr$/);

  /* the home: the line of the moment, the figures, the work waiting, the connections */
  const home = page.locator('[data-hr-home]');
  await expect(home).toBeVisible();
  await expect(page.locator('[data-now-line] svg[data-moon], [data-now-line] svg[data-sun]')).toHaveCount(1);
  await expect(page.locator('[data-figure="active"]')).toBeVisible();
  await expect(page.locator('[data-figure="conflicts"]')).toBeVisible();
  await expect(page.locator('[data-links] [data-flow] > svg > path')).toHaveCount(4);
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);

  /* every page of the menu opens, and its tab is named after it */
  const nav = page.getByRole('navigation', { name: 'Human resources sections' });
  for (const [name, url, heading] of [
    ['Employees', /#\/employees$/, 'Employees'],
    ['Monthly attendance', /#\/attendance$/, 'Monthly attendance'],
    ['Approve and certify', /view=months/, 'Approve and certify'],
    ['Exceptions', /view=exceptions/, null],
    ['Leave', /#\/leave$/, 'Leave'],
    ['Balances', /view=balances/, 'Balances'],
  ] as const) {
    await nav.getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
    if (heading) await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
  }
  await expect(page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab', { selected: true })).toHaveText('Balances');

  /* who is shown is a filter of the month, not a menu */
  await nav.getByRole('button', { name: 'Monthly attendance', exact: true }).click();
  await page.getByRole('radiogroup', { name: 'Scope' }).getByRole('radio', { name: 'My team' }).click();
  await expect(page).toHaveURL(/view=team/);
  await expect(nav.getByRole('button', { name: 'Monthly attendance', exact: true })).toHaveAttribute('aria-current', 'page');

  /* back to all modules */
  await page.locator('[data-module-header]').getByRole('button', { name: 'All modules' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
});

test('HR home: each waiting item opens where it is done', async ({ page }) => {
  await page.goto('/?lang=en#/hr');
  const items = page.locator('[data-work-item]');
  await expect(items.first()).toBeVisible();
  const keys = await items.evaluateAll((els) => els.map((e) => e.getAttribute('data-work-item')));
  const where: Record<string, RegExp> = { 'conflicts-to-decide': /view=exceptions/, 'months-to-approve': /view=months/, 'months-to-certify': /view=months/, requests: /#\/inbox/ };
  for (const k of keys) {
    await page.goto('/?lang=en#/hr');
    await page.locator(`[data-work-item="${k}"]`).click();
    await expect(page).toHaveURL(where[k!]!);
  }
});
