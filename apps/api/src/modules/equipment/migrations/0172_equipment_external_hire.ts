/* E-09, external hire through procurement (decided with the main session): a hired machine's term (linked to its
   service purchase order line: the unit, the minimum, who brings fuel and the operator, when an idle machine is told),
   and the service receipts it gave that line from verified hours, per period, so the next receipt gives only the
   difference. Equipment never posts: the invoice is matched in procurement. Additive: two new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const equipmentExternalHire: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'eqp_external_terms'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'eqp_external_terms')
        .addColumn('machine_id', UUID, (c) => c.notNull())
        .addColumn('order_id', UUID, (c) => c.notNull())
        .addColumn('order_line_id', UUID, (c) => c.notNull())
        .addColumn('unit', 'varchar(6)', (c) => c.notNull())
        .addColumn('minimum_units', 'integer')
        .addColumn('idle_pct', sql`decimal(6,2)`, (c) => c.notNull().defaultTo(0))
        .addColumn('fuel_by', 'varchar(10)', (c) => c.notNull())
        .addColumn('operator_by', 'varchar(10)', (c) => c.notNull())
        .addColumn('idle_days', 'integer', (c) => c.notNull().defaultTo(3))
        .addColumn('state', 'varchar(10)', (c) => c.notNull())), 'machine_id', 'eqp_machines').execute();
      await db.schema.createIndex('ix_eqp_ext_machine').on('eqp_external_terms').columns(['tenant_id', 'machine_id', 'state']).execute();
    }
    if (!(await hasTable(db, 'eqp_external_receipts'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'eqp_external_receipts')
        .addColumn('term_id', UUID, (c) => c.notNull())
        .addColumn('period_start', 'date', (c) => c.notNull())
        .addColumn('period_end', 'date', (c) => c.notNull())
        .addColumn('seq', 'integer', (c) => c.notNull())
        /* the units this receipt gave the order line (signed: a correction may take back) and their amount */
        .addColumn('units', sql`decimal(24,4)`, (c) => c.notNull())
        .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())), 'term_id', 'eqp_external_terms').execute();
      await db.schema.createIndex('ux_eqp_ext_receipt').on('eqp_external_receipts').columns(['tenant_id', 'term_id', 'period_start', 'seq']).unique().execute();
    }
  },
  async down(db) {
    await db.schema.dropTable('eqp_external_receipts').ifExists().execute();
    await db.schema.dropTable('eqp_external_terms').ifExists().execute();
  },
};
