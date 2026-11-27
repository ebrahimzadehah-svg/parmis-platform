/* Management profiles (ADR-046; docs/architecture/MANAGEMENT_PROFILES_ARCHITECTURE.md): one row per module and level
   (company, legal entity, operational unit, project); a locked row is a minimum for everything below it. The company
   level uses the zero id. History is the audit trail. Additive. */
import { sql, type Migration } from 'kysely';
import { UUID, createTenantTable, withStd } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);

export const companyCoreProfiles: Migration = {
  async up(db) {
    await withStd(createTenantTable(db, 'core_management_profiles')
      .addColumn('module_key', 'varchar(40)', (c) => c.notNull())
      .addColumn('scope_type', enumOf('company', 'legal-entity', 'operational-unit', 'project'), (c) => c.notNull())
      .addColumn('scope_id', UUID, (c) => c.notNull())
      .addColumn('profile', enumOf('essentials', 'professional', 'enterprise'), (c) => c.notNull())
      .addColumn('locked', 'boolean', (c) => c.notNull().defaultTo(false))
      .addColumn('reason', 'varchar(500)')
      .addUniqueConstraint('uq_core_management_profiles', ['tenant_id', 'module_key', 'scope_type', 'scope_id'])).execute();
  },
};
