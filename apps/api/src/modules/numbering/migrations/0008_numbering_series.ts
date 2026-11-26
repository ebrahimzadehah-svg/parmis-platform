/* Document numbering (DATA_MODEL 5-1; D-74, H-63): numbers taken in the same transaction as the document. */
import { sql, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID, createTenantTable, tenantForeignKey, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const numberingSeries: Migration = {
  async up(db) {
    const s = db.schema;
    await withStd(createTenantTable(db, 'num_series')
      .addColumn('document_type', 'varchar(120)', (c) => c.notNull())
      .addColumn('scope_type', enumOf('company', 'legal-entity', 'org-unit', 'project'), (c) => c.notNull())
      /* zero UUID for company scope, so the unique key works (NULLs never collide in MariaDB) */
      .addColumn('scope_id', UUID, (c) => c.notNull())
      .addColumn('pattern', 'varchar(120)', (c) => c.notNull())
      .addColumn('reset', enumOf('never', 'year', 'month'), (c) => c.notNull())
      .addColumn('calendar', enumOf('gregorian', 'persian'), (c) => c.notNull())
      .addColumn('assign_on', enumOf('create', 'submit', 'approve'), (c) => c.notNull())
      .addColumn('status', enumOf('active', 'retired'), (c) => c.notNull().defaultTo('active'))
      .addUniqueConstraint('uq_num_series_scope', ['tenant_id', 'document_type', 'scope_type', 'scope_id'])).execute();

    await tenantForeignKey(s.createTable('num_counters')
      .addColumn('tenant_id', UUID, (c) => c.notNull())
      .addColumn('series_id', UUID, (c) => c.notNull())
      .addColumn('period_key', 'varchar(10)', (c) => c.notNull())
      .addColumn('last_value', 'bigint', (c) => c.notNull())
      .addPrimaryKeyConstraint('pk_num_counters', ['tenant_id', 'series_id', 'period_key'])
      .modifyEnd(TABLE_OPTIONS), 'series_id', 'num_series').execute();

    await tenantForeignKey(createTenantTable(db, 'num_issued_numbers')
      .addColumn('series_id', UUID, (c) => c.notNull())
      .addColumn('number', 'varchar(60)', (c) => c.notNull())
      .addColumn('owner_module', 'varchar(40)', (c) => c.notNull())
      .addColumn('owner_type', 'varchar(60)', (c) => c.notNull())
      .addColumn('owner_id', UUID, (c) => c.notNull())
      .addColumn('issued_at', INSTANT, (c) => c.notNull())
      .addColumn('voided_at', INSTANT)
      .addUniqueConstraint('uq_num_issued_numbers', ['tenant_id', 'series_id', 'number']), 'series_id', 'num_series').execute();
  },
  async down() {},
};
