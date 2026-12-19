/* Project cash flow (F-009; legacy cfView): per project the assumptions of the cash flow (contract value, advance and its
   recovery, retention and its release, the client's payment days, the days to pay costs). Additive and re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const projectControlsCashflow: Migration = {
  async up(db) {
    if (await hasTable(db, 'pc_cashflow_settings')) return;
    await withStd(createTenantTable(db, 'pc_cashflow_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('settings', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_pc_cashflow_settings', ['tenant_id', 'project_id'])).execute();
  },
  async down(db) { if (await hasTable(db, 'pc_cashflow_settings')) await db.schema.dropTable('pc_cashflow_settings').execute(); },
};
