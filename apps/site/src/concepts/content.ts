/* Website design concepts (owner's "Premium Website Redesign" amendment, Step 4). Content shared by Option A and B.
   Sources: modules and scopes = ARCHITECTURE_BLUEPRINT §3-3; connections = §3-3 optional dependencies;
   event flows = §5 only. Every module is "In development" (SITEMAP §1, honesty rule). Synthetic copy, not final
   marketing text (Phase 8). See docs/website/DESIGN_CONCEPTS.md. */

export type CLang = 'en' | 'fa';
export type L = { en: string; fa: string };
export const tr = (v: L, lang: CLang) => v[lang];

export type GroupId = 'enterprise' | 'delivery' | 'operations' | 'governance';
export type Scope = 'project' | 'hybrid' | 'company';
export type Status = 'available' | 'early-access' | 'in-development' | 'coming-soon' | 'planned';

export const STATUS_LABEL: Record<Status, L> = {
  available: { en: 'Available', fa: 'در دسترس' },
  'early-access': { en: 'Early access', fa: 'دسترسی زودهنگام' },
  'in-development': { en: 'In development', fa: 'در حال توسعه' },
  'coming-soon': { en: 'Coming soon', fa: 'به‌زودی' },
  planned: { en: 'Planned', fa: 'برنامه‌ریزی‌شده' },
};

export interface PaxModule {
  slug: string;
  /** Proposed product name (DESIGN_CONCEPTS §module naming). Never translated. */
  pax: string;
  /** Short name for tight places (ecosystem nodes). */
  short: L;
  /** What it is, in the reader's language. */
  descriptor: L;
  group: GroupId;
  scope: Scope;
  status: Status;
  claim: L;
}

/** The 12 real business modules (ARCHITECTURE_BLUEPRINT §3-3), with proposed PAX product names. */
export const PAX_MODULES: PaxModule[] = [
  { slug: 'finance', pax: 'PAX Finance', short: { en: 'Finance', fa: 'مالی' }, descriptor: { en: 'Finance & Accounting', fa: 'مالی و حسابداری' }, group: 'enterprise', scope: 'hybrid', status: 'planned', claim: { en: 'Ledger, receivables, payables and treasury in one place, with entries created from approved work in other modules.', fa: 'دفاتر، دریافتنی\u200cها، پرداختنی\u200cها و خزانه در یک جا، با سندهایی که از کار تأییدشده در ماژول\u200cهای دیگر ساخته می\u200cشوند.' } },
  { slug: 'hr', pax: 'PAX HR', short: { en: 'HR', fa: 'منابع انسانی' }, descriptor: { en: 'HR & Payroll', fa: 'منابع انسانی و حقوق' }, group: 'enterprise', scope: 'company', status: 'planned', claim: { en: 'Employee records, attendance, leave and payroll for every team and location.', fa: 'پرونده\u200cی کارکنان، حضور، مرخصی و حقوق برای همه\u200cی تیم\u200cها و مکان\u200cها.' } },
  { slug: 'company-management', pax: 'PAX Management', short: { en: 'Management', fa: 'مدیریت' }, descriptor: { en: 'Company Management', fa: 'مدیریت شرکت' }, group: 'enterprise', scope: 'company', status: 'planned', claim: { en: 'Structure, policies, objectives and executive dashboards for the whole company.', fa: 'ساختار، سیاست\u200cها، اهداف و داشبوردهای مدیریتی برای کل شرکت.' } },
  { slug: 'project-controls', pax: 'PAX Projects', short: { en: 'Projects', fa: 'کنترل پروژه' }, descriptor: { en: 'Project Controls', fa: 'کنترل پروژه' }, group: 'delivery', scope: 'project', status: 'in-development', claim: { en: 'Schedules, progress, earned value, risk and claims from one source of record.', fa: 'برنامه\u200cی زمانی، پیشرفت، ارزش کسب\u200cشده، ریسک و لایحه از یک مرجع واحد داده.' } },
  { slug: 'site', pax: 'PAX Site', short: { en: 'Site', fa: 'کارگاه' }, descriptor: { en: 'Site & Daily Reports', fa: 'کارگاه و گزارش روزانه' }, group: 'delivery', scope: 'hybrid', status: 'planned', claim: { en: 'Daily reports entered once, approved once and reused for progress, attendance and equipment hours.', fa: 'گزارش روزانه که یک بار ثبت و تأیید می\u200cشود و برای پیشرفت، حضور و کارکرد ماشین به کار می\u200cرود.' } },
  { slug: 'engineering', pax: 'PAX Engineering', short: { en: 'Engineering', fa: 'مهندسی' }, descriptor: { en: 'Engineering & Document Control', fa: 'مهندسی و کنترل مدارک' }, group: 'delivery', scope: 'project', status: 'planned', claim: { en: 'Documents, revisions, transmittals and client comments, all traceable.', fa: 'مدارک، ویرایش\u200cها، ترانسمیتال\u200cها و نظرات کارفرما، همه قابل ردیابی.' } },
  { slug: 'procurement', pax: 'PAX Procurement', short: { en: 'Procurement', fa: 'خرید' }, descriptor: { en: 'Procurement', fa: 'تأمین و خرید' }, group: 'operations', scope: 'hybrid', status: 'planned', claim: { en: 'From purchase request to goods receipt, with commitments visible to finance.', fa: 'از درخواست خرید تا رسید کالا، با تعهدهایی که برای مالی دیده می\u200cشوند.' } },
  { slug: 'contracts', pax: 'PAX Contracts', short: { en: 'Contracts', fa: 'قرارداد' }, descriptor: { en: 'Contracts & Billing', fa: 'قرارداد و صورت‌وضعیت' }, group: 'operations', scope: 'hybrid', status: 'planned', claim: { en: 'Customer contracts, price lists, progress billing and change orders without parallel spreadsheets.', fa: 'قرارداد مشتری، فهرست بها، صورت\u200cوضعیت و دستور تغییر بدون صفحه\u200cگسترده\u200cهای موازی.' } },
  { slug: 'subcontracts', pax: 'PAX Subcontracts', short: { en: 'Subcontracts', fa: 'پیمانکاران' }, descriptor: { en: 'Subcontracts', fa: 'پیمانکاران جزء' }, group: 'operations', scope: 'hybrid', status: 'planned', claim: { en: 'Subcontractor work, deductions, advances and payments, transparent and auditable.', fa: 'کارکرد، کسورات، پیش\u200cپرداخت و پرداخت پیمانکاران، شفاف و قابل ممیزی.' } },
  { slug: 'equipment', pax: 'PAX Equipment', short: { en: 'Equipment', fa: 'ماشین‌آلات' }, descriptor: { en: 'Equipment & Assets', fa: 'ماشین‌آلات و تجهیزات' }, group: 'operations', scope: 'hybrid', status: 'planned', claim: { en: 'Assets, allocations, internal rates and usage hours for every machine.', fa: 'دارایی، تخصیص، نرخ داخلی و ساعت کارکرد هر دستگاه.' } },
  { slug: 'hse-quality', pax: 'PAX HSEQ', short: { en: 'HSEQ', fa: 'HSE و کیفیت' }, descriptor: { en: 'HSE & Quality', fa: 'ایمنی، بهداشت و کیفیت' }, group: 'governance', scope: 'hybrid', status: 'planned', claim: { en: 'Incidents, inspections, non-conformities and corrective follow-up as part of daily work.', fa: 'رویداد، بازدید، عدم\u200cانطباق و پیگیری اقدام اصلاحی به\u200cعنوان بخشی از کار روزانه.' } },
  { slug: 'correspondence', pax: 'PAX Correspondence', short: { en: 'Correspondence', fa: 'مکاتبات' }, descriptor: { en: 'Correspondence & Records', fa: 'دبیرخانه و مکاتبات' }, group: 'governance', scope: 'hybrid', status: 'planned', claim: { en: 'Letters, registers and meeting minutes with numbering, attachments and actions.', fa: 'نامه، اندیکاتور و صورتجلسه با شماره، پیوست و اقدام.' } },
];

