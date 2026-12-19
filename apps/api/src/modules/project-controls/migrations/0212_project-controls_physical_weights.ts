/* Physical progress weights in three levels and versioned stage percentages (F-006; legacy phys.js and the versioned
   procedure tables). Per project: weight sets (section %, unit level and shares, activity shares) numbered by version,
   a draft until approved with a date and a reference, then locked; the approved one in force measures the progress when
   the schedule is weighted "physical", and each approval keeps the weights it gave (history). Stage tables per kind
   (procurement, permit, quality form, transmittal), each change a new dated version. Stages reached on an activity,
   with the version and percent they were measured by and where they came from. The schedule's weighting gains
   'physical'. Additive and re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const projectControlsPhysicalWeights: Migration = {
  async up(db) {
    await sql`ALTER TABLE pc_schedules MODIFY weight_mode enum('duration','manual','cost','physical') NOT NULL DEFAULT 'duration'`.execute(db);
    if (!(await hasTable(db, 'pc_weight_sets'))) {
      await withStd(createTenantTable(db, 'pc_weight_sets')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('number', 'integer', (c) => c.notNull())
        .addColumn('status', sql`enum('draft','approved','superseded')`, (c) => c.notNull())
        .addColumn('definition', 'json', (c) => c.notNull())
        .addColumn('reason', 'varchar(500)')
        .addColumn('approved_on', 'date')
        .addColumn('reference', 'varchar(120)')
        .addColumn('approved_by', UUID)
        .addColumn('approved_at', sql`datetime(3)`)
        .addColumn('snapshot', 'json')
        .addUniqueConstraint('uq_pc_weight_sets', ['tenant_id', 'project_id', 'number'])).execute();
    }
    if (!(await hasTable(db, 'pc_stage_tables'))) {
      await withStd(createTenantTable(db, 'pc_stage_tables')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('kind', 'varchar(20)', (c) => c.notNull())
        .addColumn('number', 'integer', (c) => c.notNull())
        .addColumn('effective_from', 'date', (c) => c.notNull())
        .addColumn('stages', 'json', (c) => c.notNull())
        .addColumn('note', 'varchar(500)')
        .addUniqueConstraint('uq_pc_stage_tables', ['tenant_id', 'project_id', 'kind', 'number'])).execute();
    }
    if (!(await hasTable(db, 'pc_stage_marks'))) {
      await withStd(createTenantTable(db, 'pc_stage_marks')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('activity_id', UUID, (c) => c.notNull())
        .addColumn('kind', 'varchar(20)', (c) => c.notNull())
        .addColumn('stage_key', 'varchar(40)', (c) => c.notNull())
        .addColumn('reached_on', 'date', (c) => c.notNull())
        .addColumn('reference', 'varchar(200)')
        .addColumn('table_number', 'integer', (c) => c.notNull())
        .addColumn('percent', sql`decimal(5,2)`, (c) => c.notNull())
        .addColumn('source', 'varchar(24)', (c) => c.notNull())
        .addColumn('outcome', 'varchar(20)', (c) => c.notNull())).execute();
      await db.schema.createIndex('ix_pc_stage_marks_activity').on('pc_stage_marks').columns(['tenant_id', 'project_id', 'activity_id']).execute();
    }
  },
  async down(db) { for (const t of ['pc_stage_marks', 'pc_stage_tables', 'pc_weight_sets']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute(); },
};
