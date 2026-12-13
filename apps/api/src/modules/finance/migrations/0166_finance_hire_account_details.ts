/* Audit note on ADR-095 (equipment internal hire): the hire accounts require their first detail in existing books, as new
   books get them from the start: 511111 and 511112 in Iranian books, 613510 and 613590 in French ones. A cost line then
   names its project and a recovery line its machine, or the ledger refuses it (hand-keyed or from a module). Only the first
   level changes; a book whose account already requires it is left as it is. Re-entrant. */
import { sql, type Migration } from 'kysely';

const BY_STANDARD: [string, string[]][] = [['ir', ['511111', '511112']], ['fr', ['613510', '613590']]];

export const financeHireAccountDetails: Migration = {
  async up(db) {
    for (const [standard, codes] of BY_STANDARD) {
      await sql`UPDATE fin_accounts a INNER JOIN fin_books b ON b.tenant_id = a.tenant_id AND b.legal_entity_id = a.legal_entity_id
        SET a.details = JSON_SET(COALESCE(a.details, JSON_ARRAY('optional', 'optional', 'optional', 'optional')), '$[0]', 'required')
        WHERE b.standard = ${standard} AND a.code IN (${sql.join(codes)}) AND COALESCE(JSON_UNQUOTE(JSON_EXTRACT(a.details, '$[0]')), '') <> 'required'`.execute(db);
    }
  },
  /* the requirement stays: lines written since may rely on it */
  async down() {},
};
