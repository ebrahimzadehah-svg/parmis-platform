/* F-11a (ADR-090, AUD-009 §5.2): the posting rules of requestPosting. Another module asks finance for a voucher by role
   (contract-revenue, retention-receivable…); a company may set the account of a role here (narrowed by direction, contract kind, item group or currency), otherwise the default of its
   standard applies (@pax/domain DEFAULT_ROLE_ACCOUNTS). Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Parameters<Migration['up']>[0], t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const financePostingRoles: Migration = {
  async up(db) {
    if (await hasTable(db, 'fin_posting_roles')) return;
    await withStd(createTenantTable(db, 'fin_posting_roles')
      .addColumn('legal_entity_id', UUID, (c) => c.notNull())
      .addColumn('role', 'varchar(40)', (c) => c.notNull())
      .addColumn('account', 'varchar(20)', (c) => c.notNull())
      /* qualifiers (internal audit X-04): null matches anything; the most specific rule wins */
      .addColumn('direction', 'varchar(20)')
      .addColumn('contract_kind', 'varchar(20)')
      .addColumn('item_group', 'varchar(40)')
      .addColumn('currency', 'char(3)')).execute();
    await db.schema.createIndex('ix_fin_posting_role').on('fin_posting_roles').columns(['tenant_id', 'legal_entity_id', 'role']).execute();
  },
  async down(db) { if (await hasTable(db, 'fin_posting_roles')) await db.schema.dropTable('fin_posting_roles').execute(); },
};
