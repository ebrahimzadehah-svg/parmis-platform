import type { L } from '@/lib/i18n';
import type { Currency } from '@/lib/format';
import { addDays } from '@/lib/format';
import type { PersonId } from './core';

/* 48 synthetic finance documents (vouchers, invoices, payments), generated deterministically. */

export type DocType = 'payment' | 'receipt' | 'journal' | 'sales-invoice' | 'purchase-invoice';
export type DocStatus = 'draft' | 'pending' | 'returned' | 'approved' | 'posted' | 'paid' | 'rejected';

export interface FinanceDoc {
  id: string;
  number: string;
  date: string;
  type: DocType;
  counterparty: L;
  projectId: string | null;
  account: { code: string; name: L };
  amount: number;
  currency: Currency;
  status: DocStatus;
  approver: PersonId;
  createdBy: PersonId;
  due: string;
  description: L;
}

export const DOC_PREFIX: Record<DocType, string> = {
  payment: 'PV', receipt: 'RV', journal: 'JV', 'sales-invoice': 'SI', 'purchase-invoice': 'PI',
};

const PARTIES: Array<{ name: L; kind: 'supplier' | 'client' | 'sub' | 'other'; eur?: boolean }> = [
  { name: { fa: 'شرکت فولاد نمونه', en: 'Sample Steel Co.' }, kind: 'supplier' },
  { name: { fa: 'تأمین سیمان نمونه', en: 'Sample Cement Supply' }, kind: 'supplier' },
  { name: { fa: 'شرکت سازنده‌ی نمونه', en: 'Sample Developer Co.' }, kind: 'client' },
  { name: { fa: 'سازمان راه نمونه', en: 'Sample Roads Authority' }, kind: 'client' },
  { name: { fa: 'شرکت توزیع برق نمونه', en: 'Sample Power Distribution Co.' }, kind: 'client' },
  { name: { fa: 'اجاره‌ی ماشین‌آلات نمونه', en: 'Sample Equipment Rental' }, kind: 'supplier' },
  { name: { fa: 'پیمانکار نمونه‌ی ج', en: 'Sample Subcontractor C' }, kind: 'sub' },
  { name: { fa: 'تأسیسات برقی نمونه', en: 'Sample Electrical Works' }, kind: 'sub' },
  { name: { fa: 'قالب‌بندی نمونه', en: 'Sample Formwork Co.' }, kind: 'sub' },
  { name: { fa: 'مهندسین مشاور نمونه', en: 'Sample Engineering Consultants' }, kind: 'supplier' },
  { name: { fa: 'بیمه‌ی نمونه', en: 'Sample Insurance' }, kind: 'other' },
  { name: { fa: 'تأمین‌کننده‌ی ترانسفورماتور نمونه', en: 'Sample Transformer Supplier' }, kind: 'supplier', eur: true },
  { name: { fa: 'تجهیزات آسانسور نمونه', en: 'Sample Lift Systems' }, kind: 'supplier', eur: true },
];

export const ACCOUNTS: Array<{ code: string; name: L }> = [
  { code: '1110', name: { fa: 'موجودی نقد و بانک', en: 'Cash and bank' } },
  { code: '1310', name: { fa: 'حساب‌های دریافتنی تجاری', en: 'Trade receivables' } },
  { code: '2110', name: { fa: 'حساب‌های پرداختنی تجاری', en: 'Trade payables' } },
  { code: '2140', name: { fa: 'سپرده‌های پرداختنی', en: 'Retention payable' } },
  { code: '4110', name: { fa: 'درآمد پیمان', en: 'Contract revenue' } },
  { code: '5110', name: { fa: 'مواد و مصالح مستقیم', en: 'Direct materials' } },
  { code: '5120', name: { fa: 'هزینه‌ی پیمانکاران جزء', en: 'Subcontract costs' } },
  { code: '5130', name: { fa: 'اجاره‌ی ماشین‌آلات', en: 'Equipment rental' } },
  { code: '6110', name: { fa: 'هزینه‌های اداری', en: 'Administrative expenses' } },
];

