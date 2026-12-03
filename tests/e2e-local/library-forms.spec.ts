/* Library C-2 in the browser: forms are an available category; a ready-made form's preview shows its fields (sections
   as headings, required ones marked) in the reader's language, and says it is adopted on first use. */
import { expect, test } from '@playwright/test';

for (const [lang, title, field, note, kind] of [
  ['en', 'Leave request', 'Leave type', 'adopted from PAX automatically the first time', 'Choice'],
  ['fa', 'درخواست مرخصی', 'نوع مرخصی', 'بار اول که کسی در شرکت شما آن را پر کند', 'انتخابی'],
] as const) {
  test(`a library form shows its fields in ${lang}`, async ({ page }) => {
    await page.goto(`/?lang=${lang}#/library`);
    const card = page.locator('[data-library-item="form.leave"]');
    await expect(card).toBeVisible({ timeout: 30_000 });
    await expect(card).toContainText(title);
    await card.getByRole('button').last().click();
    const preview = page.locator('[data-library-preview="form.leave"]');
    await expect(preview).toBeVisible();
    const fields = preview.locator('[data-library-form-fields]');
    await expect(fields).toContainText(field);
    /* the kind of each field in the reader's language, not the internal name */
    await expect(fields).toContainText(kind);
    await expect(fields).not.toContainText('select');
    await expect(fields.locator('li')).toHaveCount(5);
    await expect(preview).toContainText(note);
    await page.screenshot({ path: test.info().outputPath(`library-form-${lang}.png`) });
  });
}
