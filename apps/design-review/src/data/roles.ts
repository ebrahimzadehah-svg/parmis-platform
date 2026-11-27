/* Roles and permissions of the sample company (design review 2). SYNTHETIC: roles, members, exceptions and the template
   update are invented. The concepts follow the real permission model (docs/phase1/PERMISSION_MODEL.md):
   permission keys `<module>.<resource>.<action>`, roles copied from versioned templates (an edited role gets a
   "template update proposal" instead of a silent change; only company-admin is locked), scopes company / legal
   entity / unit / project / own (plus "projects they are a member of"), individual allow/deny exceptions where deny
   always wins, sensitive permissions, and module subscription checked before any permission. */
import { tri, type Tri } from '../lib/i18n';
import { COMPANY, PROJECTS, type ModuleKey } from './core';

export type Action = 'view' | 'create' | 'manage' | 'approve';
export const ACTIONS: { key: Action; label: Tri; hint: Tri }[] = [
  { key: 'view', label: tri('دیدن', 'View', 'Voir'), hint: tri('باز کردن و خواندن', 'Open and read', 'Ouvrir et lire') },
  { key: 'create', label: tri('ایجاد', 'Create', 'Créer'), hint: tri('ساختن مورد تازه و فرستادن', 'Add new items and submit them', 'Ajouter et soumettre') },
  { key: 'manage', label: tri('مدیریت', 'Manage', 'Gérer'), hint: tri('ویرایش، حذف و تنظیمات', 'Edit, delete and configure', 'Modifier, supprimer, paramétrer') },
  { key: 'approve', label: tri('تأیید', 'Approve', 'Approuver'), hint: tri('تأیید، رد یا بازگرداندن؛ با سقف اختیار', 'Approve, reject or return — within approval limits', 'Approuver, rejeter, renvoyer — selon les plafonds') },
];

export interface Resource { key: string; name: Tri; hint: Tri; actions: Action[]; sensitive?: Action[] }
export interface PermModule { key: 'company' | ModuleKey; name: Tri; entitled: boolean; resources: Resource[] }

const r = (key: string, name: Tri, hint: Tri, actions: Action[], sensitive?: Action[]): Resource => ({ key, name, hint, actions, sensitive });

