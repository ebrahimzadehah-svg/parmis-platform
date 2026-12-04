/* Finance, step F-2a (ADR-064): treasury. Banks and cash boxes (each on a ledger account and a "bank" detail), the
   cheque accounts of each legal entity, receipts, payments and transfers, cheques and the history of their steps. Each
   event made one system voucher (fin_vouchers source finance/…/key, unique). Amounts DECIMAL(24,4). Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;

export const financeTreasury: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_treasury_accounts')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('kind', sql`enum('bank','cash')`, (c) => c.notNull())
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(200)', (c) => c.notNull())
      .addColumn('ledger_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('bank_name', 'varchar(120)')
      .addColumn('account_no', 'varchar(60)')
      .addColumn('iban', 'varchar(40)')
      .addColumn('currency', 'char(3)', (c) => c.notNull())
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_fin_treasury_code', ['tenant_id', 'legal_entity_id', 'code'])).execute();
    await withStd(createTenantTable(db, 'fin_treasury_settings')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('receivable_account', 'varchar(20)')
      .addColumn('in_collection_account', 'varchar(20)')
      .addColumn('payable_account', 'varchar(20)')
      .addUniqueConstraint('uq_fin_treasury_settings', ['tenant_id', 'legal_entity_id'])).execute();
    await withStd(createTenantTable(db, 'fin_treasury_txns')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('kind', sql`enum('receipt','payment','transfer')`, (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('treasury_id', UUID, (c) => c.notNull())
      /* the receiving bank or box of a transfer */
      .addColumn('to_treasury_id', UUID)
      .addColumn('counter_account', 'varchar(20)')
      .addColumn('counter_details', 'json')
      .addColumn('amount', amount, (c) => c.notNull())
      .addColumn('method', sql`enum('cash','transfer','card','other')`, (c) => c.notNull())
      .addColumn('reference', 'varchar(120)')
      .addColumn('description', 'varchar(500)')
      .addColumn('voucher_id', UUID, (c) => c.notNull())).execute();
    await db.schema.createIndex('ix_fin_treasury_txns').on('fin_treasury_txns').columns(['tenant_id', 'legal_entity_id', 'date']).execute();
    await withStd(createTenantTable(db, 'fin_cheques')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('direction', sql`enum('received','issued')`, (c) => c.notNull())
      .addColumn('number', 'varchar(40)', (c) => c.notNull())
      .addColumn('bank_name', 'varchar(120)')
      .addColumn('due_date', 'date', (c) => c.notNull())
      .addColumn('amount', amount, (c) => c.notNull())
      .addColumn('party_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('party_details', 'json')
      /* an issued cheque's bank (where it is drawn); a received one's last deposit bank */
      .addColumn('treasury_id', UUID)
      .addColumn('state', sql`enum('in-hand','in-collection','cleared','bounced','returned','endorsed','issued','cancelled')`, (c) => c.notNull())
      .addColumn('description', 'varchar(500)')
      .addUniqueConstraint('uq_fin_cheque', ['tenant_id', 'legal_entity_id', 'direction', 'bank_name', 'number'])).execute();
    await db.schema.createIndex('ix_fin_cheques_due').on('fin_cheques').columns(['tenant_id', 'legal_entity_id', 'state', 'due_date']).execute();
    await withStd(createTenantTable(db, 'fin_cheque_events')
      .addColumn('cheque_id', UUID, (c) => c.notNull())
      .addColumn('step', 'varchar(20)', (c) => c.notNull())
      .addColumn('from_state', 'varchar(20)')
      .addColumn('to_state', 'varchar(20)', (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('voucher_id', UUID, (c) => c.notNull())
      .addColumn('note', 'varchar(500)')).execute();
    await db.schema.createIndex('ix_fin_cheque_events').on('fin_cheque_events').columns(['tenant_id', 'cheque_id']).execute();
  },
  async down(db) {
    for (const t of ['fin_cheque_events', 'fin_cheques', 'fin_treasury_txns', 'fin_treasury_settings', 'fin_treasury_accounts']) await db.schema.dropTable(t).execute();
  },
};
