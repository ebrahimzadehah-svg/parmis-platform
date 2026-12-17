/* F-12 (ADR-098): the e-document gateway is a shared service of every company (DEF-024: every module of the build is in
   the catalogue), and Iran's dated tax rules enter the global library once (legal.ir.tax v1, category legal-rules beside the payroll pack, "system-import", validity
   "source read": republished official texts, not reviewed by a tax expert). Kept if already there. */
import type { Kysely, Migration } from 'kysely';
import type { Database } from '../../../kernel/db';
import { GlobalLibraryService } from '../application/library.service';
import { LIBRARY_LEGAL_TAX_SEED } from '../../../library-legal-seed';

export const platformTaxRules: Migration = {
  async up(db: Kysely<any>) {
    await db.insertInto('plat_modules').values({ key: 'edoc', kind: 'shared-service', availability: 'ga', sold: false }).onDuplicateKeyUpdate({ kind: 'shared-service', sold: false }).execute();
    await new GlobalLibraryService({ platform: () => db } as unknown as Database).importSeed(LIBRARY_LEGAL_TAX_SEED);
  },
  async down() {},
};
