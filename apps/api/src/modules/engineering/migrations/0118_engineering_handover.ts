/* Engineering E-2d (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 12): the handover of a project's documents. Each
   document has its section of the handover book (EXPRO's handover index) and may be kept out of it; the project says
   whether drawings must be handed over as built. A handover book is compiled from the register and kept as it was:
   each document at its revision, with the SHA-256 of its files. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const engineeringHandover: Migration = {
  async up(db) {
    await db.schema.alterTable('eng_documents').addColumn('handover_section', 'varchar(40)').execute();
    await db.schema.alterTable('eng_documents').addColumn('handover_required', 'boolean', (c) => c.notNull().defaultTo(true)).execute();
    await db.schema.alterTable('eng_project_settings').addColumn('as_built_required', 'boolean', (c) => c.notNull().defaultTo(true)).execute();
    await withStd(createTenantTable(db, 'eng_handover_books')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      /* what it covers: sections, disciplines, a vendor package (empty: the whole register) */
      .addColumn('scope', 'json', (c) => c.notNull())
      /* the documents as they were when compiled, and those of the scope that were not ready */
      .addColumn('lines', 'json', (c) => c.notNull())
      .addColumn('missing', 'json', (c) => c.notNull())
      .addColumn('state', sql`enum('compiled','issued','void')`, (c) => c.notNull())
      .addColumn('compiled_on', 'date', (c) => c.notNull())
      .addColumn('issued_on', 'date')
      .addColumn('recipient', 'varchar(200)')
      .addColumn('note', 'varchar(1000)')
      .addColumn('history', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_eng_handover_books_number', ['tenant_id', 'project_id', 'number'])).execute();
  },
  async down(db) {
    await db.schema.dropTable('eng_handover_books').execute();
    await db.schema.alterTable('eng_project_settings').dropColumn('as_built_required').execute();
    await db.schema.alterTable('eng_documents').dropColumn('handover_required').execute();
    await db.schema.alterTable('eng_documents').dropColumn('handover_section').execute();
  },
};
