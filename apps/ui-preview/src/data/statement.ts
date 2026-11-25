import type { L } from '@/lib/i18n';
import type { PersonId } from './core';

/* Client Statement no. 4 — Sample Office Tower (synthetic). Amounts in IRR. */

export const STATEMENT = {
  number: 'CS-P101-004',
  seq: 4,
  projectId: 'p101',
  contract: 'C-P101-01',
  periodFrom: '2026-09-23',
  periodTo: '2026-10-22',
  submitted: '2026-11-23',
  due: '2026-12-08',
  preparedBy: 'leila' as PersonId,
  client: { fa: 'شرکت سازنده‌ی نمونه', en: 'Sample Developer Co.' } as L,
  grossToDate: 412_850_000_000,
  previous: 356_180_000_000,
  thisPeriod: 56_670_000_000,
  retention: 5_667_000_000,
  advance: 2_383_000_000,
  net: 48_620_000_000,
};

export const STATEMENT_LINES: Array<{ code: string; name: L; contract: number; prev: number; current: number }> = [
  { code: '01', name: { fa: 'عملیات خاکی و گودبرداری', en: 'Earthworks and excavation' }, contract: 64_200_000_000, prev: 64_200_000_000, current: 0 },
  { code: '02', name: { fa: 'بتن و قالب‌بندی', en: 'Concrete and formwork' }, contract: 318_500_000_000, prev: 176_430_000_000, current: 29_840_000_000 },
  { code: '03', name: { fa: 'آرماتور و میلگرد', en: 'Reinforcement' }, contract: 142_000_000_000, prev: 81_250_000_000, current: 14_120_000_000 },
  { code: '04', name: { fa: 'تأسیسات مکانیکی و برقی', en: 'MEP works' }, contract: 296_000_000_000, prev: 21_900_000_000, current: 6_410_000_000 },
  { code: '05', name: { fa: 'نما', en: 'Facade' }, contract: 188_000_000_000, prev: 0, current: 3_150_000_000 },
  { code: '09', name: { fa: 'تعدیل آحاد بها', en: 'Price adjustment' }, contract: 0, prev: 12_400_000_000, current: 3_150_000_000 },
];

export type StepState = 'done' | 'current' | 'upcoming' | 'returned';
export const STATEMENT_STEPS: Array<{ step: L; actor: PersonId; state: StepState; at?: string; decision?: L; comment?: L }> = [
  { step: { fa: 'تهیه و ارسال', en: 'Prepared and submitted' }, actor: 'leila', state: 'done', at: '2026-11-20T09:40:00', decision: { fa: 'ارسال شد', en: 'Submitted' } },
  { step: { fa: 'رسیدگی مدیر پروژه', en: 'Project manager review' }, actor: 'reza', state: 'done', at: '2026-11-23T10:12:00', decision: { fa: 'تأیید با اصلاح', en: 'Approved with change' }, comment: { fa: 'مقدار بتن ردیف ۰۲-۱۴ با صورتجلسه‌ی ۲۱ آبان اصلاح شد.', en: 'Item 02-14 concrete quantity corrected per minutes of 12 Nov.' } },
  { step: { fa: 'بررسی مالی', en: 'Finance review' }, actor: 'sara', state: 'current' },
  { step: { fa: 'تأیید مدیرعامل', en: 'Managing director approval' }, actor: 'ali', state: 'upcoming' },
  { step: { fa: 'ارسال به کارفرما', en: 'Send to client' }, actor: 'leila', state: 'upcoming' },
];

export const STATEMENT_FILES: Array<{ name: string; size: string; kind: 'pdf' | 'xlsx' | 'zip' }> = [
  { name: 'CS-004_measurement-sheets.pdf', size: '3.8 MB', kind: 'pdf' },
  { name: 'CS-004_boq-progress.xlsx', size: '412 KB', kind: 'xlsx' },
  { name: 'site-photos_1405-07.zip', size: '58 MB', kind: 'zip' },
];

export const STATEMENT_COMMENTS: Array<{ by: PersonId; at: string; text: L }> = [
  { by: 'reza', at: '2026-11-23T10:14:00', text: { fa: 'ردیف ۰۲-۱۴ را با صورتجلسه تطبیق دادم. بقیه‌ی مقادیر با گزارش‌های روزانه می‌خواند.', en: 'Matched item 02-14 to the minutes. Other quantities agree with the daily reports.' } },
  { by: 'neda', at: '2026-11-24T13:02:00', text: { fa: 'کسر پیش‌پرداخت طبق بند ۴۶ شرایط عمومی محاسبه شده است.', en: 'Advance recovery is calculated per clause 46 of the general conditions.' } },
];

export const STATEMENT_AUDIT: Array<{ by: PersonId; at: string; text: L }> = [
  { by: 'reza', at: '2026-11-23T10:12:00', text: { fa: 'مقدار ردیف ۰۲-۱۴: از ۴۱۲ به ۳۹۸ مترمکعب', en: 'Item 02-14 quantity: 412 → 398 m³' } },
  { by: 'reza', at: '2026-11-23T10:12:00', text: { fa: 'وضعیت: ارسال‌شده ← در بررسی مالی', en: 'Status: Submitted → In finance review' } },
  { by: 'leila', at: '2026-11-20T09:40:00', text: { fa: 'پیوست اضافه شد: CS-004_measurement-sheets.pdf', en: 'Attachment added: CS-004_measurement-sheets.pdf' } },
  { by: 'leila', at: '2026-11-20T09:31:00', text: { fa: 'رکورد ایجاد شد', en: 'Record created' } },
];

export const STATEMENT_RELATED: Array<{ code: string; label: L; status: 'approved' | 'pending' | 'draft' | 'posted' }> = [
  { code: 'C-P101-01', label: { fa: 'قرارداد اصلی کارفرما', en: 'Main client contract' }, status: 'approved' },
  { code: 'CS-P101-003', label: { fa: 'صورت‌وضعیت شماره‌ی ۳', en: 'Client statement no. 3' }, status: 'posted' },
  { code: 'SI-1405-0047', label: { fa: 'فاکتور فروش (پیش‌نویس)', en: 'Sales invoice (draft)' }, status: 'draft' },
  { code: 'G-1403-022', label: { fa: 'ضمانت‌نامه‌ی حسن انجام کار', en: 'Performance bond' }, status: 'approved' },
];