export const mod = (slug: string) => PAX_MODULES.find((m) => m.slug === slug)!;

export const SCOPE_LABEL: Record<Scope, L> = {
  company: { en: 'Company-wide · no project needed', fa: 'سطح شرکت · بدون نیاز به پروژه' },
  hybrid: { en: 'Company or project · no project needed', fa: 'شرکت یا پروژه · بدون نیاز به پروژه' },
  project: { en: 'Project-based · needs at least one project', fa: 'پروژه‌محور · دست‌کم یک پروژه لازم است' },
};

/** Mega-menu groups: by buyer and by scope (DESIGN_CONCEPTS §mega menu). Enterprise first, so companies without
    projects see Finance and HR before project tools. Risk is a capability of PAX Projects, not a module. */
export const GROUPS: { id: GroupId; title: L; note: L }[] = [
  { id: 'enterprise', title: { en: 'Enterprise Management', fa: 'مدیریت سازمان' }, note: { en: 'Company-wide; no project needed', fa: 'سطح شرکت؛ بدون نیاز به پروژه' } },
  { id: 'delivery', title: { en: 'Project & Engineering', fa: 'پروژه و مهندسی' }, note: { en: 'Plan, build and document', fa: 'برنامه‌ریزی، اجرا و مدارک' } },
  { id: 'operations', title: { en: 'Operations & Commercial', fa: 'عملیات و بازرگانی' }, note: { en: 'Buy, contract, bill and run assets', fa: 'خرید، قرارداد، صورت‌وضعیت و دارایی' } },
  { id: 'governance', title: { en: 'Governance, Safety & Risk', fa: 'حاکمیت، ایمنی و ریسک' }, note: { en: 'Safety, quality and official records', fa: 'ایمنی، کیفیت و سوابق رسمی' } },
];

/** Not a module: shown in the Governance column as a pointer into PAX Projects. */
export const RISK_POINTER = {
  title: { en: 'Project risk, delays & claims', fa: 'ریسک، تأخیر و لایحه‌ی پروژه' },
  note: { en: 'Part of PAX Projects', fa: 'بخشی از PAX Projects' },
};

/** Platform capabilities (not sold separately). */
export const PLATFORM: { id: string; title: L; text: L; status: Status }[] = [
  { id: 'core', title: { en: 'PAX Core', fa: 'PAX Core' }, text: { en: 'Company Core: entities, units, people, partners, roles. Included with every plan.', fa: 'هسته‌ی شرکت: اشخاص حقوقی، واحدها، افراد، طرف‌های تجاری و نقش‌ها. همراه هر اشتراک.' }, status: 'in-development' },
  { id: 'workflow', title: { en: 'Workflow & Approvals', fa: 'گردش کار و تأیید' }, text: { en: 'One engine for routing, delegation, deadlines and approval limits.', fa: 'یک موتور برای مسیر تأیید، جانشینی، مهلت و سقف اختیار.' }, status: 'in-development' },
  { id: 'security', title: { en: 'Security & Access', fa: 'امنیت و دسترسی' }, text: { en: 'Designed with roles, scopes, separation of duties and an audit trail.', fa: 'طراحی‌شده با نقش، محدوده، تفکیک وظایف و ردپای ممیزی.' }, status: 'in-development' },
  { id: 'multilingual', title: { en: 'Multilingual', fa: 'چندزبانه' }, text: { en: 'Persian and English, RTL and LTR as equals; French in progress, built to add more.', fa: 'فارسی و انگلیسی، راست‌به‌چپ و چپ‌به‌راست هم‌ارز؛ فرانسوی در راه.' }, status: 'in-development' },
];

export type EdgeKind = 'event' | 'link';
export interface Edge { a: string; b: string; kind: EdgeKind; text: L; event?: string }

/** Module-to-module connections. kind 'event' = a domain event in ARCHITECTURE_BLUEPRINT §5; 'link' = an optional
    dependency in §3-3 (read through the module's public interface). */
