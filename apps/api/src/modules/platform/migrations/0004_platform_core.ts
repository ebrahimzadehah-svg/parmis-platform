/* Platform control-plane tables for package 3.2 (DATA_MODEL section 3, SUBSCRIPTION_MODEL sections 1 to 4 and 9).
   Billing, invoices, prices, demo and onboarding tables come with their phases (4, 8).
   Tenant status follows SUBSCRIPTION_MODEL 2-1 (tenant and subscription status are separate, S-3).
   Reference data seeded here is product configuration, not customer data. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID, toBin, uuidv7 } from '@pax/db';
import { MODULE_CATALOGUE, type ModuleId } from '@pax/shared';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const now3 = sql`CURRENT_TIMESTAMP(3)`;

/* Modules that are sold even though they are not business modules (AM-05) */
const SOLD_SHARED = new Set<ModuleId>(['ai']);
/* Business modules are not built yet: honest availability until each passes its parity gate (ROADMAP 4) */
const availabilityOf = (id: ModuleId) => (MODULE_CATALOGUE[id].kind === 'business' || id === 'ai' ? 'coming-soon' : 'ga');

/* Reserved now so the snapshot schema never changes when PAX Intelligence arrives (PR-08) */
const RESERVED_FEATURES = ['ai:search', 'ai:analytics', 'ai:copilot', 'ai:documents', 'ai:agent', 'ai:automation', 'ai:voice', 'ai:byok', 'ai:private-deployment'];
const LIMITS: [string, string, string][] = [
  ['users_full', 'count', 'hard'], ['users_light', 'count', 'hard'], ['active_projects', 'count', 'hard'],
  ['legal_entities', 'count', 'hard'], ['storage_bytes', 'bytes', 'soft'], ['max_file_bytes', 'bytes', 'hard'],
  ['api_requests_daily', 'count', 'hard'],
  ['ai_credits_monthly', 'credits', 'hard'], ['ai_requests_daily', 'count', 'hard'], ['ai_budget_monthly', 'money', 'hard'],
];

