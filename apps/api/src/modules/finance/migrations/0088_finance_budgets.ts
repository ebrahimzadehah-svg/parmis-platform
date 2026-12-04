/* Finance, step F-7b (ADR-076): budgets per fiscal year, by name and version (a draft, approved by someone other than
   its author, superseded by a later approved version), and their lines (a result account, an optional project detail,
   one amount per period of the year). Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

export const financeBudgets: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_budgets')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('fiscal_year_id', UUID, (c) => c.notNull())
      .addColumn('name', 'varchar(120)', (c) => c.notNull())
      .addColumn('version_no', 'integer', (c) => c.notNull())
      .addColumn('state', sql`enum('draft','approved','superseded')`, (c) => c.notNull().defaultTo('draft'))
      .addColumn('reason', 'varchar(500)')
      .addColumn('approved_by', UUID)
      .addColumn('approved_at', INSTANT)
      .addUniqueConstraint('uq_fin_budget_version', ['tenant_id', 'legal_entity_id', 'fiscal_year_id', 'name', 'version_no'])).execute();
    await withStd(createTenantTable(db, 'fin_budget_lines')
      .addColumn('budget_id', UUID, (c) => c.notNull())
      .addColumn('account', 'varchar(20)', (c) => c.notNull())
      .addColumn('project', 'varchar(20)')
      .addColumn('amounts', 'json', (c) => c.notNull())).execute();
  },
  async down(db) { await db.schema.dropTable('fin_budget_lines').execute(); await db.schema.dropTable('fin_budgets').execute(); },
};
