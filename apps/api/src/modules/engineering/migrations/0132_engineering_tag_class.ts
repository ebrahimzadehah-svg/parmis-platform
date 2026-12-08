/* Engineering E-2l (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 20): a tag's class taken from a reference dataset
   of the PAX library (the CFIHOS reference data library): its code, beside the class name kept on the tag. Additive: one
   nullable column. */
import type { Migration } from 'kysely';

export const engineeringTagClass: Migration = {
  async up(db) {
    await db.schema.alterTable('eng_tags').addColumn('class_code', 'varchar(120)').execute();
  },
  async down(db) {
    await db.schema.alterTable('eng_tags').dropColumn('class_code').execute();
  },
};
