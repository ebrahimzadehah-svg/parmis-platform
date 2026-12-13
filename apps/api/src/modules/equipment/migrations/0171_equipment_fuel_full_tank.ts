/* E-10, fuel audit FUEL-03: a fill says whether it filled the tank; the rate runs from full tank to full tank, the partial
   fills in between added. Existing fills were all taken as full. Additive: one column. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentFuelFullTank: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'eqp_fuel', 'full_tank'))) await db.schema.alterTable('eqp_fuel').addColumn('full_tank', 'boolean', (c) => c.notNull().defaultTo(true)).execute();
  },
  async down(db) {
    if (await hasColumn(db, 'eqp_fuel', 'full_tank')) await db.schema.alterTable('eqp_fuel').dropColumn('full_tank').execute();
  },
};
