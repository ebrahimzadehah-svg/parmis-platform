/* Product capability map (ADR-043; docs/strategy/ENTERPRISE_ARCHITECTURE.md, CAPABILITY_MATRIX.md generated from here).
   One list of everything PAX is or will be: core services, business modules and their submodules, add-ons, industry
   extensions, suites, templates and country packs, with where each one works (contexts), what it owns (data ownership),
   what it needs and what it may connect to, and how far it is built (development status).
   Three statuses never mix:
     - development (here, from the code): how far it is built;
     - release (plat_modules / plat_features, owner console): whether customers may see it;
     - commercial (catalogue items, owner console): whether it is sold, and in which offer.
   A capability listed here with status 'planned' has no screens, tables or logic yet: it is visible to the owner
   (console, staging) and never to a customer workspace. */
import type { ModuleId } from './catalogue';
import type { ContextType, L3 } from './organization';

export const CAPABILITY_TYPES = ['core-service', 'business-module', 'submodule', 'feature', 'add-on', 'industry-extension', 'industry-suite', 'business-suite', 'industry-template', 'country-pack', 'integration'] as const;
export type CapabilityType = (typeof CAPABILITY_TYPES)[number];

/* Development lifecycle (amendment 25; maturity stages of ADR-046: nothing unfinished is presented as operational) */
export const DEV_STATUSES = ['planned', 'architecture-defined', 'foundation', 'in-development', 'functional-preview', 'professional-validation', 'specialist-validation', 'release-candidate', 'commercial', 'retired'] as const;
export type DevStatus = (typeof DEV_STATUSES)[number];

export const CAPABILITY_GROUPS = {
  core: { en: 'Platform core and shared services', fr: 'Socle et services partagés', fa: 'هسته و سرویس‌های مشترک' },
  enterprise: { en: 'Enterprise and organization', fr: 'Entreprise et organisation', fa: 'سازمان و مدیریت شرکت' },
  finance: { en: 'Finance and accounting', fr: 'Finance et comptabilité', fa: 'مالی و حسابداری' },
  projects: { en: 'Projects and engineering', fr: 'Projets et ingénierie', fa: 'پروژه و مهندسی' },
  'supply-chain': { en: 'Supply chain and commerce', fr: 'Chaîne logistique et commerce', fa: 'زنجیره‌ی تأمین و بازرگانی' },
  manufacturing: { en: 'Manufacturing and industrial operations', fr: 'Production et exploitation industrielle', fa: 'تولید و بهره‌برداری صنعتی' },
  people: { en: 'People and workforce', fr: 'Personnel', fa: 'منابع انسانی' },
  qhse: { en: 'QHSE and risk', fr: 'QHSE et risques', fa: 'کیفیت، ایمنی، محیط زیست و ریسک' },
  intelligence: { en: 'Intelligence and analytics', fr: 'Intelligence et analytique', fa: 'هوش و تحلیل' },
  industry: { en: 'Industry solutions', fr: 'Solutions sectorielles', fa: 'راهکارهای صنعتی' },
  country: { en: 'Country packs', fr: 'Packs pays', fa: 'بسته‌های کشور' },
} as const satisfies Record<string, L3>;
export type CapabilityGroup = keyof typeof CAPABILITY_GROUPS;

export interface Capability {
  /* stable product id: a module id, <module>:<feature>, ext:<key>, suite:<key>, template:<key>, country:<iso> */
  id: string;
  type: CapabilityType;
  group: CapabilityGroup;
  /* the software module that carries it (absent for suites, templates and country packs) */
  module?: ModuleId;
  parent?: string;
  name: L3;
  summary?: L3;
  /* where it works; 'any' = every context the company has */
  contexts: readonly ContextType[] | 'any';
  /* domain records it owns (single source of truth, amendment 15) */
  owns?: readonly string[];
  /* needed to work at all */
  requires?: readonly string[];
  /* used when present, never required (the flow degrades gracefully, amendment 16) */
  integrates?: readonly string[];
  /* for suites and templates: what they bring together */
  includes?: readonly string[];
  industries?: readonly string[];
  countries?: readonly string[];
  status: DevStatus;
}

const n = (en: string, fr: string, fa: string): L3 => ({ en, fr, fa });
const OPS: ContextType[] = ['company', 'legal-entity', 'business-unit', 'site', 'facility', 'factory', 'power-plant', 'refinery', 'process-plant', 'warehouse', 'distribution-center', 'branch', 'store', 'office', 'project'];
const PLANTS: ContextType[] = ['site', 'facility', 'factory', 'production-line', 'power-plant', 'refinery', 'process-plant'];
const TRADE: ContextType[] = ['company', 'legal-entity', 'business-unit', 'branch', 'store', 'warehouse', 'distribution-center', 'sales-region'];

const list: Capability[] = [];
type Opt = Partial<Omit<Capability, 'id' | 'type' | 'group' | 'name'>>;
const add = (id: string, type: CapabilityType, group: CapabilityGroup, name: L3, o: Opt = {}) => { list.push({ id, type, group, name, contexts: 'any', status: 'planned', ...o }); };
/* submodules and features of a module: [key, en, fr, fa, status?] */
const parts = (module: ModuleId, group: CapabilityGroup, type: 'submodule' | 'feature', items: [string, string, string, string, DevStatus?][], o: Opt = {}) => {
  for (const [key, en, fr, fa, status] of items) add(`${module}:${key}`, type, group, n(en, fr, fa), { module, parent: module, status: status ?? 'planned', ...o });
};

