import { defineManifest } from '@pax/shared';

/* Contracts (ADR-090; research docs/research/rnd/F-11-contracting.md): contracts with the client and with
   subcontractors, their items, revisions and ceiling, the deduction rules and the progress certificates. A module of
   its own: without finance it certifies and prints, with finance it asks for the vouchers through requestPosting. */
export const manifest = defineManifest({
  id: 'contracts',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'con_',
  entitlement: 'contracts',
  dependsOn: { required: ['company-core', 'identity', 'audit', 'platform'], optional: ['finance', 'project-controls', 'site', 'quality', 'correspondence', 'documents'] },
  permissions: [
    /* see the contracts and certificates of a place (the subcontract prices need rates.view as well) */
    'contracts.contract.view',
    /* contracts, items, revisions (proposed) and deduction rules */
    'contracts.contract.manage',
    /* approve a revision (raises or lowers the ceiling); never the one who proposed it */
    'contracts.revision.approve',
    /* prepare a certificate and submit it */
    'contracts.certificate.prepare',
    /* approve a certificate (and so its voucher); never the one who prepared it */
    'contracts.certificate.approve',
    /* see the unit prices of subcontracts (confidential, as in the legacy system) */
    'contracts.rates.view',
  ],
  sensitivePermissions: ['contracts.revision.approve', 'contracts.certificate.approve'],
  events: { emits: [], consumes: [] },
});
