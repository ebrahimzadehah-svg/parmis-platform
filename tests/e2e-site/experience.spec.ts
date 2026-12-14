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

test('the approved site progress fills its bar at its point in the scroll (values from the engine)', async ({ page }) => {
  await page.goto('/en/');
  const ctl = page.locator('#xp-controls');
  const [from, to] = await ctl.evaluate((el) => [el.dataset.updFrom, el.dataset.updTo]);
  expect(Number(to) - Number(from)).toBe(9);
  const pct = page.locator('#xp-controls [data-upd-pct]');
  await go(page, 'xp-controls', 0.4);
  await expect(pct).toHaveText(from!);
  await go(page, 'xp-controls', 0.75);
  await expect(pct).toHaveText(to!);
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

/* Website audit 1405/09/23 §9: the interactive schedule — real controls on the engine-calculated EPC project. */
test('interactive schedule: outline levels, expand/collapse, select an activity, follow its logic, toggles, DCMA, reset', async ({ page }) => {
  await page.goto('/en/');
  const demo = page.locator('#xp-controls-try');
  await demo.scrollIntoViewIfNeeded();
  const visibleRows = () => demo.locator('tbody tr:not([hidden])').count();
  const l2 = await visibleRows();
  await demo.getByRole('button', { name: '3', exact: true }).click();
  await expect(demo.getByRole('button', { name: '3', exact: true })).toHaveAttribute('aria-pressed', 'true');
  const l3 = await visibleRows();
  expect(l3).toBeGreaterThan(l2);
  await demo.getByRole('button', { name: 'All', exact: true }).click();
  expect(await visibleRows()).toBe(await demo.locator('tbody tr').count());
  await demo.getByRole('button', { name: '1', exact: true }).click();
  expect(await visibleRows()).toBeLessThan(l2);
  // expand one phase with its twist button
  const eng = demo.getByRole('button', { name: 'Expand Engineering' });
  await eng.click();
  await expect(demo.getByRole('button', { name: 'Collapse Engineering' })).toHaveAttribute('aria-expanded', 'true');
  await expect(demo.locator('tr[data-id="E.PI"]')).toBeVisible();
  // select an activity (revealed through the WBS) and read the engine's figures
  await demo.getByRole('button', { name: 'All', exact: true }).click();
  await demo.locator('tr[data-id="C.30.20"] [data-select]').click();
  const info = demo.locator('[data-info]');
  await expect(info).toContainText('Steel erection PR-01…PR-05');
  await expect(info).toContainText('Total float');
  await expect(info).toContainText('Baseline finish');
  await expect(demo.locator('tr[data-id="C.30.10"]')).toHaveClass(/is-pred/);
  await info.getByRole('button', { name: /^C\.30\.30/ }).click();
  await expect(info).toContainText('Rack piping erection');
  await expect(demo.locator('tr[data-id="C.30.30"]')).toHaveClass(/is-sel/);
  // toggles
  const bl = demo.locator('tr[data-id="C.30.30"] .bl');
  await expect(bl).toBeVisible();
  await demo.getByRole('button', { name: 'Baseline' }).click();
  await expect(bl).toBeHidden();
  await demo.getByRole('button', { name: 'Critical path' }).click();
  await expect(demo).not.toHaveClass(/xsd--crit/);
  // DCMA list
  const dcma = demo.locator('[data-dcma-toggle]');
  await dcma.click();
  await expect(dcma).toHaveAttribute('aria-expanded', 'true');
  await expect(demo.locator('.xsd__dcma li')).toHaveCount(14);
  // reset
  await demo.getByRole('button', { name: 'Reset' }).click();
  await expect(bl).toHaveCount(1);
  await expect(demo).toHaveClass(/xsd--bl/);
  await expect(demo).toHaveClass(/xsd--crit/);
  await expect(info).toContainText('Select an activity');
  expect(await visibleRows()).toBe(l2);
});

/* Website audit §10: modules individually selectable, true status, real designed connections, link to the module page;
   the enterprise model (company-core) shown beyond projects. */
test('modules: select one to see its status, scope, real connections and page; planned modules look planned', async ({ page }) => {
  await page.goto('/en/');
  const sec = page.locator('#xp-modules');
  await sec.scrollIntoViewIfNeeded();
  await sec.locator('[data-mod="procurement"]').click();
  const info = sec.locator('[data-minfo]');
  await expect(info).toContainText('PAX Procurement');
  await expect(info).toContainText('In development');
  await expect(info).toContainText('to Finance');
  await expect(info.getByRole('link', { name: /Open the module page/ })).toHaveAttribute('href', '/en/modules/procurement/');
  await sec.locator('[data-mod="risk"]').click();
  await expect(info).toContainText('PAX Risk');
  await expect(info.locator('small[data-s="planned"]')).toHaveText('Planned');
  await expect(sec.locator('.xm__node.is-planned')).toHaveCount(1);
  await expect(sec.locator('.xm__node.is-focus text')).toHaveText('Risk');
  // labels never overlap, even with every module on
  const off = await sec.locator('[data-mod][aria-pressed="false"]').evaluateAll((cs) => cs.map((c) => (c as HTMLElement).dataset.mod!));
  for (const slug of off) await sec.locator(`[data-mod="${slug}"]`).click();
  const boxes = await sec.locator('.xm__node text').evaluateAll((ts) => ts.map((t) => t.getBoundingClientRect()).map((r) => [r.left, r.top, r.right, r.bottom]));
  expect(boxes.length).toBe(20);
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
    const [a, b] = [boxes[i], boxes[j]];
    expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], `labels ${i} and ${j} overlap`).toBe(false);
  }
  await expect(page.locator('.xo')).toContainText('Operational units');
});