/* ================================================================ core and shared services */
const core: [ModuleId, L3, DevStatus, string[]?][] = [
  ['platform', n('Tenants, subscriptions and entitlements', 'Clients, abonnements et droits', 'مشتریان، اشتراک و دسترسی ماژول‌ها'), 'functional-preview', ['tenant', 'subscription', 'entitlement']],
  ['identity', n('Identity and sign-in', 'Identité et connexion', 'هویت و ورود'), 'functional-preview', ['user', 'session']],
  ['company-core', n('Company core: organization, operational units, projects, portfolios, members, roles', 'Socle société : organisation, unités opérationnelles, projets, portefeuilles, membres, rôles', 'هسته‌ی شرکت: سازمان، واحدهای عملیاتی، پروژه، پورتفولیو، اعضا و نقش‌ها'), 'functional-preview', ['legal-entity', 'org-unit', 'operational-unit', 'project', 'portfolio', 'membership', 'role']],
  ['console', n('Owner console', 'Console propriétaire', 'کنسول مالک'), 'functional-preview'],
  ['workflow', n('Workflow and approvals', 'Workflows et approbations', 'گردش کار و تأیید'), 'functional-preview', ['approval-request', 'delegation', 'authority-rule']],
  ['library', n('Library: templates, checklists, forms, procedures and solution packs', 'Bibliothèque : modèles, check-lists, formulaires, procédures et packs', 'کتابخانه: الگو، چک‌لیست، فرم، رویه و بسته‌ی راه‌حل'), 'in-development', ['library-item', 'library-version']],
  ['forms', n('Forms engine', 'Moteur de formulaires', 'موتور فرم'), 'in-development', ['form-definition', 'form-submission']],
  ['staff', n('Staff services: personal requests, line managers, leave register', 'Services au personnel : demandes, responsables, registre des congés', 'خدمات کارکنان: درخواست شخصی، مدیر مستقیم، دفتر مرخصی'), 'in-development', ['leave-entry']],
  ['numbering', n('Numbering', 'Numérotation', 'شماره‌گذاری'), 'functional-preview', ['number-series', 'issued-number']],
  /* ADR-088, ADR-098: the gateway of statutory e-documents (Iran's tax system; later France's platforms) */
  ['edoc', n('Statutory e-documents gateway (manual export; direct connections off)', 'Passerelle des documents électroniques légaux (export manuel ; connexions directes désactivées)', 'دروازه‌ی اسناد الکترونیکی قانونی (خروجی دستی؛ اتصال مستقیم خاموش)'), 'functional-preview', ['e-document', 'e-document-batch']],
  ['notification', n('Notifications and e-mail', 'Notifications et e-mail', 'اعلان و ایمیل'), 'functional-preview', ['notification']],
  ['audit', n('Audit trail', "Piste d'audit", 'ردپای عملیات'), 'functional-preview', ['audit-event']],
  ['jobs', n('Background jobs and events', 'Tâches et événements', 'کارهای پس‌زمینه و رویدادها'), 'functional-preview'],
  ['documents', n('File storage and versions', 'Fichiers et versions', 'ذخیره و نسخه‌ی فایل'), 'foundation', ['file', 'file-version']],
  ['calendar', n('Calendars and time zones', 'Calendriers et fuseaux', 'تقویم و منطقه‌ی زمانی'), 'foundation'],
  ['fx', n('Currencies and exchange rates', 'Devises et taux de change', 'ارز و نرخ تبدیل'), 'foundation', ['exchange-rate']],
  ['localization', n('Localization framework', 'Cadre de localisation', 'چارچوب بومی‌سازی'), 'foundation'],
  ['search', n('Global search', 'Recherche globale', 'جست‌وجوی سراسری'), 'planned'],
  ['reporting', n('Reporting infrastructure', 'Infrastructure de reporting', 'زیرساخت گزارش'), 'planned'],
  ['import-export', n('Import and export services', "Services d'import et d'export", 'سرویس ورود و خروج داده'), 'foundation'],
  ['ai', n('PAX Intelligence infrastructure', 'Infrastructure PAX Intelligence', 'زیرساخت PAX هوش'), 'foundation'],
];
for (const [id, name, status, owns] of core) add(id, 'core-service', 'core', name, { module: id, status, owns });

/* ================================================================ 9.1 enterprise and organization */
add('company-management', 'business-module', 'enterprise', n('Advanced company management', 'Gestion avancée de l’entreprise', 'مدیریت پیشرفته‌ی شرکت'), {
  module: 'company-management', contexts: ['company', 'legal-entity', 'business-unit', 'portfolio'], owns: ['objective', 'kpi-definition', 'governance-record'], integrates: ['finance', 'portfolio'],
  summary: n('Strategy, objectives and KPIs, governance, processes, meetings and actions across companies.', 'Stratégie, objectifs et KPI, gouvernance, processus, réunions et actions.', 'راهبرد، اهداف و شاخص‌ها، حاکمیت، فرایندها، جلسات و اقدامات در سطح شرکت‌ها.'),
});
parts('company-management', 'enterprise', 'submodule', [
  ['strategy', 'Strategic planning', 'Planification stratégique', 'برنامه‌ریزی راهبردی'], ['okr', 'Objectives and KPIs', 'Objectifs et KPI', 'اهداف و شاخص‌ها'],
  ['bpm', 'Business process management', 'Gestion des processus', 'مدیریت فرایندهای سازمان'], ['governance', 'Corporate governance', "Gouvernance d'entreprise", 'حاکمیت شرکتی'],
  ['meetings', 'Meeting management', 'Gestion des réunions', 'مدیریت جلسات'], ['actions', 'Action tracking', 'Suivi des actions', 'پیگیری اقدامات'],
  ['reporting', 'Enterprise reporting', "Reporting d'entreprise", 'گزارش‌های سازمانی'], ['holding', 'Holding and multi-company management', 'Holding et multi-sociétés', 'هلدینگ و چندشرکتی'],
]);
add('portfolio', 'business-module', 'enterprise', n('Advanced portfolio management', 'Gestion avancée de portefeuille', 'مدیریت پیشرفته‌ی پورتفولیو'), {
  module: 'portfolio', contexts: ['company', 'legal-entity', 'portfolio'], owns: ['portfolio-scenario', 'portfolio-priority', 'benefit'], requires: ['company-core'],
  integrates: ['project-controls', 'manufacturing', 'power-generation', 'finance', 'risk'],
  summary: n('Dashboards, prioritization, capacity, budgets, scenarios and benefits over portfolios of projects, plants, factories or investments; KPIs come from the owning modules.', 'Tableaux de bord, priorisation, capacité, budgets, scénarios et bénéfices sur des portefeuilles de projets, centrales, usines ou investissements.', 'داشبورد، اولویت‌بندی، ظرفیت، بودجه، سناریو و منافع برای پورتفولیوی پروژه، نیروگاه، کارخانه یا سرمایه‌گذاری؛ شاخص‌ها از ماژول مالک می‌آیند.'),
});
parts('portfolio', 'enterprise', 'feature', [
  ['dashboard', 'Portfolio dashboard', 'Tableau de bord du portefeuille', 'داشبورد پورتفولیو'], ['alignment', 'Strategic alignment', 'Alignement stratégique', 'هم‌راستایی راهبردی'],
  ['prioritization', 'Investment prioritization', 'Priorisation des investissements', 'اولویت‌بندی سرمایه‌گذاری'], ['capacity', 'Resource and capacity planning', 'Ressources et capacité', 'برنامه‌ریزی منابع و ظرفیت'],
  ['budget', 'Budget allocation', 'Allocation budgétaire', 'تخصیص بودجه'], ['scenarios', 'Scenarios and what-if', 'Scénarios et simulations', 'سناریو و What-if'],
  ['optimization', 'Portfolio optimization', 'Optimisation du portefeuille', 'بهینه‌سازی پورتفولیو'], ['dependencies', 'Cross-project dependencies', 'Dépendances inter-projets', 'وابستگی بین پروژه‌ها'],
  ['benefits', 'Benefits realization', 'Réalisation des bénéfices', 'تحقق منافع'], ['risk', 'Portfolio risk analysis', 'Risques du portefeuille', 'تحلیل ریسک پورتفولیو'],
]);
add('correspondence', 'business-module', 'enterprise', n('Correspondence and secretariat', 'Courrier et secrétariat', 'مکاتبات و دبیرخانه'), {
  module: 'correspondence', contexts: OPS, owns: ['official-letter', 'register-entry', 'dispatch-record'], requires: ['numbering'], integrates: ['document-control', 'forms', 'project-controls'],
  summary: n('Official incoming and outgoing letters, registry numbers, dispatch and archive for every unit.', 'Courrier officiel entrant et sortant, numéros d’enregistrement, envoi et archivage.', 'نامه‌های رسمی وارده و صادره، شماره‌ی دبیرخانه، ارسال و بایگانی برای همه‌ی واحدها.'),
});

