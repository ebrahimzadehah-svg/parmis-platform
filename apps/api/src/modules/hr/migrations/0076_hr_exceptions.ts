/* Attendance exceptions (ADR-061, H-2b part 2): a person's explanation of a day (it changes no source) and the decision
   of a line manager or HR with its reason, bound to the fingerprint of the day's sources when it was taken (a changed
   source makes it stale). One of each per person and day, replaced and audited. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, INSTANT, UUID, withStd } from '@pax/db';

export const hrExceptions: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hr_day_notes')
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('on_date', 'date', (c) => c.notNull())
      .addColumn('note', 'varchar(1000)', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_day_note', ['tenant_id', 'person_ref', 'on_date'])).execute();
    await withStd(createTenantTable(db, 'hr_day_resolutions')
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('on_date', 'date', (c) => c.notNull())
      .addColumn('status', sql`enum('present','absent','sick','leave','mission','off')`, (c) => c.notNull())
      .addColumn('hours', sql`decimal(4,1)`)
      .addColumn('reason', 'varchar(500)', (c) => c.notNull())
      .addColumn('signature', 'text', (c) => c.notNull())
      .addColumn('decided_by', UUID, (c) => c.notNull())
      .addColumn('decided_at', INSTANT, (c) => c.notNull())
      .addUniqueConstraint('uq_hr_day_resolution', ['tenant_id', 'person_ref', 'on_date'])).execute();
  },
  async down(db) { await db.schema.dropTable('hr_day_resolutions').execute(); await db.schema.dropTable('hr_day_notes').execute(); },
};
