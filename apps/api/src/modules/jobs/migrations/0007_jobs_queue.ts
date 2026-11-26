/* Background work and delivery infrastructure (DATA_MODEL 5-6, 5-7; API_STRATEGY 6-2). No persistent worker on this host:
   Cron runs the queue every minute (ADR-007, INFRASTRUCTURE_STRATEGY). Owned by the jobs module, including sys_ tables.
   Queue indexes start with (status, run_at) without tenant_id: the documented index exception for global pickup. */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID, createTenantTable } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const now3 = sql`CURRENT_TIMESTAMP(3)`;

export const jobsQueue: Migration = {
  async up(db) {
    const s = db.schema;
    await createTenantTable(db, 'job_operations')
      .addColumn('kind', 'varchar(80)', (c) => c.notNull())
      .addColumn('status', enumOf('queued', 'running', 'succeeded', 'failed', 'cancelled'), (c) => c.notNull())
      .addColumn('progress', sql`decimal(9,6)`, (c) => c.notNull().defaultTo(0))
      .addColumn('requested_by', UUID)
      .addColumn('input', 'json')
      .addColumn('result', 'json')
      .addColumn('error', 'json')
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('started_at', INSTANT)
      .addColumn('finished_at', INSTANT)
      .execute();
    await s.createIndex('ix_job_operations_requester').on('job_operations').columns(['tenant_id', 'requested_by', 'created_at']).execute();

    await createTenantTable(db, 'job_tasks')
      .addColumn('kind', 'varchar(80)', (c) => c.notNull())
      .addColumn('operation_id', UUID)
      .addColumn('run_at', INSTANT, (c) => c.notNull())
      .addColumn('status', enumOf('queued', 'running', 'succeeded', 'failed', 'cancelled'), (c) => c.notNull())
      .addColumn('attempts', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('max_attempts', 'integer', (c) => c.notNull().defaultTo(5))
      .addColumn('locked_by', 'varchar(60)')
      .addColumn('locked_until', INSTANT)
      .addColumn('payload', 'json', (c) => c.notNull())
      .addColumn('last_error', 'varchar(1000)')
      .addColumn('dedup_key', 'varchar(120)')
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('finished_at', INSTANT)
      .addUniqueConstraint('uq_job_tasks_dedup', ['tenant_id', 'dedup_key'])
      .execute();
    await s.createIndex('ix_job_tasks_due').on('job_tasks').columns(['status', 'run_at']).execute();

    await createTenantTable(db, 'sys_outbox')
      .addColumn('event_type', 'varchar(120)', (c) => c.notNull())
      .addColumn('schema_version', 'integer', (c) => c.notNull())
      .addColumn('aggregate_type', 'varchar(80)', (c) => c.notNull())
      .addColumn('aggregate_id', UUID)
      .addColumn('payload', 'json', (c) => c.notNull())
      .addColumn('actor_id', UUID)
      .addColumn('channel', enumOf('ui', 'api', 'ai', 'job', 'system'), (c) => c.notNull())
      .addColumn('occurred_at', INSTANT, (c) => c.notNull())
      .addColumn('published_at', INSTANT)
      .addColumn('attempts', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('last_error', 'varchar(1000)')
      .execute();
    await s.createIndex('ix_sys_outbox_pending').on('sys_outbox').columns(['published_at', 'occurred_at']).execute();

    await s.createTable('sys_inbox')
      .addColumn('tenant_id', UUID, (c) => c.notNull())
      .addColumn('consumer', 'varchar(120)', (c) => c.notNull())
      .addColumn('event_id', UUID, (c) => c.notNull())
      .addColumn('processed_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addPrimaryKeyConstraint('pk_sys_inbox', ['tenant_id', 'consumer', 'event_id'])
      .modifyEnd(TABLE_OPTIONS).execute();

    await createTenantTable(db, 'sys_idempotency_keys')
      .addColumn('principal_id', UUID, (c) => c.notNull())
      .addColumn('idem_key', 'varchar(64)', (c) => c.notNull())
      .addColumn('method', 'varchar(10)', (c) => c.notNull())
      .addColumn('route', 'varchar(200)', (c) => c.notNull())
      .addColumn('request_hash', sql`binary(32)`, (c) => c.notNull())
      .addColumn('state', enumOf('in-progress', 'completed'), (c) => c.notNull())
      .addColumn('response_status', 'integer')
      .addColumn('response_body', sql`mediumtext`)
      .addColumn('locked_until', INSTANT, (c) => c.notNull())
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
      .addColumn('expires_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_sys_idempotency_keys', ['tenant_id', 'principal_id', 'idem_key'])
      .execute();
    await s.createIndex('ix_sys_idempotency_keys_expiry').on('sys_idempotency_keys').column('expires_at').execute();

    /* Generic per-tenant counters (audit sequence and similar): upsert + read under the row lock in one transaction */
    await s.createTable('sys_counters')
      .addColumn('tenant_id', UUID, (c) => c.notNull())
      .addColumn('name', 'varchar(80)', (c) => c.notNull())
      .addColumn('period_key', 'varchar(20)', (c) => c.notNull())
      .addColumn('value', 'bigint', (c) => c.notNull())
      .addPrimaryKeyConstraint('pk_sys_counters', ['tenant_id', 'name', 'period_key'])
      .modifyEnd(TABLE_OPTIONS).execute();
  },
  async down() {},
};