/* ================================================================ 9.2 finance */
add('finance', 'business-module', 'finance', n('Finance and accounting', 'Finance et comptabilité', 'مالی و حسابداری'), {
  module: 'finance', contexts: OPS, owns: ['journal-entry', 'ledger-account', 'invoice', 'payment', 'bank-transaction', 'cost-center', 'tax-code', 'fixed-asset-book'],
  requires: ['fx'], integrates: ['procurement', 'sales', 'inventory', 'hr', 'contracts', 'power-generation', 'trade', 'manufacturing'], status: 'foundation',
  summary: n('One accounting engine for every company, project, plant and factory, analysed by dimensions; country rules come from country packs.', 'Un moteur comptable pour toutes les sociétés, projets, centrales et usines, analysé par axes ; règles locales via les packs pays.', 'یک موتور حسابداری برای همه‌ی شرکت‌ها، پروژه‌ها، نیروگاه‌ها و کارخانه‌ها با ابعاد تحلیلی؛ قواعد هر کشور از بسته‌ی کشور.'),
});
parts('finance', 'finance', 'submodule', [
  ['gl', 'General ledger', 'Comptabilité générale', 'دفتر کل'], ['ap', 'Accounts payable', 'Fournisseurs', 'حساب‌های پرداختنی'], ['ar', 'Accounts receivable', 'Clients', 'حساب‌های دریافتنی'],
  ['cost', 'Cost accounting', 'Comptabilité analytique', 'حسابداری بهای تمام‌شده'], ['analytical', 'Analytical dimensions', 'Axes analytiques', 'ابعاد تحلیلی'],
  ['treasury', 'Treasury and cash', 'Trésorerie', 'خزانه‌داری و نقدینگی'], ['banking', 'Banking and reconciliation', 'Banque et rapprochement', 'بانک و مغایرت‌گیری'],
  ['budgeting', 'Budgeting and forecasting', 'Budget et prévisions', 'بودجه و پیش‌بینی'], ['fixed-assets', 'Fixed assets', 'Immobilisations', 'دارایی‌های ثابت'],
  ['consolidation', 'Financial consolidation', 'Consolidation', 'تلفیق صورت‌های مالی'], ['tax', 'Tax and VAT', 'Fiscalité et TVA', 'مالیات و ارزش افزوده'],
  ['reporting', 'Financial reporting', 'États financiers', 'گزارش‌های مالی'], ['fpa', 'Planning and analysis (FP&A)', 'Pilotage financier (FP&A)', 'برنامه‌ریزی و تحلیل مالی'],
  ['investment', 'Investment analysis (IRR, NPV, payback)', 'Analyse d’investissement (TRI, VAN)', 'تحلیل سرمایه‌گذاری (IRR، NPV، بازگشت)'],
  ['multi-currency', 'Multi-currency and exchange differences', 'Multidevise et écarts de change', 'چندارزی و تسعیر'],
  ['landed-cost', 'Landed cost', 'Coût de revient rendu', 'قیمت تمام‌شده‌ی وارداتی (Landed Cost)'], ['credit', 'Customer and supplier credit', 'Crédit clients et fournisseurs', 'اعتبار مشتری و تأمین‌کننده'],
  ['working-capital', 'Working capital and cash forecast', 'BFR et prévision de trésorerie', 'سرمایه در گردش و پیش‌بینی نقد'],
]);

/* ================================================================ 9.3 projects and engineering */
add('project-controls', 'business-module', 'projects', n('Project controls and scheduling', 'Contrôle de projet et planification', 'کنترل پروژه و زمان‌بندی'), {
  module: 'project-controls', contexts: ['project', 'portfolio'], owns: ['schedule', 'activity', 'baseline', 'progress-point', 'project-resource', 'cost-account', 'change-request', 'weekly-plan'],
  requires: ['company-core'], integrates: ['site', 'engineering', 'procurement', 'contracts', 'finance', 'correspondence', 'forms', 'risk'], status: 'functional-preview',
  summary: n('Schedules (CPM), baselines, progress, resources, cost and EVM, changes, look-ahead and reports; does not own procurement, documents or accounting.', 'Plannings (CPM), références, avancement, ressources, coûts et EVM, modifications, look-ahead et rapports.', 'برنامه‌ی زمانی (CPM)، مبنا، پیشرفت، منابع، هزینه و EVM، تغییرات، Look-ahead و گزارش؛ مالک خرید، مدارک یا حسابداری نیست.'),
});
parts('project-controls', 'projects', 'submodule', [
  ['scheduling', 'Scheduling (CPM, calendars, network)', 'Planification (CPM, calendriers)', 'زمان‌بندی (CPM، تقویم، شبکه)', 'functional-preview'],
  ['progress', 'Progress measurement and weights', 'Mesure de l’avancement', 'اندازه‌گیری پیشرفت و وزن‌دهی', 'functional-preview'],
  ['baselines', 'Baselines and variance', 'Références et écarts', 'مبنا و انحراف', 'functional-preview'],
  ['resources', 'Resources and levelling', 'Ressources et nivellement', 'منابع و تسطیح', 'functional-preview'],
  ['cost', 'Cost control and EVM', 'Maîtrise des coûts et EVM', 'کنترل هزینه و EVM', 'functional-preview'],
  ['changes', 'Change management', 'Gestion des modifications', 'مدیریت تغییرات', 'functional-preview'],
  ['lookahead', 'Look-ahead and weekly plans (PPC)', 'Look-ahead et plans hebdomadaires', 'Look-ahead و برنامه‌ی هفتگی', 'functional-preview'],
  ['quality', 'Schedule quality (DCMA-14)', 'Qualité du planning (DCMA-14)', 'کیفیت برنامه (DCMA-14)', 'functional-preview'],
  ['reporting', 'Monthly report and periods', 'Rapport mensuel et périodes', 'گزارش ماهانه و دوره‌ها', 'functional-preview'],
  ['io', 'P6, MS Project and Excel exchange', 'Échanges P6, MS Project, Excel', 'تبادل P6، MS Project و اکسل', 'functional-preview'],
  ['delay', 'Claims and delay analysis', 'Réclamations et analyse des retards', 'ادعا و تحلیل تأخیر'],
  ['schedule-risk', 'Schedule risk (Monte Carlo)', 'Risque planning (Monte-Carlo)', 'ریسک برنامه (مونت‌کارلو)'],
  ['closeout', 'Project closeout', 'Clôture de projet', 'بستن پروژه'],
]);
add('engineering', 'business-module', 'projects', n('Engineering management', "Gestion de l'ingénierie", 'مدیریت مهندسی'), {
  module: 'engineering', contexts: ['project', ...PLANTS, 'company'], owns: ['engineering-deliverable', 'mdr-line', 'design-review'], integrates: ['document-control', 'project-controls', 'procurement'],
});
parts('engineering', 'projects', 'feature', [
  ['mdr', 'Master deliverables register', 'Registre des livrables', 'فهرست مدارک مهندسی (MDR)'], ['progress', 'Engineering progress', 'Avancement ingénierie', 'پیشرفت مهندسی'],
  ['reviews', 'Design reviews and comments', 'Revues de conception', 'بازبینی و نظرات طراحی'], ['interfaces', 'Interface management', 'Gestion des interfaces', 'مدیریت Interface'],
  ['tq', 'Technical queries', 'Questions techniques', 'پرسش‌های فنی (TQ)'],
]);
add('document-control', 'business-module', 'projects', n('Document control', 'Gestion documentaire', 'کنترل مدارک'), {
  module: 'document-control', contexts: OPS, owns: ['controlled-document', 'document-revision', 'transmittal', 'review-cycle'], requires: ['documents', 'numbering'], integrates: ['engineering', 'correspondence', 'forms'],
  summary: n('Controlled documents and revisions, transmittals, review cycles and client codes (ISO 19650 practice), for projects and operations.', 'Documents contrôlés et révisions, transmissions, cycles de revue (pratique ISO 19650).', 'مدارک کنترل‌شده و ویرایش‌ها، ترانسمیتال، چرخه‌ی بازبینی و کد کارفرما (روش ISO 19650)، برای پروژه و بهره‌برداری.'),
});
add('site', 'business-module', 'projects', n('Construction and daily site reporting', 'Chantier et rapports journaliers', 'اجرا و گزارش روزانه‌ی کارگاه'), {
  module: 'site', contexts: ['project', ...PLANTS], owns: ['daily-report', 'quantity-record', 'site-diary', 'commissioning-record'], integrates: ['project-controls', 'contracts', 'hse-quality', 'hr', 'equipment'], status: 'functional-preview',
});
parts('site', 'projects', 'feature', [
  ['daily', 'Daily site reports', 'Rapports journaliers', 'گزارش روزانه'], ['quantities', 'Quantity tracking', 'Suivi des quantités', 'ردیابی مقادیر'],
  ['commissioning', 'Commissioning and handover', 'Mise en service et réception', 'راه‌اندازی و تحویل'], ['punch', 'Punch lists', 'Listes de réserves', 'فهرست نواقص'],
]);
add('contracts', 'business-module', 'supply-chain', n('Contracts and commercial management', 'Contrats et gestion commerciale', 'قرارداد و مدیریت بازرگانی پیمان'), {
  module: 'contracts', contexts: OPS, owns: ['contract', 'contract-item', 'progress-billing', 'variation', 'claim', 'guarantee'], integrates: ['project-controls', 'site', 'finance', 'procurement', 'sales', 'power-generation'],
});
parts('contracts', 'supply-chain', 'feature', [
  ['billing', 'Progress billing and certificates', 'Situations de travaux', 'صورت‌وضعیت'], ['claims', 'Claims management', 'Réclamations', 'مدیریت ادعا'],
  ['guarantees', 'Bonds and guarantees', 'Cautions et garanties', 'ضمانت‌نامه‌ها'], ['price-lists', 'Official price lists (Iran)', 'Bordereaux officiels (Iran)', 'فهرست‌بهای رسمی (ایران)'],
]);
add('subcontracts', 'business-module', 'supply-chain', n('Subcontractor management', 'Sous-traitance', 'مدیریت پیمانکاران جزء'), {
  module: 'subcontracts', contexts: ['project', ...PLANTS], owns: ['subcontract', 'subcontract-certificate'], integrates: ['contracts', 'site', 'finance'],
});

