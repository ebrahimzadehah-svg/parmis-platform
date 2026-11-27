/* Owner-console data of the design review (owner dashboard and company management). ALL SYNTHETIC: every company,
   person, number and event below is invented and generated deterministically; nothing comes from a real tenant.
   Concepts follow the real console (docs/phase4/CONSOLE_GUIDE.md, docs/strategy/PRODUCT_ARCHITECTURE.md): tenants with
   kinds, catalogue items (plan, bundle, add-on, trial), module availability, entitlement sources, feature flags, staff
   roles (viewer, operator, owner) and an audit log where every change carries a reason. Billing is NOT built: revenue
   numbers here are sample data for a concept widget only. */
import { tri, type Tri } from '../lib/i18n';
import { MODULE_KEYS, MODULE_NAMES, rng, pick, type ModuleKey } from './core';

export const TODAY = '2026-11-27';
const DAY = 86_400_000;
const T0 = Date.parse(`${TODAY}T00:00:00Z`);
export const isoDaysFrom = (days: number) => new Date(T0 + days * DAY).toISOString().slice(0, 10);
export const daysUntil = (iso: string) => Math.round((Date.parse(`${iso}T00:00:00Z`) - T0) / DAY);

/* ---------------------------------------------------------------- vocabularies */

export type TenantKind = 'customer' | 'trial' | 'internal' | 'sandbox';
export type TenantStatus = 'active' | 'trial' | 'suspended' | 'provisioning' | 'offboarding';
export type TenantHealth = 'good' | 'watch' | 'risk';
export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info' | 'accent' | 'purple';

export const KIND_META: Record<TenantKind, { label: Tri; tone: Tone }> = {
  customer: { label: tri('مشتری', 'Customer', 'Client'), tone: 'accent' },
  trial: { label: tri('آزمایشی', 'Trial', 'Essai'), tone: 'info' },
  internal: { label: tri('داخلی', 'Internal', 'Interne'), tone: 'purple' },
  sandbox: { label: tri('نمایشی', 'Sandbox', 'Bac à sable'), tone: 'neutral' },
};

export const STATUS_META: Record<TenantStatus, { label: Tri; tone: Tone; hint: Tri }> = {
  active: { label: tri('فعال', 'Active', 'Actif'), tone: 'success', hint: tri('کاربران کار می‌کنند', 'Users are working', 'Les utilisateurs travaillent') },
  trial: { label: tri('دوره‌ی آزمایشی', 'In trial', 'En essai'), tone: 'info', hint: tri('پس از پایان دوره، ماژول‌ها فقط‌خواندنی می‌شوند', 'Modules turn read-only when the trial ends', 'Les modules passent en lecture seule à la fin de l’essai') },
  suspended: { label: tri('قفل‌شده', 'Suspended', 'Suspendu'), tone: 'danger', hint: tri('همه‌ی کاربران بیرون رفته‌اند؛ چیزی پاک نشده', 'All users signed out; nothing deleted', 'Tous déconnectés ; rien n’est supprimé') },
  provisioning: { label: tri('در حال ساخت', 'Provisioning', 'Création en cours'), tone: 'warning', hint: tri('شرکت نیمه‌کاره هرگز فعال نمی‌شود', 'A half-built company never goes live', 'Une entreprise incomplète n’est jamais activée') },
  offboarding: { label: tri('در حال خروج', 'Offboarding', 'Départ en cours'), tone: 'neutral', hint: tri('خروجی داده آماده می‌شود', 'Data export is being prepared', 'Export des données en préparation') },
};

export const HEALTH_META: Record<TenantHealth, { label: Tri; tone: Tone }> = {
  good: { label: tri('سالم', 'Healthy', 'Sain'), tone: 'success' },
  watch: { label: tri('زیر نظر', 'Watch', 'À surveiller'), tone: 'warning' },
  risk: { label: tri('در خطر', 'At risk', 'À risque'), tone: 'danger' },
};

export type IndustryKey = 'epc' | 'refining' | 'petrochem' | 'manufacturing' | 'trading' | 'construction' | 'energy' | 'mining' | 'utilities' | 'services';
export const INDUSTRY: Record<IndustryKey, Tri> = {
  epc: tri('EPC', 'EPC contracting', 'EPC'),
  refining: tri('پالایش', 'Refining', 'Raffinage'),
  petrochem: tri('پتروشیمی', 'Petrochemicals', 'Pétrochimie'),
  manufacturing: tri('تولید', 'Manufacturing', 'Industrie'),
  trading: tri('بازرگانی', 'Trading', 'Négoce'),
  construction: tri('ساختمان و عمران', 'Construction', 'Construction'),
  energy: tri('انرژی و نیروگاه', 'Power and energy', 'Énergie'),
  mining: tri('معدن', 'Mining', 'Mines'),
  utilities: tri('آب و تأسیسات', 'Water and utilities', 'Eau et réseaux'),
  services: tri('خدمات فنی', 'Technical services', 'Services techniques'),
};

