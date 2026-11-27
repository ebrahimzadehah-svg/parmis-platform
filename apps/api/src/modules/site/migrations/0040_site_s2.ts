/* Site S-2 (docs/modules/site.md 6): the project's materials (what each work consumes is kept on the work), addenda to
   sent reports, the stoppage log, and the client's certificate of each report with the follow-up of disagreements.
   Additive. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const siteS2: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'site_materials')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('code', 'varchar(40)', (c) => c.notNull())
      .addColumn('name', 'varchar(300)', (c) => c.notNull())
      .addColumn('measure_unit', 'varchar(20)', (c) => c.notNull())
      .addColumn('required', sql`decimal(20,4)`)
      .addColumn('group_name', 'varchar(120)')
      .addUniqueConstraint('uq_site_materials_code', ['tenant_id', 'project_id', 'code'])).execute();
    await db.schema.alterTable('site_work_items').addColumn('materials', 'json').execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'site_report_addenda')
      .addColumn('report_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('author_user_id', UUID, (c) => c.notNull())
      .addColumn('note', 'varchar(4000)', (c) => c.notNull())), 'report_id', 'site_daily_reports').execute();

    await withStd(createTenantTable(db, 'site_stoppages')
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('legal_entity_id', UUID)
      .addColumn('org_unit_id', UUID)
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('cause', enumOf('client', 'consultant', 'supplier', 'permits', 'force-majeure', 'contractor', 'other'), (c) => c.notNull())
      .addColumn('title', 'varchar(300)', (c) => c.notNull())
      .addColumn('description', 'varchar(4000)')
      .addColumn('responsible', 'varchar(200)')
      .addColumn('activity_ids', 'json')
      .addColumn('started_on', 'date', (c) => c.notNull())
      .addColumn('ended_on', 'date')
      .addColumn('status', enumOf('open', 'resolved', 'confirmed', 'void'), (c) => c.notNull())
      .addColumn('resolve_note', 'varchar(1000)')
      .addColumn('confirmed_by', UUID)
      .addColumn('confirmed_at', INSTANT)
      .addColumn('void_reason', 'varchar(1000)')).execute();
    await db.schema.createIndex('ix_site_stoppages_project').on('site_stoppages').columns(['tenant_id', 'project_id', 'started_on']).execute();

    await tenantForeignKey(withStd(createTenantTable(db, 'site_certificates')
      .addColumn('report_id', UUID, (c) => c.notNull())
      .addColumn('project_id', UUID, (c) => c.notNull())
      .addColumn('status', enumOf('sent', 'ok', 'okm', 'rej'), (c) => c.notNull())
      .addColumn('sent_on', 'date')
      .addColumn('answered_on', 'date')
      .addColumn('ref', 'varchar(120)')
      .addColumn('note', 'varchar(2000)')
      /* the client's changes, our decision on each and its follow-up (the discrepancy register is read from here) */
      .addColumn('changes', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_site_certificates_report', ['tenant_id', 'report_id'])), 'report_id', 'site_daily_reports').execute();
    await db.schema.createIndex('ix_site_certificates_project').on('site_certificates').columns(['tenant_id', 'project_id']).execute();
  },
  async down() {},
};