export const PERM_MODULES: PermModule[] = [
  { key: 'company', name: tri('شرکت و دسترسی', 'Company and access', 'Entreprise et accès'), entitled: true, resources: [
    r('member', tri('اعضا', 'Members', 'Membres'), tri('دعوت افراد و دادن نقش', 'Invite people and give them roles', 'Inviter et attribuer des rôles'), ['view', 'create', 'manage']),
    r('role', tri('نقش‌ها', 'Roles', 'Rôles'), tri('همین صفحه', 'This very page', 'Cette page'), ['view', 'manage'], ['manage']),
    r('org-structure', tri('ساختار سازمانی', 'Organisation structure', 'Structure'), tri('شخصیت حقوقی و واحدها', 'Legal entities and units', 'Entités et unités'), ['view', 'manage']),
    r('project', tri('پروژه‌ها', 'Projects', 'Projets'), tri('ساختن پروژه و تیم آن', 'Create projects and their teams', 'Créer projets et équipes'), ['view', 'create', 'manage']),
    r('audit-log', tri('گزارش فعالیت‌ها', 'Audit log', 'Journal d’audit'), tri('چه کسی، چه وقت، چه کرد', 'Who did what and when', 'Qui a fait quoi et quand'), ['view'], ['view']),
  ] },
  { key: 'project-controls', name: tri('کنترل پروژه', 'Project controls', 'Contrôle de projet'), entitled: true, resources: [
    r('schedule', tri('برنامه‌ی زمانی', 'Schedule', 'Planning'), tri('فعالیت‌ها، روابط و قیدها', 'Activities, links and constraints', 'Activités, liens, contraintes'), ['view', 'manage']),
    r('progress', tri('پیشرفت', 'Progress', 'Avancement'), tri('ثبت درصد پیشرفت', 'Record percent complete', 'Saisir l’avancement'), ['view', 'create', 'approve']),
    r('baseline', tri('مبنا (Baseline)', 'Baseline', 'Référence'), tri('تصویر ثابت برنامه برای مقایسه', 'Frozen copy of the plan to compare against', 'Copie figée du planning'), ['view', 'manage'], ['manage']),
    r('period', tri('دوره‌ی گزارش', 'Reporting period', 'Période'), tri('بستن دوره، بعد از آن عددها ثابت می‌شوند', 'Closing a period freezes its numbers', 'La clôture fige les chiffres'), ['view', 'approve'], ['approve']),
    r('evm', tri('ارزش کسب‌شده', 'Earned value', 'Valeur acquise'), tri('شاخص‌های SPI و CPI', 'SPI and CPI indicators', 'Indicateurs SPI et CPI'), ['view']),
  ] },
  { key: 'site', name: tri('کارگاه و گزارش روزانه', 'Site and daily reports', 'Chantier et rapports'), entitled: true, resources: [
    r('daily-report', tri('گزارش روزانه', 'Daily report', 'Rapport journalier'), tri('نیرو، ماشین‌آلات، کارهای انجام‌شده', 'Crew, equipment, work done', 'Effectifs, engins, travaux'), ['view', 'create', 'manage', 'approve']),
    r('attendance', tri('حضور و غیاب', 'Attendance', 'Présence'), tri('حضور نفرات کارگاه', 'Who was on site', 'Qui était sur site'), ['view', 'create', 'approve']),
  ] },
  { key: 'procurement', name: tri('خرید', 'Procurement', 'Achats'), entitled: true, resources: [
    r('purchase-request', tri('درخواست خرید', 'Purchase request', 'Demande d’achat'), tri('درخواست کالا یا خدمت', 'Ask for goods or services', 'Demander biens ou services'), ['view', 'create', 'approve']),
    r('purchase-order', tri('سفارش خرید', 'Purchase order', 'Bon de commande'), tri('سفارش به تأمین‌کننده', 'Order placed with a supplier', 'Commande au fournisseur'), ['view', 'create', 'manage', 'approve']),
    r('supplier', tri('تأمین‌کنندگان', 'Suppliers', 'Fournisseurs'), tri('فهرست و ارزیابی', 'List and evaluation', 'Liste et évaluation'), ['view', 'manage']),
  ] },
  { key: 'finance', name: tri('مالی و حسابداری', 'Finance and accounting', 'Finance et comptabilité'), entitled: true, resources: [
    r('voucher', tri('سند حسابداری', 'Accounting voucher', 'Pièce comptable'), tri('تأیید = ثبت قطعی در دفاتر', 'Approve = post to the ledger for good', 'Approuver = comptabiliser'), ['view', 'create', 'approve'], ['approve']),
    r('invoice', tri('فاکتور', 'Invoice', 'Facture'), tri('فاکتور خرید و فروش', 'Purchase and sales invoices', 'Factures achat et vente'), ['view', 'create', 'approve']),
    r('payment', tri('پرداخت', 'Payment', 'Paiement'), tri('پول از حساب شرکت خارج می‌شود', 'Money leaves the company account', 'L’argent quitte le compte'), ['view', 'create', 'approve'], ['approve']),
    r('budget', tri('بودجه', 'Budget', 'Budget'), tri('بودجه‌ی پروژه و واحد', 'Project and unit budgets', 'Budgets projet et unité'), ['view', 'manage', 'approve']),
  ] },
  { key: 'hse-quality', name: tri('HSE و کیفیت', 'HSE and quality', 'HSE et qualité'), entitled: true, resources: [
    r('incident', tri('رویداد و نزدیک‌به‌حادثه', 'Incident and near miss', 'Incident et presque-accident'), tri('گزارش و پیگیری', 'Report and follow up', 'Déclarer et suivre'), ['view', 'create', 'manage', 'approve']),
    r('inspection', tri('بازرسی', 'Inspection', 'Inspection'), tri('چک‌لیست و یافته‌ها', 'Checklists and findings', 'Listes et constats'), ['view', 'create', 'approve']),
    r('permit-to-work', tri('مجوز کار (PTW)', 'Permit to work', 'Permis de travail'), tri('کار گرم، فضای بسته، ارتفاع', 'Hot work, confined space, height', 'Point chaud, espace confiné, hauteur'), ['view', 'create', 'approve'], ['approve']),
  ] },
  { key: 'hr', name: tri('منابع انسانی', 'Human resources', 'Ressources humaines'), entitled: true, resources: [
    r('employee', tri('پرونده‌ی کارکنان', 'Employee records', 'Dossiers salariés'), tri('اطلاعات شخصی و قرارداد', 'Personal data and contract', 'Données et contrat'), ['view', 'create', 'manage']),
    r('payroll', tri('حقوق و دستمزد', 'Payroll', 'Paie'), tri('مبلغ حقوق هر نفر', 'What each person is paid', 'Salaire de chacun'), ['view', 'manage', 'approve'], ['view', 'manage', 'approve']),
    r('leave', tri('مرخصی', 'Leave', 'Congés'), tri('درخواست و تأیید مرخصی', 'Leave requests and approval', 'Demandes et validation'), ['view', 'create', 'approve']),
  ] },
  { key: 'equipment', name: tri('دارایی و نگهداری', 'Assets and maintenance', 'Actifs et maintenance'), entitled: false, resources: [
    r('asset', tri('دارایی‌ها', 'Assets', 'Actifs'), tri('تجهیزات و ماشین‌آلات', 'Equipment and machinery', 'Équipements et engins'), ['view', 'manage']),
    r('work-order', tri('دستور کار', 'Work order', 'Ordre de travail'), tri('تعمیر و نگهداری', 'Repair and maintenance', 'Réparation et entretien'), ['view', 'create', 'approve']),
  ] },
];

