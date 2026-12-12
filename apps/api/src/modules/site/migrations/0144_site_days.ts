/* Site S-3b (ADR-091): the site day made of contributions. A day per project, date and shift; every daily report becomes
   a contribution of its day (kind 'unit' for the existing unit reports, other kinds later); the project's mode says
   whether progress, attendance and machine hours come from each approved unit report (today's behaviour, kept for the
   existing projects) or from the approved day. Additive, re-entrant; no row moves. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, withStd } from '@pax/db';

const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const siteDays: Migration = {
  async up(db) {
    if (!(await hasTable(db, 'site_days'))) {
      await withStd(createTenantTable(db, 'site_days')
        .addColumn('project_id', UUID, (c) => c.notNull())
        .addColumn('day_date', 'date', (c) => c.notNull())
        .addColumn('shift', 'varchar(12)', (c) => c.notNull().defaultTo('day'))
        .addColumn('state', 'varchar(12)', (c) => c.notNull().defaultTo('open'))
        .addColumn('approved_by', UUID)
        .addColumn('approved_at', INSTANT)
        .addColumn('note', 'varchar(2000)')
        .addUniqueConstraint('uq_site_day', ['tenant_id', 'project_id', 'day_date', 'shift'])).execute();
    }
    if (!(await hasColumn(db, 'site_daily_reports', 'day_id'))) await db.schema.alterTable('site_daily_reports').addColumn('day_id', UUID).execute();
    if (!(await hasColumn(db, 'site_daily_reports', 'kind'))) await db.schema.alterTable('site_daily_reports').addColumn('kind', 'varchar(12)', (c) => c.notNull().defaultTo('unit')).execute();
    if (!(await hasTable(db, 'site_project_settings'))) {
      await withStd(createTenantTable(db, 'site_project_settings')
        .addColumn('project_id', UUID, (c) => c.notNull())
        /* 'unit': each approved unit report feeds progress (S-1/S-2); 'day': only the approved site day does (ADR-091) */
        .addColumn('day_mode', 'varchar(8)', (c) => c.notNull())
        .addUniqueConstraint('uq_site_project_settings', ['tenant_id', 'project_id'])).execute();
    }
    /* the projects that already report keep today's behaviour until someone changes it (audit SD-07: re-entrant, only the
       projects without a setting) */
    await sql`INSERT INTO site_project_settings (tenant_id, id, project_id, day_mode, created_at, updated_at, version)
      SELECT u.tenant_id, UNHEX(REPLACE(UUID(), '-', '')), u.project_id, 'unit', CURRENT_TIMESTAMP(3), CURRENT_TIMESTAMP(3), 1
      FROM (SELECT DISTINCT tenant_id, project_id FROM site_report_units) u
      WHERE NOT EXISTS (SELECT 1 FROM site_project_settings s WHERE s.tenant_id = u.tenant_id AND s.project_id = u.project_id)`.execute(db);
  },
  async down(db) {
    if (await hasTable(db, 'site_project_settings')) await db.schema.dropTable('site_project_settings').execute();
    for (const c of ['kind', 'day_id']) if (await hasColumn(db, 'site_daily_reports', c)) await db.schema.alterTable('site_daily_reports').dropColumn(c).execute();
    if (await hasTable(db, 'site_days')) await db.schema.dropTable('site_days').execute();
  },
};