export const EDGES: Edge[] = [
  { a: 'site', b: 'project-controls', kind: 'event', event: 'site.report.approved', text: { en: 'Approved daily reports update physical progress', fa: 'گزارش روزانه‌ی تأییدشده پیشرفت فیزیکی را به‌روز می‌کند' } },
  { a: 'site', b: 'hr', kind: 'event', event: 'site.report.approved', text: { en: 'Attendance comes from approved daily reports', fa: 'حضور نیرو از گزارش روزانه‌ی تأییدشده' } },
  { a: 'site', b: 'equipment', kind: 'event', event: 'site.report.approved', text: { en: 'Machine hours come from daily reports', fa: 'کارکرد ماشین‌آلات از گزارش روزانه' } },
  { a: 'site', b: 'contracts', kind: 'event', event: 'site.report.approved', text: { en: 'Quantities done feed the bill of quantities', fa: 'مقادیر انجام‌شده به فهرست بها می‌رسد' } },
  { a: 'contracts', b: 'finance', kind: 'event', event: 'contracts.statement.approved', text: { en: 'Approved client statement → sales invoice and voucher', fa: 'صورت‌وضعیت تأییدشده ← فاکتور فروش و سند' } },
  { a: 'subcontracts', b: 'finance', kind: 'event', event: 'subcontracts.statement.approved', text: { en: 'Subcontract statement → accrual and payment request', fa: 'صورت‌وضعیت پیمانکار ← سند تعهدی و درخواست پرداخت' } },
  { a: 'procurement', b: 'finance', kind: 'event', event: 'procurement.po.approved', text: { en: 'Approved PO → commitment; goods received → stock or accrued cost; payment status flows back', fa: 'سفارش تأییدشده ← تعهد؛ رسید کالا ← موجودی یا هزینه‌ی تعهدی؛ وضعیت پرداخت برمی‌گردد' } },
  { a: 'procurement', b: 'site', kind: 'event', event: 'procurement.goods.received', text: { en: 'Goods received enter the site store', fa: 'کالای رسیده وارد انبار کارگاه می‌شود' } },
  { a: 'hr', b: 'finance', kind: 'event', event: 'hr.payroll.finalized', text: { en: 'Finalised payroll → payroll accrual voucher', fa: 'حقوق نهایی‌شده ← سند تعهدی حقوق' } },
  { a: 'project-controls', b: 'contracts', kind: 'link', text: { en: 'Contract values weight progress; progress feeds statements', fa: 'وزن ریالی برای پیشرفت؛ درصد پیشرفت برای صورت‌وضعیت' } },
  { a: 'project-controls', b: 'finance', kind: 'link', text: { en: 'Actual cost for earned value', fa: 'هزینه‌ی واقعی برای ارزش کسب‌شده' } },
  { a: 'engineering', b: 'project-controls', kind: 'link', text: { en: 'Engineering progress into the schedule', fa: 'پیشرفت مهندسی در برنامه‌ی پروژه' } },
  { a: 'engineering', b: 'correspondence', kind: 'link', text: { en: 'Transmittals and letters cross-referenced', fa: 'ترانسمیتال و نامه با ارجاع متقابل' } },
  { a: 'hse-quality', b: 'site', kind: 'link', text: { en: 'Inspections and incidents linked to site work', fa: 'بازدید و رویداد مرتبط با کار کارگاه' } },
  { a: 'hse-quality', b: 'project-controls', kind: 'link', text: { en: 'Quality and safety context on activities', fa: 'زمینه‌ی ایمنی و کیفیت روی فعالیت‌ها' } },
  { a: 'subcontracts', b: 'site', kind: 'link', text: { en: 'Measured work from the site', fa: 'کارکرد اندازه‌گیری‌شده از کارگاه' } },
  { a: 'subcontracts', b: 'project-controls', kind: 'link', text: { en: 'Subcontract progress against the schedule', fa: 'پیشرفت پیمانکار در برابر برنامه' } },
  { a: 'equipment', b: 'finance', kind: 'link', text: { en: 'Equipment costs and internal rates', fa: 'هزینه و نرخ داخلی ماشین‌آلات' } },
  { a: 'procurement', b: 'contracts', kind: 'link', text: { en: 'Procurement services billed under a contract', fa: 'حق‌الزحمه‌ی خرید در قرارداد' } },
  { a: 'correspondence', b: 'contracts', kind: 'link', text: { en: 'Letters referenced on contracts', fa: 'ارجاع نامه‌ها در قرارداد' } },
  { a: 'company-management', b: 'finance', kind: 'link', text: { en: 'Read-only management dashboards (Reporting)', fa: 'داشبورد مدیریتی فقط‌خواندنی (گزارش‌گیری)' } },
  { a: 'company-management', b: 'project-controls', kind: 'link', text: { en: 'Multi-project view for executives', fa: 'دید چندپروژه‌ای برای مدیران' } },
  { a: 'company-management', b: 'hr', kind: 'link', text: { en: 'Headcount and people indicators', fa: 'شاخص‌های نیروی انسانی' } },
];

export const neighbours = (slug: string) =>
  EDGES.filter((e) => e.a === slug || e.b === slug).map((e) => (e.a === slug ? e.b : e.a));

/** Cross-module flows: only domain events from ARCHITECTURE_BLUEPRINT §5. */
export interface FlowStep { module: string; label: L; event?: string }
export interface Flow { id: string; title: L; text: L; lanes: FlowStep[][] }

