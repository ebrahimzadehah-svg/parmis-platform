// Generates the static Open Graph images public/og/{fa,en,fr}.png (1200×630) with the local headless Chrome.
// Run: node scripts/og-images.mjs   (re-run when the hero headline or brand changes; the PNGs are committed).
// Logo geometry and colours are the owner's logo (packages/ui/src/Logo.tsx), unchanged.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHROME = process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const root = fileURLToPath(new URL('..', import.meta.url));
const nm = fileURLToPath(new URL('../../../node_modules/', import.meta.url));
const logo = readFileSync(join(root, '../../packages/ui/src/Logo.tsx'), 'utf8');
const d = (name) => new RegExp(`const ${name} = '([^']+)'`).exec(logo)[1];
const [P, A, XU, XL, XS] = ['P', 'A', 'X_UPPER', 'X_LOWER', 'X_SOLID'].map(d);
const wordmark = `<svg height="64" viewBox="16 14 1376 608"><g fill="none" stroke="#0f2533" stroke-width="12" stroke-miterlimit="8"><path d="${P}"/><path d="${A}"/><path d="${XU}"/><path d="${XL}"/></g><path d="${XS}" fill="#5daef4"/></svg>`;

const COPY = {
  en: { dir: 'ltr', title: 'Your Business, Working as One.', cat: 'Unified Enterprise Management Platform', tag: 'From Strategy to Execution.' },
  fr: { dir: 'ltr', title: 'Votre entreprise, unie et connectée.', cat: 'Plateforme unifiée de gestion d’entreprise', tag: 'De la stratégie à l’exécution.' },
  fa: { dir: 'rtl', title: 'کسب‌وکاری که یکپارچه کار می‌کند.', cat: 'پلتفرم یکپارچه‌ی مدیریت سازمانی', tag: 'از راهبرد تا اجرا.' },
};
const ring = Array.from({ length: 12 }, (_, i) => {
  const a = ((-90 + i * 30) * Math.PI) / 180;
  return `<circle cx="${(150 + 110 * Math.cos(a)).toFixed(1)}" cy="${(150 + 110 * Math.sin(a)).toFixed(1)}" r="13" fill="#131b26" stroke="#2dd4bf" stroke-opacity=".55"/><line x1="150" y1="150" x2="${(150 + 97 * Math.cos(a)).toFixed(1)}" y2="${(150 + 97 * Math.sin(a)).toFixed(1)}" stroke="#94a3b8" stroke-opacity=".25"/>`;
}).join('');

const out = join(root, 'public/og');
mkdirSync(out, { recursive: true });
const tmp = mkdtempSync(join(tmpdir(), 'pax-og-'));
for (const [lang, c] of Object.entries(COPY)) {
  const html = `<!doctype html><html lang="${lang}" dir="${c.dir}"><head><meta charset="utf-8"><style>
@font-face{font-family:Inter;src:url(file://${nm}@fontsource-variable/inter/files/inter-latin-opsz-normal.woff2) format('woff2');font-weight:100 900}
@font-face{font-family:Vazirmatn;src:url(file://${nm}@fontsource-variable/vazirmatn/files/vazirmatn-arabic-wght-normal.woff2) format('woff2');font-weight:100 900}
*{margin:0;box-sizing:border-box}html,body{width:1200px;height:630px;overflow:hidden}
body{font-family:Inter,Vazirmatn,sans-serif;background:#f8fafc;color:#0b1320;display:grid;grid-template-columns:1fr 430px}
.l{padding:64px 72px;display:flex;flex-direction:column;justify-content:space-between}
.logo{direction:ltr;display:flex}${c.dir === 'rtl' ? '.logo{justify-content:flex-end}' : ''}
h1{font-size:${lang === 'fa' ? 64 : 66}px;line-height:${lang === 'fa' ? 1.35 : 1.04};font-weight:${lang === 'fa' ? 700 : 600};letter-spacing:${lang === 'fa' ? 0 : '-0.034em'}}
.cat{margin-top:22px;font-size:26px;color:#475569}.tag{font-size:22px;font-weight:600;color:#0f766e}
.r{background:#090d13;display:flex;align-items:center;justify-content:center;background-image:linear-gradient(to right,rgba(148,163,184,.08) 1px,transparent 1px),linear-gradient(to bottom,rgba(148,163,184,.08) 1px,transparent 1px);background-size:40px 40px}
</style></head><body><div class="l"><div class="logo">${wordmark}</div><div><h1>${c.title}</h1><p class="cat">${c.cat}</p></div><p class="tag">${c.tag}</p></div>
<div class="r"><svg width="300" height="300" viewBox="0 0 300 300"><circle cx="150" cy="150" r="110" fill="none" stroke="#94a3b8" stroke-opacity=".18"/>${ring}<circle cx="150" cy="150" r="44" fill="#131b26" stroke="#14b8a6" stroke-width="2"/><text x="150" y="157" text-anchor="middle" font-family="Inter" font-weight="600" font-size="20" fill="#f8fafc">PAX Core</text></svg></div></body></html>`;
  const f = join(tmp, `${lang}.html`);
  writeFileSync(f, html);
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630', `--screenshot=${join(out, `${lang}.png`)}`, '--allow-file-access-from-files', `file://${f}`], { stdio: 'ignore' });
  console.log(`public/og/${lang}.png`);
}
