/* Navigation audit of the incident case (ADR-051; the owner, 1405/09/08: "check everything one by one, like a software
   auditor"). Every link and button that leads somewhere is clicked, and the test checks that the right tab opens,
   that its target is on the screen (not the top of the page), that dialogs open and close, and that no part of the
   page fails to draw. */
import { expect, test, type Page } from '@playwright/test';

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}/v1`;
const B = `${MOCK}/hse/incidents/e1`;
/* where each link must lead: the tab, and whether a dialog opens on top */
const TARGET: Record<string, { tab: string; dialog?: string }> = {
  'People affected': { tab: 'People affected', dialog: 'People affected' },
  Classification: { tab: 'Classification', dialog: 'Classification' },
  'Report details': { tab: 'Overview', dialog: 'any' },
  'Investigation › Overview and team': { tab: 'Investigation' },
  'Investigation › Causes': { tab: 'Investigation' },
  'Investigation › Report': { tab: 'Investigation' },
  Actions: { tab: 'Actions' },
  Reporting: { tab: 'Reporting' },
};
const tabs = (page: Page) => page.getByRole('radiogroup', { name: 'Overview' });
const activeTab = (page: Page) => tabs(page).locator('[role="radio"][aria-checked="true"]');
/* the target is brought to the top of the screen, and the page moved */
async function landed(page: Page, what: string) {
  /* a jump to the procedure lands on the stage itself, any other on the tab bar */
  const onProcedure = /^Procedure/.test((await activeTab(page).innerText()).trim());
  const target = onProcedure ? page.locator('li[id^="stage-"]:has([data-stage-sheet])').first() : page.locator('#case-tabs');
  const measure = () => target.evaluate((el) => {
    let sc: Element | null = el.parentElement;
    while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
    const box = sc ?? document.scrollingElement!;
    const r = el.getBoundingClientRect();
    return { top: r.top, h: innerHeight, scrolled: box.scrollTop, atMax: box.scrollTop + box.clientHeight >= box.scrollHeight - 2 };
  });
  /* the jump scrolls smoothly: wait until it has arrived (up to 5 s) instead of measuring once after a fixed 200 ms (DEF-051) */
  await expect.poll(async () => { const x = await measure(); return x.top > -10 && x.top < x.h * 0.25 && x.scrolled > 100; }, { timeout: 5000 }).toBe(true).catch(() => undefined);
  const m = await measure();
  expect(m.top, `${what}: tab bar on screen`).toBeGreaterThan(-10);
  expect(m.top, `${what}: target brought to the top of the screen`).toBeLessThan(m.h * 0.25);
  expect(m.scrolled, `${what}: the page moved down`).toBeGreaterThan(100);
}
async function toTop(page: Page) { await page.locator('#case-tabs').evaluate((el) => { let sc: Element | null = el.parentElement; while (sc && !(sc.scrollHeight > sc.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement; (sc ?? document.scrollingElement!).scrollTop = 0; }); }
async function openStage(page: Page, id: string) {
  await tabs(page).getByRole('radio', { name: 'Procedure' }).click();
  const card = page.locator(`#stage-${id}`);
  await card.scrollIntoViewIfNeeded();
  await card.locator('span.text-base').first().click();
}

test.beforeEach(async ({ request }) => {
  await request.post(`${MOCK}/__e2e/reset`);
  await request.put(`${B}/persons`, { data: { persons: [{ person: 'Fitter A', employer: 'subcontractor', injuryClass: 'medical', nature: 'fracture' }], expectedVersion: 1 } });
  await request.post(`${B}/step`, { data: { step: 'assess', expectedVersion: 2 } });
  await request.post(`${B}/step`, { data: { step: 'start-investigation', expectedVersion: 3 } });
});

test('every "where it is done" link of every procedure stage lands on its target', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?lang=en#/hse/inc/e1');
  await tabs(page).getByRole('radio', { name: 'Procedure' }).click();
  const ids = await page.locator('li[id^="stage-"]').evaluateAll((els) => els.map((e) => e.id.slice('stage-'.length)));
  expect(ids.length).toBeGreaterThan(8);
  let clicked = 0;
  for (const id of ids) {
    await openStage(page, id);
    const sheet = page.locator(`[data-stage-sheet="${id}"]`);
    if (!(await sheet.count())) continue; /* a skipped stage shows no sheet */
    const labels = [...new Set((await sheet.getByRole('button').allInnerTexts()).map((x) => x.trim()).filter((x) => TARGET[x]))];
    for (const label of labels) {
      await openStage(page, id);
      await page.locator(`[data-stage-sheet="${id}"]`).getByRole('button', { name: label, exact: true }).first().click();
      const want = TARGET[label]!;
      if (want.dialog) {
        const dlg = page.getByRole('dialog');
        await expect(dlg, `${id} › ${label}: dialog`).toBeVisible();
        if (want.dialog !== 'any') await expect(dlg.getByRole('heading').first()).toHaveText(want.dialog);
        await page.keyboard.press('Escape');
        await expect(dlg).toBeHidden();
      }
      await expect(activeTab(page), `${id} › ${label}: tab`).toHaveText(new RegExp(`^${want.tab}`));
      await landed(page, `${id} › ${label}`);
      await expect(page.locator('[data-boundary="failed"]')).toHaveCount(0);
      clicked++;
    }
  }
  expect(clicked, 'links clicked').toBeGreaterThan(10);
  expect(errors).toEqual([]);
});

test('every link of the next-action card, the procedure strip and every tab work', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?lang=en#/hse/inc/e1');
  const card = page.locator('section[data-next-action]');
  await expect(card).toBeVisible();
  const opens = card.getByRole('button', { name: 'Open' });
  const n = await opens.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    await toTop(page);
    await card.getByRole('button', { name: 'Open' }).nth(i).click();
    if (await page.getByRole('dialog').count()) { await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toBeHidden(); }
    await landed(page, `next-action item ${i + 1}`);
  }
  await toTop(page);
  await card.getByTestId('next-primary').click();
  await landed(page, 'next-action primary button');

  /* the procedure strip under the card opens the procedure on the stage in progress */
  await toTop(page);
  await page.getByRole('button', { name: /^Procedure: / }).click();
  await expect(activeTab(page)).toHaveText(/^Procedure/);
  await landed(page, 'procedure strip');

  /* each stage named in the strip opens that stage (not the first open one) */
  for (const name of ['Preliminary investigation', 'Reporting obligations assessed']) {
    await toTop(page);
    await page.getByRole('list', { name: 'Procedure' }).first().getByRole('button', { name, exact: true }).click();
    await expect(page.locator('li[id^="stage-"]:has([data-stage-sheet])')).toContainText(name);
    await landed(page, `strip › ${name}`);
  }

  /* each tab draws without failing */
  for (const name of await tabs(page).getByRole('radio').allInnerTexts()) {
    await tabs(page).getByRole('radio', { name: name.trim() }).click();
    await expect(activeTab(page)).toHaveText(name.trim());
    await expect(page.locator('[data-boundary="failed"]'), `tab ${name}`).toHaveCount(0);
  }
  /* the edit button of the header opens its dialog */
  await toTop(page);
  await page.locator('header').getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
});
