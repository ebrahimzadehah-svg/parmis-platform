import { describe, expect, it } from 'vitest';
import { cellKey } from './quality-cells';
import { activityPercent, workCredit, type KeyedWork } from './progress-cells';

const tables = Array.from({ length: 100 }, (_, i) => `T${i + 1}`);
const cells = (comp: string, n: number) => tables.slice(0, n).map((p) => cellKey(comp, p));

describe('progress from the parts of a work measured by place (PC-x)', () => {
  const work: KeyedWork = { id: 'w', activityId: 'a', weight: 1, components: [{ id: 'post', holdPoint: false }, { id: 'rail', holdPoint: false }, { id: 'purlin', holdPoint: true }], places: tables };
  const weights = { post: 50, rail: 30, purlin: 20 };
  it('§7.1 solar tables: posts 80, rails 60, purlins done 50 but accepted 40: 66%, not the 50% of min-of-totals', () => {
    const done = new Set([...cells('post', 80), ...cells('rail', 60), ...cells('purlin', 50)]);
    const accepted = new Set(cells('purlin', 40));
    const c = workCredit(work, weights, done, accepted);
    expect(Math.round(c * 10000) / 100).toBe(66);
    /* the hold point: without acceptance the purlins earn nothing */
    expect(Math.round(workCredit(work, weights, done, new Set()) * 10000) / 100).toBe(58);
  });
  it('counts cells, never totals: purlins on tables without posts still earn only their own weight', () => {
    /* purlins (accepted) on T91-T100 where nothing else is done */
    const done = new Set(tables.slice(90).map((p) => cellKey('purlin', p)));
    const accepted = new Set(done);
    expect(Math.round(workCredit(work, weights, done, accepted) * 10000) / 100).toBe(2);
  });
  it('equal weights when none is set; a work without parts counts its places done; no places earns nothing', () => {
    const done = new Set([...cells('post', 100), ...cells('rail', 100)]);
    expect(Math.round(workCredit(work, {}, done, new Set()) * 1000) / 10).toBe(66.7);
    const bare: KeyedWork = { id: 'b', activityId: 'a', weight: 1, components: [], places: ['L1', 'L2', 'L3', 'L4'] };
    expect(workCredit(bare, {}, new Set([cellKey(null, 'L1'), cellKey(null, 'L2'), cellKey(null, 'GONE')]), new Set())).toBe(0.5);
    expect(workCredit({ ...bare, places: [] }, {}, new Set(), new Set())).toBe(0);
  });
  it('an activity adds each work by place at its weight among all its works, capped at 100', () => {
    /* a quantity work of weight 1 at 50% (base 25 of the 2-weight total) and a place work of weight 1 at 66% */
    expect(activityPercent(25, [{ weight: 1, credit: 0.66 }], 2)).toBe(58);
    expect(activityPercent(100, [{ weight: 1, credit: 1 }], 2)).toBe(100);
    expect(activityPercent(0, [{ weight: 3, credit: 0.5 }], 4)).toBe(37.5);
  });
});
