import type { L } from '@/lib/i18n';

/* Synthetic reference data. No real company, person or project. */

export type PersonId =
  | 'sara' | 'reza' | 'maryam' | 'ali' | 'neda' | 'hamid' | 'leila' | 'kaveh' | 'parisa' | 'omid' | 'mina' | 'babak' | 'farhad' | 'shirin';

export interface Person {
  id: PersonId;
  name: L;
  title: L;
  email: string;
}

export const PEOPLE: Record<PersonId, Person> = {
  sara: { id: 'sara', name: { fa: 'سارا احمدی', en: 'Sara Ahmadi' }, title: { fa: 'مدیر مالی', en: 'Finance Manager' }, email: 'sara.ahmadi@sample-a.test' },
  reza: { id: 'reza', name: { fa: 'رضا کریمی', en: 'Reza Karimi' }, title: { fa: 'مدیر پروژه', en: 'Project Manager' }, email: 'reza.karimi@sample-a.test' },
  maryam: { id: 'maryam', name: { fa: 'مریم حسینی', en: 'Maryam Hosseini' }, title: { fa: 'کارشناس کنترل پروژه', en: 'Project Controls Specialist' }, email: 'maryam.hosseini@sample-a.test' },
  ali: { id: 'ali', name: { fa: 'علی رحیمی', en: 'Ali Rahimi' }, title: { fa: 'مدیرعامل', en: 'Managing Director' }, email: 'ali.rahimi@sample-a.test' },
  neda: { id: 'neda', name: { fa: 'ندا مرادی', en: 'Neda Moradi' }, title: { fa: 'حسابدار ارشد', en: 'Senior Accountant' }, email: 'neda.moradi@sample-a.test' },
  hamid: { id: 'hamid', name: { fa: 'حمید صادقی', en: 'Hamid Sadeghi' }, title: { fa: 'سرپرست کارگاه', en: 'Site Supervisor' }, email: 'hamid.sadeghi@sample-a.test' },
  leila: { id: 'leila', name: { fa: 'لیلا جعفری', en: 'Leila Jafari' }, title: { fa: 'کارشناس قرارداد', en: 'Contracts Specialist' }, email: 'leila.jafari@sample-a.test' },
  kaveh: { id: 'kaveh', name: { fa: 'کاوه نوری', en: 'Kaveh Nouri' }, title: { fa: 'مسئول ایمنی کارگاه', en: 'Site HSE Officer' }, email: 'kaveh.nouri@sample-a.test' },
  parisa: { id: 'parisa', name: { fa: 'پریسا عبادی', en: 'Parisa Ebadi' }, title: { fa: 'مدیر تأمین', en: 'Procurement Manager' }, email: 'parisa.ebadi@sample-a.test' },
  omid: { id: 'omid', name: { fa: 'امید فراهانی', en: 'Omid Farahani' }, title: { fa: 'مدیر پروژه', en: 'Project Manager' }, email: 'omid.farahani@sample-a.test' },
  mina: { id: 'mina', name: { fa: 'مینا توکلی', en: 'Mina Tavakoli' }, title: { fa: 'مدیر منابع انسانی', en: 'HR Manager' }, email: 'mina.tavakoli@sample-a.test' },
  babak: { id: 'babak', name: { fa: 'بابک زند', en: 'Babak Zand' }, title: { fa: 'سرپرست کنترل مدارک', en: 'Document Control Lead' }, email: 'babak.zand@sample-a.test' },
  farhad: { id: 'farhad', name: { fa: 'فرهاد نیک‌نام', en: 'Farhad Niknam' }, title: { fa: 'خریدار', en: 'Buyer' }, email: 'farhad.niknam@sample-a.test' },
  shirin: { id: 'shirin', name: { fa: 'شیرین قاسمی', en: 'Shirin Ghasemi' }, title: { fa: 'حسابدار', en: 'Accountant' }, email: 'shirin.ghasemi@sample-a.test' },
};

