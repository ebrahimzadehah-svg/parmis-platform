/* Period closing, "cut-off" (PHASE6_PLAN 6.1 step PC-8; legacy final.js lockSec, F-013). After the monthly report is sent,
   the period is closed through a date: actual dates, progress and costs on or before it can no longer change, so the
   reported figures stay fixed. Reopening is allowed with a reason; every close and reopen is a row here and in the
   audit log. The current lock is the latest close that has not been reopened. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable } from '@pax/db';

export const projectControlsPeriods: Migration = {
  async up(db) {
    await createTenantTable(db, 'pc_period_closes')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('closed_through', 'date', (c) => c.notNull())
      .addColumn('reason', 'varchar(500)')
      .addColumn('closed_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addColumn('closed_by', UUID)
      .addColumn('reopened_at', INSTANT)
      .addColumn('reopened_by', UUID)
      .addColumn('reopen_reason', 'varchar(500)')
      .execute();
    await db.schema.createIndex('ix_pc_period_closes_project').on('pc_period_closes').columns(['tenant_id', 'project_id', 'closed_through']).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
