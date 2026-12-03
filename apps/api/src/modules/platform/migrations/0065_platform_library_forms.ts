/* ADR-054 C-2: the ready-made forms of PAX enter the global library once, as version 1 of form.<key>, labelled
   "system-import" and with draft validity, through the same import as the first checklists (content contract, form
   builder rules, content hash). An item already there is kept as it is: later versions go through the owner console
   and its three people. Repeatable; down leaves the content (companies may have adopted it). */
import type { Kysely, Migration } from 'kysely';
import type { Database } from '../../../kernel/db';
import { GlobalLibraryService } from '../application/library.service';
import { LIBRARY_FORMS_SEED } from '../../../library-seed';

export const platformLibraryForms: Migration = {
  async up(db: Kysely<any>) {
    await new GlobalLibraryService({ platform: () => db } as unknown as Database).importSeed(LIBRARY_FORMS_SEED);
  },
  async down() {},
};
