/* Lab measurement of LCP and CLS (and the largest element) for a URL. node scripts/vitals.mjs URL [w] [h] [cpuSlowdown] */
import { chromium } from 'playwright-core';
import path from 'node:path'; import os from 'node:os';
const [url, w = '1440', h = '900', cpu = '1'] = process.argv.slice(2);
const exe = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const browser = await chromium.launch({ executablePath: exe });
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const cdp = await page.context().newCDPSession(page);
if (+cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
await page.addInitScript(() => {
  window.__v = { lcp: 0, el: '', cls: 0 };
  new PerformanceObserver((l) => { for (const e of l.getEntries()) { window.__v.lcp = e.startTime; window.__v.el = e.element ? e.element.tagName + '.' + (e.element.className || '') : e.url; } }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__v.cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
});
const t0 = Date.now();
await page.goto(url, { waitUntil: 'load' });
await page.waitForTimeout(3000);
await page.mouse.wheel(0, 1200); await page.waitForTimeout(1500);
const v = await page.evaluate(() => window.__v);
console.log(JSON.stringify({ url, viewport: `${w}x${h}`, cpu: `${cpu}x`, lcpMs: Math.round(v.lcp), lcpElement: String(v.el).slice(0, 60), cls: +v.cls.toFixed(3), loadMs: Date.now() - t0 }));
await browser.close();
