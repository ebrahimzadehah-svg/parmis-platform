/* F-8 GL-16: voucher templates of a legal entity (lines, description, reference) and their recurrence (every N months on
   a day of the book's calendar, the next due date). A template never posts anything: a person makes the voucher from it.
   Additive: one new table. */
import type { Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

export const financeVoucherTemplates: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_voucher_templates')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('description', 'varchar(1000)')
      .addColumn('reference', 'varchar(120)')
      .addColumn('lines', 'json', (c) => c.notNull())
      .addColumn('every_months', 'smallint')
      .addColumn('day', 'smallint')
      .addColumn('next_on', 'date')
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('last_voucher_id', UUID)
      .addUniqueConstraint('uq_fin_voucher_template_name', ['tenant_id', 'legal_entity_id', 'name'])).execute();
    await db.schema.createIndex('ix_fin_templates_due').on('fin_voucher_templates').columns(['tenant_id', 'legal_entity_id', 'active', 'next_on']).execute();
  },
  async down(db) { await db.schema.dropTable('fin_voucher_templates').execute(); },
};
