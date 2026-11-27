import { defineManifest } from '@pax/shared';

/* Health, safety, environment and quality (PHASE6_PLAN 6.3a; docs/modules/hse-quality.md). Sold as a module (family PAX
   Projects). Works on its own; with site (optional) its man-hours and leading counts come from approved daily reports. */
export const manifest = defineManifest({
  id: 'hse-quality',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'hse_',
  entitlement: 'hse-quality',
  dependsOn: { required: ['company-core', 'identity', 'numbering', 'audit', 'documents', 'notification', 'platform', 'workflow'], optional: ['site'] },
  permissions: [
    /* report incidents and record observations; see one's own (its own resource: a create on 'record' would imply seeing every record) */
    'hse-quality.report.create',
    /* see every safety record of the project and its statistics (not the name of a private case) */
    'hse-quality.record.view',
    /* classify, investigate, assign and verify actions, close and void, manual man-hours, names of private cases */
    'hse-quality.record.manage',
  ],
  events: { emits: [], consumes: [] },
});