const WF = 'workflow';
export const FLOWS: Flow[] = [
  {
    id: 'report-to-revenue',
    title: { en: 'Daily report to revenue', fa: 'از گزارش روزانه تا درآمد' },
    text: { en: 'One approved daily report updates progress, quantities and, through the client statement, the ledger.', fa: 'یک گزارش روزانه‌ی تأییدشده پیشرفت، مقادیر و از راه صورت‌وضعیت، دفاتر مالی را به‌روز می‌کند.' },
    lanes: [[
      { module: 'site', label: { en: 'Daily report approved', fa: 'تأیید گزارش روزانه' }, event: 'site.report.approved' },
      { module: 'contracts', label: { en: 'Quantities to the BOQ', fa: 'مقادیر به فهرست بها' } },
      { module: 'project-controls', label: { en: 'Project progress updated', fa: 'به‌روزرسانی پیشرفت پروژه' } },
      { module: 'contracts', label: { en: 'Client statement approved', fa: 'تأیید صورت‌وضعیت کارفرما' }, event: 'contracts.statement.approved' },
      { module: 'finance', label: { en: 'Sales invoice and voucher', fa: 'فاکتور فروش و سند' } },
    ]],
  },
  {
    id: 'procure-to-pay',
    title: { en: 'Procure to pay', fa: 'از درخواست خرید تا پرداخت' },
    text: { en: 'A purchase request becomes a commitment, a receipt, an invoice and a payment, with no re-typing.', fa: 'درخواست خرید بدون ثبت دوباره به تعهد، رسید، فاکتور و پرداخت تبدیل می‌شود.' },
    lanes: [[
      { module: 'procurement', label: { en: 'Purchase request', fa: 'درخواست خرید' } },
      { module: WF, label: { en: 'Approved', fa: 'تأیید' }, event: 'workflow.request.decided' },
      { module: 'procurement', label: { en: 'PO → commitment', fa: 'سفارش ← تعهد' }, event: 'procurement.po.approved' },
      { module: 'procurement', label: { en: 'Goods received', fa: 'رسید کالا' }, event: 'procurement.goods.received' },
      { module: 'finance', label: { en: 'Supplier invoice', fa: 'فاکتور خرید' } },
      { module: 'finance', label: { en: 'Payment posted', fa: 'ثبت پرداخت' }, event: 'finance.payment.posted' },
      { module: 'reporting', label: { en: 'Financial reports', fa: 'گزارش‌های مالی' } },
    ]],
  },
  {
    id: 'people-partners',
    title: { en: 'Payroll and subcontracts to the ledger', fa: 'حقوق و پیمانکاران تا دفاتر' },
    text: { en: 'Finalised payroll and approved subcontract statements become accounting entries automatically.', fa: 'حقوق نهایی‌شده و صورت‌وضعیت تأییدشده‌ی پیمانکار خودکار سند حسابداری می‌شوند.' },
    lanes: [
      [
        { module: 'hr', label: { en: 'Payroll finalised', fa: 'نهایی‌شدن حقوق' }, event: 'hr.payroll.finalized' },
        { module: 'finance', label: { en: 'Payroll accrual voucher', fa: 'سند تعهدی حقوق' } },
      ],
      [
        { module: 'subcontracts', label: { en: 'Statement approved', fa: 'تأیید صورت‌وضعیت' }, event: 'subcontracts.statement.approved' },
        { module: 'finance', label: { en: 'Accrual entry', fa: 'سند تعهدی' } },
        { module: 'finance', label: { en: 'Payment request', fa: 'درخواست پرداخت' } },
      ],
    ],
  },
];

/** Labels for flow participants that are platform services, not modules. */
export const SERVICE_LABEL: Record<string, { pax: string; short: L }> = {
  workflow: { pax: 'Workflow', short: { en: 'Workflow', fa: 'گردش کار' } },
  reporting: { pax: 'Reporting', short: { en: 'Reporting', fa: 'گزارش‌گیری' } },
  core: { pax: 'PAX Core', short: { en: 'Core', fa: 'هسته' } },
};
export const participant = (slug: string, lang: CLang) =>
  SERVICE_LABEL[slug] ? { pax: SERVICE_LABEL[slug].pax, short: SERVICE_LABEL[slug].short[lang], service: true } : { pax: mod(slug).pax, short: mod(slug).short[lang], service: false };

/** Presets for "Build your setup" in the ecosystem. */
export const PRESETS: { id: string; label: L; modules: string[] }[] = [
  { id: 'one', label: { en: 'Start with Finance', fa: 'شروع با مالی' }, modules: ['finance'] },
  { id: 'p2p', label: { en: '+ Procurement', fa: '+ خرید' }, modules: ['finance', 'procurement'] },
  { id: 'people', label: { en: '+ HR', fa: '+ منابع انسانی' }, modules: ['finance', 'procurement', 'hr'] },
  { id: 'delivery', label: { en: 'Project delivery', fa: 'اجرای پروژه' }, modules: ['project-controls', 'site', 'contracts', 'finance'] },
  { id: 'all', label: { en: 'All modules', fa: 'همه‌ی ماژول‌ها' }, modules: PAX_MODULES.map((m) => m.slug) },
];

export const INDUSTRIES: { title: L; start: string[] }[] = [
  { title: { en: 'Engineering & EPC', fa: 'مهندسی و EPC' }, start: ['engineering', 'project-controls', 'procurement'] },
  { title: { en: 'Construction & infrastructure', fa: 'ساختمان و زیرساخت' }, start: ['site', 'contracts', 'subcontracts'] },
  { title: { en: 'Manufacturing & industrial', fa: 'تولید و صنعت' }, start: ['finance', 'procurement', 'hse-quality'] },
  { title: { en: 'Energy, renewables, oil & gas', fa: 'انرژی، تجدیدپذیر، نفت و گاز' }, start: ['hse-quality', 'equipment', 'project-controls'] },
  { title: { en: 'Consulting & professional services', fa: 'مشاوره و خدمات حرفه‌ای' }, start: ['finance', 'hr', 'correspondence'] },
  { title: { en: 'SMEs to large enterprises', fa: 'از شرکت‌های کوچک تا سازمان‌های بزرگ' }, start: ['finance', 'hr', 'company-management'] },
];

/* ------------------------------------------------------------------------------------------------ home copy */

