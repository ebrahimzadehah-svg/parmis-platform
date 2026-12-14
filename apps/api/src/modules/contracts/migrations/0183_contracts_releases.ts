/* C-08 (F-11bc-refinements.md §3.2): the release of a deposit held (retention, insurance). Asked by who keeps the
   contract with its condition (provisional or final acceptance, clearance) and its evidence, decided by someone else with
   the right to approve; once approved, its voucher and its invoice in finance (R-6) let the party be paid. What is held
   is read from the certificates' frozen results, so there is no balance table. Additive, re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsReleases: Migration = {
  async up(db) {
    if (await hasTable(db, 'con_releases')) return;
    await withStd(createTenantTable(db, 'con_releases')
      .addColumn('contract_id', UUID, (c) => c.notNull())
      .addColumn('number', 'integer', (c) => c.notNull())
      .addColumn('kind', 'varchar(12)', (c) => c.notNull())
      .addColumn('amount', sql`decimal(20,4)`, (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('condition_kind', 'varchar(24)', (c) => c.notNull())
      .addColumn('evidence', 'varchar(300)', (c) => c.notNull())
      .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('requested'))
      .addColumn('decision_note', 'varchar(500)')
      .addColumn('decided_by', UUID)
      .addColumn('decided_at', sql`datetime(3)`)
      .addColumn('voucher_id', UUID)).execute();
    await db.schema.createIndex('ux_con_release').on('con_releases').columns(['tenant_id', 'contract_id', 'number']).unique().execute();
  },
  async down(db) {
    if (await hasTable(db, 'con_releases')) await db.schema.dropTable('con_releases').execute();
  },
};
