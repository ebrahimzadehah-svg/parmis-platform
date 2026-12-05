/* ADR-089 E-2b: a change proposed by another module (an engineering technical query whose answer has a cost or schedule
   impact) arrives as a trend carrying the reference of what proposed it, once: the same query never proposes twice. */
import { type Migration } from 'kysely';

export const projectControlsChangeSourceRef: Migration = {
  async up(db) {
    await db.schema.alterTable('pc_changes').addColumn('source_ref', 'varchar(80)').execute();
    await db.schema.createIndex('uq_pc_changes_source_ref').unique().on('pc_changes').columns(['tenant_id', 'project_id', 'source_ref']).execute();
  },
  async down(db) {
    await db.schema.dropIndex('uq_pc_changes_source_ref').on('pc_changes').execute();
    await db.schema.alterTable('pc_changes').dropColumn('source_ref').execute();
  },
};
