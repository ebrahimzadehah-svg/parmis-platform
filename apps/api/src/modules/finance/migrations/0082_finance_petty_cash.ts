/* Finance, step F-4a (ADR-067): petty cash. A fund is a treasury account of kind "petty" with its custodian and ceiling;
   the custodian's expense claims, reviewed line by line by accounting (the accepted lines made one system voucher).
   Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

export const financePettyCash: Migration = {
  async up(db) {
    await sql`alter table fin_treasury_accounts modify kind enum('bank','cash','petty') not null`.execute(db);
    await db.schema.alterTable('fin_treasury_accounts').addColumn('custodian_user_id', UUID).execute();
    await db.schema.alterTable('fin_treasury_accounts').addColumn('ceiling', sql`decimal(24,4)`).execute();
    await withStd(createTenantTable(db, 'fin_petty_claims')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('fund_id', UUID, (c) => c.notNull())
      .addColumn('number', 'integer', (c) => c.notNull())
      .addColumn('state', sql`enum('draft','submitted','returned','approved')`, (c) => c.notNull())
      .addColumn('lines', 'json', (c) => c.notNull())
      .addColumn('total', sql`decimal(24,4)`, (c) => c.notNull())
      .addColumn('accepted', sql`decimal(24,4)`)
      .addColumn('note', 'varchar(500)')
      .addColumn('voucher_id', UUID)
      .addColumn('submitted_at', INSTANT)
      .addColumn('decided_by', UUID).addColumn('decided_at', INSTANT)
      .addUniqueConstraint('uq_fin_petty_claim', ['tenant_id', 'fund_id', 'number'])).execute();
  },
  async down(db) {
    await db.schema.dropTable('fin_petty_claims').execute();
    await db.schema.alterTable('fin_treasury_accounts').dropColumn('ceiling').execute();
    await db.schema.alterTable('fin_treasury_accounts').dropColumn('custodian_user_id').execute();
  },
};
