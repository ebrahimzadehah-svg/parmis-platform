/* Look at a WAV without ears: log-frequency spectrogram (PNG) + short-term level per half second. node scripts/spectrogram.mjs in.wav out.png */
import fs from 'node:fs'; import zlib from 'node:zlib';
const [,, inp, outp] = process.argv;
const b = fs.readFileSync(inp); const sr = b.readUInt32LE(24); const n = (b.length - 44) / 4;
const x = new Float32Array(n); for (let i = 0; i < n; i++) x[i] = (b.readInt16LE(44 + i * 4) + b.readInt16LE(46 + i * 4)) / 65536;
const W = 1600, H = 400, N = 4096; const img = Buffer.alloc((W * 3 + 1) * H);
const re = new Float64Array(N), im = new Float64Array(N);
function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; } }
 for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); const ur = re[i + k], ui = im[i + k]; const vr = re[i + k + len / 2] * c - im[i + k + len / 2] * s, vi = re[i + k + len / 2] * s + im[i + k + len / 2] * c; re[i + k] = ur + vr; im[i + k] = ui + vi; re[i + k + len / 2] = ur - vr; im[i + k + len / 2] = ui - vi; } } }
for (let col = 0; col < W; col++) { const c = Math.floor(col / W * (n - N)); for (let i = 0; i < N; i++) { re[i] = x[c + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; } fft(re, im);
 for (let row = 0; row < H; row++) { const f = 20 * Math.pow(20000 / 20, 1 - row / H); const bin = Math.round(f / sr * N); const m = Math.hypot(re[bin], im[bin]); const db = 20 * Math.log10(m + 1e-9); const v = Math.max(0, Math.min(1, (db + 40) / 70));
  const o = row * (W * 3 + 1) + 1 + col * 3; img[o] = Math.round(255 * Math.min(1, v * 1.8)); img[o + 1] = Math.round(255 * Math.max(0, v * 1.6 - 0.5)); img[o + 2] = Math.min(255, Math.round(255 * Math.max(0, v * 2 - 1.3) + 60 * v)); } }
const crc = (buf) => { let c, t = []; for (let n = 0; n < 256; n++) { c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } let r = 0xffffffff; for (const v of buf) r = t[(r ^ v) & 255] ^ (r >>> 8); return (r ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const l = Buffer.alloc(4); l.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
fs.writeFileSync(outp, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(img)), chunk('IEND', Buffer.alloc(0))]));
const lv = []; for (let s = 0; s < n; s += sr / 2) { let e = 0, p = 0; for (let i = s; i < Math.min(n, s + sr / 2); i++) { e += x[i] * x[i]; p = Math.max(p, Math.abs(x[i])); } lv.push(`${(s / sr).toFixed(1)}:${(10 * Math.log10(e / (sr / 2) + 1e-12)).toFixed(0)}`); }
console.log(lv.join(' '));
