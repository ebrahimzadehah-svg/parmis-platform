/* Engineering E-2o (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 23): the values of a tag's properties (its data
   sheet's data), each property named by its code in the reference library (CFIHOS or DEXPI), with its name and unit as
   written. Additive: one new table. */
import type { Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const engineeringTagValues: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'eng_tag_values')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('tag_id', UUID, (c) => c.notNull())
      .addColumn('property_code', 'varchar(160)', (c) => c.notNull())
      .addColumn('property_name', 'varchar(300)', (c) => c.notNull())
      .addColumn('value', 'varchar(200)', (c) => c.notNull())
      .addColumn('unit', 'varchar(40)')
      .addUniqueConstraint('uq_eng_tag_value', ['tenant_id', 'tag_id', 'property_code'])).execute();
    await db.schema.createIndex('ix_eng_tag_values_project').on('eng_tag_values').columns(['tenant_id', 'project_id']).execute();
  },
  async down(db) {
    await db.schema.dropTable('eng_tag_values').execute();
  },
};
