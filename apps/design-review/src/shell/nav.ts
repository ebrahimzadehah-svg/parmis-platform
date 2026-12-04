/* Navigation model of the three contexts (docs/design/APPLICATION_SHELL_ARCHITECTURE.md). Owner, company and project
   contexts never mix: the owner console is a separate application, a project changes the sidebar to its own sections. */
import type { LucideIcon } from 'lucide-react';
import {
  Activity, BadgeCheck, BarChart3, Bell, Blocks, BookOpen, Boxes, Building2, CalendarRange, CheckCheck, ClipboardCheck, CreditCard, FileStack, Flag,
  FolderKanban, Gauge, Globe, HardHat, Home, Inbox, KeyRound, Landmark, LifeBuoy, ListChecks, Package, Receipt, Rocket, ScrollText,
  Settings, ShieldAlert, ShieldCheck, ShoppingCart, Sparkles, Star, Tags, Users, Wallet, Workflow,
} from 'lucide-react';
import { tri, type Tri } from '../lib/i18n';
import type { Screen } from '../lib/prefs';

export type Context = 'owner' | 'company' | 'project';
/* live: works in the review; planned: an honest placeholder, never shown as working */
export interface NavItem { key: string; label: Tri; icon: LucideIcon; screen?: Screen; sub?: string; count?: number; planned?: boolean; accent?: string }
export interface NavSection { label?: Tri; items: NavItem[] }

export const OWNER_NAV: NavSection[] = [
  { items: [
    { key: 'overview', label: tri('نمای کلی پلتفرم', 'Platform overview', 'Vue d’ensemble'), icon: Gauge, screen: 'owner' },
  ] },
  { label: tri('مشتریان', 'Customers', 'Clients'), items: [
    { key: 'tenants', label: tri('شرکت‌ها', 'Companies', 'Entreprises'), icon: Building2, screen: 'companies' },
    { key: 'users', label: tri('کاربران', 'Users', 'Utilisateurs'), icon: Users },
    { key: 'support', label: tri('پشتیبانی', 'Support', 'Support'), icon: LifeBuoy, planned: true },
  ] },
  { label: tri('محصول و فروش', 'Product and revenue', 'Produit et revenus'), items: [
    { key: 'registry', label: tri('ثبت ماژول‌ها', 'Module registry', 'Registre des modules'), icon: Blocks },
    { key: 'catalogue', label: tri('کاتالوگ تجاری', 'Commercial catalogue', 'Catalogue commercial'), icon: Package },
    { key: 'subs', label: tri('اشتراک‌ها', 'Subscriptions', 'Abonnements'), icon: Receipt },
    { key: 'pricing', label: tri('قیمت و بسته‌ها', 'Pricing and bundles', 'Tarifs et offres'), icon: Tags, planned: true },
    { key: 'billing', label: tri('صورتحساب و درآمد', 'Billing and revenue', 'Facturation et revenus'), icon: CreditCard, planned: true },
    { key: 'analytics', label: tri('تحلیل مشتریان', 'Customer analytics', 'Analyse clients'), icon: BarChart3, planned: true },
  ] },
  { label: tri('عملیات', 'Operations', 'Exploitation'), items: [
    { key: 'flags', label: tri('کلیدهای امکانات', 'Feature flags', 'Drapeaux de fonctions'), icon: Flag },
    { key: 'releases', label: tri('انتشارها', 'Releases', 'Versions'), icon: Rocket, planned: true },
    { key: 'health', label: tri('سلامت سامانه', 'System health', 'Santé du système'), icon: Activity },
    { key: 'security', label: tri('امنیت', 'Security', 'Sécurité'), icon: ShieldCheck },
    { key: 'audit', label: tri('گزارش فعالیت‌ها', 'Audit log', 'Journal d’audit'), icon: ScrollText },
    { key: 'website', label: tri('محتوای وب‌سایت', 'Website content', 'Contenu du site'), icon: Globe, planned: true },
    { key: 'ai', label: tri('PAX Intelligence', 'PAX Intelligence', 'PAX Intelligence'), icon: Sparkles, planned: true },
    { key: 'psettings', label: tri('تنظیمات پلتفرم', 'Platform settings', 'Paramètres'), icon: Settings },
  ] },
];

