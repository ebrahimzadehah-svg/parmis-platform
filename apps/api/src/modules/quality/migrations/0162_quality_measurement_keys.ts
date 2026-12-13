/* Quality Q-x (ADR-093): an inspection request, and a nonconformity, name the component and the places (locations, or tags
   such as spools) of the work they cover, so acceptance is kept cell by cell (component × place) and project controls can
   give credit to a hold-point component only where it is accepted. Additive and re-entrant; older requests keep their
   free-text location and cover no cell. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const qualityMeasurementKeys: Migration = {
  async up(db) {
    for (const t of ['qc_inspections', 'qc_ncrs']) {
      if (!(await hasColumn(db, t, 'component_id'))) await db.schema.alterTable(t).addColumn('component_id', UUID).execute();
      /* the ids of the places covered; 'location' or 'tag' says which register they come from */
      if (!(await hasColumn(db, t, 'places'))) await db.schema.alterTable(t).addColumn('places', 'json').execute();
      if (!(await hasColumn(db, t, 'place_kind'))) await db.schema.alterTable(t).addColumn('place_kind', 'varchar(8)').execute();
    }
  },
  async down(db) {
    for (const t of ['qc_inspections', 'qc_ncrs']) for (const c of ['place_kind', 'places', 'component_id']) if (await hasColumn(db, t, c)) await db.schema.alterTable(t).dropColumn(c).execute();
  },
};
