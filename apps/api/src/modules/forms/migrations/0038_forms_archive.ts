/* F-3 (docs/modules/forms.md 4; legacy fmArcSec): the signed copy and the archive number of a form. The scans themselves
   are files of the documents service, linked as signed_copy. Additive. */
import type { Migration } from 'kysely';

export const formsArchive: Migration = {
  async up(db) {
    await db.schema.alterTable('frm_submissions').addColumn('archive_no', 'varchar(60)').execute();
    await db.schema.alterTable('frm_submissions').addColumn('archive_date', 'date').execute();
  },
  async down() {},
};
