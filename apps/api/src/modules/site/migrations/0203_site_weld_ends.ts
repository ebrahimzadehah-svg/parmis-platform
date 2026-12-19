/* AUD-RD #20 (MAT-1): the two pieces a weld joins, each a unit of an item kept by heat in the project's stock (its heat,
   certificates and quality read from inventory, never copied). Additive. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteWeldEnds: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'site_welds', 'end1_unit_id'))) await db.schema.alterTable('site_welds').addColumn('end1_unit_id', UUID).execute();
    if (!(await hasColumn(db, 'site_welds', 'end2_unit_id'))) await db.schema.alterTable('site_welds').addColumn('end2_unit_id', UUID).execute();
  },
  async down(db) {
    for (const c of ['end2_unit_id', 'end1_unit_id']) if (await hasColumn(db, 'site_welds', c)) await db.schema.alterTable('site_welds').dropColumn(c).execute();
  },
};
