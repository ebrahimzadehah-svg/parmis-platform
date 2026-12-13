/* E-10, fuel: each fill of a machine (where from, litres, the meter at the fill, its cost when bought outside), so its
   litres an hour stand against its norm, fill to fill. E07-04: the company may require a passing daily check before
   work hours (a setting, off by default). Additive: one new table, one column. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentFuel: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'eqp_settings', 'require_check'))) await db.schema.alterTable('eqp_settings').addColumn('require_check', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
    if (await hasTable(db, 'eqp_fuel')) return;
    await tenantForeignKey(withStd(createTenantTable(db, 'eqp_fuel')
      .addColumn('machine_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID)
      .addColumn('day', 'date', (c) => c.notNull())
      /* site tank, fuel station (card) or a supplier's delivery */
      .addColumn('source', 'varchar(10)', (c) => c.notNull())
      .addColumn('litres', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('meter', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('cost', sql`decimal(24,4)`)
      .addColumn('reference', 'varchar(100)')), 'machine_id', 'eqp_machines').execute();
    await db.schema.createIndex('ix_eqp_fuel_machine').on('eqp_fuel').columns(['tenant_id', 'machine_id', 'meter']).execute();
  },
  async down(db) {
    await db.schema.dropTable('eqp_fuel').ifExists().execute();
    if (await hasColumn(db, 'eqp_settings', 'require_check')) await db.schema.alterTable('eqp_settings').dropColumn('require_check').execute();
  },
};
