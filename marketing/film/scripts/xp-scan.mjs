/* Contact sheet of the immersive homepage preview: screenshots at chapter progress points.
   node scripts/xp-scan.mjs <baseUrl> <outDir> [lang] [w] [h] */
import { chromium } from 'playwright-core';
import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs';
const [base = 'http://127.0.0.1:5198', out = 'out/xpscan', lang = 'en', w = '1440', h = '900'] = process.argv.slice(2);
const exe = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
await page.goto(`${base}/preview/experience/${lang}/`, { waitUntil: 'load' });
await page.addStyleTag({ content: 'html{scroll-behavior:auto!important}' }); await page.waitForTimeout(1500);
const shots = [['xp-film', 0, 'leave'], ['xp-connected', 0.45], ['xp-connected', 0.9], ['xp-controls', 0.5], ['xp-controls', 0.9],
  ['xp-delivery', 0.08], ['xp-delivery', 0.45], ['xp-delivery', 0.9], ['xp-field', 0.6], ['xp-hse', 0.25], ['xp-hse', 0.75], ['xp-finance', 0.35], ['xp-finance', 0.85],
  ['xp-people', 0.35], ['xp-people', 0.9], ['xp-library', 0.25], ['xp-library', 0.9], ['xp-ask', 0.2, 'top'], ['xp-modules', 0.15, 'top'], ['xp-industries', 0.5],
  ['xp-trust', 0.2, 'top'], ['xp-finale', 0.15, 'top']];
const files = [];
for (const [id, f, mode] of shots) {
  await page.evaluate(([id, f, mode]) => {
    const el = document.getElementById(id); const top = el.getBoundingClientRect().top + scrollY;
    const len = mode === 'leave' || mode === 'top' ? el.offsetHeight : el.offsetHeight - innerHeight; scrollTo(0, top + len * f - (mode === 'top' ? 64 : 0));
  }, [id, f, mode]);
  await page.waitForTimeout(450);
  const file = `${id}-${String(f).replace('.', '_')}.png`;
  await page.screenshot({ path: path.join(out, file) });
  files.push([file, `${id} ${f}`]);
}
fs.writeFileSync(path.join(out, 'index.html'), `<html><body style="margin:0;background:#222;display:grid;grid-template-columns:repeat(4,1fr);gap:4px">${files.map(([f, l]) => `<div style="position:relative"><img src="${f}" style="width:100%;display:block"><span style="position:absolute;left:4px;top:2px;color:#ff0;font:12px monospace;background:#000a">${l}</span></div>`).join('')}</body></html>`);
await browser.close();
console.log('scan', files.length);