export const COUNTRY: Record<string, { flag: string; name: Tri }> = {
  IR: { flag: '🇮🇷', name: tri('ایران', 'Iran', 'Iran') },
  FR: { flag: '🇫🇷', name: tri('فرانسه', 'France', 'France') },
  DE: { flag: '🇩🇪', name: tri('آلمان', 'Germany', 'Allemagne') },
  GB: { flag: '🇬🇧', name: tri('بریتانیا', 'United Kingdom', 'Royaume-Uni') },
  AE: { flag: '🇦🇪', name: tri('امارات', 'UAE', 'Émirats') },
  TR: { flag: '🇹🇷', name: tri('ترکیه', 'Türkiye', 'Turquie') },
  IT: { flag: '🇮🇹', name: tri('ایتالیا', 'Italy', 'Italie') },
  ES: { flag: '🇪🇸', name: tri('اسپانیا', 'Spain', 'Espagne') },
  NO: { flag: '🇳🇴', name: tri('نروژ', 'Norway', 'Norvège') },
  CA: { flag: '🇨🇦', name: tri('کانادا', 'Canada', 'Canada') },
  KZ: { flag: '🇰🇿', name: tri('قزاقستان', 'Kazakhstan', 'Kazakhstan') },
  IN: { flag: '🇮🇳', name: tri('هند', 'India', 'Inde') },
  BR: { flag: '🇧🇷', name: tri('برزیل', 'Brazil', 'Brésil') },
  BE: { flag: '🇧🇪', name: tri('بلژیک', 'Belgium', 'Belgique') },
};

/* catalogue items a company can hold (data in the console, never code) */
export type OfferKey = 'pax-epc' | 'pax-business' | 'pax-manufacturing' | 'pax-trading' | 'pax-qhse' | 'internal-all' | 'custom';
export const OFFERS: Record<OfferKey, { name: string; kind: 'bundle' | 'suite' | 'plan' | 'custom'; label: Tri; modules: ModuleKey[] }> = {
  'pax-epc': { name: 'PAX EPC', kind: 'bundle', label: tri('بسته‌ی صنعتی EPC', 'EPC industry bundle', 'Offre sectorielle EPC'), modules: ['project-controls', 'site', 'engineering', 'procurement', 'contracts', 'finance', 'hse-quality', 'correspondence'] },
  'pax-business': { name: 'PAX Business', kind: 'bundle', label: tri('بسته‌ی کسب‌وکار', 'Business bundle', 'Offre Business'), modules: ['finance', 'hr', 'procurement', 'inventory', 'contracts', 'correspondence'] },
  'pax-manufacturing': { name: 'PAX Manufacturing', kind: 'bundle', label: tri('بسته‌ی تولید', 'Manufacturing bundle', 'Offre Industrie'), modules: ['manufacturing', 'inventory', 'equipment', 'procurement', 'hse-quality', 'finance'] },
  'pax-trading': { name: 'PAX Trading', kind: 'bundle', label: tri('بسته‌ی بازرگانی', 'Trading bundle', 'Offre Négoce'), modules: ['sales', 'inventory', 'procurement', 'finance', 'correspondence'] },
  'pax-qhse': { name: 'PAX QHSE Suite', kind: 'suite', label: tri('مجموعه‌ی تخصصی QHSE', 'QHSE professional suite', 'Suite QHSE'), modules: ['hse-quality', 'risk'] },
  'internal-all': { name: 'Internal (all modules)', kind: 'plan', label: tri('داخلی، همه‌ی ماژول‌ها', 'Internal, all modules', 'Interne, tous modules'), modules: [...MODULE_KEYS] },
  custom: { name: 'Custom bundle', kind: 'custom', label: tri('بسته‌ی سفارشی', 'Custom bundle', 'Offre sur mesure'), modules: ['project-controls', 'site', 'risk', 'hse-quality'] },
};

export type PlanTier = 'standard' | 'professional' | 'enterprise' | 'internal';
export const PLAN_META: Record<PlanTier, { label: Tri; seats: number }> = {
  standard: { label: tri('استاندارد', 'Standard', 'Standard'), seats: 25 },
  professional: { label: tri('حرفه‌ای', 'Professional', 'Professionnel'), seats: 100 },
  enterprise: { label: tri('سازمانی', 'Enterprise', 'Entreprise'), seats: 400 },
  internal: { label: tri('داخلی', 'Internal', 'Interne'), seats: 50 },
};

/* where a module of a company comes from (stored in the entitlement snapshot) */
export type EntSource = 'core' | 'plan' | 'bundle' | 'suite' | 'override' | 'trial';
export const SOURCE_META: Record<EntSource, { label: Tri; tone: Tone }> = {
  core: { label: tri('هسته', 'Core', 'Socle'), tone: 'neutral' },
  plan: { label: tri('پلن', 'Plan', 'Plan'), tone: 'info' },
  bundle: { label: tri('بسته', 'Bundle', 'Offre'), tone: 'accent' },
  suite: { label: tri('مجموعه', 'Suite', 'Suite'), tone: 'accent' },
  override: { label: tri('استثنای مالک', 'Override', 'Dérogation'), tone: 'purple' },
  trial: { label: tri('آزمایشی', 'Trial', 'Essai'), tone: 'warning' },
};

/* ---------------------------------------------------------------- module registry (availability) */

export type Availability = 'planned' | 'coming-soon' | 'beta' | 'ga' | 'retired';
export const AVAIL_META: Record<Availability, { label: Tri; tone: Tone; hint: Tri }> = {
  planned: { label: tri('برنامه‌ریزی‌شده', 'Planned', 'Prévu'), tone: 'neutral', hint: tri('هنوز کدی ندارد', 'No software yet', 'Pas encore de logiciel') },
  'coming-soon': { label: tri('به‌زودی', 'Coming soon', 'Bientôt'), tone: 'info', hint: tri('در حال ساخت؛ قابل فروش نیست', 'Being built; cannot be sold', 'En cours ; non vendable') },
  beta: { label: tri('بتا', 'Beta', 'Bêta'), tone: 'warning', hint: tri('برای شرکت‌های منتخب', 'For selected companies', 'Pour des entreprises choisies') },
  ga: { label: tri('منتشرشده', 'Released', 'Disponible'), tone: 'success', hint: tri('برای همه قابل فروش', 'Sellable to everyone', 'Vendable à tous') },
  retired: { label: tri('بازنشسته', 'Retired', 'Retiré'), tone: 'danger', hint: tri('فروش تازه ندارد؛ دارندگان نگه می‌دارند', 'No new sales; holders keep it', 'Plus vendu ; conservé par les détenteurs') },
};

