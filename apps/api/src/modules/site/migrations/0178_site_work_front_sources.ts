/* Work fronts WF-1b (docs/research/rnd/WORK-FRONTS.md §12): a constraint may take its state from another module. The
   source says where (engineering: the named drawings; schedule: the activities of the package's works); source_ref keeps
   what it names (the drawing numbers). Additive: one nullable column. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteWorkFrontSources: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'site_package_constraints', 'source_ref'))) await db.schema.alterTable('site_package_constraints').addColumn('source_ref', 'text').execute();
  },
  async down(db) {
    if (await hasColumn(db, 'site_package_constraints', 'source_ref')) await db.schema.alterTable('site_package_constraints').dropColumn('source_ref').execute();
  },
};
