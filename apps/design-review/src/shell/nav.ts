/* Navigation model of the three contexts (docs/design/APPLICATION_SHELL_ARCHITECTURE.md). Owner, company and project
   contexts never mix: the owner console is a separate application, a project changes the sidebar to its own sections. */
import type { LucideIcon } from 'lucide-react';
import {
  Activity, BarChart3, Bell, Blocks, BookOpen, Boxes, Building2, CalendarRange, CheckCheck, ClipboardCheck, CreditCard, FileStack, Flag,
  FolderKanban, Gauge, Globe, HardHat, Home, Inbox, KeyRound, Landmark, LayoutGrid, LifeBuoy, ListChecks, Package, Receipt, Rocket, ScrollText,
  Settings, ShieldAlert, ShieldCheck, ShoppingCart, Sparkles, Star, Tags, Users, Wallet, Workflow,
} from 'lucide-react';
import { tri, type Tri } from '../lib/i18n';
import type { Screen } from '../lib/prefs';

export type Context = 'owner' | 'company' | 'project';
/* live: works in the review; planned: an honest placeholder, never shown as working */
export interface NavItem { key: string; label: Tri; icon: LucideIcon; screen?: Screen; sub?: string; count?: number; planned?: boolean }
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
  { label: tri('کار شرکت', 'Company work', 'Activité'), items: [
    { key: 'projects', label: tri('پروژه‌ها', 'Projects', 'Projets'), icon: FolderKanban, screen: 'project' },
    { key: 'procurement', label: tri('خرید', 'Procurement', 'Achats'), icon: ShoppingCart, screen: 'grid' },
    { key: 'finance', label: tri('مالی', 'Finance', 'Finance'), icon: Landmark },
    { key: 'hr', label: tri('منابع انسانی', 'People', 'Personnel'), icon: Users },
    { key: 'hse', label: tri('HSE و ریسک', 'HSE and risk', 'HSE et risques'), icon: ShieldAlert, screen: 'hazop' },
    { key: 'docs', label: tri('مدارک', 'Documents', 'Documents'), icon: FileStack },
    { key: 'reports', label: tri('گزارش‌ها', 'Reports', 'Rapports'), icon: BarChart3 },
    { key: 'all', label: tri('همه‌ی ماژول‌ها', 'All modules', 'Tous les modules'), icon: LayoutGrid, screen: 'launcher' },
  ] },
];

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