export interface RegistryModule { key: string; name: Tri; family: string; availability: Availability; version?: string }
export const REGISTRY: RegistryModule[] = [
  { key: 'company-core', name: tri('هسته‌ی شرکت', 'Company core', 'Socle entreprise'), family: 'Core', availability: 'ga', version: '4.6' },
  { key: 'project-controls', name: MODULE_NAMES['project-controls'], family: 'PAX Projects', availability: 'beta', version: '0.6' },
  { key: 'site', name: MODULE_NAMES.site, family: 'PAX Projects', availability: 'beta', version: '0.3' },
  { key: 'hse-quality', name: MODULE_NAMES['hse-quality'], family: 'PAX QHSE', availability: 'coming-soon' },
  { key: 'risk', name: MODULE_NAMES.risk, family: 'PAX Risk & Process Safety', availability: 'coming-soon' },
  { key: 'contracts', name: MODULE_NAMES.contracts, family: 'PAX Commercial', availability: 'coming-soon' },
  { key: 'finance', name: MODULE_NAMES.finance, family: 'PAX Finance', availability: 'coming-soon' },
  { key: 'procurement', name: MODULE_NAMES.procurement, family: 'PAX Supply Chain', availability: 'coming-soon' },
  { key: 'engineering', name: MODULE_NAMES.engineering, family: 'PAX Engineering', availability: 'coming-soon' },
  { key: 'hr', name: MODULE_NAMES.hr, family: 'PAX People', availability: 'coming-soon' },
  { key: 'equipment', name: MODULE_NAMES.equipment, family: 'PAX Assets', availability: 'coming-soon' },
  { key: 'inventory', name: MODULE_NAMES.inventory, family: 'PAX Supply Chain', availability: 'planned' },
  { key: 'manufacturing', name: MODULE_NAMES.manufacturing, family: 'PAX Manufacturing', availability: 'planned' },
  { key: 'sales', name: MODULE_NAMES.sales, family: 'PAX Commercial', availability: 'planned' },
  { key: 'analytics', name: MODULE_NAMES.analytics, family: 'PAX Analytics', availability: 'planned' },
  { key: 'legacy-archive', name: tri('بایگانی نسخه‌ی قدیم', 'Legacy archive viewer', 'Visionneuse d’archives'), family: 'Core', availability: 'retired', version: '1.2' },
];
export const availabilityOf = (k: string): Availability => REGISTRY.find((m) => m.key === k)?.availability ?? 'planned';

/* ---------------------------------------------------------------- staff (PAX employees, not customer users) */

export type StaffRole = 'viewer' | 'operator' | 'owner';
export const STAFF_ROLE: Record<StaffRole, Tri> = {
  viewer: tri('مشاهده‌گر', 'Viewer', 'Lecteur'),
  operator: tri('اپراتور', 'Operator', 'Opérateur'),
  owner: tri('مالک', 'Owner', 'Propriétaire'),
};
export interface Staff { id: string; name: string; initials: string; role: StaffRole }
export const STAFF: Staff[] = [
  { id: 's1', name: 'Mina Farahani', initials: 'MF', role: 'owner' },
  { id: 's2', name: 'Thomas Leclerc', initials: 'TL', role: 'operator' },
  { id: 's3', name: 'Shirin Mohseni', initials: 'SM', role: 'operator' },
  { id: 's4', name: 'Daniel Weber', initials: 'DW', role: 'viewer' },
];
export const staff = (id: string) => STAFF.find((s) => s.id === id)!;

/* ---------------------------------------------------------------- tenants */

export interface SubItem { kind: 'plan' | 'bundle' | 'suite' | 'add-on' | 'trial'; name: string; from: string; to: string | null; seats?: number }
export interface Entitlement { module: ModuleKey; source: EntSource; ref: string; until?: string }
export interface Tenant {
  id: string; name: string; nameFa?: string; slug: string; country: string; industry: IndustryKey; kind: TenantKind; status: TenantStatus;
  plan: PlanTier; offer: OfferKey; seatsUsed: number; seatsLimit: number; created: string; lastActive: number; /* minutes ago */
  health: TenantHealth; trialEnds: string | null; admin: string; adminEmail: string; storageGb: number;
  items: SubItem[]; entitlements: Entitlement[]; issue?: Tri;
}

