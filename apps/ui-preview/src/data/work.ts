import type { L } from '@/lib/i18n';
import type { Currency } from '@/lib/format';
import type { PageId } from '@/lib/prefs';
import type { ModuleId, PersonId } from './core';

/* Synthetic "my work" data: approvals, tasks, notifications, activity, insights and alerts. */

export type Tone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

export interface Approval {
  id: string;
  number: string;
  kind: L;
  title: L;
  module: ModuleId;
  projectId: string | null;
  requester: PersonId;
  amount?: number;
  currency?: Currency;
  since: string;
  step: L;
  urgent?: boolean;
  target: PageId;
}

export const APPROVALS: Approval[] = [
  {
    id: 'ap1', number: 'CS-P101-004', kind: { fa: 'صورت‌وضعیت کارفرما', en: 'Client statement' },
    title: { fa: 'صورت‌وضعیت شماره‌ی ۴ برج اداری نمونه', en: 'Client statement no. 4, Sample Office Tower' },
    module: 'contracts', projectId: 'p101', requester: 'leila', amount: 48_620_000_000, currency: 'IRR', since: '2026-11-23T10:12:00',
    step: { fa: 'بررسی مالی', en: 'Finance review' }, urgent: true, target: 'record',
  },
  {
    id: 'ap2', number: 'PV-1405-0231', kind: { fa: 'سند پرداخت', en: 'Payment voucher' },
    title: { fa: 'پرداخت میلگرد آجدار به شرکت فولاد نمونه', en: 'Rebar payment to Sample Steel Co.' },
    module: 'finance', projectId: 'p101', requester: 'neda', amount: 12_480_000_000, currency: 'IRR', since: '2026-11-25T14:40:00',
    step: { fa: 'تأیید مدیر مالی', en: 'Finance manager approval' }, target: 'finance',
  },
  {
    id: 'ap3', number: 'PO-1405-0088', kind: { fa: 'سفارش خرید', en: 'Purchase order' },
    title: { fa: 'سفارش ترانسفورماتور ۶۳ مگاولت‌آمپر', en: '63 MVA transformer order' },
    module: 'procurement', projectId: 'p103', requester: 'parisa', amount: 412_500, currency: 'EUR', since: '2026-11-24T09:05:00',
    step: { fa: 'تأیید مالی (بالاتر از آستانه)', en: 'Finance approval (above threshold)' }, urgent: true, target: 'finance',
  },
  {
    id: 'ap4', number: 'SC-P102-007', kind: { fa: 'صورت‌وضعیت پیمانکار جزء', en: 'Subcontractor statement' },
    title: { fa: 'صورت‌وضعیت ۷ قالب‌بندی نمونه', en: 'Statement 7, Sample Formwork Co.' },
    module: 'subcontracts', projectId: 'p102', requester: 'omid', amount: 6_215_000_000, currency: 'IRR', since: '2026-11-22T16:20:00',
    step: { fa: 'تأیید مالی', en: 'Finance approval' }, target: 'record',
  },
  {
    id: 'ap5', number: 'BA-1405-0012', kind: { fa: 'تغییر حساب بانکی', en: 'Bank account change' },
    title: { fa: 'تغییر شماره‌ی شبای اجاره‌ی ماشین‌آلات نمونه', en: 'IBAN change, Sample Equipment Rental' },
    module: 'finance', projectId: null, requester: 'shirin', since: '2026-11-26T08:10:00',
    step: { fa: 'تأیید دوم (تفکیک وظایف)', en: 'Second approval (SoD)' }, target: 'finance',
  },
  {
    id: 'ap6', number: 'JV-1405-0409', kind: { fa: 'سند حسابداری دستی', en: 'Manual journal voucher' },
    title: { fa: 'ذخیره‌ی بیمه‌ی پیمان آبان', en: 'Contract insurance accrual, Aban' },
    module: 'finance', projectId: null, requester: 'neda', amount: 1_940_000_000, currency: 'IRR', since: '2026-11-25T11:30:00',
    step: { fa: 'ثبت قطعی', en: 'Posting' }, target: 'finance',
  },
];

export interface Task {
  id: string;
  title: L;
  due: string;
  projectId: string | null;
  module: ModuleId;
  done?: boolean;
  priority: 'urgent' | 'high' | 'medium' | 'low';
}

