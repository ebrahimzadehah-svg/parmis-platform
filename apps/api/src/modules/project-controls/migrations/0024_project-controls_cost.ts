/* Cost control and earned value (PHASE6_PLAN 6.1 step PC-7; legacy cbs.js, evm.js). Per project: settings (base
   currency, conversion rates, EAC method, manual BAC or ETC, advances in AC), cost accounts (CBS) whose budget comes from
   the resources linked to them or a manual figure, plus approved changes; commitments (purchase orders, subcontracts,
   services) and recorded costs. A resource may be linked to a cost account. Progress points also keep the earned value
   of their data date, so the EV history survives later changes. Actual costs will come from the finance module when it
   exists; until then they are recorded here. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const MONEY = sql`decimal(20,2)`;

export const projectControlsCost: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'pc_cost_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('base_currency', 'char(3)', (c) => c.notNull())
      .addColumn('rates', 'json', (c) => c.notNull())
      .addColumn('eac_method', enumOf('cpispi', 'cpi', 'bac', 'mgmt', 'cbs'), (c) => c.notNull().defaultTo('cpispi'))
      .addColumn('etc_manual', MONEY)
      .addColumn('bac_manual', MONEY)
      .addColumn('advances_in_ac', 'boolean', (c) => c.notNull().defaultTo(false))
      .addUniqueConstraint('uq_pc_cost_settings', ['tenant_id', 'project_id'])).execute();

    await withStd(createTenantTable(db, 'pc_cost_accounts')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('budget_mode', enumOf('resources', 'manual'), (c) => c.notNull())
      .addColumn('budget_manual', MONEY)
      .addColumn('budget_changes', MONEY, (c) => c.notNull().defaultTo(0))
      .addColumn('etc_manual', MONEY)
      .addColumn('note', 'varchar(500)')
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))
      .addUniqueConstraint('uq_pc_cost_accounts_code', ['tenant_id', 'project_id', 'code'])).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'pc_commitments')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('cost_account_id', UUID)
      .addColumn('kind', enumOf('po', 'subcontract', 'service'), (c) => c.notNull())
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('vendor', 'varchar(200)', (c) => c.notNull())
      .addColumn('description', 'varchar(500)')
      .addColumn('amount', MONEY, (c) => c.notNull())
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('end_date', 'date')
      .addColumn('status', enumOf('open', 'closed', 'cancelled'), (c) => c.notNull().defaultTo('open'))), 'cost_account_id', 'pc_cost_accounts').execute();
    await db.schema.createIndex('ix_pc_commitments_project').on('pc_commitments').columns(['tenant_id', 'project_id']).execute();

    await tenantForeignKey(tenantForeignKey(withStd(createTenantTable(db, 'pc_costs')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('amount', MONEY, (c) => c.notNull())
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('cost_account_id', UUID)
      .addColumn('commitment_id', UUID)
      .addColumn('description', 'varchar(500)', (c) => c.notNull())
      .addColumn('vendor', 'varchar(200)')
      .addColumn('reference', 'varchar(120)')
      .addColumn('advance', 'boolean', (c) => c.notNull().defaultTo(false))), 'cost_account_id', 'pc_cost_accounts'), 'commitment_id', 'pc_commitments').execute();
    await db.schema.createIndex('ix_pc_costs_project').on('pc_costs').columns(['tenant_id', 'project_id', 'date']).execute();

    await db.schema.alterTable('pc_resources').addColumn('cost_account_id', UUID).execute();
    await db.schema.alterTable('pc_progress_points')
      .addColumn('currency', 'char(3)')
      .addColumn('bac', MONEY).addColumn('pv', MONEY).addColumn('ev', MONEY).addColumn('ac', MONEY).addColumn('eac', MONEY)
      .execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
