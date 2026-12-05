import { describe, expect, it } from 'vitest';
import { DIFF_COLOURS, diffSheets, joinCells, type Rgba } from '../src/drawing-compare';

/* a white sheet with black rectangles drawn on it */
function sheet(w: number, h: number, rects: [number, number, number, number][]): Rgba {
  const data = new Uint8ClampedArray(w * h * 4).fill(255);
  for (const [x, y, rw, rh] of rects) for (let yy = y; yy < y + rh; yy++) for (let xx = x; xx < x + rw; xx++) { const i = (yy * w + xx) * 4; data[i] = 0; data[i + 1] = 0; data[i + 2] = 0; }
  return { data, width: w, height: h };
}
const px = (r: { overlay: Uint8ClampedArray }, w: number, x: number, y: number) => Array.from(r.overlay.slice((y * w + x) * 4, (y * w + x) * 4 + 3));

describe('comparing two revisions of a drawing (E-2c, ADR-089)', () => {
  it('the same sheet: nothing changed, every mark grey', () => {
    const a = sheet(60, 40, [[5, 5, 20, 3]]);
    const r = diffSheets(a, sheet(60, 40, [[5, 5, 20, 3]]));
    expect(r.changed).toBe(0);
    expect(r.regions).toEqual([]);
    expect(px(r, 60, 10, 6)).toEqual([...DIFF_COLOURS.both]);
    expect(px(r, 60, 50, 30)).toEqual([...DIFF_COLOURS.none]);
  });
  it('a mark only on the earlier revision is red, only on the later blue; each change is one region', () => {
    const r = diffSheets(sheet(96, 96, [[2, 2, 10, 4]]), sheet(96, 96, [[60, 60, 12, 6]]), { cell: 24, minPixels: 6, gap: 0 });
    expect(px(r, 96, 5, 3)).toEqual([...DIFF_COLOURS.earlier]);
    expect(px(r, 96, 65, 62)).toEqual([...DIFF_COLOURS.later]);
    expect(r.changed).toBe(40 + 72);
    expect(r.regions).toEqual([{ x: 0, y: 0, w: 24, h: 24 }, { x: 48, y: 48, w: 24, h: 24 }]);
  });
  it('a line moved by one pixel in rendering is not a change; by five pixels it is', () => {
    const a = sheet(60, 30, [[5, 10, 40, 1]]);
    expect(diffSheets(a, sheet(60, 30, [[5, 11, 40, 1]])).changed).toBe(0);
    expect(diffSheets(a, sheet(60, 30, [[5, 15, 40, 1]])).changed).toBe(80);
  });
  it('a speck below the minimum is not a region; sheets of different sizes are refused', () => {
    const r = diffSheets(sheet(48, 48, []), sheet(48, 48, [[30, 30, 2, 2]]), { minPixels: 6 });
    expect(r.changed).toBe(4);
    expect(r.regions).toEqual([]);
    expect(() => diffSheets(sheet(10, 10, []), sheet(11, 10, []))).toThrow();
  });
  it('touching changed cells join into one rectangle, apart ones stay apart; within the gap they join', () => {
    /* a 4 × 3 grid: cells (0,0),(1,0),(1,1) touch; (3,2) is one empty cell away from (1,1) */
    const counts = [9, 9, 0, 0, 0, 9, 0, 0, 0, 0, 0, 9];
    expect(joinCells(counts, 4, 3, 10, 6, 40, 30, 0)).toEqual([{ x: 0, y: 0, w: 20, h: 20 }, { x: 30, y: 20, w: 10, h: 10 }]);
    expect(joinCells(counts, 4, 3, 10, 6, 40, 30, 1)).toEqual([{ x: 0, y: 0, w: 40, h: 30 }]);
  });
  it('a wall moved a little is one changed area, its old and new place together', () => {
    const a = sheet(200, 100, [[60, 10, 2, 80]]); const b = sheet(200, 100, [[100, 10, 2, 80]]);
    expect(diffSheets(a, b, { cell: 24, gap: 1 }).regions).toHaveLength(1);
    expect(diffSheets(a, b, { cell: 24, gap: 0 }).regions).toHaveLength(2);
  });
});
