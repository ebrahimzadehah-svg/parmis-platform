/* Printed documents, phase 2 (AUD-002 P2):
   - a long document (a purchase request of 90 items) prints over several A4 pages from Chrome's own PDF engine, its
     table header is set to repeat on every page, rows and the signature block are not split;
   - the leave request's print looks as approved, in Persian, French and English: compared with reference images (the
     print date in the footer is masked). The references are made on the owner's Mac (macOS fonts); other systems skip
     the comparison rather than compare different fonts. Update them deliberately: --update-snapshots. */
import { expect, test } from '@playwright/test';

test('a 90-item purchase request prints over several A4 pages with its table header repeated and its signatures whole', async ({ page }) => {
  await page.goto('/?lang=fa#/forms/s-long');
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
  await page.emulateMedia({ media: 'print' });
  const doc = page.locator('#pax-print');
  await expect(doc.locator('tbody tr')).not.toHaveCount(0);
  /* the rules that make a long document print well, as the browser computes them for print */
  const rules = await doc.evaluate((d) => {
    const items = [...d.querySelectorAll('table:not(.pax-frame)')].find((t) => t.querySelectorAll(':scope > tbody > tr').length >= 90)!;
    const row = items.querySelector('tbody tr')!;
    const sig = d.querySelector('[data-print-signatures]')!;
    return { head: getComputedStyle(items.querySelector('thead')!).display, row: getComputedStyle(row).breakInside, sig: getComputedStyle(sig).breakInside, rows: items.querySelectorAll(':scope > tbody > tr').length };
  });
  expect(rules).toEqual({ head: 'table-header-group', row: 'avoid', sig: 'avoid', rows: 90 });
  /* Chrome's own PDF: A4, several pages */
  const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
  const pages = Number(/\/Count (\d+)/.exec(pdf.toString('latin1'))?.[1] ?? 0);
  expect(pages).toBeGreaterThanOrEqual(3);
  await test.info().attach('purchase-request-90-items.pdf', { body: pdf, contentType: 'application/pdf' });
});

for (const lang of ['fa', 'fr', 'en'] as const) {
  test(`the leave request's print matches its reference in ${lang}`, async ({ page }) => {
    test.skip(process.platform !== 'darwin', 'reference images are made with macOS fonts');
    await page.setViewportSize({ width: 794, height: 1123 });
    await page.goto(`/?lang=${lang}#/forms/s-leave`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    await page.emulateMedia({ media: 'print' });
    const doc = page.locator('#pax-print');
    await expect(doc.locator('[data-print-legal]')).toBeVisible();
    await expect(doc).toHaveScreenshot(`leave-print-${lang}.png`, { mask: [doc.locator('[data-print-footer] span').last()], maxDiffPixelRatio: 0.01, animations: 'disabled' });
  });
}
