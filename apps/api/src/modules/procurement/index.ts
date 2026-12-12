import type { EventHandler, PaxModule } from '../../kernel/module';
import { ORDER_REQUEST, ProcurementService } from './application/procurement.service';
import { ProcurementController } from './http/procurement.controller';
import { manifest } from './manifest';
import { procurementCore } from './migrations/0154_procurement_core';

/* the order follows its approval request */
const follow: EventHandler = async (e, c) => {
  const p = e.payload as { subject?: { module: string; type: string; id: string } };
  if (p.subject) await c.get<ProcurementService>(ProcurementService).onRequestClosed(c.ctx, p.subject);
};

export const procurementModule: PaxModule = {
  manifest,
  controllers: [ProcurementController],
  providers: [ProcurementService],
  migrations: { '0154_procurement_core': procurementCore },
  /* the procurement manager approves; above the company's threshold "order-large" the project manager too (a threshold
     not set makes the stage run: the safe direction); the company may change the route */
  requestTypes: [{
    key: ORDER_REQUEST, money: true, approvePermission: 'procurement.order.approve',
    template: { name: 'Purchase order', version: { thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false }, stages: [
      { key: 'procurement', name: 'Procurement manager', kind: 'approve', completion: 'one', groups: [{ label: 'Procurement manager', resolver: 'role:procurement-manager' }], slaDays: 2 },
      { key: 'pm', name: 'Project manager (large orders)', kind: 'approve', completion: 'one', groups: [{ label: 'Project manager', resolver: 'role:project-manager' }], slaDays: 2, condition: { field: 'amount', op: 'gt', threshold: 'order-large' } },
    ] } },
  }],
  eventHandlers: {
    'workflow.request.decided': { 'procurement-order': follow },
    'workflow.request.returned': { 'procurement-order': follow },
    'workflow.request.withdrawn': { 'procurement-order': follow },
    'workflow.request.cancelled': { 'procurement-order': follow },
  },
};
