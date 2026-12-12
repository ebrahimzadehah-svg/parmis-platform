import { expect, test } from '@playwright/test';

/* COR-1 (ADR-094): correspondence and secretariat, against tools/dev/web-mock.mjs (mock-correspondence-scenario.mjs):
   an outgoing letter sent, partly answered and overdue; an incoming letter referred to the signed-in person; their
   draft; a letter waiting for their signature; a secret letter seen as a header only. */
const MOCK = `http://127.0.0.1:${process.env.MOCK_PORT ?? '3998'}`;
const OUT = 'c0000000-0000-7000-8000-00000000c001'; const INC = 'c0000000-0000-7000-8000-00000000c002';
const DRAFT = 'c0000000-0000-7000-8000-00000000c003'; const SIGN = 'c0000000-0000-7000-8000-00000000c004'; const SECRET = 'c0000000-0000-7000-8000-00000000c005';
test.beforeEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: ['correspondence'] } }).catch(() => undefined); });
test.afterEach(async ({ request }) => { await request.post(`${MOCK}/v1/__e2e/modules`, { data: { add: [] } }).catch(() => undefined); });

test('the kartable counts each box and filters by it; the register opens a letter; the court and the overdue show in words', async ({ page }) => {
  await page.goto('/?lang=en#/correspondence');
  await expect(page.getByRole('heading', { name: 'Correspondence', level: 1 })).toBeVisible();
  await expect(page.locator('[data-box="action"]')).toContainText('1');
  await expect(page.locator('[data-box="overdue"]')).toContainText('1');
  const out = page.locator('[data-letter-row="A-OUT-1405-0001"]');
  await expect(out.locator('[data-court="them"]')).toContainText('partly answered');
  await expect(out.locator('[data-court="them"]')).toHaveAttribute('data-overdue', 'true');
  /* the secret letter: number in the register, never its subject */
  await expect(page.locator('[data-letter-row="A-OUT-1405-0002"]')).toContainText('(subject hidden)');
  await page.locator('[data-box="action"] button').click();
  await expect(page.locator('[data-letter-row]')).toHaveCount(1);
  await expect(page.locator('[data-letter-row="A-IN-1405-0001"]')).toBeVisible();
  await page.locator('[data-box-clear]').click();
  await page.getByRole('radio', { name: 'Incoming' }).click();
  await expect(page.locator('[data-letter-row]')).toHaveCount(1);
  await page.getByRole('radio', { name: 'All' }).click();
  await page.locator('[data-search]').fill('OUT-1405-0001');
  await expect(page.locator('[data-letter-row]')).toHaveCount(1);
  const dl = page.waitForEvent('download');
  await page.locator('[data-export]').click();
  expect((await dl).suggestedFilename()).toMatch(/^register-\d{4}-\d{2}-\d{2}\.csv$/);
  await page.locator('[data-letter-row="A-OUT-1405-0001"]').click();
  await expect(page).toHaveURL(new RegExp(`#/correspondence/${OUT}$`));
});

test('a sent letter: its signed PDF drawn as pages with its fingerprint; thread, files and dispatch shown; e-mail dispatch sends the PDF', async ({ page }) => {
  await page.goto(`/?lang=en#/correspondence/${OUT}`);
  await expect(page.locator('[data-state="sent"]')).toBeVisible();
  await expect(page.locator('[data-pdf-page="1"]')).toBeVisible();
  await expect(page.locator('[data-sha]')).toContainText('a'.repeat(64));
  await expect(page.locator('[data-thread]')).toContainText('A-IN-1405-0001');
  await expect(page.locator('[data-dispatches]')).toContainText('E-mail');
  const dl = page.waitForEvent('download');
  await page.locator('[data-download]').click();
  expect((await dl).suggestedFilename()).toBe('A-OUT-1405-0001.pdf');
  const dl2 = page.waitForEvent('download');
  await page.locator('[data-download-bundle]').click();
  expect((await dl2).suggestedFilename()).toBe('A-OUT-1405-0001-bundle.pdf');
  await page.locator('[data-dispatch]').click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.locator('[data-email-pdf]')).toContainText('A-OUT-1405-0001.pdf');
  await expect(dlg.getByRole('textbox', { name: 'To (e-mail)' })).toHaveValue('client@example.invalid, consult@example.invalid');
  await dlg.getByRole('textbox', { name: 'To (e-mail)' }).fill('not-an-address');
  await expect(dlg.getByRole('button', { name: 'Send e-mail' })).toBeDisabled();
  await dlg.getByRole('textbox', { name: 'To (e-mail)' }).fill('client@example.invalid, pm@example.invalid');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/correspondence/letters/${OUT}/dispatch`));
  await dlg.getByRole('button', { name: 'Send e-mail' }).click();
  expect((await req).postDataJSON()).toMatchObject({ method: 'email', expectedVersion: 3, email: { to: ['client@example.invalid', 'pm@example.invalid'], cc: [], withAttachments: false } });
});

test('an incoming letter: the person it is referred to marks it done; reply opens the composer linked to it', async ({ page }) => {
  await page.goto(`/?lang=en#/correspondence/${INC}`);
  await expect(page.locator('[data-referral="open"]')).toContainText('Prepare the answer');
  await page.locator('[data-referral-done]').click();
  const dlg = page.getByRole('dialog');
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/correspondence/referrals/ref-1/done'));
  await dlg.getByRole('textbox', { name: 'What was done (optional)' }).fill('answer drafted');
  await dlg.getByRole('button', { name: 'Done' }).click();
  expect((await req).postDataJSON()).toEqual({ note: 'answer drafted' });
  await page.locator('[data-reply]').click();
  await expect(page).toHaveURL(new RegExp(`#/correspondence/new\\?reply=${INC}$`));
  await expect(page.locator('[data-reply-to]')).toContainText('A-IN-1405-0001');
});

