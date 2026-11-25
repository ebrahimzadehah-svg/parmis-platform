import type { L } from '@/lib/i18n';
import type { ModuleId, PersonId } from './core';

/* Role templates and grants, taken from docs/phase1/PERMISSION_MODEL.md §6-3 (defaults per template),
   §4-1 (scopes), §7 (sensitive data classes), §8-5 (SoD) and §5 (Approval Authority is separate).
   Letters: V view, C create, E edit, S submit, A approve/return/reject, P post, X export, M module settings,
   D delete (custom roles only; not part of any template default), o = own records only, * = sensitive class. */

export const ACTIONS = ['view', 'create', 'edit', 'approve', 'delete', 'export'] as const;
export type Action = (typeof ACTIONS)[number];
export type Scope = 'company' | 'legal-entity' | 'project' | 'own';

export interface Grant {
  letters: string;
  scope: Scope;
}

export interface Role {
  id: string;
  name: L;
  kind: 'template' | 'custom';
  members: number;
  scope: Scope;
  basedOn?: string;
  desc: L;
  grants: Partial<Record<ModuleId, Grant>>;
  sensitive: Partial<Record<SensitiveClass, boolean>>;
}

/** modules covered by the template matrix in §6-3 (others come from module Manifests in Phase 6) */
export const TEMPLATE_MODULES: ModuleId[] = ['project-controls', 'site', 'contracts', 'subcontracts', 'procurement', 'finance', 'hr'];

export type SensitiveClass =
  | 'contracts.financials' | 'project-controls.budget' | 'project-controls.forecast' | 'subcontracts.rates'
  | 'finance.petty-cash' | 'finance.bank-account' | 'hr.compensation' | 'hr.personal-id' | 'hr.bank-account';

export const SENSITIVE: Array<{ id: SensitiveClass; name: L; fields: L; mask: string }> = [
  { id: 'hr.compensation', name: { fa: 'حقوق و مزایا', en: 'Salary and compensation' }, fields: { fa: 'حقوق، مزایا، وام، فیش دیگران', en: 'Salary, benefits, loans, others’ payslips' }, mask: '••••••' },
  { id: 'finance.bank-account', name: { fa: 'حساب بانکی طرف حساب', en: 'Counterparty bank accounts' }, fields: { fa: 'شماره‌ی حساب و شبا', en: 'Account number and IBAN' }, mask: 'IR•• •••• 4821' },
  { id: 'hr.bank-account', name: { fa: 'حساب بانکی کارکنان', en: 'Employee bank accounts' }, fields: { fa: 'شماره‌ی حساب کارمند', en: 'Employee account number' }, mask: '•••• 1093' },
  { id: 'hr.personal-id', name: { fa: 'کد ملی و شناسه‌ی شخصی', en: 'National ID and personal IDs' }, fields: { fa: 'کد ملی، شناسنامه یا گذرنامه، تاریخ تولد', en: 'National ID, ID card or passport, date of birth' }, mask: '••••••1234' },
  { id: 'contracts.financials', name: { fa: 'مبالغ قرارداد', en: 'Contract financials' }, fields: { fa: 'مبلغ قرارداد، صورت‌وضعیت، سود', en: 'Contract value, statements, margin' }, mask: '•••' },
  { id: 'project-controls.budget', name: { fa: 'بودجه و هزینه‌ی واقعی', en: 'Budget and actual cost' }, fields: { fa: 'بودجه، هزینه‌ی واقعی، CBS', en: 'Budget, actual cost, CBS' }, mask: '•••' },
  { id: 'project-controls.forecast', name: { fa: 'پیش‌بینی تمام‌شده', en: 'Forecast at completion' }, fields: { fa: 'بودجه‌ی مصوب، پیش‌بینی', en: 'Approved budget, forecast' }, mask: '•••' },
  { id: 'subcontracts.rates', name: { fa: 'نرخ پیمانکاران', en: 'Subcontractor rates' }, fields: { fa: 'نرخ و مبلغ ردیف‌ها', en: 'Item rates and amounts' }, mask: '•••' },
  { id: 'finance.petty-cash', name: { fa: 'تنخواه', en: 'Petty cash' }, fields: { fa: 'گردش تنخواه', en: 'Petty cash ledger' }, mask: '•••' },
];

const T = (rows: string[], scope: Scope): Partial<Record<ModuleId, Grant>> => {
  const out: Partial<Record<ModuleId, Grant>> = {};
  TEMPLATE_MODULES.forEach((m, i) => {
    if (rows[i]) out[m] = { letters: rows[i], scope: rows[i].includes('o') ? 'own' : scope };
  });
  return out;
};

const tpl = (id: string, fa: string, en: string, members: number, scope: Scope, rows: string[], descFa: string, descEn: string): Role => {
  const grants = T(rows, scope);
  const star = (m: ModuleId) => grants[m]?.letters.includes('*') ?? false;
  return {
    id, kind: 'template', members, scope, name: { fa, en }, desc: { fa: descFa, en: descEn }, grants,
    sensitive: {
      'contracts.financials': star('contracts'),
      'project-controls.budget': star('project-controls'),
      'project-controls.forecast': star('project-controls'),
      'subcontracts.rates': star('subcontracts'),
      'finance.petty-cash': star('finance'),
      'finance.bank-account': star('finance'),
      'hr.compensation': id === 'hr-manager' || id === 'finance-manager',
      'hr.personal-id': id === 'hr-manager',
      'hr.bank-account': id === 'hr-manager',
    },
  };
};

