/* Engineering DEF-131 recheck (internal audit, E2-02): a transmittal registered more than three days after it was sent,
   where the project deems approval given once the delay passes, carries a reason and the sending evidence and is signed
   by who registered it. Additive: one more value of the signature's object type. */
import { sql, type Migration } from 'kysely';

export const engineeringLateSend: Migration = {
  async up(db) {
    await sql`ALTER TABLE eng_signatures MODIFY object_type enum('revision-approval','client-answer','vendor-review','late-send') NOT NULL`.execute(db);
  },
  async down(db) {
    await sql`DELETE FROM eng_signatures WHERE object_type = 'late-send'`.execute(db);
    await sql`ALTER TABLE eng_signatures MODIFY object_type enum('revision-approval','client-answer','vendor-review') NOT NULL`.execute(db);
  },
};
