import { expect, test } from 'vitest';
import { relationshipDiff } from '../src';

test('relationships of two versions: added, removed and changed type or lag (F-005)', () => {
  const a = [{ id: '1', code: 'A10', preds: [] }, { id: '2', code: 'A20', preds: [{ id: '1', type: 'FS', lagDays: 0 }] }, { id: '3', code: 'A30', preds: [{ id: '2', type: 'FS', lagDays: 0 }] }];
  const b = [{ id: '1', code: 'A10', preds: [] }, { id: '2', code: 'A20', preds: [{ id: '1', type: 'SS', lagDays: 2 }] }, { id: '3', code: 'A30', preds: [{ id: '1', type: 'FS', lagDays: 0 }] }];
  const d = relationshipDiff(a, b);
  expect(d.known).toBe(true);
  expect(d.added).toEqual([{ from: '1', to: '3', fromCode: 'A10', toCode: 'A30', type: 'FS', lag: 0 }]);
  expect(d.removed).toEqual([{ from: '2', to: '3', fromCode: 'A20', toCode: 'A30', type: 'FS', lag: 0 }]);
  expect(d.changed).toEqual([{ from: '1', to: '2', fromCode: 'A10', toCode: 'A20', type: 'SS', lag: 2, before: { type: 'FS', lag: 0 } }]);
});
test('a revision kept before relationships were recorded says so', () => {
  expect(relationshipDiff([{ id: '1', code: 'A' }], [{ id: '1', code: 'A', preds: [] }]).known).toBe(false);
});
test('a lag alone changing is a change', () => {
  const a = [{ id: '1', code: 'A', preds: [] }, { id: '2', code: 'B', preds: [{ id: '1', type: 'FS', lagDays: 0 }] }];
  const b = [{ id: '1', code: 'A', preds: [] }, { id: '2', code: 'B', preds: [{ id: '1', type: 'FS', lagDays: 3 }] }];
  expect(relationshipDiff(a, b).changed.map((x) => [x.lag, x.before.lag])).toEqual([[3, 0]]);
});