async function create(db: Kysely<any>) {
  const s = db.schema;
  await s.createTable('plat_data_locations')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('code', 'varchar(40)', (c) => c.notNull().unique())
    .addColumn('name', 'varchar(120)', (c) => c.notNull())
    .addColumn('country', 'char(2)', (c) => c.notNull())
    .addColumn('provider', 'varchar(60)', (c) => c.notNull())
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_tenants')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('slug', 'varchar(63)', (c) => c.notNull().unique())
    .addColumn('display_name', 'varchar(200)', (c) => c.notNull())
    .addColumn('legal_name', 'varchar(200)')
    .addColumn('status', enumOf('provisioning', 'active', 'locked', 'offboarding', 'deleted'), (c) => c.notNull())
    .addColumn('kind', enumOf('customer', 'internal', 'demo', 'sandbox'), (c) => c.notNull())
    .addColumn('data_location_id', UUID, (c) => c.notNull())
    .addColumn('country', 'char(2)', (c) => c.notNull())
    .addColumn('default_locale', 'varchar(10)', (c) => c.notNull())
    .addColumn('default_timezone', 'varchar(64)', (c) => c.notNull())
    .addColumn('default_currency', 'char(3)', (c) => c.notNull())
    .addColumn('created_via', enumOf('console', 'signup', 'system', 'test'), (c) => c.notNull())
    .addColumn('activated_at', INSTANT)
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
    .addForeignKeyConstraint('fk_plat_tenants_data_location_id', ['data_location_id'], 'plat_data_locations', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();
  await s.createIndex('ix_plat_tenants_status').on('plat_tenants').column('status').execute();

  await s.createTable('plat_tenant_status_history')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('tenant_id', UUID, (c) => c.notNull())
    .addColumn('from_status', 'varchar(20)')
    .addColumn('to_status', 'varchar(20)', (c) => c.notNull())
    .addColumn('reason', 'varchar(500)', (c) => c.notNull())
    .addColumn('actor_id', UUID)
    .addColumn('at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addForeignKeyConstraint('fk_plat_tenant_status_history_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_modules')
    .addColumn('key', 'varchar(40)', (c) => c.primaryKey())
    .addColumn('kind', enumOf('platform', 'shared-service', 'business'), (c) => c.notNull())
    .addColumn('availability', enumOf('ga', 'beta', 'coming-soon', 'retired'), (c) => c.notNull())
    .addColumn('sold', 'boolean', (c) => c.notNull())
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_features')
    .addColumn('key', 'varchar(80)', (c) => c.primaryKey())
    .addColumn('module_key', 'varchar(40)', (c) => c.notNull())
    .addColumn('availability', enumOf('ga', 'beta', 'coming-soon', 'retired'), (c) => c.notNull())
    .addForeignKeyConstraint('fk_plat_features_module_key', ['module_key'], 'plat_modules', ['key'])
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_limit_definitions')
    .addColumn('key', 'varchar(60)', (c) => c.primaryKey())
    .addColumn('unit', enumOf('count', 'bytes', 'credits', 'money'), (c) => c.notNull())
    .addColumn('enforcement', enumOf('hard', 'soft'), (c) => c.notNull())
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_catalog_items')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('code', 'varchar(60)', (c) => c.notNull().unique())
    .addColumn('kind', enumOf('plan', 'bundle', 'module', 'addon'), (c) => c.notNull())
    .addColumn('status', enumOf('draft', 'active', 'retired'), (c) => c.notNull())
    /* internal plans are never sold to customers */
    .addColumn('audience', enumOf('public', 'internal'), (c) => c.notNull())
    .addColumn('name_i18n', 'json', (c) => c.notNull())
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_catalog_item_versions')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('item_id', UUID, (c) => c.notNull())
    .addColumn('version', 'integer', (c) => c.notNull())
    .addColumn('content', 'json', (c) => c.notNull())
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addUniqueConstraint('uq_plat_catalog_item_versions', ['item_id', 'version'])
    .addForeignKeyConstraint('fk_plat_catalog_item_versions_item_id', ['item_id'], 'plat_catalog_items', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_subscriptions')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('tenant_id', UUID, (c) => c.notNull().unique())
    .addColumn('status', enumOf('trialing', 'active', 'past_due', 'grace', 'suspended', 'cancelled'), (c) => c.notNull())
    .addColumn('current_period_start', INSTANT, (c) => c.notNull())
    .addColumn('current_period_end', INSTANT)
    .addColumn('trial_ends_at', INSTANT)
    .addColumn('auto_renew', 'boolean', (c) => c.notNull().defaultTo(true))
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
    .addForeignKeyConstraint('fk_plat_subscriptions_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_subscription_status_history')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('subscription_id', UUID, (c) => c.notNull())
    .addColumn('from_status', 'varchar(20)')
    .addColumn('to_status', 'varchar(20)', (c) => c.notNull())
    .addColumn('reason', 'varchar(500)', (c) => c.notNull())
    .addColumn('actor_id', UUID)
    .addColumn('at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addForeignKeyConstraint('fk_plat_subscription_status_history_subscription_id', ['subscription_id'], 'plat_subscriptions', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_subscription_items')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('subscription_id', UUID, (c) => c.notNull())
    .addColumn('tenant_id', UUID, (c) => c.notNull())
    .addColumn('catalog_item_version_id', UUID, (c) => c.notNull())
    .addColumn('quantity', 'integer', (c) => c.notNull().defaultTo(1))
    .addColumn('effective_from', INSTANT, (c) => c.notNull())
    .addColumn('effective_to', INSTANT)
    .addColumn('cancel_at_period_end', 'boolean', (c) => c.notNull().defaultTo(false))
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addForeignKeyConstraint('fk_plat_subscription_items_subscription_id', ['subscription_id'], 'plat_subscriptions', ['id'])
    .addForeignKeyConstraint('fk_plat_subscription_items_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
    .addForeignKeyConstraint('fk_plat_subscription_items_catalog_item_version_id', ['catalog_item_version_id'], 'plat_catalog_item_versions', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();
  await s.createIndex('ix_plat_subscription_items_tenant').on('plat_subscription_items').columns(['tenant_id', 'effective_from']).execute();

  await s.createTable('plat_entitlement_overrides')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('tenant_id', UUID, (c) => c.notNull())
    .addColumn('kind', enumOf('grant', 'revoke', 'set_limit'), (c) => c.notNull())
    .addColumn('target_key', 'varchar(80)', (c) => c.notNull())
    .addColumn('value', 'bigint')
    .addColumn('reason', 'varchar(500)', (c) => c.notNull())
    .addColumn('expires_at', INSTANT)
    .addColumn('created_by', UUID)
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addColumn('revoked_at', INSTANT)
    .addForeignKeyConstraint('fk_plat_entitlement_overrides_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();
  await s.createIndex('ix_plat_entitlement_overrides_tenant').on('plat_entitlement_overrides').columns(['tenant_id', 'revoked_at']).execute();

  await s.createTable('plat_feature_flags')
    .addColumn('key', 'varchar(80)', (c) => c.primaryKey())
    .addColumn('description', 'varchar(300)', (c) => c.notNull())
    .addColumn('default_enabled', 'boolean', (c) => c.notNull())
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_feature_flag_rules')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('flag_key', 'varchar(80)', (c) => c.notNull())
    .addColumn('tenant_id', UUID, (c) => c.notNull())
    .addColumn('enabled', 'boolean', (c) => c.notNull())
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addUniqueConstraint('uq_plat_feature_flag_rules', ['flag_key', 'tenant_id'])
    .addForeignKeyConstraint('fk_plat_feature_flag_rules_flag_key', ['flag_key'], 'plat_feature_flags', ['key'])
    .addForeignKeyConstraint('fk_plat_feature_flag_rules_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_entitlement_snapshots')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('tenant_id', UUID, (c) => c.notNull())
    .addColumn('version', 'integer', (c) => c.notNull())
    /* 1 on the current row, NULL on history: the unique key allows many NULLs and one 1 per tenant */
    .addColumn('is_current', 'boolean')
    .addColumn('content', 'json', (c) => c.notNull())
    .addColumn('computed_at', INSTANT, (c) => c.notNull())
    .addUniqueConstraint('uq_plat_entitlement_snapshots_version', ['tenant_id', 'version'])
    .addUniqueConstraint('uq_plat_entitlement_snapshots_current', ['tenant_id', 'is_current'])
    .addForeignKeyConstraint('fk_plat_entitlement_snapshots_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.createTable('plat_usage_counters')
    .addColumn('tenant_id', UUID, (c) => c.notNull())
    .addColumn('limit_key', 'varchar(60)', (c) => c.notNull())
    .addColumn('used', 'bigint', (c) => c.notNull().defaultTo(0))
    .addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addPrimaryKeyConstraint('pk_plat_usage_counters', ['tenant_id', 'limit_key'])
    .addForeignKeyConstraint('fk_plat_usage_counters_tenant_id', ['tenant_id'], 'plat_tenants', ['id'])
    .addForeignKeyConstraint('fk_plat_usage_counters_limit_key', ['limit_key'], 'plat_limit_definitions', ['key'])
    .modifyEnd(TABLE_OPTIONS).execute();
}

async function seed(db: Kysely<any>) {
  await db.insertInto('plat_data_locations').values({ id: toBin(uuidv7()), code: 'fr-o2switch', name: 'o2switch, France (shared database)', country: 'FR', provider: 'o2switch' }).execute();
  await db.insertInto('plat_modules').values((Object.keys(MODULE_CATALOGUE) as ModuleId[]).map((key) => ({
    key, kind: MODULE_CATALOGUE[key].kind, availability: availabilityOf(key), sold: MODULE_CATALOGUE[key].kind === 'business' || SOLD_SHARED.has(key),
  }))).execute();
  await db.insertInto('plat_features').values(RESERVED_FEATURES.map((key) => ({ key, module_key: 'ai', availability: 'coming-soon' }))).execute();
  await db.insertInto('plat_limit_definitions').values(LIMITS.map(([key, unit, enforcement]) => ({ key, unit, enforcement }))).execute();
  await db.insertInto('plat_feature_flags').values({ key: 'ai.enabled', description: 'PAX Intelligence kill switch (PR-11). Off until the owner approves a provider and its budget.', default_enabled: false }).execute();

  /* Internal plan for PAX's own internal, demo and sandbox tenants: everything released, no limits. Not for sale. */
  const itemId = toBin(uuidv7());
  await db.insertInto('plat_catalog_items').values({
    id: itemId, code: 'internal-all', kind: 'plan', status: 'active', audience: 'internal',
    name_i18n: JSON.stringify({ en: 'Internal (all modules)', fr: 'Interne (tous les modules)', fa: 'داخلی (همه‌ی ماژول‌ها)' }),
  }).execute();
  await db.insertInto('plat_catalog_item_versions').values({
    id: toBin(uuidv7()), item_id: itemId, version: 1,
    content: JSON.stringify({ includesFutureModules: true, limits: Object.fromEntries(LIMITS.map(([k]) => [k, null])) }),
  }).execute();
}

export const platformCore: Migration = {
  async up(db) { await create(db); await seed(db); },
  /* Forward only (CONVENTIONS section 2) */
  async down() {},
};
