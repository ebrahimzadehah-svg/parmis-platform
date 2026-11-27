/* ADR-043: a numbering series can belong to an operational unit (a plant's or a factory's own counter). Additive. */
import { sql, type Migration } from 'kysely';

export const numberingUnitScope: Migration = {
  async up(db) {
    await db.schema.alterTable('num_series').modifyColumn('scope_type', sql.raw("enum('company','legal-entity','org-unit','operational-unit','project')"), (c) => c.notNull()).execute();
  },
  async down() {},
};
