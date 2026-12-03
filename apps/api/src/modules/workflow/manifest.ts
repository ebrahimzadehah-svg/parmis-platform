import { defineManifest } from '@pax/shared';

/* Workflow engine core (WORKFLOW_ENGINE; ADR-023 moved the core into Phase 3). Forms and module definitions: 6.2. */
export const manifest = defineManifest({
  id: 'workflow',
  version: '0.1.0',
  kind: 'shared-service',
  tablePrefix: 'wf_',
  entitlement: null,
  dependsOn: { required: ['company-core', 'jobs', 'notification', 'audit', 'identity', 'documents', 'library'] },
  permissions: [
    'workflow.definition.view', 'workflow.definition.manage',
    'workflow.request.view', 'workflow.request.override', 'workflow.request.reassign',
    'workflow.delegation.manage', 'workflow.authority.view', 'workflow.authority.manage',
    /* General approval request (memo-style: title, description, optional project), the first request type usable
       before the business modules (PHASE3_PLAN 3.8) */
    'workflow.general.submit', 'workflow.general.approve',
  ],
  /* Changing routes, authority or decisions of others (AI_ACTION_POLICY F-1, F-3) */
  sensitivePermissions: ['workflow.definition.manage', 'workflow.request.override', 'workflow.request.reassign', 'workflow.authority.manage', 'workflow.delegation.manage'],
  events: {
    emits: [
      'workflow.request.submitted', 'workflow.stage.activated', 'workflow.request.decided', 'workflow.request.returned',
      'workflow.request.withdrawn', 'workflow.request.cancelled', 'workflow.stage.escalated', 'workflow.definition.published', 'workflow.authority-rule.changed',
      /* ADR-047: procedure runs and their deadlines */
      'workflow.procedure.started', 'workflow.procedure.completed', 'workflow.deadline.breached', 'workflow.deadline.escalated',
    ],
  },
});