export const COMPANY_NAV: NavSection[] = [
  { items: [
    { key: 'home', label: tri('امروز من', 'My day', 'Ma journée'), icon: Home, screen: 'home' },
    { key: 'approvals', label: tri('تأییدها', 'Approvals', 'Approbations'), icon: CheckCheck, screen: 'approvals', count: 8 },
    { key: 'inbox', label: tri('صندوق کار', 'Inbox', 'Boîte de travail'), icon: Inbox, count: 3 },
  ] },
  { label: tri('محبوب‌ها', 'Favourites', 'Favoris'), items: [
    { key: 'fav-sched', label: tri('برنامه‌ی RF-2041', 'RF-2041 schedule', 'Planning RF-2041'), icon: Star, screen: 'schedule' },
    { key: 'fav-po', label: tri('سفارش‌های خرید باز', 'Open purchase orders', 'Commandes ouvertes'), icon: Star, screen: 'grid' },
  ] },
  /* Design System v3: one navigation, in the order of a contractor's work; a module opens its own sections in this same
     sidebar (MODULE_NAV), never in a second menu on the page */
  { label: tri('ماژول‌ها', 'Modules', 'Modules'), items: [
    { key: 'projects', label: tri('پروژه‌ها و کارگاه', 'Projects and site', 'Projets et chantier'), icon: FolderKanban, screen: 'project', accent: '#0E7490' },
    { key: 'docs', label: tri('مهندسی و مدارک', 'Engineering and documents', 'Ingénierie et documents'), icon: FileStack, accent: '#475569' },
    { key: 'procurement', label: tri('خرید و انبار', 'Procurement and stores', 'Achats et magasins'), icon: ShoppingCart, screen: 'grid', accent: '#B45309' },
    { key: 'quality', label: tri('کیفیت', 'Quality', 'Qualité'), icon: BadgeCheck, screen: 'module', sub: 'quality', accent: '#2F6FDB' },
    { key: 'hse', label: tri('ایمنی و محیط زیست', 'Health, safety, environment', 'HSE'), icon: ShieldAlert, screen: 'module', sub: 'hse', accent: '#C2671B' },
    { key: 'hr', label: tri('منابع انسانی', 'People', 'Personnel'), icon: Users, screen: 'module', sub: 'hr', accent: '#7559E0' },
    { key: 'finance', label: tri('مالی', 'Finance', 'Finance'), icon: Landmark, screen: 'module', sub: 'finance', accent: '#168575' },
    { key: 'reports', label: tri('گزارش‌ها', 'Reports', 'Rapports'), icon: BarChart3, accent: '#64748B' },
  ] },
];

type ModNavKey = 'finance' | 'hse' | 'quality' | 'hr';
const G = (fa: string, en: string, fr: string, items: [string, string, string][], icon: LucideIcon): NavSection => ({ label: tri(fa, en, fr), items: items.map(([a, b, c]) => ({ key: b, label: tri(a, b, c), icon })) });
/* the sections of each module, shown in the sidebar once the module is open */
export const MODULE_NAV: Record<ModNavKey, { title: Tri; accent: string; icon: LucideIcon; sections: NavSection[] }> = {
  finance: { title: tri('مالی و حسابداری', 'Finance and accounting', 'Finance et comptabilité'), accent: '#168575', icon: Landmark, sections: [
    G('حسابداری', 'Accounting', 'Comptabilité', [['اسناد', 'Vouchers', 'Écritures'], ['سرفصل حساب‌ها', 'Chart of accounts', 'Plan comptable'], ['سال و بستن سال', 'Years and year end', 'Exercices et clôture']], Receipt),
    G('دریافت و پرداخت', 'Receipts and payments', 'Trésorerie', [['خزانه', 'Treasury', 'Trésorerie'], ['چک‌ها', 'Cheques', 'Chèques'], ['تطبیق بانک', 'Bank reconciliation', 'Rapprochement'], ['درخواست پرداخت', 'Payment requests', 'Paiements']], Wallet),
    G('فروش و خرید', 'Sales and purchases', 'Ventes et achats', [['فاکتورها', 'Invoices', 'Factures'], ['طرف حساب‌ها', 'Parties', 'Tiers'], ['سنی بدهی و طلب', 'Aging', 'Balance âgée']], CreditCard),
    G('دارایی و پروژه', 'Assets and projects', 'Actifs et projets', [['دارایی ثابت', 'Fixed assets', 'Immobilisations'], ['سود و زیان پروژه', 'Project P&L', 'Résultat par projet'], ['بودجه', 'Budget', 'Budget']], Boxes),
    G('گزارش‌های قانونی', 'Statutory reports', 'Déclarations', [['تراز و صورت‌های مالی', 'Trial balance and statements', 'Balance et états'], ['اظهارنامه‌ی عملکرد', 'Tax return', 'Déclaration']], ScrollText),
  ] },
  hse: { title: tri('ایمنی، بهداشت و محیط زیست', 'Health, safety and environment', 'Santé, sécurité, environnement'), accent: '#C2671B', icon: ShieldAlert, sections: [
    G('رویدادها', 'Events', 'Événements', [['حادثه‌ها', 'Incidents', 'Incidents'], ['مشاهده‌ها', 'Observations', 'Observations'], ['بررسی‌ها', 'Investigations', 'Enquêtes']], ShieldAlert),
    G('پیشگیری', 'Prevention', 'Prévention', [['اقدام‌ها', 'Actions', 'Actions'], ['درس‌آموخته‌ها', 'Lessons', 'Retours'], ['بازدیدها', 'Inspections', 'Inspections']], ClipboardCheck),
    G('گزارش‌ها', 'Reports', 'Rapports', [['شاخص‌ها', 'Indicators', 'Indicateurs'], ['رعایت رویه‌ها', 'Compliance', 'Conformité']], BarChart3),
  ] },
  quality: { title: tri('کنترل و تضمین کیفیت', 'Quality control and assurance', 'Contrôle et assurance qualité'), accent: '#2F6FDB', icon: BadgeCheck, sections: [
    G('بازرسی', 'Inspection', 'Contrôle', [['چک‌لیست‌ها', 'Checklists', 'Listes'], ['ورود کالا', 'Receiving', 'Réception'], ['نقاط توقف', 'Hold points', 'Points d\'arrêt']], ClipboardCheck),
    G('عدم‌انطباق', 'Nonconformity', 'Non-conformité', [['NCRها', 'NCRs', 'NC'], ['اقدام اصلاحی', 'CAPA', 'CAPA']], BadgeCheck),
    G('سیستم', 'System', 'Système', [['ممیزی‌ها', 'Audits', 'Audits'], ['قالب‌ها', 'Templates', 'Modèles']], ListChecks),
  ] },
  hr: { title: tri('منابع انسانی', 'Human resources', 'Ressources humaines'), accent: '#7559E0', icon: Users, sections: [
    G('کارکنان', 'People', 'Personnel', [['پرونده‌ها', 'Records', 'Dossiers'], ['قراردادها', 'Contracts', 'Contrats']], Users),
    G('زمان', 'Time', 'Temps', [['حضور و غیاب', 'Attendance', 'Pointage'], ['شیفت‌ها', 'Shifts', 'Équipes'], ['مرخصی', 'Leave', 'Congés'], ['ساعت‌زنی', 'Time clock', 'Badgeuse']], CalendarRange),
    G('حقوق', 'Payroll', 'Paie', [['بستن ماه', 'Month close', 'Clôture du mois'], ['خروجی حقوق', 'Payroll exports', 'Exports de paie']], Wallet),
  ] },
};
export const moduleNav = (sub: string | null) => MODULE_NAV[(sub as ModNavKey) in MODULE_NAV ? (sub as ModNavKey) : 'finance'];

