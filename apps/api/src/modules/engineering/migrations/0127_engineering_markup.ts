/* Engineering E-2i (ADR-089; docs/modules/ENGINEERING_DESIGN.md section 17): markup on the sheet. A comment may carry its
   place on the revision's drawing: the file, the page, and the box as fractions of the sheet ({fileId, page, x, y, w, h};
   @pax/domain engineering-markup). Additive: one nullable column; comments written before keep no place. */
import type { Migration } from 'kysely';

export const engineeringMarkup: Migration = {
  async up(db) {
    await db.schema.alterTable('eng_comments').addColumn('mark', 'json').execute();
  },
  async down(db) {
    await db.schema.alterTable('eng_comments').dropColumn('mark').execute();
  },
};
