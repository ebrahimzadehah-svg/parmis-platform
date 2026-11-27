/* ADR-043: an approval request remembers the operational unit its document belongs to, so approvers given a role on
   that unit are found and their permission is checked on it. Additive. */
import type { Migration } from 'kysely';
import { UUID } from '@pax/db';

export const workflowUnitScope: Migration = {
  async up(db) {
    await db.schema.alterTable('wf_requests').addColumn('operational_unit_id', UUID).execute();
  },
  async down() {},
};
