/* The auditor's crawl, shared by the web app and the owner console (ADR-051). A page is opened and every button, tab
   and in-app link inside its main area is pressed, one by one. After each press: no part of the page fails to draw,
   the browser throws no error, a dialog that opens has a title and closes with Escape. Returns the problems found. */
import type { Page } from '@playwright/test';

export interface Problem { page: string; control: string; problem: string }
/* controls that leave the app, sign out or download are not pressed */
const SKIP = /^(Sign out|Log out|Download|CSV|Print|Export|Lock|Delete company|Offboard)/i;

export async function crawl(page: Page, path: string, open: (p: Page, path: string) => Promise<void>): Promise<{ controls: number; problems: Problem[] }> {
  const errors: string[] = [];
  const crashes: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && /failed to draw/.test(m.text())) crashes.push(m.text().split('\n').slice(0, 2).join(' ').slice(0, 220)); });
  const failed = () => page.locator('[data-boundary="failed"]').count();
  const problems: Problem[] = [];
  await open(page, path);
  if (await failed()) problems.push({ page: path, control: '(page)', problem: `the page fails to draw: ${crashes.at(-1) ?? ''}` });
  if (errors.length) problems.push({ page: path, control: '(page)', problem: `browser error: ${errors.join(' | ').slice(0, 200)}` });
  // DEF-018: two landmarks of the same kind need different names, or a screen reader (and a test) cannot tell them apart
  const landmarks = await page.locator('nav, aside, header, footer, main, [role="navigation"], [role="region"]').evaluateAll((els) =>
    els.map((e) => `${e.getAttribute('role') ?? e.tagName.toLowerCase()}:${e.getAttribute('aria-label') ?? ''}`).filter((k) => !k.endsWith(':')));
  for (const k of new Set(landmarks.filter((k, i) => landmarks.indexOf(k) !== i)))
    problems.push({ page: path, control: '(page)', problem: `two landmarks share the name ${k}` });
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
    if (!(await loc.count())) await open(page, path);
    if (!(await loc.count()) || !(await loc.isVisible()) || !(await loc.isEnabled())) continue;
    errors.length = 0;
    try { await loc.click({ timeout: 3000 }); } catch (e) { problems.push({ page: path, control: c.name, problem: `cannot be pressed: ${(e as Error).message.split('\n')[0]}` }); continue; }
    await page.waitForTimeout(300);
    if (errors.length) problems.push({ page: path, control: c.name, problem: `browser error: ${errors.join(' | ').slice(0, 200)}` });
    if (await failed()) { problems.push({ page: path, control: c.name, problem: `a part of the page fails to draw: ${crashes.at(-1) ?? ''}` }); await open(page, path); continue; }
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
  return { controls: controls.length, problems };
}
