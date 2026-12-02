/* The auditor's crawl of the owner console and a visual tour in Persian (test-results/visual/console-*.png). */
import { expect, test, type Page } from '@playwright/test';
import { crawl } from '../support/crawl';

const PAGES = ['/', '/companies', '/companies/t1', '/catalogue', '/catalogue/items/demo-suite', '/readiness', '/industries', '/system', '/flags', '/standards', '/activity', '/staff', '/viz-lab', '/library', '/library/checklist.concrete-pour-readiness'];
async function open(page: Page, path: string, lang = 'en') {
  await page.goto(`/?lang=${lang}#${path}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
}

for (const path of PAGES) {
  test(`console crawl ${path}`, async ({ page }) => {
    const r = await crawl(page, path, (p, x) => open(p, x));
    expect(r.controls, `${path}: controls found`).toBeGreaterThan(0);
    expect(r.problems, `${path}: problems`).toEqual([]);
  });
}

test('console visual tour (Persian)', async ({ page }) => {
  for (const path of PAGES) {
    await open(page, path, 'fa');
    await expect(page.locator('[data-boundary="failed"]'), path).toHaveCount(0);
    await page.screenshot({ path: `test-results/visual/console${path.replace(/\//g, '-') || '-home'}.png` });
  }
});
