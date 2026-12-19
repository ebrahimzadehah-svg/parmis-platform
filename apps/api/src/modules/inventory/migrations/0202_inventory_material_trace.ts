/* AUD-RD #20 (MAT-1, docs/research/rnd/WORK-FRONTS-WF4.md §16): material traceability. An item may be kept by heat
   (pipe, plate, fittings by unit); its units carry their heat, their quality state apart from their physical state, the
   cut they came from and their mark. Heats (maker + heat number), certificates (issuer, number, revision; revocable, never
   deleted) and the many-to-many link between them; cuts with their millimetre ledger; every quality move kept.
   Additive: columns on items and units (existing units stay released, as they were), five new tables. */
import { sql, type Kysely, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const hasColumn = async (db: Kysely<any>, t: string, c: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t} AND COLUMN_NAME = ${c}`.execute(db)).rows[0]?.n ?? 0) > 0;
const hasTable = async (db: Kysely<any>, t: string) => Number((await sql<{ n: number }>`SELECT COUNT(*) AS n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ${t}`.execute(db)).rows[0]?.n ?? 0) > 0;

export const inventoryMaterialTrace: Migration = {
  async up(db) {
    if (!(await hasColumn(db, 'inv_items', 'heat_traced'))) await db.schema.alterTable('inv_items').addColumn('heat_traced', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
    const unitCols: [string, (a: any) => any][] = [
      ['heat_id', (a) => a.addColumn('heat_id', UUID)],
      ['quality_state', (a) => a.addColumn('quality_state', 'varchar(10)', (c: any) => c.notNull().defaultTo('released'))],
      ['parent_unit_id', (a) => a.addColumn('parent_unit_id', UUID)],
      ['cut_id', (a) => a.addColumn('cut_id', UUID)],
      ['mark', (a) => a.addColumn('mark', 'varchar(80)')],
      ['mark_verified', (a) => a.addColumn('mark_verified', 'boolean')],
    ];
    for (const [c, add] of unitCols) if (!(await hasColumn(db, 'inv_units', c))) await add(db.schema.alterTable('inv_units')).execute();
    if (!(await hasTable(db, 'inv_heats'))) {
      await withStd(createTenantTable(db, 'inv_heats')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('heat_key', 'varchar(200)', (c) => c.notNull())
        .addColumn('maker', 'varchar(120)')
        .addColumn('heat_no', 'varchar(60)', (c) => c.notNull())
        .addColumn('grade', 'varchar(60)')
        .addUniqueConstraint('uq_inv_heats_key', ['tenant_id', 'legal_entity_id', 'heat_key'])).execute();
    }
    if (!(await hasTable(db, 'inv_certificates'))) {
      await withStd(createTenantTable(db, 'inv_certificates')
        .addColumn('legal_entity_id', UUID, (c) => c.notNull())
        .addColumn('issuer', 'varchar(120)', (c) => c.notNull())
        .addColumn('number', 'varchar(80)', (c) => c.notNull())
        .addColumn('revision', 'varchar(20)', (c) => c.notNull().defaultTo('0'))
        .addColumn('cert_type', 'varchar(40)')
        .addColumn('issued_on', 'date')
        .addColumn('file_sha256', 'char(64)')
        .addColumn('state', 'varchar(10)', (c) => c.notNull().defaultTo('active'))
        .addColumn('revoked_reason', 'varchar(500)')
        .addColumn('revoked_by', UUID)
        .addColumn('revoked_at', sql`datetime(3)`)
        .addUniqueConstraint('uq_inv_certificates_ref', ['tenant_id', 'legal_entity_id', 'issuer', 'number', 'revision'])).execute();
    }
    if (!(await hasTable(db, 'inv_certificate_heats'))) {
      await createTenantTable(db, 'inv_certificate_heats')
        .addColumn('certificate_id', UUID, (c) => c.notNull())
        .addColumn('heat_id', UUID, (c) => c.notNull())
        .addColumn('created_at', sql`datetime(3)`, (c) => c.notNull())
        .addColumn('created_by', UUID)
        .addUniqueConstraint('uq_inv_certificate_heats', ['tenant_id', 'certificate_id', 'heat_id'])
        .execute();
      await db.schema.createIndex('ix_inv_certificate_heats_heat').on('inv_certificate_heats').columns(['tenant_id', 'heat_id']).execute();
    }
    if (!(await hasTable(db, 'inv_unit_cuts'))) {
      await createTenantTable(db, 'inv_unit_cuts')
        .addColumn('parent_unit_id', UUID, (c) => c.notNull())
        .addColumn('parent_mm', 'integer', (c) => c.notNull())
        .addColumn('kerf_mm', 'integer', (c) => c.notNull())
        .addColumn('scrap_mm', 'integer', (c) => c.notNull())
        .addColumn('remnant_unit_id', UUID)
        .addColumn('idem_key', 'char(64)', (c) => c.notNull())
        .addColumn('cut_on', 'date', (c) => c.notNull())
        .addColumn('note', 'varchar(300)')
        .addColumn('created_at', sql`datetime(3)`, (c) => c.notNull())
        .addColumn('created_by', UUID)
        .addUniqueConstraint('uq_inv_unit_cuts_idem', ['tenant_id', 'idem_key'])
        .execute();
    }
    if (!(await hasTable(db, 'inv_unit_quality'))) {
      await createTenantTable(db, 'inv_unit_quality')
        .addColumn('unit_id', UUID, (c) => c.notNull())
        .addColumn('from_state', 'varchar(10)')
        .addColumn('to_state', 'varchar(10)', (c) => c.notNull())
        .addColumn('cause', 'varchar(20)', (c) => c.notNull())
        .addColumn('ref_id', UUID)
        .addColumn('reason', 'varchar(500)')
        .addColumn('created_at', sql`datetime(3)`, (c) => c.notNull())
        .addColumn('created_by', UUID)
        .execute();
      await db.schema.createIndex('ix_inv_unit_quality_unit').on('inv_unit_quality').columns(['tenant_id', 'unit_id']).execute();
    }
  },
  async down(db) {
    for (const t of ['inv_unit_quality', 'inv_unit_cuts', 'inv_certificate_heats', 'inv_certificates', 'inv_heats']) await db.schema.dropTable(t).ifExists().execute();
    for (const c of ['mark_verified', 'mark', 'cut_id', 'parent_unit_id', 'quality_state', 'heat_id']) if (await hasColumn(db, 'inv_units', c)) await db.schema.alterTable('inv_units').dropColumn(c).execute();
    if (await hasColumn(db, 'inv_items', 'heat_traced')) await db.schema.alterTable('inv_items').dropColumn('heat_traced').execute();
  },
};
