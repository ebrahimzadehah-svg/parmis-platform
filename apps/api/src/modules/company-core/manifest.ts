import { defineManifest } from '@pax/shared';

const crud = (resource: string, actions: string[]) => actions.map((a) => `company-core.${resource}.${a}`);

/* Company Core is always entitled (S-1). Permissions are code; roles are tenant data (P-2). */
export const manifest = defineManifest({
  id: 'company-core',
  version: '0.1.0',
  kind: 'platform',
  tablePrefix: 'core_',
  entitlement: null,
  dependsOn: { required: ['platform', 'identity'] },
  permissions: [
    ...crud('profile', ['view', 'manage']),
    ...crud('legal-entity', ['view', 'manage']),
    ...crud('org-unit', ['view', 'manage']),
    ...crud('project', ['view', 'create', 'manage']),
    /* ADR-043: operational units (site, factory, plant, warehouse, branch…) and basic portfolios */
    ...crud('operational-unit', ['view', 'manage']),
    ...crud('portfolio', ['view', 'manage']),
    ...crud('person', ['view', 'manage']),
    ...crud('business-partner', ['view', 'manage']),
    ...crud('member', ['view', 'invite', 'manage']),
    ...crud('role', ['view', 'manage', 'assign']),
    ...crud('security-policy', ['view', 'manage']),
    /* ADR-046: the management profile of each module and level; lowering one switches controls off (sensitive) */
    ...crud('management-profile', ['view', 'manage']),
  ],
  /* Changing who can do what (F-3 of AI_ACTION_POLICY; step-up, PERMISSION_MODEL 7) */
  sensitivePermissions: ['company-core.role.manage', 'company-core.role.assign', 'company-core.member.manage', 'company-core.security-policy.manage', 'company-core.management-profile.manage'],
  events: { emits: ['company-core.access.changed', 'company-core.member.activated', 'company-core.project.created', 'company-core.project.archived',
    'company-core.operational-unit.created', 'company-core.operational-unit.archived', 'company-core.portfolio.created', 'company-core.portfolio.archived'] },
});
