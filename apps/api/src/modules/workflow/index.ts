import type { PaxModule } from '../../kernel/module';
import { WorkflowService } from './application/workflow.service';
import { WorkflowController } from './http/workflow.controller';
import { manifest } from './manifest';
import { workflowCore } from './migrations/0010_workflow_core';
import { workflowUnitScope } from './migrations/0032_workflow_unit_scope';

export const workflowModule: PaxModule = {
  manifest,
  controllers: [WorkflowController],
  providers: [WorkflowService],
  migrations: { '0010_workflow_core': workflowCore, '0032_workflow_unit_scope': workflowUnitScope },
  /* General approval: one step by the company's executives; when nobody holds the role, the company administrators
     (fallback). Companies change the route with the definition API (an editor arrives with forms in 6.2). */
  requestTypes: [{
    key: 'workflow.general', money: false, approvePermission: 'workflow.general.approve',
    template: {
      name: 'General approval',
      version: {
        thresholds: {}, options: { merge: true, same: true, allowSelfWhenNoOther: false },
        stages: [{ key: 'approval', name: 'Approval', kind: 'approve', completion: 'one', groups: [{ label: 'Management', resolver: 'role:executive' }], slaDays: 3 }],
      },
    },
  }],
  jobHandlers: {
    'workflow.stage-deadline': async (c) => { await c.get<WorkflowService>(WorkflowService).onDeadline(c.ctx, c.payload as { requestId: string; round: number; stage: string }); },
  },
};
