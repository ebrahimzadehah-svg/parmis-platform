/* Scroll-performance lab for the immersive homepage (website audit, P0).
   Drives a real scroll through the whole page in real Google Chrome (new headless, GPU) and reports, per scenario:
   - frame intervals (requestAnimationFrame): p50 / p95 / p99 / max, share of frames over 25 ms (≥1 dropped) and 50 ms;
   - long animation frames (LoAF, > 50 ms) and their style-and-layout share;
   - main-thread cost per second of scrolling: script, style recalculation, layout (CDP Performance.getMetrics);
   - input latency: ms from the first wheel event of a gesture to the first frame where the page has moved.
   Scenarios: trackpad (synthesized precise wheel gesture), wheel (100 px notches), keys (native, no wheel).
   node scripts/scrollperf.mjs URL [width] [height] [cpuSlowdown] [scenario,…] [--cold] [--net=slow4g|3g] */
import { chromium } from 'playwright-core';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const cold = process.argv.includes('--cold');
const net = (process.argv.find((a) => a.startsWith('--net=')) ?? '').slice(6); // slow4g | 3g — from the first byte
const [url, w = '1440', h = '900', cpu = '1', which = 'trackpad,wheel,keys'] = args;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--use-angle=metal', '--enable-gpu-rasterization', '--ignore-gpu-blocklist'] });
const out = { url, viewport: `${w}x${h}`, cpu: `${cpu}x`, network: net || 'unthrottled', cache: cold ? 'disabled' : 'warm', scenarios: {} };

for (const sc of which.split(',')) {
  const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await page.addInitScript(() => {
    const s = (window.__perf = { frames: [], loaf: [], wheel: [], lag: [], on: false });
    let last = 0;
    const raf = (t) => { if (s.on) { if (last) s.frames.push(t - last); last = t; } else last = 0; requestAnimationFrame(raf); };
    requestAnimationFrame(raf);
    try {
      new PerformanceObserver((l) => { if (!s.on) return; for (const e of l.getEntries()) s.loaf.push({ d: Math.round(e.duration), b: Math.round(e.blockingDuration), sl: Math.round(e.styleAndLayoutStart ? e.startTime + e.duration - e.styleAndLayoutStart : 0), scripts: e.scripts.map((x) => `${x.invoker}:${Math.round(x.duration)}`).slice(0, 3) }); }).observe({ type: 'long-animation-frame', buffered: false });
    } catch {}
    // input latency: from a wheel event that starts a gesture to the first frame in which the page has moved
    let pend = null; let lastIn = 0;
    addEventListener('wheel', (e) => { if (!s.on) return; const now = performance.now(); if (!pend && now - lastIn > 250) pend = { t: now, y: scrollY }; lastIn = now; }, { capture: true, passive: true });
    const lagLoop = (t) => { if (pend && scrollY !== pend.y) { s.lag.push(performance.now() - pend.t); pend = null; } else if (pend && performance.now() - pend.t > 2000) pend = null; requestAnimationFrame(lagLoop); };
    requestAnimationFrame(lagLoop);
  });
  if (cold) await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const NET = { slow4g: { latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 }, '3g': { latency: 300, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8 } }[net];
  if (NET) { await cdp.send('Network.enable'); await cdp.send('Network.emulateNetworkConditions', { offline: false, ...NET }); }
  await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  await page.waitForTimeout(2500);
  if (+cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +cpu });
  await cdp.send('Performance.enable');
  const m0 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  await page.evaluate(() => { window.__perf.on = true; });
  const t0 = Date.now();
  const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
  await page.mouse.move(+w / 2, +h / 2);
  if (sc === 'trackpad') {
    // precise-wheel gestures of 1400 px at 1600 px/s, like two-finger swipes, until the end of the page
    for (let i = 0; i < 60; i++) {
      await cdp.send('Input.synthesizeScrollGesture', { x: +w / 2, y: +h / 2, yDistance: -1400, speed: 1600, gestureSourceType: 'mouse', preventFling: false, repeatCount: 0 });
      await page.waitForTimeout(180);
      if ((await page.evaluate(() => scrollY)) >= total - 2) break;
    }
  } else if (sc === 'wheel') {
    for (let i = 0; i < 400; i++) {
      await page.mouse.wheel(0, 100); await page.waitForTimeout(i % 6 === 5 ? 420 : 110); // bursts of notches
      if (i % 10 === 9 && (await page.evaluate(() => scrollY)) >= total - 2) break;
    }
  } else if (sc === 'keys') {
    await page.evaluate(() => document.body.focus());
    for (let i = 0; i < 600; i++) {
      await page.keyboard.press('ArrowDown'); await page.waitForTimeout(40);
      if (i % 20 === 19 && (await page.evaluate(() => scrollY)) >= total - 2) break;
    }
  }
  await page.waitForTimeout(1200);
  const secs = (Date.now() - t0) / 1000;
  await page.evaluate(() => { window.__perf.on = false; });
  const m1 = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
  const p = await page.evaluate(() => ({ ...window.__perf, y: scrollY, max: document.documentElement.scrollHeight - innerHeight }));
  const f = p.frames.filter((x) => x < 1000).sort((a, b) => a - b);
  const q = (k) => +(f[Math.min(f.length - 1, Math.floor(f.length * k))] ?? 0).toFixed(1);
  const per = (k) => +(((m1[k] - m0[k]) * 1000) / secs).toFixed(1);
  const lag = p.lag.sort((a, b) => a - b);
  out.scenarios[sc] = {
    seconds: +secs.toFixed(1), reachedEnd: p.y >= p.max - 2, pageHeightPx: p.max,
    frames: f.length, fps: +(f.length / secs).toFixed(1),
    frameMs: { p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +(f.at(-1) ?? 0).toFixed(1) },
    over25ms: +((100 * f.filter((x) => x > 25).length) / Math.max(1, f.length)).toFixed(1) + '%',
    over50ms: +((100 * f.filter((x) => x > 50).length) / Math.max(1, f.length)).toFixed(1) + '%',
    longFrames: p.loaf.length, longFrameBlockingMs: p.loaf.reduce((a, x) => a + x.b, 0),
    worstLongFrames: p.loaf.sort((a, b) => b.d - a.d).slice(0, 3),
    mainThreadMsPerSec: { script: per('ScriptDuration'), style: per('RecalcStyleDuration'), layout: per('LayoutDuration'), task: per('TaskDuration') },
    styleRecalcs: m1.RecalcStyleCount - m0.RecalcStyleCount, layouts: m1.LayoutCount - m0.LayoutCount,
    inputToMoveMs: lag.length ? { n: lag.length, median: Math.round(lag[Math.floor(lag.length / 2)]), p95: Math.round(lag[Math.floor(lag.length * 0.95)]) } : null,
    jsHeapMB: +(m1.JSHeapUsedSize / 1048576).toFixed(1), domNodes: m1.Nodes,
  };
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(out, null, 1));