export const ROLES: Role[] = [
  tpl('company-admin', 'مدیر سامانه‌ی شرکت', 'Company admin', 2, 'company', ['VXM', 'VXM', 'VXM', 'VXM', 'VXM', 'VXM', 'VXM'], 'کاربران، نقش‌ها و تنظیمات؛ به‌طور پیش‌فرض بدون تأیید و داده‌ی حساس', 'Users, roles and settings; no approvals or sensitive data by default'),
  tpl('executive', 'مدیر ارشد', 'Executive', 3, 'company', ['VX*', 'VX', 'VAX*', 'VAX*', 'VAX', 'VAX*', 'VAX'], 'دید کل شرکت و تأیید در سقف اختیار', 'Company-wide view and approval within authority'),
  tpl('project-manager', 'مدیر پروژه', 'Project manager', 6, 'project', ['VCESAXM*', 'VCESAX', 'VX', 'VSAX*', 'VCESAX', 'VX*', 'VCESA'], 'همه‌ی پروژه‌هایی که عضو تیمشان است (member-of)', 'All projects where the member is on the team (member-of)'),
  tpl('project-controls-specialist', 'کارشناس کنترل پروژه', 'Project controls specialist', 4, 'project', ['VCESX*', 'VX', 'VX', 'VX', 'V', '', ''], 'برنامه، پیشرفت و ارزش کسب‌شده', 'Schedule, progress and earned value'),
  tpl('contracts-specialist', 'کارشناس قرارداد', 'Contracts specialist', 3, 'project', ['V', 'V', 'VCESX*', 'VCESX*', 'V', 'V', ''], 'قرارداد، صورت‌وضعیت و پیمانکاران', 'Contracts, statements and subcontracts'),
  tpl('site-supervisor', 'سرپرست کارگاه', 'Site supervisor', 5, 'project', ['VX', 'VCESAX', '', 'VCES*', 'VCES', '', 'VCES'], 'گزارش روزانه، رسیدگی کارکرد و حضور', 'Daily reports, work-done review and attendance'),
  tpl('site-reporter', 'گزارش‌نویس کارگاه', 'Site reporter', 9, 'project', ['', 'VCESo', '', '', '', '', ''], 'فقط گزارش‌های خود', 'Own reports only'),
  tpl('procurement-manager', 'مدیر تأمین', 'Procurement manager', 1, 'company', ['V', 'V', 'V', 'V', 'VCESAXM', 'V', ''], 'چرخه‌ی کامل خرید', 'Full purchasing cycle'),
  tpl('buyer', 'خریدار', 'Buyer', 3, 'project', ['', '', '', '', 'VCES', '', ''], 'استعلام و سفارش', 'RFQs and orders'),
  tpl('storekeeper', 'انباردار', 'Storekeeper', 4, 'project', ['', 'V', '', '', 'VC', '', ''], 'رسید کالا و انبار کارگاه', 'Goods receipts and site store'),
  tpl('finance-manager', 'مدیر مالی', 'Finance manager', 2, 'company', ['VX*', 'VX', 'VX*', 'VAX*', 'VAX', 'VCESAPXM*', 'VX*'], 'اسناد، پرداخت، خزانه و گزارش مالی در کل شرکت', 'Vouchers, payments, treasury and reporting company-wide'),
  tpl('accountant', 'حسابدار', 'Accountant', 5, 'legal-entity', ['', '', 'V', 'V', 'V', 'VCESX', ''], 'ثبت اسناد و فاکتورها', 'Vouchers and invoices'),
  tpl('hr-manager', 'مدیر منابع انسانی', 'HR manager', 1, 'company', ['', 'V', '', '', '', 'V', 'VCESAPXM*'], 'پرونده، حقوق و حضور', 'Files, payroll and attendance'),
  tpl('hr-officer', 'کارشناس منابع انسانی', 'HR officer', 2, 'company', ['', 'V', '', '', '', '', 'VCESX'], 'پرونده و حضور', 'Files and attendance'),
  tpl('employee', 'کارمند', 'Employee', 112, 'own', ['', '', '', '', 'VCSo', '', 'VCSo'], 'درخواست خرید، فرم‌ها و فیش خود', 'Own purchase requests, forms and payslips'),
  tpl('external-collaborator', 'همکار بیرونی', 'External collaborator', 7, 'project', ['V', 'V', 'V', '', '', '', ''], 'کارفرما یا مشاور؛ فقط پروژه‌های مشخص', 'Client or consultant; named projects only'),
  tpl('subcontractor-portal', 'درگاه پیمانکار جزء', 'Subcontractor portal', 11, 'own', ['', '', '', 'VS', '', '', ''], 'فقط قراردادهای همان پیمانکار (partner-bound)', 'Only that subcontractor’s contracts (partner-bound)'),
  tpl('auditor-readonly', 'حسابرس (فقط مشاهده)', 'Auditor (read-only)', 1, 'company', ['VX', 'VX', 'VX*', 'VX*', 'VX', 'VX*', 'VX'], 'مشاهده و خروجی، بدون شناسه‌ی شخصی', 'View and export, no personal IDs'),
  {
    id: 'regional-finance-controller', kind: 'custom', members: 2, scope: 'legal-entity', basedOn: 'finance-manager',
    name: { fa: 'کنترلر مالی منطقه', en: 'Regional finance controller' },
    desc: { fa: 'بر پایه‌ی مدیر مالی، محدود به مهندسی نمونه‌ی الف', en: 'Based on Finance manager, limited to Sample A Engineering' },
    grants: {
      'project-controls': { letters: 'VX*', scope: 'legal-entity' },
      site: { letters: 'V', scope: 'legal-entity' },
      contracts: { letters: 'VX*', scope: 'legal-entity' },
      subcontracts: { letters: 'VAX*', scope: 'legal-entity' },
      procurement: { letters: 'VAX', scope: 'project' },
      finance: { letters: 'VCEDSAX*', scope: 'legal-entity' },
    },
    sensitive: { 'contracts.financials': true, 'project-controls.budget': true, 'subcontracts.rates': true, 'finance.bank-account': true },
  },
  {
    id: 'site-hse-officer', kind: 'custom', members: 4, scope: 'project',
    name: { fa: 'مسئول ایمنی کارگاه', en: 'Site HSE officer' },
    desc: { fa: 'رویداد، بازدید و پانچ‌لیست در پروژه‌های عضو', en: 'Incidents, inspections and punch lists on member projects' },
    grants: { 'hse-quality': { letters: 'VCESAX', scope: 'project' }, site: { letters: 'V', scope: 'project' } },
    sensitive: {},
  },
  {
    id: 'tender-team', kind: 'custom', members: 3, scope: 'company',
    name: { fa: 'تیم مناقصه', en: 'Tender team' },
    desc: { fa: 'برآورد و پیشنهاد قیمت', en: 'Estimates and bids' },
    grants: { contracts: { letters: 'VCEX', scope: 'company' }, procurement: { letters: 'V', scope: 'company' }, 'project-controls': { letters: 'V', scope: 'company' } },
    sensitive: { 'contracts.financials': true },
  },
];

