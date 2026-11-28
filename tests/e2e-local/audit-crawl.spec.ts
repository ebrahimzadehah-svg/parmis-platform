/* The auditor's crawl (ADR-051; the owner, 1405/09/08: "check everything one by one"). Each page is opened and every
   button, tab and in-app link inside it is pressed, one by one. After each press: no part of the page fails to draw,
   the browser throws no error, a dialog that opens has a title and closes with Escape. Every problem is listed with
   its page and control; the list is kept as evidence in test-results/e2e-local/audit-crawl.json.
   It does not judge whether an action did the right thing (the scenario tests do); it finds dead ends and crashes. */
import { writeFileSync, mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const P1 = '0193aaaa-0000-7000-8000-000000000101';
const PAGES = ['/hse/inc/e1', '/hse/inc/i1', '/hse', '/hse/lessons', '/hse/lessons/l1', '/hse/lessons/l2', '/hse/validation', '/quality', '/quality/ncr/n1', '/quality/audit/a1',
  '/quality/checklist/c1', '/quality/template/new', '/finance', '/finance/voucher/v2', '/finance/voucher/new', '/tasks', '/calendars', `/p/${P1}?tab=hse`, `/p/${P1}?tab=quality`];
/* controls that leave the app or change who is signed in are not pressed */
const SKIP = /^(Sign out|Log out|Download|CSV|Print|Export)/i;

interface Problem { page: string; control: string; problem: string }
const report: { page: string; controls: number; problems: Problem[] }[] = [];

async function open(page: Page, path: string) {
  await page.goto(`/?lang=en#${path}`);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(250);
}
const failed = (page: Page) => page.locator('[data-boundary="failed"]').count();

test.beforeAll(async ({ request }) => { await request.post('http://127.0.0.1:3998/v1/__e2e/reset'); });

for (const path of PAGES) {
  test(`crawl ${path}`, async ({ page }) => {
    test.setTimeout(180_000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    /* what made a part of the page fail (the error boundary logs it) */
    const crashes: string[] = [];
    page.on('console', (m) => { if (m.type() === 'error' && /failed to draw/.test(m.text())) crashes.push(m.text().split('\n').slice(0, 2).join(' ').slice(0, 220)); });
    const problems: Problem[] = [];
    await open(page, path);
    if (await failed(page)) problems.push({ page: path, control: '(page)', problem: `the page fails to draw: ${crashes.at(-1) ?? ''}` });
    await page.screenshot({ path: test.info().outputPath('page.png'), fullPage: true });
    /* the controls of the page, by role and name (stable across re-renders) */
    const controls = await page.locator('main').evaluate((m) => {
      const out: { role: string; name: string }[] = [];
      const seen = new Set<string>();
      for (const el of Array.from(m.querySelectorAll('button, [role="radio"], [role="tab"], a[href^="#"]')) as HTMLElement[]) {
        if (el.offsetParent === null || (el as HTMLButtonElement).disabled) continue;
        const role = el.getAttribute('role') ?? (el.tagName === 'A' ? 'link' : 'button');
        const name = (el.getAttribute('aria-label') ?? el.innerText ?? '').trim().replace(/\s+/g, ' ');
        if (!name || name.length > 80) continue;
        const key = `${role}|${name}`;
        if (!seen.has(key)) { seen.add(key); out.push({ role, name }); }
      }
      return out;
    });
    for (const c of controls) {
      if (SKIP.test(c.name)) continue;
      const before = page.url();
      const loc = page.locator('main').getByRole(c.role as 'button', { name: c.name, exact: true }).first();
      if (!(await loc.count())) { await open(page, path); }
      if (!(await loc.count()) || !(await loc.isVisible()) || !(await loc.isEnabled())) continue;
      errors.length = 0;
      try { await loc.click({ timeout: 3000 }); } catch (e) { problems.push({ page: path, control: c.name, problem: `cannot be pressed: ${(e as Error).message.split('\n')[0]}` }); continue; }
      await page.waitForTimeout(300);
      if (errors.length) problems.push({ page: path, control: c.name, problem: `browser error: ${errors.join(' | ').slice(0, 200)}` });
      if (await failed(page)) { problems.push({ page: path, control: c.name, problem: `a part of the page fails to draw: ${crashes.at(-1) ?? ''}` }); await open(page, path); }
      const dlg = page.getByRole('dialog');
      if (await dlg.count()) {
        const title = (await dlg.first().getByRole('heading').first().innerText().catch(() => '')).trim();
        if (!title) problems.push({ page: path, control: c.name, problem: 'dialog without a title' });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(200);
        if (await page.getByRole('dialog').count()) { problems.push({ page: path, control: c.name, problem: 'dialog does not close with Escape' }); await open(page, path); continue; }
      }
      if (page.url() !== before) await open(page, path);
    }
    report.push({ page: path, controls: controls.length, problems });
    expect(controls.length, `${path}: controls found`).toBeGreaterThan(0);
    expect(problems, `${path}: problems`).toEqual([]);
  });
}

test.afterAll(() => {
  mkdirSync('test-results/e2e-local', { recursive: true });
  writeFileSync('test-results/e2e-local/audit-crawl.json', JSON.stringify(report, null, 2));
});
