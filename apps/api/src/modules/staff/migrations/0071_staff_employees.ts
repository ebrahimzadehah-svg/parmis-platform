/* Employee records (ADR-057, H-0): every employee of the company, with a user account or without one (a site worker
   whose leave the administration enters). An employee with an account is linked to it (user_id) and their line manager
   is the membership's; one without keeps theirs here. The leave register refers to an employee without an account.
   Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const staffEmployees: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'stf_employees')
      .addColumn('user_id', UUID)
      .addColumn('full_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('staff_code', 'varchar(40)')
      .addColumn('hire_date', 'date')
      .addColumn('end_date', 'date')
      .addColumn('position', 'varchar(120)')
      .addColumn('manager_user_id', UUID)
      .addColumn('status', sql`enum('active','ended')`, (c) => c.notNull())
      .addUniqueConstraint('uq_stf_employees_user', ['tenant_id', 'user_id'])
      .addUniqueConstraint('uq_stf_employees_code', ['tenant_id', 'staff_code'])).execute();
    await db.schema.alterTable('stf_leave').addColumn('person_employee_id', UUID).execute();
  },
  async down(db) {
    await db.schema.alterTable('stf_leave').dropColumn('person_employee_id').execute();
    await db.schema.dropTable('stf_employees').execute();
  },
};
