/* The nonconformity through its whole lifecycle in the page (ADR-051; TRACEABILITY_QUALITY Q-05, Q-06): the
   next-action card proposes the disposition, someone other than its author approves it, the work is done and verified
   on site, the close waits for the cause, then the nonconformity closes. */
import { expect, test, type Page } from '@playwright/test';

const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}/v1`;
const card = (page: Page) => page.locator('section[data-next-action]');
const rail = (page: Page) => page.getByRole('navigation', { name: 'Where the nonconformity stands' });
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
async function step(page: Page, title: string, button: string, fill?: (p: Page) => Promise<void>) {
  await expect(card(page).getByRole('heading', { name: title })).toBeVisible();
  await card(page).getByRole('button', { name: button }).click();
  const dlg = page.getByRole('dialog');
  await expect(dlg).toBeVisible();
  if (fill) await fill(page);
  await dlg.locator('button[type="submit"]').click();
  await expect(dlg).toBeHidden();
}

test.beforeEach(async ({ request }) => { expect((await request.post(`${MOCK}/__e2e/ncr/reset`)).status()).toBe(204); });

test('a nonconformity is proposed, approved by someone else, done, verified, and closed once its cause is recorded', async ({ page }) => {
  await page.goto('/?lang=en#/quality/ncr/n9');
  await expect(page.getByRole('heading', { level: 1, name: 'Concrete cover below the drawing at slab level 4' })).toBeVisible();
  await expect(page.locator('header').getByText('Not decided yet')).toBeVisible();
  await expect(rail(page).locator('[aria-current="step"]')).toContainText('Open');
  await shot(page, 'ncr-01-open');

  await step(page, 'Propose a disposition', 'Propose the disposition', async (p) => { await p.getByRole('dialog').getByLabel('Disposition').selectOption('rework'); });
  await expect(rail(page).locator('[aria-current="step"]')).toContainText('Disposition proposed');
  await step(page, 'Approve or reject the proposal', 'Approve the disposition');
  await step(page, 'Carry out the disposition', 'Mark as done');
  await step(page, 'Verify on site', 'Verify');

  /* the close waits for the cause: the card says so and leads to the form */
  await expect(card(page).getByRole('heading', { name: 'Close the nonconformity' })).toBeVisible();
  await expect(card(page)).toHaveAttribute('data-next-action', 'blocked');
  await expect(card(page).getByRole('button', { name: 'Close', exact: true })).toHaveCount(0);
  await shot(page, 'ncr-02-cause-missing');
  await card(page).getByTestId('next-primary').click();
  await page.getByRole('dialog').getByLabel('Cause').fill('Spacers of 30 mm used instead of 50 mm; the delivery was not checked against the drawing');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();

  await expect(card(page)).toHaveAttribute('data-next-action', 'ready');
  await step(page, 'Close the nonconformity', 'Close');
  await expect(card(page).getByRole('heading', { name: 'Nonconformity closed' })).toBeVisible();
  await expect(rail(page).locator('[aria-current="step"]')).toHaveCount(0);
  await expect(page.locator('header').getByText('Rework to the requirement')).toBeVisible();
  await shot(page, 'ncr-03-closed');
});