/* ================================================================ 9.4 supply chain and commerce */
add('procurement', 'business-module', 'supply-chain', n('Procurement and supplier management', 'Achats et fournisseurs', 'خرید و مدیریت تأمین‌کنندگان'), {
  module: 'procurement', contexts: OPS, owns: ['purchase-requisition', 'rfq', 'purchase-order', 'supplier', 'supplier-evaluation', 'expediting-record'],
  integrates: ['inventory', 'finance', 'project-controls', 'sales', 'trade', 'forms'],
});
parts('procurement', 'supply-chain', 'feature', [
  ['requisitions', 'Purchase requisitions', "Demandes d'achat", 'درخواست خرید'], ['rfq', 'RFQ and tendering', 'Appels d’offres', 'استعلام و مناقصه'],
  ['comparison', 'Quotation comparison', 'Comparaison des offres', 'مقایسه‌ی پیشنهادها'], ['orders', 'Purchase orders and contracts', 'Commandes et contrats', 'سفارش و قرارداد خرید'],
  ['framework', 'Framework agreements', 'Accords-cadres', 'قراردادهای چارچوبی'], ['suppliers', 'Supplier master, qualification and evaluation', 'Fournisseurs : référencement et évaluation', 'تأمین‌کنندگان: صلاحیت و ارزیابی'],
  ['expediting', 'Expediting', 'Relance (expediting)', 'پیگیری ساخت و ارسال (Expediting)'], ['matching', 'Three-way matching', 'Rapprochement à trois voies', 'تطبیق سه‌طرفه'],
  ['back-to-back', 'Purchase-to-order and back-to-back', 'Achat à la commande et back-to-back', 'خرید برای سفارش و Back-to-Back'], ['returns', 'Purchase returns and supplier claims', 'Retours et réclamations fournisseurs', 'مرجوعی و ادعا از تأمین‌کننده'],
]);
add('inventory', 'business-module', 'supply-chain', n('Inventory, warehouse and distribution', 'Stocks, entrepôts et distribution', 'انبار، موجودی و توزیع'), {
  module: 'inventory', contexts: ['company', 'legal-entity', 'warehouse', 'distribution-center', 'factory', 'site', 'project', 'branch', 'store'], owns: ['item', 'stock-movement', 'stock-reservation', 'lot', 'serial-number', 'warehouse-location'],
  integrates: ['procurement', 'sales', 'manufacturing', 'finance', 'trade', 'equipment'],
  summary: n('One stock ledger: movements, locations, lots and serials, reservations, transfers, counts; legal ownership, physical place and status kept apart.', 'Un seul registre de stock : mouvements, emplacements, lots, réservations ; propriété, lieu et statut distincts.', 'یک دفتر موجودی: حرکت، محل، Lot و سریال، رزرو، انتقال و شمارش؛ مالکیت، محل فیزیکی و وضعیت جدا از هم.'),
});
parts('inventory', 'supply-chain', 'feature', [
  ['multi-warehouse', 'Multi-warehouse and locations', 'Multi-entrepôts et emplacements', 'چند انبار و محل'], ['lots', 'Lots, serials and expiry', 'Lots, séries et péremption', 'Lot، سریال و تاریخ انقضا'],
  ['barcode', 'Barcode and QR', 'Code-barres et QR', 'بارکد و QR'], ['counts', 'Stocktaking and adjustments', 'Inventaires et ajustements', 'انبارگردانی و تعدیل'],
  ['replenishment', 'Reorder points and safety stock', 'Points de commande et stock de sécurité', 'نقطه‌ی سفارش و موجودی اطمینان'], ['analysis', 'ABC/XYZ, turnover, slow and dead stock', 'ABC/XYZ, rotation, stock dormant', 'ABC/XYZ، گردش و کالای راکد'],
  ['consignment', 'Consignment and third-party stock', 'Dépôt-vente et stock de tiers', 'کالای امانی و متعلق به دیگران'], ['in-transit', 'Goods in transit', 'Marchandises en transit', 'کالای در راه'],
  ['distribution', 'Pick, pack, ship and delivery', 'Préparation, expédition et livraison', 'برداشت، بسته‌بندی، ارسال و تحویل'], ['pod', 'Proof of delivery and returns', 'Preuve de livraison et retours', 'رسید تحویل و مرجوعی'],
  ['forecast', 'Demand forecasting', 'Prévision de la demande', 'پیش‌بینی تقاضا'], ['traceability', 'Material traceability', 'Traçabilité matière', 'ردیابی مواد'],
]);
add('sales', 'business-module', 'supply-chain', n('Sales and CRM', 'Ventes et CRM', 'فروش و مدیریت مشتری'), {
  module: 'sales', contexts: TRADE, owns: ['lead', 'opportunity', 'customer', 'quotation', 'sales-order', 'price-list', 'sales-return', 'commission'],
  integrates: ['inventory', 'finance', 'procurement', 'contracts', 'trade'],
});
parts('sales', 'supply-chain', 'feature', [
  ['crm', 'Leads, opportunities and pipeline', 'Prospects, opportunités et pipeline', 'سرنخ، فرصت و قیف فروش'], ['customers', 'Customer master, segments and credit limits', 'Clients, segments et encours', 'مشتریان، دسته‌بندی و سقف اعتبار'],
  ['quotations', 'Quotations and proforma invoices', 'Devis et proformas', 'پیش‌فاکتور و Proforma'], ['orders', 'Sales orders, partial delivery and backorders', 'Commandes, livraisons partielles, reliquats', 'سفارش فروش، تحویل جزئی و معوق'],
  ['pricing', 'Price lists, discounts and margin control', 'Tarifs, remises et contrôle de marge', 'فهرست قیمت، تخفیف و کنترل حاشیه سود'], ['returns', 'Returns, credit notes and refunds', 'Retours, avoirs et remboursements', 'مرجوعی، اعتبار و بازپرداخت'],
  ['commissions', 'Commissions and targets', 'Commissions et objectifs', 'پورسانت و هدف فروش'], ['forecast', 'Sales forecasting', 'Prévisions des ventes', 'پیش‌بینی فروش'],
  ['after-sales', 'After-sales service and warranty', 'SAV et garantie', 'خدمات پس از فروش و گارانتی'],
  ['agency', 'Commercial agency and dealers', 'Agence commerciale et revendeurs', 'نمایندگی و شبکه‌ی فروشندگان'],
]);

