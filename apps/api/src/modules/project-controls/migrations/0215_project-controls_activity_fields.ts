/* WBS fields of the legacy activity window (F-001): the contract item an activity is paid by, the remaining working days
   of a started activity (instead of duration × (1 − progress)), the date work resumes after a suspension, and a note.
   Additive and re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const projectControlsActivityFields: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'pc_activities', 'contract_item'))) await db.schema.alterTable('pc_activities').addColumn('contract_item', 'varchar(60)').execute();
    if (!(await hasColumn(db, 'pc_activities', 'remaining_days'))) await db.schema.alterTable('pc_activities').addColumn('remaining_days', 'integer').execute();
    if (!(await hasColumn(db, 'pc_activities', 'resume_date'))) await db.schema.alterTable('pc_activities').addColumn('resume_date', 'date').execute();
    if (!(await hasColumn(db, 'pc_activities', 'note'))) await db.schema.alterTable('pc_activities').addColumn('note', 'varchar(2000)').execute();
  },
  async down() {},
};
