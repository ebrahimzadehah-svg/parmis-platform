/* Specialist validation register (ADR-047 phase 6; SPECIALIST_VALIDATION_PLAN.md). One row per review a specialist made
   of an item PAX ships (a reporting rule, an indicator, the classification, a procedure, an acceptance scenario): who
   (name, qualification, organisation, and the member when they have an account), which version, the verdict and the
   remarks, and who recorded it. Rows are never changed: a later review supersedes. Additive: one new table. */
import { sql, type Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable } from '@pax/db';

export const hseValidation: Migration = {
  async up(db) {
    await createTenantTable(db, 'hse_validation_reviews')
      .addColumn('item_group', sql`enum('regulatory','kpi','classification','procedure','scenario')`, (c) => c.notNull())
      .addColumn('item_id', 'varchar(80)', (c) => c.notNull())
      .addColumn('item_version', 'varchar(40)', (c) => c.notNull())
      .addColumn('reviewer_name', 'varchar(200)', (c) => c.notNull())
      .addColumn('reviewer_user_id', UUID)
      .addColumn('qualification', 'varchar(300)', (c) => c.notNull())
      .addColumn('organisation', 'varchar(200)')
      .addColumn('jurisdiction', 'varchar(10)')
      .addColumn('verdict', sql`enum('confirmed','confirmed-with-remarks','rejected')`, (c) => c.notNull())
      .addColumn('remarks', 'text')
      .addColumn('reviewed_on', 'date', (c) => c.notNull())
      .addColumn('recorded_by', UUID, (c) => c.notNull())
      .addColumn('recorded_at', INSTANT, (c) => c.notNull())
      .execute();
    await db.schema.createIndex('ix_hse_validation_item').on('hse_validation_reviews').columns(['tenant_id', 'item_group', 'item_id', 'reviewed_on']).execute();
  },
};
