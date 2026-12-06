/* Engineering E-2g (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 15): a vendor's document on to the client and the
   client's answer back to the vendor. A revision records the day our code went back to the vendor and the day the
   client's answer did. Additive: two nullable columns; the day of the return is filled for revisions already returned. */
import { sql, type Migration } from 'kysely';

export const engineeringVendorClient: Migration = {
  async up(db) {
    await db.schema.alterTable('eng_revisions').addColumn('returned_on', 'date').execute();
    await db.schema.alterTable('eng_revisions').addColumn('client_passed_on', 'date').execute();
    /* what went back on a return transmittal before this step */
    await sql`UPDATE eng_revisions r JOIN eng_transmittal_lines l ON l.revision_id = r.id AND l.tenant_id = r.tenant_id
      JOIN eng_transmittals t ON t.id = l.transmittal_id AND t.tenant_id = l.tenant_id
      SET r.returned_on = t.sent_on WHERE t.kind = 'return' AND r.returned_on IS NULL`.execute(db);
  },
  async down(db) {
    await db.schema.alterTable('eng_revisions').dropColumn('client_passed_on').execute();
    await db.schema.alterTable('eng_revisions').dropColumn('returned_on').execute();
  },
};