/* Website audit §9: the daily report demo — validation, submit, approve (the schedule's 71 % → 80 %), return. */
test('daily report demo: invalid input is explained, submit reaches project controls, approve moves the activity 71 → 80 %', async ({ page }) => {
  await page.goto('/en/');
  const d = page.locator('#xp-field-try');
  await d.scrollIntoViewIfNeeded();
  const qty = d.getByLabel('Quantity today (t)');
  await qty.fill('500');
  await d.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(d.locator('[data-err="qty"]')).toBeVisible();
  await expect(qty).toHaveAttribute('aria-invalid', 'true');
  await expect(qty).toBeFocused();
  await expect(d.locator('[data-card]')).toBeHidden();
  await qty.fill('38');
  await d.getByRole('button', { name: 'Submit for approval' }).click();
  await expect(d.locator('[data-err="qty"]')).toBeHidden();
  await expect(d.locator('[data-status]')).toHaveText('Waiting for approval');
  await expect(d.locator('[data-kv]')).toContainText('440'); // (24 + 8 + 12) people × 10 h
  await d.getByRole('button', { name: 'Approve' }).click();
  await expect(d.locator('[data-status]')).toHaveText('Approved · schedule updated');
  await expect(d.locator('[data-prog-label]')).toHaveText('Activity progress: 71% → 80%');
  // the same figure as the schedule chapter (engine output)
  const [from, to] = await page.locator('#xp-controls').evaluate((el) => [el.dataset.updFrom, el.dataset.updTo]);
  expect([from, to]).toEqual(['71', '80']);
  await d.getByRole('button', { name: 'Start again' }).click();
  await expect(d.locator('[data-card]')).toBeHidden();
  await d.getByRole('button', { name: 'Submit for approval' }).click();
  await d.getByRole('button', { name: 'Return' }).click();
  await expect(d.locator('[data-status]')).toHaveText('Returned to site');
  await expect(d.getByRole('button', { name: 'Correct and resubmit' })).toBeVisible();
});