export const TASKS: Task[] = [
  { id: 't1', title: { fa: 'بازبینی پیش‌بینی جریان نقدی دی', en: 'Review Dey cash-flow forecast' }, due: '2026-11-27', projectId: null, module: 'finance', priority: 'high' },
  { id: 't2', title: { fa: 'تطبیق حساب بانک نمونه، آبان', en: 'Reconcile Sample Bank account, Aban' }, due: '2026-11-28', projectId: null, module: 'finance', priority: 'medium' },
  { id: 't3', title: { fa: 'پاسخ به نامه‌ی کارفرما درباره‌ی تعدیل', en: 'Reply to client letter on price adjustment' }, due: '2026-11-26', projectId: 'p101', module: 'correspondence', priority: 'urgent' },
  { id: 't4', title: { fa: 'تمدید ضمانت‌نامه‌ی حسن انجام کار پل ب', en: 'Renew performance bond, Bridge B' }, due: '2026-12-04', projectId: 'p102', module: 'finance', priority: 'high' },
  { id: 't5', title: { fa: 'تأیید بودجه‌ی بازنگری‌شده‌ی پست برق', en: 'Sign off revised budget, Substation' }, due: '2026-12-01', projectId: 'p103', module: 'project-controls', priority: 'medium', done: true },
];

export interface Notice {
  id: string;
  text: L;
  at: string;
  unread?: boolean;
  tone: Tone;
}

export const NOTIFICATIONS: Notice[] = [
  { id: 'n1', text: { fa: 'رضا کریمی صورت‌وضعیت شماره‌ی ۴ را برای شما فرستاد', en: 'Reza Karimi sent client statement no. 4 to you' }, at: '2026-11-26T08:52:00', unread: true, tone: 'info' },
  { id: 'n2', text: { fa: 'ضمانت‌نامه‌ی G-1403-022 تا ۱۲ روز دیگر منقضی می‌شود', en: 'Guarantee G-1403-022 expires in 12 days' }, at: '2026-11-26T07:00:00', unread: true, tone: 'warning' },
  { id: 'n3', text: { fa: 'گزارش روزانه‌ی پست برق نمونه دو روز است ثبت نشده', en: 'Sample Substation daily report missing for 2 days' }, at: '2026-11-25T18:00:00', unread: true, tone: 'warning' },
  { id: 'n4', text: { fa: 'سند JV-1405-0410 ثبت قطعی شد', en: 'Voucher JV-1405-0410 was posted' }, at: '2026-11-25T15:21:00', tone: 'success' },
  { id: 'n5', text: { fa: 'مینا توکلی شما را در «حقوق آبان» نام برد', en: 'Mina Tavakoli mentioned you in "Aban payroll"' }, at: '2026-11-25T11:04:00', tone: 'neutral' },
];

export interface ActivityItem {
  id: string;
  actor: PersonId;
  verb: L;
  object: string;
  objectLabel: L;
  at: string;
  tone: Tone;
}

export const ACTIVITY: ActivityItem[] = [
  { id: 'a1', actor: 'reza', verb: { fa: 'تأیید کرد', en: 'approved' }, object: 'CS-P101-004', objectLabel: { fa: 'صورت‌وضعیت ۴', en: 'Client statement 4' }, at: '2026-11-26T08:50:00', tone: 'success' },
  { id: 'a2', actor: 'hamid', verb: { fa: 'ثبت کرد', en: 'submitted' }, object: 'DR-P101-0905', objectLabel: { fa: 'گزارش روزانه', en: 'Daily report' }, at: '2026-11-26T08:14:00', tone: 'info' },
  { id: 'a3', actor: 'kaveh', verb: { fa: 'گزارش داد', en: 'reported' }, object: 'IN-1405-031', objectLabel: { fa: 'شبه‌حادثه، طبقه‌ی ۱۴', en: 'Near miss, level 14' }, at: '2026-11-25T16:42:00', tone: 'warning' },
  { id: 'a4', actor: 'neda', verb: { fa: 'ثبت قطعی کرد', en: 'posted' }, object: 'JV-1405-0410', objectLabel: { fa: 'سند حسابداری', en: 'Journal voucher' }, at: '2026-11-25T15:21:00', tone: 'success' },
  { id: 'a5', actor: 'parisa', verb: { fa: 'ارسال کرد', en: 'issued' }, object: 'RFQ-1405-0144', objectLabel: { fa: 'استعلام کابل فشار متوسط', en: 'RFQ, MV cable' }, at: '2026-11-25T12:10:00', tone: 'neutral' },
  { id: 'a6', actor: 'omid', verb: { fa: 'برگشت داد', en: 'returned' }, object: 'SC-P102-006', objectLabel: { fa: 'صورت‌وضعیت پیمانکار', en: 'Subcontractor statement' }, at: '2026-11-25T10:03:00', tone: 'danger' },
  { id: 'a7', actor: 'maryam', verb: { fa: 'به‌روز کرد', en: 'updated' }, object: 'BL-P101-03', objectLabel: { fa: 'برنامه‌ی مبنای ۳', en: 'Baseline 3' }, at: '2026-11-24T17:30:00', tone: 'neutral' },
];

