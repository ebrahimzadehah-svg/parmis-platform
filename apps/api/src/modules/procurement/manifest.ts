import { defineManifest } from '@pax/shared';

/* Procurement (docs/research/rnd/INVENTORY-PURCHASING.md): purchase requisitions and purchase orders. A module of its
   own: orders are approved on the company's approval route (by amount); with inventory, a receipt is made against an
   approved order and never beyond it; the supplier invoice and the payment stay in finance (ADR-066, ADR-068). */
export const manifest = defineManifest({
  id: 'procurement',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'prc_',
  entitlement: 'procurement',
  dependsOn: { required: ['company-core', 'identity', 'audit', 'numbering', 'workflow', 'platform'], optional: ['inventory', 'finance', 'project-controls'] },
  permissions: [
    /* ask for goods or services (site, warehouse, engineering) */
    'procurement.requisition.create',
    /* approve or reject a requisition (never one's own) */
    'procurement.requisition.approve',
    /* see the orders of a place */
    'procurement.order.view',
    /* prepare, submit and revise orders (the buyer) */
    'procurement.order.manage',
    /* decide on an order in its approval route (never one's own) */
    'procurement.order.approve',
  ],
  sensitivePermissions: ['procurement.order.approve'],
  events: { emits: ['procurement.order.approved'], consumes: ['workflow.request.decided', 'workflow.request.returned', 'workflow.request.withdrawn', 'workflow.request.cancelled'] },
});
