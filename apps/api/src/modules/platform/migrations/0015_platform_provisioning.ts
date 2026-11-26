/* Onboarding saga (SUBSCRIPTION_MODEL 6; PHASE4_PLAN 4.2): one row per company being set up from the console. Each step
   is idempotent; a failed step is retried from where it stopped; a half-built company never becomes active.
   input holds the wizard's choices (no secrets). */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const now = sql`CURRENT_TIMESTAMP(3)`;

export const platformProvisioning: Migration = {
  async up(db) {
    await db.schema.createTable('plat_provisioning_runs')
      .addColumn('id', UUID, (c) => c.primaryKey())
      .addColumn('tenant_id', UUID)
      .addColumn('input', 'json', (c) => c.notNull())
      .addColumn('step', 'varchar(30)', (c) => c.notNull())
      .addColumn('status', enumOf('running', 'failed', 'done'), (c) => c.notNull())
      .addColumn('attempts', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('last_error', 'varchar(500)')
      .addColumn('created_by', UUID)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(now))
      .modifyEnd(TABLE_OPTIONS).execute();
    await db.schema.createIndex('ix_plat_provisioning_runs_tenant').on('plat_provisioning_runs').columns(['tenant_id']).execute();
  },
  async down() {},
};
