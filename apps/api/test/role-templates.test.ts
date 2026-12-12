import { describe, expect, it } from 'vitest';
import { ROLE_TEMPLATES } from '../src/modules/company-core/application/role-templates';

/* DEF-136: two templates of the same key undo each other on every sync (a role "storekeeper" existed among the forms'
   signature-chain roles when inventory added its own); every template key is unique */
describe('role templates', () => {
  it('every key is unique', () => {
    const keys = ROLE_TEMPLATES.map((t) => t.key);
    expect(keys.filter((k, i) => keys.indexOf(k) !== i)).toEqual([]);
  });
  it('the storekeeper keeps the warehouses (inventory, ADR-092) and adjusts nothing', () => {
    const t = ROLE_TEMPLATES.find((x) => x.key === 'storekeeper')!;
    const all = ['inventory.stock.view', 'inventory.stock.receive', 'inventory.stock.issue', 'inventory.stock.count', 'inventory.stock.adjust', 'inventory.settings.manage', 'company-core.project.view'];
    const p = t.permissions(all, new Set(['inventory.stock.adjust']));
    expect(p).toEqual(expect.arrayContaining(['inventory.stock.receive', 'inventory.stock.issue']));
    expect(p).not.toContain('inventory.stock.adjust');
    expect(p).not.toContain('inventory.settings.manage');
  });
});