export interface Insight {
  id: string;
  tone: Tone;
  text: L;
  action: L;
  target: PageId;
}

export const INSIGHTS: Insight[] = [
  { id: 'i1', tone: 'danger', text: { fa: '۳ فعالیت بحرانی برج اداری بیش از ۵ روز تأخیر گرفته‌اند', en: '3 critical activities on Sample Office Tower slipped more than 5 days' }, action: { fa: 'بررسی', en: 'Review' }, target: 'pc' },
  { id: 'i2', tone: 'warning', text: { fa: 'مطالبات بیش از ۹۰ روز این ماه ۱۸٪ بیشتر شد (سازمان راه نمونه)', en: 'Receivables over 90 days rose 18% this month (Sample Roads Authority)' }, action: { fa: 'مشاهده‌ی مطالبات', en: 'Open receivables' }, target: 'finance' },
  { id: 'i3', tone: 'info', text: { fa: 'صورت‌وضعیت شماره‌ی ۴ سه روز است منتظر تأیید شماست', en: 'Client statement no. 4 has waited 3 days for your approval' }, action: { fa: 'باز کردن', en: 'Open' }, target: 'record' },
];

export interface Alert {
  id: string;
  tone: Tone;
  title: L;
  meta: L;
}

export const ALERTS: Alert[] = [
  { id: 'al1', tone: 'danger', title: { fa: 'هزینه‌ی سازه‌ی فولادی پل ب به ۱۰۴٪ بودجه رسید', en: 'Bridge B steel structure cost at 104% of budget' }, meta: { fa: 'کنترل پروژه · CBS 03', en: 'Project Controls · CBS 03' } },
  { id: 'al2', tone: 'warning', title: { fa: 'ضمانت‌نامه‌ی حسن انجام کار G-1403-022 تا ۱۲ روز دیگر', en: 'Performance bond G-1403-022 expires in 12 days' }, meta: { fa: 'مالی · تضامین', en: 'Finance · Guarantees' } },
  { id: 'al3', tone: 'warning', title: { fa: 'گزارش روزانه‌ی پست برق دو روز ثبت نشده', en: 'Substation daily report missing for 2 days' }, meta: { fa: 'گزارش روزانه', en: 'Site & Daily Reports' } },
  { id: 'al4', tone: 'info', title: { fa: 'تغییر حساب بانکی منتظر تأیید دوم است', en: 'Bank account change awaits second approval' }, meta: { fa: 'مالی · SOD-05', en: 'Finance · SOD-05' } },
];

/* ---------------------------------------------------------------- dashboard numbers */

export const KPI = {
  activeProjects: 5,
  onHold: 1,
  portfolioProgress: 49.7,
  portfolioPlanned: 53.2,
  cashIrr: 312_400_000_000,
  cashEur: 1_842_300,
  cashDelta: -4.2,
  overdue: 193_000_000_000,
  overdueInvoices: 23,
  pendingApprovals: 14,
  myApprovals: APPROVALS.length,
  incidentsMtd: 2,
  ltiFreeDays: 146,
};

