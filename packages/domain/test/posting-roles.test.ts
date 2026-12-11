import { describe, expect, it } from 'vitest';
import { DEFAULT_ROLE_ACCOUNTS } from '../src/posting-roles';
import { IR_CHART } from '../src/finance-chart-ir';
import { FR_CHART } from '../src/finance-chart-fr';

describe('posting roles: every default account is an account of its standard chart', () => {
  it.each([['ir', IR_CHART], ['fr', FR_CHART]] as const)('%s', (std, chart) => {
    const codes = new Set(chart.map(([c]) => c));
    const missing = Object.entries(DEFAULT_ROLE_ACCOUNTS[std]).filter(([, a]) => !codes.has(a));
    expect(missing).toEqual([]);
  });
  it('the inventory roles of the Iranian chart (INVENTORY-PURCHASING.md scenarios A, B, D, G)', () => {
    expect(DEFAULT_ROLE_ACCOUNTS.ir).toMatchObject({ inventory: '111401', 'goods-in-transit': '111402', 'grni-clearing': '211101', 'inventory-consumption': '511102', 'inventory-adjustment': '411202' });
  });
});
