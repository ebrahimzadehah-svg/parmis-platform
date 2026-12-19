/* F-078: the tidy layout of the organisation tree */
import { describe, expect, it } from 'vitest';
import { layoutTree, type TreeNode } from '../src/charts/org-tree';

const n = (key: string, children: TreeNode[] = []): TreeNode => ({ key, label: key, children });
describe('org tree layout (F-078)', () => {
  it('every leaf takes the next row, a parent stands between its first and last child, levels go sideways', () => {
    const L = layoutTree([n('pm', [n('site', [n('w1'), n('w2'), n('w3')]), n('hse')])], { cardW: 100, cardH: 40, colGap: 20, rowGap: 10 });
    const at = Object.fromEntries(L.items.map((i) => [i.node.key, i]));
    expect([at.w1!.y, at.w2!.y, at.w3!.y, at.hse!.y]).toEqual([20, 70, 120, 170]);
    expect(at.site!.y).toBe(70);
    expect(at.pm!.y).toBe(120);
    expect([at.pm!.x, at.site!.x, at.w1!.x]).toEqual([0, 120, 240]);
    expect(L.width).toBe(340);
    expect(L.height).toBe(190);
    expect(L.edges).toHaveLength(5);
  });
  it('several roots stack; an empty tree has no size', () => {
    const L = layoutTree([n('a'), n('b')], { cardW: 100, cardH: 40, colGap: 20, rowGap: 10 });
    expect(L.items.map((i) => i.y)).toEqual([20, 70]);
    expect(layoutTree([], { cardW: 100, cardH: 40, colGap: 20, rowGap: 10 })).toMatchObject({ items: [], height: 0 });
  });
});
