/* Migration helpers for the column conventions of DATA_MODEL section 1-1 (T, STD) and composite
   tenant foreign keys (TENANCY_MODEL section 3 layer 3). Used only by migrations (migrate user). */
import { sql, type CreateTableBuilder, type Kysely } from 'kysely';
import { classifyTable } from './tables';

export const TABLE_OPTIONS = sql`ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`;
export const UUID = sql`binary(16)`;
export const INSTANT = sql`datetime(3)`;

/* T: tenant_id first, id, primary key (tenant_id, id) */
export function createTenantTable(db: Kysely<any>, name: string, schema?: string): CreateTableBuilder<string, 'tenant_id' | 'id'> {
  if (classifyTable(name) !== 'tenant') throw new Error(`${name} is not a tenant table by prefix`);
  const builder = schema ? db.schema.withSchema(schema).createTable(name) : db.schema.createTable(name);
  return builder
    .addColumn('tenant_id', UUID, (c) => c.notNull())
    .addColumn('id', UUID, (c) => c.notNull())
    .addPrimaryKeyConstraint(`pk_${name}`, ['tenant_id', 'id'])
    .modifyEnd(TABLE_OPTIONS) as never;
}

/* STD: last-change columns and optimistic lock */
export function withStd<T extends string, C extends string>(b: CreateTableBuilder<T, C>) {
  return b
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
    .addColumn('created_by', UUID)
    .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(sql`CURRENT_TIMESTAMP(3)`))
    .addColumn('updated_by', UUID)
    .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1));
}

/* Composite FK (tenant_id, column) -> ref(tenant_id, id): a row can never point at another tenant's row */
/* Constraint names are unique per database in MariaDB, so the default name includes the source table */
export function tenantForeignKey<T extends string, C extends string>(b: CreateTableBuilder<T, C>, column: C, refTable: string, name?: string) {
  const table = b.toOperationNode().table.table.identifier.name;
  return b.addForeignKeyConstraint(name ?? `fk_${table}_${column}`.slice(0, 64), ['tenant_id' as C, column], refTable, ['tenant_id', 'id']);
}
