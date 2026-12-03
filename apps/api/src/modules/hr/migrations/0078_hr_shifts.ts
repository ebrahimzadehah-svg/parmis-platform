/* Shifts and allocation (ADR-063, H-2b part 4): the company's shifts, and each person's assignment (shift, project, cost
   centre) from an effective date until the next one. Project and site stay optional. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const hrShifts: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hr_shifts')
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(100)', (c) => c.notNull())
      .addColumn('start_time', 'char(5)', (c) => c.notNull())
      .addColumn('end_time', 'char(5)', (c) => c.notNull())
      .addColumn('break_minutes', 'integer', (c) => c.notNull())
      .addColumn('active', sql`tinyint(1)`, (c) => c.notNull().defaultTo(1))
      .addUniqueConstraint('uq_hr_shift_code', ['tenant_id', 'code'])).execute();
    await withStd(createTenantTable(db, 'hr_assignments')
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('from_date', 'date', (c) => c.notNull())
      .addColumn('shift_id', UUID)
      .addColumn('project_id', UUID)
      .addColumn('cost_center', 'varchar(40)')
      .addUniqueConstraint('uq_hr_assignment', ['tenant_id', 'person_ref', 'from_date'])).execute();
  },
  async down(db) { await db.schema.dropTable('hr_assignments').execute(); await db.schema.dropTable('hr_shifts').execute(); },
};
