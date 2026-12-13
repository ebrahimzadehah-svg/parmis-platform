/* Style frames for the storyboard (full HD PNG): node scripts/frames.mjs */
import { bundle } from '@remotion/bundler';
import { renderStill, selectComposition, openBrowser } from '@remotion/renderer';
import path from 'node:path'; import os from 'node:os'; import fs from 'node:fs';
const shots = { '01-beam': 30, '02-hit': 76, '03-logo': 105, '04-type': 150, '05-dive': 172, '06-reveal': 186, '07-orbit': 215, '08-approve': 240,
  '09-update': 268, '10-wide': 300, '11-phone': 322, '12-typing': 340, '13-flow': 362, '14-rise': 380, '15-lockup': 440 };
const comp = process.argv[2] ?? 'PoC'; const dir = process.argv[3] ?? 'docs/frames';
fs.mkdirSync(dir, { recursive: true });
const exe = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const serveUrl = await bundle({ entryPoint: path.resolve('src/index.ts') });
const browser = await openBrowser('chrome', { browserExecutable: exe, chromiumOptions: { gl: 'angle' } });
const composition = await selectComposition({ serveUrl, id: comp, puppeteerInstance: browser });
for (const [name, frame] of Object.entries(shots)) {
  await renderStill({ composition, serveUrl, frame, output: path.join(dir, `${name}.png`), puppeteerInstance: browser });
}
await browser.close({ silent: true });
console.log('frames done');
