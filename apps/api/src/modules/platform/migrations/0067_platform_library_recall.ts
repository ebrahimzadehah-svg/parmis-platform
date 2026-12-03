/* AUD-LIB-004: an urgent recall of a published library version, apart from retiring it. A recalled version is never
   offered or adopted again; the companies that adopted it are told, with the reason; what they already made with it
   stays as it is, for a person to review. Additive and repeatable (each change only when not there yet). */
import { sql, type Kysely, type Migration } from 'kysely';

const column = async (db: Kysely<any>, name: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'plat_lib_versions' AND COLUMN_NAME = ${name}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const platformLibraryRecall: Migration = {
  async up(db) {
    await sql`ALTER TABLE plat_lib_versions MODIFY COLUMN state ENUM('draft','in-review','reviewed','published','superseded','retired','recalled') NOT NULL`.execute(db);
    if (!(await column(db, 'recall_reason'))) await sql`ALTER TABLE plat_lib_versions ADD COLUMN recall_reason VARCHAR(1000) NULL`.execute(db);
    if (!(await column(db, 'recalled_at'))) await sql`ALTER TABLE plat_lib_versions ADD COLUMN recalled_at DATETIME(3) NULL`.execute(db);
    if (!(await column(db, 'recalled_by'))) await sql`ALTER TABLE plat_lib_versions ADD COLUMN recalled_by BINARY(16) NULL`.execute(db);
  },
  async down() {},
};
