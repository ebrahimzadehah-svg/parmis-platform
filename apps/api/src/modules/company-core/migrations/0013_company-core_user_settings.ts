/* Per-member settings inside a company (saved table views, column choices; PHASE3_PLAN 3.8). Tenant data because views
   name the company's own records (projects, entities); one row per member and key, small JSON documents. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable } from '@pax/db';

export const companyCoreUserSettings: Migration = {
  async up(db) {
    await createTenantTable(db, 'core_user_settings')
      .addColumn('user_id', UUID, (c) => c.notNull())
      .addColumn('setting_key', 'varchar(120)', (c) => c.notNull())
      .addColumn('value', 'json', (c) => c.notNull())
      .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addUniqueConstraint('uq_core_user_settings_key', ['tenant_id', 'user_id', 'setting_key'])
      .execute();
  },
  async down() {},
};