export const ME: PersonId = 'sara';

export interface Company {
  id: string;
  name: L;
  plan: L;
  entities: L[];
}

export const COMPANIES: Company[] = [
  {
    id: 'co-a',
    name: { fa: 'شرکت نمونه‌ی الف', en: 'Sample Co. A' },
    plan: { fa: 'طرح حرفه‌ای · ۱۰ ماژول', en: 'Professional plan · 10 modules' },
    entities: [
      { fa: 'شرکت نمونه‌ی الف (دفتر مرکزی)', en: 'Sample Co. A (head office)' },
      { fa: 'مهندسی نمونه‌ی الف', en: 'Sample A Engineering' },
    ],
  },
  {
    id: 'co-b',
    name: { fa: 'شرکت نمونه‌ی ب', en: 'Sample Co. B' },
    plan: { fa: 'طرح پایه · ۴ ماژول', en: 'Starter plan · 4 modules' },
    entities: [{ fa: 'شرکت نمونه‌ی ب', en: 'Sample Co. B' }],
  },
];

/* ---------------------------------------------------------------- projects */

export type ProjectHealth = 'on-track' | 'at-risk' | 'delayed' | 'on-hold';

export interface Project {
  id: string;
  code: string;
  name: L;
  short: L;
  client: L;
  manager: PersonId;
  start: string;
  finish: string;
  progress: number;
  planned: number;
  spi: number;
  cpi: number;
  health: ProjectHealth;
  contractValue: number; // IRR
  colour: 'c1' | 'c2' | 'c3' | 'n';
  openApprovals: number;
  location: L;
}

export const PROJECTS: Project[] = [
  {
    id: 'p101', code: 'P-101', name: { fa: 'برج اداری نمونه', en: 'Sample Office Tower' }, short: { fa: 'برج اداری', en: 'Office Tower' },
    client: { fa: 'شرکت سازنده‌ی نمونه', en: 'Sample Developer Co.' }, manager: 'reza',
    start: '2025-03-01', finish: '2027-09-30', progress: 62.4, planned: 66.0, spi: 0.95, cpi: 1.02, health: 'at-risk',
    contractValue: 1_240_000_000_000, colour: 'c1', openApprovals: 7, location: { fa: 'تهران', en: 'Tehran' },
  },
  {
    id: 'p102', code: 'P-102', name: { fa: 'پل نمونه‌ی ب', en: 'Sample Bridge B' }, short: { fa: 'پل ب', en: 'Bridge B' },
    client: { fa: 'سازمان راه نمونه', en: 'Sample Roads Authority' }, manager: 'omid',
    start: '2025-06-15', finish: '2027-03-31', progress: 41.8, planned: 47.5, spi: 0.88, cpi: 0.97, health: 'delayed',
    contractValue: 685_000_000_000, colour: 'c2', openApprovals: 4, location: { fa: 'اصفهان', en: 'Isfahan' },
  },
  {
    id: 'p103', code: 'P-103', name: { fa: 'پست برق نمونه', en: 'Sample Substation' }, short: { fa: 'پست برق', en: 'Substation' },
    client: { fa: 'شرکت توزیع برق نمونه', en: 'Sample Power Distribution Co.' }, manager: 'reza',
    start: '2025-09-01', finish: '2026-12-31', progress: 78.3, planned: 76.0, spi: 1.03, cpi: 1.05, health: 'on-track',
    contractValue: 412_000_000_000, colour: 'c3', openApprovals: 2, location: { fa: 'قزوین', en: 'Qazvin' },
  },
  {
    id: 'p104', code: 'P-104', name: { fa: 'بخش بیمارستانی نمونه', en: 'Sample Hospital Wing' }, short: { fa: 'بیمارستان', en: 'Hospital Wing' },
    client: { fa: 'دانشگاه علوم پزشکی نمونه', en: 'Sample Medical University' }, manager: 'omid',
    start: '2026-05-01', finish: '2028-04-30', progress: 12.5, planned: 14.0, spi: 0.91, cpi: 0.99, health: 'at-risk',
    contractValue: 930_000_000_000, colour: 'n', openApprovals: 3, location: { fa: 'شیراز', en: 'Shiraz' },
  },
  {
    id: 'p105', code: 'P-105', name: { fa: 'خط انتقال آب نمونه', en: 'Sample Water Pipeline' }, short: { fa: 'خط آب', en: 'Water Pipeline' },
    client: { fa: 'شرکت آب منطقه‌ای نمونه', en: 'Sample Regional Water Co.' }, manager: 'reza',
    start: '2024-10-01', finish: '2026-12-20', progress: 95.1, planned: 96.0, spi: 0.99, cpi: 1.01, health: 'on-track',
    contractValue: 298_000_000_000, colour: 'n', openApprovals: 1, location: { fa: 'کرمان', en: 'Kerman' },
  },
  {
    id: 'p106', code: 'P-106', name: { fa: 'مجتمع مسکونی نمونه', en: 'Sample Residential Complex' }, short: { fa: 'مجتمع مسکونی', en: 'Residential' },
    client: { fa: 'تعاونی مسکن نمونه', en: 'Sample Housing Cooperative' }, manager: 'omid',
    start: '2026-02-01', finish: '2028-01-31', progress: 8.2, planned: 18.0, spi: 0.46, cpi: 0.94, health: 'on-hold',
    contractValue: 520_000_000_000, colour: 'n', openApprovals: 0, location: { fa: 'تبریز', en: 'Tabriz' },
  },
];

