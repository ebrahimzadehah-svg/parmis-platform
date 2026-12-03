/* Two-stage month close (ADR-062, H-2b part 3): the operational approval of the line manager (ADR-059) and, apart, the
   payroll-input certification by HR (its summary kept); every payroll export is a numbered version with its rows, so
   a late correction after an export is a new version that names what changed against the previous one. Additive. */
import { type Migration } from 'kysely';
import { createTenantTable, INSTANT, UUID, withStd } from '@pax/db';

export const hrPayrollClose: Migration = {
  async up(db) {
    await db.schema.alterTable('hr_month_sheets').addColumn('payroll_summary', 'json').execute();
    await db.schema.alterTable('hr_month_sheets').addColumn('payroll_by', UUID).execute();
    await db.schema.alterTable('hr_month_sheets').addColumn('payroll_at', INSTANT).execute();
    await withStd(createTenantTable(db, 'hr_month_exports')
      .addColumn('month', 'char(7)', (c) => c.notNull())
      .addColumn('export_no', 'integer', (c) => c.notNull())
      .addColumn('rows', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_month_export', ['tenant_id', 'month', 'export_no'])).execute();
  },
  async down(db) {
    await db.schema.dropTable('hr_month_exports').execute();
    for (const c of ['payroll_at', 'payroll_by', 'payroll_summary']) await db.schema.alterTable('hr_month_sheets').dropColumn(c).execute();
  },
};
