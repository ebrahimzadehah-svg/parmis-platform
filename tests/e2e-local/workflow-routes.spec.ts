import { expect, test } from '@playwright/test';

/* PRC-07: the route of purchase orders reminds that amount thresholds should also be put on fields.combinedTotal
   (split orders); other routes do not show it. Against tools/dev/web-mock.mjs. */
test('the purchase-order route shows the split-order hint; another route does not', async ({ page }) => {
  await page.goto('/?lang=en#/routes?type=procurement.purchase-order');
  await expect(page.locator('[data-split-hint]')).toContainText('fields.combinedTotal');
  await page.goto('/?lang=en#/routes?type=finance.payment-request');
  await expect(page.getByText('Requests already on their way').first()).toBeVisible();
  await expect(page.locator('[data-split-hint]')).toHaveCount(0);
});
