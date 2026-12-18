/* AUD-RD #46 (docs/research/rnd/WORK-FRONTS-WF4.md §14): adhesive-bonded GRE/GRP joints. The adopted method revisions
   (series, kit code, mix-to-application window, cure band, holding time, largest gap, uncertainty, channels, source),
   the joints (identity kept) and every attempt with its kit, fitter, instants, cure record and review. Additive: three
   new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteBondedJoints: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_bond_methods'))) await withStd(createTenantTable(db, 'site_bond_methods')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull())
      .addColumn('series', 'varchar(60)', (c) => c.notNull())
      .addColumn('kit_code', 'varchar(60)', (c) => c.notNull())
      .addColumn('window_min', sql`decimal(7,2)`, (c) => c.notNull())
      .addColumn('low_c', sql`decimal(7,2)`, (c) => c.notNull())
      .addColumn('high_c', sql`decimal(7,2)`, (c) => c.notNull())
      .addColumn('hold_min', 'integer', (c) => c.notNull())
      .addColumn('max_gap_min', sql`decimal(7,2)`, (c) => c.notNull())
      .addColumn('uncertainty_c', sql`decimal(6,2)`, (c) => c.notNull())
      .addColumn('channels', 'json', (c) => c.notNull())
      .addColumn('source', 'varchar(200)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_bond_method', ['tenant_id', 'project_id', 'code', 'revision'])).execute();
    if (!(await hasTable(db, 'site_bond_joints'))) await withStd(createTenantTable(db, 'site_bond_joints')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('joint_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('line', 'varchar(60)', (c) => c.notNull())
      .addColumn('drawing_ref', 'varchar(80)')
      .addColumn('size', sql`decimal(6,2)`, (c) => c.notNull())
      .addColumn('series', 'varchar(60)', (c) => c.notNull())
      .addUniqueConstraint('uq_site_bond_joint', ['tenant_id', 'project_id', 'joint_ref'])).execute();
    if (!(await hasTable(db, 'site_bond_attempts'))) await withStd(createTenantTable(db, 'site_bond_attempts')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('joint_id', UUID, (c) => c.notNull())
      .addColumn('seq', 'integer', (c) => c.notNull())
      .addColumn('method_id', UUID, (c) => c.notNull())
      .addColumn('kit_lot', 'varchar(80)', (c) => c.notNull())
      .addColumn('kit_series', 'varchar(60)', (c) => c.notNull())
      .addColumn('kit_code', 'varchar(60)', (c) => c.notNull())
      .addColumn('kit_expires', 'date')
      .addColumn('fitter_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('qual_ref', 'varchar(80)', (c) => c.notNull())
      .addColumn('mixed_at', 'varchar(40)', (c) => c.notNull())
      .addColumn('applied_at', 'varchar(40)', (c) => c.notNull())
      .addColumn('mix_window', 'json', (c) => c.notNull())
      .addColumn('env', 'json')
      .addColumn('cure_hash', 'varchar(64)')
      .addColumn('cure_samples', 'json')
      .addColumn('cure_result', 'json')
      .addColumn('issues', 'json', (c) => c.notNull())
      .addColumn('state', 'varchar(10)', (c) => c.notNull())
      .addColumn('recorded_by', UUID, (c) => c.notNull())
      .addColumn('recorded_on', 'date', (c) => c.notNull())
      .addColumn('reviewed_by', UUID)
      .addColumn('reviewed_on', 'date')
      .addColumn('note', 'varchar(300)')
      .addUniqueConstraint('uq_site_bond_attempt', ['tenant_id', 'joint_id', 'seq'])
      .addUniqueConstraint('uq_site_bond_hash', ['tenant_id', 'joint_id', 'cure_hash'])).execute();
  },
  async down(db) { for (const t of ['site_bond_attempts', 'site_bond_joints', 'site_bond_methods']) await db.schema.dropTable(t).ifExists().execute(); },
};
