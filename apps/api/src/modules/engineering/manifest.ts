import { defineManifest } from '@pax/shared';

/* Engineering and document control (ADR-089; docs/modules/ENGINEERING_DESIGN.md). A module of its own, sold as
   "Engineering and Document Control": the project's documents and drawings, their revisions with their files, the
   internal review on the shared approval engine, transmittals with the client's answer per document, and the comment
   resolution sheet. Site and quality read the drawings usable for construction through its public API. */
export const manifest = defineManifest({
  id: 'engineering',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'eng_',
  entitlement: 'engineering',
  dependsOn: { required: ['company-core', 'identity', 'numbering', 'audit', 'documents', 'notification', 'workflow', 'jobs', 'platform', 'library'], optional: ['project-controls'] },
  permissions: [
    /* see the project's documents, revisions, files, transmittals and comments */
    'engineering.document.view',
    /* register and edit documents, write revisions and their files, submit them for review, answer comments */
    'engineering.document.manage',
    /* approve revisions inside the company (the approval engine's stage) and close comments */
    'engineering.document.approve',
    /* prepare and send transmittals, record the client's answer */
    'engineering.transmittal.send',
    /* the client's or consultant's reviewer: sees only the transmittals sent to them in PAX and answers them (1405/09/15) */
    'engineering.external.review',
  ],
  events: { emits: ['engineering.revision.issued', 'engineering.progress.reported', 'engineering.query.change-proposed'], consumes: ['workflow.request.decided', 'workflow.request.returned', 'workflow.request.withdrawn', 'workflow.request.cancelled'] },
});
