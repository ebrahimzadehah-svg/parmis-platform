/* Gate 5 on STAGING (ADR-051) for F-12 (ADR-098): a sales invoice to its tax-system record, exported for the kārpusheh
   in the page, its receipt imported in the page and the record accepted; the VAT return of the quarter and the
   statutory journal open, by the synthetic people of demo-epc (sandbox company). Nothing is sent anywhere: the receipt
   is typed here as the tax system would answer. Each run leaves one issued invoice "E2E-TAX …" and its record. */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(240_000);

const ACC = 'demo-epc.acc@example.invalid';
const CHIEF = 'demo-epc.chief@example.invalid';

test('a sales invoice becomes an accepted tax-system record through the centre page; the VAT return and the journal open', async ({ browser }) => {
  const chief = await signedIn(browser, CHIEF);
  const capi = await apiOf(chief);
  const le = ((await capi.get('/finance/entities')) as { items: { id: string; country: string }[] }).items.find((x) => x.country === 'IR')!.id;
  /* switched on once for the sandbox company (memory ID and company ID are synthetic and never change afterwards) */
  const ov = await capi.get(`/finance/entities/${le}/tax/overview`) as { enabled: boolean; settings: { memoryId: string | null; version: number } };
  if (!ov.enabled || !ov.settings.memoryId) await capi.put(`/finance/entities/${le}/tax/settings`, { enabled: true, companyType: 'private-joint-stock', defaultItemId: '2330000000017', sellerLegalId: '10101010103', economicCode: null, memoryId: ov.settings.memoryId ?? 'E2E001', expectedVersion: ov.settings.version });
  const acc = await signedIn(browser, ACC);
  const api = await apiOf(acc);
  await api.put(`/finance/entities/${le}/parties`, { code: 'E2E-TAX', name: 'E2E tax buyer', role: 'customer', nationalId: '0012345679', buyerType: 'natural', postalCode: '1234567890', paymentDays: 30 });
  /* the company's tax codes are written on their first reading (as the invoice page does); the active VAT code is used */
  const codes = (await api.get(`/finance/entities/${le}/tax-codes`)) as { items: { code: string; kind: string; active: boolean }[] };
  const vat = codes.items.find((c) => c.kind === 'tax' && c.active && c.code === 'VAT') ?? codes.items.find((c) => c.kind === 'tax' && c.active)!;
  const today = new Date().toISOString().slice(0, 10);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const inv = await api.post(`/finance/entities/${le}/invoices`, { kind: 'sales', partyCode: 'E2E-TAX', partyAccount: '111201', date: today, description: `E2E-TAX ${stamp}`, deductions: [], lines: [{ description: 'E2E works', quantity: '1', unitPrice: '1000000', account: '411003', taxes: [vat.code], itemId: '2330000000017' }] }) as { id: string };
  const v = await capi.get(`/finance/invoices/${inv.id}`) as { version: number };
  await capi.post(`/finance/invoices/${inv.id}/issue`, { expectedVersion: v.version });
  const doc = ((await api.get(`/finance/entities/${le}/tax/documents`)) as { items: { id: string; invoiceId: string; taxNumber: string | null; state: string; content: { invoiceLabel: string; totals: { vat: string } } }[] }).items.find((d) => d.invoiceId === inv.id)!;
  expect(doc.state).toBe('ready');
  expect(doc.taxNumber).toHaveLength(22);
  expect(Number(doc.content.totals.vat)).toBe(100000);

  /* the accountant exports it in the centre page, then imports the receipt */
  await acc.goto(`/app/?lang=en#/finance?le=${le}&v=tax-center`);
  await acc.getByRole('radio', { name: 'Ready', exact: true }).click();
  await acc.getByRole('checkbox', { name: `Choose ${doc.content.invoiceLabel}` }).check();
  const dl = acc.waitForEvent('download');
  await acc.locator('[data-export]').click();
  await dl;
  await expect.poll(async () => ((await api.get(`/finance/tax/documents/${doc.id}`)) as { doc: { state: string } }).doc.state, { timeout: 30_000 }).toBe('sent');
  await acc.locator('[data-import-receipts]').click();
  const dlg = acc.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Rows' }).fill(`${doc.taxNumber}\taccepted\tE2E-REF-${Date.now()}\t`);
  await dlg.getByRole('button', { name: 'Import 1' }).click();
  await expect.poll(async () => ((await api.get(`/finance/tax/documents/${doc.id}`)) as { doc: { state: string } }).doc.state, { timeout: 30_000 }).toBe('accepted');
  await acc.getByRole('radio', { name: 'Accepted', exact: true }).click();
  await expect(acc.locator(`[data-tax-doc="${doc.content.invoiceLabel}"] [data-compliance="accepted"]`)).toBeVisible({ timeout: 30_000 });

  /* the VAT return of the quarter and the statutory journal */
  await acc.goto(`/app/?lang=en#/finance?le=${le}&v=tax-filings`);
  await expect(acc.locator('[data-vat-return] [data-payable]')).toBeVisible({ timeout: 30_000 });
  await acc.goto(`/app/?lang=en#/finance?le=${le}&v=legal-books`);
  await expect(acc.locator('[data-legal-books]')).toBeVisible({ timeout: 30_000 });
  await acc.context().close(); await chief.context().close();
});
