/* E-mail copies of notifications (PHASE3_PLAN 3.8): when a copy was sent, and each member's choice to receive them. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable } from '@pax/db';

export const notificationEmail: Migration = {
  async up(db) {
    await db.schema.alterTable('ntf_notifications').addColumn('emailed_at', INSTANT).execute();
    await createTenantTable(db, 'ntf_preferences')
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('email_enabled', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addUniqueConstraint('uq_ntf_preferences_user', ['tenant_id', 'user_id'])
      .execute();
  },
  async down() {},
};
