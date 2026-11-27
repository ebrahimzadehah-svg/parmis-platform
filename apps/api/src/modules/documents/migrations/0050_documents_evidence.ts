/* Evidence (ADR-047 phase 4b; docs/architecture/INCIDENT_INVESTIGATION_FRAMEWORK.md): a file can be put on legal hold
   (kept whatever happens to the record that links it, with who, when and why), and the readings of files kept as
   evidence are logged. Every file already has its SHA-256 from the upload; reading checks it. Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey } from '@pax/db';

export const documentsEvidence: Migration = {
  async up(db) {
    await db.schema.alterTable('doc_files')
      .addColumn('legal_hold', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('hold_reason', 'varchar(500)')
      .addColumn('hold_by', UUID)
      .addColumn('hold_at', INSTANT)
      .execute();
    await tenantForeignKey(createTenantTable(db, 'doc_access')
      .addColumn('file_id', UUID, (c) => c.notNull())
      .addColumn('owner_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('owner_type', 'varchar(60)', (c) => c.notNull())
      .addColumn('owner_id', UUID, (c) => c.notNull())
      .addColumn('user_id', UUID)
      .addColumn('at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addColumn('integrity', sql`enum('ok','mismatch')`, (c) => c.notNull()), 'file_id', 'doc_files').execute();
    await db.schema.createIndex('ix_doc_access_file').on('doc_access').columns(['tenant_id', 'file_id', 'at']).execute();
  },
};