/* Website audit §9: cost explorer (PAX cost breakdown + engine progress) and inspection → nonconformance workflow. */
test('cost explorer: select an account, see its earned value, CPI, EAC and the operational records behind it', async ({ page }) => {
  await page.goto('/en/');
  const d = page.locator('#xp-finance-try');
  await d.scrollIntoViewIfNeeded();
  await expect(d.locator('[data-panel="C"]')).toBeVisible();
  await d.locator('[data-acc="P"]').click();
  await expect(d.locator('[data-acc="P"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(d.locator('[data-panel="C"]')).toBeHidden();
  const p = d.locator('[data-panel="P"]');
  await expect(p).toBeVisible();
  await expect(p).toContainText('PO-2026-0418');
  await expect(p).toContainText('GRN-2026-1102');
  await expect(p.locator('dd').nth(1)).toHaveText(/^\d\.\d\d$/); // CPI from EV ÷ AC
});

test('inspection: a failed item raises a nonconformance that moves step by step to closed; all-pass raises none', async ({ page }) => {
  await page.goto('/en/');
  const d = page.locator('#xp-hse-try');
  await d.scrollIntoViewIfNeeded();
  await d.getByRole('button', { name: 'Complete inspection' }).click();
  await expect(d.locator('[data-st]')).toHaveText('NCR-2026-0187 · Open');
  for (const step of ['Assign corrective action', 'Mark action completed', 'Verify and close']) await d.getByRole('button', { name: step }).click();
  await expect(d.locator('[data-st]')).toHaveText('NCR-2026-0187 · Closed');
  await expect(d.locator('[data-step].done')).toHaveCount(4);
  await expect(d.locator('[data-next]')).toBeHidden();
  await d.getByRole('button', { name: 'Start again' }).click();
  await d.getByRole('radiogroup', { name: 'Toe boards fitted' }).getByRole('radio', { name: 'Pass' }).check();
  await d.getByRole('button', { name: 'Complete inspection' }).click();
  await expect(d.locator('[data-st]')).toHaveText('Passed');
  await expect(d.locator('[data-steps]')).toBeHidden();
});

/* Website audit §15: reduced motion shows complete, readable chapters — no headline, lead or step left invisible by a
   "final frame" (several used to fade out at p = 1). */
test('reduced motion: every chapter headline, lead and step list is visible', async ({ browser }) => {
  const ctx = await browser.newContext({ reducedMotion: 'reduce', viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto('/en/');
  const hidden = await page.evaluate(() => {
    const out: string[] = [];
    const sel = '.xp section h2, .xp section h3, .xp section .xp-lead, .xp section .xp-kicker, .xs__steps li';
    for (const el of document.querySelectorAll<HTMLElement>(sel)) {
      let o = 1; let n: HTMLElement | null = el;
      while (n && !n.matches('body')) { const cs = getComputedStyle(n); o *= Number(cs.opacity); if (cs.visibility === 'hidden' || cs.display === 'none') o = 0; n = n.parentElement; }
      const r = el.getBoundingClientRect();
      if (o < 0.95 || r.width === 0) out.push(`${el.closest('section')?.id}: ${el.tagName}.${el.className} "${el.textContent!.trim().slice(0, 30)}" opacity ${o.toFixed(2)}`);
    }
    return out;
  });
  expect(hidden, hidden.join('\n')).toEqual([]);
  await ctx.close();
});

/* Website audit §11: on phones the chapter strip does not keep covering the content — it steps away while reading down
   and returns on the way up; no page-wide horizontal overflow at 320 px. */
test('phones: the chapter strip steps away when scrolling down, returns when scrolling up; nothing overflows at 320 px', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.goto('/en/');
  const nav = page.locator('[data-xp-nav]');
  await page.evaluate(() => scrollTo({ top: 1200, behavior: 'instant' }));
  await page.evaluate(() => scrollTo({ top: 1600, behavior: 'instant' }));
  await expect(nav).toHaveClass(/xp-nav--away/);
  await page.evaluate(() => scrollTo({ top: 1300, behavior: 'instant' }));
  await expect(nav).not.toHaveClass(/xp-nav--away/);
  for (const id of ['xp-controls-try', 'xp-field-try', 'xp-finance-try', 'xp-hse-try', 'xp-modules']) {
    await page.locator(`#${id}`).scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => document.documentElement.scrollWidth), id).toBeLessThanOrEqual(320);
  }
  await ctx.close();
});
