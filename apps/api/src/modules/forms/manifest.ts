import { defineManifest } from '@pax/shared';

/* Forms (PHASE6_PLAN 6.2; docs/modules/forms.md). A shared service of the core: every company has it. Approval runs on
   the workflow engine (one request type per ready-made form) and numbers come from numbering. */
export const manifest = defineManifest({
  id: 'forms',
  version: '0.3.0',
  kind: 'shared-service',
  tablePrefix: 'frm_',
  entitlement: null,
  dependsOn: { required: ['company-core', 'identity', 'workflow', 'numbering', 'audit', 'jobs', 'notification', 'documents', 'library'] },
  permissions: [
    /* fill in and send forms in the projects (or the company) of the scope; one's own forms are always visible */
    'forms.entry.create',
    /* see every form of the scope, except personnel forms (leave, penalty, advance...) */
    'forms.submission.view',
    /* personnel forms of others: only HR and management (docs/modules/forms.md 3) */
    'forms.personnel.view',
    /* record sending to the client and the client's answer */
    'forms.client.respond',
    /* approver in the forms' routes (the route decides who; this permission is the right to decide at all) */
    'forms.approval.decide',
    /* form builder and company settings of the forms (F-2) */
    'forms.definition.manage',
    /* follow up the action items of minutes in the scope: close, cancel, re-date (F-2); owners update their own */
    'forms.action.manage',
  ],
  sensitivePermissions: ['forms.personnel.view', 'forms.definition.manage'],
  events: {
    emits: ['forms.submission.submitted', 'forms.submission.decided', 'forms.submission.voided', 'forms.client.answered', 'forms.definition.published', 'forms.action.closed', 'forms.client.sent'],
    consumes: ['workflow.request.decided', 'workflow.request.returned', 'workflow.request.withdrawn', 'workflow.request.cancelled'],
  },
});
