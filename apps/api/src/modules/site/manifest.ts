import { defineManifest } from '@pax/shared';

/* Site and daily reports (PHASE6_PLAN 6.3; docs/modules/site.md). Sold as a module (family PAX Projects). Works on its
   own; with project-controls (optional) it reads the schedule's activities and the closed period, and its approved
   reports drive the progress of the schedule (event site.progress.reported). */
export const manifest = defineManifest({
  id: 'site',
  version: '0.2.0',
  kind: 'business',
  tablePrefix: 'site_',
  entitlement: 'site',
  dependsOn: { required: ['company-core', 'identity', 'workflow', 'numbering', 'audit', 'jobs', 'documents', 'platform', 'notification'], optional: ['project-controls', 'engineering', 'inventory', 'correspondence', 'procurement'] },
  permissions: [
    /* write and send daily reports of the units one reports for */
    'site.report.create',
    /* read every daily report of the project (others read their own and the ones they approve) */
    'site.report.view',
    /* decide in the route of a daily report (who decides is the unit's approver list) */
    'site.report.approve',
    /* report units, their reporters and approvers, the list of works */
    'site.settings.manage',
    /* work fronts (WF-1): see the board, plan packages, decide a release at risk */
    'site.workfront.view',
    'site.workfront.plan',
    'site.workfront.risk-approve',
  ],
  events: {
    emits: ['site.report.submitted', 'site.report.approved', 'site.report.returned', 'site.progress.reported', 'site.day.approved', 'site.day.reopened', 'site.report.unapproved', 'site.report.cancelled'],
    consumes: ['workflow.request.decided', 'workflow.request.returned', 'workflow.request.withdrawn', 'workflow.request.cancelled'],
  },
});
