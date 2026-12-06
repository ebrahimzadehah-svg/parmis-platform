/* A QR code (ISO/IEC 18004) of a short text, written here so a printed drawing can carry its own check without a new
   dependency (E-2h, ADR-089). Byte mode, error correction level M (about 15 % of the symbol may be damaged), versions 1
   to 10 (up to 213 bytes: a link to a revision is about 90), the mask with the lowest penalty. Pure: the page draws the
   modules. The algorithm follows the standard; its structure follows Project Nayuki's reference implementation (MIT). */

/* data codewords per block and blocks, level M, versions 1..10: [ec codewords per block, [blocks, data codewords]...] */
const BLOCKS_M: readonly (readonly [number, readonly (readonly [number, number])[]])[] = [
  [10, [[1, 16]]], [16, [[1, 28]]], [26, [[1, 44]]], [18, [[2, 32]]], [24, [[2, 43]]],
  [16, [[4, 27]]], [18, [[4, 31]]], [22, [[2, 38], [2, 39]]], [22, [[3, 36], [2, 37]]], [26, [[4, 43], [1, 44]]],
];
const ALIGN: readonly (readonly number[])[] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];
const REMAINDER = [0, 7, 7, 7, 7, 7, 0, 0, 0, 0];
export const QR_MAX_BYTES = 213;

/* ---------------------------------------------------------------- GF(256) and Reed-Solomon */
const EXP = new Uint8Array(512); const LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]!; })();
const mul = (a: number, b: number) => (a === 0 || b === 0 ? 0 : EXP[LOG[a]! + LOG[b]!]!);
function rsDivisor(degree: number): number[] {
  /* the generator polynomial (x - a^0)(x - a^1)…, leading 1 dropped */
  const r = new Array<number>(degree).fill(0); r[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) { r[j] = mul(r[j]!, root); if (j + 1 < degree) r[j] ^= r[j + 1]!; }
    root = mul(root, 2);
  }
  return r;
}
function rsRemainder(data: readonly number[], divisor: readonly number[]): number[] {
  const r = new Array<number>(divisor.length).fill(0);
  for (const b of data) {
    const f = b ^ r.shift()!; r.push(0);
    divisor.forEach((d, i) => { r[i] ^= mul(d, f); });
  }
  return r;
}

/* ---------------------------------------------------------------- codewords */
function codewords(bytes: Uint8Array): { version: number; words: number[] } {
  for (let v = 1; v <= 10; v++) {
    const [ec, groups] = BLOCKS_M[v - 1]!;
    const capacity = groups.reduce((s, [n, d]) => s + n * d, 0);
    const countBits = v <= 9 ? 8 : 16;
    const bits = 4 + countBits + bytes.length * 8;
    if (bits > capacity * 8) continue;
    /* the bit stream: mode 0100 (bytes), the count, the bytes, a terminator, to a byte, then pad bytes */
    const bb: number[] = [];
    const put = (val: number, n: number) => { for (let i = n - 1; i >= 0; i--) bb.push((val >>> i) & 1); };
    put(4, 4); put(bytes.length, countBits); for (const b of bytes) put(b, 8);
    put(0, Math.min(4, capacity * 8 - bb.length));
    while (bb.length % 8) bb.push(0);
    const data: number[] = [];
    for (let i = 0; i < bb.length; i += 8) data.push(bb.slice(i, i + 8).reduce((a, x) => (a << 1) | x, 0));
    for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);
    /* split in blocks, add error correction, interleave */
    const div = rsDivisor(ec);
    const blocks: { d: number[]; e: number[] }[] = [];
    let k = 0;
    for (const [n, d] of groups) for (let i = 0; i < n; i++) { const part = data.slice(k, k + d); k += d; blocks.push({ d: part, e: rsRemainder(part, div) }); }
    const words: number[] = [];
    const maxD = Math.max(...blocks.map((b) => b.d.length));
    for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) words.push(b.d[i]!);
    for (let i = 0; i < ec; i++) for (const b of blocks) words.push(b.e[i]!);
    return { version: v, words };
  }
  throw new RangeError(`QR: more than ${QR_MAX_BYTES} bytes`);
}