type Seed = [name: string, nameFa: string | null, country: string, industry: IndustryKey, kind: TenantKind, status: TenantStatus, plan: PlanTier, offer: OfferKey];
const SEEDS: Seed[] = [
  ['Arvand Industrial Group', 'گروه صنعتی اروند', 'IR', 'epc', 'customer', 'active', 'enterprise', 'pax-epc'],
  ['Pars Saze Engineering', 'مهندسی پارس سازه', 'IR', 'construction', 'customer', 'active', 'professional', 'pax-epc'],
  ['Kavir Petrochemical Services', 'خدمات پتروشیمی کویر', 'IR', 'petrochem', 'customer', 'active', 'professional', 'pax-qhse'],
  ['Zagros Pipe & Fittings', 'لوله و اتصالات زاگرس', 'IR', 'manufacturing', 'trial', 'trial', 'standard', 'pax-manufacturing'],
  ['Alborz Process Engineering', 'مهندسی فرایند البرز', 'IR', 'epc', 'customer', 'active', 'professional', 'pax-epc'],
  ['Kish Trading House', 'خانه‌ی بازرگانی کیش', 'IR', 'trading', 'trial', 'trial', 'standard', 'pax-trading'],
  ['Sepahan Steel Works', 'فولادسازی سپاهان', 'IR', 'manufacturing', 'customer', 'active', 'enterprise', 'pax-manufacturing'],
  ['Khazar Offshore Services', 'خدمات دریایی خزر', 'IR', 'energy', 'customer', 'suspended', 'professional', 'pax-epc'],
  ['Hormoz Marine Terminals', 'پایانه‌های دریایی هرمز', 'IR', 'services', 'customer', 'active', 'standard', 'pax-business'],
  ['Mehr Energy EPC', 'ای‌پی‌سی انرژی مهر', 'IR', 'energy', 'trial', 'trial', 'professional', 'pax-epc'],
  ['Damavand Cement', 'سیمان دماوند', 'IR', 'manufacturing', 'customer', 'active', 'professional', 'pax-manufacturing'],
  ['Karun Water Engineering', 'مهندسی آب کارون', 'IR', 'utilities', 'customer', 'provisioning', 'standard', 'pax-epc'],
  ['Shiraz Instruments', 'ابزار دقیق شیراز', 'IR', 'manufacturing', 'trial', 'trial', 'standard', 'pax-business'],
  ['Asaluyeh Process Services', 'خدمات فرایندی عسلویه', 'IR', 'refining', 'customer', 'active', 'enterprise', 'custom'],
  ['Tabriz Machine Tools', 'ماشین‌سازی تبریز', 'IR', 'manufacturing', 'customer', 'offboarding', 'standard', 'pax-manufacturing'],
  ['Golestan Food Industries', 'صنایع غذایی گلستان', 'IR', 'manufacturing', 'trial', 'trial', 'standard', 'pax-business'],
  ['Behineh Consulting', 'مشاوران بهینه', 'IR', 'services', 'customer', 'active', 'standard', 'pax-business'],
  ['Persian Gulf Tank Builders', 'مخزن‌سازان خلیج فارس', 'IR', 'construction', 'customer', 'active', 'professional', 'pax-epc'],
  ['PAX Internal QA', 'تضمین کیفیت داخلی PAX', 'FR', 'services', 'internal', 'active', 'internal', 'internal-all'],
  ['PAX Demo — EPC', 'نمایشی PAX — EPC', 'FR', 'epc', 'sandbox', 'active', 'internal', 'internal-all'],
  ['PAX Demo — Manufacturing', 'نمایشی PAX — تولید', 'FR', 'manufacturing', 'sandbox', 'active', 'internal', 'internal-all'],
  ['PAX Support Training', 'آموزش پشتیبانی PAX', 'FR', 'services', 'internal', 'active', 'internal', 'internal-all'],
  ['Bâtiments Rhône-Alpes', null, 'FR', 'construction', 'customer', 'active', 'professional', 'pax-epc'],
  ['Lavallière Ingénierie', null, 'FR', 'epc', 'customer', 'active', 'enterprise', 'pax-epc'],
  ['Groupe Vercors Énergie', null, 'FR', 'energy', 'trial', 'trial', 'professional', 'pax-epc'],
  ['Atelier Garonne Mécanique', null, 'FR', 'manufacturing', 'customer', 'active', 'standard', 'pax-manufacturing'],
  ['Loire Process Industries', null, 'FR', 'petrochem', 'customer', 'active', 'professional', 'pax-qhse'],
  ['Normandie Offshore Services', null, 'FR', 'energy', 'customer', 'provisioning', 'professional', 'pax-epc'],
  ['Provence Solaire', null, 'FR', 'energy', 'trial', 'trial', 'standard', 'pax-epc'],
  ['Métallerie Bourgogne', null, 'FR', 'manufacturing', 'customer', 'active', 'standard', 'pax-manufacturing'],
  ['Calanques Négoce', null, 'FR', 'trading', 'customer', 'active', 'standard', 'pax-trading'],
  ['Alpes Hydro Travaux', null, 'FR', 'utilities', 'customer', 'suspended', 'standard', 'pax-epc'],
  ['Helios Refining Partners', null, 'GB', 'refining', 'customer', 'active', 'enterprise', 'custom'],
  ['Baltic Pipeline Works', null, 'DE', 'construction', 'customer', 'active', 'professional', 'pax-epc'],
  ['Rheinwerk Anlagenbau', null, 'DE', 'epc', 'customer', 'active', 'enterprise', 'pax-epc'],
  ['Atlas Modular Construction', null, 'GB', 'construction', 'trial', 'trial', 'standard', 'pax-epc'],
  ['Kestrel Process Engineering', null, 'GB', 'epc', 'customer', 'active', 'professional', 'pax-epc'],
  ['Pennine Fabrication', null, 'GB', 'manufacturing', 'customer', 'active', 'standard', 'pax-manufacturing'],
  ['Meridian Offshore Fabrication', null, 'NO', 'energy', 'customer', 'active', 'enterprise', 'pax-epc'],
  ['Fjordline Subsea', null, 'NO', 'services', 'trial', 'trial', 'professional', 'pax-qhse'],
  ['Al Noor Contracting', null, 'AE', 'construction', 'customer', 'active', 'enterprise', 'pax-epc'],
  ['Dune Gate Trading', null, 'AE', 'trading', 'customer', 'active', 'professional', 'pax-trading'],
  ['Corniche Facilities Management', null, 'AE', 'services', 'trial', 'trial', 'standard', 'pax-business'],
  ['Anadolu Boru Sanayi', null, 'TR', 'manufacturing', 'customer', 'active', 'professional', 'pax-manufacturing'],
  ['Bosphorus Terminal Services', null, 'TR', 'services', 'customer', 'provisioning', 'standard', 'pax-business'],
  ['Officine Adriatiche', null, 'IT', 'manufacturing', 'customer', 'active', 'professional', 'pax-manufacturing'],
  ['Po Valley Chemicals', null, 'IT', 'petrochem', 'trial', 'trial', 'professional', 'pax-qhse'],
  ['Ibérica Montajes Industriales', null, 'ES', 'construction', 'customer', 'active', 'professional', 'pax-epc'],
  ['Meseta Solar Developments', null, 'ES', 'energy', 'customer', 'active', 'standard', 'pax-epc'],
  ['Maple Ridge Mining Services', null, 'CA', 'mining', 'customer', 'active', 'enterprise', 'custom'],
  ['Caspian Drilling Support', null, 'KZ', 'energy', 'customer', 'active', 'professional', 'pax-qhse'],
  ['Steppe Grain Logistics', null, 'KZ', 'trading', 'trial', 'trial', 'standard', 'pax-trading'],
  ['Narmada Engineering Projects', null, 'IN', 'epc', 'customer', 'active', 'enterprise', 'pax-epc'],
  ['Deccan Valve Industries', null, 'IN', 'manufacturing', 'customer', 'active', 'professional', 'pax-manufacturing'],
  ['Serra Azul Mineração', null, 'BR', 'mining', 'customer', 'active', 'professional', 'pax-qhse'],
  ['Escaut Port Logistics', null, 'BE', 'services', 'customer', 'offboarding', 'standard', 'pax-business'],
  ['Cobalt Valve Industries', null, 'GB', 'manufacturing', 'trial', 'trial', 'standard', 'pax-manufacturing'],
  ['Tidewater Terminals', null, 'GB', 'services', 'customer', 'active', 'standard', 'pax-business'],
  ['Granite Ridge Contractors', null, 'CA', 'construction', 'customer', 'active', 'professional', 'pax-epc'],
  ['Lumen Solar EPC', null, 'DE', 'energy', 'sandbox', 'active', 'internal', 'internal-all'],
];

