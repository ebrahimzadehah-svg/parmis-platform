import { expect, test } from '@playwright/test';

/* ADR-085: safety and quality as modules of one menu each (the tab bar of the safety pages and the switch of the
   quality home are gone); their homes on the module template. */

test('safety: one menu (overview, lessons, validation), the procedure as a ring, connections', async ({ page }) => {
  await page.goto('/?lang=en#/hse');
  const nav = page.getByRole('navigation', { name: 'Safety sections' });
  await expect(nav).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toHaveCount(0);
  await expect(nav.getByRole('button', { name: 'Safety across the company', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-now-line]')).toBeVisible();
  await expect(page.locator('[data-procedure-ring] [data-ring]')).toBeVisible();
  await expect(page.locator('[data-links] [data-flow] > svg > path')).toHaveCount(4);
  /* no second menu on the page */
  await expect(page.locator('main nav a[href="#/hse/lessons"]')).toHaveCount(0);
  for (const [name, url] of [['Lessons and safety alerts', /#\/hse\/lessons$/], ['Specialist validation', /#\/hse\/validation$/]] as const) {
    await nav.getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
  }
});

test('quality: one menu (overview, templates, company audits), the places with their indicators, the work waiting', async ({ page }) => {
  await page.goto('/?lang=en#/quality');
  const nav = page.getByRole('navigation', { name: 'Quality sections' });
  await expect(nav).toBeVisible();
  await expect(page.locator('[data-quality-home]')).toBeVisible();
  /* the first-time pass is a percentage the server already gives in percent: never 100 times too big */
  await expect(page.locator('[data-figure="ftp"]')).toHaveText(/^\d{1,3}%$/);
  await expect(page.locator('[data-quality-place]').first()).toBeVisible();
  await expect(page.locator('[data-links] [data-flow] > svg > path')).toHaveCount(4);
  await page.locator('[data-quality-place]').first().click();
  await expect(page).toHaveURL(/tab=quality/);
  await page.goto('/?lang=en#/quality');
  for (const [name, url] of [['Checklist templates', /view=templates/], ['Audits of the company', /view=audits/]] as const) {
    await nav.getByRole('button', { name, exact: true }).click();
    await expect(page).toHaveURL(url);
    await expect(nav.getByRole('button', { name, exact: true })).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  }
  await expect(page.getByRole('tablist', { name: 'Open pages' }).getByRole('tab', { selected: true })).toHaveText('Audits of the company');
});
