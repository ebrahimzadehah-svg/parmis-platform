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
  /* PRC-02: the procurement manager approves; the company adds stages and amount thresholds in its route (a stage with a
     threshold not set would always run, and a stage of a role without procurement.order.approve would stall) */
  requestTypes: [{
    key: ORDER_REQUEST, money: true, approvePermission: 'procurement.order.approve',
    template: { name: 'Purchase order', version: { thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false }, stages: [
      { key: 'procurement', name: 'Procurement manager', kind: 'approve', completion: 'one', groups: [{ label: 'Procurement manager', resolver: 'role:procurement-manager' }], slaDays: 2 },
    ] } },
  }],
  eventHandlers: {
    'workflow.request.decided': { 'procurement-order': follow },
    'workflow.request.returned': { 'procurement-order': follow },
    'workflow.request.withdrawn': { 'procurement-order': follow },
    'workflow.request.cancelled': { 'procurement-order': follow },
  },
};
