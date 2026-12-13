/* Homepage product film (ADR-096): loads late, autoplays muted only when well visible and motion is allowed, pauses
   off-screen, real buttons for pause/play, replay and sound, 720p on small screens, labels in fa/en/fr. */
import { expect, test, type Page } from '@playwright/test';

const video = (page: Page) => page.locator('[data-film] video');
const state = (page: Page) => video(page).evaluate((v: HTMLVideoElement) => ({
  paused: v.paused, muted: v.muted, t: v.currentTime, src: v.currentSrc, sources: [...v.querySelectorAll('source')].map((s) => s.getAttribute('src')),
}));
const toFilm = (page: Page) => page.locator('[data-film]').scrollIntoViewIfNeeded();

test('the film is the first screen: black, full height under a dark header, playing muted in 1080p', async ({ page }) => {
  await page.goto('/en/');
  const first = page.locator('main > *').first();
  await expect(first).toHaveAttribute('data-film', '');
  const box = (await first.boundingBox())!;
  expect(Math.abs(box.height - (1000 - 64))).toBeLessThan(4);
  await expect(page.locator('.c-header')).toHaveAttribute('data-theme', 'dark');
  await expect.poll(async () => (await state(page)).paused, { timeout: 15_000 }).toBe(false);
  const s = await state(page);
  expect(s.muted).toBe(true);
  expect(s.sources).toEqual(['/media/pax-film-1080.webm', '/media/pax-film-1080.mp4']);
  await expect(page.locator('[data-film] .film__caption')).toContainText('synthetic demonstration data');
});

const toEnd = (page: Page) => video(page).evaluate((v: HTMLVideoElement) => { v.currentTime = Math.max(0, v.duration - 0.6); });
const heroTop = (page: Page) => page.locator('#home-hero h1').evaluate((h) => h.getBoundingClientRect().top);

test('when the film ends, the page glides down to the site, which rises in; the header turns light further down', async ({ page }) => {
  await page.goto('/en/');
  await expect.poll(async () => (await state(page)).paused, { timeout: 15_000 }).toBe(false);
  await toEnd(page);
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 10_000 }).toBeGreaterThan(800);
  expect(await heroTop(page)).toBeLessThan(600);
  await expect(page.locator('#home-hero [data-reveal]')).toHaveClass(/is-in/);
  await page.evaluate(() => window.scrollBy(0, 400));
  await expect(page.locator('.c-header')).not.toHaveAttribute('data-theme', 'dark');
});

test('no automatic glide if the visitor already scrolled; "Enter the site" glides at any time', async ({ page }) => {
  await page.goto('/en/');
  await expect.poll(async () => (await state(page)).paused, { timeout: 15_000 }).toBe(false);
  await page.evaluate(() => window.scrollTo(0, 120));
  await toEnd(page);
  await page.waitForTimeout(3500);
  expect(await page.evaluate(() => scrollY)).toBeLessThan(200);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('[data-film-enter]').click();
  await expect.poll(() => page.evaluate(() => scrollY), { timeout: 5_000 }).toBeGreaterThan(800);
});

test('pause, play, replay and sound are real buttons that do what they say', async ({ page }) => {
  await page.goto('/en/');
  await toFilm(page);
  const toggle = page.locator('[data-film-toggle]');
  await expect.poll(async () => (await state(page)).paused, { timeout: 15_000 }).toBe(false);
  await expect(toggle).toHaveAttribute('aria-label', 'Pause');
  await toggle.click();
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  await expect(toggle).toHaveAttribute('aria-label', 'Play');
  await toggle.click();
  await expect.poll(async () => (await state(page)).paused).toBe(false);
  await page.waitForTimeout(1500);
  await page.locator('[data-film-replay]').click();
  await expect.poll(async () => (await state(page)).t).toBeLessThan(1.2);
  const sound = page.locator('[data-film-sound]');
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await expect(sound).toContainText('Sound on');
  expect((await state(page)).muted).toBe(false);
});

test('it pauses off-screen, resumes on return, and a user pause is respected', async ({ page }) => {
  await page.goto('/en/');
  await toFilm(page);
  await expect.poll(async () => (await state(page)).paused, { timeout: 15_000 }).toBe(false);
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await expect.poll(async () => (await state(page)).paused).toBe(true);
  await toFilm(page);
  await expect.poll(async () => (await state(page)).paused).toBe(false);
  await page.locator('[data-film-toggle]').click();
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
  await toFilm(page);
  await page.waitForTimeout(1200);
  expect((await state(page)).paused).toBe(true);
});

test('with reduced motion it never autoplays; the "Play the film" button starts it', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 1000 } });
  const page = await ctx.newPage();
  await page.goto('/en/');
  await toFilm(page);
  const big = page.locator('[data-film-big]');
  await expect(big).toBeVisible();
  await page.waitForTimeout(1500);
  expect((await state(page)).paused).toBe(true);
  await big.click();
  await expect.poll(async () => (await state(page)).paused, { timeout: 15_000 }).toBe(false);
  await expect(big).toBeHidden();
  await toEnd(page);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => scrollY)).toBeLessThan(200);
  await ctx.close();
});

test('on a phone it loads the 720p files, keeps named icon buttons and does not overflow', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await page.goto('/en/');
  await toFilm(page);
  await expect.poll(async () => (await state(page)).sources.length, { timeout: 15_000 }).toBe(2);
  expect((await state(page)).sources).toEqual(['/media/pax-film-720.webm', '/media/pax-film-720.mp4']);
  for (const name of ['Replay', 'Sound']) await expect(page.getByRole('button', { name })).toBeVisible();
  await expect(page.locator('[data-film] .film__lbl').first()).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await ctx.close();
});

test('Persian and French pages carry their own labels and caption', async ({ page }) => {
  await page.goto('/fa/');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(page.locator('[data-film-replay]')).toHaveAttribute('aria-label', 'پخش دوباره');
  await expect(page.locator('[data-film] .film__caption')).toContainText('به زبان انگلیسی');
  await expect(page.locator('[data-film-enter]')).toContainText('ورود به سایت');
  await page.goto('/fr/');
  await expect(page.locator('[data-film-replay]')).toHaveAttribute('aria-label', 'Revoir');
  await expect(page.locator('[data-film] .film__caption')).toContainText('en anglais');
  await expect(page.locator('[data-film-enter]')).toContainText('Entrer sur le site');
});
