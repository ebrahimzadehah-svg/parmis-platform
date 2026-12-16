/* A letter on STAGING (ADR-094 COR-1; ADR-051 gate 3), on the real server, by three synthetic people of demo-epc
   (set up by "api-staging.sh demo ecosystem-correspondence"):
     - the operations manager writes it in the composer and sends it for signature;
     - the synthetic managing director, a signatory allowed to bind the company (not the administrator: that role needs
       two-step sign-in), signs it: number on the register and the frozen PDF;
     - quality control, who keeps the secretariat, records its dispatch by registered post.
   The writer cannot sign; the signed PDF is real text with embedded fonts, the signature and the stamp, and comes back
   with the same fingerprint. Each run leaves one sent "E2E …" letter. */
import { createHash } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);

const OPS = 'demo-epc.ops@example.invalid';
const MD = 'demo-epc.md@example.invalid';
const QC = 'demo-epc.qc@example.invalid';

test('a letter on the real server: written in the composer, signed by the signatory (number and frozen PDF), dispatched by the secretariat', async ({ browser }) => {
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const subject = `E2E delivery of materials ${stamp}`;

  /* the writer: composer, recipient, text, signer; save and send for signature */
  const ops = await signedIn(browser, OPS);
  await ops.goto('/app/?lang=en#/correspondence/new');
  const ed = ops.locator('[data-letter-editor]');
  await expect(ed).toBeVisible({ timeout: 60_000 });
  await ops.getByRole('textbox', { name: 'Subject' }).fill(subject);
  await ops.locator('[data-recipients="to"] input[aria-label="Name 1"]').fill('Client project manager (synthetic)');
  await ops.locator('[data-recipients="to"] input[aria-label="Organisation and position"]').first().fill('Client of EPC-01 (synthetic)');
  await ed.locator('p').last().click();
  await ops.keyboard.press('End');
  await ops.keyboard.press('Enter');
  await ops.keyboard.type('Please find the updated delivery schedule of the reinforcement steel (staging browser test, synthetic).');
  const signer = ops.getByRole('combobox', { name: 'Signer' });
  await expect(signer.locator('option')).not.toHaveCount(1, { timeout: 30_000 });
  /* DEF-219: by name, the managing director (an earlier run left the administrator a signatory too) */
  const mdOption = await signer.locator('option').evaluateAll((o) => (o as HTMLOptionElement[]).find((x) => (x.textContent ?? '').trim().startsWith('Managing director') && !(x.textContent ?? '').includes('Admin'))?.value ?? '');
  expect(mdOption, 'the managing director is offered as signer').not.toBe('');
  await signer.selectOption(mdOption);
  await ops.locator('[data-save-submit]').click();
  await expect(ops).toHaveURL(/#\/correspondence\/[0-9a-f-]{36}$/, { timeout: 60_000 });
  const id = ops.url().split('/').pop()!;
  await expect(ops.locator('[data-state="awaiting-signature"]')).toBeVisible({ timeout: 30_000 });
  await expect(ops.locator('[data-sign]')).toHaveCount(0);
  /* the draft PDF: real text, the draft mark, no picture */
  await expect(ops.locator('[data-pdf-page="1"]')).toBeVisible({ timeout: 60_000 });

  /* the signatory signs: number on the shared outgoing register, frozen PDF */
  const admin = await signedIn(browser, MD);
  await admin.goto(`/app/?lang=en#/correspondence/${id}`);
  await expect(admin.locator('[data-sign]')).toBeVisible({ timeout: 60_000 });
  await admin.locator('[data-sign]').click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Sign and issue' }).click();
  await expect(admin.getByText(/Signed and numbered: EPC-01-OUT-\d{4}-\d{4}/)).toBeVisible({ timeout: 60_000 });
  await expect(admin.locator('[data-state="issued"]')).toBeVisible({ timeout: 30_000 });
  const api = await apiOf(admin);
  const l = await api.get(`/correspondence/letters/${id}`) as { number: string; pdfSha256: string; version: number };
  expect(l.number).toMatch(/^EPC-01-OUT-\d{4}-\d{4}$/);
  const pdf = await admin.request.get(`/api/v1/correspondence/letters/${id}/pdf`);
  expect(pdf.status()).toBe(200);
  const bytes = await pdf.body();
  const text = bytes.toString('latin1');
  expect(text.startsWith('%PDF-')).toBe(true);
  expect(text).toMatch(/\/FontFile2|\/FontFile3/);
  expect(text).toMatch(/\/Subtype\s*\/Image/);
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(l.pdfSha256);

  /* the secretariat records the dispatch by registered post */
  const qc = await signedIn(browser, QC);
  await qc.goto(`/app/?lang=en#/correspondence/${id}`);
  await expect(qc.locator('[data-dispatch]')).toBeVisible({ timeout: 60_000 });
  await qc.locator('[data-dispatch]').click();
  const dlg = qc.getByRole('dialog');
  await dlg.getByRole('combobox', { name: 'Method' }).selectOption('registered');
  await dlg.getByRole('textbox', { name: 'Tracking no.' }).fill('RR123456789FR');
  await dlg.getByRole('button', { name: 'Dispatch' }).click();
  await expect(qc.locator('[data-state="sent"]')).toBeVisible({ timeout: 30_000 });
  await expect(qc.locator('[data-dispatches]')).toContainText('RR123456789FR');
});
