/* Work fronts WF-4a (docs/research/rnd/WORK-FRONTS-WF4.md §1-3, §8): piping. The classes of a project's lines (the
   processes of its welding procedure, the material group, the share examined and the test pressure: project data), its
   lines, its weld list (each weld a tag of a work measured by tag, with its size, material and state) kept as revisions,
   its welders and their qualifications, and which part of the work is the weld (its record needs a qualified welder).
   WF-4b adds the examinations. WF-4c the test packs. Additive: nine new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const dec = (p: number, s: number) => sql`decimal(${sql.raw(String(p))},${sql.raw(String(s))})`;

export const siteWelding: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_pipe_classes'))) await withStd(createTenantTable(db, 'site_pipe_classes')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(20)', (c) => c.notNull())
      .addColumn('processes', 'json', (c) => c.notNull())
      .addColumn('material', 'varchar(20)', (c) => c.notNull())
      .addColumn('ndt_bw', dec(5, 2))
      .addColumn('ndt_other', dec(5, 2))
      .addColumn('ndt_method', 'varchar(10)')
      .addColumn('test_bar', dec(8, 2))
      .addColumn('hold_min', 'integer')
      .addColumn('pwht_mm', dec(6, 2))
      .addColumn('source', 'varchar(200)')
      .addUniqueConstraint('uq_site_pipe_class', ['tenant_id', 'project_id', 'code'])).execute();
    if (!(await hasTable(db, 'site_pipe_lines'))) await withStd(createTenantTable(db, 'site_pipe_lines')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('line', 'varchar(60)', (c) => c.notNull())
      .addColumn('class_id', UUID, (c) => c.notNull())
      .addColumn('system_ref', 'varchar(60)')
      .addUniqueConstraint('uq_site_pipe_line', ['tenant_id', 'project_id', 'line'])).execute();
    if (!(await hasTable(db, 'site_weld_settings'))) await withStd(createTenantTable(db, 'site_weld_settings')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('weld_component_id', UUID)
      .addColumn('test_component_id', UUID)
      .addColumn('continuity_months', 'integer', (c) => c.notNull().defaultTo(6))
      .addColumn('ndt_extra', 'integer', (c) => c.notNull().defaultTo(2))
      .addColumn('ndt_escalate', 'boolean', (c) => c.notNull().defaultTo(true))
      .addColumn('repair_limit', sql`decimal(5,2)`, (c) => c.notNull().defaultTo(5))
      .addUniqueConstraint('uq_site_weld_settings', ['tenant_id', 'project_id', 'work_item_id'])).execute();
    if (!(await hasTable(db, 'site_weld_revisions'))) await withStd(createTenantTable(db, 'site_weld_revisions')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('revision', 'integer', (c) => c.notNull())
      .addColumn('doc_ref', 'varchar(120)')
      .addColumn('rows_count', 'integer', (c) => c.notNull())
      .addColumn('diff', 'json')
      .addColumn('warnings', 'json')
      .addUniqueConstraint('uq_site_weld_rev', ['tenant_id', 'project_id', 'work_item_id', 'revision'])).execute();
    if (!(await hasTable(db, 'site_welds'))) {
      await withStd(createTenantTable(db, 'site_welds')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('work_item_id', UUID, (c) => c.notNull())
        .addColumn('tag_id', UUID, (c) => c.notNull())
        .addColumn('tag', 'varchar(80)', (c) => c.notNull())
        .addColumn('line', 'varchar(60)', (c) => c.notNull())
        .addColumn('spool', 'varchar(60)')
        .addColumn('weld_type', 'varchar(4)', (c) => c.notNull())
        .addColumn('size', dec(6, 2), (c) => c.notNull())
        .addColumn('schedule', 'varchar(20)')
        .addColumn('material', 'varchar(20)', (c) => c.notNull())
        .addColumn('field', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('pwht', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('revision', 'integer', (c) => c.notNull())
        .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
        .addColumn('red', 'boolean', (c) => c.notNull().defaultTo(false))
        .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('planned'))
        .addColumn('welded_on', 'date')
        .addColumn('welders', 'json')
        .addColumn('recorded_by', UUID)
        .addColumn('repairs', 'integer', (c) => c.notNull().defaultTo(0))
        .addColumn('pwht_on', 'date')
        .addColumn('pwht_chart', 'varchar(80)')
        .addColumn('pwht_hold_c', 'integer')
        .addUniqueConstraint('uq_site_welds_tag', ['tenant_id', 'tag_id'])).execute();
      await db.schema.createIndex('ix_site_welds_work').on('site_welds').columns(['tenant_id', 'project_id', 'work_item_id']).execute();
    }
    if (!(await hasTable(db, 'site_welders'))) await withStd(createTenantTable(db, 'site_welders')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('stamp', 'varchar(20)', (c) => c.notNull())
      .addColumn('name', 'varchar(120)', (c) => c.notNull())
      .addColumn('active', 'boolean', (c) => c.notNull().defaultTo(true))
      .addUniqueConstraint('uq_site_welder_stamp', ['tenant_id', 'project_id', 'stamp'])).execute();
    if (!(await hasTable(db, 'site_welder_quals'))) await withStd(createTenantTable(db, 'site_welder_quals')
      .addColumn('welder_id', UUID, (c) => c.notNull())
      .addColumn('process', 'varchar(10)', (c) => c.notNull())
      .addColumn('material', 'varchar(20)', (c) => c.notNull())
      .addColumn('size_min', dec(6, 2), (c) => c.notNull())
      .addColumn('size_max', dec(6, 2), (c) => c.notNull())
      .addColumn('tested_on', 'date', (c) => c.notNull())
      .addColumn('cert_ref', 'varchar(80)')
      .addColumn('suspended', 'boolean', (c) => c.notNull().defaultTo(false))).execute();
    /* WF-4b: each weld chosen for examination (at random, as a tracer of a reject, or with the whole lot), a repair's
       re-examination, a substitution with its reason, and the result */
    if (!(await hasTable(db, 'site_ndt'))) {
      await withStd(createTenantTable(db, 'site_ndt')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('weld_id', UUID, (c) => c.notNull())
        .addColumn('tag', 'varchar(80)', (c) => c.notNull())
        .addColumn('lot', 'varchar(120)', (c) => c.notNull())
        .addColumn('reason', 'varchar(8)', (c) => c.notNull())
        .addColumn('for_tag', 'varchar(80)')
        .addColumn('method', 'varchar(10)')
        .addColumn('result', 'varchar(8)')
        .addColumn('report_ref', 'varchar(80)')
        .addColumn('tested_on', 'date')
        .addColumn('tested_by', UUID)
        .addColumn('replaced_from', 'varchar(80)')
        .addColumn('replace_reason', 'varchar(300)')).execute();
      await db.schema.createIndex('ix_site_ndt_lot').on('site_ndt').columns(['tenant_id', 'project_id', 'lot']).execute();
    }
    /* WF-4c: the pressure test packs: their lines, and the last test with its pressure, hold, gauge and result */
    if (!(await hasTable(db, 'site_test_packs'))) await withStd(createTenantTable(db, 'site_test_packs')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('work_item_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('lines', 'json', (c) => c.notNull())
      .addColumn('state', 'varchar(8)', (c) => c.notNull().defaultTo('open'))
      .addColumn('bar', dec(8, 2))
      .addColumn('minutes', 'integer')
      .addColumn('gauge_ref', 'varchar(80)')
      .addColumn('calib_ref', 'varchar(80)')
      .addColumn('tested_on', 'date')
      .addColumn('tested_by', UUID)
      .addUniqueConstraint('uq_site_test_pack', ['tenant_id', 'project_id', 'code'])).execute();
  },
  async down(db) { for (const t of ['site_test_packs', 'site_ndt', 'site_welder_quals', 'site_welders', 'site_welds', 'site_weld_revisions', 'site_weld_settings', 'site_pipe_lines', 'site_pipe_classes']) await db.schema.dropTable(t).ifExists().execute(); },
};
