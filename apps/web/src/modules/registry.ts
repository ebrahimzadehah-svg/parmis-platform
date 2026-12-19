/* Module registry of the web app (PHASE5_PLAN 5.2; ARCHITECTURE_BLUEPRINT 6). Each business module declares its place in
   the navigation here: its pages, the permission each page needs and whether it works per company, per project or both
   (ADR-006). The shell shows a module only when the company is entitled to it (GET me/access modules) AND the user has a
   permission of it; the API checks both again on every call. Modules of later phases are listed without pages: if a
   company is entitled to one before its pages exist, its landing page says so instead of an empty screen. */
import type { LucideIcon } from 'lucide-react';
import { BarChart3, Boxes, Building, Factory, FileSignature, FileText, Gauge, HardHat, Handshake, Landmark, Leaf, Mail, ShieldAlert, ShieldCheck, ShoppingCart, Truck, Users, Wrench, BadgeCheck } from 'lucide-react';

export type ModuleScope = 'company' | 'project' | 'hybrid';
/* permission: the page opens for whoever holds it, or any one of a list */
export interface ModulePage { path: string; labelKey: string; permission: string | string[]; scope: 'company' | 'project' }
export interface WebModule { key: string; icon: LucideIcon; scope: ModuleScope; pages: ModulePage[] }

export const BUSINESS_MODULES: WebModule[] = [
  { key: 'project-controls', icon: Gauge, scope: 'project', pages: [
    { path: 'schedule', labelKey: 'schedule', permission: 'project-controls.schedule.view', scope: 'project' },
    { path: 'milestones', labelKey: 'milestones', permission: 'project-controls.schedule.view', scope: 'project' },
    { path: 'resources', labelKey: 'res', permission: 'project-controls.schedule.view', scope: 'project' },
    { path: 'cost', labelKey: 'cost', permission: 'project-controls.cost.view', scope: 'project' },
    { path: 'lookahead', labelKey: 'la', permission: 'project-controls.schedule.view', scope: 'project' },
    /* ADR-089: progress other modules propose, waiting for project controls */
    { path: 'progress', labelKey: 'pgp', permission: 'project-controls.schedule.view', scope: 'project' },
    { path: 'changes', labelKey: 'chg', permission: 'project-controls.schedule.view', scope: 'project' },
    /* F-012: the project risk register and its Monte Carlo analysis */
    { path: 'risks', labelKey: 'pc1.risk', permission: 'project-controls.schedule.view', scope: 'project' },
    /* F-006: three-level physical progress weights and stage percentages */
    { path: 'weights', labelKey: 'pc1.wt', permission: 'project-controls.schedule.view', scope: 'project' },
    /* F-009: the project's cash flow (needs the cost permission) */
    { path: 'cashflow', labelKey: 'pc1.cf', permission: 'project-controls.cost.view', scope: 'project' },
    /* F-010: people and machines, planned versus the approved daily reports */
    { path: 'actuals', labelKey: 'pc1.ra', permission: 'project-controls.schedule.view', scope: 'project' },
    { path: 'report', labelKey: 'report', permission: 'project-controls.schedule.view', scope: 'project' },
  ] },
  { key: 'site', icon: HardHat, scope: 'project', pages: [
    { path: 'daily', labelKey: 'site', permission: ['site.report.create', 'site.report.view', 'site.report.approve', 'site.settings.manage'], scope: 'project' },
    /* work fronts (WF-1): the technical office's packages, crews and readiness */
    { path: 'fronts', labelKey: 'wf', permission: ['site.workfront.view', 'site.workfront.plan'], scope: 'project' },
  ] },
  { key: 'engineering', icon: FileText, scope: 'hybrid', pages: [] },
  { key: 'correspondence', icon: Mail, scope: 'hybrid', pages: [] },
  { key: 'procurement', icon: ShoppingCart, scope: 'hybrid', pages: [] },
  { key: 'inventory', icon: Boxes, scope: 'hybrid', pages: [] },
  { key: 'manufacturing', icon: Factory, scope: 'company', pages: [] },
  { key: 'sales', icon: Handshake, scope: 'company', pages: [] },
  { key: 'contracts', icon: FileSignature, scope: 'hybrid', pages: [] },
  { key: 'subcontracts', icon: Truck, scope: 'project', pages: [] },
  { key: 'finance', icon: Landmark, scope: 'hybrid', pages: [] },
  { key: 'hr', icon: Users, scope: 'hybrid', pages: [] },
  { key: 'equipment', icon: Wrench, scope: 'hybrid', pages: [] },
  { key: 'hse-quality', icon: ShieldCheck, scope: 'hybrid', pages: [
    { path: 'hse', labelKey: 'hse', permission: ['hse-quality.report.create', 'hse-quality.record.view', 'hse-quality.record.manage'], scope: 'project' },
  ] },
  /* ADR-049: quality assurance and control, apart from health and safety */
  { key: 'quality', icon: BadgeCheck, scope: 'hybrid', pages: [
    { path: 'quality', labelKey: 'quality', permission: ['quality.record.view', 'quality.record.request', 'quality.record.manage'], scope: 'project' },
  ] },
  { key: 'risk', icon: ShieldAlert, scope: 'hybrid', pages: [] },
  { key: 'energy', icon: Leaf, scope: 'hybrid', pages: [] },
  { key: 'analytics', icon: BarChart3, scope: 'company', pages: [] },
  { key: 'company-management', icon: Building, scope: 'company', pages: [] },
];

/* Contract scope of a project (PC-5; legacy sc.js SC_MOD): a module that serves one section of the contract is hidden in
   a project whose scope leaves that section out. Its data is not touched. */
export const MODULE_SECTION: Record<string, 'G' | 'E' | 'P' | 'C'> = { engineering: 'E', procurement: 'P', site: 'C', 'hse-quality': 'C' };
export const inContractScope = (moduleKey: string, scope: readonly string[] | undefined) => { const k = MODULE_SECTION[moduleKey]; return !k || !scope || scope.includes(k); };

export const moduleOf = (key: string) => BUSINESS_MODULES.find((m) => m.key === key);

/* Project tabs of the entitled modules whose page permission the user holds somewhere (the API decides per project) */
export function projectPages(entitled: readonly string[], permissions: readonly string[]): (ModulePage & { module: string })[] {
  return BUSINESS_MODULES.filter((m) => entitled.includes(m.key)).flatMap((m) => m.pages.filter((p) => p.scope === 'project' && (Array.isArray(p.permission) ? p.permission.some((x) => permissions.includes(x)) : permissions.includes(p.permission))).map((p) => ({ ...p, module: m.key })));
}

/* Modules shown to this user: entitled to the company, and either the user holds one of its permissions or the module
   has no pages yet (then its landing page explains that it is coming). */
export function visibleModules(entitled: readonly string[], permissions: readonly string[]): WebModule[] {
  return BUSINESS_MODULES.filter((m) => entitled.includes(m.key) && (m.pages.length === 0 || permissions.some((p) => p.startsWith(`${m.key}.`))));
}

