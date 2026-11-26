/* Audit database tables (DATA_MODEL section 5-9). No foreign keys to the main database.
   aud_events carries channel and ai_interaction_id from the first migration (PR-06, ADR-019):
   changing an append-only audit table later is the expensive kind of migration. */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID } from '@pax/db';

export const auditTables = (schema: string): Migration => ({
  async up(db) {
    const s = db.schema.withSchema(schema);
    await s.createTable('aud_events')
      .addColumn('tenant_id', UUID, (c) => c.notNull())
      .addColumn('id', UUID, (c) => c.notNull())
      .addColumn('seq', 'bigint', (c) => c.notNull())
      .addColumn('occurred_at', INSTANT, (c) => c.notNull())
      .addColumn('actor_kind', sql`enum('user','staff','system')`, (c) => c.notNull())
      .addColumn('actor_id', UUID)
      .addColumn('channel', sql`enum('ui','api','ai','job','system')`, (c) => c.notNull())
      .addColumn('ai_interaction_id', UUID)
      .addColumn('support_session_id', UUID)
      .addColumn('action', 'varchar(120)', (c) => c.notNull())
      .addColumn('object_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('object_type', 'varchar(60)', (c) => c.notNull())
      .addColumn('object_id', UUID)
      .addColumn('project_id', UUID)
      .addColumn('outcome', sql`enum('success','denied','failed')`, (c) => c.notNull())
      .addColumn('changes', 'json')
      .addColumn('ip', 'varbinary(16)')
      .addColumn('request_id', 'char(36)')
      .addColumn('prev_hash', 'binary(32)')
      .addColumn('hash', 'binary(32)')
      .addPrimaryKeyConstraint('pk_aud_events', ['tenant_id', 'id'])
      .addUniqueConstraint('uq_aud_events_seq', ['tenant_id', 'seq'])
      .modifyEnd(TABLE_OPTIONS)
      .execute();
    await s.createIndex('ix_aud_events_object').on('aud_events').columns(['tenant_id', 'object_type', 'object_id', 'occurred_at']).execute();
    await s.createIndex('ix_aud_events_actor').on('aud_events').columns(['tenant_id', 'actor_id', 'occurred_at']).execute();
    await s.createIndex('ix_aud_events_ai').on('aud_events').columns(['tenant_id', 'ai_interaction_id']).execute();

    await s.createTable('aud_platform_events')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('seq', 'bigint', (c) => c.notNull().unique())
      .addColumn('occurred_at', INSTANT, (c) => c.notNull())
      .addColumn('staff_user_id', UUID)
      .addColumn('tenant_id', UUID)
      .addColumn('action', 'varchar(120)', (c) => c.notNull())
      .addColumn('object', 'varchar(200)')
      .addColumn('outcome', sql`enum('success','denied','failed')`, (c) => c.notNull())
      .addColumn('ip', 'varbinary(16)')
      .addColumn('request_id', 'char(36)')
      .addColumn('prev_hash', 'binary(32)')
      .addColumn('hash', 'binary(32)')
      .modifyEnd(TABLE_OPTIONS)
      .execute();

    await s.createTable('aud_chain_seals')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('chain', 'varchar(60)', (c) => c.notNull())
      .addColumn('from_seq', 'bigint', (c) => c.notNull())
      .addColumn('to_seq', 'bigint', (c) => c.notNull())
      .addColumn('prev_hash', 'binary(32)')
      .addColumn('hash', 'binary(32)', (c) => c.notNull())
      .addColumn('sealed_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_aud_chain_seals', ['chain', 'to_seq'])
      .modifyEnd(TABLE_OPTIONS)
      .execute();
  },
  /* Forward only; the audit database is append-only */
  async down() {},
});
