import type { PaxModule } from '../../kernel/module';
import { WorkflowService } from './application/workflow.service';
import { WorkflowController } from './http/workflow.controller';
import { manifest } from './manifest';
import { workflowCore } from './migrations/0010_workflow_core';

export const workflowModule: PaxModule = {
  manifest,
  controllers: [WorkflowController],
  providers: [WorkflowService],
  migrations: { '0010_workflow_core': workflowCore },
  jobHandlers: {
    'workflow.stage-deadline': async (c) => { await c.get<WorkflowService>(WorkflowService).onDeadline(c.ctx, c.payload as { requestId: string; round: number; stage: string }); },
  },
};
