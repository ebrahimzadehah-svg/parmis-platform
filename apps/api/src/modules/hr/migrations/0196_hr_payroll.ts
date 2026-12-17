/* Iranian payroll, first step (ADR-097, F-13): HR months in either calendar (a Persian key P1405-09 is nine characters),
   the employment decree with its versions, the company's own pay elements and rule values, the payroll runs with their
   frozen rules, engine and input, the payslips, the month's variable inputs, the checks and their acceptance, who saw
   salaries, and the final settlements. Additive: existing Gregorian months keep their keys. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, INSTANT, UUID, withStd } from '@pax/db';

const MONEY = 'decimal(20, 2)' as const;

export const hrPayroll: Migration = {
  async up(db) {
    for (const t of ['hr_month_sheets', 'hr_month_locks', 'hr_month_exports']) await db.schema.alterTable(t).modifyColumn('month', 'varchar(9)', (c) => c.notNull()).execute();

    /* the employment decree (حکم کارگزینی): a version per change, from a day; an issued decree is never edited */
    await withStd(createTenantTable(db, 'hr_pay_decrees')
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('decree_no', 'integer', (c) => c.notNull())
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('valid_to', 'date')
      .addColumn('state', sql`enum('draft','issued','superseded','cancelled')`, (c) => c.notNull())
      .addColumn('contract_type', 'varchar(20)', (c) => c.notNull())
      .addColumn('terms', 'json', (c) => c.notNull())
      .addColumn('insurance_no', 'varchar(20)')
      .addColumn('national_id', 'varchar(20)')
      .addColumn('workshop_code', 'varchar(20)')
      .addColumn('contract_ref', 'varchar(60)')
      .addColumn('note', 'varchar(500)')
      .addColumn('issued_by', UUID)
      .addColumn('issued_at', INSTANT)
      .addUniqueConstraint('uq_hr_pay_decree_no', ['tenant_id', 'employee_id', 'decree_no'])).execute();
    await db.schema.createIndex('ix_hr_pay_decrees_le').on('hr_pay_decrees').columns(['tenant_id', 'legal_entity_id', 'state', 'valid_from']).execute();

    /* the company's own pay elements (the statutory ones are in the rules pack of the library) */
    await withStd(createTenantTable(db, 'hr_pay_elements')
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('label', 'json', (c) => c.notNull())
      .addColumn('kind', sql`enum('earning','deduction')`, (c) => c.notNull())
      .addColumn('insurable', 'boolean', (c) => c.notNull())
      .addColumn('taxable', 'boolean', (c) => c.notNull())
      .addColumn('role', 'varchar(40)', (c) => c.notNull())
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_hr_pay_element', ['tenant_id', 'code'])).execute();

    /* a company's own value for an overridable rule, from a day, with its reason */
    await withStd(createTenantTable(db, 'hr_pay_rule_overrides')
      .addColumn('rule_key', 'varchar(80)', (c) => c.notNull())
      .addColumn('value', 'varchar(40)', (c) => c.notNull())
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('reason', 'varchar(500)', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_pay_override', ['tenant_id', 'rule_key', 'valid_from'])).execute();

    /* a run: one legal entity, one month (or the year's New Year bonus); its rules, engine and input frozen */
    await withStd(createTenantTable(db, 'hr_pay_runs')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('period_key', 'varchar(9)', (c) => c.notNull())
      .addColumn('kind', sql`enum('monthly','eidi')`, (c) => c.notNull())
      .addColumn('state', sql`enum('calculated','submitted','approved','posted')`, (c) => c.notNull())
      .addColumn('calc_no', 'integer', (c) => c.notNull().defaultTo(1))
      .addColumn('rules_key', 'varchar(80)', (c) => c.notNull())
      .addColumn('rules_version', 'integer', (c) => c.notNull())
      .addColumn('rules_hash', 'char(64)', (c) => c.notNull())
      .addColumn('engine_version', 'varchar(20)', (c) => c.notNull())
      .addColumn('input_hash', 'char(64)', (c) => c.notNull())
      .addColumn('totals', 'json', (c) => c.notNull())
      .addColumn('prepared_by', UUID, (c) => c.notNull())
      .addColumn('prepared_at', INSTANT, (c) => c.notNull())
      .addColumn('submitted_by', UUID)
      .addColumn('submitted_at', INSTANT)
      .addColumn('approved_by', UUID)
      .addColumn('approved_at', INSTANT)
      .addColumn('draft_reason', 'varchar(500)')
      .addColumn('return_reason', 'varchar(500)')
      .addColumn('posted_by', UUID)
      .addColumn('posted_at', INSTANT)
      .addColumn('voucher_id', UUID)
      .addUniqueConstraint('uq_hr_pay_run', ['tenant_id', 'legal_entity_id', 'period_key', 'kind'])).execute();

    await withStd(createTenantTable(db, 'hr_pay_slips')
      .addColumn('run_id', UUID, (c) => c.notNull())
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('full_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('workshop_code', 'varchar(20)')
      .addColumn('contract_ref', 'varchar(60)')
      .addColumn('result', 'json', (c) => c.notNull())
      .addColumn('gross', MONEY, (c) => c.notNull())
      .addColumn('insurance_base', MONEY, (c) => c.notNull())
      .addColumn('ss_employee', MONEY, (c) => c.notNull())
      .addColumn('ss_employer', MONEY, (c) => c.notNull())
      .addColumn('taxable', MONEY, (c) => c.notNull())
      .addColumn('tax', MONEY, (c) => c.notNull())
      .addColumn('net', MONEY, (c) => c.notNull())
      .addUniqueConstraint('uq_hr_pay_slip', ['tenant_id', 'run_id', 'employee_id'])).execute();
    await db.schema.createIndex('ix_hr_pay_slips_emp').on('hr_pay_slips').columns(['tenant_id', 'employee_id']).execute();

    /* the month's variable inputs (overtime and night hours until HR-2, a bonus, a deduction), each with its reason */
    await withStd(createTenantTable(db, 'hr_pay_inputs')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('period_key', 'varchar(9)', (c) => c.notNull())
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('amount', MONEY, (c) => c.notNull())
      .addColumn('reason', 'varchar(500)', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_pay_input', ['tenant_id', 'legal_entity_id', 'period_key', 'employee_id', 'code'])).execute();

    await withStd(createTenantTable(db, 'hr_pay_checks')
      .addColumn('run_id', UUID, (c) => c.notNull())
      .addColumn('employee_id', UUID)
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('severity', sql`enum('blocking','warning')`, (c) => c.notNull())
      .addColumn('params', 'json', (c) => c.notNull())
      .addColumn('accepted_by', UUID)
      .addColumn('accepted_at', INSTANT)
      .addColumn('reason', 'varchar(500)')).execute();
    await db.schema.createIndex('ix_hr_pay_checks_run').on('hr_pay_checks').columns(['tenant_id', 'run_id']).execute();

    /* who saw salaries (a payslip, the amounts of a run, a list): never the amounts themselves */
    await createTenantTable(db, 'hr_pay_access_log')
      .addColumn('viewer_id', UUID, (c) => c.notNull())
      .addColumn('action', 'varchar(40)', (c) => c.notNull())
      .addColumn('run_id', UUID)
      .addColumn('employee_id', UUID)
      .addColumn('at', INSTANT, (c) => c.notNull())
      .execute();
    await db.schema.createIndex('ix_hr_pay_access').on('hr_pay_access_log').columns(['tenant_id', 'at']).execute();

    /* the final settlement (تسویه‌حساب): prepared by one, approved by another, posted against the provisions */
    await withStd(createTenantTable(db, 'hr_pay_settlements')
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('full_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('end_date', 'date', (c) => c.notNull())
      .addColumn('reason', 'varchar(40)', (c) => c.notNull())
      .addColumn('inputs', 'json', (c) => c.notNull())
      .addColumn('result', 'json', (c) => c.notNull())
      .addColumn('net', MONEY, (c) => c.notNull())
      .addColumn('state', sql`enum('draft','approved','posted','cancelled')`, (c) => c.notNull())
      .addColumn('prepared_by', UUID, (c) => c.notNull())
      .addColumn('approved_by', UUID)
      .addColumn('approved_at', INSTANT)
      .addColumn('voucher_id', UUID)).execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
