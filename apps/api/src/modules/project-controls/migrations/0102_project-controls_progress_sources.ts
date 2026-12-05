/* ADR-089: one source of progress per activity (AUD-009 G3). An activity whose progress comes from engineering's
   documents is recorded here, apart from the activity row (a whole-schedule save rewrites the activities; their ids are
   stable): such an activity keeps the progress its documents give it, and a manual change of it is refused. Additive. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, UUID, withStd } from '@pax/db';

export const projectControlsProgressSources: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'pc_progress_sources')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('activity_id', UUID, (c) => c.notNull())
      .addColumn('source', sql`enum('engineering')`, (c) => c.notNull())
      .addUniqueConstraint('uq_pc_progress_source_activity', ['tenant_id', 'activity_id'])).execute();
  },
  async down(db) {
    await db.schema.dropTable('pc_progress_sources').execute();
  },
};