export const PROJECT_NAV: NavSection[] = [
  { items: [
    { key: 'overview', label: tri('داشبورد پروژه', 'Project dashboard', 'Tableau de bord'), icon: Gauge, screen: 'project' },
    { key: 'schedule', label: tri('برنامه‌ی زمانی', 'Schedule', 'Planning'), icon: CalendarRange, screen: 'schedule' },
    { key: 'progress', label: tri('پیشرفت و EVM', 'Progress and EVM', 'Avancement et EVM'), icon: Activity },
    { key: 'site', label: tri('کارگاه', 'Site', 'Chantier'), icon: HardHat },
    { key: 'docs', label: tri('مدارک مهندسی', 'Engineering documents', 'Documents'), icon: BookOpen },
    { key: 'procurement', label: tri('خرید پروژه', 'Project procurement', 'Achats projet'), icon: Boxes, screen: 'grid' },
    { key: 'contracts', label: tri('قرارداد و صورت‌وضعیت', 'Contract and billing', 'Contrat et situations'), icon: ClipboardCheck },
    { key: 'cost', label: tri('هزینه', 'Cost', 'Coûts'), icon: Wallet },
    { key: 'risk', label: tri('ریسک و HAZOP', 'Risk and HAZOP', 'Risques et HAZOP'), icon: ShieldAlert, screen: 'hazop' },
    { key: 'team', label: tri('تیم', 'Team', 'Équipe'), icon: Users },
  ] },
];

export const SETTINGS_ITEMS: NavItem[] = [
  { key: 'roles', label: tri('نقش‌ها و دسترسی', 'Roles and access', 'Rôles et accès'), icon: KeyRound, screen: 'roles' },
  { key: 'workflows', label: tri('گردش‌های تأیید', 'Approval flows', 'Circuits d’approbation'), icon: Workflow },
  { key: 'org', label: tri('سازمان', 'Organisation', 'Organisation'), icon: Building2 },
  { key: 'checklists', label: tri('فرم‌ها', 'Forms', 'Formulaires'), icon: ListChecks },
  { key: 'notif', label: tri('اعلان‌ها', 'Notifications', 'Notifications'), icon: Bell },
];

export const contextOf = (s: Screen): Context => (s === 'owner' || s === 'companies' ? 'owner' : s === 'project' || s === 'schedule' || s === 'hazop' ? 'project' : 'company');
