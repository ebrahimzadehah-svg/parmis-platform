/* Printed documents (AUD-002), in the browser with print media, in Persian, French and English: the shared letterhead
   with the legal entity's name and registration number, the page owning its margins (so the browser adds no URL or
   date), and signature boxes for the stages really taken only — a company-wide leave request whose project-manager
   stage was skipped prints no project-manager box, and its HR stage, decided by the fallback, says so. */
import { expect, test } from '@playwright/test';

for (const [lang, legal, pm, fallback] of [
  ['fa', 'شرکت نمونه سازه (سهامی خاص)', 'مدیر پروژه', 'تصمیم با مدیر شرکت'],
  ['en', 'شرکت نمونه سازه (سهامی خاص)', 'Project manager', 'decided by company administrator'],
  ['fr', 'شرکت نمونه سازه (سهامی خاص)', 'Chef de projet', 'décidé par administrateur'],
] as const) {
  test(`leave request printed in ${lang}: letterhead, owned margins, only the stages taken`, async ({ page }) => {
    await page.goto(`/?lang=${lang}#/forms/s-leave`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible({ timeout: 30_000 });
    await page.emulateMedia({ media: 'print' });
    const doc = page.locator('#pax-print');
    await expect(doc).toBeVisible();
    await expect(doc).toHaveAttribute('dir', lang === 'fa' ? 'rtl' : 'ltr');
    await expect(doc.locator('[data-print-legal]')).toHaveText(legal);
    await expect(doc.locator('[data-print-letterhead]')).toContainText('DEMO-12345');
    if (lang !== 'fa') await expect(doc.locator('[data-print-letterhead]')).toContainText('Nemouneh Sazeh Co.');
    await expect(doc.locator('[data-print-meta]')).toContainText('LV-1405-0007');
    /* requester, supervisor and HR: three boxes in one balanced row; no box for the skipped project-manager stage */
    const sig = doc.locator('[data-print-signatures]');
    await expect(sig.locator('[data-print-signature]')).toHaveCount(3);
    await expect(sig).toHaveAttribute('data-columns', '3');
    await expect(sig).not.toContainText(pm);
    await expect(sig.locator('[data-print-signature]').nth(2)).toContainText(fallback);
    /* the page owns its margins: the browser prints no header or footer of its own */
    const css = await doc.locator('style').first().textContent();
    expect(css).toMatch(/@page\s*\{\s*size:\s*A4 portrait;\s*margin:\s*0;/);
    /* nothing of the page around it is printed */
    await expect(page.getByRole('navigation', { name: /Main navigation|ناوبری|navigation principale/i })).toBeHidden();
    await page.screenshot({ path: test.info().outputPath(`print-leave-${lang}.png`), fullPage: true });
  });
}
