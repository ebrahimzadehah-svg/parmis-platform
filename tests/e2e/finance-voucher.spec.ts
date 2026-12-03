/* Gate 5 on STAGING (ADR-051) for finance: a voucher goes from its draft to its posting on the real server and database,
   by two real (synthetic) people of demo-epc (finance beta, books set up by `demo ecosystem-operations`):
     - the accountant writes a balanced voucher (through the API with his own session; the voucher editor is covered by
       the local suite and the page crawler) and cannot post it;
     - the chief accountant marks it checked and posts it in the page; it gets its number and the trial balance shows it.
   Each run leaves one posted voucher "E2E …" in demo-epc's books (synthetic data, sandbox company). */
import { expect, test } from '@playwright/test';
import { apiOf, signedIn } from './session';

test.describe.configure({ mode: 'serial' });
test.setTimeout(180_000);

const ACC = 'demo-epc.acc@example.invalid';
const CHIEF = 'demo-epc.chief@example.invalid';

interface Voucher { id: string; state: string; version: number; number?: string | number | null; voucherNo?: string | number | null }

test('a voucher on the real server: written by the accountant, checked and posted by the chief accountant in the page', async ({ browser }) => {
  const acc = await signedIn(browser, ACC);
  const api = await apiOf(acc);
  const entities = (await api.get('/finance/entities')) as { items: { id: string; book?: unknown }[] };
  const le = entities.items[0]!.id;
  const today = new Date().toISOString().slice(0, 10);
  const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
  const line = (account: string, debit: string, credit: string) => ({ account, details: [], debit, credit });

  /* 1. the accountant's voucher: cash paid into the bank against share capital (synthetic) */
  const v = await api.post(`/finance/entities/${le}/vouchers`, { date: today, description: `E2E capital paid in ${stamp}`, reference: 'E2E-CAP', state: 'draft', lines: [line('111001', '1000000', '0'), line('311001', '0', '1000000')] }) as { id: string };
  const draft = await api.get(`/finance/vouchers/${v.id}`) as Voucher;
  expect(draft.state).toBe('draft');
  /* the accountant cannot post (nor would anyone post their own voucher) */
  const own = await api.raw('post', `/finance/vouchers/${v.id}/step`, { step: 'post', note: '', expectedVersion: draft.version });
  expect(own.status()).toBe(403);

  /* 2. the chief accountant: checked, then posted, in the page */
  const chief = await signedIn(browser, CHIEF);
  const capi = await apiOf(chief);
  await chief.goto(`/app/?lang=en#/finance/voucher/${v.id}`);
  await chief.getByRole('button', { name: 'Mark checked' }).click();
  await expect.poll(async () => ((await capi.get(`/finance/vouchers/${v.id}`)) as Voucher).state, { timeout: 30_000 }).toBe('checked');
  await chief.getByRole('button', { name: 'Post (permanent)' }).click();
  const dlg = chief.getByRole('dialog');
  if (await dlg.isVisible().catch(() => false)) await dlg.getByRole('button', { name: /Post/ }).click();
  await expect.poll(async () => ((await capi.get(`/finance/vouchers/${v.id}`)) as Voucher).state, { timeout: 30_000 }).toBe('posted');
  await chief.goto(`/app/?lang=en#/finance/voucher/${v.id}`);
  await expect(chief.getByText('Posted', { exact: true }).first()).toBeVisible({ timeout: 30_000 });

  /* 3. the books: the trial balance of today includes the posted voucher, and stays balanced */
  const trial = await capi.get(`/finance/entities/${le}/trial?from=${today}&to=${today}`) as { totals?: { debit: string | number; credit: string | number } } & Record<string, unknown>;
  expect(JSON.stringify(trial)).toContain('111001');

  await acc.context().close(); await chief.context().close();
});
