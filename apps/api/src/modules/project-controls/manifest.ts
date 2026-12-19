import { defineManifest } from '@pax/shared';

/* Project controls (PHASE6_PLAN 6.1; docs/modules/project-controls.md). Sold as a module (ADR-029, family PAX Projects).
   This first step: the schedule (WBS, relationships, calculation on the server). Progress, baselines, periods and EVM
   declare their permissions when they are built (baseline and period closing will be sensitive). */
export const manifest = defineManifest({
  id: 'project-controls',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'pc_',
  entitlement: 'project-controls',
  dependsOn: { required: ['company-core', 'audit', 'jobs', 'platform', 'identity', 'notification', 'documents'] },
  permissions: ['project-controls.schedule.view', 'project-controls.schedule.manage', 'project-controls.progress.update', 'project-controls.baseline.manage',
    /* ADR-089: approves the progress other modules (site, engineering) propose before the schedule changes */
    'project-controls.progress.approve',
    /* PC-6: the resource library and project resources (prices included); seeing unit prices and costs */
    'project-controls.resources.manage', 'project-controls.cost.view',
    /* PC-7: cost accounts, commitments, recorded costs and EVM settings */
    'project-controls.cost.manage',
    /* PC-8: closing the reporting period fixes reported figures (sensitive, docs/modules/project-controls.md 3) */
    'project-controls.period.close',
    /* PC-8b: trends, change requests, client decisions and applying approved changes */
    'project-controls.change.manage',
    /* F-012: the risk register, its responses and the Monte Carlo analysis */
    'project-controls.risk.manage'],
  /* setting the baseline changes what every delay is measured against (docs/modules/project-controls.md 3) */
  sensitivePermissions: ['project-controls.baseline.manage', 'project-controls.period.close'],
  events: { emits: ['project-controls.schedule.calculated', 'project-controls.progress.recorded', 'project-controls.baseline.set', 'project-controls.cost.recorded', 'project-controls.period.closed', 'project-controls.change.decided', 'project-controls.change.implemented'], consumes: ['site.progress.reported', 'engineering.progress.reported', 'engineering.query.change-proposed', 'quality.inspection.accepted', 'quality.inspection.rejected', 'quality.cells.changed'] },
});
