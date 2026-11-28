import type { PaxModule } from '../../kernel/module';
import { WorkflowService } from './application/workflow.service';
import { ProcedureService } from './application/procedure.service';
import { CapaService } from './application/capa.service';
import { workflowCapa } from './migrations/0049_workflow_capa';
import { workflowFollowUp } from './migrations/0051_workflow_followup';
import { WorkflowController } from './http/workflow.controller';
import { manifest } from './manifest';
import { workflowCore } from './migrations/0010_workflow_core';
import { workflowUnitScope } from './migrations/0032_workflow_unit_scope';
import { workflowProcedures } from './migrations/0046_workflow_procedures';

export const workflowModule: PaxModule = {
  manifest,
  controllers: [WorkflowController],
  providers: [WorkflowService, ProcedureService, CapaService],
  migrations: { '0010_workflow_core': workflowCore, '0032_workflow_unit_scope': workflowUnitScope, '0046_workflow_procedures': workflowProcedures, '0049_workflow_capa': workflowCapa, '0051_workflow_followup': workflowFollowUp },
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
    /* a step of a deadline's ladder: reminder, warning, breach or escalation (ADR-047) */
    'workflow.deadline-step': async (c) => { await c.get<ProcedureService>(ProcedureService).onLadderStep(c.ctx, c.payload as { deadlineId: string; due: number; index: number }); },
  },
  /* every hour: reminders, notices and escalations of action due dates (ADR-047 phase 5b) */
  cronTasks: [{ name: 'workflow.capa-follow-up', everyMinutes: 60, run: async (get) => { await get<CapaService>(CapaService).followUpAll(Date.now() + 20_000); } }],
};
