/* Reference data in the PAX library (E-2l; ADR-089, ADR-054): the rows of a published reference dataset (such as the
   CFIHOS reference data library), kept with the library version they were imported in, never changed afterwards (a new
   edition is a new version). Control-plane data (plat_): modules read the current published version through the
   library service. Additive: one new table. */
import { type Migration } from 'kysely';
import { TABLE_OPTIONS, UUID } from '@pax/db';

export const platformReferenceData: Migration = {
  async up(db) {
    await db.schema.createTable('plat_ref_rows')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('version_id', UUID, (c) => c.notNull().references('plat_lib_versions.id'))
      .addColumn('tbl', 'varchar(40)', (c) => c.notNull())
      .addColumn('code', 'varchar(120)', (c) => c.notNull())
      .addColumn('short', 'varchar(40)')
      .addColumn('name', 'varchar(300)', (c) => c.notNull())
      .addColumn('parent', 'varchar(120)')
      .addColumn('data', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_plat_ref_rows_code', ['version_id', 'tbl', 'code'])
      .modifyEnd(TABLE_OPTIONS).execute();
    await db.schema.createIndex('ix_plat_ref_rows_parent').on('plat_ref_rows').columns(['version_id', 'tbl', 'parent']).execute();
    await db.schema.createIndex('ix_plat_ref_rows_name').on('plat_ref_rows').columns(['version_id', 'tbl', 'name']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
