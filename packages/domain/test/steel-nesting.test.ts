import { describe, expect, it } from 'vitest';
import { planBars, planPlates, stockToBuy } from '../src/steel-nesting';

const pcs = (mark: string, length: number, n: number) => Array.from({ length: n }, (_, i) => ({ mark: `${mark}-${i + 1}`, length }));
const rules = { kerf: 3, minRemnant: 500 };

describe('profiles on bars WF-4d', () => {
  it('BFD with the kerf: 2×2500, 3×1800, 2×900 on 6 m bars open 3 bars; 91 mm waste, 591 and 5097 kept; yield 67.78 %', () => {
    const p = planBars([...pcs('A', 2500, 2), ...pcs('B', 1800, 3), ...pcs('C', 900, 2)], [], 6000, rules);
    expect(p.opened).toBe(3);
    expect(p.bars.map((b) => [b.pieces.join(), b.left])).toEqual([['A-1,A-2,C-1', 91], ['B-1,B-2,B-3', 591], ['C-2', 5097]]);
    expect(p.waste).toBe(91);
    expect(p.remnants).toEqual([591, 5097]);
    expect(p.yield).toBe(67.78);
  });
  it('a usable remnant is taken before a new bar; a piece using a bar exactly takes no kerf; longer than the bar is unplaced', () => {
    const p = planBars(pcs('C', 900, 1), [{ id: 'R1', length: 1000 }], 6000, rules);
    expect(p.opened).toBe(0);
    expect(p.bars[0]).toMatchObject({ id: 'R1', remnant: true, left: 97, usable: false });
    expect(planBars(pcs('X', 6000, 1), [], 6000, rules).bars[0]!.left).toBe(0);
    expect(planBars(pcs('L', 6500, 1), [], 6000, rules).unplaced).toEqual(['L-1']);
  });
  it('the same pieces in another order give the same plan', () => {
    const a = [...pcs('A', 2500, 2), ...pcs('B', 1800, 3), ...pcs('C', 900, 2)];
    expect(planBars([...a].reverse(), [], 6000, rules)).toEqual(planBars(a, [], 6000, rules));
  });
});

describe('plates on sheets WF-4d', () => {
  it('four 1500×1000 parts on 3000×1500 sheets: two per sheet, 2 sheets, yield 66.67 %', () => {
    const p = planPlates(Array.from({ length: 4 }, (_, i) => ({ mark: `P${i + 1}`, w: 1500, h: 1000 })), [], { w: 3000, h: 1500 }, 0);
    expect(p.opened).toBe(2);
    expect(p.sheets.map((s) => s.parts.length)).toEqual([2, 2]);
    expect(p.yield).toBe(66.67);
    expect(p.sheets[0]!.parts.map((x) => [x.x, x.y])).toEqual([[0, 0], [1500, 0]]);
  });
  it('a part fits only rotated; a remnant sheet first; a part larger than any sheet is unplaced; kerf spaces parts', () => {
    expect(planPlates([{ mark: 'R', w: 1400, h: 2800 }], [], { w: 3000, h: 1500 }, 0).sheets[0]!.parts[0]).toMatchObject({ rotated: true, w: 2800, h: 1400 });
    expect(planPlates([{ mark: 'R', w: 1400, h: 2800, rotate: false }], [], { w: 3000, h: 1500 }, 0).unplaced).toEqual(['R']);
    const rem = planPlates([{ mark: 'S', w: 500, h: 400 }], [{ id: 'RS1', w: 800, h: 600 }], { w: 3000, h: 1500 }, 0);
    expect(rem.opened).toBe(0);
    expect(rem.sheets[0]!.id).toBe('RS1');
    expect(planPlates([{ mark: 'B', w: 4000, h: 2000 }], [], { w: 3000, h: 1500 }, 0).unplaced).toEqual(['B']);
    const k = planPlates([{ mark: 'K1', w: 1000, h: 500 }, { mark: 'K2', w: 1000, h: 500 }], [], { w: 3000, h: 1500 }, 5);
    expect(k.sheets[0]!.parts.map((x) => x.x)).toEqual([0, 1005]);
  });
  it('stock to buy: the new bars or sheets opened, per section', () => {
    expect(stockToBuy([{ key: 'IPE200', opened: 3 }, { key: 'PL10-S275', opened: 0 }])).toEqual([{ key: 'IPE200', count: 3 }]);
  });
});
