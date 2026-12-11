/* F-11a (ADR-090): contracts with the client and with subcontractors, their items (BOQ), revisions (amendments,
   addenda, work orders) that move the ceiling once approved, the deduction rules, and the progress certificates with
   their lines to date and the engine's result frozen at approval. Money numbers of the books stay in finance; a
   certificate keeps only the voucher id finance gave it. Additive; re-entrant. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;
const qty = sql`decimal(24,6)`;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const contractsCore: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'con_contracts'))) {
      await withStd(createTenantTable(db, 'con_contracts')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('project_id', UUID)
        .addColumn('direction', 'varchar(12)', (c) => c.notNull())
        .addColumn('kind', 'varchar(12)', (c) => c.notNull())
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('title', 'varchar(300)', (c) => c.notNull())
        .addColumn('party_code', 'varchar(40)', (c) => c.notNull())
        .addColumn('party_name', 'varchar(200)')
        .addColumn('currency', 'char(3)', (c) => c.notNull())
        .addColumn('initial_amount', amount, (c) => c.notNull())
        .addColumn('starts_on', 'date')
        .addColumn('ends_on', 'date')
        .addColumn('allowance_pct', sql`decimal(7,3)`, (c) => c.notNull().defaultTo(0))
        .addColumn('state', 'varchar(12)', (c) => c.notNull())
        .addColumn('signed_on', 'date')
        .addColumn('note', 'text')
        .addUniqueConstraint('uq_con_contract_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();
      await db.schema.createIndex('ix_con_contract_project').on('con_contracts').columns(['tenant_id', 'project_id']).execute();
    }
    if (!(await hasTable(db, 'con_items'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'con_items')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(40)', (c) => c.notNull())
        .addColumn('description', 'varchar(500)', (c) => c.notNull())
        .addColumn('unit', 'varchar(20)', (c) => c.notNull())
        .addColumn('quantity', qty, (c) => c.notNull())
        .addColumn('unit_price', amount, (c) => c.notNull())
        .addColumn('lump_sum', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('revision_id', UUID)
        .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))
        .addUniqueConstraint('uq_con_item_code', ['tenant_id', 'contract_id', 'code'])), 'contract_id', 'con_contracts').execute();
    }
    if (!(await hasTable(db, 'con_revisions'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'con_revisions')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('number', 'integer', (c) => c.notNull())
        .addColumn('kind', 'varchar(16)', (c) => c.notNull())
        .addColumn('amount_change', amount, (c) => c.notNull())
        .addColumn('days_change', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('items', 'json')
        .addColumn('reason', 'varchar(1000)', (c) => c.notNull())
        .addColumn('state', 'varchar(12)', (c) => c.notNull())
        .addColumn('decided_by', UUID)
        .addColumn('decided_at', INSTANT)
        .addColumn('decision_note', 'varchar(1000)')
        .addUniqueConstraint('uq_con_revision_number', ['tenant_id', 'contract_id', 'number'])), 'contract_id', 'con_contracts').execute();
    }
    if (!(await hasTable(db, 'con_rules'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'con_rules')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('code', 'varchar(20)', (c) => c.notNull())
        .addColumn('kind', 'varchar(12)', (c) => c.notNull())
        .addColumn('rate_pct', sql`decimal(9,4)`, (c) => c.notNull())
        .addColumn('cap', amount)
        .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))
        .addUniqueConstraint('uq_con_rule_code', ['tenant_id', 'contract_id', 'code'])), 'contract_id', 'con_contracts').execute();
    }
    if (!(await hasTable(db, 'con_certificates'))) {
      await tenantForeignKey(withStd(createTenantTable(db, 'con_certificates')
        .addColumn('contract_id', UUID, (c) => c.notNull())
        .addColumn('number', 'integer', (c) => c.notNull())
        .addColumn('period_end', 'date', (c) => c.notNull())
        .addColumn('state', 'varchar(12)', (c) => c.notNull())
        .addColumn('lines', 'json', (c) => c.notNull())
        .addColumn('claim_ref', 'varchar(100)')
        .addColumn('result', 'json')
        .addColumn('gross_to_date', amount)
        .addColumn('net', amount)
        .addColumn('prepared_by', UUID)
        .addColumn('submitted_at', INSTANT)
        .addColumn('decided_by', UUID)
        .addColumn('decided_at', INSTANT)
        .addColumn('decision_note', 'varchar(1000)')
        .addColumn('voucher_id', UUID)
        .addUniqueConstraint('uq_con_certificate_number', ['tenant_id', 'contract_id', 'number'])), 'contract_id', 'con_contracts').execute();
    }
  },
  async down(db) {
    for (const t of ['con_certificates', 'con_rules', 'con_revisions', 'con_items', 'con_contracts']) if (await hasTable(db, t)) await db.schema.dropTable(t).execute();
  },
};