export function has(g: Grant | undefined, a: Action): 'yes' | 'own' | null {
  if (!g) return null;
  const letter = { view: 'V', create: 'C', edit: 'E', approve: 'A', delete: 'D', export: 'X' }[a];
  if (!g.letters.includes(letter)) return null;
  return g.letters.includes('o') ? 'own' : 'yes';
}

export const extras = (g: Grant | undefined) =>
  (['S', 'P', 'M'] as const).filter((x) => g?.letters.includes(x));

export const ROLE_MEMBERS: Record<string, Array<{ id: PersonId; scope: Scope; scopeLabel: L; from: string; to?: string; delegation?: boolean }>> = {
  'finance-manager': [
    { id: 'sara', scope: 'company', scopeLabel: { fa: 'کل شرکت', en: 'Whole company' }, from: '2025-04-04' },
    { id: 'neda', scope: 'company', scopeLabel: { fa: 'کل شرکت', en: 'Whole company' }, from: '2026-11-22', to: '2026-12-06', delegation: true },
  ],
  'project-manager': [
    { id: 'reza', scope: 'project', scopeLabel: { fa: 'پروژه‌های عضو (member-of)', en: 'Member projects (member-of)' }, from: '2025-03-01' },
    { id: 'omid', scope: 'project', scopeLabel: { fa: 'پروژه‌های عضو (member-of)', en: 'Member projects (member-of)' }, from: '2025-06-15' },
  ],
};

/** Approval Authority (workflow service): read-only reference here, maintained in Workflow. */
export const AUTHORITY: Record<string, Array<{ doc: L; limit: number | null; scope: L; from: string }>> = {
  'finance-manager': [
    { doc: { fa: 'سند پرداخت', en: 'Payment voucher' }, limit: 20_000_000_000, scope: { fa: 'کل شرکت', en: 'Whole company' }, from: '2026-09-23' },
    { doc: { fa: 'سفارش خرید', en: 'Purchase order' }, limit: 10_000_000_000, scope: { fa: 'کل شرکت · دسته‌ی مصالح', en: 'Whole company · materials' }, from: '2026-09-23' },
    { doc: { fa: 'صورت‌وضعیت پیمانکار جزء', en: 'Subcontractor statement' }, limit: 8_000_000_000, scope: { fa: 'کل شرکت', en: 'Whole company' }, from: '2026-09-23' },
    { doc: { fa: 'صورت‌وضعیت کارفرما', en: 'Client statement' }, limit: null, scope: { fa: '—', en: '—' }, from: '2026-09-23' },
  ],
};
