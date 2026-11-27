/* Change management (PHASE6_PLAN 6.1 step PC-8b; legacy chg.js): trends, change requests and approved variation orders
   of a project, with estimated and approved effects on contract revenue, cost and time, the affected activities, the
   split of the cost over cost accounts and what was applied (budget, schedule, baseline revision). The contract revenue
   stays here until the contracts module exists. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const MONEY = sql`decimal(20,2)`;

export const projectControlsChanges: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'pc_changes')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(20)', (c) => c.notNull())
      .addColumn('trend_number', 'varchar(20)')
      .addColumn('status', enumOf('trend', 'draft', 'submitted', 'approved', 'rejected', 'withdrawn', 'implemented'), (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('source', enumOf('employer', 'design', 'site', 'regulatory', 'contractor'), (c) => c.notNull())
      .addColumn('identified_on', 'date', (c) => c.notNull())
      .addColumn('description', 'varchar(4000)')
      .addColumn('probability', 'integer')
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('est_revenue', MONEY, (c) => c.notNull().defaultTo(0))
      .addColumn('est_cost', MONEY, (c) => c.notNull().defaultTo(0))
      .addColumn('est_days', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('activities', 'json', (c) => c.notNull())
      .addColumn('cost_split', 'json', (c) => c.notNull())
      .addColumn('submitted_on', 'date')
      .addColumn('submitted_ref', 'varchar(120)')
      .addColumn('decided_on', 'date')
      .addColumn('decision_ref', 'varchar(120)')
      .addColumn('apr_revenue', MONEY)
      .addColumn('apr_cost', MONEY)
      .addColumn('apr_days', 'integer')
      .addColumn('applied', 'json')
      .addUniqueConstraint('uq_pc_changes_number', ['tenant_id', 'project_id', 'number'])).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
