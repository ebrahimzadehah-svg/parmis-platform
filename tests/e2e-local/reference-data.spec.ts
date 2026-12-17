/* RD-1: the library's execution reference data. The smart quantity field reads market names and offers their meanings
   (several are never guessed), shows the weight with its trace live; a piece needs its length, a plate has no weight per
   metre; the sections table per family with kg/m and paint surface (dataset version); the unit converter within one kind.
   Persian: digits and the Persian comma. */
import { expect, test } from '@playwright/test';

test('reference data: the smart field reads «اچ ۲۰، ۱۴ شاخه ۱۲ متری», offers HE-B/HE-A/HE-M and weighs the chosen one', async ({ page }) => {
  await page.goto('/?lang=en#/library?view=reference');
  const f = page.locator('[data-quantity-field]');
  const input = f.locator('[data-quantity-input]');
  await input.fill('اچ ۲۰، ۱۴ شاخه ۱۲ متری');
  await expect(f.locator('[data-quantity-candidate]')).toHaveText(['HE-B 200', 'HE-A 200', 'HE-M 200']);
  await expect(f.locator('[data-quantity-pick]')).toBeVisible();
  await expect(f.locator('[data-quantity-result]')).toHaveCount(0);
  await f.locator('[data-quantity-candidate="HE-B 200"]').click();
  await expect(f.locator('[data-quantity-candidate="HE-B 200"]')).toHaveAttribute('aria-selected', 'true');
  const r = f.locator('[data-quantity-result]');
  const kg = Number(await r.getAttribute('data-quantity-result'));
  expect(kg).toBeGreaterThan(14 * 12 * 61.0); expect(kg).toBeLessThan(14 * 12 * 61.6);
  await expect(r.locator('[data-quantity-trace]')).toContainText('from HE-B 200');
  await expect(r.locator('[data-quantity-trace]')).toContainText('version 1');
  await expect(r).toContainText('paint surface ≈');
  /* one meaning is taken without a choice; rebar by d²/162 */
  await input.fill('میلگرد ۱۶ ۱۲۰ متر');
  await expect(f.locator('[data-quantity-candidates]')).toHaveCount(0);
  await expect(f.locator('[data-quantity-result]')).toHaveAttribute('data-quantity-result', '189.6');
  /* a piece needs its length; a plate has no weight per metre; an unknown name */
  await input.fill('میلگرد ۱۶ ۱۰ شاخه');
  await expect(f.locator('[data-quantity-issue="piece-length"]')).toBeVisible();
  await input.fill('ورق ۱۰ ۵ متر');
  await expect(f.locator('[data-quantity-issue="no-weight"]')).toBeVisible();
  await input.fill('ورق ۱۰ ۲ مترمربع');
  await expect(f.locator('[data-quantity-result]')).toHaveAttribute('data-quantity-result', '157');
  await input.fill('سیمان پرتلند');
  await expect(f.locator('[data-quantity-unknown]')).toBeVisible();
  await input.fill('تیرآهن ۲۰');
  await expect(f.locator('[data-quantity-issue="no-quantity"]')).toBeVisible();
});

test('reference data: sections per family with kg/m and paint, search; units within one kind', async ({ page }) => {
  await page.goto('/?lang=en#/library?view=reference');
  await expect(page.locator('[data-reference-version]')).toHaveText('Data version 1');
  await expect(page.locator('[data-reference-row="IPE 200"] [data-reference-kgm]')).toHaveText('22.36');
  await page.getByRole('radio', { name: 'L', exact: true }).click();
  await page.locator('[data-reference-search]').fill('60×60');
  const rows = page.locator('[data-reference-row]');
  await expect(rows.first()).toHaveAttribute('data-reference-row', /^L 60×60×/);
  expect(await rows.evaluateAll((r) => r.every((x) => x.getAttribute('data-reference-row')!.startsWith('L 60×60×')))).toBe(true);
  /* units */
  await expect(page.locator('[data-units-result]')).toHaveAttribute('data-units-result', '0.3048');
  await page.locator('[data-units-to]').selectOption('kg');
  await expect(page.locator('[data-units-result]')).toHaveText('These units are not of the same kind');
  await page.locator('[data-units-from]').selectOption('t');
  await page.locator('[data-units-amount]').fill('2.5');
  await expect(page.locator('[data-units-result]')).toHaveAttribute('data-units-result', '2500');
  /* AUD #22: gauge and absolute pressure are not converted into one another; a temperature difference has no offset */
  await page.locator('[data-units-from]').selectOption('barg');
  await page.locator('[data-units-to]').selectOption('bara');
  await expect(page.locator('[data-units-result]')).toHaveAttribute('data-units-result', 'basis');
  await expect(page.locator('[data-units-result]')).toContainText('atmospheric pressure');
  await page.locator('[data-units-to]').selectOption('psig');
  await page.locator('[data-units-amount]').fill('10');
  await expect(page.locator('[data-units-result]')).toHaveAttribute('data-units-result', '145.03773773');
  await expect(page.locator('[data-units-result]')).toContainText('psi(g)');
  await page.locator('[data-units-from]').selectOption('dc');
  await page.locator('[data-units-to]').selectOption('df');
  await expect(page.locator('[data-units-result]')).toHaveAttribute('data-units-result', '18');
  await expect(page.locator('[data-units-to] option[value="df"]')).toHaveText('Δ°F');
});

test('reference data in Persian: Persian digits and the Persian comma, no dot beside a Persian digit', async ({ page }) => {
  await page.goto('/?lang=fa#/library?view=reference');
  const f = page.locator('[data-quantity-field]');
  await f.locator('[data-quantity-input]').fill('میلگرد ۱۶ ۱۲۰ متر');
  const text = await f.locator('[data-quantity-result]').innerText();
  expect(text).toContain('۱۸۹٫۶');
  expect(text).toContain('،');
  expect(/[۰-۹]\s*·|·\s*[۰-۹]/.test(text)).toBe(false);
});