/* ================================================================ 9.5 manufacturing and industrial operations */
add('manufacturing', 'business-module', 'manufacturing', n('Manufacturing', 'Production', 'تولید'), {
  module: 'manufacturing', contexts: ['factory', 'production-line', 'process-plant', 'company', 'legal-entity'], owns: ['bom', 'routing', 'work-center', 'production-order', 'batch', 'recipe'],
  requires: ['inventory'], integrates: ['procurement', 'finance', 'equipment', 'hse-quality', 'sales'],
  summary: n('Discrete, batch and process: BOM and recipes, routings, MPS/MRP, work orders, shop floor, traceability, scrap, OEE and costing through finance.', 'Discret, lot et procédé : nomenclatures, gammes, PDP/MRP, OF, atelier, traçabilité, rebuts, TRS.', 'گسسته، بچ و فرایندی: BOM و فرمول، مسیر تولید، MPS و MRP، دستور تولید، کارگاه، ردیابی، ضایعات، OEE و بهای تمام‌شده از مالی.'),
});
parts('manufacturing', 'manufacturing', 'feature', [
  ['planning', 'Production planning and MPS', 'Planification et PDP', 'برنامه‌ریزی تولید و MPS'], ['mrp', 'MRP and capacity', 'MRP et capacité', 'MRP و ظرفیت'],
  ['bom', 'BOM and routings', 'Nomenclatures et gammes', 'BOM و مسیر تولید'], ['orders', 'Work orders and shop floor', 'Ordres de fabrication et atelier', 'دستور تولید و کارگاه'],
  ['traceability', 'Batch and serial traceability', 'Traçabilité lots et séries', 'ردیابی بچ و سریال'], ['scrap', 'Scrap and waste', 'Rebuts et déchets', 'ضایعات'],
  ['oee', 'OEE', 'TRS (OEE)', 'OEE'], ['costing', 'Production costing', 'Coût de production', 'بهای تمام‌شده‌ی تولید'], ['quality', 'Production quality', 'Qualité production', 'کیفیت تولید'],
]);
add('equipment', 'business-module', 'manufacturing', n('Assets, maintenance and reliability (EAM/CMMS)', 'Actifs, maintenance et fiabilité (GMAO)', 'دارایی، نگهداری و قابلیت اطمینان (EAM/CMMS)'), {
  module: 'equipment', contexts: [...PLANTS, 'warehouse', 'company', 'project'], owns: ['asset', 'equipment', 'maintenance-work-order', 'maintenance-plan', 'failure-record'],
  integrates: ['inventory', 'procurement', 'finance', 'hse-quality', 'power-generation', 'manufacturing'],
});
parts('equipment', 'manufacturing', 'feature', [
  ['registry', 'Asset registry and hierarchy', 'Registre et arborescence des actifs', 'ثبت و سلسله‌مراتب دارایی'], ['work-orders', 'Maintenance work orders', 'Ordres de travail', 'دستور کار نگهداری'],
  ['preventive', 'Preventive maintenance', 'Maintenance préventive', 'نگهداری پیشگیرانه'], ['reliability', 'Reliability management', 'Fiabilité', 'قابلیت اطمینان'],
  ['spares', 'Spare parts', 'Pièces de rechange', 'قطعات یدکی'],
]);
add('energy', 'business-module', 'manufacturing', n('Energy management and sustainability', 'Énergie et durabilité', 'مدیریت انرژی و پایداری'), {
  module: 'energy', contexts: [...PLANTS, 'company', 'portfolio'], owns: ['energy-meter-reading', 'emission-record', 'carbon-inventory'], integrates: ['manufacturing', 'equipment', 'hse-quality'],
});

/* ================================================================ 9.6 people */
add('hr', 'business-module', 'people', n('Human resources and payroll', 'Ressources humaines et paie', 'منابع انسانی و حقوق'), {
  module: 'hr', contexts: OPS, owns: ['employee', 'position', 'attendance', 'timesheet', 'leave', 'payroll-run', 'training-record'],
  integrates: ['finance', 'forms', 'site', 'project-controls'],
  summary: n('Employees, positions, attendance, leave, timesheets, payroll (rules from country packs), training and performance.', 'Salariés, postes, présence, congés, temps, paie (règles par pays), formation, performance.', 'کارکنان، سمت‌ها، حضور، مرخصی، کارکرد، حقوق (قواعد از بسته‌ی کشور)، آموزش و ارزیابی.'),
});
parts('hr', 'people', 'feature', [
  ['employees', 'Employees and positions', 'Salariés et postes', 'کارکنان و سمت‌ها'], ['recruitment', 'Recruitment', 'Recrutement', 'جذب و استخدام'],
  ['attendance', 'Attendance and timesheets', 'Présence et feuilles de temps', 'حضور و کارکرد'], ['leave', 'Leave', 'Congés', 'مرخصی'], ['payroll', 'Payroll', 'Paie', 'حقوق و دستمزد'],
  ['compensation', 'Compensation and benefits', 'Rémunération et avantages', 'جبران خدمت و مزایا'], ['training', 'Training and competency', 'Formation et compétences', 'آموزش و صلاحیت'],
  ['performance', 'Performance management', 'Gestion de la performance', 'ارزیابی عملکرد'], ['planning', 'Workforce planning', 'Planification des effectifs', 'برنامه‌ریزی نیروی کار'], ['self-service', 'Employee self-service', 'Libre-service salarié', 'خدمات خود کارمند'],
]);

