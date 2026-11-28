/* The work sheets of the incident procedure's stages (ADR-051; packages/domain hse-stage-sheets.ts). One row per
   incident, stage and round: the form's answers as JSON, the last save and, once the stage was closed with it, who
   submitted it. Additive: one new table. */
import type { Migration } from 'kysely';
import { INSTANT, UUID, createTenantTable } from '@pax/db';

export const hseStageSheets: Migration = {
  async up(db) {
    await createTenantTable(db, 'hse_stage_sheets')
      .addColumn('incident_id', UUID, (c) => c.notNull())
      .addColumn('node_id', 'varchar(60)', (c) => c.notNull())
      .addColumn('round', 'integer', (c) => c.notNull())
      .addColumn('data', 'text', (c) => c.notNull())
      .addColumn('saved_by', UUID, (c) => c.notNull())
      .addColumn('saved_at', INSTANT, (c) => c.notNull())
      .addColumn('submitted_by', UUID)
      .addColumn('submitted_at', INSTANT)
      .addUniqueConstraint('uq_hse_stage_sheets', ['tenant_id', 'incident_id', 'node_id', 'round'])
      .execute();
  },
};
