/* Equipment internal hire (ADR-095): French books get the contra pair under 6135 that the posting roles
   'equipment-hire-cost' (613510, Locations internes de matériel — chantiers) and 'equipment-hire-recovery' (613590,
   imputées aux chantiers) default to. Iranian books already have 511111 and 511112 from their starting chart. Additive and
   re-entrant: an account a book already has is left as it is. */
import { sql, type Migration } from 'kysely';

const FR_HIRE: [string, string][] = [['613510', 'Locations internes de matériel — chantiers'], ['613590', 'Locations internes de matériel — imputées aux chantiers']];

export const financeEquipmentHireAccounts: Migration = {
  async up(db) {
    for (const [code, name] of FR_HIRE) {
      await sql`INSERT INTO fin_accounts (tenant_id, id, legal_entity_id, code, name, nature, kind, active, created_at, updated_at, version)
        SELECT b.tenant_id, UNHEX(REPLACE(UUID(), '-', '')), b.legal_entity_id, ${code}, ${name}, 'debit', 'result', 1, CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1 FROM fin_books b
        WHERE b.standard = 'fr' AND NOT EXISTS (SELECT 1 FROM fin_accounts a WHERE a.tenant_id = b.tenant_id AND a.legal_entity_id = b.legal_entity_id AND a.code = ${code})`.execute(db);
    }
  },
  /* accounts are never removed by a rollback: a voucher may already use them */
  async down() {},
};
