/* ADR-029: flexible modular catalogue. Product families (display grouping, never access control), the 'planned'
   availability, names on modules and features, bundle types (suite, industry, custom), trial items, flag rules by
   company kind, and draft example bundles that the owner edits in the console. Additive only: nothing existing changes
   meaning; no public item is active, because no business module is released yet. */
import { sql, type Kysely, type Migration } from 'kysely';
import { INSTANT, TABLE_OPTIONS, UUID, toBin, uuidv7 } from '@pax/db';

const enumOf = (...v: string[]) => sql.raw(`enum(${v.map((x) => `'${x}'`).join(',')})`);
const AVAILABILITY = enumOf('ga', 'beta', 'coming-soon', 'planned', 'retired');
const now3 = sql`CURRENT_TIMESTAMP(3)`;
type I18n = { en: string; fr: string; fa: string };
const n = (en: string, fr: string, fa: string): I18n => ({ en, fr, fa });

/* Product taxonomy (amendment section 4): families are data; the owner adds, renames or archives them in the console */
const FAMILIES: [string, I18n][] = [
  ['enterprise', n('PAX Enterprise', 'PAX Entreprise', 'PAX سازمان')],
  ['finance', n('PAX Finance', 'PAX Finance', 'PAX مالی')],
  ['supply-chain', n('PAX Supply Chain', 'PAX Chaîne logistique', 'PAX زنجیره‌ی تأمین')],
  ['manufacturing', n('PAX Manufacturing', 'PAX Production', 'PAX تولید')],
  ['commercial', n('PAX Commercial', 'PAX Commercial', 'PAX بازرگانی')],
  ['projects', n('PAX Projects', 'PAX Projets', 'PAX پروژه')],
  ['engineering', n('PAX Engineering', 'PAX Ingénierie', 'PAX مهندسی')],
  ['assets', n('PAX Assets', 'PAX Actifs', 'PAX دارایی و نگهداری')],
  ['people', n('PAX People', 'PAX Personnel', 'PAX منابع انسانی')],
  ['qhse', n('PAX QHSE', 'PAX QHSE', 'PAX کیفیت، ایمنی و محیط زیست')],
  ['risk', n('PAX Risk & Process Safety', 'PAX Risques et sécurité des procédés', 'PAX ریسک و ایمنی فرایند')],
  ['energy', n('PAX Energy & Sustainability', 'PAX Énergie et durabilité', 'PAX انرژی و پایداری')],
  ['analytics', n('PAX Analytics', 'PAX Analytique', 'PAX تحلیل داده')],
  ['intelligence', n('PAX Intelligence', 'PAX Intelligence', 'PAX هوش')],
];

/* Software module -> family and display name. New modules of ADR-029 are 'planned' (no code, not in development). */
const MODULES: [string, string | null, I18n][] = [
  ['company-management', 'enterprise', n('Advanced Company Management', 'Gestion avancée de l’entreprise', 'مدیریت پیشرفته‌ی شرکت')],
  ['finance', 'finance', n('Finance and Accounting', 'Finance et comptabilité', 'مالی و حسابداری')],
  ['procurement', 'supply-chain', n('Procurement', 'Achats', 'خرید و تأمین')],
  ['inventory', 'supply-chain', n('Warehouse and Inventory', 'Entrepôts et stocks', 'انبار و موجودی')],
  ['manufacturing', 'manufacturing', n('Manufacturing', 'Production', 'تولید')],
  ['sales', 'commercial', n('CRM and Sales', 'CRM et ventes', 'مشتریان و فروش')],
  ['contracts', 'commercial', n('Contracts and Payment Certificates', 'Contrats et situations de travaux', 'قرارداد و صورت‌وضعیت')],
  ['subcontracts', 'commercial', n('Subcontracts', 'Sous-traitance', 'پیمانکاران جزء')],
  ['project-controls', 'projects', n('Project Controls', 'Contrôle de projet', 'کنترل پروژه')],
  ['site', 'projects', n('Site and Daily Reports', 'Chantier et rapports journaliers', 'کارگاه و گزارش روزانه')],
  ['engineering', 'engineering', n('Engineering and Document Control', 'Ingénierie et contrôle documentaire', 'مهندسی و کنترل مدارک')],
  ['correspondence', 'engineering', n('Correspondence', 'Correspondance', 'مکاتبات')],
  ['equipment', 'assets', n('Assets, Equipment and Maintenance', 'Actifs, équipements et maintenance', 'دارایی، تجهیزات و نگهداری')],
  ['hr', 'people', n('Human Resources and Payroll', 'Ressources humaines et paie', 'منابع انسانی و حقوق')],
  ['hse-quality', 'qhse', n('Quality, Health, Safety and Environment', 'Qualité, santé, sécurité et environnement', 'کیفیت، بهداشت، ایمنی و محیط زیست')],
  ['risk', 'risk', n('Risk and Process Safety', 'Risques et sécurité des procédés', 'ریسک و ایمنی فرایند')],
  ['energy', 'energy', n('Energy and Sustainability', 'Énergie et durabilité', 'انرژی و پایداری')],
  ['analytics', 'analytics', n('Advanced Analytics', 'Analytique avancée', 'تحلیل پیشرفته')],
  ['ai', 'intelligence', n('PAX Intelligence', 'PAX Intelligence', 'PAX هوش')],
];
const NEW_MODULES = ['inventory', 'manufacturing', 'sales', 'energy', 'analytics'];

