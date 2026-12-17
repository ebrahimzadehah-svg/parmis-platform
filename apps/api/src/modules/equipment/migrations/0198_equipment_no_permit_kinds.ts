/* AUD #32 (portable gas detectors): some certificate kinds must never be covered by a safety permission, for example the
   calibration of a gas detector, where an expired certificate means the device's readings are not trusted. The entity
   lists those kinds; an expired certificate of such a kind blocks the machine whatever permission exists, and only a
   renewed certificate (an authorized recalibration or retest) restores it. Additive: one column. */
import { sql, type Kysely, type Migration } from 'kysely';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentNoPermitKinds: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'eqp_settings', 'no_permit_kinds'))) await db.schema.alterTable('eqp_settings').addColumn('no_permit_kinds', 'json').execute();
  },
  async down(db) {
    if (await hasColumn(db, 'eqp_settings', 'no_permit_kinds')) await db.schema.alterTable('eqp_settings').dropColumn('no_permit_kinds').execute();
  },
};
