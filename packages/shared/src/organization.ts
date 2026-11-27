/* Organization and operational structure (ADR-043; docs/strategy/ENTERPRISE_ARCHITECTURE.md 3). A project is one kind
   of operational context among others: a company may have none of them, or factories, power plants, warehouses, branches
   and projects in any combination. Each operational unit has a stable id and a lifecycle of its own; projects attach to
   it over time (construction, expansion, repowering, decommissioning). Portfolios group any of them without changing who
   owns them or who may see them. */

export type L3 = { en: string; fr: string; fa: string };
const n = (en: string, fr: string, fa: string): L3 => ({ en, fr, fa });

/* Kinds of operational unit. The kind decides which modules make sense there (contexts in capabilities.ts), never who
   owns the data. Specialist details (a plant's capacity, a warehouse's bins) live in the owning module. */
export const OPERATIONAL_UNIT_TYPES = {
  site: n('Site', 'Site', 'سایت'),
  facility: n('Facility', 'Installation', 'تأسیسات'),
  factory: n('Factory', 'Usine', 'کارخانه'),
  'production-line': n('Production line', 'Ligne de production', 'خط تولید'),
  'power-plant': n('Power plant', 'Centrale électrique', 'نیروگاه'),
  refinery: n('Refinery', 'Raffinerie', 'پالایشگاه'),
  'process-plant': n('Process plant', 'Unité de procédé', 'واحد فرایندی'),
  warehouse: n('Warehouse', 'Entrepôt', 'انبار'),
  'distribution-center': n('Distribution centre', 'Centre de distribution', 'مرکز توزیع'),
  branch: n('Branch', 'Agence', 'شعبه'),
  store: n('Store', 'Magasin', 'فروشگاه'),
  office: n('Office', 'Bureau', 'دفتر'),
  'sales-region': n('Sales region', 'Région commerciale', 'منطقه‌ی فروش'),
  other: n('Other', 'Autre', 'سایر'),
} as const satisfies Record<string, L3>;
export type OperationalUnitType = keyof typeof OPERATIONAL_UNIT_TYPES;
export const OPERATIONAL_UNIT_TYPE_KEYS = Object.keys(OPERATIONAL_UNIT_TYPES) as OperationalUnitType[];

/* Lifecycle of a facility or asset (amendment 14), independent of the projects that build or change it */
export const LIFECYCLE_STAGES = {
  concept: n('Concept', 'Concept', 'ایده'),
  feasibility: n('Feasibility', 'Faisabilité', 'امکان‌سنجی'),
  development: n('Development', 'Développement', 'توسعه'),
  engineering: n('Engineering', 'Ingénierie', 'مهندسی'),
  procurement: n('Procurement', 'Approvisionnement', 'تأمین'),
  construction: n('Construction', 'Construction', 'احداث'),
  commissioning: n('Commissioning', 'Mise en service', 'راه‌اندازی'),
  handover: n('Handover', 'Réception', 'تحویل'),
  operation: n('Operation', 'Exploitation', 'بهره‌برداری'),
  maintenance: n('Major maintenance', 'Grand entretien', 'تعمیرات اساسی'),
  expansion: n('Expansion', 'Extension', 'توسعه‌ی ظرفیت'),
  repowering: n('Repowering', 'Renouvellement', 'نوسازی'),
  decommissioning: n('Decommissioning', 'Démantèlement', 'خروج از بهره‌برداری'),
} as const satisfies Record<string, L3>;
export type LifecycleStage = keyof typeof LIFECYCLE_STAGES;
export const LIFECYCLE_STAGE_KEYS = Object.keys(LIFECYCLE_STAGES) as LifecycleStage[];

/* Portfolio kinds (amendment 7): a portfolio is not limited to projects */
export const PORTFOLIO_TYPES = {
  project: n('Project portfolio', 'Portefeuille de projets', 'پورتفولیوی پروژه'),
  program: n('Programme', 'Programme', 'برنامه (Program)'),
  manufacturing: n('Manufacturing portfolio', 'Portefeuille industriel', 'پورتفولیوی کارخانه‌ها'),
  energy: n('Energy portfolio', 'Portefeuille énergétique', 'پورتفولیوی انرژی'),
  asset: n('Asset portfolio', "Portefeuille d'actifs", 'پورتفولیوی دارایی'),
  investment: n('Investment portfolio', "Portefeuille d'investissements", 'پورتفولیوی سرمایه‌گذاری'),
  'real-estate': n('Real estate portfolio', 'Portefeuille immobilier', 'پورتفولیوی املاک'),
  facility: n('Facility portfolio', "Portefeuille d'installations", 'پورتفولیوی تأسیسات'),
  business: n('Business portfolio', "Portefeuille d'activités", 'پورتفولیوی کسب‌وکار'),
  commercial: n('Commercial portfolio', 'Portefeuille commercial', 'پورتفولیوی بازرگانی'),
  mixed: n('Mixed portfolio', 'Portefeuille mixte', 'پورتفولیوی ترکیبی'),
} as const satisfies Record<string, L3>;
export type PortfolioType = keyof typeof PORTFOLIO_TYPES;
export const PORTFOLIO_TYPE_KEYS = Object.keys(PORTFOLIO_TYPES) as PortfolioType[];

/* What a portfolio may contain. Membership never changes ownership or grants access (amendment 7 and 29). */
export const PORTFOLIO_MEMBER_KINDS = ['legal-entity', 'operational-unit', 'project', 'portfolio'] as const;
export type PortfolioMemberKind = (typeof PORTFOLIO_MEMBER_KINDS)[number];

/* Contexts a module can work in (the "where" of amendment 8). Operational unit kinds are contexts of their own. */
export const CONTEXT_TYPES = ['company', 'legal-entity', 'business-unit', 'portfolio', 'project', ...OPERATIONAL_UNIT_TYPE_KEYS] as const;
export type ContextType = (typeof CONTEXT_TYPES)[number];
