/* Work fronts WF-4e (docs/research/rnd/WORK-FRONTS-WF4.md §11): the link from a tag to its object in the project's 3D
   model: the object's identifier per tag, and the project's viewer address with {ref} where the identifier goes.
   AUD-RD #24: the test attempts and the reinstatement items. AUD-RD #29: the heat-treatment procedures (revisions)
   and the cycles of a weld (each attempt kept, its temperature record reviewed). AUD-RD #26: the bolting procedures,
   the flange joints, their assembly cycles and the bolt readings. Additive: ten new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteModelLinks: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_model_links'))) await withStd(createTenantTable(db, 'site_model_links')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('tag_id', UUID, (c) => c.notNull())
      .addColumn('model_ref', 'varchar(120)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_model_link', ['tenant_id', 'project_id', 'tag_id'])).execute();
    if (!(await hasTable(db, 'site_model_settings'))) await withStd(createTenantTable(db, 'site_model_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('viewer_url', 'varchar(500)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_model_settings', ['tenant_id', 'project_id'])).execute();
    /* AUD-RD #24: each pressure-test attempt kept (a failed one is never overwritten), and the temporary items of a pack
       (blinds, removed valves, spools) to put back and verify before the pack is released for service */
    if (!(await hasTable(db, 'site_test_attempts'))) await withStd(createTenantTable(db, 'site_test_attempts')
      .addColumn('pack_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('bar', sql`decimal(8,2)`, (c) => c.notNull())
      .addColumn('minutes', 'integer', (c) => c.notNull())
      .addColumn('gauge_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('calib_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('passed', 'boolean', (c) => c.notNull())
      .addColumn('tested_on', 'date', (c) => c.notNull())
      .addColumn('tested_by', UUID, (c) => c.notNull())
      .addUniqueConstraint('uq_site_test_attempt', ['tenant_id', 'pack_id', 'seq'])).execute();
    if (!(await hasTable(db, 'site_test_pack_items'))) await withStd(createTenantTable(db, 'site_test_pack_items')
      .addColumn('pack_id', UUID, (c) => c.notNull())
      .addColumn('ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('kind', 'varchar(20)', (c) => c.notNull())
      .addColumn('note', 'varchar(300)')
      .addColumn('reinstated_by', UUID)
      .addColumn('reinstated_on', 'date')
      .addColumn('verified_by', UUID)
      .addColumn('verified_on', 'date')
      .addUniqueConstraint('uq_site_test_pack_item', ['tenant_id', 'pack_id', 'ref'])).execute();
    /* AUD-RD #29: the approved heat-treatment procedure (its numbers with their source; a change is a new revision, the
       old one kept for the cycles that used it), and each cycle of a weld with its record, review and second person */
    if (!(await hasTable(db, 'site_pwht_procedures'))) await withStd(createTenantTable(db, 'site_pwht_procedures')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull())
      .addColumn('low_c', sql`decimal(7,2)`, (c) => c.notNull())
      .addColumn('high_c', sql`decimal(7,2)`, (c) => c.notNull())
      .addColumn('hold_min', 'integer', (c) => c.notNull())
      .addColumn('max_gap_min', sql`decimal(7,2)`, (c) => c.notNull())
      .addColumn('uncertainty_c', sql`decimal(6,2)`, (c) => c.notNull())
      .addColumn('channels', 'json', (c) => c.notNull())
      .addColumn('source', 'varchar(200)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_pwht_proc', ['tenant_id', 'project_id', 'code', 'revision'])).execute();
    if (!(await hasTable(db, 'site_pwht_cycles'))) await withStd(createTenantTable(db, 'site_pwht_cycles')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('weld_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('procedure_id', UUID, (c) => c.notNull())
      .addColumn('method', 'varchar(12)', (c) => c.notNull())
      .addColumn('chart_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('unit', 'varchar(1)', (c) => c.notNull())
      .addColumn('raw_hash', 'varchar(64)')
      .addColumn('samples', 'json')
      .addColumn('result', 'json')
      .addColumn('verdict', 'varchar(14)', (c) => c.notNull())
      .addColumn('recorded_by', UUID, (c) => c.notNull())
      .addColumn('recorded_on', 'date', (c) => c.notNull())
      .addColumn('review', 'varchar(10)')
      .addColumn('reviewed_by', UUID)
      .addColumn('reviewed_on', 'date')
      .addColumn('note', 'varchar(300)')
      .addUniqueConstraint('uq_site_pwht_cycle', ['tenant_id', 'weld_id', 'seq'])
      .addUniqueConstraint('uq_site_pwht_hash', ['tenant_id', 'weld_id', 'raw_hash'])).execute();
    /* AUD-RD #26: the approved bolting procedure (quantity kind, unit, target and limits with their source; revisions),
       the flange joints (identity kept across openings), each assembly cycle (temporary or final) and its bolt readings
       (append-only: a correction is a new reading that supersedes) */
    if (!(await hasTable(db, 'site_bolting_procedures'))) await withStd(createTenantTable(db, 'site_bolting_procedures')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull())
      .addColumn('quantity', 'varchar(12)', (c) => c.notNull())
      .addColumn('unit', 'varchar(10)', (c) => c.notNull())
      .addColumn('target', sql`decimal(12,3)`, (c) => c.notNull())
      .addColumn('low', sql`decimal(12,3)`, (c) => c.notNull())
      .addColumn('high', sql`decimal(12,3)`, (c) => c.notNull())
      .addColumn('final_pass', 'integer', (c) => c.notNull())
      .addColumn('source', 'varchar(200)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_bolting_proc', ['tenant_id', 'project_id', 'code', 'revision'])).execute();
    if (!(await hasTable(db, 'site_flange_joints'))) await withStd(createTenantTable(db, 'site_flange_joints')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('joint_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('line', 'varchar(60)', (c) => c.notNull())
      .addColumn('drawing_ref', 'varchar(80)')
      .addColumn('size', sql`decimal(6,2)`, (c) => c.notNull())
      .addColumn('rating', 'varchar(20)', (c) => c.notNull())
      .addColumn('bolts', 'integer', (c) => c.notNull())
      .addUniqueConstraint('uq_site_flange_joint', ['tenant_id', 'project_id', 'joint_ref'])).execute();
    if (!(await hasTable(db, 'site_flange_cycles'))) await withStd(createTenantTable(db, 'site_flange_cycles')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('joint_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('config', 'varchar(10)', (c) => c.notNull())
      .addColumn('procedure_id', UUID, (c) => c.notNull())
      .addColumn('gasket_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('bolt_lot', 'varchar(80)', (c) => c.notNull())
      .addColumn('tool_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('calib_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('reason', 'varchar(200)')
      .addColumn('state', 'varchar(10)', (c) => c.notNull())
      .addColumn('started_by', UUID, (c) => c.notNull())
      .addColumn('started_on', 'date', (c) => c.notNull())
      .addColumn('submitted_by', UUID)
      .addColumn('submitted_on', 'date')
      .addColumn('reviewed_by', UUID)
      .addColumn('reviewed_on', 'date')
      .addColumn('note', 'varchar(300)')
      .addUniqueConstraint('uq_site_flange_cycle', ['tenant_id', 'joint_id', 'seq'])).execute();
    if (!(await hasTable(db, 'site_flange_readings'))) await withStd(createTenantTable(db, 'site_flange_readings')
      .addColumn('cycle_id', UUID, (c) => c.notNull())
      .addColumn('position', 'varchar(10)', (c) => c.notNull())
      .addColumn('pass', 'integer', (c) => c.notNull())
      .addColumn('quantity', 'varchar(12)', (c) => c.notNull())
      .addColumn('value', sql`decimal(12,3)`, (c) => c.notNull())
      .addColumn('correction_of', UUID)
      .addColumn('recorded_by', UUID, (c) => c.notNull())
      .addColumn('recorded_on', 'date', (c) => c.notNull())).execute();
  },
  async down(db) { for (const t of ['site_flange_readings', 'site_flange_cycles', 'site_flange_joints', 'site_bolting_procedures', 'site_pwht_cycles', 'site_pwht_procedures', 'site_test_pack_items', 'site_test_attempts', 'site_model_settings', 'site_model_links']) await db.schema.dropTable(t).ifExists().execute(); },
};
