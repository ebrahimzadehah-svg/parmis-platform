/* The leave register (ADR-056): one row per approved leave request, kept with the form it came from. A person without
   an account (a site worker whose leave the administration entered) is kept by name. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, INSTANT, UUID, withStd } from '@pax/db';

export const staffLeave: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'stf_leave')
      .addColumn('person_user_id', UUID)
      .addColumn('person_name', 'varchar(200)')
      .addColumn('leave_type', 'varchar(30)')
      .addColumn('from_date', 'date', (c) => c.notNull())
      .addColumn('to_date', 'date')
      .addColumn('days', sql`decimal(6,1)`)
      .addColumn('submission_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(60)')
      .addColumn('status', sql`enum('approved','cancelled')`, (c) => c.notNull())
      .addColumn('approved_at', INSTANT, (c) => c.notNull())
      .addColumn('cancelled_at', INSTANT)
      .addUniqueConstraint('uq_stf_leave_submission', ['tenant_id', 'submission_id'])).execute();
    await db.schema.createIndex('ix_stf_leave_person').on('stf_leave').columns(['tenant_id', 'person_user_id', 'from_date']).execute();
  },
  async down(db) { await db.schema.dropTable('stf_leave').execute(); },
};
