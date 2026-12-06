/* E-2h (ADR-089): an independent check of PAX's QR encoder (packages/domain/src/qr.ts). Each sample is drawn with
   PAX's modules, saved as a PNG, and read back by the operating system's own QR reader (macOS CoreImage, the camera's
   engine, through JavaScript for Automation): a symbol any phone reads, not only PAX. macOS only.
     node tools/qa/qr/check.mjs        prints one line per sample and the SHA-256 of each matrix */
import { createJiti } from 'jiti';
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../../..', import.meta.url).pathname;
const { qrMatrix } = await createJiti(import.meta.url).import(join(ROOT, 'packages/domain/src/qr.ts'));
export const SAMPLES = ['HELLO', 'https://staging.pax-parmis.fr/app/#/eng/v/0193aaaa-0000-7000-8000-000000000101', 'نقشه‌ی فونداسیون A-ST-DWG-001 rev 2', 'x'.repeat(150), 'y'.repeat(213), 'abc'.repeat(25)];
const dir = mkdtempSync(join(tmpdir(), 'pax-qr-'));
const browser = await chromium.launch({ channel: 'chrome' }); const page = await browser.newPage();
await page.setContent('<canvas id=c></canvas>');
const files = [];
/* the samples with their best mask, then one text with each of the eight masks */
const CASES = [...SAMPLES.map((t) => ({ t, mask: undefined })), ...[0, 1, 2, 3, 4, 5, 6, 7].map((mask) => ({ t: `https://pax.example/eng/v/mask-${mask}`, mask }))];
for (const [i, { t, mask }] of CASES.entries()) {
  const m = qrMatrix(t, { mask });
  const png = await page.evaluate((m) => { const k = 6, q = 4, n = m.length + 2 * q; const c = document.getElementById('c'); c.width = c.height = n * k;
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, n * k, n * k); x.fillStyle = '#000';
    m.forEach((row, y) => row.forEach((d, j) => { if (d) x.fillRect((j + q) * k, (y + q) * k, k, k); })); return c.toDataURL('image/png'); }, m);
  const f = join(dir, `qr${i}.png`); writeFileSync(f, Buffer.from(png.split(',')[1], 'base64'));
  files.push({ f, t, size: m.length, sha: createHash('sha256').update(m.map((r) => r.map((b) => (b ? 1 : 0)).join('')).join('\n')).digest('hex') });
}
await browser.close();
const read = new Map(execFileSync('osascript', ['-l', 'JavaScript', join(ROOT, 'tools/qa/qr/decode.jxa.js'), ...files.map((x) => x.f)], { encoding: 'utf8' }).trim().split('\n').map((l) => l.split('\t')));
let bad = 0;
for (const x of files) { const ok = read.get(x.f) === x.t; if (!ok) bad++; console.log(`${ok ? 'OK  ' : 'FAIL'} ${x.size}x${x.size} ${x.sha.slice(0, 16)} ${JSON.stringify(x.t.slice(0, 40))}`); }
process.exit(bad ? 1 : 0);
