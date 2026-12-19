/* Risk management (F-012; legacy "changes and risk" menu and Monte Carlo P50/P80): the project risk register with its
   5 × 5 assessment before and after the response, the response and its action, the activities and cost accounts it
   touches and its quantification (chance, three-point days and cost); per project the simulation settings (default
   duration range, activity ranges, cost range and time-related cost); every simulation run kept with its result, so the
   P50/P80 history survives later changes. Additive and re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const MONEY = sql`decimal(20,2)`;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const projectControlsRisks: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'pc_risks'))) {
      await withStd(createTenantTable(db, 'pc_risks')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('seq', 'integer', (c) => c.notNull())
        .addColumn('number', 'varchar(20)', (c) => c.notNull())
        .addColumn('title', 'varchar(300)', (c) => c.notNull())
        .addColumn('kind', enumOf('threat', 'opportunity'), (c) => c.notNull())
        .addColumn('category', 'varchar(30)', (c) => c.notNull())
        .addColumn('status', enumOf('open', 'monitoring', 'occurred', 'closed'), (c) => c.notNull())
        .addColumn('description', 'varchar(4000)')
        .addColumn('trigger_text', 'varchar(1000)')
        .addColumn('identified_on', 'date', (c) => c.notNull())
        .addColumn('owner_user_id', UUID)
        .addColumn('owner_name', 'varchar(200)')
        .addColumn('probability', 'smallint', (c) => c.notNull())
        .addColumn('impact_schedule', 'smallint')
        .addColumn('impact_cost', 'smallint')
        .addColumn('impact_other', 'smallint')
        .addColumn('response', 'varchar(20)')
        .addColumn('response_plan', 'varchar(4000)')
        .addColumn('action_owner', 'varchar(200)')
        .addColumn('action_due', 'date')
        .addColumn('residual', 'json')
        .addColumn('chance', sql`decimal(5,2)`)
        .addColumn('days', 'json')
        .addColumn('cost', 'json')
        .addColumn('currency', 'char(3)')
        .addColumn('activities', 'json', (c) => c.notNull())
        .addColumn('cost_accounts', 'json', (c) => c.notNull())
        .addColumn('closed_on', 'date')
        .addUniqueConstraint('uq_pc_risks_number', ['tenant_id', 'project_id', 'number'])).execute();
    }
    if (!(await hasTable(db, 'pc_risk_settings'))) {
      await withStd(createTenantTable(db, 'pc_risk_settings')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('settings', 'json', (c) => c.notNull())
        .addColumn('ranges', 'json', (c) => c.notNull())
        .addUniqueConstraint('uq_pc_risk_settings', ['tenant_id', 'project_id'])).execute();
    }
    if (!(await hasTable(db, 'pc_risk_runs'))) {
      await withStd(createTenantTable(db, 'pc_risk_runs')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('data_date', 'date')
        .addColumn('iterations', 'integer', (c) => c.notNull())
        .addColumn('risks', 'integer', (c) => c.notNull())
        .addColumn('deterministic_finish', 'date', (c) => c.notNull())
        .addColumn('p50_finish', 'date', (c) => c.notNull())
        .addColumn('p80_finish', 'date', (c) => c.notNull())
        .addColumn('currency', 'char(3)')
        .addColumn('deterministic_cost', MONEY)
        .addColumn('p50_cost', MONEY)
        .addColumn('p80_cost', MONEY)
        .addColumn('on_time', sql`decimal(5,4)`, (c) => c.notNull())
        .addColumn('result', 'json', (c) => c.notNull())).execute();
      await db.schema.createIndex('ix_pc_risk_runs_project').on('pc_risk_runs').columns(['tenant_id', 'project_id', 'created_at']).execute();
    }
  },
  async down(db) { for (const t of ['pc_risk_runs', 'pc_risk_settings', 'pc_risks']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute(); },
};
