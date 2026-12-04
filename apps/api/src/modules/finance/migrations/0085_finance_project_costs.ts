/* Finance, step F-5a (ADR-070): project costs into the books. The rules (which accounts a project's cost goes to, the
   most specific wins) and, per cost, what was booked (lines and fingerprint) with each voucher made for it: the first,
   then any correction after the cost changed or was removed. Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

export const financeProjectCosts: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_cost_rules')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('rule_key', 'varchar(120)', (c) => c.notNull())
      .addColumn('project_id', UUID)
      .addColumn('cost_code', 'varchar(40)')
      .addColumn('debit_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('advance_account', 'varchar(20)')
      .addColumn('credit_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('project_detail', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_fin_cost_rule', ['tenant_id', 'legal_entity_id', 'rule_key'])).execute();
    await withStd(createTenantTable(db, 'fin_cost_postings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('cost_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('signature', 'varchar(300)', (c) => c.notNull())
      .addColumn('lines', 'json', (c) => c.notNull())
      .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('removed', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('vouchers', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_fin_cost_posting', ['tenant_id', 'legal_entity_id', 'cost_id'])).execute();
  },
  async down(db) { await db.schema.dropTable('fin_cost_postings').execute(); await db.schema.dropTable('fin_cost_rules').execute(); },
};
