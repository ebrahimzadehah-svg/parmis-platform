/* ADR-089 (the owner, 1405/09/15): progress that another module reports (site's daily reports, engineering's documents,
   later procurement) does not change the schedule by itself. It arrives as a proposal; project controls approves or
   rejects it, and so knows how the schedule changed and where each percentage came from. One pending proposal per
   activity and source: a newer report replaces it (superseded). A project may let a source apply at once ('auto'),
   and that application is recorded here just the same. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const projectControlsProgressProposals: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'pc_progress_proposals')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('activity_id', UUID, (c) => c.notNull())
      .addColumn('source', sql`varchar(24)`, (c) => c.notNull())
      /* what the source names it by: the daily report, the documents and their stages (shown to the approver) */
      .addColumn('source_ref', sql`varchar(200)`)
      .addColumn('detail', sql`json`)
      .addColumn('as_of', sql`date`, (c) => c.notNull())
      .addColumn('percent', sql`decimal(5,2)`, (c) => c.notNull())
      .addColumn('actual_start', sql`date`)
      .addColumn('actual_finish', sql`date`)
      /* the activity's progress when the proposal arrived */
      .addColumn('previous', sql`decimal(5,2)`, (c) => c.notNull())
      .addColumn('state', sql`enum('pending','approved','rejected','superseded','void','auto')`, (c) => c.notNull())
      .addColumn('decided_by', UUID)
      .addColumn('decided_at', sql`datetime(3)`)
      .addColumn('decision_note', sql`varchar(500)`)
      .addColumn('schedule_version', sql`int`)
      .addColumn('reported_by', UUID)).execute();
    await db.schema.createIndex('ix_pc_progress_proposals_open').on('pc_progress_proposals').columns(['tenant_id', 'project_id', 'state']).execute();
    await db.schema.createIndex('ix_pc_progress_proposals_activity').on('pc_progress_proposals').columns(['tenant_id', 'activity_id', 'source', 'state']).execute();
    await withStd(createTenantTable(db, 'pc_progress_policy')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('source', sql`varchar(24)`, (c) => c.notNull())
      .addColumn('mode', sql`enum('approve','auto')`, (c) => c.notNull())
      .addUniqueConstraint('uq_pc_progress_policy', ['tenant_id', 'project_id', 'source'])).execute();
  },
  async down(db) {
    await db.schema.dropTable('pc_progress_policy').execute();
    await db.schema.dropTable('pc_progress_proposals').execute();
  },
};
