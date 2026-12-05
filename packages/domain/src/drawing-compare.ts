/* Comparing two revisions of a drawing, E-2c (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 11). Pure: two
   rendered sheets as RGBA pixels of the same size give the overlay leading tools show (Procore and Bluebeam: what is
   only on the earlier revision in one colour, only on the later in another, what both have in grey) and the areas that
   changed, as rectangles to cloud. Rendering a PDF to pixels is the page's job; this works on any raster. */

export interface Rgba { data: Uint8ClampedArray | Uint8Array; width: number; height: number }
export interface DiffRegion { x: number; y: number; w: number; h: number }
export interface DiffResult { overlay: Uint8ClampedArray; changed: number; inked: number; regions: DiffRegion[] }

/* how dark a pixel is, 0 (white or transparent) to 255 (black) */
const ink = (d: Uint8ClampedArray | Uint8Array, i: number) => {
  const a = d[i + 3]! / 255;
  const lum = 0.299 * d[i]! + 0.587 * d[i + 1]! + 0.114 * d[i + 2]!;
  return Math.round((255 - lum) * a);
};

/* the colours of the overlay: earlier only, later only, both (dark grey), neither (white) */
export const DIFF_COLOURS = { earlier: [220, 38, 38], later: [37, 99, 235], both: [90, 90, 90], none: [255, 255, 255] } as const;

/* A pixel is inked when darker than the threshold. A pixel changed when one revision inks it and the other does not,
   counting a mark of the other revision within `tolerance` pixels as the same (a line moved by a pixel in rendering is
   not a change). Changed pixels are gathered on a grid of `cell` pixels; a cell with at least `minPixels` changed pixels
   is changed, and changed cells at most `gap` empty cells apart are joined into one region (a line moved a little is
   one change, not its old and its new place). */
export function diffSheets(a: Rgba, b: Rgba, opts: { threshold?: number; tolerance?: number; cell?: number; minPixels?: number; gap?: number } = {}): DiffResult {
  if (a.width !== b.width || a.height !== b.height) throw new Error('sheets of different sizes');
  const { width: w, height: h } = a;
  const threshold = opts.threshold ?? 96; const tol = opts.tolerance ?? 1; const cell = opts.cell ?? 24; const minPixels = opts.minPixels ?? 6;
  const n = w * h;
  const ia = new Uint8Array(n); const ib = new Uint8Array(n);
  for (let p = 0; p < n; p++) { ia[p] = ink(a.data, p * 4) >= threshold ? 1 : 0; ib[p] = ink(b.data, p * 4) >= threshold ? 1 : 0; }
  const near = (m: Uint8Array, x: number, y: number) => {
    for (let dy = -tol; dy <= tol; dy++) for (let dx = -tol; dx <= tol; dx++) {
      const xx = x + dx; const yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < w && yy < h && m[yy * w + xx]) return true;
    }
    return false;
  };
  const out = new Uint8ClampedArray(n * 4);
  const cw = Math.ceil(w / cell); const ch = Math.ceil(h / cell);
  const counts = new Uint32Array(cw * ch);
  let changed = 0; let inked = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = y * w + x; const A = ia[p]; const B = ib[p];
    let c: readonly number[] = DIFF_COLOURS.none;
    if (A || B) inked++;
    if (A && B) c = DIFF_COLOURS.both;
    else if (A && !near(ib, x, y)) { c = DIFF_COLOURS.earlier; changed++; counts[Math.floor(y / cell) * cw + Math.floor(x / cell)]!++; }
    else if (B && !near(ia, x, y)) { c = DIFF_COLOURS.later; changed++; counts[Math.floor(y / cell) * cw + Math.floor(x / cell)]!++; }
    else if (A || B) c = DIFF_COLOURS.both;
    out[p * 4] = c[0]!; out[p * 4 + 1] = c[1]!; out[p * 4 + 2] = c[2]!; out[p * 4 + 3] = 255;
  }
  return { overlay: out, changed, inked, regions: joinCells(counts, cw, ch, cell, minPixels, w, h, opts.gap ?? 1) };
}

/* the changed cells joined into rectangles: cells at most `gap` empty cells apart form one region, its bounding box */
export function joinCells(counts: ArrayLike<number>, cw: number, ch: number, cell: number, minPixels: number, w: number, h: number, gap = 0): DiffRegion[] {
  const reach = 1 + Math.max(0, gap);
  const seen = new Uint8Array(cw * ch);
  const out: DiffRegion[] = [];
  for (let i = 0; i < cw * ch; i++) {
    if (seen[i] || counts[i]! < minPixels) continue;
    let x0 = cw, y0 = ch, x1 = -1, y1 = -1;
    const stack = [i]; seen[i] = 1;
    while (stack.length) {
      const k = stack.pop()!; const cx = k % cw; const cy = Math.floor(k / cw);
      x0 = Math.min(x0, cx); y0 = Math.min(y0, cy); x1 = Math.max(x1, cx); y1 = Math.max(y1, cy);
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
        const nx = cx + dx; const ny = cy + dy; const j = ny * cw + nx;
        if (nx >= 0 && ny >= 0 && nx < cw && ny < ch && !seen[j] && counts[j]! >= minPixels) { seen[j] = 1; stack.push(j); }
      }
    }
    out.push({ x: x0 * cell, y: y0 * cell, w: Math.min(w, (x1 + 1) * cell) - x0 * cell, h: Math.min(h, (y1 + 1) * cell) - y0 * cell });
  }
  return out.sort((p, q) => p.y - q.y || p.x - q.x);
}
