/* DEF-141: in Persian the middle dot « · » set next to Persian digits reads as the Persian zero «۰» («۲ · روز» seen as
   «۲۰ روز»). A line that holds numbers, dates or sizes takes the Persian comma «، » in Persian (fmt.sep / sepOf in
   apps/web/src/lib/format.ts); between plain words the dot may stay. Each page is opened in Persian and its text, and
   the tooltips of its elements, must hold no dot beside a Persian digit. In English the dot stays. */
import { expect, test, type Page } from '@playwright/test';

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const PAGES = ['/', '/hse/inc/i1', '/hse/inc/e1', '/hse/lessons/l1', '/hse/validation', '/quality', '/quality/ncr/n1', '/quality/audit/a1',
  '/finance', '/finance/voucher/v2', '/forms/s-long', '/dr/dr-1', '/eng?view=queries', '/eng?view=incoming', '/eng?view=handover',
  '/tasks', '/inventory/w/w1', `/p/${P1}?tab=quality`, `/p/${P1}?tab=hse`];
/* a dot with a Persian digit (or the Persian percent sign) on either side, a space between or not */
const DOT_BY_DIGIT = /[۰-۹٪]\s?·|·\s?[۰-۹]/;

async function open(page: Page, lang: string, path: string) {
  await page.goto(`/?lang=${lang}#${path}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
}

/** lines of the page (text and tooltips) where a dot stands beside a Persian digit */
async function offenders(page: Page): Promise<string[]> {
  return page.evaluate((src) => {
    const re = new RegExp(src);
    const lines = document.body.innerText.split('\n');
    for (const el of Array.from(document.querySelectorAll('[title], [aria-label]'))) lines.push(el.getAttribute('title') ?? '', el.getAttribute('aria-label') ?? '');
    return lines.filter((l) => re.test(l)).map((l) => l.trim().slice(0, 160));
  }, DOT_BY_DIGIT.source);
}

test.beforeAll(async ({ request, baseURL }) => {
  await request.post(`${baseURL}/api/v1/__e2e/reset`);
  await request.post(`${baseURL}/api/v1/__e2e/eng/reset`);
});

for (const path of PAGES) {
  test(`fa ${path}: no « · » beside a Persian digit`, async ({ page }) => {
    await open(page, 'fa', path);
    await expect(page.locator('body')).toContainText(/[۰-۹]/, { timeout: 20_000 });
    expect(await offenders(page), path).toEqual([]);
  });
}

test('the line of the moment: the Persian comma between time and date in fa, the dot in en', async ({ page }) => {
  await open(page, 'fa', '/');
  const sep = page.locator('[data-now-line] [data-sep]');
  await expect(sep.first()).toHaveText('،');
  await expect(page.locator('[data-now-line]')).not.toContainText('·');
  await open(page, 'en', '/');
  await expect(sep.first()).toHaveText('·');
});

test('an incident in fa: the event line reads «…، ۱۴۰۵/…» with its date, and keeps the dot in en', async ({ page }) => {
  await open(page, 'fa', '/hse/inc/i1');
  await expect(page.locator('body')).toContainText(/، [۰-۹]{4}\/[۰-۹]{2}\/[۰-۹]{2}/);
  await open(page, 'en', '/hse/inc/i1');
  await expect(page.locator('body')).toContainText(/ · \d{1,2} [A-Z][a-z]{2} \d{4}/);
});
