/* F-071: rotation work (کار اقماری): a person's cycle of work and rest days from a day (22/8, 26/4…), kept beside the
   shift assignments (ADR-063); a new rotation from a later day replaces the one before from that day. Additive. */
import { type Migration } from 'kysely';
import { createTenantTable, withStd } from '@pax/db';

export const hrRotations: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'hr_rotations')
      .addColumn('person_ref', 'varchar(60)', (c) => c.notNull())
      .addColumn('valid_from', 'date', (c) => c.notNull())
      .addColumn('valid_to', 'date')
      .addColumn('work_days', 'smallint', (c) => c.notNull())
      .addColumn('rest_days', 'smallint', (c) => c.notNull())
      .addUniqueConstraint('uq_hr_rotation', ['tenant_id', 'person_ref', 'valid_from'])).execute();
  },
  async down() {},
};