export const HOME = {
  en: {
    metaTitle: 'PAX — Unified Enterprise Management Platform (design concept)',
    metaDesc: 'PAX connects finance, people, procurement, safety and projects in one modular enterprise platform. Start with one module and add more as you grow. Design concept.',
    concept: { a: 'Design concept A · Premium Light Enterprise', b: 'Design concept B · Dark & Light Hybrid', note: 'Not the live site · synthetic content', back: 'All concepts' },
    nav: { product: 'Product', platform: 'Platform', industries: 'Industries', pricing: 'Pricing', resources: 'Resources', login: 'Early access', demo: 'Request a Demo', menu: 'Menu', close: 'Close menu', allModules: 'View all modules', startNote: 'Start with one module. Add more at any time.', statusNote: 'PAX Projects is in development; the other modules are planned.', lang: 'فارسی', langLabel: 'Persian version', main: 'Main navigation', productMenu: 'Product menu' },
    hero: {
      eyebrow: 'From Strategy to Execution.',
      status: 'In development · Early-access list',
      title: 'Your Business, Working as One.',
      lead: 'Connect people, projects, finance and operations in one intelligent, modular enterprise platform. Start with what you need and scale as your business grows.',
      primary: 'Explore the Platform', secondary: 'Request a Demo', tertiary: 'Join Early Access',
      facts: ['PAX Core included', 'Works with or without projects', 'Multilingual by design'],
    },
    preview: { label: 'Concept preview', caption: 'Concept preview with synthetic data. PAX is in development; this is not the running product.', tabs: { overview: 'Company overview', finance: 'Finance', procurement: 'Procurement', approvals: 'Approvals' } },
    intro: { kicker: 'One platform', title: 'One Foundation for Your Entire Business.', lead: 'PAX is a modular enterprise platform. PAX Core holds your company structure; each module adds a business capability; modules are designed to hand data to each other instead of passing spreadsheets.',
      story: [
        { step: 'Strategy', text: 'Objectives and policies', mod: 'company-management' },
        { step: 'Plan', text: 'Budgets, schedules and purchase plans', mod: 'project-controls' },
        { step: 'Execute', text: 'Requests, reports, people and assets', mod: 'procurement' },
        { step: 'Report', text: 'Ledger and management dashboards', mod: 'finance' },
      ] },
    challenges: {
      kicker: 'Why PAX', title: 'Built for how companies actually run.', lead: 'Most companies run on disconnected tools. PAX replaces the gaps between them, one module at a time.',
      colA: 'The challenge', colB: 'How PAX is designed to handle it',
      rows: [
        { pain: 'The same data is typed again in every department.', title: 'Enter Once. Use Everywhere.', text: 'Designed so every record has one owner module and the others reference it: an approved report, payroll run or invoice reaches the modules that need it.' },
        { pain: 'Approvals wait in inboxes and chat threads.', title: 'Approvals Without Bottlenecks.', text: 'One workflow engine, designed for every module: routing, delegation, deadlines, escalation and approval-authority limits.' },
        { pain: 'Big-bang software projects that make you buy everything.', title: 'Start Small. Scale as You Grow.', text: 'Start with one module on PAX Core. Add more when you are ready; data is designed to connect as each module is switched on.' },
        { pain: 'Business software that assumes everything is a project.', title: 'One Foundation for Your Entire Business.', text: 'Finance, HR, HSEQ and Procurement are designed to work company-wide, with no project and no head office required.' },
        { pain: 'Everyone sees everything, or nothing.', title: 'The Right Access for Every Role.', text: 'Roles designed with a scope per grant (company, legal entity, project or own records) and separation of duties.' },
        { pain: 'Sensitive data mixed with other customers’ data.', title: 'Your Data. Always Yours.', text: 'Designed so each company works in its own isolated workspace. PAX staff get no default access: support access is requested, time-limited and recorded.' },
        { pain: 'Teams that work in more than one language and calendar.', title: 'Multilingual by Design', text: 'Persian and English as equals, right-to-left and left-to-right, Solar Hijri and Gregorian dates. French in progress.' },
      ],
    },
    eco: {
      kicker: 'Module ecosystem', title: 'Connected by Design.', lead: 'PAX Core sits at the centre. Each module works on its own and connects to the others when you add them. Hover, focus or select a module to see what it connects to.',
      explore: 'Explore connections', build: 'Build your setup', modeLabel: 'Ecosystem mode',
      coreTitle: 'PAX Core', coreText: 'Company profile and legal entities, units and locations, people, business partners, an optional project register, roles and permissions. Included with every module.', coreTag: 'Included · not sold separately',
      connects: 'Connects with', status: 'Status', scope: 'Scope', open: 'Open module page',
      legendEvent: 'Event flow (designed)', legendLink: 'Optional connection', legendCore: 'Built on PAX Core',
      setup: 'Your setup', setupHint: 'Select modules to add them. Connections switch on when both sides are active.', presets: 'Try', active: 'active connections', modulesWord: 'modules', none: 'Add a second module to see data flow between them.', reset: 'Reset',
      principles: [
        { title: 'Start with one', text: 'Any module runs on PAX Core alone.' },
        { title: 'Add more', text: 'Switch modules on as you grow.' },
        { title: 'Upgrade any time', text: 'Designed so your data stays where it is.' },
        { title: 'No project required', text: '10 of 12 modules are designed to work company-wide.' },
      ],
    },
    flows: { kicker: 'Cross-module integration', title: 'Data moves when work moves.', lead: 'Three of the flows designed in the PAX architecture. Each step is an automatic hand-off between modules, not an export or a re-typed spreadsheet.', badge: 'Designed — in development', eventLabel: 'event', tabLabel: 'Integration flows', lane: 'Flow' },
    platform: { kicker: 'Platform', title: 'The capabilities every module shares.', lead: 'Workflow, permissions, audit and languages are part of the platform, so they behave the same in every module.' },
    industries: { kicker: 'Industries', title: 'For project-based and non-project companies alike.', lead: 'Engineering, construction, manufacturing, energy, services and more. Typical starting points, not requirements:', start: 'Typical start' },
    status: { kicker: 'Honest status', title: 'Where PAX is today.', lead: 'PAX is being built step by step: the platform foundation and PAX Projects first. A module is marked Available only when customers can use it.', legend: 'Status labels we use' },
    cta: {
      title: 'See PAX before it launches.', lead: 'Request a guided demo of the concept, or join the early-access list to follow each module as it becomes available.',
      demo: 'Request a Demo', early: 'Join Early Access',
      fields: { name: 'Full name', email: 'Work email', company: 'Company', size: 'Company size', interest: 'Modules of interest', message: 'What would you like to see?' },
      sizes: ['1–50', '51–250', '251–1,000', '1,000+'],
      disabled: 'Forms are disabled in this design concept. Nothing is sent or stored.',
      submitDemo: 'Request a Demo', submitEarly: 'Join Early Access',
    },
    footer: {
      tagline: 'Unified Enterprise Management Platform', product: 'Product', platform: 'Platform', company: 'Company', resources: 'Resources',
      links: { about: 'About', contact: 'Contact', security: 'Security', privacy: 'Privacy', terms: 'Terms', help: 'Help centre', docs: 'Documentation', integrations: 'Integrations', industries: 'Industries', pricing: 'Pricing' },
      note: 'Design concept with synthetic content. No module is available yet; statuses are shown on each module. Designed for GDPR; no certification is claimed.', rights: '© 2026 PAX. All rights reserved.',
    },
  },
  fa: {
    metaTitle: 'PAX — پلتفرم یکپارچه‌ی مدیریت سازمانی (طرح مفهومی)',
    metaDesc: 'PAX مالی، منابع انسانی، خرید، ایمنی و پروژه‌ها را در یک پلتفرم سازمانی ماژولار به هم وصل می‌کند. با یک ماژول شروع کنید و با رشد کسب‌وکار ماژول اضافه کنید. طرح مفهومی.',
    concept: { a: 'طرح مفهومی A · روشن و سازمانی', b: 'طرح مفهومی B · ترکیب تیره و روشن', note: 'وب‌سایت فعلی نیست · محتوای ساختگی', back: 'همه‌ی طرح‌ها' },
    nav: { product: 'محصول', platform: 'پلتفرم', industries: 'صنایع', pricing: 'قیمت', resources: 'منابع', login: 'دسترسی زودهنگام', demo: 'درخواست دمو', menu: 'منو', close: 'بستن منو', allModules: 'همه‌ی ماژول‌ها', startNote: 'با یک ماژول شروع کنید و هر وقت خواستید ماژول اضافه کنید.', statusNote: 'PAX Projects در حال توسعه است؛ بقیه‌ی ماژول‌ها برنامه‌ریزی شده‌اند.', lang: 'English', langLabel: 'نسخه‌ی انگلیسی', main: 'ناوبری اصلی', productMenu: 'منوی محصول' },
    hero: {
      eyebrow: 'از راهبرد تا اجرا.',
      status: 'در حال توسعه · فهرست دسترسی زودهنگام',
      title: 'کسب‌وکاری که یکپارچه کار می‌کند.',
      lead: 'افراد، پروژه‌ها، امور مالی و عملیات را در یک پلتفرم سازمانی هوشمند و ماژولار به هم وصل کنید. با همان چیزی که لازم دارید شروع کنید و همراه با رشد کسب‌وکارتان گسترش دهید.',
      primary: 'آشنایی با پلتفرم', secondary: 'درخواست دمو', tertiary: 'عضویت در دسترسی زودهنگام',
      facts: ['PAX Core همراه هر اشتراک', 'با پروژه یا بدون پروژه', 'چندزبانه از پایه'],
    },
    preview: { label: 'پیش‌نمایش مفهومی', caption: 'پیش‌نمایش مفهومی با داده‌ی ساختگی. PAX در حال توسعه است و این تصویر محصول در حال اجرا نیست.', tabs: { overview: 'نمای کلی شرکت', finance: 'مالی', procurement: 'خرید', approvals: 'تأییدها' } },
    intro: { kicker: 'یک پلتفرم', title: 'یک پایه برای همه‌ی کسب‌وکار شما.', lead: 'PAX یک پلتفرم سازمانی ماژولار است. PAX Core ساختار شرکت را نگه می‌دارد، هر ماژول یک توانایی کسب‌وکار اضافه می‌کند و ماژول‌ها طوری طراحی شده‌اند که به‌جای ردوبدل صفحه‌گسترده، داده را به هم تحویل دهند.',
      story: [
        { step: 'راهبرد', text: 'اهداف و سیاست‌ها', mod: 'company-management' },
        { step: 'برنامه', text: 'بودجه، برنامه‌ی زمانی و برنامه‌ی خرید', mod: 'project-controls' },
        { step: 'اجرا', text: 'درخواست، گزارش، افراد و دارایی‌ها', mod: 'procurement' },
        { step: 'گزارش', text: 'دفاتر مالی و داشبوردهای مدیریتی', mod: 'finance' },
      ] },
    challenges: {
      kicker: 'چرا PAX', title: 'ساخته‌شده برای شیوه‌ی واقعی کار شرکت‌ها.', lead: 'بیشتر شرکت‌ها با ابزارهای جدا از هم کار می‌کنند. PAX فاصله‌ی میان آن‌ها را، ماژول به ماژول، پر می‌کند.',
      colA: 'چالش', colB: 'پاسخ PAX در طراحی',
      rows: [
        { pain: 'یک داده در هر واحد دوباره تایپ می‌شود.', title: 'یک بار ثبت، همه‌جا استفاده.', text: 'طراحی‌شده تا هر رکورد یک ماژول مالک داشته باشد و بقیه به آن ارجاع دهند: گزارش، حقوق یا فاکتور تأییدشده به ماژول‌هایی که لازم دارند می‌رسد.' },
        { pain: 'تأییدها در ایمیل و پیام‌رسان معطل می‌مانند.', title: 'تأیید بدون گره.', text: 'یک موتور گردش کار، طراحی‌شده برای همه‌ی ماژول‌ها: مسیر تأیید، جانشینی، مهلت، ارجاع به سطح بالاتر و سقف اختیار.' },
        { pain: 'پروژه‌های نرم‌افزاری بزرگ که مجبورتان می‌کنند همه چیز را بخرید.', title: 'کوچک شروع کنید، با رشد گسترش دهید.', text: 'با یک ماژول روی PAX Core شروع کنید. هر وقت آماده بودید ماژول اضافه کنید؛ داده با فعال شدن هر ماژول وصل می‌شود.' },
        { pain: 'نرم‌افزاری که فرض می‌کند همه چیز پروژه است.', title: 'یک پایه برای همه‌ی کسب‌وکار شما.', text: 'مالی، منابع انسانی، HSE و کیفیت و خرید برای کار در سطح شرکت طراحی شده‌اند؛ بدون نیاز به پروژه یا دفتر مرکزی.' },
        { pain: 'همه همه چیز را می‌بینند، یا هیچ چیز.', title: 'دسترسی درست برای هر نقش.', text: 'نقش‌هایی طراحی‌شده با محدوده‌ی هر مجوز (شرکت، شخص حقوقی، پروژه یا رکوردهای خود فرد) و تفکیک وظایف.' },
        { pain: 'داده‌ی حساس کنار داده‌ی مشتریان دیگر.', title: 'داده‌ی شما، همیشه مال شما.', text: 'طراحی‌شده تا هر شرکت فضای کاری جداگانه‌ی خود را داشته باشد. کارکنان PAX دسترسی پیش‌فرض ندارند: دسترسی پشتیبانی درخواستی، زمان‌دار و ثبت‌شده است.' },
        { pain: 'تیم‌هایی که با چند زبان و چند تقویم کار می‌کنند.', title: 'چندزبانه از پایه', text: 'فارسی و انگلیسی هم‌ارز، راست‌به‌چپ و چپ‌به‌راست، تاریخ شمسی و میلادی. فرانسوی در راه است.' },
      ],
    },
    eco: {
      kicker: 'اکوسیستم ماژول‌ها', title: 'متصل از پایه.', lead: 'PAX Core در مرکز است. هر ماژول به‌تنهایی کار می‌کند و وقتی ماژول دیگری اضافه کنید به آن وصل می‌شود. روی یک ماژول بروید، آن را با صفحه‌کلید انتخاب کنید یا بزنید تا ارتباط‌هایش را ببینید.',
      explore: 'مرور ارتباط‌ها', build: 'ساختن ترکیب شما', modeLabel: 'حالت اکوسیستم',
      coreTitle: 'PAX Core', coreText: 'پروفایل شرکت و اشخاص حقوقی، واحدها و مکان‌ها، افراد، طرف‌های تجاری، فهرست اختیاری پروژه‌ها، نقش‌ها و مجوزها. همراه هر ماژول.', coreTag: 'همراه هر اشتراک · جدا فروخته نمی‌شود',
      connects: 'ارتباط با', status: 'وضعیت', scope: 'محدوده', open: 'صفحه‌ی ماژول',
      legendEvent: 'جریان رویداد (طراحی‌شده)', legendLink: 'ارتباط اختیاری', legendCore: 'روی PAX Core',
      setup: 'ترکیب شما', setupHint: 'ماژول‌ها را انتخاب کنید تا اضافه شوند. ارتباط وقتی روشن می‌شود که هر دو طرف فعال باشند.', presets: 'امتحان کنید', active: 'ارتباط فعال', modulesWord: 'ماژول', none: 'ماژول دوم را اضافه کنید تا جریان داده میان آن‌ها را ببینید.', reset: 'از نو',
      principles: [
        { title: 'با یکی شروع کنید', text: 'هر ماژول فقط با PAX Core کار می‌کند.' },
        { title: 'ماژول اضافه کنید', text: 'با رشد شرکت ماژول‌ها را فعال کنید.' },
        { title: 'هر وقت ارتقا دهید', text: 'طراحی‌شده تا داده‌ها سر جایشان بمانند.' },
        { title: 'بدون نیاز به پروژه', text: '۱۰ ماژول از ۱۲ ماژول برای کار در سطح شرکت طراحی شده‌اند.' },
      ],
    },
    flows: { kicker: 'یکپارچگی میان ماژول‌ها', title: 'وقتی کار جلو می‌رود، داده هم جلو می‌رود.', lead: 'سه جریان از جریان‌های طراحی‌شده در معماری PAX. هر گام یک تحویل خودکار میان ماژول‌هاست، نه خروجی فایل یا تایپ دوباره.', badge: 'طراحی‌شده — در حال توسعه', eventLabel: 'رویداد', tabLabel: 'جریان‌های یکپارچگی', lane: 'جریان' },
    platform: { kicker: 'پلتفرم', title: 'توانایی‌هایی که همه‌ی ماژول‌ها دارند.', lead: 'گردش کار، مجوزها، ممیزی و زبان‌ها بخشی از پلتفرم‌اند؛ پس در همه‌ی ماژول‌ها یکسان رفتار می‌کنند.' },
    industries: { kicker: 'صنایع', title: 'هم برای شرکت‌های پروژه‌محور، هم بقیه.', lead: 'مهندسی، ساخت، تولید، انرژی، خدمات و بیشتر. نقطه‌ی شروع معمول، نه الزام:', start: 'شروع معمول' },
    status: { kicker: 'وضعیت واقعی', title: 'PAX امروز کجاست.', lead: 'PAX گام به گام ساخته می‌شود: اول پایه‌ی پلتفرم و PAX Projects. هر ماژول فقط وقتی «در دسترس» می‌شود که مشتری بتواند از آن استفاده کند.', legend: 'برچسب‌های وضعیت' },
    cta: {
      title: 'PAX را پیش از عرضه ببینید.', lead: 'دموی راهنمایی‌شده‌ی طرح را درخواست کنید یا عضو فهرست دسترسی زودهنگام شوید تا عرضه‌ی هر ماژول را دنبال کنید.',
      demo: 'درخواست دمو', early: 'دسترسی زودهنگام',
      fields: { name: 'نام و نام خانوادگی', email: 'ایمیل کاری', company: 'شرکت', size: 'اندازه‌ی شرکت', interest: 'ماژول‌های مورد نظر', message: 'دوست دارید چه چیزی را ببینید؟' },
      sizes: ['۱ تا ۵۰', '۵۱ تا ۲۵۰', '۲۵۱ تا ۱٬۰۰۰', 'بیش از ۱٬۰۰۰'],
      disabled: 'فرم‌ها در این طرح مفهومی غیرفعال‌اند. چیزی ارسال یا ذخیره نمی‌شود.',
      submitDemo: 'درخواست دمو', submitEarly: 'عضویت در دسترسی زودهنگام',
    },
    footer: {
      tagline: 'پلتفرم یکپارچه‌ی مدیریت سازمانی', product: 'محصول', platform: 'پلتفرم', company: 'شرکت', resources: 'منابع',
      links: { about: 'درباره‌ی ما', contact: 'تماس', security: 'امنیت', privacy: 'حریم خصوصی', terms: 'شرایط استفاده', help: 'مرکز راهنما', docs: 'مستندات', integrations: 'یکپارچگی', industries: 'صنایع', pricing: 'قیمت' },
      note: 'طرح مفهومی با محتوای ساختگی. هنوز هیچ ماژولی در دسترس نیست؛ وضعیت هر ماژول کنار آن آمده است. طراحی‌شده با در نظر گرفتن GDPR؛ هیچ گواهی‌ای ادعا نمی‌شود.', rights: '© ۲۰۲۶ PAX. همه‌ی حقوق محفوظ است.',
    },
  },
};
export type HomeCopy = (typeof HOME)['en'];

