/* ADR-054 C-3: the ready-made incident procedures of PAX enter the global library once (procedure.<key> v1,
   "system-import", draft validity), through the same import as the checklists and forms. Kept if already there. */
import type { Kysely, Migration } from 'kysely';
import type { Database } from '../../../kernel/db';
import { GlobalLibraryService } from '../application/library.service';
import { LIBRARY_PROCEDURES_SEED } from '../../../library-seed';

export const platformLibraryProcedures: Migration = {
  async up(db: Kysely<any>) {
    await new GlobalLibraryService({ platform: () => db } as unknown as Database).importSeed(LIBRARY_PROCEDURES_SEED);
  },
  async down() {},
};
