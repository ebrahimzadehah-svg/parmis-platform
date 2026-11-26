/* Module pages content (SITEMAP §3). Capabilities come from the analysed legacy software (MODULE_REGISTRY,
   ARCHITECTURE_BLUEPRINT §3-3); every module is "in development" until it passes its parity gate (ROADMAP §4).
   Draft copy: final marketing content is written in Phase 8. */
export type Group = 'delivery' | 'commercial' | 'organisation';
type T = { fa: string; en: string; fr?: string };

export interface ModuleInfo {
  slug: string;
  group: Group;
  icon: string; // legacy Tabler name (unused); the site renders Lucide icons by slug (components/ModuleGlyph.tsx)
  name: T;
  claim: T;
  problems: T[];
  capabilities: T[];
  connects: string[];
  who: T;
  status: 'in-development' | 'available';
}

export const MODULES: ModuleInfo[] = [
  {
    slug: 'project-controls', group: 'delivery', icon: 'calendar-stats', status: 'in-development',
    name: { fa: 'کنترل پروژه', en: 'Project Controls', fr: 'Contrôle de projet' },
    claim: { fa: 'برنامه، پیشرفت و ارزش کسب‌شده در یک منبع حقیقت.', en: 'Schedule, progress and earned value from one source of truth.' },
    problems: [
      { fa: 'برنامه‌ی زمان‌بندی در فایل‌های جدا و همیشه قدیمی', en: 'Schedules live in separate files and are always out of date' },
      { fa: 'پیشرفت واقعی از گزارش کارگاه به برنامه نمی‌رسد', en: 'Actual progress never makes it from site reports to the schedule' },
      { fa: 'اثر تأخیر روی تاریخ پایان دیر دیده می‌شود', en: 'The impact of a delay on the finish date is seen too late' },
    ],
    capabilities: [
      { fa: 'WBS، فعالیت‌ها و روابط با موتور CPM و تقویم کاری', en: 'WBS, activities and relationships with a CPM engine and work calendars' },
      { fa: 'برنامه‌ی مبنا، برنامه‌ی جاری و مسیر بحرانی', en: 'Baseline, current schedule and critical path' },
      { fa: 'پیشرفت فیزیکی وزنی و منحنی S', en: 'Weighted physical progress and S-curves' },
      { fa: 'ارزش کسب‌شده (EVM) و پیش‌بینی پایان', en: 'Earned value (EVM) and finish forecasts' },
      { fa: 'تأخیر، لایحه و ریسک پروژه', en: 'Delays, claims and project risk' },
    ],
    connects: ['site', 'contracts', 'finance'],
    who: { fa: 'مدیران پروژه، کارشناسان برنامه‌ریزی و کنترل پروژه', en: 'Project managers, planners and project controls teams' },
  },
  {
    slug: 'site', group: 'delivery', icon: 'clipboard-check', status: 'in-development',
    name: { fa: 'کارگاه و گزارش روزانه', en: 'Site & Daily Reports', fr: 'Chantier et rapports journaliers' },
    claim: { fa: 'گزارش روزانه‌ای که یک بار ثبت می‌شود و همه‌جا به کار می‌آید.', en: 'A daily report entered once and used everywhere.' },
    problems: [
      { fa: 'گزارش کاغذی یا پیام‌رسان، بدون تأیید و بدون پیگیری', en: 'Paper or chat reports with no approval and no traceability' },
      { fa: 'مقادیر انجام‌شده چند بار و جدا ثبت می‌شوند', en: 'Quantities are re-entered several times in different places' },
      { fa: 'حضور نیرو و کارکرد ماشین با گزارش هم‌خوان نیست', en: 'Attendance and equipment hours do not match the report' },
    ],
    capabilities: [
      { fa: 'گزارش روزانه با گردش تأیید', en: 'Daily reports with an approval workflow' },
      { fa: 'کارهای انجام‌شده، مقادیر، اکیپ و ماشین‌آلات', en: 'Work done, quantities, crews and equipment' },
      { fa: 'توقفات و دلایل آن', en: 'Stoppages and their causes' },
      { fa: 'انبار کارگاه و خدمات رفاهی', en: 'Site store and welfare services' },
    ],
    connects: ['project-controls', 'hr', 'equipment', 'contracts'],
    who: { fa: 'سرپرستان کارگاه، مهندسان اجرا و مدیران پروژه', en: 'Site supervisors, site engineers and project managers' },
  },
  {
    slug: 'engineering', group: 'delivery', icon: 'file-text', status: 'in-development',
    name: { fa: 'مهندسی و کنترل مدارک', en: 'Engineering & Document Control', fr: 'Ingénierie et contrôle documentaire' },
    claim: { fa: 'هر مدرک، هر ویرایش و هر نظر کارفرما، قابل ردیابی.', en: 'Every document, revision and client comment, traceable.' },
    problems: [
      { fa: 'ویرایش‌های مدرک گم می‌شوند', en: 'Document revisions get lost' },
      { fa: 'پاسخ RFI و نظرات کارفرما پیگیری نمی‌شود', en: 'RFIs and client comments go unanswered' },
      { fa: 'پیشرفت مهندسی جدا از برنامه است', en: 'Engineering progress is disconnected from the schedule' },
    ],
    capabilities: [
      { fa: 'فهرست مدارک (MDR) و ویرایش‌ها', en: 'Master document register (MDR) and revisions' },
      { fa: 'ترانسمیتال، RFI و CRS', en: 'Transmittals, RFIs and comment resolution sheets' },
      { fa: 'پیشرفت مهندسی برای کنترل پروژه', en: 'Engineering progress for project controls' },
    ],
    connects: ['project-controls', 'correspondence'],
    who: { fa: 'مدیران مهندسی و کنترل مدارک', en: 'Engineering managers and document controllers' },
  },
  {
    slug: 'hse-quality', group: 'delivery', icon: 'shield-check', status: 'in-development',
    name: { fa: 'ایمنی، بهداشت و کیفیت', en: 'HSE & Quality', fr: 'HSE et qualité' },
    claim: { fa: 'ایمنی و کیفیت به‌عنوان بخشی از کار روزانه، نه گزارش آخر ماه.', en: 'Safety and quality as part of daily work, not a month-end report.' },
    problems: [
      { fa: 'رویدادها و عدم‌انطباق‌ها دیر ثبت می‌شوند', en: 'Incidents and non-conformities are logged late' },
      { fa: 'اقدام اصلاحی پیگیری نمی‌شود', en: 'Corrective actions are not followed up' },
    ],
    capabilities: [
      { fa: 'رویداد، بازدید و شاخص‌های ایمنی', en: 'Incidents, inspections and safety indicators' },
      { fa: 'IR، NCR، پانچ‌لیست و ITP', en: 'IRs, NCRs, punch lists and ITPs' },
    ],
    connects: ['site', 'project-controls'],
    who: { fa: 'مسئولان HSE و کنترل کیفیت', en: 'HSE officers and quality teams' },
  },
  {
    slug: 'contracts', group: 'commercial', icon: 'file-invoice', status: 'in-development',
    name: { fa: 'قرارداد و صورت‌وضعیت', en: 'Contracts & Billing', fr: 'Contrats et facturation' },
    claim: { fa: 'از فهرست بها تا صورت‌وضعیت تأییدشده، بدون جدول‌های موازی.', en: 'From bill of quantities to approved statement, without parallel spreadsheets.' },
    problems: [
      { fa: 'صورت‌وضعیت در اکسل و اختلاف با رسیدگی کارفرما', en: 'Statements in spreadsheets and disputes with the client review' },
      { fa: 'مقادیر کارگاه و صورت‌وضعیت هم‌خوان نیستند', en: 'Site quantities and statements do not match' },
    ],
    capabilities: [
      { fa: 'قرارداد، ردیف‌ها و فهرست بها', en: 'Contracts, items and bills of quantities' },
      { fa: 'صورت‌وضعیت، رسیدگی و اختلاف', en: 'Statements, client review and disputes' },
      { fa: 'دستور کار، تحویل و تضامین', en: 'Change orders, handover and guarantees' },
    ],
    connects: ['project-controls', 'site', 'finance'],
    who: { fa: 'مدیران قرارداد و دفتر فنی', en: 'Contract managers and technical office' },
  },
  {
    slug: 'subcontracts', group: 'commercial', icon: 'users-group', status: 'in-development',
    name: { fa: 'پیمانکاران جزء', en: 'Subcontracts', fr: 'Sous-traitance' },
    claim: { fa: 'کارکرد، کسورات و پرداخت پیمانکاران، شفاف و قابل حسابرسی.', en: 'Subcontractor work, deductions and payments, transparent and auditable.' },
    problems: [
      { fa: 'محاسبه‌ی دستی کسورات و سپرده', en: 'Manual deductions and retention calculations' },
      { fa: 'پرداخت دوباره یا جاافتاده', en: 'Duplicate or missed payments' },
    ],
    capabilities: [
      { fa: 'قرارداد، کارکرد و صورت‌وضعیت پیمانکار', en: 'Subcontracts, work measurement and statements' },
      { fa: 'کسورات، پیش‌پرداخت و سپرده', en: 'Deductions, advances and retention' },
    ],
    connects: ['site', 'project-controls', 'finance'],
    who: { fa: 'مدیران پروژه و واحد مالی', en: 'Project managers and finance teams' },
  },
  {
    slug: 'procurement', group: 'commercial', icon: 'shopping-cart', status: 'in-development',
    name: { fa: 'تأمین و خرید', en: 'Procurement', fr: 'Achats' },
    claim: { fa: 'از درخواست خرید تا رسید کالا، با تعهد مالی شفاف.', en: 'From purchase request to goods receipt, with clear commitments.' },
    problems: [
      { fa: 'درخواست‌ها و استعلام‌ها در ایمیل گم می‌شوند', en: 'Requests and quotes get lost in e-mail' },
      { fa: 'تعهدات خرید در مالی دیده نمی‌شود', en: 'Purchase commitments are invisible to finance' },
    ],
    capabilities: [
      { fa: 'درخواست خرید، استعلام و مقایسه‌ی پیشنهاد', en: 'Purchase requests, RFQs and quote comparison' },
      { fa: 'سفارش، رسید کالا و تأمین‌کنندگان', en: 'Purchase orders, goods receipt and suppliers' },
    ],
    connects: ['finance', 'contracts'],
    who: { fa: 'واحد تدارکات و مدیران پروژه', en: 'Procurement teams and project managers' },
  },
  {
    slug: 'finance', group: 'commercial', icon: 'report-money', status: 'in-development',
    name: { fa: 'مالی و حسابداری', en: 'Finance & Accounting', fr: 'Finance et comptabilité' },
    claim: { fa: 'سند حسابداری خودکار از عملیات واقعی پروژه.', en: 'Accounting entries generated from real project operations.' },
    problems: [
      { fa: 'ثبت دوباره‌ی صورت‌وضعیت و پرداخت در حسابداری', en: 'Statements and payments re-entered in accounting' },
      { fa: 'هزینه‌ی واقعی پروژه دیر معلوم می‌شود', en: 'Actual project cost is known too late' },
    ],
    capabilities: [
      { fa: 'دفتر کل، تفصیلی‌ها و سند', en: 'General ledger, detail accounts and vouchers' },
      { fa: 'دریافت و پرداخت، تنخواه و خزانه', en: 'Receipts, payments, petty cash and treasury' },
      { fa: 'تعهدات، تضامین و چندارزی', en: 'Commitments, guarantees and multi-currency' },
    ],
    connects: ['contracts', 'subcontracts', 'procurement', 'hr'],
    who: { fa: 'مدیران مالی و حسابداران', en: 'Finance managers and accountants' },
  },
  {
    slug: 'hr', group: 'organisation', icon: 'id-badge', status: 'in-development',
    name: { fa: 'منابع انسانی و حقوق', en: 'HR & Payroll', fr: 'RH et paie' },
    claim: { fa: 'کارکرد، حقوق و پرونده‌ی کارکنان، متصل به کارگاه.', en: 'Timesheets, payroll and employee records, connected to the site.' },
    problems: [
      { fa: 'کارکرد ماهانه از چند منبع ناهماهنگ', en: 'Monthly timesheets from several inconsistent sources' },
      { fa: 'محاسبه‌ی حقوق در صفحه‌گسترده', en: 'Payroll computed in spreadsheets' },
    ],
    capabilities: [
      { fa: 'پرونده‌ی استخدامی و قرارداد کار', en: 'Employee records and employment contracts' },
      { fa: 'حضور، کارکرد و مرخصی', en: 'Attendance, timesheets and leave' },
      { fa: 'حقوق، وام و فیش', en: 'Payroll, loans and payslips' },
    ],
    connects: ['site', 'finance'],
    who: { fa: 'منابع انسانی و واحد مالی', en: 'HR and finance teams' },
  },
  {
    slug: 'equipment', group: 'organisation', icon: 'truck', status: 'in-development',
    name: { fa: 'ماشین‌آلات و تجهیزات', en: 'Equipment', fr: 'Équipements' },
    claim: { fa: 'کارکرد و هزینه‌ی هر دستگاه در هر پروژه.', en: 'Hours and cost of every machine on every project.' },
    problems: [{ fa: 'کارکرد ماشین‌آلات ثبت دقیق ندارد', en: 'Equipment hours are not recorded accurately' }],
    capabilities: [
      { fa: 'دارایی، تخصیص به پروژه و نرخ داخلی', en: 'Assets, project allocation and internal rates' },
      { fa: 'کارکرد ماشین از گزارش روزانه', en: 'Machine hours from daily reports' },
    ],
    connects: ['site', 'finance'],
    who: { fa: 'مدیران ماشین‌آلات و پروژه', en: 'Equipment and project managers' },
  },
  {
    slug: 'correspondence', group: 'organisation', icon: 'mail', status: 'in-development',
    name: { fa: 'دبیرخانه و مکاتبات', en: 'Correspondence', fr: 'Correspondance' },
    claim: { fa: 'هر نامه و صورتجلسه با شماره، پیوست و اقدام.', en: 'Every letter and minute with numbering, attachments and actions.' },
    problems: [{ fa: 'نامه‌ها و تعهدات صورتجلسه پیگیری نمی‌شوند', en: 'Letters and meeting actions are not tracked' }],
    capabilities: [
      { fa: 'نامه، اندیکاتور و سربرگ', en: 'Letters, register and letterheads' },
      { fa: 'صورتجلسه و پیگیری اقدامات', en: 'Minutes and action tracking' },
    ],
    connects: ['engineering', 'contracts'],
    who: { fa: 'دبیرخانه و مدیران', en: 'Secretariat and managers' },
  },
  {
    slug: 'company-management', group: 'organisation', icon: 'building', status: 'in-development',
    name: { fa: 'مدیریت شرکت', en: 'Company Management', fr: 'Pilotage de l’entreprise' },
    claim: { fa: 'دید کل شرکت: پروژه‌ها، منابع و نتایج در یک نگاه.', en: 'The whole company at a glance: projects, resources and results.' },
    problems: [{ fa: 'گزارش مدیریتی دستی و دیرهنگام', en: 'Manual, late management reporting' }],
    capabilities: [
      { fa: 'داشبوردهای مدیریتی چندپروژه‌ای', en: 'Multi-project management dashboards' },
      { fa: 'اهداف، سیاست‌ها و حاکمیت', en: 'Objectives, policies and governance' },
    ],
    connects: ['project-controls', 'finance', 'hr'],
    who: { fa: 'مدیرعامل و هیئت‌مدیره', en: 'Executives and boards' },
  },
];

export const bySlug = (slug: string) => MODULES.find(m => m.slug === slug)!;
