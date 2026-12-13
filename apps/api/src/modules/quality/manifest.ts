import { defineManifest } from '@pax/shared';

/* Quality assurance and quality control (ADR-049; docs/modules/QUALITY_DESIGN.md). A module of its own, apart from health
   and safety: inspection and test plans, inspection requests, nonconformities, punch list, dossiers. Works on its own;
   with site (optional) its works are the site's list of works. */
export const manifest = defineManifest({
  id: 'quality',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'qc_',
  entitlement: 'quality',
  dependsOn: { required: ['company-core', 'identity', 'numbering', 'audit', 'documents', 'notification', 'platform', 'workflow', 'library', 'jobs'], optional: ['site', 'engineering', 'project-controls'] },
  permissions: [
    /* see the plans, inspections, nonconformities and punch items of a place */
    'quality.record.view',
    /* request inspections, raise nonconformities and punch items, mark one's punch items done */
    'quality.record.request',
    /* the inspection and test plans, results, dispositions, verification, closing and the corrective actions */
    'quality.record.manage',
  ],
  /* Q-x: an acceptance of places of a work measured by place (project controls gives credit to its cells) */
  events: { emits: ['quality.inspection.accepted', 'quality.inspection.rejected', 'quality.cells.changed'], consumes: [] },
});
