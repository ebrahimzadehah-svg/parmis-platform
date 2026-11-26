import { ACTION_CLASSES, defineManifest } from '@pax/shared';

/* PAX Intelligence (ADR-019). Reserved in Phase 3 (PR-09, MP-01, AP-04): permission names only, no code, no provider.
   Every ai.* permission is sensitive: never implied, never granted by a template except ai.policy.view. */
const actionPermissions = ACTION_CLASSES.filter((c) => c !== 'prohibited').map((c) => `ai.action.${c}`);
const permissions = [
  'ai.assistant.use', 'ai.policy.view', 'ai.policy.manage', 'ai.agent.execute-high-risk',
  'ai.memory.manage-personal', 'ai.memory.read-project', 'ai.memory.manage-project', 'ai.memory.read-company', 'ai.memory.manage-company',
  ...actionPermissions,
];

export const manifest = defineManifest({
  id: 'ai',
  version: '0.0.1',
  kind: 'shared-service',
  tablePrefix: 'ai_',
  entitlement: 'ai',
  dependsOn: { required: ['company-core'] },
  permissions,
  sensitivePermissions: permissions.filter((p) => p !== 'ai.policy.view' && p !== 'ai.assistant.use'),
  ai: { tools: [] },
});