/* Specialist studies of the risk module, each sellable alone (amendment sections 9 and 10). Planned: no code yet. */
const RISK_FEATURES: [string, I18n][] = [
  ['risk:register', n('Risk Register', 'Registre des risques', 'ثبت ریسک')],
  ['risk:hazid', n('HAZID Study', 'Étude HAZID', 'مطالعه‌ی HAZID')],
  ['risk:hazop', n('HAZOP Study', 'Étude HAZOP', 'مطالعه‌ی HAZOP')],
  ['risk:fmea', n('FMEA / FMECA', 'AMDE / AMDEC', 'FMEA / FMECA')],
  ['risk:bowtie', n('Bow-Tie', 'Nœud papillon', 'Bow-Tie')],
  ['risk:lopa', n('LOPA', 'LOPA', 'LOPA')],
  ['risk:sil', n('SIL Assessment', 'Évaluation SIL', 'ارزیابی SIL')],
  ['risk:moc', n('Management of Change', 'Gestion des modifications', 'مدیریت تغییر')],
  ['risk:pssr', n('Pre-Startup Safety Review', 'Revue de sécurité avant démarrage', 'بازبینی ایمنی پیش از راه‌اندازی')],
];

/* Example bundles (amendment section 16): drafts only, compositions are proposals the owner changes in the console */
const BUNDLES: [string, 'suite' | 'industry', string | null, I18n, { modules?: string[]; features?: string[]; includesFutureModules?: boolean }][] = [
  ['pax-business', 'industry', null, n('PAX Business', 'PAX Business', 'PAX کسب‌وکار'), { modules: ['sales', 'procurement', 'inventory', 'finance'] }],
  ['pax-trading', 'industry', null, n('PAX Trading', 'PAX Négoce', 'PAX بازرگانی و تجارت'), { modules: ['sales', 'procurement', 'inventory', 'finance', 'contracts'] }],
  ['pax-manufacturing', 'industry', 'manufacturing', n('PAX Manufacturing', 'PAX Production', 'PAX تولید'), { modules: ['manufacturing', 'inventory', 'procurement', 'sales', 'finance', 'hse-quality', 'equipment'] }],
  ['pax-industrial', 'industry', null, n('PAX Industrial', 'PAX Industrie', 'PAX صنعتی'), { modules: ['equipment', 'inventory', 'procurement', 'hse-quality', 'risk', 'energy'], features: ['risk:*'] }],
  ['pax-epc', 'industry', null, n('PAX EPC', 'PAX EPC', 'PAX EPC'), { modules: ['project-controls', 'site', 'engineering', 'correspondence', 'procurement', 'contracts', 'subcontracts', 'finance'] }],
  ['pax-projects', 'suite', 'projects', n('PAX Projects', 'PAX Projets', 'PAX پروژه'), { modules: ['project-controls', 'site', 'correspondence'] }],
  ['pax-finance', 'suite', 'finance', n('PAX Finance', 'PAX Finance', 'PAX مالی'), { modules: ['finance'], features: ['finance:*'] }],
  ['pax-people', 'suite', 'people', n('PAX People', 'PAX Personnel', 'PAX منابع انسانی'), { modules: ['hr'], features: ['hr:*'] }],
  ['pax-qhse', 'suite', 'qhse', n('PAX QHSE', 'PAX QHSE', 'PAX کیفیت، ایمنی و محیط زیست'), { modules: ['hse-quality'], features: ['hse-quality:*'] }],
  ['pax-process-safety', 'suite', 'risk', n('PAX Process Safety', 'PAX Sécurité des procédés', 'PAX ایمنی فرایند'), { modules: ['risk'], features: ['risk:*'] }],
  ['pax-energy', 'suite', 'energy', n('PAX Energy', 'PAX Énergie', 'PAX انرژی'), { modules: ['energy'], features: ['energy:*'] }],
  ['pax-full-suite', 'suite', null, n('PAX Full Suite', 'PAX Suite complète', 'PAX مجموعه‌ی کامل'), { includesFutureModules: true }],
];

