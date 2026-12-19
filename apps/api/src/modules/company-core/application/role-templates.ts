/* Role templates (PERMISSION_MODEL 6). Code, versioned; copied into core_roles when a company is set up, then kept in step
   by RoleTemplateService (6-1): a role the company has not edited follows its template; an edited one gets a proposal.
   Only company-admin is locked. A template with module is created in a company only while that module is entitled. */
import type { Transaction } from 'kysely';
import { toBin, uuidv7 } from '@pax/db';
import type { ScopeType } from './authz-engine';

export interface RoleTemplate {
  key: string; version: number; name: { fa: string; en: string; fr: string };
  maxScope: ScopeType; locked: boolean; assignableToExternal: boolean;
  /* business module the template belongs to (created only while the company is entitled to it); none: company role */
  module?: string;
  /* explicit list, or a selector over the registry's permissions */
  permissions: (all: readonly string[], sensitive: ReadonlySet<string>) => string[];
}

const views = (all: readonly string[]) => all.filter((p) => p.endsWith('.view'));
const ofModule = (all: readonly string[], m: string) => all.filter((p) => p.startsWith(`${m}.`));

export const ROLE_TEMPLATES: readonly RoleTemplate[] = [
  {
    /* All company-core administration, including the sensitive access-management permissions.
       Not: sensitive data classes, AI permissions (PERMISSION_MODEL 15 item 2: granted explicitly, with audit). */
    key: 'company-admin', version: 8, maxScope: 'company', locked: true, assignableToExternal: false,
    name: { fa: 'مدیر شرکت', en: 'Company administrator', fr: "Administrateur de l'entreprise" },
    /* v3: the forms (6.2), personnel forms and the form builder included; v4: the forms permissions renamed; v5: operational units and portfolios (ADR-043); v6: follows up action items (F-2); v7: management profiles (ADR-046); v8: the library (ADR-054) */
    permissions: (all) => [...ofModule(all, 'company-core'), ...ofModule(all, 'workflow'), ...ofModule(all, 'forms'), ...ofModule(all, 'library'), 'ai.policy.view'].filter((p) => all.includes(p)),
  },
  {
    /* ADR-054: the Library Manager adopts PAX templates and decides on their newer versions; nothing else (least
       privilege). Given by the company administrator like any role, at company scope. */
    key: 'library-manager', version: 1, maxScope: 'company', locked: false, assignableToExternal: false,
    name: { fa: 'مدیر کتابخانه', en: 'Library manager', fr: 'Gestionnaire de bibliothèque' },
    permissions: (all) => ofModule(all, 'library'),
  },
  {
    key: 'executive', version: 10, maxScope: 'company', locked: false, assignableToExternal: false,
    name: { fa: 'مدیریت ارشد', en: 'Executive', fr: 'Direction' },
    /* v2: decides general approval requests and may submit them; v3: sees project costs (PC-6); v4: fills in, sees and approves forms, personnel forms included (6.2); v5: the forms permissions renamed; v6: sees operational units and portfolios (ADR-043); v7: follows up action items (F-2); v8: sees and approves daily reports (6.3); v9: sees the safety records and statistics (6.3a) */
    permissions: (all, sensitive) => [...views(all).filter((p) => !sensitive.has(p) && !p.startsWith('ai.')), 'workflow.general.submit', 'workflow.general.approve', 'forms.entry.create', 'forms.personnel.view', 'forms.approval.decide', 'forms.action.manage', 'site.report.approve'].filter((p) => all.includes(p)),
  },
  {
    key: 'read-only', version: 3, maxScope: 'company', locked: false, assignableToExternal: true,
    name: { fa: 'فقط مشاهده', en: 'Read only', fr: 'Lecture seule' },
    /* never the company's prices and costs (project-controls.cost.view): this role may be given to outsiders */
    /* v2: also sees operational units and portfolios (ADR-043). Nor the forms of others (personal and internal matters: leave, advances, purchases) */
    permissions: (all, sensitive) => views(all).filter((p) => !sensitive.has(p) && !p.startsWith('ai.') && p !== 'project-controls.cost.view' && !p.startsWith('forms.') && !p.startsWith('hse-quality.') && !p.startsWith('company-core.member.') && !p.startsWith('company-core.role.') && !p.startsWith('company-core.security-policy.')),
  },
  {
    /* ADR-089 (the owner, 1405/09/15): the client's or consultant's reviewer of engineering documents. Only what is sent to
       them in PAX, nothing else of the project: given to outsiders, at a project */
    key: 'external-reviewer', version: 1, maxScope: 'project', locked: false, assignableToExternal: true,
    name: { fa: 'بررسی‌کننده‌ی بیرونی (مشاور یا کارفرما)', en: 'External reviewer (client or consultant)', fr: 'Relecteur externe (client ou maître d’œuvre)' },
    permissions: (all) => ['engineering.external.review'].filter((p) => all.includes(p)),
  },
  {
    key: 'project-member', version: 8, maxScope: 'project', locked: false, assignableToExternal: true,
    name: { fa: 'عضو پروژه', en: 'Project member', fr: 'Membre du projet' },
    /* v2: may submit a general approval request about a project in scope; v3: sees the project schedule; v4: fills in forms (6.2); v5: the forms permission renamed; v6: writes daily reports for the units he reports for (6.3); v7: reports incidents and safety observations (6.3a); v8: the reporting permission renamed so that it never implies seeing every record */
    permissions: (all) => ['company-core.project.view', 'workflow.general.submit', 'project-controls.schedule.view', 'forms.entry.create', 'site.report.create', 'hse-quality.report.create'].filter((p) => all.includes(p)),
  },
  /* ---------- the people of the forms' routes (6.2; docs/modules/forms.md 3): the legacy signature chains ---------- */
  ...([
    ['project-manager', { fa: 'مدیر پروژه', en: 'Project manager', fr: 'Chef de projet' },
      ['site.workfront.view', 'workflow.general.submit', 'workflow.general.approve', 'project-controls.schedule.view', 'project-controls.cost.view', 'forms.submission.view', 'forms.personnel.view', 'forms.client.respond', 'forms.action.manage', 'site.report.view', 'site.report.approve', 'site.report.create', 'site.settings.manage', 'hse-quality.record.view', 'quality.record.view', 'engineering.document.view', 'engineering.document.approve']],
    ['site-supervisor', { fa: 'سرپرست کارگاه', en: 'Site supervisor', fr: 'Chef de chantier' }, ['site.workfront.view', 'project-controls.schedule.view', 'forms.submission.view', 'site.report.view', 'site.report.approve', 'site.report.create', 'hse-quality.record.view', 'quality.record.view', 'quality.record.request', 'engineering.document.view']],
    ['hr-officer', { fa: 'امور اداری و منابع انسانی', en: 'HR officer', fr: 'Chargé RH' }, ['forms.submission.view', 'forms.personnel.view', 'staff.leave.view', 'staff.employee.view', 'staff.employee.manage', 'staff.leave.manage', 'staff.position.view', 'staff.position.manage', 'hr.attendance.view', 'hr.attendance.manage', 'hr.month.lock', 'hr.clock.import']],
    ['finance-officer', { fa: 'مالی و حسابداری', en: 'Finance officer', fr: 'Comptable' }, ['forms.submission.view', 'project-controls.cost.view']],
    /* v6: keeps the warehouses of inventory where entitled (ADR-092): receives, issues, transfers, counts; v7: asks for purchases (procurement) */
    ['storekeeper', { fa: 'انباردار', en: 'Storekeeper', fr: 'Magasinier' }, ['inventory.stock.view', 'inventory.stock.receive', 'inventory.stock.issue', 'inventory.stock.count', 'procurement.requisition.create']],
    ['qc-engineer', { fa: 'کنترل کیفیت', en: 'Quality control engineer', fr: 'Ingénieur qualité' }, ['project-controls.schedule.view', 'forms.submission.view', 'forms.client.respond', 'site.report.create', 'site.report.view', 'quality.record.view', 'quality.record.request', 'quality.record.manage', 'library.template.view', 'engineering.document.view']],
    ['document-controller', { fa: 'کنترل مدارک', en: 'Document controller', fr: 'Gestionnaire documentaire' }, ['forms.submission.view', 'forms.client.respond', 'engineering.document.view', 'engineering.document.manage', 'engineering.transmittal.send']],
    ['engineering-lead', { fa: 'سرپرست مهندسی', en: 'Engineering lead', fr: "Responsable d'ingénierie" }, ['project-controls.schedule.view', 'forms.submission.view', 'site.report.create', 'site.report.view', 'site.report.approve', 'engineering.document.view', 'engineering.document.manage', 'engineering.document.approve']],
  ] as const).map(([key, name, extra]): RoleTemplate => ({
    /* v2: the forms permissions renamed (no implied view of others' forms); v3: see the operational units they work in (ADR-043);
       project manager v4: follows up the action items of the project (F-2); v5 (all four site roles v4): daily reports (6.3);
       project manager v6, site roles v5, the others v4: report incidents and observations; the project manager and the site supervisor see the safety records (6.3a);
       one more version each: the reporting permission renamed (hse-quality.report.create);
       project manager v8, site supervisor and quality control v7: quality (Q-1); one more each: quality is its own module (ADR-049); hr officer v6: the leave register (ADR-056); v7: the employee records (ADR-057); v8: the leave rules and balances (ADR-057 H-1); v9: daily attendance (ADR-058); v10: the month lock and payroll export (ADR-059); v11: the clock import (ADR-060); v12: jobs, positions and assignments (ADR-087); one more for the project manager, quality control, the site supervisor, the engineering lead and the document controller: engineering and document control (ADR-089) */
    key, version: key === 'project-manager' ? 11 : key === 'qc-engineer' ? 10 : key === 'site-supervisor' ? 10 : key === 'engineering-lead' ? 7 : key === 'document-controller' ? 6 : key === 'hr-officer' ? 12 : key === 'storekeeper' ? 7 : 5, maxScope: 'company', locked: false, assignableToExternal: false, name,
    permissions: (all) => ['company-core.project.view', 'company-core.operational-unit.view', 'forms.entry.create', 'forms.approval.decide', 'hse-quality.report.create', ...extra].filter((p) => all.includes(p)),
  })),
  /* payroll (ADR-097): who prepares a run never approves it, so the two are separate roles */
  {
    key: 'payroll-officer', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'hr',
    name: { fa: 'کارشناس حقوق و دستمزد', en: 'Payroll officer', fr: 'Gestionnaire de paie' },
    permissions: (all) => ['staff.employee.view', 'staff.position.view', 'hr.attendance.view', 'hr.payroll.view-salaries', 'hr.payroll.prepare', 'hr.payroll.rules'].filter((p) => all.includes(p)),
  },
  {
    key: 'payroll-approver', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'hr',
    name: { fa: 'تأییدکننده‌ی حقوق', en: 'Payroll approver', fr: 'Valideur de paie' },
    permissions: (all) => ['staff.employee.view', 'hr.attendance.view', 'hr.payroll.view-salaries', 'hr.payroll.approve'].filter((p) => all.includes(p)),
  },
  {
    /* Site (docs/modules/site.md 5): report units, their reporters and approvers, the list of works; reads every report; v2: reports and sees safety records (6.3a); v3: the reporting permission renamed */
    /* v5: work fronts (WF-1): plans packages and decides their risk */
    key: 'site-manager', version: 5, maxScope: 'company', locked: false, assignableToExternal: false, module: 'site',
    name: { fa: 'مدیر کارگاه', en: 'Site manager', fr: 'Responsable de chantier' },
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'site'), 'hse-quality.report.create', 'hse-quality.record.view', 'library.template.view'].filter((p) => all.includes(p)),
  },
  {
    /* Work fronts (WF-1, WORK-FRONTS.md): the technical office plans the packages, their scope and readiness, and releases
       them; a release at risk is decided by another (the site manager) */
    key: 'technical-office', version: 1, maxScope: 'project', locked: false, assignableToExternal: false, module: 'site',
    name: { fa: 'دفتر فنی', en: 'Technical office', fr: 'Bureau technique' },
    permissions: (all) => ['company-core.project.view', 'site.report.view', 'site.workfront.view', 'site.workfront.plan', 'project-controls.schedule.view'].filter((p) => all.includes(p)),
  },
  {
    /* Health and safety (docs/modules/hse-quality.md 5): classifies and investigates incidents, assigns and verifies actions, sees private cases */
    /* v3: quality was the quality control role's (Q-1); v4: quality is a module of its own (ADR-049) */
    /* v6: permits, with its reason, a machine whose certificate expired (equipment, ⚖️ the company's default: blocked) */
    key: 'hse-officer', version: 6, maxScope: 'company', locked: false, assignableToExternal: false, module: 'hse-quality',
    name: { fa: 'مسئول ایمنی (HSE)', en: 'HSE officer', fr: 'Responsable HSE' },
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'hse-quality'), 'library.template.view', 'equipment.machine.view', 'equipment.safety.permit'].filter((p) => all.includes(p)),
  },
  {
    /* Finance (ADR-050): writes vouchers and reads the books of the companies of its scope */
    key: 'accountant', version: 4, maxScope: 'company', locked: false, assignableToExternal: false, module: 'finance',
    name: { fa: 'حسابدار', en: 'Accountant', fr: 'Comptable' },
    /* v2: drafts invoices, keeps parties and allocates receipts and payments (ADR-066) */
    /* v3: requests payments (ADR-068) */
    /* v4: prepares the tax records, the inbox and the draft filings (ADR-098); decides and finalizes nothing */
    permissions: (all) => ['finance.ledger.view', 'finance.voucher.write', 'finance.invoice.write', 'finance.payment.request', 'finance.tax.view', 'finance.tax.prepare'].filter((p) => all.includes(p)),
  },
  {
    /* ADR-067: the custodian of a petty cash fund (often on site) writes and submits its expense claims; no right on the
       books */
    key: 'petty-cash-holder', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'finance',
    name: { fa: 'تنخواه‌دار', en: 'Petty cash holder', fr: 'Régisseur de caisse' },
    permissions: (all) => ['finance.pettycash.claim'].filter((p) => all.includes(p)),
  },
  {
    /* ADR-064: the treasurer records receipts, payments, transfers and cheque steps; each makes a system voucher that
       accounting checks and posts (the treasurer does not post) */
    key: 'treasurer', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'finance',
    name: { fa: 'خزانه‌دار', en: 'Treasurer', fr: 'Trésorier' },
    permissions: (all) => ['finance.ledger.view', 'finance.treasury.write'].filter((p) => all.includes(p)),
  },
  {
    /* Finance (ADR-050): posts and reverses vouchers, keeps the chart and closes periods; v6: Iran's tax pages (ADR-098) */
    key: 'chief-accountant', version: 6, maxScope: 'company', locked: false, assignableToExternal: false, module: 'finance',
    name: { fa: 'رئیس حسابداری', en: 'Chief accountant', fr: 'Chef comptable' },
    permissions: (all) => ofModule(all, 'finance'),
  },
  {
    /* Contracts (ADR-090): keeps the contracts, proposes revisions and prepares the certificates of its places */
    key: 'contracts-engineer', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'contracts',
    name: { fa: 'کارشناس پیمان', en: 'Contracts engineer', fr: 'Ingénieur contrats' },
    permissions: (all) => ['company-core.project.view', 'contracts.contract.view', 'contracts.contract.manage', 'contracts.certificate.prepare', 'contracts.rates.view'].filter((p) => all.includes(p)),
  },
  {
    /* Contracts (ADR-090): approves revisions and certificates (never those it proposed or prepared) */
    key: 'contracts-manager', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'contracts',
    name: { fa: 'مدیر پیمان', en: 'Contracts manager', fr: 'Responsable contrats' },
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'contracts')],
  },
  {
    /* Correspondence (ADR-094): the secretariat registers incoming letters, refers, dispatches and keeps the register */
    key: 'secretariat', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'correspondence',
    name: { fa: 'دبیرخانه', en: 'Secretariat', fr: 'Secrétariat' },
    permissions: (all) => ['company-core.project.view', 'correspondence.letter.view', 'correspondence.letter.write', 'correspondence.letter.register'].filter((p) => all.includes(p)),
  },
  {
    /* Correspondence (ADR-094): writes letters of its places and sends them for signature */
    key: 'letter-writer', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'correspondence',
    name: { fa: 'نویسنده‌ی نامه', en: 'Letter writer', fr: 'Rédacteur de courrier' },
    permissions: (all) => ['company-core.project.view', 'correspondence.letter.view', 'correspondence.letter.write'].filter((p) => all.includes(p)),
  },
  {
    /* Correspondence (ADR-094): signs letters (must also be a signatory of the legal entity, valid that day) and keeps the settings */
    key: 'correspondence-manager', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'correspondence',
    name: { fa: 'مدیر مکاتبات', en: 'Correspondence manager', fr: 'Responsable du courrier' },
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'correspondence')],
  },
  {
    /* Procurement (INVENTORY-PURCHASING.md): the buyer prepares, submits and revises the orders of its places; never decides them */
    key: 'buyer', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'procurement',
    name: { fa: 'کارشناس خرید', en: 'Buyer', fr: 'Acheteur' },
    permissions: (all) => ['company-core.project.view', 'procurement.requisition.create', 'procurement.order.view', 'procurement.order.manage', 'inventory.stock.view'].filter((p) => all.includes(p)),
  },
  {
    /* Procurement: approves requisitions and orders (never its own) */
    key: 'procurement-manager', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'procurement',
    name: { fa: 'مدیر خرید', en: 'Procurement manager', fr: 'Responsable achats' },
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'procurement')],
  },
  {
    /* Equipment (EQUIPMENT.md): the register, assignments, certificates, maintenance, work orders and internal hire rates
       (a rate is approved by another manager); never the safety permission, which is the HSE officer's */
    /* v2: the daily check (a new permission of the module) */
    key: 'equipment-manager', version: 2, maxScope: 'company', locked: false, assignableToExternal: false, module: 'equipment',
    name: { fa: 'مدیر ماشین‌آلات', en: 'Equipment manager', fr: 'Responsable matériel' },
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'equipment').filter((p) => p !== 'equipment.safety.permit')],
  },
  {
    /* Equipment: on site, records the hours and the meter readings of the machines assigned to its project */
    key: 'equipment-recorder', version: 2, maxScope: 'company', locked: false, assignableToExternal: false, module: 'equipment',
    name: { fa: 'ثبت‌کننده‌ی کارکرد ماشین', en: 'Equipment recorder', fr: 'Pointeur matériel' },
    /* v2: also records the daily check (E-07) */
    permissions: (all) => ['company-core.project.view', 'equipment.machine.view', 'equipment.usage.record', 'equipment.inspection.record'].filter((p) => all.includes(p)),
  },
  {
    /* E-07: the operator of a machine at a project: sees it and records its daily check, nothing else */
    key: 'equipment-operator', version: 1, maxScope: 'project', locked: false, assignableToExternal: true, module: 'equipment',
    name: { fa: 'اپراتور ماشین', en: 'Machine operator', fr: 'Conducteur d’engin' },
    permissions: (all) => ['company-core.project.view', 'equipment.machine.view', 'equipment.inspection.record'].filter((p) => all.includes(p)),
  },
  {
    /* Inventory: the warehouses, items and keepers; approves count adjustments (never its own count) and reversals */
    key: 'inventory-manager', version: 1, maxScope: 'company', locked: false, assignableToExternal: false, module: 'inventory',
    name: { fa: 'مدیر انبار', en: 'Inventory manager', fr: 'Responsable stocks' },
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'inventory')],
  },
  {
    /* Project controls (docs/modules/project-controls.md 3): plans and updates schedules in the projects of its scope */
    key: 'project-controller', version: 9, maxScope: 'company', locked: false, assignableToExternal: false, module: 'project-controls',
    name: { fa: 'کنترل پروژه', en: 'Project controls', fr: 'Contrôle de projet' },
    /* v2: records progress (PC-3); v3: sets baselines (PC-4); v4: resources, prices and costs (PC-6); v5: cost accounts, commitments and costs (PC-7); v6: closes reporting periods (PC-8); v7: manages changes (PC-8b); v8: approves the progress other modules propose (ADR-089); v9: manages project risks (F-012) */
    permissions: (all) => ['company-core.project.view', ...ofModule(all, 'project-controls').filter((p) => /^project-controls\.(schedule|progress|baseline|resources|cost|period|change|risk)\./.test(p))],
  },
];

/* One role from a template, with the permissions given (computed by the caller from the catalogue) */
export async function createRoleFromTemplate(trx: Transaction<any>, t: RoleTemplate, perms: readonly string[]): Promise<string> {
  const id = uuidv7();
  await trx.insertInto('core_roles').values({
    id: toBin(id), key: t.key, name_i18n: JSON.stringify(t.name), template_key: t.key, template_version: t.version,
    is_locked: t.locked, max_scope: t.maxScope, assignable_to_external: t.assignableToExternal,
  }).execute();
  if (perms.length) await trx.insertInto('core_role_permissions').values(perms.map((k) => ({ id: toBin(uuidv7()), role_id: toBin(id), permission_key: k, conditions: '[]' }))).execute();
  return id;
}
