import { expect, test } from '@playwright/test';

/* FIN-LOC-01 (AUD-008) / ADR-079: a legal entity's statutory reports follow its country, never the interface language.
   The six combinations IR/FR × fa/en/fr, plus a deliberately inconsistent entity (Iranian entity, French books). */
for (const lang of ['fa', 'en', 'fr'] as const) {
  test(`statutory reports by the entity's country, interface in ${lang}`, async ({ page }) => {
    const nav = page.locator('[data-module-nav]');
    /* Iranian entity with Iranian books: the Iranian declaration is there, whatever the language */
    await page.goto(`/?lang=${lang}#/finance?le=le1`);
    await expect(page.locator('[data-finance-view="home"]')).toBeVisible();
    await expect(nav.locator('[data-nav-group="statutory"]')).toHaveCount(1);
    await expect(nav.locator('[data-nav-view="tax-return"]')).toHaveCount(1);
    await expect(page.locator('[data-book-mismatch]')).toHaveCount(0);
    /* French entity with French books: no Iranian declaration, not even by a direct address */
    await page.goto(`/?lang=${lang}#/finance?le=le2&v=tax-return`);
    await expect(page.locator('[data-finance-view="home"]')).toBeVisible();
    await expect(nav.locator('[data-nav-group="statutory"]')).toHaveCount(0);
    await expect(page.locator('[data-book-mismatch]')).toHaveCount(0);
    /* Iranian entity whose books were set up French: a visible configuration warning, and no statutory pack until corrected */
    await page.goto(`/?lang=${lang}#/finance?le=le3`);
    await expect(page.locator('[data-book-mismatch]')).toBeVisible();
    await expect(nav.locator('[data-nav-group="statutory"]')).toHaveCount(0);
    await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
  });
}
