/* Project controls, first tables (docs/modules/project-controls.md section 2; PHASE6_PLAN 6.1): one schedule per project,
   its activities (WBS by parent and order) and their relationships. The last calculation is kept on the schedule
   (engine version, time, finish, per-activity dates and floats) so lists and reports need no recalculation; the server
   always calculates (nothing is computed in the browser). Baselines, periods and calendars come in their own migrations. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const projectControlsSchedule: Migration = {
  async up(db) {
    const s = db.schema;
    await withStd(createTenantTable(db, 'pc_schedules')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('start_date', 'date', (c) => c.notNull())
      .addColumn('calendar_mode', enumOf('all', 'fri', 'thufri'), (c) => c.notNull())
      .addColumn('holidays', 'json', (c) => c.notNull())
      .addColumn('deadline', 'date')
      .addColumn('data_date', 'date')
      .addColumn('calc_engine', 'varchar(40)')
      .addColumn('calc_at', INSTANT)
      .addColumn('calc_finish', 'date')
      .addColumn('calc_result', 'json')
      /* the project belongs to company-core: checked by the service, no foreign key across modules (as in workflow) */
      .addUniqueConstraint('uq_pc_schedules_project', ['tenant_id', 'project_id'])).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'pc_activities')
      .addColumn('schedule_id', UUID, (c) => c.notNull())
      /* scope column (PERMISSION_MODEL 4): the project of the schedule, copied for filtering */
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('parent_id', UUID)
      .addColumn('sort', 'integer', (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(300)', (c) => c.notNull())
      .addColumn('duration_days', sql`decimal(10,2)`, (c) => c.notNull())
      .addColumn('milestone', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('milestone_kind', enumOf('start', 'finish'))
      .addColumn('constraint_type', enumOf('SNET', 'SNLT', 'SO', 'FNET', 'FNLT', 'FO', 'MS', 'MF', 'ALAP'))
      .addColumn('constraint_date', 'date')
      .addColumn('weight', sql`decimal(14,4)`)
      .addColumn('progress', sql`decimal(5,2)`, (c) => c.notNull().defaultTo(0))
      .addColumn('actual_start', 'date')
      .addColumn('actual_finish', 'date')
      .addUniqueConstraint('uq_pc_activities_code', ['tenant_id', 'schedule_id', 'code'])), 'schedule_id', 'pc_schedules').execute();
    await s.createIndex('ix_pc_activities_schedule').on('pc_activities').columns(['tenant_id', 'schedule_id', 'sort']).execute();

    await tenantForeignKey(tenantForeignKey(tenantForeignKey(createTenantTable(db, 'pc_relationships')
      .addColumn('schedule_id', UUID, (c) => c.notNull())
      .addColumn('from_activity_id', UUID, (c) => c.notNull())
      .addColumn('to_activity_id', UUID, (c) => c.notNull())
      .addColumn('type', enumOf('FS', 'SS', 'FF', 'SF', 'FSM'), (c) => c.notNull())
      .addColumn('lag_days', sql`decimal(10,2)`, (c) => c.notNull().defaultTo(0))
      .addUniqueConstraint('uq_pc_relationships', ['tenant_id', 'to_activity_id', 'from_activity_id']), 'schedule_id', 'pc_schedules'),
      'from_activity_id', 'pc_activities'), 'to_activity_id', 'pc_activities').execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
