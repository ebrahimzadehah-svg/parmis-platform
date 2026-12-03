/* Leave balance (ADR-057, H-1): the company's leave rules, and a ledger per person and leave type (opening balance,
   leave taken and given back, adjustments with a reason). What a person earns is computed from the rule, never written.
   A person is a user id or "emp:<id>" (an employee without an account). Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, INSTANT, UUID, withStd } from '@pax/db';

export const staffLeaveBalance: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'stf_leave_policies')
      .addColumn('leave_type', 'varchar(30)', (c) => c.notNull())
      .addColumn('annual_days', sql`decimal(6,2)`, (c) => c.notNull())
      .addColumn('accrual', sql`enum('monthly','yearly')`, (c) => c.notNull())
      .addColumn('count_holidays', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('enforce', sql`enum('warn','block')`, (c) => c.notNull())
      /* earning starts here (or at the hire date if later): no years are added back */
      .addColumn('start_date', 'date', (c) => c.notNull())
      /* a country's starting value not yet confirmed by the company */
      .addColumn('draft', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('source', 'varchar(20)', (c) => c.notNull())
      .addUniqueConstraint('uq_stf_leave_policies_type', ['tenant_id', 'leave_type'])).execute();
    await createTenantTable(db, 'stf_leave_ledger')
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('leave_type', 'varchar(30)', (c) => c.notNull())
      .addColumn('kind', sql`enum('opening','taken','returned','adjustment')`, (c) => c.notNull())
      .addColumn('days', sql`decimal(6,2)`, (c) => c.notNull())
      .addColumn('on_date', 'date', (c) => c.notNull())
      .addColumn('submission_id', UUID)
      .addColumn('reason', 'varchar(500)')
      .addColumn('dedup_key', 'varchar(120)')
      .addColumn('created_by', UUID)
      .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
      .addUniqueConstraint('uq_stf_leave_ledger_dedup', ['tenant_id', 'dedup_key']).execute();
    await db.schema.createIndex('ix_stf_leave_ledger_person').on('stf_leave_ledger').columns(['tenant_id', 'person_ref', 'leave_type']).execute();
  },
  async down(db) {
    await db.schema.dropTable('stf_leave_ledger').execute();
    await db.schema.dropTable('stf_leave_policies').execute();
  },
};
