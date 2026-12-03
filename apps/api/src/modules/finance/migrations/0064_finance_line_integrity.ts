/* AUD-004: the database itself keeps every voucher line with its voucher, in the same company and the same legal entity.
   - fin_voucher_lines (tenant_id, voucher_id) → fin_vouchers (tenant_id, id): a line cannot point at a voucher that does
     not exist, nor at another company's voucher (the key carries the company), even when a repair or an administrative
     script bypasses the application;
   - fin_voucher_lines (tenant_id, voucher_id, legal_entity_id) → fin_vouchers (tenant_id, id, legal_entity_id): a line
     belongs to its voucher's legal entity.
   Deleting a voucher that still has lines is refused (RESTRICT): lines are removed first, as the service and the purge do.
   Before adding the keys the existing data is checked; any line that would break them stops the migration and nothing is
   changed or deleted (it is reported for a person to look at).
   Recoverable (AUD-004 follow-up): MariaDB commits each DDL statement on its own, so a run stopped half-way may leave the
   index or the first key in place. Each object is created only when it is not there yet, so running it again finishes
   the work and never fails on what an interrupted run already made. Additive. */
import { sql, type Kysely, type Migration } from 'kysely';

export interface LineIntegrityTables { vouchers: string; lines: string; names: { index: string; voucherKey: string; entityKey: string } }
export const FIN_LINE_TABLES: LineIntegrityTables = { vouchers: 'fin_vouchers', lines: 'fin_voucher_lines', names: { index: 'uq_fin_vouchers_entity', voucherKey: 'fk_fin_lines_voucher', entityKey: 'fk_fin_lines_voucher_entity' } };

const has = async (db: Kysely<any>, q: ReturnType<typeof sql<{ n: number }>>) => Number((await q.execute(db)).rows[0]?.n ?? 0) > 0;
const hasIndex = (db: Kysely<any>, table: string, name: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${table} AND INDEX_NAME = ${name}`);
const hasKey = (db: Kysely<any>, table: string, name: string) => has(db, sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLE_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = DATABASE() AND TABLE_NAME = ${table} AND CONSTRAINT_NAME = ${name} AND CONSTRAINT_TYPE = 'FOREIGN KEY'`);

/* the integrity of the lines, on the given tables (the real ones, or disposable copies in the selftest) */
export async function ensureLineIntegrity(db: Kysely<any>, t: LineIntegrityTables = FIN_LINE_TABLES): Promise<{ created: string[] }> {
  const orphans = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM ${sql.table(t.lines)} l LEFT JOIN ${sql.table(t.vouchers)} v ON v.tenant_id = l.tenant_id AND v.id = l.voucher_id WHERE v.id IS NULL`.execute(db);
  const crossed = await sql<{ n: number }>`SELECT COUNT(*) AS n FROM ${sql.table(t.lines)} l JOIN ${sql.table(t.vouchers)} v ON v.tenant_id = l.tenant_id AND v.id = l.voucher_id WHERE v.legal_entity_id <> l.legal_entity_id`.execute(db);
  const o = Number(orphans.rows[0]?.n ?? 0); const c = Number(crossed.rows[0]?.n ?? 0);
  if (o || c) throw new Error(`${t.lines}: ${o} line(s) without their voucher and ${c} line(s) of another legal entity than their voucher; nothing was changed. Review them before this migration (AUD-004).`);
  const created: string[] = [];
  if (!(await hasIndex(db, t.vouchers, t.names.index))) { await db.schema.createIndex(t.names.index).on(t.vouchers).columns(['tenant_id', 'id', 'legal_entity_id']).unique().execute(); created.push(t.names.index); }
  if (!(await hasKey(db, t.lines, t.names.voucherKey))) { await db.schema.alterTable(t.lines).addForeignKeyConstraint(t.names.voucherKey, ['tenant_id', 'voucher_id'], t.vouchers, ['tenant_id', 'id']).execute(); created.push(t.names.voucherKey); }
  if (!(await hasKey(db, t.lines, t.names.entityKey))) { await db.schema.alterTable(t.lines).addForeignKeyConstraint(t.names.entityKey, ['tenant_id', 'voucher_id', 'legal_entity_id'], t.vouchers, ['tenant_id', 'id', 'legal_entity_id']).execute(); created.push(t.names.entityKey); }
  return { created };
}

export const financeLineIntegrity: Migration = {
  async up(db) { await ensureLineIntegrity(db); },
  async down(db) {
    const t = FIN_LINE_TABLES;
    if (await hasKey(db, t.lines, t.names.entityKey)) await sql`ALTER TABLE ${sql.table(t.lines)} DROP FOREIGN KEY ${sql.ref(t.names.entityKey)}`.execute(db);
    if (await hasKey(db, t.lines, t.names.voucherKey)) await sql`ALTER TABLE ${sql.table(t.lines)} DROP FOREIGN KEY ${sql.ref(t.names.voucherKey)}`.execute(db);
    if (await hasIndex(db, t.vouchers, t.names.index)) await db.schema.dropIndex(t.names.index).on(t.vouchers).execute();
  },
};