/* ================================================================ 9.7 QHSE and risk */
add('hse-quality', 'business-module', 'qhse', n('Quality, health, safety and environment', 'Qualité, santé, sécurité et environnement', 'کیفیت، بهداشت، ایمنی و محیط زیست'), {
  module: 'hse-quality', contexts: OPS, owns: ['incident', 'inspection', 'permit-to-work', 'capa', 'audit-finding', 'environmental-record'],
  integrates: ['risk', 'hr', 'site', 'equipment', 'forms', 'document-control'], status: 'in-development',
});
parts('hse-quality', 'qhse', 'submodule', [
  ['incidents', 'Incidents, near misses and investigations', 'Incidents, presqu’accidents et enquêtes', 'حادثه، شبه‌حادثه و بررسی'], ['risk-assessment', 'Occupational risk assessment and JSA', 'Évaluation des risques et JSA', 'ارزیابی ریسک شغلی و JSA'],
  ['ptw', 'Permit to work and LOTO', 'Permis de travail et consignation', 'مجوز کار و LOTO'], ['inspections', 'Inspections and audits', 'Inspections et audits', 'بازرسی و ممیزی'],
  ['capa', 'Corrective and preventive actions', 'Actions correctives et préventives', 'اقدام اصلاحی و پیشگیرانه'], ['contractor', 'Contractor safety', 'Sécurité des entreprises extérieures', 'ایمنی پیمانکاران'],
  ['emergency', 'Emergency preparedness', 'Préparation aux urgences', 'آمادگی در شرایط اضطراری'], ['exposure', 'Occupational exposure', 'Exposition professionnelle', 'مواجهه‌ی شغلی'],
  ['environment', 'Environmental aspects, waste, water, emissions', 'Aspects environnementaux, déchets, eau, émissions', 'جنبه‌های محیط زیستی، پسماند، آب و انتشار'], ['carbon', 'Carbon accounting', 'Bilan carbone', 'حسابداری کربن'],
]);
/* QA/QC is its own module (ADR-049): quality is not a part of safety */
add('quality', 'business-module', 'qhse', n('Quality assurance and control (QA/QC)', 'Assurance et contrôle qualité (QA/QC)', 'کنترل و تضمین کیفیت (QA/QC)'), {
  module: 'quality', contexts: OPS, owns: ['itp', 'inspection-request', 'ncr', 'punch-item', 'quality-checklist', 'quality-audit', 'receiving-inspection'],
  integrates: ['hse-quality', 'site', 'procurement', 'document-control', 'project-controls'], status: 'in-development',
});
parts('quality', 'qhse', 'submodule', [
  ['itp', 'Inspection and test plans, hold and witness points', 'Plans d’inspection et d’essais, points d’arrêt et témoins', 'برنامه‌ی بازرسی و آزمون، نقطه‌های توقف و شاهد', 'in-development'],
  ['ncr', 'Non-conformance reports', 'Rapports de non-conformité', 'گزارش عدم انطباق', 'in-development'],
  ['punch', 'Punch lists', 'Listes de réserves', 'فهرست نواقص', 'in-development'],
  ['checklists', 'Quality checklists and templates', 'Listes de contrôle qualité et modèles', 'چک‌لیست‌ها و الگوهای کیفیت', 'in-development'],
  ['audits', 'Quality audits (ISO 9001)', 'Audits qualité (ISO 9001)', 'ممیزی کیفیت (ISO 9001)', 'in-development'],
  ['supplier-quality', 'Receiving inspection and supplier quality', 'Contrôle à réception et qualité fournisseurs', 'بازرسی دریافت و کیفیت تأمین‌کنندگان', 'in-development'],
]);
add('risk', 'business-module', 'qhse', n('Risk and process safety', 'Risques et sécurité des procédés', 'ریسک و ایمنی فرایند'), {
  module: 'risk', contexts: [...PLANTS, 'project', 'company', 'portfolio'], owns: ['risk-register-entry', 'hazop-study', 'hazid-study', 'lopa-scenario', 'sil-assessment', 'bowtie', 'moc', 'pssr', 'recommendation'],
  integrates: ['hse-quality', 'document-control', 'equipment', 'project-controls'],
  summary: n('Professional study worksheets (IEC 61882 HAZOP, LOPA, SIL, bow-tie…), recommendations to closure, revalidation; no unvalidated result is presented as engineering truth.', 'Feuilles d’étude professionnelles (HAZOP CEI 61882, LOPA, SIL, nœud papillon…), recommandations, revalidation.', 'کاربرگ حرفه‌ای مطالعات (HAZOP طبق IEC 61882، LOPA، SIL، Bow-Tie…)، توصیه تا بستن، بازاعتبارسنجی؛ هیچ نتیجه‌ی اعتبارنیافته نتیجه‌ی مهندسی معرفی نمی‌شود.'),
});
parts('risk', 'qhse', 'feature', [
  ['register', 'Risk register', 'Registre des risques', 'ثبت ریسک'], ['hazid', 'HAZID', 'HAZID', 'HAZID'], ['hazop', 'HAZOP', 'HAZOP', 'HAZOP'], ['what-if', 'What-if analysis', 'Analyse What-if', 'تحلیل What-if'],
  ['fmea', 'FMEA / FMECA', 'AMDE / AMDEC', 'FMEA / FMECA'], ['bowtie', 'Bow-tie and barriers', 'Nœud papillon et barrières', 'Bow-Tie و موانع'], ['fta', 'Fault tree analysis', "Arbre de défaillances", 'درخت خطا (FTA)'],
  ['eta', 'Event tree analysis', "Arbre d'événements", 'درخت رویداد (ETA)'], ['lopa', 'LOPA', 'LOPA', 'LOPA'], ['sil', 'SIL assessment', 'Évaluation SIL', 'ارزیابی SIL'],
  ['sce', 'Safety critical elements', 'Éléments critiques de sécurité', 'اجزای حیاتی ایمنی'], ['moc', 'Management of change', 'Gestion des modifications', 'مدیریت تغییر'],
  ['pssr', 'Pre-startup safety review', 'Revue de sécurité avant démarrage', 'بازبینی ایمنی پیش از راه‌اندازی'], ['mi', 'Mechanical integrity', 'Intégrité mécanique', 'یکپارچگی مکانیکی'],
  ['psi', 'Process safety information and indicators', 'Informations et indicateurs sécurité procédés', 'اطلاعات و شاخص‌های ایمنی فرایند'],
]);
add('risk:qra', 'add-on', 'qhse', n('Quantitative risk studies (QRA)', 'Études quantitatives de risques (QRA)', 'مطالعات کمی ریسک (QRA)'), {
  module: 'risk', parent: 'risk', contexts: [...PLANTS, 'project'],
  summary: n('Individual and societal risk, consequence, fire, explosion and toxic dispersion modelling, contours, Monte Carlo, ALARP: only with validated engines or licensed external tools.', 'Risque individuel et sociétal, modélisation des conséquences, contours, Monte-Carlo, ALARP : moteurs validés ou outils sous licence.', 'ریسک فردی و اجتماعی، مدل‌سازی پیامد، آتش، انفجار و پخش سمی، کانتور، مونت‌کارلو، ALARP: فقط با موتور معتبر یا ابزار دارای مجوز.'),
});

/* ================================================================ 9.8 intelligence */
add('analytics', 'business-module', 'intelligence', n('Business intelligence and advanced analytics', 'BI et analytique avancée', 'هوش تجاری و تحلیل پیشرفته'), {
  module: 'analytics', contexts: 'any', owns: ['dashboard-definition', 'report-definition'], requires: ['reporting'],
});
add('ai:ask', 'add-on', 'intelligence', n('Ask PAX', 'Ask PAX', 'Ask PAX'), {
  module: 'ai', parent: 'ai', status: 'foundation',
  summary: n('Questions and drafts within the user’s permissions, context and subscription (ADR-019); never final approvals, payments or deletions.', 'Questions et brouillons dans les droits, le contexte et l’abonnement de l’utilisateur (ADR-019).', 'پرسش و پیش‌نویس در محدوده‌ی مجوز، Context و اشتراک کاربر (ADR-019)؛ هرگز تأیید نهایی، پرداخت یا حذف.'),
});

