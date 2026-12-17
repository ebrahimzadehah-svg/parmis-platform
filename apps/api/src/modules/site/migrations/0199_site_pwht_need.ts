/* AUD-RD #29 (D3, docs/research/rnd/WORK-FRONTS-WF4.md §12): the weld's thickness and the engineer's heat-treatment
   decision (required or exempt, with its note, who and when), the class's hardness maximum after heat treatment (with
   its scale; project data), and the hardness readings kept on the cycle's review. Additive: columns only. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;
const COLS: [string, string, (db: Kysely<any>) => Promise<unknown>][] = [
  ['site_welds', 'thickness_mm', (db) => db.schema.alterTable('site_welds').addColumn('thickness_mm', sql`decimal(6,2)`).execute()],
  ['site_welds', 'pwht_decision', (db) => db.schema.alterTable('site_welds').addColumn('pwht_decision', 'varchar(10)').execute()],
  ['site_welds', 'pwht_decision_note', (db) => db.schema.alterTable('site_welds').addColumn('pwht_decision_note', 'varchar(300)').execute()],
  ['site_welds', 'pwht_decided_by', (db) => db.schema.alterTable('site_welds').addColumn('pwht_decided_by', UUID).execute()],
  ['site_welds', 'pwht_decided_on', (db) => db.schema.alterTable('site_welds').addColumn('pwht_decided_on', 'date').execute()],
  ['site_pipe_classes', 'hardness_max', (db) => db.schema.alterTable('site_pipe_classes').addColumn('hardness_max', sql`decimal(7,1)`).execute()],
  ['site_pipe_classes', 'hardness_scale', (db) => db.schema.alterTable('site_pipe_classes').addColumn('hardness_scale', 'varchar(6)').execute()],
  ['site_pwht_cycles', 'hardness', (db) => db.schema.alterTable('site_pwht_cycles').addColumn('hardness', 'json').execute()],
];

export const sitePwhtNeed: Migration = {
  async up(db) { for (const [t, c, add] of COLS) if (!(await hasColumn(db, t, c))) await add(db); },
  async down(db) { for (const [t, c] of [...COLS].reverse()) if (await hasColumn(db, t, c)) await db.schema.alterTable(t).dropColumn(c).execute(); },
};
