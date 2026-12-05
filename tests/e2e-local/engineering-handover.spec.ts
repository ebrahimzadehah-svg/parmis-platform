import { expect, test } from '@playwright/test';

/* E-2d (ADR-089): the handover in the browser, against the mock whose rules are the real domain (@pax/domain
   engineering-handover). The sample drawing A-ST-DWG-001 is approved for construction but not as built; the
   specification A-ME-SPC-002 waits for the client. */

test.beforeEach(async ({ request, baseURL }) => { await request.post(`${baseURL}/api/v1/__e2e/eng/reset`); });

test('readiness: the drawing lacks its as-built, the specification its approval; nothing ready, no book; once as built, a book compiled with its index and issued', async ({ page, request, baseURL }) => {
  await page.goto('/?lang=en#/eng?view=handover');
  await expect(page.getByRole('navigation', { name: 'Engineering sections' }).getByRole('button', { name: 'Handover', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.locator('[data-ho-doc="A-ST-DWG-001"] [data-gap="as-built-missing"]')).toBeVisible();
  await expect(page.locator('[data-ho-doc="A-ME-SPC-002"] [data-gap="not-approved"]')).toBeVisible();
  await expect(page.locator('[data-gap-count="as-built-missing"]')).toHaveText('1');
  /* nothing ready: the server refuses the book and says why */
  await page.locator('[data-compile-book]').click();
  let dlg = page.getByRole('dialog');
  await dlg.getByLabel('Title').fill('Structure');
  await dlg.getByRole('button', { name: 'Compile' }).click();
  await expect(dlg).toContainText('No document of this scope is ready for handover yet.');
  /* DEF-066: said once, in the reader's words; no generic line beside it */
  await expect(dlg).not.toContainText('Something went wrong');
  await expect(dlg.getByRole('alert')).toHaveCount(1);
  await dlg.getByRole('button', { name: 'Cancel' }).click().catch(() => page.keyboard.press('Escape'));
  /* the drawing issued as built and approved: ready */
  await request.post(`${baseURL}/api/v1/__e2e/eng/as-built/d1`);
  await page.reload();
  await expect(page.locator('[data-ho-doc="A-ST-DWG-001"]')).toHaveCount(0);
  await expect(page.locator('[data-ho-section="ST"]')).toContainText('100%');
  await page.locator('[data-compile-book]').click();
  dlg = page.getByRole('dialog');
  await dlg.getByLabel('Title').fill('Structure — as built');
  await dlg.getByRole('button', { name: 'Compile' }).click();
  const book = page.locator('[data-ho-book-page="A-HOB-001"]');
  await expect(book).toHaveAttribute('data-state', 'compiled');
  await expect(page.locator('[data-ho-line="A-ST-DWG-001"]')).toContainText('A-ST-DWG-001-1.pdf');
  await expect(page.locator('[data-ho-book-missing]')).toContainText('1 documents');
  await expect(book).toContainText('1 files, 2 KB');
  await expect(page.locator('[data-ho-zip]')).toHaveAttribute('href', /\/handover\/books\/.+\/zip$/);
  /* handed over: to whom and when; then it stays */
  await page.locator('[data-ho-issue]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Handed over' })).toBeDisabled();
  await dlg.getByLabel('Handed over to').fill('Client operations');
  await dlg.getByRole('button', { name: 'Handed over' }).click();
  await expect(book).toHaveAttribute('data-state', 'issued');
  await expect(page.locator('[data-ho-issue]')).toHaveCount(0);
});

test('a document kept out of the handover is not counted', async ({ page }) => {
  await page.goto('/?lang=en#/eng/doc/d2');
  await page.getByRole('button', { name: 'Edit' }).first().click();
  const dlg = page.getByRole('dialog');
  await dlg.locator('[data-not-handed-over]').check();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await page.goto('/?lang=en#/eng?view=handover');
  await expect(page.locator('[data-ho-doc="A-ME-SPC-002"]')).toHaveCount(0);
});

test('in Persian: the handover reads right to left', async ({ page }) => {
  await page.goto('/?lang=fa#/eng?view=handover');
  await expect(page.locator('[data-ho-doc="A-ST-DWG-001"]')).toContainText('چون‌ساخت ندارد');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});

test('on a phone the book keeps its actions in its card, and its size reads unambiguously in Persian', async ({ page, request, baseURL }) => {
  await request.post(`${baseURL}/api/v1/__e2e/eng/as-built/d1`);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/?lang=fa#/eng?view=handover');
  await page.locator('[data-compile-book]').click();
  await page.getByRole('dialog').getByRole('textbox').first().fill('سازه');
  await page.getByRole('dialog').locator('button[type=submit]').click();
  const book = page.locator('[data-ho-book-page="A-HOB-001"]');
  await expect(book).toBeVisible();
  /* every action within its card (the hero's actions wrap instead of running off its edge, where the card cuts them) */
  const hero = book.locator('header').first(); const card = (await hero.boundingBox())!;
  for (const b of await hero.getByRole('button').all()) {
    const r = (await b.boundingBox())!;
    expect(r.x).toBeGreaterThanOrEqual(card.x);
    expect(r.x + r.width).toBeLessThanOrEqual(card.x + card.width);
  }
  /* «۱ فایل، ۲ کیلوبایت», not «۱ · ۲» where the dot reads as a Persian zero */
  await expect(book).toContainText('۱ فایل، ۲ کیلوبایت');
});