async function alter(db: Kysely<any>) {
  const s = db.schema;
  await s.alterTable('plat_modules').modifyColumn('availability', AVAILABILITY, (c) => c.notNull()).execute();
  await s.alterTable('plat_modules').addColumn('family_key', 'varchar(40)').execute();
  await s.alterTable('plat_modules').addColumn('name_i18n', 'json').execute();
  await s.alterTable('plat_modules').addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)).execute();
  await s.alterTable('plat_features').modifyColumn('availability', AVAILABILITY, (c) => c.notNull()).execute();
  await s.alterTable('plat_features').addColumn('name_i18n', 'json').execute();

  await s.createTable('plat_product_families')
    .addColumn('key', 'varchar(40)', (c) => c.primaryKey())
    .addColumn('name_i18n', 'json', (c) => c.notNull())
    .addColumn('description_i18n', 'json')
    .addColumn('status', enumOf('active', 'archived'), (c) => c.notNull().defaultTo('active'))
    .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))
    .modifyEnd(TABLE_OPTIONS).execute();

  await s.alterTable('plat_catalog_items').addColumn('bundle_type', enumOf('suite', 'industry', 'custom')).execute();
  await s.alterTable('plat_catalog_items').addColumn('family_key', 'varchar(40)').execute();
  await s.alterTable('plat_catalog_items').addColumn('description_i18n', 'json').execute();
  await s.alterTable('plat_catalog_items').addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)).execute();
  await s.alterTable('plat_catalog_items').addColumn('updated_at', INSTANT, (c) => c.notNull().defaultTo(now3)).execute();
  await s.alterTable('plat_catalog_item_versions').addColumn('note', 'varchar(300)').execute();
  await s.alterTable('plat_catalog_item_versions').addColumn('created_by', UUID).execute();

  await s.alterTable('plat_subscription_items').addColumn('trial', 'boolean', (c) => c.notNull().defaultTo(false)).execute();
  await s.alterTable('plat_subscription_items').addColumn('ended_reason', 'varchar(300)').execute();
  await s.alterTable('plat_subscription_items').addColumn('added_by', UUID).execute();

  /* Flag rules: one company, or every company of a kind (PHASE4_PLAN 4.3). A company rule wins over a kind rule. */
  await s.createTable('plat_feature_flag_kind_rules')
    .addColumn('id', UUID, (c) => c.primaryKey())
    .addColumn('flag_key', 'varchar(80)', (c) => c.notNull())
    .addColumn('tenant_kind', enumOf('customer', 'internal', 'demo', 'sandbox'), (c) => c.notNull())
    .addColumn('enabled', 'boolean', (c) => c.notNull())
    .addColumn('created_at', INSTANT, (c) => c.notNull().defaultTo(now3))
    .addUniqueConstraint('uq_plat_feature_flag_kind_rules', ['flag_key', 'tenant_kind'])
    .addForeignKeyConstraint('fk_plat_feature_flag_kind_rules_flag_key', ['flag_key'], 'plat_feature_flags', ['key'])
    .modifyEnd(TABLE_OPTIONS).execute();
}

async function seed(db: Kysely<any>) {
  await db.insertInto('plat_product_families').values(FAMILIES.map(([key, name], i) => ({ key, name_i18n: JSON.stringify(name), sort: (i + 1) * 10 }))).execute();
  await db.insertInto('plat_modules').values(NEW_MODULES.map((key) => ({ key, kind: 'business', availability: 'planned', sold: true })))
    .onDuplicateKeyUpdate({ kind: 'business' }).execute();
  for (const [i, [key, family, name]] of MODULES.entries()) {
    await db.updateTable('plat_modules').set({ family_key: family, name_i18n: JSON.stringify(name), sort: (i + 1) * 10 }).where('key', '=', key).execute();
  }
  await db.insertInto('plat_features').values(RISK_FEATURES.map(([key, name]) => ({ key, module_key: 'risk', availability: 'planned', name_i18n: JSON.stringify(name) })))
    .onDuplicateKeyUpdate({ module_key: 'risk' }).execute();
  for (const [i, [code, bundleType, family, name, content]] of BUNDLES.entries()) {
    const id = toBin(uuidv7());
    await db.insertInto('plat_catalog_items').values({
      id, code, kind: 'bundle', status: 'draft', audience: 'public', name_i18n: JSON.stringify(name), bundle_type: bundleType, family_key: family, sort: (i + 1) * 10,
    }).execute();
    await db.insertInto('plat_catalog_item_versions').values({ id: toBin(uuidv7()), item_id: id, version: 1, content: JSON.stringify(content), note: 'ADR-029 example (draft)' }).execute();
  }
}

export const platformFlexibleCatalogue: Migration = {
  async up(db) { await alter(db); await seed(db); },
  async down() {},
};
