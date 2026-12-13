/* E-07, the operator's daily check: the checklist of each machine class (in the entity's equipment settings) and the
   checks made, with their answers and result; a critical failure opens a corrective work order. Additive. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentInspections: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'eqp_settings', 'checklists'))) await db.schema.alterTable('eqp_settings').addColumn('checklists', 'json').execute();
    if (await hasTable(db, 'eqp_inspections')) return;
    await tenantForeignKey(withStd(createTenantTable(db, 'eqp_inspections')
      .addColumn('machine_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID)
      .addColumn('day', 'date', (c) => c.notNull())
      .addColumn('answers', 'json', (c) => c.notNull())
      /* pass, defect (a minor item failed) or critical (the machine stopped) */
      .addColumn('result', 'varchar(10)', (c) => c.notNull())
      .addColumn('work_order_id', UUID)), 'machine_id', 'eqp_machines').execute();
    await db.schema.createIndex('ix_eqp_insp_machine').on('eqp_inspections').columns(['tenant_id', 'machine_id', 'day']).execute();
  },
  async down(db) {
    await db.schema.dropTable('eqp_inspections').ifExists().execute();
    if (await hasColumn(db, 'eqp_settings', 'checklists')) await db.schema.alterTable('eqp_settings').dropColumn('checklists').execute();
  },
};
