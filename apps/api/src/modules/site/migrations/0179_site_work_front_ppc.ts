/* Work fronts WF-1c (docs/research/rnd/WORK-FRONTS.md §9.7): PPC on the package. Closing keeps whether the package was
   complete and, when it was not, the reason (the weekly plan's reasons, RNC_REASONS). Additive: two nullable columns. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteWorkFrontPpc: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'site_work_packages', 'closed_complete'))) await db.schema.alterTable('site_work_packages').addColumn('closed_complete', 'boolean').execute();
    if (!(await hasColumn(db, 'site_work_packages', 'miss_reason'))) await db.schema.alterTable('site_work_packages').addColumn('miss_reason', 'varchar(16)').execute();
  },
  async down(db) {
    for (const c of ['miss_reason', 'closed_complete']) if (await hasColumn(db, 'site_work_packages', c)) await db.schema.alterTable('site_work_packages').dropColumn(c).execute();
  },
};
