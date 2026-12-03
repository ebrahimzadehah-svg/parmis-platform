/* ADR-056 step 2: a member's line manager, another active member of the same company (optional). The first approval of
   a personal request (leave, trip order…) goes to the line manager of the person it is for; without one, to the site
   supervisor role as before. Additive: existing memberships have none. */
import type { Migration } from 'kysely';

export const companyLineManager: Migration = {
  async up(db) {
    await db.schema.alterTable('core_memberships').addColumn('manager_membership_id', 'binary(16)').execute();
    await db.schema.createIndex('ix_core_memberships_manager').on('core_memberships').columns(['tenant_id', 'manager_membership_id']).execute();
  },
  async down(db) {
    await db.schema.dropIndex('ix_core_memberships_manager').on('core_memberships').execute();
    await db.schema.alterTable('core_memberships').dropColumn('manager_membership_id').execute();
  },
};
