/* AUD #19 (cable insulation tests): an instrument's over- or under-range kept per reading ('>' 2000 MΩ is a bound, never
   the number), a result that may be indeterminate (never a pass), the instrument linked to its equipment record (its
   certificate checked on the test day), and the project's choice that a test names a linked instrument. Additive. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteCableTestEvidence: Migration = {
  async up(db) {
    await db.schema.alterTable('site_cable_tests').modifyColumn('result', 'varchar(14)', (c) => c.notNull()).execute();
    if (!(await hasColumn(db, 'site_cable_tests', 'qualifiers'))) await db.schema.alterTable('site_cable_tests').addColumn('qualifiers', 'json').execute();
    if (!(await hasColumn(db, 'site_cable_tests', 'instrument_id'))) await db.schema.alterTable('site_cable_tests').addColumn('instrument_id', UUID).execute();
    if (!(await hasColumn(db, 'site_cable_settings', 'instrument_required'))) await db.schema.alterTable('site_cable_settings').addColumn('instrument_required', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
  },
  async down(db) {
    for (const [t, c] of [['site_cable_settings', 'instrument_required'], ['site_cable_tests', 'instrument_id'], ['site_cable_tests', 'qualifiers']] as const) if (await hasColumn(db, t, c)) await db.schema.alterTable(t).dropColumn(c).execute();
  },
};
