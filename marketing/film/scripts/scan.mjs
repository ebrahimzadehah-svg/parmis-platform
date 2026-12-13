/* Bundle once, open one browser, render many stills: node scripts/stills.mjs PoC 0.5 30 75 120 ... */
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition, openBrowser } from '@remotion/renderer';
import path from 'node:path';
import os from 'node:os';
const [comp, scale, ...frames] = process.argv.slice(2);
const exe = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
const browser = await openBrowser('chrome', { browserExecutable: exe, chromiumOptions: { gl: 'angle' } });
const composition = await selectComposition({ serveUrl, id: comp, puppeteerInstance: browser });
for (const fr of frames) {
  await renderStill({ composition, serveUrl, frame: Number(fr), output: `out/scan/${comp}-${String(fr).padStart(3, '0')}.png`, scale: Number(scale), puppeteerInstance: browser });
  process.stdout.write(`${fr} `);
}
await browser.close({ silent: true });
console.log('done');
