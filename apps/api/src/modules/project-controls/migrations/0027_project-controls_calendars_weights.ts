/* Calendars, progress weights and activity steps (PHASE6_PLAN 6.1 step PC-9; target D-04; legacy weights and progress
   measurement): the project calendar may use any working days of the week and extra working dates; activities may have
   their own calendar (24/7 curing, a night shift…), like P6; progress is weighted by duration (legacy), by a manual weight
   or by the activity budget; an activity may be measured by weighted steps. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const projectControlsCalendarsWeights: Migration = {
  async up(db) {
    await createTenantTable(db, 'pc_calendars')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('name', 'varchar(120)', (c) => c.notNull())
      .addColumn('workdays', 'json', (c) => c.notNull())
      .addColumn('holidays', 'json', (c) => c.notNull())
      .addColumn('extra_workdays', 'json', (c) => c.notNull())
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))
      .execute();
    await db.schema.createIndex('ix_pc_calendars_project').on('pc_calendars').columns(['tenant_id', 'project_id']).execute();
    await db.schema.alterTable('pc_schedules')
      .addColumn('workdays', 'json')
      .addColumn('extra_workdays', 'json')
      .addColumn('weight_mode', enumOf('duration', 'manual', 'cost'), (c) => c.notNull().defaultTo('duration'))
      .execute();
    await db.schema.alterTable('pc_activities').addColumn('calendar_id', UUID).addColumn('steps', 'json').execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