export const permKey = (m: string, res: string, a: Action) => `${m}.${res}.${a}`;
export const ALL_PERMS = PERM_MODULES.flatMap((m) => m.resources.flatMap((res) => res.actions.map((a) => ({ key: permKey(m.key, res.key, a), module: m, resource: res, action: a }))));
export const perm = (k: string) => ALL_PERMS.find((p) => p.key === k)!;
export const isSensitive = (k: string) => { const p = perm(k); return !!p.resource.sensitive?.includes(p.action); };

/* ---------------------------------------------------------------- scopes */

export type ScopeKind = 'company' | 'legal-entity' | 'unit' | 'project' | 'member-of' | 'own';
export const SCOPE_META: Record<ScopeKind, { label: Tri; hint: Tri }> = {
  company: { label: tri('کل شرکت', 'Whole company', 'Toute l’entreprise'), hint: tri('همه‌ی رکوردهای شرکت', 'Every record in the company', 'Tous les enregistrements') },
  'legal-entity': { label: tri('شخصیت حقوقی', 'Legal entity', 'Entité juridique'), hint: tri('رکوردهای یک شرکت ثبتی زیرمجموعه', 'Records of one registered entity', 'Enregistrements d’une entité') },
  unit: { label: tri('واحد سازمانی', 'Unit', 'Unité'), hint: tri('رکوردهای یک واحد و پروژه‌هایش', 'Records of one unit and its projects', 'Une unité et ses projets') },
  project: { label: tri('پروژه', 'Project', 'Projet'), hint: tri('فقط یک پروژه', 'One project only', 'Un seul projet') },
  'member-of': { label: tri('پروژه‌های عضو', 'Projects they belong to', 'Projets dont membre'), hint: tri('هر پروژه‌ای که عضو تیمش است؛ با تغییر تیم خودکار عوض می‌شود', 'Any project whose team they are on; follows team changes automatically', 'Tout projet dont la personne est membre ; suit l’équipe') },
  own: { label: tri('فقط موارد خودش', 'Own records only', 'Ses propres éléments'), hint: tri('رکوردهایی که خودش ساخته یا به او سپرده شده', 'Records they created or that are assigned to them', 'Créés par elle ou qui lui sont confiés') },
};
export const UNITS = [tri('واحد منطقه‌ی جنوب', 'South region unit', 'Unité région Sud'), tri('واحد منطقه‌ی شمال', 'North region unit', 'Unité région Nord'), tri('واحد پتروشیمی', 'Petrochemical unit', 'Unité pétrochimie')];
/* which entity and unit each sample project belongs to, and who is on each team */
export const PROJECT_ORG: Record<string, { entity: number; unit: number; team: string[] }> = {
  p1: { entity: 0, unit: 0, team: ['u1', 'u3', 'u4', 'u10'] },
  p2: { entity: 1, unit: 1, team: ['u3', 'u4'] },
  p3: { entity: 0, unit: 2, team: ['u1', 'u6', 'u8'] },
  p4: { entity: 1, unit: 1, team: ['u4'] },
  p5: { entity: 1, unit: 0, team: ['u3', 'u10'] },
};

