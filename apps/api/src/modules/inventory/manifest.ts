import { defineManifest } from '@pax/shared';

/* Inventory (docs/research/rnd/INVENTORY-PURCHASING.md): items, warehouses, receipts, issues, transfers, returns,
   counts, the immutable moves and the stock card, valued at the moving average. A module of its own: without
   procurement a receipt needs its reason; without finance it keeps quantities and values and asks for no voucher; with
   finance (entitled, the legal entity keeps books) a posted document asks finance for its voucher through
   requestPosting, by role, in the same transaction. */
export const manifest = defineManifest({
  id: 'inventory',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'inv_',
  entitlement: 'inventory',
  dependsOn: { required: ['company-core', 'identity', 'audit', 'numbering', 'platform', 'documents'], optional: ['finance', 'project-controls', 'procurement'] },
  permissions: [
    /* see the warehouses, the stock and the stock card of a place */
    'inventory.stock.view',
    /* receive into a warehouse (with or without an order) */
    'inventory.stock.receive',
    /* issue to a project, transfer, return, scrap */
    'inventory.stock.issue',
    /* count the stock of a warehouse */
    'inventory.stock.count',
    /* approve a count's adjustment (never the one who counted) and reverse a posted document */
    'inventory.stock.adjust',
    /* items, warehouses and their keepers */
    'inventory.settings.manage',
  ],
  sensitivePermissions: ['inventory.stock.adjust'],
  events: { emits: ['inventory.stock.moved'], consumes: [] },
});