/* ================================================================ industry extensions (amendment 10, 11; trading 5, 9, 11) */
add('power-generation', 'industry-extension', 'industry', n('Power generation management', 'Gestion de la production d’électricité', 'مدیریت تولید و فروش برق'), {
  module: 'power-generation', contexts: ['power-plant', 'portfolio', 'company', 'legal-entity'], industries: ['solar', 'wind', 'hydro', 'thermal', 'storage'],
  owns: ['plant-technical-data', 'meter-reading', 'energy-production', 'grid-injection', 'ppa', 'tariff', 'energy-invoice', 'settlement', 'curtailment', 'production-forecast'],
  integrates: ['finance', 'contracts', 'equipment', 'inventory', 'hse-quality', 'portfolio', 'project-controls'],
  summary: n('Operating plants without fake projects: metering, production and losses, PPA and tariffs, energy billing and settlement, PR, yield, availability, investor reporting.', 'Centrales en exploitation sans faux projets : comptage, production, PPA et tarifs, facturation, PR, disponibilité, reporting investisseurs.', 'نیروگاه‌های در بهره‌برداری بدون پروژه‌ی ساختگی: کنتور، تولید و تلفات، PPA و تعرفه، صورتحساب و تسویه، PR، بازده، دسترس‌پذیری و گزارش سرمایه‌گذار.'),
});
parts('power-generation', 'industry', 'feature', [
  ['registry', 'Plant registry and technical data', 'Registre des centrales', 'ثبت نیروگاه و مشخصات فنی'], ['metering', 'Metering, injection and consumption', 'Comptage, injection et consommation', 'کنتور، تزریق به شبکه و مصرف داخلی'],
  ['performance', 'Performance ratio, yield, capacity factor, availability', 'PR, productible, facteur de charge, disponibilité', 'PR، بازده ویژه، ضریب ظرفیت و دسترس‌پذیری'], ['losses', 'Losses and curtailment', 'Pertes et écrêtement', 'تلفات و محدودسازی شبکه'],
  ['ppa', 'PPA and tariff management', 'Contrats d’achat (PPA) et tarifs', 'PPA و تعرفه'], ['billing', 'Energy billing and settlement', 'Facturation et règlement de l’énergie', 'صورتحساب انرژی و تسویه'],
  ['forecast', 'Production and revenue forecasting', 'Prévision de production et de revenus', 'پیش‌بینی تولید و درآمد'], ['investment', 'IRR, NPV, LCOE and payback', 'TRI, VAN, LCOE et retour', 'IRR، NPV، LCOE و دوره‌ی بازگشت'],
  ['certificates', 'Energy certificates', "Garanties d'origine", 'گواهی‌های انرژی'], ['investor', 'Investor reporting', 'Reporting investisseurs', 'گزارش سرمایه‌گذاران'],
]);
add('trade', 'industry-extension', 'industry', n('International trade management', 'Gestion du commerce international', 'مدیریت بازرگانی بین‌المللی'), {
  module: 'trade', contexts: TRADE, industries: ['trading', 'import-export', 'distribution'],
  owns: ['shipment', 'container', 'trade-document', 'customs-reference', 'letter-of-credit', 'incoterm-term', 'hs-classification'],
  requires: ['procurement'], integrates: ['sales', 'inventory', 'finance', 'contracts'],
  summary: n('Import and export: Incoterms (rule version and place), shipments and containers, forwarders, trade documents, customs references, HS codes, letters of credit; rules per country pack, no compliance claim without expert validation.', 'Import et export : Incoterms, expéditions, conteneurs, transitaires, documents, douane, codes SH, crédits documentaires.', 'واردات و صادرات: اینکوترمز (نسخه و محل)، محموله و کانتینر، فورواردر، اسناد تجاری، ترخیص، کد HS، اعتبار اسنادی؛ قواعد از بسته‌ی کشور، بدون ادعای انطباق پیش از اعتبارسنجی.'),
});
parts('trade', 'industry', 'feature', [
  ['import', 'Import management', 'Gestion des importations', 'مدیریت واردات'], ['export', 'Export management', 'Gestion des exportations', 'مدیریت صادرات'],
  ['incoterms', 'Incoterms', 'Incoterms', 'اینکوترمز'], ['shipments', 'Shipments, containers and tracking', 'Expéditions, conteneurs et suivi', 'محموله، کانتینر و ردیابی'],
  ['documents', 'Trade documents (invoice, packing list, B/L, AWB, CMR, origin)', 'Documents commerciaux (facture, colisage, connaissement…)', 'اسناد تجاری (فاکتور، Packing List، بارنامه، گواهی مبدأ)'],
  ['customs', 'Customs clearance, HS codes, duties', 'Dédouanement, codes SH, droits', 'ترخیص، کد HS و حقوق گمرکی'], ['finance', 'Letters of credit, collections, guarantees', 'Crédits documentaires, remises, garanties', 'اعتبار اسنادی، برات و ضمانت‌نامه'],
  ['compliance', 'Trade compliance and restrictions', 'Conformité et restrictions', 'انطباق تجاری و محدودیت‌ها'],
]);
add('retail', 'industry-extension', 'industry', n('Retail, POS and e-commerce', 'Commerce de détail, caisse et e-commerce', 'خرده‌فروشی، صندوق فروش و فروشگاه اینترنتی'), {
  module: 'retail', contexts: ['store', 'branch', 'company', 'warehouse'], industries: ['retail'], owns: ['pos-ticket', 'loyalty-account', 'gift-card', 'online-order'],
  requires: ['sales', 'inventory'], integrates: ['finance'],
});
parts('retail', 'industry', 'feature', [
  ['pos', 'Point of sale', 'Point de vente', 'صندوق فروش (POS)'], ['stores', 'Multi-store management', 'Multi-magasins', 'چند فروشگاه'], ['loyalty', 'Loyalty and gift cards', 'Fidélité et cartes cadeaux', 'باشگاه مشتریان و کارت هدیه'],
  ['ecommerce', 'Online store and marketplaces', 'Boutique en ligne et places de marché', 'فروشگاه اینترنتی و Marketplace'], ['omnichannel', 'Omnichannel inventory', 'Stock omnicanal', 'موجودی چندکاناله'],
]);
add('tender', 'industry-extension', 'industry', n('Tendering and estimating', 'Appels d’offres et chiffrage', 'مناقصه و برآورد'), {
  contexts: ['company', 'legal-entity', 'project'], industries: ['epc', 'construction'], integrates: ['contracts', 'project-controls', 'procurement'],
  summary: n('Bids on official price lists (oil, buildings…), item-wise and lump sum; built last, together with the owner (ADR-036).', 'Offres sur bordereaux officiels, au détail ou au forfait ; construit en dernier avec le propriétaire (ADR-036).', 'پیشنهاد قیمت بر اساس فهرست‌بهای رسمی (نفت، ابنیه…)، آیتمی و مقطوع؛ آخر از همه و با مالک ساخته می‌شود (ADR-036).'),
});