export interface Scope { kind: ScopeKind; target?: string /* entity index, unit index or project id */ }
export function scopeLabel(s: Scope, L: (x: Tri) => string): string {
  if (s.kind === 'legal-entity') return L(COMPANY.entities[Number(s.target)]!);
  if (s.kind === 'unit') return L(UNITS[Number(s.target)]!);
  if (s.kind === 'project') return PROJECTS.find((p) => p.id === s.target)!.code;
  return L(SCOPE_META[s.kind].label);
}
/* does this scope reach records of this project? own = only part of them */
export function covers(s: Scope, projectId: string, personId: string): 'yes' | 'partial' | 'no' {
  const o = PROJECT_ORG[projectId]!;
  switch (s.kind) {
    case 'company': return 'yes';
    case 'legal-entity': return Number(s.target) === o.entity ? 'yes' : 'no';
    case 'unit': return Number(s.target) === o.unit ? 'yes' : 'no';
    case 'project': return s.target === projectId ? 'yes' : 'no';
    case 'member-of': return o.team.includes(personId) ? 'yes' : 'no';
    case 'own': return 'partial';
  }
}

/* ---------------------------------------------------------------- roles */

export interface Role {
  key: string; name: Tri; desc: Tri; kind: 'template' | 'custom'; locked?: boolean; customized?: boolean; templateVersion?: number;
  maxScope: ScopeKind; external: boolean; grants: string[]; extraMembers: number;
}

const g = (m: string, spec: Record<string, Action[]>) => Object.entries(spec).flatMap(([res, as]) => as.map((a) => permKey(m, res, a)));
const viewAll = (opts: { sensitive: boolean }) => ALL_PERMS.filter((p) => p.action === 'view' && (opts.sensitive || !p.resource.sensitive?.includes('view'))).map((p) => p.key);

const FINANCE_V3 = [
  ...g('finance', { voucher: ['view', 'create', 'approve'], invoice: ['view', 'create', 'approve'], payment: ['view', 'create', 'approve'], budget: ['view', 'manage'] }),
  ...g('procurement', { 'purchase-request': ['view'], 'purchase-order': ['view', 'approve'], supplier: ['view'] }),
  ...g('company', { project: ['view'], 'audit-log': ['view'] }),
  ...g('site', { 'daily-report': ['view'] }),
];
/* version 4 of the finance-manager template adds two permissions */
export const TEMPLATE_UPDATE = {
  role: 'finance-manager', from: 3, to: 4, published: '2026-11-20',
  added: [permKey('finance', 'budget', 'approve'), permKey('project-controls', 'evm', 'view')],
  why: tri('بودجه‌ی پروژه حالا گردش تأیید دارد؛ مدیر مالی شاخص ارزش کسب‌شده را برای پیش‌بینی هزینه می‌بیند.', 'Project budgets now have an approval flow; finance managers see earned value to forecast cost.', 'Les budgets ont un circuit d’approbation ; la valeur acquise aide la prévision des coûts.'),
};
export const FINANCE_V4 = [...FINANCE_V3, ...TEMPLATE_UPDATE.added];
/* what the sample company changed in its copy of finance-manager */
export const FINANCE_COMPANY_EDITS = { added: [permKey('hr', 'payroll', 'view')], removed: [permKey('finance', 'voucher', 'approve')] };

