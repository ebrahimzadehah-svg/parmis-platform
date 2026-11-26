/* In-app notifications (DATA_MODEL 5-3): recipients only within the tenant (TENANCY_MODEL 4). */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable } from '@pax/db';

export const notificationCore: Migration = {
  async up(db) {
    await createTenantTable(db, 'ntf_notifications')
      .addColumn('recipient_user_id', UUID, (c) => c.notNull())
      .addColumn('kind', 'varchar(80)', (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('body', 'varchar(2000)')
      .addColumn('link', 'varchar(500)')
      .addColumn('source_event_id', UUID)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addColumn('read_at', INSTANT)
      .execute();
    await db.schema.createIndex('ix_ntf_notifications_recipient').on('ntf_notifications').columns(['tenant_id', 'recipient_user_id', 'read_at', 'created_at']).execute();
  },
  async down() {},
};
