/* ADR-043: a form can be filled in for an operational unit (a plant, a factory, a warehouse), not only a project or the
   company. Additive. */
import type { Migration } from 'kysely';
import { UUID } from '@pax/db';

export const formsUnits: Migration = {
  async up(db) {
    await db.schema.alterTable('frm_submissions').addColumn('operational_unit_id', UUID).execute();
    await db.schema.createIndex('ix_frm_submissions_unit').on('frm_submissions').columns(['tenant_id', 'operational_unit_id']).execute();
  },
  async down() {},
};
