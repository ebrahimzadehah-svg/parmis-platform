/* The library on STAGING (ADR-054, step C-1): the global PAX checklists are offered to demo-epc with their honest
   validity; quality control (Library Manager) previews one and adopts it, which makes the company's checklist template;
   adopting is idempotent, the company's library lists it as up to date; the operations manager (not Library Manager)
   previews but cannot adopt. The adoption is kept between runs (nothing in the library is deleted, by design), so a later
   run checks the adopted state instead of adopting again. */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

/* the demonstration company (another one can be named to exercise a first adoption: E2E_LIBRARY_COMPANY=demo-oilgas) */
const CO = process.env.E2E_LIBRARY_COMPANY ?? 'demo-epc';
const QC = `${CO}.qc@example.invalid`;
const OPS = `${CO}.ops@example.invalid`;
const KEY = 'checklist.concrete-pour-readiness';

test('the library offers PAX checklists with their validity; the Library Manager adopts one into the company; others cannot', async ({ browser }) => {
  const qc = await signedIn(browser, QC);
  await qc.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Library', exact: true }).click();
  await expect(qc.getByRole('heading', { level: 1, name: 'Library' })).toBeVisible({ timeout: 30_000 });
  const card = qc.locator(`[data-library-item="${KEY}"]`);
  await expect(card).toBeVisible();
  /* published by PAX is shown as a draft for validity: no claim of a specialist's confirmation */
  await expect(card.getByText('Draft — not reviewed by a specialist')).toBeVisible();
  await expect(qc.locator('[data-library-item]')).toHaveCount(4);
  /* a planned category is shown as coming */
  await qc.getByRole('radio', { name: /Forms/ }).click();
  await expect(qc.getByText('Coming').first()).toBeVisible();
  await qc.getByRole('radio', { name: 'All' }).click();

  const api = await apiOf(qc);
  const before = ((await api.get('/library/catalog')) as { items: { key: string; adopted: unknown }[] }).items.find((i) => i.key === KEY)!;
  await qc.locator(`[data-library-item="${KEY}"]`).getByRole('button', { name: 'Preview' }).click();
  const preview = qc.locator(`[data-library-preview="${KEY}"]`);
  await expect(preview.getByRole('heading', { name: /^Formwork/ })).toBeVisible();
  await expect(preview.getByText('Cover spacers in place for the specified cover')).toBeVisible();
  if (!before.adopted) {
    await preview.getByTestId('library-adopt').click();
    const dlg = qc.getByRole('dialog', { name: /Adopt/ });
    await dlg.getByRole('button', { name: 'Adopt' }).click();
    /* adopting opens the company's new template in the quality editor */
    await expect(qc).toHaveURL(/#\/quality\/template\/[0-9a-f-]{36}/, { timeout: 30_000 });
    await expect(qc.getByRole('textbox', { name: 'Name' })).toHaveValue('Concrete pour readiness');
    await expect(qc.locator('input[value="Cover spacers in place for the specified cover"]')).toHaveCount(1);
  } else {
    await expect(preview.getByText(/Adopted \(v\d+\)/)).toBeVisible();
    await qc.keyboard.press('Escape');
  }
  /* idempotent: adopting the same version again creates nothing */
  const again = await api.post(`/library/items/${KEY}/adopt`, { versionNo: 1 }) as { created: boolean };
  expect(again.created).toBe(false);

  /* the company's library lists it, up to date */
  await qc.goto('/app/?lang=en#/library?view=mine');
  const mine = qc.locator(`[data-library-mine-item="${KEY}"]`);
  await expect(mine).toBeVisible({ timeout: 30_000 });
  await expect(mine.getByText('Up to date')).toBeVisible();
  /* and the quality templates page has it, with the way back to the library */
  await mine.getByRole('button', { name: 'Open the template' }).click();
  await expect(qc).toHaveURL(/#\/quality\/template\//);
  await qc.screenshot({ path: test.info().outputPath('staging-library-adopted.png') });

  /* the operations manager may look, not adopt */
  const ops = await signedIn(browser, OPS);
  /* on a template the company has not adopted (where the Library Manager would see "Adopt") */
  const OTHER = 'checklist.scaffold-inspection';
  await ops.goto('/app/?lang=en#/library');
  await ops.locator(`[data-library-item="${OTHER}"]`).getByRole('button', { name: 'Preview' }).click();
  await expect(ops.locator(`[data-library-preview="${OTHER}"]`).getByRole('heading', { name: /^Foundation and structure/ })).toBeVisible({ timeout: 30_000 });
  await expect(ops.locator(`[data-library-preview="${OTHER}"]`).getByText('Only the Library Manager adopts templates.')).toBeVisible();
  await expect(ops.getByTestId('library-adopt')).toHaveCount(0);
  const refused = await (await apiOf(ops)).raw('post', `/library/items/${OTHER}/adopt`, { versionNo: 1 });
  expect(refused.status()).toBe(403);
  await qc.context().close(); await ops.context().close();
});
