/* Immersive homepage proof of concept (/preview/experience/, docs/website/EXPERIENCE_REDESIGN.md).
   Needs a build with PAX_PREVIEW_CONCEPTS=1; skipped when the preview pages are not in the build. */
import { expect, test, type Page } from '@playwright/test';

const go = (page: Page, id: string, f: number) => page.evaluate(([id, f]) => {
  const el = document.getElementById(id as string)!; const top = el.getBoundingClientRect().top + scrollY;
  scrollTo({ top: top + (el.offsetHeight - innerHeight) * (f as number), behavior: 'instant' });
}, [id, f]);
const counter = (page: Page) => page.locator('#xp-connected [data-counter]');

test.beforeEach(async ({ page }) => {
  const r = await page.request.get('/preview/experience/en/');
  test.skip(r.status() !== 200, 'preview pages not built (PAX_PREVIEW_CONCEPTS=1)');
});

test('modules join PAX Core one by one as the visitor scrolls, with their real data flows', async ({ page }) => {
  await page.goto('/preview/experience/en/');
  await go(page, 'xp-connected', 0.02);
  await expect(counter(page)).toHaveText('0 modules · 0 data flows');
  await go(page, 'xp-connected', 0.25); // Finance, HR, Procurement: no flow between them yet
  await expect(counter(page)).toHaveText('3 modules · 0 data flows');
  await go(page, 'xp-connected', 0.45); // + Inventory, Contracts, Project controls, Site: 5 real flows
  await expect(counter(page)).toHaveText('7 modules · 5 data flows');
  await go(page, 'xp-connected', 0.97);
  await expect(counter(page)).toHaveText('12 modules · 10 data flows');
  const p = await page.locator('#xp-connected').evaluate((el) => Number(el.style.getPropertyValue('--p')));
  expect(p).toBeGreaterThan(0.9);
});

test('the schedule update fills from 62 % to 71 % at its point in the scroll', async ({ page }) => {
  await page.goto('/preview/experience/en/');
  const pct = page.locator('#xp-controls [data-upd-pct]');
  await go(page, 'xp-controls', 0.4);
  await expect(pct).toHaveText('62');
  await go(page, 'xp-controls', 0.75);
  await expect(pct).toHaveText('71');
});

test('chapter navigation: real links, current chapter marked, jumps to the chapter', async ({ page }) => {
  await page.goto('/preview/experience/en/');
  const links = page.locator('[data-xp-nav] a');
  await expect(links).toHaveCount(14);
  await expect(links.nth(0)).toHaveAttribute('aria-current', 'step');
  await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' });
  await links.nth(2).click();
  await expect.poll(() => page.locator('#xp-controls').evaluate((el) => Math.round(el.getBoundingClientRect().top)), { timeout: 5000 }).toBeLessThan(80);
  await expect(links.nth(2)).toHaveAttribute('aria-current', 'step');
  await expect(links.nth(0)).not.toHaveAttribute('aria-current', 'step');
});

test('reduced motion: no pinned stages, every chapter complete', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.goto('/preview/experience/en/');
  const h = await page.locator('#xp-connected').evaluate((el) => el.offsetHeight);
  expect(h).toBeLessThan(1400);
  await page.locator('#xp-connected').scrollIntoViewIfNeeded();
  await expect(counter(page)).toHaveText('12 modules · 10 data flows');
  await ctx.close();
});

test('Persian is right-to-left with the navigation on the left; phones get a top chapter strip without overflow', async ({ page, browser }) => {
  await page.goto('/preview/experience/fa/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const nav = (await page.locator('[data-xp-nav]').boundingBox())!;
  expect(nav.x).toBeLessThan(200);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const m = await ctx.newPage();
  await m.goto('/preview/experience/en/');
  const strip = (await m.locator('[data-xp-nav]').boundingBox())!;
  expect(strip.y).toBeLessThan(80);
  expect(strip.width).toBeGreaterThan(300);
  expect(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await ctx.close();
});