export const projectById = (id: string) => PROJECTS.find((p) => p.id === id) ?? PROJECTS[0];

/* ---------------------------------------------------------------- modules */

export type ModuleId =
  | 'project-controls' | 'site' | 'engineering' | 'hse-quality' | 'contracts' | 'subcontracts'
  | 'procurement' | 'finance' | 'hr' | 'equipment' | 'correspondence' | 'company-management';

export type Entitlement = 'entitled' | 'not-in-plan' | 'coming-soon';
export type ModuleScope = 'project' | 'hybrid' | 'company';

export interface ModuleDef {
  id: ModuleId;
  code: string;
  name: L;
  desc: L;
  scope: ModuleScope;
  status: Entitlement;
  sections: L[];
  /** open items for the badge in navigation */
  open?: number;
}

export const MODULES: ModuleDef[] = [
  {
    id: 'project-controls', code: 'PC', scope: 'project', status: 'entitled', open: 3,
    name: { fa: 'کنترل پروژه', en: 'Project Controls' },
    desc: { fa: 'ساختار شکست کار، برنامه‌ی زمانی، پیشرفت، ارزش کسب‌شده، ساختار هزینه، تغییرات و ریسک', en: 'WBS, schedule, progress, earned value, cost breakdown, changes and risk' },
    sections: [
      { fa: 'برنامه‌ی زمانی', en: 'Schedule' }, { fa: 'نقاط عطف', en: 'Milestones' }, { fa: 'برنامه‌ی پیش رو', en: 'Look-ahead' },
      { fa: 'ارزش کسب‌شده', en: 'Earned value' }, { fa: 'هزینه و پیش‌بینی', en: 'Cost & forecast' }, { fa: 'تغییرات و مبناها', en: 'Changes & baselines' }, { fa: 'ریسک‌ها', en: 'Risks' },
    ],
  },
  {
    id: 'site', code: 'SR', scope: 'hybrid', status: 'entitled', open: 5,
    name: { fa: 'گزارش روزانه و کارگاه', en: 'Site & Daily Reports' },
    desc: { fa: 'گزارش روزانه، کارهای اجرایی، اکیپ‌ها، مقادیر انجام‌شده، توقفات و انبار کارگاه', en: 'Daily reports, work items, crews, quantities, stoppages and site store' },
    sections: [{ fa: 'گزارش‌های روزانه', en: 'Daily reports' }, { fa: 'کارهای اجرایی', en: 'Work items' }, { fa: 'اکیپ‌ها و بهره‌وری', en: 'Crews & productivity' }, { fa: 'مقادیر', en: 'Quantities' }, { fa: 'انبار کارگاه', en: 'Site store' }],
  },
  {
    id: 'engineering', code: 'EN', scope: 'project', status: 'entitled',
    name: { fa: 'مهندسی و کنترل مدارک', en: 'Engineering' },
    desc: { fa: 'فهرست مدارک، ویرایش‌ها، ترانسمیتال، درخواست اطلاعات فنی و برگه‌ی نظرات', en: 'Document register, revisions, transmittals, RFIs and comment sheets' },
    sections: [{ fa: 'فهرست مدارک', en: 'Document register' }, { fa: 'ترانسمیتال‌ها', en: 'Transmittals' }, { fa: 'درخواست‌های اطلاعات فنی', en: 'RFIs' }, { fa: 'برگه‌های نظرات', en: 'Comment sheets' }],
  },
  {
    id: 'hse-quality', code: 'HQ', scope: 'hybrid', status: 'entitled', open: 2,
    name: { fa: 'ایمنی، بهداشت و کیفیت', en: 'HSE & Quality' },
    desc: { fa: 'رویدادها، بازدیدها، شاخص‌های ایمنی، گزارش عدم انطباق، پانچ‌لیست و طرح بازرسی', en: 'Incidents, inspections, safety KPIs, NCRs, punch lists and ITPs' },
    sections: [{ fa: 'رویدادها', en: 'Incidents' }, { fa: 'بازدیدها', en: 'Inspections' }, { fa: 'عدم انطباق‌ها', en: 'NCRs' }, { fa: 'پانچ‌لیست', en: 'Punch list' }],
  },
  {
    id: 'contracts', code: 'CB', scope: 'hybrid', status: 'entitled', open: 2,
    name: { fa: 'قرارداد و صورت‌وضعیت', en: 'Contracts & Billing' },
    desc: { fa: 'قرارداد کارفرما، فهرست بها، صورت‌وضعیت، دستور کار، تحویل و تضامین', en: 'Client contracts, bill of quantities, payment statements, instructions, handover and guarantees' },
    sections: [{ fa: 'قراردادها', en: 'Contracts' }, { fa: 'فهرست بها', en: 'Bill of quantities' }, { fa: 'صورت‌وضعیت‌های کارفرما', en: 'Client statements' }, { fa: 'دستور کارها', en: 'Instructions' }, { fa: 'لایحه‌ها', en: 'Claims' }],
  },
  {
    id: 'subcontracts', code: 'SC', scope: 'hybrid', status: 'entitled', open: 1,
    name: { fa: 'پیمانکاران جزء', en: 'Subcontracts' },
    desc: { fa: 'قرارداد پیمانکار جزء، کارکرد، صورت‌وضعیت، کسورات، پیش‌پرداخت و سپرده', en: 'Subcontracts, work done, statements, deductions, advances and retention' },
    sections: [{ fa: 'قراردادها', en: 'Subcontracts' }, { fa: 'کارکردها', en: 'Work done' }, { fa: 'صورت‌وضعیت‌ها', en: 'Statements' }, { fa: 'کسورات و سپرده', en: 'Deductions & retention' }],
  },
  {
    id: 'procurement', code: 'PR', scope: 'hybrid', status: 'entitled', open: 4,
    name: { fa: 'تأمین و خرید', en: 'Procurement' },
    desc: { fa: 'درخواست خرید، استعلام، پیشنهاد، سفارش، رسید کالا و تأمین‌کنندگان', en: 'Purchase requests, RFQs, quotations, orders, goods receipts and suppliers' },
    sections: [{ fa: 'درخواست‌های خرید', en: 'Purchase requests' }, { fa: 'استعلام‌ها', en: 'RFQs' }, { fa: 'سفارش‌ها', en: 'Purchase orders' }, { fa: 'رسید کالا', en: 'Goods receipts' }, { fa: 'تأمین‌کنندگان', en: 'Suppliers' }],
  },
  {
    id: 'finance', code: 'FA', scope: 'hybrid', status: 'entitled', open: 6,
    name: { fa: 'مالی و حسابداری', en: 'Finance & Accounting' },
    desc: { fa: 'دفتر کل، اسناد، فاکتور، دریافت و پرداخت، تنخواه، تضامین و خزانه', en: 'General ledger, vouchers, invoices, receipts and payments, petty cash, guarantees and treasury' },
    sections: [{ fa: 'اسناد و پرداخت‌ها', en: 'Vouchers & payments' }, { fa: 'فاکتورها', en: 'Invoices' }, { fa: 'دریافت و پرداخت', en: 'Receipts & payments' }, { fa: 'تنخواه', en: 'Petty cash' }, { fa: 'تضامین', en: 'Guarantees' }, { fa: 'خزانه', en: 'Treasury' }, { fa: 'گزارش‌های مالی', en: 'Reports' }],
  },
  {
    id: 'hr', code: 'HR', scope: 'company', status: 'entitled',
    name: { fa: 'منابع انسانی و حقوق', en: 'HR & Payroll' },
    desc: { fa: 'پرونده‌ی کارکنان، حضور و کارکرد، حقوق، مرخصی، وام و فیش', en: 'Employee files, attendance, payroll, leave, loans and payslips' },
    sections: [{ fa: 'کارکنان', en: 'Employees' }, { fa: 'حضور و کارکرد', en: 'Attendance' }, { fa: 'حقوق و دستمزد', en: 'Payroll' }, { fa: 'مرخصی', en: 'Leave' }],
  },
  {
    id: 'equipment', code: 'EQ', scope: 'hybrid', status: 'not-in-plan',
    name: { fa: 'ماشین‌آلات و تجهیزات', en: 'Equipment' },
    desc: { fa: 'دارایی‌ها، تخصیص به پروژه، نرخ داخلی و کارکرد ماشین', en: 'Assets, project allocation, internal rates and machine hours' },
    sections: [{ fa: 'دارایی‌ها', en: 'Assets' }, { fa: 'تخصیص‌ها', en: 'Allocations' }, { fa: 'کارکرد', en: 'Machine hours' }],
  },
  {
    id: 'correspondence', code: 'CO', scope: 'hybrid', status: 'entitled', open: 3,
    name: { fa: 'مکاتبات و دبیرخانه', en: 'Correspondence' },
    desc: { fa: 'نامه‌ها، اندیکاتور، صورتجلسه و اقدامات، سربرگ و امضا', en: 'Letters, register, minutes and actions, letterheads and signatures' },
    sections: [{ fa: 'نامه‌های وارده', en: 'Incoming' }, { fa: 'نامه‌های صادره', en: 'Outgoing' }, { fa: 'صورتجلسه‌ها', en: 'Minutes' }],
  },
  {
    id: 'company-management', code: 'CM', scope: 'company', status: 'coming-soon',
    name: { fa: 'مدیریت شرکت', en: 'Company Management' },
    desc: { fa: 'سلسله‌مراتب پیشرفته، حاکمیت، سیاست‌ها، اهداف و داشبوردهای مدیریتی', en: 'Advanced hierarchy, governance, policies, objectives and management dashboards' },
    sections: [{ fa: 'اهداف', en: 'Objectives' }, { fa: 'سیاست‌ها', en: 'Policies' }],
  },
];

export const moduleById = (id: ModuleId) => MODULES.find((m) => m.id === id)!;

export const DEFAULT_PINNED: ModuleId[] = ['finance', 'project-controls', 'contracts', 'site', 'procurement'];
export const RECENT_MODULES: ModuleId[] = ['finance', 'contracts', 'project-controls', 'hse-quality'];
