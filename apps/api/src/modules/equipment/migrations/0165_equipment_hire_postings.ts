/* Equipment internal hire to finance (ADR-095): what each run posted, per legal entity, accounting period, machine and
   project, so the next run posts only the difference (finance's answer: like ADR-070). Additive: one new table. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentHirePostings: Migration = {
  async up(db) {
    if (await hasTable(db, 'eqp_hire_postings')) return;
    await tenantForeignKey(withStd(createTenantTable(db, 'eqp_hire_postings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('period_start', 'date', (c) => c.notNull())
      .addColumn('period_end', 'date', (c) => c.notNull())
      .addColumn('machine_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      /* the difference this run posted (signed), in the book's currency */
      .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('source_key', 'varchar(200)', (c) => c.notNull())
      .addColumn('voucher_id', UUID)
      .addColumn('posted_on', 'date', (c) => c.notNull())), 'machine_id', 'eqp_machines').execute();
    await db.schema.createIndex('ux_eqp_hire_key').on('eqp_hire_postings').columns(['tenant_id', 'source_key']).unique().execute();
    await db.schema.createIndex('ix_eqp_hire_period').on('eqp_hire_postings').columns(['tenant_id', 'legal_entity_id', 'period_start']).execute();
  },
  async down(db) {
    await db.schema.dropTable('eqp_hire_postings').ifExists().execute();
  },
};
