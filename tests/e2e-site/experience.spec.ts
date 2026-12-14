/* The immersive homepage (docs/website/EXPERIENCE_REDESIGN.md): chapters driven by scroll, chapter navigation,
   reduced motion, RTL and phones. */
import { expect, test, type Page } from '@playwright/test';

const go = (page: Page, id: string, f: number) => page.evaluate(([id, f]) => {
  const el = document.getElementById(id as string)!; const top = el.getBoundingClientRect().top + scrollY;
  scrollTo({ top: top + (el.offsetHeight - innerHeight) * (f as number), behavior: 'instant' });
}, [id, f]);
const counter = (page: Page) => page.locator('#xp-connected [data-counter]');


test('modules join PAX Core one by one as the visitor scrolls, with their real data flows', async ({ page }) => {
  await page.goto('/en/');
  await go(page, 'xp-connected', 0.02);
  await expect(counter(page)).toHaveText('0 modules · 0 data flows');
  await go(page, 'xp-connected', 0.25); // Finance, HR, Procurement: no flow between them yet
  await expect(counter(page)).toHaveText('3 modules · 0 data flows');
  await go(page, 'xp-connected', 0.45); // + Inventory, Contracts, Project controls, Site: 5 real flows
  await expect(counter(page)).toHaveText('7 modules · 5 data flows');
  await go(page, 'xp-connected', 0.97);
  await expect(counter(page)).toHaveText('12 modules · 10 data flows');
  // the browser's scroll timeline drives the stage (Chromium); the counter (script) agrees with it
  await expect(page.locator('html')).toHaveClass(/xp-sda/);
  const p = await page.locator('#xp-connected').evaluate((el) => Number(getComputedStyle(el).getPropertyValue('--p')));
  expect(p).toBeGreaterThan(0.9);
});

test('the schedule update fills from 62 % to 71 % at its point in the scroll', async ({ page }) => {
  await page.goto('/en/');
  const pct = page.locator('#xp-controls [data-upd-pct]');
  await go(page, 'xp-controls', 0.4);
  await expect(pct).toHaveText('62');
  await go(page, 'xp-controls', 0.75);
  await expect(pct).toHaveText('71');
});

test('chapter navigation: real links, current chapter marked, jumps to the chapter', async ({ page }) => {
  await page.goto('/en/');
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
  await page.goto('/en/');
  const h = await page.locator('#xp-connected').evaluate((el) => el.offsetHeight);
  expect(h).toBeLessThan(1400);
  await page.locator('#xp-connected').scrollIntoViewIfNeeded();
  await expect(counter(page)).toHaveText('12 modules · 10 data flows');
  await ctx.close();
});

test('Persian is right-to-left with the navigation on the left; phones get a top chapter strip without overflow', async ({ page, browser }) => {
  await page.goto('/fa/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  const nav = (await page.locator('[data-xp-nav]').boundingBox())!;
  expect(nav.x).toBeLessThan(200);
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const m = await ctx.newPage();
  await m.goto('/en/');
  const strip = (await m.locator('[data-xp-nav]').boundingBox())!;
  expect(strip.y).toBeLessThan(80);
  expect(strip.width).toBeGreaterThan(300);
  expect(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await ctx.close();
});

/* Performance audit 1405/09/23 (DEF-207): scrolling is the browser's own. The wheel is never intercepted, nothing writes
   a property on <html> while scrolling (it re-styled the whole page every frame), and the stage follows the same range
   as the script (counter and picture agree). */
test('scrolling is native: wheel not intercepted, no page-wide restyle, CSS and script ranges agree', async ({ page }) => {
  await page.goto('/en/');
  await page.evaluate(() => { (window as any).__prevented = 0; addEventListener('wheel', (e) => { if (e.defaultPrevented) (window as any).__prevented++; }); });
  await page.mouse.move(600, 400);
  for (let i = 0; i < 6; i++) { await page.mouse.wheel(0, 120); await page.waitForTimeout(60); }
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(500);
  expect(await page.evaluate(() => (window as any).__prevented)).toBe(0);
  expect(await page.evaluate(() => document.documentElement.getAttribute('style') ?? '')).not.toContain('--');
  await go(page, 'xp-connected', 0.5);
  await page.waitForTimeout(100);
  const r = await page.locator('#xp-connected').evaluate((el) => {
    const t = el.getBoundingClientRect().top; const expected = (64 - t) / (el.offsetHeight - (innerHeight - 64));
    return { css: Number(getComputedStyle(el).getPropertyValue('--p')), expected };
  });
  expect(Math.abs(r.css - r.expected)).toBeLessThan(0.01);
});
