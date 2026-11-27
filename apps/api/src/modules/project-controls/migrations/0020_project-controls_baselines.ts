/* Baselines and revisions (PHASE6_PLAN 6.1 step PC-4; legacy chg.js "Baseline versions"): an immutable snapshot of the
   schedule's dates at the moment it was set (Rev.0, Rev.1 …) with the reason of the revision and the client's response.
   One baseline is current: planned percentages and variances are measured against it (C-35). The snapshot is JSON
   because it is never updated and is always read whole. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const projectControlsBaselines: Migration = {
  async up(db) {
    await tenantForeignKey(createTenantTable(db, 'pc_baselines')
      .addColumn('schedule_id', UUID, (c) => c.notNull())
      .addColumn('number', 'integer', (c) => c.notNull())
      .addColumn('reason', enumOf('initial', 'variation', 'extension-of-time', 'excusable-delay', 'resequencing', 'other'), (c) => c.notNull())
      .addColumn('note', 'varchar(1000)')
      .addColumn('status', enumOf('internal', 'submitted', 'approved', 'revise', 'deemed'), (c) => c.notNull())
      .addColumn('is_current', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('schedule_version', 'integer', (c) => c.notNull())
      .addColumn('finish', 'date', (c) => c.notNull())
      .addColumn('snapshot', 'json', (c) => c.notNull())
      .addColumn('response_code', 'varchar(20)')
      .addColumn('response_ref', 'varchar(120)')
      .addColumn('response_date', 'date')
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addColumn('created_by', UUID)
      .addColumn('updated_at', INSTANT)
      .addColumn('updated_by', UUID)
      .addUniqueConstraint('uq_pc_baselines_number', ['tenant_id', 'schedule_id', 'number']), 'schedule_id', 'pc_schedules').execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
