/* ADR-089: an inspection and test plan point may name its reference document in engineering (the drawing or specification
   it is checked against); an inspection records the revision it was done against, so the quality page warns when a
   later revision has been issued since. Both optional: the free-text reference stays for a company without the
   engineering module. Additive. */
import type { Migration } from 'kysely';
import { UUID } from '@pax/db';

export const qualityReferenceDocuments: Migration = {
  async up(db) {
    await db.schema.alterTable('qc_itp_points').addColumn('reference_document_id', UUID).execute();
    await db.schema.alterTable('qc_inspections').addColumn('reference_revision_id', UUID).execute();
  },
  async down(db) {
    await db.schema.alterTable('qc_inspections').dropColumn('reference_revision_id').execute();
    await db.schema.alterTable('qc_itp_points').dropColumn('reference_document_id').execute();
  },
};
