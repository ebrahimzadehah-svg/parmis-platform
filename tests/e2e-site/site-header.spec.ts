/* DEF-204: the website header stays at the top of the screen however far the page scrolls. */
import { expect, test } from '@playwright/test';

for (const path of ['/en/', '/en/about/', '/fa/modules/finance/']) {
  test(`the header stays at the top after a long scroll on ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.evaluate(() => scrollTo({ top: Math.min(3000, document.documentElement.scrollHeight - innerHeight), behavior: 'instant' }));
    await page.waitForTimeout(200);
    const top = await page.locator('.c-header').evaluate((h) => h.getBoundingClientRect().top);
    expect(Math.abs(top)).toBeLessThan(2);
  });
}
