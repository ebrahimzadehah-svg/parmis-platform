/* Progress history (PHASE6_PLAN 6.1 step PC-3; correction D-07): one point per schedule and data date with the planned and
   actual percentages and the forecast finish, written by every save that has a data date. The actual S-curve is drawn
   from these points (the legacy app recomputed it from daily reports). Activity progress itself already has its columns
   in pc_activities (progress, actual_start, actual_finish; migration 0018). */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey } from '@pax/db';

export const projectControlsProgress: Migration = {
  async up(db) {
    await tenantForeignKey(createTenantTable(db, 'pc_progress_points')
      .addColumn('schedule_id', UUID, (c) => c.notNull())
      .addColumn('data_date', 'date', (c) => c.notNull())
      .addColumn('planned_pct', sql`decimal(7,4)`, (c) => c.notNull())
      .addColumn('actual_pct', sql`decimal(7,4)`, (c) => c.notNull())
      .addColumn('forecast_finish', 'date', (c) => c.notNull())
      .addColumn('schedule_version', 'integer', (c) => c.notNull())
      .addColumn('recorded_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addColumn('recorded_by', UUID)
      .addUniqueConstraint('uq_pc_progress_points', ['tenant_id', 'schedule_id', 'data_date']), 'schedule_id', 'pc_schedules').execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