/* ---------------------------------------------------------------- the symbol */
type Grid = { size: number; dark: boolean[][]; fn: boolean[][] };
const set = (g: Grid, x: number, y: number, dark: boolean) => { g.dark[y]![x] = dark; g.fn[y]![x] = true; };
function functionPatterns(g: Grid, version: number) {
  const s = g.size;
  for (let i = 0; i < s; i++) { set(g, 6, i, i % 2 === 0); set(g, i, 6, i % 2 === 0); }
  const finder = (cx: number, cy: number) => {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = cx + dx; const y = cy + dy; const d = Math.max(Math.abs(dx), Math.abs(dy));
      if (x >= 0 && x < s && y >= 0 && y < s) set(g, x, y, d !== 2 && d !== 4);
    }
  };
  finder(3, 3); finder(s - 4, 3); finder(3, s - 4);
  const al = ALIGN[version - 1]!;
  for (let i = 0; i < al.length; i++) for (let j = 0; j < al.length; j++) {
    if ((i === 0 && j === 0) || (i === 0 && j === al.length - 1) || (i === al.length - 1 && j === 0)) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(g, al[i]! + dx, al[j]! + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  formatBits(g, 0); /* reserved now, written with the chosen mask */
  if (version >= 7) {
    let r = version; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const bits = (version << 12) | r;
    for (let i = 0; i < 18; i++) { const bit = ((bits >>> i) & 1) !== 0; const a = s - 11 + (i % 3); const b = Math.floor(i / 3); set(g, a, b, bit); set(g, b, a, bit); }
  }
}
function formatBits(g: Grid, mask: number) {
  const s = g.size;
  const data = (0 << 3) | mask; /* level M is 00 */
  let r = data; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
  const bits = ((data << 10) | r) ^ 0x5412;
  const bit = (i: number) => ((bits >>> i) & 1) !== 0;
  for (let i = 0; i <= 5; i++) set(g, 8, i, bit(i));
  set(g, 8, 7, bit(6)); set(g, 8, 8, bit(7)); set(g, 7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(g, 14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(g, s - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(g, 8, s - 15 + i, bit(i));
  set(g, 8, s - 8, true);
}
function place(g: Grid, words: readonly number[], remainder: number) {
  const s = g.size; const total = words.length * 8 + remainder;
  let i = 0;
  for (let right = s - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < s; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j; const up = ((right + 1) & 2) === 0; const y = up ? s - 1 - vert : vert;
      if (!g.fn[y]![x] && i < total) { g.dark[y]![x] = i < words.length * 8 ? ((words[i >>> 3]! >>> (7 - (i & 7))) & 1) !== 0 : false; i++; }
    }
  }
}
const MASKS: readonly ((x: number, y: number) => boolean)[] = [
  (x, y) => (x + y) % 2 === 0, (_x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
function applyMask(g: Grid, m: number) { for (let y = 0; y < g.size; y++) for (let x = 0; x < g.size; x++) if (!g.fn[y]![x] && MASKS[m]!(x, y)) g.dark[y]![x] = !g.dark[y]![x]; }
/* the standard's four penalty rules: runs, 2x2 blocks, finder-like patterns, dark/light balance */
function penalty(d: readonly (readonly boolean[])[]): number {
  const s = d.length; let p = 0;
  const lines: boolean[][] = [];
  for (let i = 0; i < s; i++) { lines.push([...d[i]!]); lines.push(d.map((row) => row[i]!)); }
  for (const line of lines) {
    let run = 1;
    for (let i = 1; i <= s; i++) { if (i < s && line[i] === line[i - 1]) run++; else { if (run >= 5) p += run - 2; run = 1; } }
    const str = line.map((b) => (b ? '1' : '0')).join('');
    for (const pat of ['10111010000', '00001011101']) { let k = str.indexOf(pat); while (k >= 0) { p += 40; k = str.indexOf(pat, k + 1); } }
  }
  for (let y = 0; y < s - 1; y++) for (let x = 0; x < s - 1; x++) { const c = d[y]![x]; if (c === d[y]![x + 1] && c === d[y + 1]![x] && c === d[y + 1]![x + 1]) p += 3; }
  const dark = d.reduce((n, row) => n + row.filter(Boolean).length, 0);
  p += Math.floor(Math.abs(dark * 20 - s * s * 10) / (s * s)) * 10;
  return p;
}

/* The modules of the symbol, row by row (true: dark), without the quiet zone; the page adds four modules around it. The
   mask is the one with the lowest penalty, unless one is asked for (the checks read every mask back). */
export function qrMatrix(text: string, opts: { mask?: number } = {}): boolean[][] {
  const bytes = new TextEncoder().encode(text);
  const { version, words } = codewords(bytes);
  const size = version * 4 + 17;
  const blank = (): Grid => ({ size, dark: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)), fn: Array.from({ length: size }, () => new Array<boolean>(size).fill(false)) });
  const base = blank(); functionPatterns(base, version); place(base, words, REMAINDER[version - 1]!);
  let best: boolean[][] | null = null; let bestP = Infinity;
  for (const m of opts.mask === undefined ? [0, 1, 2, 3, 4, 5, 6, 7] : [opts.mask]) {
    const g: Grid = { size, dark: base.dark.map((r) => [...r]), fn: base.fn.map((r) => [...r]) };
    applyMask(g, m); formatBits(g, m);
    const p = penalty(g.dark);
    if (p < bestP) { bestP = p; best = g.dark; }
  }
  return best!;
}
