/* The auditor's crawl (ADR-051; the owner, 1405/09/08: "check everything one by one"). Each page is opened and every
   button, tab and in-app link inside it is pressed, one by one. After each press: no part of the page fails to draw,
   the browser throws no error, a dialog that opens has a title and closes with Escape. Every problem is listed with
   its page and control; the list is kept as evidence in test-results/e2e-local/audit-crawl.json.
   It does not judge whether an action did the right thing (the scenario tests do); it finds dead ends and crashes. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { crawl, type Problem } from '../support/crawl';

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const PAGES = ['/hse/inc/e1', '/hse/inc/i1', '/hse', '/hse/lessons', '/hse/lessons/l1', '/hse/lessons/l2', '/hse/validation', '/quality', '/quality/ncr/n1', '/quality/audit/a1',
  '/quality/checklist/c1', '/quality/template/new', '/library', '/library?view=mine', '/finance', '/finance/voucher/v2', '/finance/voucher/new', '/tasks', '/calendars', '/structure', '/forms/s-leave', `/p/${P1}?tab=hse`, `/p/${P1}?tab=quality`];
const report: { page: string; controls: number; problems: Problem[] }[] = [];

async function open(page: Page, path: string) {
  await page.goto(`/?lang=en#${path}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
}

test.beforeAll(async ({ request }) => { await request.post(`http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}/v1/__e2e/reset`); });

for (const path of PAGES) {
  test(`crawl ${path}`, async ({ page }) => {
    test.setTimeout(180_000);
    const r = await crawl(page, path, open);
    report.push({ page: path, ...r });
    expect(r.controls, `${path}: controls found`).toBeGreaterThan(0);
    expect(r.problems, `${path}: problems`).toEqual([]);
  });
}

test.afterAll(() => {
  mkdirSync('test-results/e2e-local', { recursive: true });
  writeFileSync('test-results/e2e-local/audit-crawl.json', JSON.stringify(report, null, 2));
});
