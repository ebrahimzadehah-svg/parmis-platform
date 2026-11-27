/* Weekly work plans (PHASE6_PLAN 6.1 step PC-9; legacy look-ahead with PPC; Last Planner System): the activities the
   team commits to for a week, and at the end of the week whether each was done, with the reason when it was not. The
   activity code and name are kept with the commitment, because a schedule save rewrites the activity rows. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const projectControlsWeeklyPlans: Migration = {
  async up(db) {
    await createTenantTable(db, 'pc_weekly_plans')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('week_start', 'date', (c) => c.notNull())
      .addColumn('status', enumOf('open', 'closed'), (c) => c.notNull().defaultTo('open'))
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addColumn('created_by', UUID)
      .addColumn('closed_at', INSTANT)
      .addColumn('closed_by', UUID)
      .addUniqueConstraint('uq_pc_weekly_plans_week', ['tenant_id', 'project_id', 'week_start'])
      .execute();
    await tenantForeignKey(createTenantTable(db, 'pc_plan_items')
      .addColumn('plan_id', UUID, (c) => c.notNull())
      .addColumn('activity_id', UUID, (c) => c.notNull())
      .addColumn('activity_code', 'varchar(40)', (c) => c.notNull())
      .addColumn('activity_name', 'varchar(300)', (c) => c.notNull())
      .addColumn('target_pct', sql`decimal(5,2)`)
      .addColumn('done', 'boolean')
      .addColumn('reason', enumOf('predecessor', 'materials', 'labor', 'equipment', 'design', 'client', 'weather', 'permit', 'subcontractor', 'other'))
      .addColumn('note', 'varchar(300)')
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)), 'plan_id', 'pc_weekly_plans').execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
