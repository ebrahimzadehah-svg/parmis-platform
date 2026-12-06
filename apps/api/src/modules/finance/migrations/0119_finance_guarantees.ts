/* F-9b (TR-23, TR-24): guarantees given and received (bank guarantees, guarantee cheques, promissory notes), kept apart
   from cash cheques, with their steps (issue, extend, reduce, release, forfeit). Additive: two new tables. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const amount = sql`decimal(24,4)`;

export const financeGuarantees: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_guarantees')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('direction', sql`enum('given','received')`, (c) => c.notNull())
      .addColumn('kind', sql`enum('bank-guarantee','cheque','promissory-note')`, (c) => c.notNull())
      .addColumn('purpose', sql`enum('bid','performance','advance','retention','orders','customs','facility','employee','other')`, (c) => c.notNull())
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('issuer', 'varchar(200)')
      .addColumn('treasury_id', UUID)
      .addColumn('party_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('party_details', 'json')
      .addColumn('project_id', UUID)
      .addColumn('amount', amount, (c) => c.notNull())
      .addColumn('current_amount', amount, (c) => c.notNull())
      .addColumn('collateral', amount, (c) => c.notNull().defaultTo(0))
      .addColumn('collateral_account', 'varchar(20)')
      .addColumn('memo_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('contra_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('issued_on', 'date', (c) => c.notNull())
      .addColumn('expires_on', 'date')
      .addColumn('state', sql`enum('active','released','forfeited')`, (c) => c.notNull())
      .addColumn('description', 'varchar(500)')
      .addUniqueConstraint('uq_fin_guarantee_number', ['tenant_id', 'legal_entity_id', 'direction', 'kind', 'number'])).execute();
    await db.schema.createIndex('ix_fin_guarantees_expiry').on('fin_guarantees').columns(['tenant_id', 'legal_entity_id', 'state', 'expires_on']).execute();
    await withStd(createTenantTable(db, 'fin_guarantee_events')
      .addColumn('guarantee_id', UUID, (c) => c.notNull())
      .addColumn('step', 'varchar(20)', (c) => c.notNull())
      .addColumn('date', 'date', (c) => c.notNull())
      .addColumn('amount', amount)
      .addColumn('expires_on', 'date')
      .addColumn('voucher_id', UUID)
      .addColumn('note', 'varchar(500)')).execute();
  },
  async down(db) { await db.schema.dropTable('fin_guarantee_events').execute(); await db.schema.dropTable('fin_guarantees').execute(); },
};