const ADMIN_FIRST = ['Reza', 'Maryam', 'Hamid', 'Elham', 'Pierre', 'Camille', 'Jonas', 'Sofia', 'Ahmet', 'Laura', 'Omar', 'Priya', 'Lucas', 'Ingrid', 'Marco', 'Nadia'];
const ADMIN_LAST = ['Karimi', 'Hosseini', 'Moradi', 'Bernard', 'Lefèvre', 'Schmidt', 'Rossi', 'Yılmaz', 'García', 'Haddad', 'Iyer', 'Silva', 'Larsen', 'Novak'];
const slugify = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 26);

export const TENANTS: Tenant[] = SEEDS.map((s, i) => {
  const r = rng(9100 + i * 31);
  const [name, nameFa, country, industry, kind, status, plan, offer] = s;
  const seatsLimit = kind === 'trial' ? 15 : PLAN_META[plan].seats;
  const fill = status === 'provisioning' ? 0 : status === 'suspended' ? 0.6 + r() * 0.2 : kind === 'trial' ? 0.2 + r() * 0.7 : 0.45 + r() * 0.57;
  const seatsUsed = Math.min(seatsLimit, Math.round(seatsLimit * fill));
  const createdDays = kind === 'trial' ? 8 + Math.floor(r() * 22) : status === 'provisioning' ? Math.floor(r() * 3) : 40 + Math.floor(r() * 520);
  const created = isoDaysFrom(-createdDays);
  const trialEnds = kind === 'trial' ? isoDaysFrom(Math.max(1, 30 - createdDays + Math.floor(r() * 6) - 2)) : null;
  const lastActive = status === 'provisioning' ? 0 : status === 'suspended' ? 60 * 24 * (6 + Math.floor(r() * 20)) : status === 'offboarding' ? 60 * 24 * (2 + Math.floor(r() * 6)) : Math.floor(r() * r() * 60 * 36);
  const seatPressure = seatsUsed / seatsLimit;
  const health: TenantHealth =
    status === 'suspended' || status === 'offboarding' || (kind === 'trial' && seatsUsed < 4) ? 'risk'
      : status === 'provisioning' || seatPressure > 0.95 || lastActive > 60 * 24 * 3 || r() < 0.12 ? 'watch' : 'good';
  const first = pick(r, ADMIN_FIRST); const last = pick(r, ADMIN_LAST);
  const slug = slugify(name);
  const off = OFFERS[offer];
  const items: SubItem[] = [];
  if (kind === 'trial') {
    items.push({ kind: 'trial', name: off.name, from: created, to: trialEnds, seats: seatsLimit });
  } else {
    items.push({ kind: 'plan', name: `${PLAN_META[plan].label.en} plan`, from: created, to: null, seats: seatsLimit });
    items.push({ kind: off.kind === 'suite' ? 'suite' : 'bundle', name: off.name, from: created, to: status === 'offboarding' ? isoDaysFrom(4 + Math.floor(r() * 20)) : null });
  }
  const ents: Entitlement[] = off.modules.map((m) => ({
    module: m, source: kind === 'trial' ? 'trial' : offer === 'internal-all' ? 'plan' : off.kind === 'suite' ? 'suite' : 'bundle',
    ref: kind === 'trial' ? `trial:${slugify(off.name)}` : offer === 'internal-all' ? 'plan:internal-all' : `${off.kind === 'suite' ? 'suite' : 'bundle'}:${slugify(off.name)}`,
    until: kind === 'trial' ? trialEnds ?? undefined : undefined,
  }));
  /* a few owner overrides and per-item trials outside the bundle */
  if (kind === 'customer' && r() < 0.35) {
    const extra = pick(r, MODULE_KEYS.filter((m) => !off.modules.includes(m) && m !== 'company-management'));
    const until = isoDaysFrom(20 + Math.floor(r() * 70));
    ents.push({ module: extra, source: 'override', ref: 'override', until });
    items.push({ kind: 'add-on', name: `${MODULE_NAMES[extra].en} (override)`, from: isoDaysFrom(-12), to: until });
  }
  if (kind === 'customer' && r() < 0.25) {
    const extra = pick(r, MODULE_KEYS.filter((m) => !ents.some((e) => e.module === m)));
    const until = isoDaysFrom(3 + Math.floor(r() * 20));
    ents.push({ module: extra, source: 'trial', ref: `trial:${extra}`, until });
    items.push({ kind: 'trial', name: MODULE_NAMES[extra].en, from: isoDaysFrom(-9), to: until });
  }
  const issue: Tri | undefined =
    status === 'provisioning' && i % 2 === 1 ? tri('ساخت در گام «مدیر شرکت» متوقف شد', 'Provisioning stopped at the “company admin” step', 'Création arrêtée à l’étape « administrateur »')
      : status === 'suspended' ? tri('قفل‌شده به درخواست مشتری', 'Suspended at the customer’s request', 'Suspendu à la demande du client')
        : seatPressure > 0.95 && status === 'active' ? tri('تقریباً همه‌ی صندلی‌ها پر است', 'Almost all seats are used', 'Presque toutes les licences utilisées')
          : undefined;
  return {
    id: `t${i + 1}`, name, nameFa: nameFa ?? undefined, slug, country, industry, kind, status, plan, offer, seatsUsed, seatsLimit, created, lastActive, health, trialEnds,
    admin: `${first} ${last}`, adminEmail: `${first.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}@${slug.split('-')[0]}.example`,
    storageGb: Math.round((seatsUsed * (0.4 + r() * 1.6)) * 10) / 10, items, entitlements: ents, issue,
  };
});
export const tenant = (id: string) => TENANTS.find((t) => t.id === id)!;