/** cash in / out per month, billions of IRR; month anchors are mid-month ISO dates */
export const CASH_FLOW = [
  { m: '2026-06-15', in: 182, out: 171 },
  { m: '2026-07-15', in: 205, out: 214 },
  { m: '2026-08-15', in: 168, out: 189 },
  { m: '2026-09-15', in: 241, out: 207 },
  { m: '2026-10-15', in: 226, out: 233 },
  { m: '2026-11-15', in: 198, out: 176 },
];

export const AGING = [
  { key: 'current', v: 142 },
  { key: 'd30', v: 86 },
  { key: 'd60', v: 54 },
  { key: 'd90', v: 31 },
  { key: 'd90p', v: 22 },
] as const;

/* ---------------------------------------------------------------- daily reports, documents, team (project workspace) */

export interface DailyReport {
  id: string;
  date: string;
  author: PersonId;
  status: 'approved' | 'pending' | 'returned';
  manpower: number;
  equipment: number;
  weather: L;
  note: L;
}

export const DAILY_REPORTS: DailyReport[] = [
  { id: 'DR-P101-0905', date: '2026-11-26', author: 'hamid', status: 'pending', manpower: 214, equipment: 18, weather: { fa: 'صاف، ۹ درجه', en: 'Clear, 9 °C' }, note: { fa: 'بتن‌ریزی دال طبقه‌ی ۱۴، محور C تا F', en: 'Level 14 slab pour, grid C–F' } },
  { id: 'DR-P101-0904', date: '2026-11-25', author: 'hamid', status: 'approved', manpower: 208, equipment: 17, weather: { fa: 'ابری، ۷ درجه', en: 'Cloudy, 7 °C' }, note: { fa: 'آرماتوربندی دال طبقه‌ی ۱۴', en: 'Level 14 slab reinforcement' } },
  { id: 'DR-P101-0903', date: '2026-11-24', author: 'hamid', status: 'approved', manpower: 197, equipment: 16, weather: { fa: 'باد شدید، توقف جرثقیل ۳ ساعت', en: 'High wind, crane stopped 3 h' }, note: { fa: 'نصب قالب ستون‌های طبقه‌ی ۱۵', en: 'Level 15 column formwork' } },
  { id: 'DR-P101-0902', date: '2026-11-23', author: 'hamid', status: 'returned', manpower: 201, equipment: 17, weather: { fa: 'صاف، ۱۰ درجه', en: 'Clear, 10 °C' }, note: { fa: 'مقادیر بتن با برگه‌ی تحویل مغایرت دارد', en: 'Concrete quantities differ from delivery tickets' } },
];

export interface DocItem {
  id: string;
  name: L;
  rev: string;
  status: 'approved' | 'review' | 'issued';
  updated: string;
  size: string;
}

export const PROJECT_DOCS: DocItem[] = [
  { id: 'P101-ST-DWG-1402', name: { fa: 'نقشه‌ی سازه‌ای دال طبقه‌ی ۱۴', en: 'Level 14 slab structural drawing' }, rev: 'C', status: 'approved', updated: '2026-11-20', size: '4.2 MB' },
  { id: 'P101-AR-SPC-0210', name: { fa: 'مشخصات فنی نما', en: 'Facade technical specification' }, rev: 'B', status: 'review', updated: '2026-11-24', size: '1.1 MB' },
  { id: 'P101-ME-MTS-0031', name: { fa: 'روش اجرای کانال‌کشی تأسیسات', en: 'MEP ductwork method statement' }, rev: '0', status: 'issued', updated: '2026-11-25', size: '860 KB' },
  { id: 'P101-QA-ITP-0007', name: { fa: 'طرح بازرسی و آزمون بتن', en: 'Concrete inspection and test plan' }, rev: 'A', status: 'approved', updated: '2026-11-12', size: '540 KB' },
];

export const PROJECT_TEAM: Array<{ id: PersonId; role: L }> = [
  { id: 'reza', role: { fa: 'مدیر پروژه', en: 'Project manager' } },
  { id: 'maryam', role: { fa: 'کنترل پروژه', en: 'Project controls' } },
  { id: 'hamid', role: { fa: 'سرپرست کارگاه', en: 'Site supervisor' } },
  { id: 'leila', role: { fa: 'قرارداد', en: 'Contracts' } },
  { id: 'kaveh', role: { fa: 'ایمنی', en: 'HSE' } },
  { id: 'babak', role: { fa: 'کنترل مدارک', en: 'Document control' } },
];
