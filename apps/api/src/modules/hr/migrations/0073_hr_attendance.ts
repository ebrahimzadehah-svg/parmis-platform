/* Daily attendance (ADR-058): the facts only. Presence from an approved daily site report (one row per person, day and
   report) and the group entry of the administration (one row per person and day). A person is a user id or "emp:<id>".
   The status of a day is computed (packages/domain/src/attendance.ts). Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const hrAttendance: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hr_attendance_facts')
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('on_date', 'date', (c) => c.notNull())
      .addColumn('kind', sql`enum('present','absent','sick')`, (c) => c.notNull())
      .addColumn('hours', sql`decimal(4,1)`)
      .addColumn('source', sql`enum('site-report','group-entry')`, (c) => c.notNull())
      /* the daily report's id, or "group" */
      .addColumn('source_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('project_id', UUID)
      .addColumn('note', 'varchar(300)')
      .addUniqueConstraint('uq_hr_attendance_fact', ['tenant_id', 'person_ref', 'on_date', 'source', 'source_ref'])).execute();
    await db.schema.createIndex('ix_hr_attendance_date').on('hr_attendance_facts').columns(['tenant_id', 'on_date']).execute();
  },
  async down(db) { await db.schema.dropTable('hr_attendance_facts').execute(); },
};