export const ROLES: Role[] = [
  { key: 'company-admin', name: tri('مدیر شرکت', 'Company admin', 'Administrateur'), desc: tri('اعضا، نقش‌ها و تنظیمات را اداره می‌کند. حذف‌ناپذیر است و دست‌کم یک عضو فعال با ورود دومرحله‌ای لازم دارد.', 'Runs members, roles and settings. Cannot be deleted and always needs at least one active member with two-step sign-in.', 'Gère membres, rôles et paramètres. Non supprimable ; au moins un membre actif avec double authentification.'),
    kind: 'template', locked: true, templateVersion: 5, maxScope: 'company', external: false, extraMembers: 1,
    grants: [...g('company', { member: ['view', 'create', 'manage'], role: ['view', 'manage'], 'org-structure': ['view', 'manage'], project: ['view', 'create', 'manage'], 'audit-log': ['view'] }), ...viewAll({ sensitive: false })] },
  { key: 'executive', name: tri('مدیریت ارشد', 'Executive', 'Direction'), desc: tri('همه‌چیز را می‌بیند و تصمیم‌های بزرگ را تأیید می‌کند.', 'Sees everything and approves the big decisions.', 'Voit tout et approuve les grandes décisions.'),
    kind: 'template', templateVersion: 3, maxScope: 'company', external: false, extraMembers: 2,
    grants: [...viewAll({ sensitive: true }), ...g('procurement', { 'purchase-order': ['approve'] }), ...g('finance', { payment: ['approve'], budget: ['approve'] }), ...g('hr', { leave: ['approve'] })] },
  { key: 'read-only', name: tri('فقط مشاهده', 'Read-only', 'Lecture seule'), desc: tri('می‌بیند ولی هیچ چیزی را تغییر نمی‌دهد؛ اطلاعات حساس را نمی‌بیند.', 'Can look but never change anything; does not see sensitive data.', 'Peut consulter sans rien modifier ; pas de données sensibles.'),
    kind: 'template', templateVersion: 2, maxScope: 'company', external: true, extraMembers: 18, grants: viewAll({ sensitive: false }) },
  { key: 'project-member', name: tri('عضو پروژه', 'Project member', 'Membre de projet'), desc: tri('در پروژه‌های خودش می‌بیند و گزارش روزانه و درخواست خرید می‌سازد.', 'Sees their projects and creates daily reports and purchase requests.', 'Voit ses projets, crée rapports et demandes d’achat.'),
    kind: 'template', templateVersion: 3, maxScope: 'project', external: true, extraMembers: 41,
    grants: [...g('company', { project: ['view'], member: ['view'] }), ...g('project-controls', { schedule: ['view'], progress: ['view'], evm: ['view'] }), ...g('site', { 'daily-report': ['view', 'create'], attendance: ['view'] }), ...g('procurement', { 'purchase-request': ['view', 'create'] }), ...g('hse-quality', { incident: ['view', 'create'], inspection: ['view'] })] },
  { key: 'project-controller', name: tri('کنترل پروژه', 'Project controller', 'Contrôleur de projet'), desc: tri('برنامه‌ی زمانی و پیشرفت را نگه می‌دارد و مبنا را تعیین می‌کند.', 'Keeps the schedule and progress up to date and sets baselines.', 'Tient planning et avancement, fixe les références.'),
    kind: 'template', templateVersion: 2, maxScope: 'project', external: false, extraMembers: 3,
    grants: [...g('company', { project: ['view'] }), ...g('project-controls', { schedule: ['view', 'manage'], progress: ['view', 'create', 'approve'], baseline: ['view', 'manage'], period: ['view'], evm: ['view'] }), ...g('site', { 'daily-report': ['view'] }), ...g('procurement', { 'purchase-order': ['view'] })] },
  { key: 'finance-manager', name: tri('مدیر مالی', 'Finance manager', 'Responsable financier'), desc: tri('سندها، فاکتورها و پرداخت‌ها را اداره می‌کند. به عضو بیرونی داده نمی‌شود.', 'Runs vouchers, invoices and payments. Cannot be given to external members.', 'Gère pièces, factures et paiements. Pas pour les externes.'),
    kind: 'template', customized: true, templateVersion: 3, maxScope: 'company', external: false, extraMembers: 1,
    grants: [...FINANCE_V3.filter((k) => !FINANCE_COMPANY_EDITS.removed.includes(k)), ...FINANCE_COMPANY_EDITS.added] },
  { key: 'hse-lead', name: tri('مسئول HSE', 'HSE lead', 'Responsable HSE'), desc: tri('نقش ساخته‌ی شرکت: رویدادها، بازرسی‌ها و مجوزهای کار را اداره می‌کند.', 'Made by your company: runs incidents, inspections and permits to work.', 'Créé par votre entreprise : incidents, inspections, permis.'),
    kind: 'custom', maxScope: 'unit', external: false, extraMembers: 2,
    grants: [...g('company', { project: ['view'] }), ...g('hse-quality', { incident: ['view', 'create', 'manage', 'approve'], inspection: ['view', 'create', 'approve'], 'permit-to-work': ['view', 'create', 'approve'] }), ...g('site', { 'daily-report': ['view'], attendance: ['view'] })] },
];
/* template contents (what "back to template" restores) */
export const TEMPLATE_GRANTS: Record<string, string[]> = Object.fromEntries(ROLES.filter((x) => x.kind === 'template').map((x) => [x.key, x.key === 'finance-manager' ? FINANCE_V4 : x.grants]));

