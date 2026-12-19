/* F-078: the position a position reports to, for the organisation chart (none: a root). Additive. */
import type { Migration } from 'kysely';
import { UUID } from '@pax/db';

export const staffPositionReportsTo: Migration = {
  async up(db) {
    await db.schema.alterTable('stf_positions').addColumn('reports_to_id', UUID).execute();
  },
  async down() {},
};
