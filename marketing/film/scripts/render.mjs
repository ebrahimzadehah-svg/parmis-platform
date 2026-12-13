/* Our renderer (free, MIT/LGPL tools only): Vite serves the render surface, Playwright's headless Chrome draws each
   frame (WebGL via ANGLE/Metal), ffmpeg encodes. Replaces Remotion for production (licence: ADR-096 addendum).

   node scripts/render.mjs stills <comp> <scale> <frame...>           → out/<comp>-<frame>.png
   node scripts/render.mjs video  <comp> <out.mp4> [scale] [workers]   → H.264 + AAC (audio from the composition)
   node scripts/render.mjs webm   <in.mp4> <out.webm>                   → VP9 + Opus from the master */
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FFMPEG = path.join(root, 'node_modules/@ffmpeg-installer/darwin-arm64/ffmpeg');
const CHROME = path.join(os.homedir(), 'Library/Caches/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-mac-arm64/chrome-headless-shell');
const [mode, ...args] = process.argv.slice(2);

function ff(argv, input) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...argv], { stdio: [input ? 'pipe' : 'ignore', 'inherit', 'inherit'] });
    p.on('exit', (c) => (c === 0 ? resolve() : reject(new Error(`ffmpeg exit ${c}`))));
    if (input) input(p.stdin);
  });
}

async function withSurface(fn) {
  const server = await createServer({ root, configFile: path.join(root, 'vite.config.ts'), server: { port: 5197 } });
  await server.listen();
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--hide-scrollbars'] });
  try { return await fn(browser); } finally { await browser.close(); await server.close(); }
}

async function openPage(browser, comp, scale) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => console.error('[page]', e.message));
  await page.goto(`http://127.0.0.1:5197/?comp=${comp}&frame=0`);
  await page.waitForFunction(() => typeof window.__setFrame === 'function' && window.__ready);
  await page.evaluate(() => window.__ready);
  return page;
}

async function grab(page, f) {
  await page.evaluate((n) => window.__setFrame(n), f);
  return page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1920, height: 1080 } });
}

if (mode === 'stills') {
  const [comp, scale, ...frames] = args;
  fs.mkdirSync(path.join(root, 'out'), { recursive: true });
  await withSurface(async (browser) => {
    const page = await openPage(browser, comp, Number(scale));
    for (const f of frames) {
      fs.writeFileSync(path.join(root, 'out', `${comp}-${String(f).padStart(4, '0')}.png`), await grab(page, Number(f)));
      process.stdout.write(`${f} `);
    }
  });
  console.log('done');
} else if (mode === 'video') {
  const [comp, out, scaleArg = '1', workersArg = '4'] = args;
  const scale = Number(scaleArg); const workers = Number(workersArg);
  const { COMPOSITIONS } = await import(path.join(root, 'scripts/comp-meta.mjs'));
  const meta = COMPOSITIONS[comp];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'paxfilm-'));
  const t0 = Date.now();
  await withSurface(async (browser) => {
    const per = Math.ceil(meta.frames / workers);
    let done = 0;
    await Promise.all(Array.from({ length: workers }, async (_, w) => {
      const a = w * per; const b = Math.min(meta.frames, a + per);
      if (a >= b) return;
      const page = await openPage(browser, comp, scale);
      await ff(['-f', 'image2pipe', '-framerate', '30', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-r', '30', path.join(tmp, `seg${w}.mp4`)], async (stdin) => {
        for (let f = a; f < b; f++) {
          const png = await grab(page, f);
          if (!stdin.write(png)) await new Promise((r) => stdin.once('drain', r));
          done++;
          if (done % 60 === 0) process.stdout.write(`${done}/${meta.frames} `);
        }
        stdin.end();
      });
    }));
  });
  const list = path.join(tmp, 'list.txt');
  fs.writeFileSync(list, Array.from({ length: workers }, (_, w) => w).filter((w) => fs.existsSync(path.join(tmp, `seg${w}.mp4`))).map((w) => `file '${path.join(tmp, `seg${w}.mp4`)}'`).join('\n'));
  const audio = meta.audio ? ['-i', path.join(root, meta.audio)] : [];
  await ff(['-f', 'concat', '-safe', '0', '-i', list, ...audio, '-c:v', 'copy', ...(meta.audio ? ['-c:a', 'aac', '-b:a', '320k', '-shortest'] : []), '-movflags', '+faststart', path.resolve(root, out)]);
  console.log(`\n${out}: ${meta.frames} frames in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
} else if (mode === 'webm') {
  const [inp, out] = args;
  await ff(['-i', path.resolve(root, inp), '-c:v', 'libvpx-vp9', '-crf', '31', '-b:v', '0', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', '-c:a', 'libopus', '-b:a', '160k', path.resolve(root, out)]);
  console.log(`${out} done`);
} else {
  console.log('usage: stills|video|webm (see header)');
}