/* ---------------------------------------------------------------- members and exceptions */

export interface Assignment { id: string; person: string; role: string; scope: Scope; since: string; until?: string }
export const ASSIGNMENTS: Assignment[] = [
  { id: 'a1', person: 'u2', role: 'company-admin', scope: { kind: 'company' }, since: '2025-03-02' },
  { id: 'a2', person: 'u2', role: 'executive', scope: { kind: 'company' }, since: '2025-03-02' },
  { id: 'a3', person: 'u1', role: 'project-controller', scope: { kind: 'project', target: 'p1' }, since: '2026-01-10' },
  { id: 'a4', person: 'u1', role: 'project-member', scope: { kind: 'member-of' }, since: '2025-04-11' },
  { id: 'a5', person: 'u3', role: 'project-controller', scope: { kind: 'project', target: 'p2' }, since: '2026-03-01' },
  { id: 'a6', person: 'u3', role: 'project-controller', scope: { kind: 'project', target: 'p5' }, since: '2026-02-01' },
  { id: 'a7', person: 'u3', role: 'project-member', scope: { kind: 'member-of' }, since: '2025-09-15' },
  { id: 'a8', person: 'u4', role: 'project-member', scope: { kind: 'member-of' }, since: '2025-06-20' },
  { id: 'a9', person: 'u5', role: 'finance-manager', scope: { kind: 'company' }, since: '2025-03-10' },
  { id: 'a10', person: 'u9', role: 'finance-manager', scope: { kind: 'legal-entity', target: '1' }, since: '2026-05-01', until: '2027-04-30' },
  { id: 'a11', person: 'u9', role: 'read-only', scope: { kind: 'company' }, since: '2025-11-02' },
  { id: 'a12', person: 'u6', role: 'project-member', scope: { kind: 'project', target: 'p3' }, since: '2025-04-01' },
  { id: 'a13', person: 'u6', role: 'read-only', scope: { kind: 'company' }, since: '2025-04-01' },
  { id: 'a14', person: 'u7', role: 'hse-lead', scope: { kind: 'company' }, since: '2025-05-12' },
  { id: 'a15', person: 'u8', role: 'project-member', scope: { kind: 'project', target: 'p3' }, since: '2025-04-01' },
  { id: 'a16', person: 'u10', role: 'hse-lead', scope: { kind: 'unit', target: '0' }, since: '2026-02-14' },
  { id: 'a17', person: 'u10', role: 'project-member', scope: { kind: 'member-of' }, since: '2026-01-10' },
  { id: 'a18', person: 'u7', role: 'read-only', scope: { kind: 'company' }, since: '2025-05-12' },
];

export interface Exception { id: string; person: string; permission: string; effect: 'allow' | 'deny'; scope: Scope; reason: Tri; until?: string }
export const EXCEPTIONS: Exception[] = [
  { id: 'x1', person: 'u6', permission: permKey('procurement', 'purchase-order', 'approve'), effect: 'allow', scope: { kind: 'project', target: 'p3' }, until: '2027-01-31',
    reason: tri('جانشین مدیر خرید در دوران مرخصی', 'Covering for the procurement manager during leave', 'Remplace le responsable achats pendant son congé') },
  { id: 'x2', person: 'u9', permission: permKey('finance', 'payment', 'approve'), effect: 'deny', scope: { kind: 'company' },
    reason: tri('تفکیک وظایف: خودش پرداخت‌ها را آماده می‌کند', 'Segregation of duties: she prepares the payments herself', 'Séparation des tâches : elle prépare les paiements') },
  { id: 'x3', person: 'u1', permission: permKey('project-controls', 'baseline', 'manage'), effect: 'deny', scope: { kind: 'project', target: 'p1' },
    reason: tri('مبنا را فقط دفتر مدیریت پروژه تعیین می‌کند (بند ۱۴٫۲ قرارداد)', 'Baseline is set by the PMO only (contract clause 14.2)', 'La référence est fixée par le PMO (clause 14.2)') },
  { id: 'x4', person: 'u10', permission: permKey('site', 'daily-report', 'approve'), effect: 'allow', scope: { kind: 'project', target: 'p1' }, until: '2026-12-31',
    reason: tri('سرپرست کارگاه گزارش‌های شیفت شب را تأیید می‌کند', 'Site supervisor approves night-shift reports', 'Le chef de chantier valide les rapports de nuit') },
];