/* pin a few values so the task feed and the table tell the same story */
function pinTrial(id: string, days: number) {
  const t = tenant(id); const iso = isoDaysFrom(days);
  t.trialEnds = iso;
  t.items.forEach((it) => { if (it.kind === 'trial') it.to = iso; });
  t.entitlements.forEach((e) => { if (e.source === 'trial') e.until = iso; });
}
pinTrial('t6', 2); pinTrial('t25', 4); pinTrial('t4', 9); pinTrial('t29', 12); pinTrial('t36', 6);
Object.assign(tenant('t1'), { seatsUsed: 392, health: 'watch', issue: tri('۹۸٪ صندلی‌ها پر است', '98% of seats used', '98 % des licences utilisées') });
Object.assign(tenant('t25'), { seatsUsed: 11 });
Object.assign(tenant('t41'), { health: 'watch', issue: tri('مدیر شرکت ورود دومرحله‌ای ندارد', 'Admin has no two-step sign-in', 'Admin sans double authentification') });

/* users of a tenant, generated on demand (the console sees accounts, never business data) */
export interface TenantUser { id: string; name: string; email: string; role: Tri; mfa: boolean; lastSeen: number; status: 'active' | 'invited' | 'disabled' }
const U_FIRST = ['Ali', 'Sara', 'Neda', 'Babak', 'Julien', 'Emma', 'Lena', 'Kerem', 'Fatima', 'Arjun', 'Giulia', 'Mateo', 'Hana', 'Kian', 'Chloé', 'Erik'];
const U_ROLES = [
  tri('مدیر شرکت', 'Company admin', 'Admin. entreprise'), tri('مدیر پروژه', 'Project manager', 'Chef de projet'), tri('کنترل پروژه', 'Project controller', 'Contrôleur projet'),
  tri('عضو پروژه', 'Project member', 'Membre projet'), tri('مدیر مالی', 'Finance manager', 'Resp. financier'), tri('فقط مشاهده', 'Read-only', 'Lecture seule'),
];
export function tenantUsers(t: Tenant): TenantUser[] {
  const r = rng(5000 + Number(t.id.slice(1)) * 7);
  const n = Math.min(12, Math.max(t.status === 'provisioning' ? 1 : 3, t.seatsUsed));
  return Array.from({ length: n }, (_, i) => {
    const first = i === 0 ? t.admin.split(' ')[0]! : pick(r, U_FIRST);
    const last = i === 0 ? t.admin.split(' ')[1]! : pick(r, ADMIN_LAST);
    const status: TenantUser['status'] = t.status === 'provisioning' ? 'invited' : r() < 0.08 ? 'invited' : r() < 0.05 ? 'disabled' : 'active';
    return {
      id: `${t.id}-u${i}`, name: `${first} ${last}`, email: `${first.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}.${last.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')}@${t.slug.split('-')[0]}.example`,
      role: i === 0 ? U_ROLES[0]! : pick(r, U_ROLES.slice(1)), mfa: i === 0 || r() > 0.22, lastSeen: status === 'invited' ? -1 : Math.floor(r() * 60 * 24 * 9), status,
    };
  });
}

/* ---------------------------------------------------------------- audit log (every change carries a reason) */

