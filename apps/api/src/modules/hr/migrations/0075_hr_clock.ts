/* Time-clock file import (ADR-060, H-2b part 1). The punches are kept (raw local time, its zone, the instant, the
   import and line they came from), never the result: intervals and hours are computed from them. A badge is a card or
   device id mapped to a person (user id or "emp:<id>"); no biometric data. Rejected rows are kept with their import.
   The daily facts gain a third source, "device" (one fact per person and day, recomputed). Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, INSTANT, UUID, withStd } from '@pax/db';

export const hrClock: Migration = {
  async up(db) {
    await sql`alter table hr_attendance_facts modify source enum('site-report','group-entry','device') not null`.execute(db);
    await withStd(createTenantTable(db, 'hr_clock_badges')
      .addColumn('badge', 'varchar(60)', (c) => c.notNull())
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_clock_badge', ['tenant_id', 'badge'])).execute();
    await withStd(createTenantTable(db, 'hr_clock_imports')
      .addColumn('file_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('file_sha256', 'char(64)', (c) => c.notNull())
      .addColumn('mapping', 'json', (c) => c.notNull())
      .addColumn('summary', 'json', (c) => c.notNull())).execute();
    await withStd(createTenantTable(db, 'hr_clock_punches')
      .addColumn('badge', 'varchar(60)', (c) => c.notNull())
      .addColumn('local_time', 'varchar(19)', (c) => c.notNull())
      .addColumn('time_zone', 'varchar(60)', (c) => c.notNull())
      .addColumn('at_utc', INSTANT, (c) => c.notNull())
      .addColumn('direction', sql`enum('in','out')`)
      .addColumn('import_id', UUID, (c) => c.notNull())
      .addColumn('line', 'integer', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_clock_punch', ['tenant_id', 'badge', 'at_utc'])).execute();
    await db.schema.createIndex('ix_hr_clock_punch_at').on('hr_clock_punches').columns(['tenant_id', 'at_utc']).execute();
    await withStd(createTenantTable(db, 'hr_clock_rejects')
      .addColumn('import_id', UUID, (c) => c.notNull())
      .addColumn('line', 'integer', (c) => c.notNull())
      .addColumn('raw', 'varchar(300)', (c) => c.notNull())
      .addColumn('reason', 'varchar(20)', (c) => c.notNull())).execute();
    await db.schema.createIndex('ix_hr_clock_reject_import').on('hr_clock_rejects').columns(['tenant_id', 'import_id']).execute();
  },
  async down(db) {
    for (const t of ['hr_clock_rejects', 'hr_clock_punches', 'hr_clock_imports', 'hr_clock_badges']) await db.schema.dropTable(t).execute();
    await sql`delete from hr_attendance_facts where source = 'device'`.execute(db);
    await sql`alter table hr_attendance_facts modify source enum('site-report','group-entry') not null`.execute(db);
  },
};