test('the signer signs from the letter: a confirmation, then the number', async ({ page }) => {
  await page.goto(`/?lang=en#/correspondence/${SIGN}`);
  await expect(page.locator('[data-approve]')).toHaveCount(0);
  await page.locator('[data-sign]').click();
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith(`/correspondence/letters/${SIGN}/sign`));
  await page.getByRole('dialog').getByRole('button', { name: 'Sign and issue' }).click();
  expect((await req).postDataJSON()).toEqual({ expectedVersion: 3 });
  await expect(page.getByText('Signed and numbered: A-OUT-1405-0003')).toBeVisible();
});

test('a secret letter is only a header for the secretariat', async ({ page }) => {
  await page.goto(`/?lang=en#/correspondence/${SECRET}`);
  await expect(page.locator('[data-header-only]')).toBeVisible();
  await expect(page.locator('[data-pdf-view]')).toHaveCount(0);
  await expect(page.locator('[data-download]')).toHaveCount(0);
});

test('composer: types like a word processor (bold, alignment, line spacing, list, moving a paragraph), places the stamp in half millimetres, previews the PDF and saves', async ({ page }) => {
  await page.goto(`/?lang=en#/correspondence/${DRAFT}/edit`);
  const ed = page.locator('[data-letter-editor]');
  await expect(ed).toContainText('خواهشمند');
  await page.getByRole('textbox', { name: 'Subject' }).fill('Delivery minutes request');
  await ed.locator('p').last().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Second paragraph');
  await page.keyboard.press('Shift+Home');
  await page.locator('[data-tb="bold"]').click();
  await expect(ed.locator('strong', { hasText: 'Second paragraph' }).first()).toBeVisible();
  await page.locator('[data-tb="align-justify"]').click();
  await page.locator('[data-tb="line-height"]').selectOption('2');
  /* Alt+↑ moves the paragraph above the previous one */
  const order = async () => { const x = await ed.locator('p').allTextContents(); return x.indexOf('Second paragraph') - x.findIndex((y) => y.includes('خواهشمند')); };
  expect(await order()).toBeGreaterThan(0);
  await ed.locator('p', { hasText: 'Second paragraph' }).click();
  await page.keyboard.press('Alt+ArrowUp');
  await expect.poll(order).toBeLessThan(0);
  /* and back down with the toolbar */
  await page.locator('[data-tb="move-down"]').click();
  await expect.poll(order).toBeGreaterThan(0);
  await page.locator('[data-tb="move-up"]').click();
  await expect.poll(order).toBeLessThan(0);
  await page.locator('[data-tb="numbers"]').click();
  await expect(ed.locator('ol li')).toHaveCount(1);
  await page.locator('[data-tb="table"]').click();
  await expect(ed.locator('table')).toHaveCount(1);
  /* the stamp: arrows move it by half a millimetre; behind the signature */
  const pos = page.locator('[data-stamp-pos]');
  const before = await pos.textContent();
  await page.getByRole('button', { name: 'Right ½ mm' }).click();
  await expect(pos).not.toHaveText(before ?? '');
  await page.locator('[data-stamp-layer]').selectOption('back');
  await page.locator('[data-stamp-preset="below"]').click();
  await page.locator('[data-preview]').click();
  await expect(page.locator('[data-preview-pdf] [data-pdf-page="1"]')).toBeVisible();
  await page.keyboard.press('Escape');
  const put = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith(`/correspondence/letters/${DRAFT}`));
  await page.locator('[data-save]').click();
  const body = (await put).postDataJSON();
  expect(body.subject).toBe('Delivery minutes request');
  expect(body.expectedVersion).toBe(3);
  expect(body.layout.stamp.layer).toBe('back');
  const json = JSON.stringify(body.body);
  expect(json).toContain('"type":"bold"');
  expect(json).toContain('"textAlign":"justify"');
  expect(json).toContain('"lineHeight":2');
  expect(json).toContain('"orderedList"');
  expect(json).toContain('"table"');
});