export type AuditKind = 'subscription' | 'override' | 'flag' | 'status' | 'catalogue' | 'staff' | 'support';
export interface AuditEvent { id: string; actor: string; kind: AuditKind; action: Tri; tenantId: string | null; reason: string; when: number /* minutes ago */ }
export const AUDIT: AuditEvent[] = [
  { id: 'e1', actor: 's2', kind: 'override', action: tri('۲۰ صندلی اضافه تا سه ماه داد', 'granted 20 extra seats for three months', 'a accordé 20 licences pour trois mois'), tenantId: 't1', reason: 'Customer request — ticket SUP-1184, site mobilisation', when: 14 },
  { id: 'e2', actor: 's1', kind: 'catalogue', action: tri('نسخه‌ی ۳ بسته‌ی PAX EPC را منتشر کرد', 'published version 3 of the PAX EPC bundle', 'a publié la version 3 de l’offre PAX EPC'), tenantId: null, reason: 'Adds site daily reports (beta) to the bundle', when: 52 },
  { id: 'e3', actor: 's3', kind: 'subscription', action: tri('دوره‌ی آزمایشی را ۱۴ روز تمدید کرد', 'extended the trial by 14 days', 'a prolongé l’essai de 14 jours'), tenantId: 't4', reason: 'Procurement committee meets on 9 Dec', when: 96 },
  { id: 'e4', actor: 's1', kind: 'flag', action: tri('کلید «schedule.gantt-v2» را برای نوع داخلی روشن کرد', 'turned on “schedule.gantt-v2” for internal companies', 'a activé « schedule.gantt-v2 » pour les internes'), tenantId: null, reason: 'Internal dogfooding before beta customers', when: 180 },
  { id: 'e5', actor: 's2', kind: 'status', action: tri('شرکت را قفل کرد', 'suspended the company', 'a suspendu l’entreprise'), tenantId: 't8', reason: 'Written request from the customer’s managing director', when: 60 * 7 },
  { id: 'e6', actor: 's3', kind: 'support', action: tri('نشست فقط‌خواندنی پشتیبانی باز کرد (۳۰ دقیقه)', 'opened a read-only support session (30 min)', 'a ouvert une session support en lecture seule (30 min)'), tenantId: 't2', reason: 'Ticket SUP-1179 — user cannot see project RF schedule', when: 60 * 9 },
  { id: 'e7', actor: 's2', kind: 'subscription', action: tri('ساخت شرکت را دوباره ادامه داد', 'resumed company provisioning', 'a relancé la création'), tenantId: 't12', reason: 'Admin e-mail corrected after bounce', when: 60 * 20 },
  { id: 'e8', actor: 's1', kind: 'staff', action: tri('Daniel Weber را با نقش مشاهده‌گر دعوت کرد', 'invited Daniel Weber as viewer', 'a invité Daniel Weber comme lecteur'), tenantId: null, reason: 'New customer success hire', when: 60 * 26 },
  { id: 'e9', actor: 's3', kind: 'override', action: tri('ماژول ریسک (فقط HAZOP) را تا پایان دی داد', 'granted Risk (HAZOP only) until 20 Jan', 'a accordé Risques (HAZOP seul) jusqu’au 20 janv.'), tenantId: 't14', reason: 'Pilot study agreed in contract amendment 2', when: 60 * 31 },
  { id: 'e10', actor: 's2', kind: 'subscription', action: tri('قلم «PAX Business» را پایان داد', 'ended the “PAX Business” item', 'a mis fin à l’élément « PAX Business »'), tenantId: 't56', reason: 'Contract not renewed; export requested', when: 60 * 44 },
  { id: 'e11', actor: 's1', kind: 'catalogue', action: tri('ماژول «کارگاه» را به بتا برد', 'moved “Site” to beta', 'a passé « Chantier » en bêta'), tenantId: null, reason: 'WP 6.3 build registered in manifest', when: 60 * 50 },
  { id: 'e12', actor: 's4', kind: 'support', action: tri('گزارش هم‌پوشانی اشتراک را دریافت کرد', 'downloaded the subscription overlap report', 'a téléchargé le rapport de chevauchement'), tenantId: null, reason: 'Monthly review', when: 60 * 70 },
];

/* tasks that need the owner's attention (task feed first, widgets second) */
export type TaskKind = 'trial' | 'provisioning' | 'invoice' | 'seats' | 'mfa' | 'offboarding';
export interface OwnerTask { id: string; kind: TaskKind; tenantId: string; title: Tri; due: number /* days; negative = overdue */; concept?: boolean }
export const TASKS: OwnerTask[] = [
  { id: 'k1', kind: 'provisioning', tenantId: 't12', title: tri('ساخت شرکت متوقف شده؛ «ادامه‌ی ساخت» لازم است', 'Provisioning stopped; needs “resume provisioning”', 'Création arrêtée ; « reprendre la création » requis'), due: 0 },
  { id: 'k2', kind: 'trial', tenantId: 't6', title: tri('دوره‌ی آزمایشی تمام می‌شود؛ مشتری هنوز تصمیم نگرفته', 'Trial ends; no decision from the customer yet', 'Fin d’essai ; pas encore de décision'), due: 2 },
  { id: 'k3', kind: 'invoice', tenantId: 't33', title: tri('صورتحساب آبان ۱۸ روز عقب افتاده', 'November invoice 18 days overdue', 'Facture de novembre en retard de 18 jours'), due: -18, concept: true },
  { id: 'k4', kind: 'seats', tenantId: 't1', title: tri('۹۸٪ صندلی‌ها پر است؛ پیشنهاد ارتقا', '98% of seats used; suggest an upgrade', '98 % des licences utilisées ; proposer une montée'), due: 5 },
  { id: 'k5', kind: 'trial', tenantId: 't25', title: tri('دوره‌ی آزمایشی تمام می‌شود؛ ۱۱ کاربر فعال', 'Trial ends; 11 active users', 'Fin d’essai ; 11 utilisateurs actifs'), due: 4 },
  { id: 'k6', kind: 'mfa', tenantId: 't41', title: tri('مدیر شرکت ورود دومرحله‌ای را راه نینداخته', 'Company admin has not set up two-step sign-in', 'L’admin n’a pas activé la double authentification'), due: 1 },
  { id: 'k7', kind: 'offboarding', tenantId: 't15', title: tri('خروجی داده آماده‌ی تحویل به مشتری است', 'Data export ready to hand over', 'Export des données prêt à remettre'), due: 3 },
  { id: 'k8', kind: 'invoice', tenantId: 't44', title: tri('پرداخت کارت رد شد (تلاش دوم)', 'Card payment failed (second attempt)', 'Paiement par carte refusé (2e essai)'), due: -3, concept: true },
  { id: 'k9', kind: 'provisioning', tenantId: 't28', title: tri('ایمیل مدیر شرکت برگشت خورد', 'Company admin e-mail bounced', 'E-mail de l’administrateur rejeté'), due: 0 },
];