/* ---------------------------------------------------------------- effective access (simplified engine for the preview) */

export interface AccessStep { kind: 'subscription' | 'role' | 'exception'; ok: boolean | 'partial'; label: Tri; detail?: Tri; scope?: Scope; role?: string; exception?: Exception }
export interface AccessResult { answer: 'yes' | 'partial' | 'no'; steps: AccessStep[]; wouldGrant: string[] }

export function checkAccess(person: string, permission: string, projectId: string, roles: Role[]): AccessResult {
  const p = perm(permission);
  const steps: AccessStep[] = [];
  if (!p.module.entitled) {
    steps.push({ kind: 'subscription', ok: false, label: tri('اشتراک شرکت', 'Company subscription', 'Abonnement'), detail: tri('ماژول در اشتراک شرکت نیست؛ هیچ نقشی اثر ندارد.', 'The module is not in your subscription, so no role has any effect.', 'Module hors abonnement : aucun rôle n’a d’effet.') });
    return { answer: 'no', steps, wouldGrant: [] };
  }
  steps.push({ kind: 'subscription', ok: true, label: tri('اشتراک شرکت', 'Company subscription', 'Abonnement'), detail: tri('ماژول فعال است', 'Module is active', 'Module actif') });
  let best: 'yes' | 'partial' | 'no' = 'no';
  const mine = ASSIGNMENTS.filter((a) => a.person === person);
  for (const a of mine) {
    const role = roles.find((x) => x.key === a.role);
    if (!role || !role.grants.includes(permission)) continue;
    const c = covers(a.scope, projectId, person);
    steps.push({ kind: 'role', ok: c === 'yes' ? true : c === 'partial' ? 'partial' : false, label: role.name, scope: a.scope, role: role.key,
      detail: c === 'yes' ? tri('محدوده این پروژه را می‌پوشاند', 'Scope covers this project', 'La portée couvre ce projet') : c === 'partial' ? tri('فقط موارد خودش', 'Only their own records', 'Seulement ses éléments') : tri('محدوده این پروژه را نمی‌پوشاند', 'Scope does not reach this project', 'La portée n’atteint pas ce projet') });
    if (c === 'yes') best = 'yes'; else if (c === 'partial' && best === 'no') best = 'partial';
  }
  if (!steps.some((s) => s.kind === 'role')) steps.push({ kind: 'role', ok: false, label: tri('نقش‌ها', 'Roles', 'Rôles'), detail: tri('هیچ‌کدام از نقش‌های او این مجوز را ندارد', 'None of their roles includes this permission', 'Aucun de ses rôles n’inclut cette autorisation') });
  for (const x of EXCEPTIONS.filter((e) => e.person === person && e.permission === permission)) {
    const c = covers(x.scope, projectId, person);
    if (c === 'no') continue;
    steps.push({ kind: 'exception', ok: x.effect === 'allow', label: x.effect === 'allow' ? tri('استثنای «اجازه»', 'Allow exception', 'Exception « autoriser »') : tri('استثنای «منع»', 'Deny exception', 'Exception « refuser »'), detail: x.reason, scope: x.scope, exception: x });
    if (x.effect === 'allow' && best !== 'yes') best = 'yes';
  }
  const deny = EXCEPTIONS.some((e) => e.person === person && e.permission === permission && e.effect === 'deny' && covers(e.scope, projectId, person) !== 'no');
  if (deny) best = 'no';
  const wouldGrant = roles.filter((x) => x.grants.includes(permission)).map((x) => x.key);
  return { answer: best, steps, wouldGrant };
}