test('register incoming: needs the scan; pictures become one smaller PDF; the referral is sent with it', async ({ page }) => {
  await page.goto('/?lang=en#/correspondence');
  await page.locator('[data-register]').click();
  const dlg = page.getByRole('dialog');
  await dlg.getByRole('textbox', { name: 'Sender (person)' }).fill('Eng. Rezaei');
  await dlg.getByRole('textbox', { name: 'Subject' }).fill('Answer on delay');
  await expect(dlg.getByRole('button', { name: 'Register incoming' })).toBeDisabled();
  /* a large photo of a page (4000 x 3000) */
  const big = await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 4000; c.height = 3000; const g = c.getContext('2d')!;
    for (let i = 0; i < 3000; i += 3) { g.fillStyle = `rgb(${i % 255},${(i * 7) % 255},${(i * 13) % 255})`; g.fillRect(0, i, 4000, 3); }
    const b: Blob = await new Promise((ok) => c.toBlob((x) => ok(x!), 'image/png'));
    return Array.from(new Uint8Array(await b.arrayBuffer()));
  });
  const scans = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/correspondence/scans'));
  await dlg.locator('[data-file-input="scan"]').setInputFiles({ name: 'page1.png', mimeType: 'image/png', buffer: Buffer.from(big) });
  expect((await scans).postDataJSON().fileIds).toHaveLength(1);
  await expect(dlg.locator('[data-files="scan"]')).toContainText('scan.pdf');
  await expect(dlg.locator('[data-shrunk]')).toBeVisible();
  await dlg.getByRole('combobox', { name: 'Refer to' }).selectOption({ index: 1 });
  const req = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/correspondence/incoming'));
  await dlg.getByRole('button', { name: 'Register incoming' }).click();
  expect((await req).postDataJSON()).toMatchObject({ subject: 'Answer on delay', from: { name: 'Eng. Rezaei' }, scan: ['0193aaaa-0000-7000-8000-00000000f5c1'], referrals: [{ instruction: 'action' }] });
});

test('settings: a yearly pattern without the year is refused before saving; the standard pattern shows its sample; signatories show whether valid today', async ({ page }) => {
  await page.goto('/?lang=en#/correspondence/settings');
  const out = page.locator('[data-series="out"]');
  await expect(out.locator('[data-sample]')).toHaveText('OUT-1405-0042');
  await out.getByRole('textbox', { name: 'Pattern' }).fill('{DIR}-{SEQ:4}');
  await expect(out.getByText('Starting again each year needs {YYYY} or {YY}.')).toBeVisible();
  await expect(out.locator('[data-save-series="out"]')).toBeDisabled();
  await out.getByRole('button', { name: 'Standard' }).click();
  await out.getByRole('textbox', { name: 'Pattern' }).fill('{PRJ}/{DIR}/{YY}/{SEQ:3}');
  await expect(out.locator('[data-sample]')).toHaveText('P1/OUT/05/042');
  const req = page.waitForRequest((r) => r.method() === 'PUT' && r.url().endsWith('/correspondence/numbering'));
  await out.locator('[data-save-series="out"]').click();
  expect((await req).postDataJSON()).toEqual({ legalEntityId: 'le1', direction: 'out', pattern: '{PRJ}/{DIR}/{YY}/{SEQ:3}', reset: 'year' });
  await expect(page.locator('[data-signatory="valid"]')).toHaveCount(1);
  await expect(page.locator('[data-signatory="invalid"]')).toHaveCount(1);
  await page.getByRole('radio', { name: 'Our header and footer' }).click();
  await expect(page.locator('[data-lh-slot="headerFileId"]')).toBeVisible();
  await page.locator('[data-lh-preview]').click();
  await expect(page.getByRole('dialog').locator('[data-pdf-page="1"]')).toBeVisible();
});

test('on a phone (390 px): no sideways scroll; the register is cards; the composer page fits and its actions stay above the menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const noOverflow = () => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
  await page.goto('/?lang=fa#/correspondence');
  await expect(page.locator('[data-letter-card="A-OUT-1405-0001"]')).toBeVisible();
  await expect(page.locator('[data-register-table]')).toBeHidden();
  expect(await noOverflow()).toBe(true);
  /* the separator next to Persian digits is the Persian comma, never a dot that reads as a zero */
  await expect(page.locator('[data-letter-card="A-IN-1405-0001"] [data-court="us"]')).toContainText('نوبت ما، ۲ روز مانده');
  await page.goto(`/?lang=fa#/correspondence/${DRAFT}/edit`);
  await expect(page.locator('[data-letter-editor]')).toBeVisible();
  expect(await noOverflow()).toBe(true);
  const bar = await page.locator('[data-composer-actions]').boundingBox();
  const menu = await page.getByRole('navigation').last().boundingBox();
  expect(bar && menu && bar.y + bar.height <= menu.y + 1).toBe(true);
  await expect(page.locator('[data-save]')).toBeInViewport();
  await page.goto(`/?lang=fa#/correspondence/${INC}`);
  await expect(page.locator('[data-pdf-page="1"]')).toBeVisible();
  expect(await noOverflow()).toBe(true);
});
