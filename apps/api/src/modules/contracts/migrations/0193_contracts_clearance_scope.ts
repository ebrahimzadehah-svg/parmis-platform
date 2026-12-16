/* C-09 (F-11bc-refinements.md §3.3 «دامنه»): one clearance letter may cover other subcontracts of the same company and
   subcontractor; each contract it covers is a row here. Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsClearanceScope: Migration = {
  async up(db) {
    if (await hasTable(db, 'con_clearance_scope')) return;
    await withStd(createTenantTable(db, 'con_clearance_scope')
      .addColumn('clearance_id', UUID, (c) => c.notNull())
      .addColumn('contract_id', UUID, (c) => c.notNull())).execute();
    await db.schema.createIndex('ux_con_clearance_scope').on('con_clearance_scope').columns(['tenant_id', 'clearance_id', 'contract_id']).unique().execute();
    await db.schema.createIndex('ix_con_clearance_scope_contract').on('con_clearance_scope').columns(['tenant_id', 'contract_id']).execute();
  },
  async down(db) {
    if (await hasTable(db, 'con_clearance_scope')) await db.schema.dropTable('con_clearance_scope').execute();
  },
};
