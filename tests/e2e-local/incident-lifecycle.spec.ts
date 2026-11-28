/* The HSE incident, the reference case of ADR-051: a fracture reported and wrongly recorded as first aid. The page
   must show the severity as pending, say what is needed next and why it is blocked, lead to the place where it is
   fixed, refuse a fracture as first aid, and move the case on: report → assessment → investigation. */
import { expect, test, type Page } from '@playwright/test';

const MOCK = 'http://127.0.0.1:3998/v1';
const card = (page: Page) => page.locator('section[data-next-action]');
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

test.beforeEach(async ({ request }) => { expect((await request.post(`${MOCK}/__e2e/reset`)).status()).toBe(204); });

test('a fracture recorded as first aid: pending severity, a blocked next action that leads to the fix, then assessment and investigation', async ({ page }) => {
  await page.goto('/?lang=en#/hse/inc/e1');
  await expect(page.getByRole('heading', { level: 1, name: 'Scaffold clamp fell on a fitter’s foot' })).toBeVisible();

  /* provisional: nothing is presented as assessed */
  await expect(page.locator('header').getByText('Pending assessment')).toHaveCount(3);
  await expect(page.getByRole('navigation', { name: 'Where the case stands' }).locator('[aria-current="step"]')).toContainText('Assess');

  /* the next required action says what blocks it */
  await expect(card(page)).toHaveAttribute('data-next-action', 'blocked');
  await expect(card(page).getByRole('heading', { name: 'Assess the incident' })).toBeVisible();
  await expect(card(page).getByText('An outcome is lower than the injury allows')).toBeVisible();
  await expect(card(page).getByText('Safety team')).toBeVisible();
  await shot(page, '01-reported-blocked');

  /* the big button opens the place of the fix */
  await card(page).getByTestId('next-primary').click();
  const dlg = page.getByRole('dialog', { name: 'People affected' });
  await expect(dlg).toBeVisible();
  await expect(dlg.getByRole('alert')).toContainText('never');
  await expect(dlg.getByRole('button', { name: 'Save' })).toBeDisabled();
  await expect(dlg.getByLabel('Outcome').locator('option[value="first-aid"]')).toBeDisabled();
  await shot(page, '02-fracture-refused-as-first-aid');
  await dlg.getByLabel('Outcome').selectOption('medical');
  await expect(dlg.getByRole('alert')).toHaveCount(0);
  await dlg.getByRole('button', { name: 'Save' }).click();
  await expect(dlg).toBeHidden();

  /* now ready; the severity is still advised: confirm it */
  await expect(card(page)).toHaveAttribute('data-next-action', 'ready');
  await expect(card(page).getByText('An outcome is lower than the injury allows')).toHaveCount(0);
  await card(page).locator('li', { hasText: 'Actual and potential severity confirmed' }).getByRole('button', { name: 'Open' }).click();
  const cls = page.getByRole('dialog', { name: 'Classification' });
  await expect(cls).toBeVisible();
  await cls.getByRole('button', { name: 'Save' }).click();
  await expect(cls).toBeHidden();
  await expect(card(page).locator('li', { hasText: 'Actual and potential severity confirmed' }).locator('p.line-through')).toBeVisible();
  await shot(page, '03-ready-to-assess');

  /* the step itself */
  await card(page).getByTestId('next-primary').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Assessment done' }).click();
  await expect(card(page).getByRole('heading', { name: 'Start the investigation' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Where the case stands' }).locator('[aria-current="step"]')).toContainText('Investigate');
  await expect(page.locator('header').getByText('Pending assessment')).toHaveCount(0);
  await shot(page, '04-assessed-investigation-required');

  await card(page).getByTestId('next-primary').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start the investigation' }).click();
  await expect(card(page).getByRole('heading', { name: 'Complete the investigation' })).toBeVisible();
  await expect(card(page)).toHaveAttribute('data-next-action', 'blocked');
  await expect(card(page).getByText('A validated root cause')).toBeVisible();
  await expect(card(page).getByText('Demo manager')).toBeVisible();
  await shot(page, '05-investigating-root-cause-missing');

  /* the root-cause link opens the investigation on its causes */
  await card(page).getByTestId('next-primary').click();
  await expect(page.locator('#case-tabs')).toBeInViewport();
});

test('the rule holds without the browser: a fracture saved as first aid is refused', async ({ request }) => {
  const r = await request.put(`${MOCK}/hse/incidents/e1/persons`, { data: { persons: [{ person: 'X', employer: 'own', injuryClass: 'first-aid', nature: 'fracture' }], expectedVersion: 1 } });
  expect(r.status()).toBe(400);
  expect((await r.json()).errors).toContainEqual({ path: 'persons.0.injuryClass', message: 'nature-class' });
});

test('Persian, right to left: the same case reads in order', async ({ page }) => {
  await page.goto('/?lang=fa#/hse/inc/e1');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await expect(card(page).getByRole('heading', { name: 'حادثه را ارزیابی کنید' })).toBeVisible();
  await expect(page.locator('header').getByText('در انتظار ارزیابی')).toHaveCount(3);
  await shot(page, '06-fa-rtl');
});
