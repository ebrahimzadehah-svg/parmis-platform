/* Milestones and contract scope on activities (PHASE6_PLAN 6.1 step PC-5; legacy msed.js, sc.js): the responsible party
   (employer, contractor, consultant, other), the contract section (G/E/P/C, inherited from the parent when empty) and
   the evidence of completion (minutes, letter or archive number, and a link; files come with the documents module). */
import { sql, type Migration } from 'kysely';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const projectControlsMilestones: Migration = {
  async up(db) {
    await db.schema.alterTable('pc_activities')
      .addColumn('responsible', enumOf('employer', 'contractor', 'consultant', 'other'))
      .addColumn('phase', enumOf('G', 'E', 'P', 'C'))
      .addColumn('evidence_ref', 'varchar(120)')
      .addColumn('evidence_url', 'varchar(500)')
      .execute();
  },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
