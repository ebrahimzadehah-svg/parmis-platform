/* ADR-097: the Iranian payroll rules pack enters the global library once (legal.ir-payroll v1, "system-import",
   validity source-read), through the same import as the first checklists, forms and procedures. Kept if already there. */
import type { Kysely, Migration } from 'kysely';
import type { Database } from '../../../kernel/db';
import { GlobalLibraryService } from '../application/library.service';
import { LIBRARY_LEGAL_SEED } from '../../../library-legal-seed';

export const platformLibraryLegal: Migration = {
  async up(db: Kysely<any>) {
    await new GlobalLibraryService({ platform: () => db } as unknown as Database).importSeed(LIBRARY_LEGAL_SEED);
  },
  async down() {},
};
