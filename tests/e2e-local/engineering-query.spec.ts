import { expect, test, type Page } from '@playwright/test';

/* E-2b (ADR-089): technical queries (RFI / TQ) in the browser, against the mock whose rules are the real domain
   (tools/dev/mock-engineering-scenario.mjs, queryRoutes; @pax/domain engineering-query). */

test.beforeEach(async ({ request, baseURL }) => { await request.post(`${baseURL}/api/v1/__e2e/eng/reset`); });

async function newQuery(page: Page, dir: 'internal' | 'outgoing', subject: string) {
  await page.goto('/?lang=en#/eng?view=queries');
  await expect(page.getByRole('navigation', { name: 'Engineering sections' }).getByRole('button', { name: 'Technical queries (RFI)', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.locator('[data-new-query]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Direction').selectOption(dir);
  if (dir === 'outgoing') await dlg.getByLabel('To', { exact: true }).fill('Client engineering');
  await dlg.getByLabel('Subject').fill(subject);
  await dlg.locator('[data-q-question]').fill('At axis C4 the anchor bolts clash with the top rebar. May they move 50 mm?');
  await dlg.getByLabel('Add a document').selectOption({ label: 'A-ST-DWG-001 — نقشه‌ی فونداسیون' });
  await dlg.locator('[data-add-ref]').click();
  await dlg.getByRole('button', { name: dir === 'outgoing' ? 'Save the draft' : 'Raise' }).click();
}

test('site asks engineering: raised and numbered at once against the drawing\'s revision, answered by engineering with a new revision needed, closed; the drawing lists it', async ({ page }) => {
  await newQuery(page, 'internal', 'Anchor bolts clash with rebar');
  const q = page.locator('[data-eng-query="A-RFI-0001"]');
  await expect(q).toHaveAttribute('data-state', 'open');
  await expect(page.locator('[data-ball="us"]')).toBeVisible();
  await expect(page.locator('[data-q-ref="A-ST-DWG-001"]')).toContainText('Rev. 0');
  await page.locator('[data-q-answer]').click();
  let dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.locator('[data-q-answer-input]').fill('Yes, move them 50 mm east.');
  await dlg.locator('[data-q-rev-needed]').check();
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(q).toHaveAttribute('data-state', 'answered');
  await expect(page.locator('[data-revision-needed]')).toBeVisible();
  await expect(page.locator('[data-ball="them"]')).toBeVisible();
  await page.locator('[data-q-close]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-q-propose-on-close]')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Close the query' }).click();
  await expect(q).toHaveAttribute('data-state', 'closed');
  /* the drawing's page lists the query */
  await page.locator('[data-q-ref="A-ST-DWG-001"] a').click();
  await expect(page.locator('[data-doc-queries]')).toContainText('A-RFI-0001');
});

test('a query to the client: a draft until sent, the answer with its cost and 5-day schedule impact, closed proposing one change to project controls', async ({ page, request, baseURL }) => {
  await newQuery(page, 'outgoing', 'Pipe rack height at road crossing');
  await expect(page.locator('[data-eng-query="draft"]')).toBeVisible();
  await page.locator('[data-q-send]').click();
  const q = page.locator('[data-eng-query="A-RFI-0001"]');
  await expect(q).toHaveAttribute('data-state', 'open');
  await expect(page.locator('[data-ball="them"]')).toBeVisible();
  await page.locator('[data-q-answer]').click();
  let dlg = page.getByRole('dialog');
  await dlg.locator('[data-q-answer-input]').fill('Raise the rack to 6.5 m.');
  await dlg.getByLabel('Their letter reference').fill('CL-LTR-0418');
  await dlg.getByLabel('Cost impact').selectOption('yes');
  await dlg.getByLabel('Schedule impact').selectOption('yes');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await dlg.getByLabel('Days').fill('5');
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(page.locator('[data-q-impact]')).toContainText('5 days');
  await page.locator('[data-q-close]').click();
  dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-q-propose-on-close]')).toBeChecked();
  await dlg.getByRole('button', { name: 'Close the query' }).click();
  await expect(page.locator('[data-change-proposed]')).toBeVisible();
  await expect(page.locator('[data-q-propose]')).toHaveCount(0);
  const trends = await (await request.get(`${baseURL}/api/v1/__e2e/eng/trends`)).json();
  expect(trends.items).toEqual([{ ref: 'RFI:A-RFI-0001' }]);
});

test('asking again needs its reason; the register counts whose turn it is', async ({ page }) => {
  await newQuery(page, 'internal', 'Grout thickness');
  await page.locator('[data-q-answer]').click();
  await page.getByRole('dialog').locator('[data-q-answer-input]').fill('25 mm.');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await page.locator('[data-q-reopen]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByRole('button', { name: 'Ask again' })).toBeDisabled();
  await dlg.getByLabel('Why').fill('Which grout type?');
  await dlg.getByRole('button', { name: 'Ask again' }).click();
  await expect(page.locator('[data-eng-query="A-RFI-0001"]')).toHaveAttribute('data-state', 'open');
  await expect(page.locator('[data-q-history]')).toContainText('Which grout type?');
  await page.goto('/?lang=en#/eng?view=queries');
  await expect(page.locator('[data-figure="q-us"]')).toHaveText('1');
  await expect(page.locator('[data-figure="q-them"]')).toHaveText('0');
});

test('in Persian: the register and a query read right to left', async ({ page }) => {
  await newQuery(page, 'internal', 'Anchor bolts');
  await page.goto('/?lang=fa#/eng?view=queries');
  await expect(page.getByRole('button', { name: 'پرسش تازه' })).toBeVisible();
  await expect(page.locator('[data-query="A-RFI-0001"]')).toContainText('داخلی');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
});
