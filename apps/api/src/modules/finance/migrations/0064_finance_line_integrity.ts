/* AUD-004: the database itself keeps every voucher line with its voucher, in the same company and the same legal entity.
   - fin_voucher_lines (tenant_id, voucher_id) → fin_vouchers (tenant_id, id): a line cannot point at a voucher that does
     not exist, nor at another company's voucher (the key carries the company), even when a repair or an administrative
     script bypasses the application;
   - fin_voucher_lines (tenant_id, voucher_id, legal_entity_id) → fin_vouchers (tenant_id, id, legal_entity_id): a line
     belongs to its voucher's legal entity.
   Deleting a voucher that still has lines is refused (RESTRICT): lines are removed first, as the service and the purge do.
   Before adding the keys the existing data is checked; any line that would break them stops the migration and nothing is
   changed or deleted (it is reported for a person to look at). Additive. */
import { sql, type Migration } from 'kysely';

export const financeLineIntegrity: Migration = {
  async up(db) {
    const orphans = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM fin_voucher_lines l LEFT JOIN fin_vouchers v ON v.tenant_id = l.tenant_id AND v.id = l.voucher_id WHERE v.id IS NULL`.execute(db);
    const crossed = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM fin_voucher_lines l JOIN fin_vouchers v ON v.tenant_id = l.tenant_id AND v.id = l.voucher_id WHERE v.legal_entity_id <> l.legal_entity_id`.execute(db);
    const o = Number(orphans.rows[0]?.n ?? 0); const c = Number(crossed.rows[0]?.n ?? 0);
    if (o || c) throw new Error(`fin_voucher_lines: ${o} line(s) without their voucher and ${c} line(s) of another legal entity than their voucher; nothing was changed. Review them before this migration (AUD-004).`);
    await db.schema.createIndex('uq_fin_vouchers_entity').on('fin_vouchers').columns(['tenant_id', 'id', 'legal_entity_id']).unique().execute();
    await db.schema.alterTable('fin_voucher_lines').addForeignKeyConstraint('fk_fin_lines_voucher', ['tenant_id', 'voucher_id'], 'fin_vouchers', ['tenant_id', 'id']).execute();
    await db.schema.alterTable('fin_voucher_lines').addForeignKeyConstraint('fk_fin_lines_voucher_entity', ['tenant_id', 'voucher_id', 'legal_entity_id'], 'fin_vouchers', ['tenant_id', 'id', 'legal_entity_id']).execute();
  },
  async down(db) {
    await db.schema.alterTable('fin_voucher_lines').dropConstraint('fk_fin_lines_voucher_entity').execute();
    await db.schema.alterTable('fin_voucher_lines').dropConstraint('fk_fin_lines_voucher').execute();
    await db.schema.dropIndex('uq_fin_vouchers_entity').on('fin_vouchers').execute();
  },
};