/* feature flags (three levels: everyone, a company kind, one company) */
export interface Flag { key: string; name: Tri; level: 'global' | 'kind' | 'tenant'; on: boolean }
export const FLAGS: Flag[] = [
  { key: 'schedule.gantt-v2', name: tri('نمودار گانت نسل دوم', 'Gantt chart v2', 'Gantt v2'), level: 'kind', on: false },
  { key: 'site.offline-capture', name: tri('ثبت گزارش روزانه بدون اینترنت', 'Offline daily report capture', 'Saisie hors ligne'), level: 'tenant', on: false },
  { key: 'ai.ask-pax', name: tri('دستیار Ask PAX', 'Ask PAX assistant', 'Assistant Ask PAX'), level: 'global', on: false },
  { key: 'core.saved-views-shared', name: tri('نماهای ذخیره‌شده‌ی مشترک', 'Shared saved views', 'Vues partagées'), level: 'global', on: true },
  { key: 'pc.evm-dashboard', name: tri('داشبورد ارزش کسب‌شده', 'Earned value dashboard', 'Tableau valeur acquise'), level: 'tenant', on: true },
];

/* ---------------------------------------------------------------- dashboard series (sample) */

export const WEEKS = Array.from({ length: 12 }, (_, i) => isoDaysFrom(-7 * (11 - i)));
const series = (seed: number, start: number, drift: number, noise: number) => {
  const r = rng(seed); let v = start;
  return WEEKS.map(() => { v = Math.max(0, v + drift + (r() - 0.5) * noise); return Math.round(v); });
};
export const SPARK = {
  active: series(11, 28, 0.9, 1.6),
  trialsEnding: series(12, 3, 0.2, 2.4),
  seats: series(13, 1480, 52, 60),
  beta: [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2],
};
/* months of the concept revenue widget (sample, billing not built) */
export const MONTHS = Array.from({ length: 12 }, (_, i) => { const d = new Date(Date.UTC(2025, 11 + i, 1)); return d.toISOString().slice(0, 10); });
export const MRR_SAMPLE = (() => {
  const r = rng(77); let v = 38_000; const actual: number[] = []; const plan: number[] = [];
  MONTHS.forEach((_, i) => { v += 2600 + r() * 3400 - (i === 6 ? 4200 : 0); actual.push(Math.round(v / 100) * 100); plan.push(40_000 + i * 4200); });
  return { actual, plan };
})();
export const NEW_TENANTS = MONTHS.map((m, i) => { const r = rng(300 + i); return { x: m, values: [1 + Math.round(r() * 4), 2 + Math.round(r() * 5)] }; });

/* synthetic system health (sample, not connected to monitoring) */
export const HEALTH_TILES = [
  { key: 'api', name: tri('API', 'API', 'API'), value: '182 ms', sub: tri('p95 پاسخ؛ دسترس‌پذیری ۹۹٫۹۸٪', 'p95 latency; 99.98% uptime', 'latence p95 ; dispo. 99,98 %'), state: 'ok' as const, spark: [190, 176, 181, 205, 188, 179, 184, 170, 192, 186, 178, 182] },
  { key: 'db', name: tri('پایگاه داده', 'Database', 'Base de données'), value: '41%', sub: tri('ظرفیت اتصال؛ تأخیر نسخه‌ی پشتیبان ۰٫۴ ثانیه', 'connection pool; replica lag 0.4 s', 'pool ; retard réplica 0,4 s'), state: 'ok' as const, spark: [33, 35, 38, 36, 40, 44, 39, 37, 42, 45, 43, 41] },
  { key: 'queue', name: tri('صف کارها', 'Job queue', 'File de tâches'), value: '3', sub: tri('کار ناموفق در ۲۴ ساعت؛ ۱۲ در انتظار', 'failed jobs in 24 h; 12 waiting', 'échecs en 24 h ; 12 en attente'), state: 'warn' as const, spark: [0, 0, 1, 0, 0, 2, 1, 0, 0, 1, 3, 3] },
  { key: 'backup', name: tri('پشتیبان‌گیری', 'Backups', 'Sauvegardes'), value: '02:10', sub: tri('آخرین پشتیبان موفق؛ بازیابی آزمایشی ۳ روز پیش', 'last good backup; restore test 3 days ago', 'dernière sauvegarde ; test de restauration il y a 3 j'), state: 'ok' as const, spark: [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1] },
];
