/* Finance, step F-4b (ADR-068): payment requests (approved by someone other than the requester) and payment batches of
   one bank (exported as a bank file, then marked paid: one treasury payment per request, allocated to its invoices).
   Nothing here moves money. Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

export const financePayments: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'fin_payment_batches')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('number', 'integer', (c) => c.notNull())
      .addColumn('treasury_id', UUID, (c) => c.notNull())
      .addColumn('state', sql`enum('open','exported','paid')`, (c) => c.notNull())
      .addColumn('file_sha256', 'char(64)')
      .addColumn('exported_at', INSTANT)
      .addColumn('paid_on', 'date')
      .addUniqueConstraint('uq_fin_payment_batch', ['tenant_id', 'legal_entity_id', 'number'])).execute();
    await withStd(createTenantTable(db, 'fin_payment_requests')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('number', 'integer', (c) => c.notNull())
      .addColumn('party_code', 'varchar(20)', (c) => c.notNull())
      .addColumn('party_account', 'varchar(20)', (c) => c.notNull())
      .addColumn('amount', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('due_date', 'date', (c) => c.notNull())
      .addColumn('reason', 'varchar(500)', (c) => c.notNull())
      .addColumn('invoice_ids', 'json', (c) => c.notNull())
      .addColumn('state', sql`enum('submitted','approved','rejected','batched','paid')`, (c) => c.notNull())
      .addColumn('decided_by', UUID).addColumn('decided_at', INSTANT).addColumn('reject_reason', 'varchar(500)')
      .addColumn('batch_id', UUID)
      .addColumn('txn_id', UUID)
      .addUniqueConstraint('uq_fin_payment_request', ['tenant_id', 'legal_entity_id', 'number'])).execute();
    await db.schema.createIndex('ix_fin_payment_requests').on('fin_payment_requests').columns(['tenant_id', 'legal_entity_id', 'state']).execute();
  },
  async down(db) { await db.schema.dropTable('fin_payment_requests').execute(); await db.schema.dropTable('fin_payment_batches').execute(); },
};