const DESCS: Record<DocType, L[]> = {
  payment: [
    { fa: 'پرداخت میلگرد آجدار سفارش ۸۸', en: 'Payment for rebar, PO 88' },
    { fa: 'پرداخت اجاره‌ی جرثقیل برجی آبان', en: 'Tower crane rental, Aban' },
    { fa: 'پرداخت صورت‌وضعیت ۶ پیمانکار جزء', en: 'Subcontractor statement 6 payment' },
  ],
  receipt: [
    { fa: 'دریافت علی‌الحساب صورت‌وضعیت ۳', en: 'On-account receipt, statement 3' },
    { fa: 'دریافت پیش‌پرداخت قرارداد', en: 'Contract advance received' },
  ],
  journal: [
    { fa: 'شناسایی درآمد پیمان مهر', en: 'Contract revenue recognition, Mehr' },
    { fa: 'اصلاح طبقه‌بندی هزینه‌ی مصالح', en: 'Materials cost reclassification' },
    { fa: 'ذخیره‌ی بیمه‌ی پیمان', en: 'Contract insurance accrual' },
  ],
  'sales-invoice': [
    { fa: 'فاکتور فروش صورت‌وضعیت ۴', en: 'Sales invoice, statement 4' },
    { fa: 'فاکتور تعدیل آحاد بها', en: 'Price adjustment invoice' },
  ],
  'purchase-invoice': [
    { fa: 'فاکتور خرید سیمان تیپ ۲', en: 'Purchase invoice, Type II cement' },
    { fa: 'فاکتور خدمات مشاوره‌ی طراحی', en: 'Design consultancy invoice' },
    { fa: 'فاکتور ترانسفورماتور ۶۳ مگاولت‌آمپر', en: '63 MVA transformer invoice' },
  ],
};

const APPROVERS: PersonId[] = ['sara', 'ali', 'reza', 'omid', 'neda'];
const CREATORS: PersonId[] = ['neda', 'shirin', 'farhad', 'leila'];
const PROJECT_IDS: Array<string | null> = ['p101', 'p101', 'p102', 'p103', 'p104', 'p105', null, 'p101', 'p102', null];
const STATUSES: DocStatus[] = ['pending', 'approved', 'posted', 'pending', 'draft', 'paid', 'returned', 'posted', 'approved', 'pending', 'paid', 'rejected'];
const TYPES: DocType[] = ['payment', 'purchase-invoice', 'journal', 'payment', 'receipt', 'sales-invoice', 'purchase-invoice', 'payment', 'journal', 'receipt'];

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function build(): FinanceDoc[] {
  const r = rng(1405);
  const rows: FinanceDoc[] = [];
  const counters: Record<DocType, number> = { payment: 231, receipt: 118, journal: 412, 'sales-invoice': 47, 'purchase-invoice': 305 };
  for (let i = 0; i < 48; i++) {
    const type = TYPES[i % TYPES.length];
    const clientSide = type === 'receipt' || type === 'sales-invoice';
    const pool = PARTIES.filter((p) => (clientSide ? p.kind === 'client' : p.kind !== 'client'));
    const party = pool[Math.floor(r() * pool.length)];
    const currency: Currency = party.eur && type !== 'journal' ? 'EUR' : 'IRR';
    const date = addDays('2026-11-25', -Math.floor(i * 0.9 + r() * 3));
    const magnitude = currency === 'EUR' ? 18_000 + r() * 420_000 : (0.4 + r() * 46) * 1_000_000_000;
    const amount = currency === 'EUR' ? Math.round(magnitude * 100) / 100 : Math.round(magnitude / 1_000_000) * 1_000_000;
    const status = STATUSES[(i * 7 + 3) % STATUSES.length];
    const n = counters[type]--;
    const account =
      type === 'receipt' ? ACCOUNTS[0]
      : type === 'sales-invoice' ? ACCOUNTS[i % 2 ? 1 : 4]
      : type === 'journal' ? ACCOUNTS[[4, 5, 8][i % 3]]
      : party.kind === 'sub' ? ACCOUNTS[6]
      : party.name.en.includes('Rental') ? ACCOUNTS[7]
      : ACCOUNTS[i % 3 ? 2 : 5];
    const descs = DESCS[type];
    rows.push({
      id: `fd-${i}`,
      number: `${DOC_PREFIX[type]}-1405-${String(n).padStart(4, '0')}`,
      date,
      type,
      counterparty: type === 'journal' ? { fa: 'سند داخلی', en: 'Internal' } : party.name,
      projectId: PROJECT_IDS[(i * 3) % PROJECT_IDS.length],
      account,
      amount,
      currency,
      status,
      approver: APPROVERS[(i * 5) % APPROVERS.length],
      createdBy: CREATORS[i % CREATORS.length],
      due: addDays(date, [7, 14, 30, 45][i % 4]),
      description: descs[i % descs.length],
    });
  }
  return rows;
}

export const FINANCE_DOCS: FinanceDoc[] = build();