/* ------------------------------------------------------------------------------------------------ links */

export type Concept = 'a' | 'b';
export const conceptHref = (c: Concept, lang: CLang, page: '' | 'finance' = '') =>
  `/preview/design-${c}/${page ? `${page}/` : lang === 'fa' ? 'fa/' : ''}`;
/** Module links: Finance goes to the concept's sample module page; the others to the live site's module pages. */
export const moduleHref = (c: Concept, lang: CLang, slug: string) =>
  slug === 'finance' ? conceptHref(c, lang, 'finance') : `/${lang}/modules/${slug}/`;
export const liveHref = (lang: CLang, page: string) => `/${lang}/${page}/`;

/* ------------------------------------------------------------------------------------------------ extra copy */

export const EXTRA = {
  en: {
    tour: { kicker: 'Product', title: 'One consistent workspace for every module.', lead: 'The same navigation, tables, approvals and records everywhere, whether you use one module or twelve.' },
    explore: 'Explore the Platform',
    b: {
      kicker: 'Unified Enterprise Management Platform',
      ticker: 'Designed event flows',
      pillarsTitle: 'One Platform. Connected Operations.',
      pillarsLead: 'Three layers, one system. Built so that a company with one module and a group with twelve use the same foundation.',
      pillars: [
        { n: '01', title: 'PAX Core', text: 'The shared foundation: company, legal entities, people, partners, roles and settings. Included with every plan.' },
        { n: '02', title: 'Independent modules', text: 'Twelve business modules. Each one works on its own; switch on only what you need.' },
        { n: '03', title: 'Connected flows', text: 'Approved work is designed to move between modules automatically, with a full history.' },
      ],
      ecoTitle: 'Independent Modules. Connected Operations.',
      featKicker: 'Platform capabilities', featTitle: 'What every module gets from the platform.',
      approvals: { steps: [['Submitted', 'Requester', 'done'], ['Department manager', 'Approved', 'done'], ['Finance review', 'Waiting', 'current'], ['Approval limit', 'Above €15,000', 'upcoming']] as [string, string, string][] },
      access: {
        roles: ['Finance manager', 'Accountant', 'HR officer', 'Project manager'], perms: ['View', 'Create', 'Approve', 'Export'],
        grid: [['c', 'c', 'c', 'c'], ['c', 'c', '', 'o'], ['c', 'c', 'c', ''], ['p', 'p', 'p', '']] as string[][],
        scopes: { c: 'Company', o: 'Own', p: 'Project' } as Record<string, string>, legend: 'Scope per grant',
      },
      tenants: { names: ['Company A', 'Company B', 'Company C'], support: 'Support access: requested · time-limited · recorded', note: 'Isolated by design' },
      multi: { en: ['Purchase request', 'Laptops for new hires', '26 Nov 2026', '€18,400'], fa: ['درخواست خرید', 'لپ‌تاپ برای کارکنان جدید', '۵ آذر ۱۴۰۵', '۱۸٬۴۰۰ €'] },
      more: 'More of the design',
    },
  },
  fa: {
    tour: { kicker: 'محصول', title: 'یک فضای کار یکسان برای همه‌ی ماژول‌ها.', lead: 'همان ناوبری، جدول‌ها، تأییدها و رکوردها در همه‌جا؛ چه یک ماژول داشته باشید چه دوازده.' },
    explore: 'آشنایی با پلتفرم',
    b: {
      kicker: 'پلتفرم یکپارچه‌ی مدیریت سازمانی',
      ticker: 'جریان‌های رویداد طراحی‌شده',
      pillarsTitle: 'یک پلتفرم. عملیات متصل.',
      pillarsLead: 'سه لایه، یک سیستم. ساخته‌شده تا شرکتی با یک ماژول و گروهی با دوازده ماژول روی یک پایه کار کنند.',
      pillars: [
        { n: '۰۱', title: 'PAX Core', text: 'پایه‌ی مشترک: شرکت، اشخاص حقوقی، افراد، طرف‌های تجاری، نقش‌ها و تنظیمات. همراه هر اشتراک.' },
        { n: '۰۲', title: 'ماژول‌های مستقل', text: 'دوازده ماژول کسب‌وکار. هر کدام به‌تنهایی کار می‌کند؛ فقط آنچه لازم دارید را فعال کنید.' },
        { n: '۰۳', title: 'جریان‌های متصل', text: 'کار تأییدشده طوری طراحی شده که خودکار و با سابقه‌ی کامل میان ماژول‌ها جابه‌جا شود.' },
      ],
      ecoTitle: 'ماژول‌های مستقل. عملیات متصل.',
      featKicker: 'توانایی‌های پلتفرم', featTitle: 'آنچه هر ماژول از پلتفرم می‌گیرد.',
      approvals: { steps: [['ارسال', 'درخواست‌کننده', 'done'], ['مدیر واحد', 'تأیید شد', 'done'], ['بررسی مالی', 'در انتظار', 'current'], ['سقف اختیار', 'بالای ۱۵٬۰۰۰ €', 'upcoming']] as [string, string, string][] },
      access: {
        roles: ['مدیر مالی', 'حسابدار', 'کارشناس منابع انسانی', 'مدیر پروژه'], perms: ['دیدن', 'ایجاد', 'تأیید', 'خروجی'],
        grid: [['c', 'c', 'c', 'c'], ['c', 'c', '', 'o'], ['c', 'c', 'c', ''], ['p', 'p', 'p', '']] as string[][],
        scopes: { c: 'شرکت', o: 'خود فرد', p: 'پروژه' } as Record<string, string>, legend: 'محدوده‌ی هر مجوز',
      },
      tenants: { names: ['شرکت الف', 'شرکت ب', 'شرکت ج'], support: 'دسترسی پشتیبانی: درخواستی · زمان‌دار · ثبت‌شده', note: 'جداسازی در طراحی' },
      multi: { en: ['Purchase request', 'Laptops for new hires', '26 Nov 2026', '€18,400'], fa: ['درخواست خرید', 'لپ‌تاپ برای کارکنان جدید', '۵ آذر ۱۴۰۵', '۱۸٬۴۰۰ €'] },
      more: 'بخش‌های دیگر طراحی',
    },
  },
};

/** The domain events of ARCHITECTURE_BLUEPRINT §5 (publisher → consumers), for Option B's event ticker. */
export const EVENTS: { event: string; to: string[] }[] = [
  { event: 'site.report.approved', to: ['project-controls', 'hr', 'equipment', 'contracts'] },
  { event: 'contracts.statement.approved', to: ['finance'] },
  { event: 'subcontracts.statement.approved', to: ['finance'] },
  { event: 'procurement.po.approved', to: ['finance'] },
  { event: 'procurement.goods.received', to: ['finance', 'site'] },
  { event: 'finance.payment.posted', to: ['procurement', 'subcontracts', 'contracts'] },
  { event: 'hr.payroll.finalized', to: ['finance'] },
];
