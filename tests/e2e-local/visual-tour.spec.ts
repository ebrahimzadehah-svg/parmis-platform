/* A visual tour for the design review (ADR-051): every main page and every tab of the incident, in Persian (right to
   left), full page, kept under test-results/visual/*. It fails when a page or tab fails to draw. */
import { expect, test, type Page } from '@playwright/test';

/* the app scrolls inside its main panel: capture it screen by screen (at most four) */
async function shots(page: Page, name: string) {
  for (let i = 0; i < 4; i++) {
    const more = await page.evaluate((k) => {
      const m = document.querySelector('main')!;
      let sc: Element | null = m;
      while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      const box = sc ?? document.scrollingElement!;
      box.scrollTop = k * (box.clientHeight - 80);
      return box.scrollTop + box.clientHeight < box.scrollHeight - 2;
    }, i);
    await page.waitForTimeout(120);
    await page.screenshot({ path: `test-results/visual/${name}-${i + 1}.png` });
    if (!more) break;
  }
}

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const PAGES: [string, string][] = [['home', '/'], ['hse-overview', '/hse'], ['incident', '/hse/inc/i1'], ['lessons', '/hse/lessons'], ['lesson', '/hse/lessons/l1'], ['validation', '/hse/validation'],
  ['quality-home', '/quality'], ['ncr', '/quality/ncr/n1'], ['audit', '/quality/audit/a1'], ['checklist', '/quality/checklist/c1'], ['finance', '/finance'], ['voucher', '/finance/voucher/v2'],
  ['tasks', '/tasks'], ['project-hse', `/p/${P1}?tab=hse`], ['project-quality', `/p/${P1}?tab=quality`], ['projects', '/projects'], ['operations', '/operations'], ['calendars', '/calendars'], ['profiles', '/profiles']];

for (const [name, path] of PAGES) {
  test(`visual ${name}`, async ({ page }) => {
    await page.goto(`/?lang=fa#${path}`);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(300);
    await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
    await shots(page, name);
  });
}

test('visual incident tabs', async ({ page }) => {
  await page.goto('/?lang=fa#/hse/inc/i1');
  await page.waitForLoadState('networkidle');
  const tabs = page.getByRole('radiogroup').first().getByRole('radio');
  const n = await tabs.count();
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click();
    await page.waitForTimeout(250);
    await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
    await page.locator('#case-tabs').scrollIntoViewIfNeeded();
    await page.locator('#case-tabs').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await page.waitForTimeout(120);
    await page.screenshot({ path: `test-results/visual/incident-tab-${i + 1}.png` });
  }
});
