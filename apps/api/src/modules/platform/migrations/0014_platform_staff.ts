/* Platform staff for the Owner Console (PHASE4_PLAN 4.1; DATA_MODEL A-11): accounts separate from customer users,
   second factor mandatory, own sessions, one-time setup links, and an append-only event log of console sign-ins and actions.
   Control-plane tables (plat_), never tenant data. */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const now = sql`CURRENT_TIMESTAMP(3)`;

export const platformStaff: Migration = {
  async up(db) {
    const s = db.schema;
    await s.createTable('plat_staff_users')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('email', 'varchar(254)', (c) => c.notNull())
      .addColumn('email_normalized', 'varchar(254)', (c) => c.notNull().unique())
      .addColumn('display_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('role', enumOf('owner', 'operator', 'viewer'), (c) => c.notNull())
      .addColumn('status', enumOf('active', 'disabled'), (c) => c.notNull().defaultTo('active'))
      .addColumn('password_hash', 'varchar(255)')
      .addColumn('password_changed_at', INSTANT)
      .addColumn('locked_until', INSTANT)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createTable('plat_staff_mfa')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('staff_id', UUID, (c) => c.notNull().references('plat_staff_users.id'))
      .addColumn('secret_enc', 'varbinary(255)', (c) => c.notNull())
      .addColumn('secret_key_id', 'smallint', (c) => c.notNull())
      .addColumn('confirmed_at', INSTANT)
      .addColumn('disabled_at', INSTANT)
      .addColumn('last_used_step', 'bigint')
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createTable('plat_staff_sessions')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('staff_id', UUID, (c) => c.notNull().references('plat_staff_users.id'))
      .addColumn('token_hash', sql`binary(32)`, (c) => c.notNull().unique())
      .addColumn('aal', 'smallint', (c) => c.notNull())
      .addColumn('mfa_pending', 'boolean', (c) => c.notNull())
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .addColumn('last_seen_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .addColumn('last_auth_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .addColumn('revoked_at', INSTANT)
      .addColumn('user_agent', 'varchar(300)')
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createIndex('ix_plat_staff_sessions_staff').on('plat_staff_sessions').columns(['staff_id', 'revoked_at']).execute();
    await s.createTable('plat_staff_tokens')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('staff_id', UUID, (c) => c.notNull().references('plat_staff_users.id'))
      .addColumn('purpose', enumOf('setup'), (c) => c.notNull())
      .addColumn('token_hash', sql`binary(32)`, (c) => c.notNull().unique())
      .addColumn('expires_at', INSTANT, (c) => c.notNull())
      .addColumn('used_at', INSTANT)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createTable('plat_staff_events')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('staff_id', UUID)
      .addColumn('email_normalized', 'varchar(254)')
      .addColumn('kind', 'varchar(60)', (c) => c.notNull())
      .addColumn('succeeded', 'boolean', (c) => c.notNull())
      .addColumn('detail', 'json')
      .addColumn('ip', 'varbinary(16)')
      .addColumn('at', INSTANT, (c) => c.notNull().defaultTo(now))
      .modifyEnd(TABLE_OPTIONS).execute();
    await s.createIndex('ix_plat_staff_events_email').on('plat_staff_events').columns(['email_normalized', 'kind', 'at']).execute();
    await s.createIndex('ix_plat_staff_events_ip').on('plat_staff_events').columns(['ip', 'kind', 'at']).execute();
  },
  async down() {},
};
