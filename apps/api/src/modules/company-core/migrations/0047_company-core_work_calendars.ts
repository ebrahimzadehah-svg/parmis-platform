/* Work calendars (ADR-047 phase 2; docs/architecture/SLA_AND_DEADLINE_ENGINE.md): the company's, and a site's or a
   facility's of its own when it differs (time zone, working days and hours, holidays). Deadlines in working time
   follow the calendar of the place, then the company's. */
import { sql, type Migration } from 'kysely';
import { createTenantTable, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const companyWorkCalendars: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'core_work_calendars')
      .addColumn('scope_type', enumOf('company', 'operational-unit'), (c) => c.notNull())
      /* "company", or the id of the unit in hex */
      .addColumn('scope_ref', 'varchar(40)', (c) => c.notNull())
      .addColumn('time_zone', 'varchar(64)', (c) => c.notNull())
      .addColumn('work_days', 'json', (c) => c.notNull())
      .addColumn('hours', 'json', (c) => c.notNull())
      .addColumn('holidays', 'json', (c) => c.notNull())
      .addColumn('extra_workdays', 'json', (c) => c.notNull())
      .addUniqueConstraint('uq_core_work_calendars', ['tenant_id', 'scope_type', 'scope_ref'])).execute();
  },
};
