/* F-070: the personnel file (the fields of the legacy staff bank, personal data: read with staff.employee.view, written
   with staff.employee.manage), the company's checklist of required documents with each employee's copies (files of the
   documents service), and each employee's personnel code on a project. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const staffPersonnel: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'stf_employee_profiles')
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('profile', 'json', (c) => c.notNull())
      .addColumn('national_id', 'varchar(10)')
      .addUniqueConstraint('uq_stf_profile_emp', ['tenant_id', 'employee_id'])).execute();
    await db.schema.createIndex('ix_stf_profile_nid').on('stf_employee_profiles').columns(['tenant_id', 'national_id']).execute();
    await withStd(createTenantTable(db, 'stf_doc_types')
      .addColumn('type_key', 'varchar(40)', (c) => c.notNull())
      .addColumn('label', 'json', (c) => c.notNull())
      .addColumn('required', 'boolean', (c) => c.notNull())
      .addColumn('expires', 'boolean', (c) => c.notNull())
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_stf_doc_type', ['tenant_id', 'type_key'])).execute();
    await withStd(createTenantTable(db, 'stf_employee_docs')
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('type_key', 'varchar(40)', (c) => c.notNull())
      .addColumn('file_id', UUID, (c) => c.notNull())
      .addColumn('valid_until', 'date')
      .addColumn('note', 'varchar(300)')
      .addColumn('state', sql`enum('active','removed')`, (c) => c.notNull().defaultTo('active'))).execute();
    await db.schema.createIndex('ix_stf_docs_emp').on('stf_employee_docs').columns(['tenant_id', 'employee_id']).execute();
    await withStd(createTenantTable(db, 'stf_project_codes')
      .addColumn('employee_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addUniqueConstraint('uq_stf_project_code', ['tenant_id', 'project_id', 'code'])
      .addUniqueConstraint('uq_stf_project_emp', ['tenant_id', 'project_id', 'employee_id'])).execute();
  },
  async down() {},
};
