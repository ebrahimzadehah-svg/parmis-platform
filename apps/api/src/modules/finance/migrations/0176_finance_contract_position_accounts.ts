/* F-11b (PROGRESS-TO-PAYMENT.md §4.4): the accounts of the posting roles 'contract-asset' (work done not billed yet) and
   'contract-liability' (billed ahead of the work), for books opened before them: Iranian 111208 and 211203, French 418100
   (factures à établir) and 487000 (produits constatés d'avance, under 487). Additive and re-entrant: an account a book
   already has is left as it is. */
import { sql, type Migration } from 'kysely';

const BY_STANDARD: [string, [string, string, 'debit' | 'credit' | 'either'][]][] = [
  ['ir', [['111208', 'کار انجام‌شده‌ی صورت‌وضعیت‌نشده (دارایی قرارداد)', 'debit'], ['211203', 'صورت‌وضعیت مازاد بر کار انجام‌شده (بدهی قرارداد)', 'credit']]],
  ['fr', [['418100', 'Clients - factures à établir', 'either'], ['487', 'Produits constatés d’avance', 'either'], ['487000', 'Produits constatés d’avance', 'either']]],
];

export const financeContractPositionAccounts: Migration = {
  async up(db) {
    for (const [standard, accounts] of BY_STANDARD) {
      for (const [code, name, nature] of accounts) {
        await sql`INSERT INTO fin_accounts (tenant_id, id, legal_entity_id, code, name, nature, kind, active, created_at, updated_at, version)
          SELECT b.tenant_id, UNHEX(REPLACE(UUID(), '-', '')), b.legal_entity_id, ${code}, ${name}, ${nature}, 'balance', 1, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1 FROM fin_books b
          WHERE b.standard = ${standard} AND NOT EXISTS (SELECT 1 FROM fin_accounts a WHERE a.tenant_id = b.tenant_id AND a.legal_entity_id = b.legal_entity_id AND a.code = ${code})`.execute(db);
      }
    }
  },
  /* accounts are never removed by a rollback: a voucher may already use them */
  async down() {},
};
