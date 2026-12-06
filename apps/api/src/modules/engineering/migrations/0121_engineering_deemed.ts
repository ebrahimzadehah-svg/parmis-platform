/* Engineering E-2e (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 13): approval deemed when the client's review
   delay passes, the owner's decision of 1405/09/16: off by default; a project whose contract says so names the code the
   contract deems given and the clause. A line answered that way is marked, with the clause, and keeps its signature.
   Additive: nullable columns and one with a default. */
import { type Migration } from 'kysely';

export const engineeringDeemed: Migration = {
  async up(db) {
    await db.schema.alterTable('eng_project_settings').addColumn('deemed_code', 'varchar(4)').execute();
    await db.schema.alterTable('eng_project_settings').addColumn('deemed_clause', 'varchar(200)').execute();
    await db.schema.alterTable('eng_transmittal_lines').addColumn('deemed', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
  },
  async down(db) {
    await db.schema.alterTable('eng_transmittal_lines').dropColumn('deemed').execute();
    await db.schema.alterTable('eng_project_settings').dropColumn('deemed_clause').execute();
    await db.schema.alterTable('eng_project_settings').dropColumn('deemed_code').execute();
  },
};