/* ================================================================ suites and industry templates (amendment 23; trading 16) */
const suite = (key: string, type: 'business-suite' | 'industry-suite', name: L3, includes: string[], industries?: string[]) =>
  add(`suite:${key}`, type, type === 'industry-suite' ? 'industry' : 'enterprise', name, { includes, industries, status: 'planned' });
suite('finance', 'business-suite', n('PAX Finance Suite', 'PAX Finance', 'مجموعه‌ی مالی PAX'), ['finance']);
suite('projects', 'business-suite', n('PAX Project Management Suite', 'PAX Gestion de projets', 'مجموعه‌ی مدیریت پروژه PAX'), ['project-controls', 'site', 'document-control', 'correspondence']);
suite('supply-chain', 'business-suite', n('PAX Supply Chain Suite', 'PAX Chaîne logistique', 'مجموعه‌ی زنجیره‌ی تأمین PAX'), ['procurement', 'inventory', 'sales']);
suite('manufacturing', 'business-suite', n('PAX Manufacturing Suite', 'PAX Production', 'مجموعه‌ی تولید PAX'), ['manufacturing', 'inventory', 'equipment']);
suite('people', 'business-suite', n('PAX Human Resources Suite', 'PAX Ressources humaines', 'مجموعه‌ی منابع انسانی PAX'), ['hr']);
suite('qhse', 'business-suite', n('PAX QHSE Suite', 'PAX QHSE', 'مجموعه‌ی QHSE PAX'), ['hse-quality', 'risk']);
suite('process-safety', 'business-suite', n('PAX Process Safety Suite', 'PAX Sécurité des procédés', 'مجموعه‌ی ایمنی فرایند PAX'), ['risk', 'document-control']);
suite('renewables', 'industry-suite', n('PAX for Renewable Energy', 'PAX pour les énergies renouvelables', 'PAX برای انرژی‌های تجدیدپذیر'), ['power-generation', 'equipment', 'finance', 'contracts', 'project-controls', 'portfolio'], ['solar', 'wind', 'hydro', 'storage']);
suite('manufacturing-industry', 'industry-suite', n('PAX for Manufacturing', "PAX pour l'industrie manufacturière", 'PAX برای تولید'), ['manufacturing', 'inventory', 'procurement', 'sales', 'finance', 'equipment', 'hse-quality'], ['manufacturing', 'process-manufacturing']);
suite('epc', 'industry-suite', n('PAX for EPC', 'PAX pour l’EPC', 'PAX برای EPC'), ['project-controls', 'engineering', 'document-control', 'procurement', 'site', 'contracts', 'subcontracts', 'correspondence', 'finance', 'hse-quality'], ['epc', 'construction']);
suite('oil-gas', 'industry-suite', n('PAX for Oil & Gas', 'PAX pour le pétrole et le gaz', 'PAX برای نفت و گاز'), ['project-controls', 'engineering', 'document-control', 'equipment', 'hse-quality', 'risk', 'procurement'], ['oil-gas', 'petrochemical', 'refinery']);
suite('engineering', 'industry-suite', n('PAX for Engineering', "PAX pour l'ingénierie", 'PAX برای شرکت‌های مهندسی'), ['engineering', 'document-control', 'project-controls', 'correspondence'], ['engineering-consultancy']);
suite('process-safety-consultancy', 'industry-suite', n('PAX for Process Safety Consultancy', 'PAX pour le conseil en sécurité des procédés', 'PAX برای مشاوران ایمنی فرایند'), ['risk', 'document-control'], ['hse-consultancy']);
suite('trading', 'industry-suite', n('PAX for Trading & Distribution', 'PAX pour le négoce et la distribution', 'PAX برای بازرگانی و توزیع'), ['sales', 'procurement', 'inventory', 'finance', 'trade'], ['trading', 'distribution', 'import-export', 'wholesale']);
suite('importers', 'industry-suite', n('PAX for Importers & Exporters', 'PAX pour importateurs et exportateurs', 'PAX برای واردکنندگان و صادرکنندگان'), ['trade', 'procurement', 'sales', 'inventory', 'finance'], ['import-export']);
suite('equipment-trading', 'industry-suite', n('PAX for Industrial Equipment Trading', "PAX pour le négoce d'équipements industriels", 'PAX برای فروش تجهیزات صنعتی'), ['sales', 'procurement', 'inventory', 'contracts', 'finance'], ['trading']);
suite('retail', 'industry-suite', n('PAX for Retail', 'PAX pour le commerce de détail', 'PAX برای خرده‌فروشی'), ['retail', 'sales', 'inventory', 'finance'], ['retail']);
suite('logistics', 'industry-suite', n('PAX for Logistics', 'PAX pour la logistique', 'PAX برای لجستیک'), ['inventory', 'trade', 'sales', 'finance'], ['logistics']);

const template = (key: string, name: L3, includes: string[], industries: string[]) => add(`template:${key}`, 'industry-template', 'industry', name, { includes, industries, status: 'planned' });
template('solar-portfolio', n('Solar plant portfolio', 'Portefeuille de centrales solaires', 'پورتفولیوی نیروگاه‌های خورشیدی'), ['suite:renewables'], ['solar']);
template('multi-factory', n('Multi-factory company', 'Société multi-usines', 'شرکت چندکارخانه‌ای'), ['suite:manufacturing-industry'], ['manufacturing']);
template('epc-contractor', n('EPC contractor', 'Entreprise EPC', 'پیمانکار EPC'), ['suite:epc'], ['epc']);
template('trading-company', n('Trading company', 'Société de négoce', 'شرکت بازرگانی'), ['suite:trading'], ['trading']);
template('hse-consultancy', n('Process safety consultancy', 'Cabinet de sécurité des procédés', 'مشاور ایمنی فرایند'), ['suite:process-safety-consultancy'], ['hse-consultancy']);

/* ================================================================ country packs (amendment 22) */
add('country:fr', 'country-pack', 'country', n('France', 'France', 'فرانسه'), {
  countries: ['FR'], requires: ['localization'], status: 'foundation',
  summary: n('French, euro, Gregorian calendar now; PCG chart of accounts, VAT, e-invoicing, payroll rules (DSN) and statutory reports after expert validation.', 'Français, euro, calendrier grégorien ; PCG, TVA, facture électronique, paie (DSN) après validation.', 'زبان فرانسه، یورو و تقویم میلادی اکنون؛ کدینگ PCG، مالیات بر ارزش افزوده، صورتحساب الکترونیکی، قواعد حقوق (DSN) و گزارش‌های قانونی پس از اعتبارسنجی تخصصی.'),
});
add('country:ir', 'country-pack', 'country', n('Iran', 'Iran', 'ایران'), {
  countries: ['IR'], requires: ['localization'], status: 'foundation',
  summary: n('Persian with full RTL, rial and toman, Persian calendar now; chart of accounts, VAT, payroll and insurance rules, official price lists after expert validation.', 'Persan et RTL, rial, calendrier persan ; plan comptable, TVA, paie et bordereaux officiels après validation.', 'فارسی با راست‌به‌چپ کامل، ریال و تومان و تقویم شمسی اکنون؛ کدینگ حساب، مالیات بر ارزش افزوده، قواعد حقوق و بیمه و فهرست‌بهای رسمی پس از اعتبارسنجی تخصصی.'),
});

export const CAPABILITIES: readonly Capability[] = list;
export const capability = (id: string) => CAPABILITIES.find((c) => c.id === id);
export const capabilitiesOf = (module: string) => CAPABILITIES.filter((c) => c.parent === module);
