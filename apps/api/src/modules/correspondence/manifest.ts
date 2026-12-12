import { defineManifest } from '@pax/shared';

/* Correspondence and secretariat (COR-1, ADR-094; research docs/research/rnd/CORRESPONDENCE.md): letters out, in and
   internal, signed by authorised signatories, numbered on the secretariat's register, typeset by the server into a
   frozen vector PDF and dispatched by hand, post or e-mail; referrals and answers tracked. A module of its own: it works
   without engineering, contracts or finance. */
export const manifest = defineManifest({
  id: 'correspondence',
  version: '0.1.0',
  kind: 'business',
  tablePrefix: 'cor_',
  entitlement: 'correspondence',
  dependsOn: { required: ['company-core', 'identity', 'audit', 'platform', 'numbering', 'documents', 'notification'], optional: ['forms', 'engineering', 'contracts'] },
  permissions: [
    /* see the normal letters of a place */
    'correspondence.letter.view',
    /* write outgoing and internal letters (drafts) */
    'correspondence.letter.write',
    /* the secretariat: register incoming letters, refer, dispatch, close and void */
    'correspondence.letter.register',
    /* sign letters (only a signatory of the legal entity, valid that day) */
    'correspondence.letter.sign',
    /* see every confidential and secret letter of a place */
    'correspondence.letter.confidential',
    /* letterhead, stamps, signatories and numbering patterns */
    'correspondence.settings.manage',
  ],
  sensitivePermissions: ['correspondence.letter.sign', 'correspondence.letter.confidential', 'correspondence.settings.manage'],
  events: { emits: [], consumes: [] },
});
