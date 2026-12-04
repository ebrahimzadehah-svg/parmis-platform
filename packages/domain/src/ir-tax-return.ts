/* The Iranian performance declaration of legal entities (Article 110 of the Direct Taxes Law), form of the 1404
   performance year, as far as PAX fills it from the books (ADR-077; docs/modules/IR_TAX_RETURN_DESIGN.md). The tables'
   structure follows the form; the mapping of each line to the accounts of the Iranian chart is PAX's default and must
   be confirmed once by the company's tax expert. Every figure is a draft for the accountant to review. */
import type { FormLine, FormTable } from './statutory';

export const IR_RETURN_FORM = 'ir-110-1404';
const sum = (key: string, label: string, prefixes: string[], sign: 1 | -1 = 1): FormLine => ({ key, label, kind: 'sum', prefixes, sign });
const manual = (key: string, label: string, o: Partial<FormLine> = {}): FormLine => ({ key, label, kind: 'manual', ...o });
const ref = (key: string, label: string, to: string): FormLine => ({ key, label, kind: 'ref', ref: to });
const formula = (key: string, label: string, terms: [string, 1 | -1][], total = true): FormLine => ({ key, label, kind: 'formula', formula: terms.map(([k, s]) => ({ key: k, sign: s })), total });
const heading = (key: string, label: string): FormLine => ({ key, label, kind: 'heading' });

/* Table 9: sales of the year (net of returns and discounts); the contracting income is detailed in Table 10 */
export const IR_T9: FormTable = {
  key: 't9', title: 'جدول ۹ - اطلاعات فروش (داخلی و خارجی)', covers: ['4110'], measures: ['movement'], lines: [
    sum('domestic', 'فروش داخلی', ['411001'], -1),
    sum('foreign', 'فروش خارجی (صادرات)', ['411002'], -1),
    sum('services', 'فروش خدمات', ['411003', '411011'], -1),
    sum('contracts', 'درآمد پیمانکاری (تفصیل در جدول ۱۰)', ['411010'], -1),
    formula('gross', 'جمع فروش', [['domestic', 1], ['foreign', 1], ['services', 1], ['contracts', 1]]),
    sum('returns', 'کسر می‌شود: برگشت از فروش و تخفیفات', ['411004', '411005', '411006', '411007', '411008', '411009']),
    formula('net', 'خالص فروش سال جاری', [['gross', 1], ['returns', -1]]),
  ],
};

/* Table 12: cost of services (the project cost accounts of the year) */
export const IR_T12: FormTable = {
  key: 't12', title: 'جدول ۱۲ - بهای تمام شده خدمات', covers: ['51'], measures: ['movement'], lines: [
    sum('materials', 'مواد و مصالح مصرفی', ['511102']),
    sum('wages', 'حقوق و دستمزد', ['511101']),
    sum('subcontractors', 'هزینه پیمانکاران دست دوم', ['511103']),
    sum('machinery-rent', 'کرایه ماشین آلات', ['511104']),
    sum('machinery-depreciation', 'استهلاک ماشین آلات', []),
    sum('other', 'سایر هزینه‌ها', ['5111', '5110']),
    formula('period-total', 'جمع کل بهای تمام شده دوره', [['materials', 1], ['wages', 1], ['subcontractors', 1], ['machinery-rent', 1], ['machinery-depreciation', 1], ['other', 1]]),
    manual('wip-opening', 'اضافه می‌شود: بهای تمام شده کار در جریان اول دوره'),
    manual('wip-closing', 'کسر می‌شود: بهای تمام شده کار در جریان پایان دوره'),
    formula('total', 'جمع کل بهای تمام شده پیمانکاری / خدمات', [['period-total', 1], ['wip-opening', 1], ['wip-closing', -1]]),
  ],
};

/* Table 14: profit and loss (the result accounts of the year, the year's closing left out) */
export const IR_T14: FormTable = {
  key: 't14', title: 'جدول ۱۴ - صورت سود و زیان', covers: ['4', '5', '6'], measures: ['movement'], lines: [
    sum('revenue', 'درآمدهای عملیاتی', ['4110'], -1),
    sum('cost', 'کسر می‌شود: بهای تمام شده درآمدهای عملیاتی', ['51']),
    formula('gross', 'سود (زیان) ناخالص', [['revenue', 1], ['cost', -1]]),
    heading('sga', 'هزینه‌های فروش، اداری و عمومی'),
    sum('wages', 'هزینه حقوق، دستمزد و مزایا', ['6110', '6111']),
    sum('marketing', 'هزینه تبلیغات و بازاریابی', ['6114']),
    sum('doubtful', 'هزینه مطالبات مشکوک‌الوصول و سوخت شده', []),
    sum('board', 'هزینه حق حضور در جلسات هیأت مدیره', []),
    sum('audit', 'هزینه حسابرسی و حسابداری', []),
    sum('consulting', 'هزینه مشاوره', []),
    sum('rent', 'هزینه اجاره محل غیر از کارخانه', []),
    sum('other-sga', 'سایر هزینه‌های فروش، اداری و عمومی', ['6112', '6113', '6115']),
    formula('sga-total', 'جمع هزینه‌های فروش، اداری و عمومی', [['wages', 1], ['marketing', 1], ['doubtful', 1], ['board', 1], ['audit', 1], ['consulting', 1], ['rent', 1], ['other-sga', 1]]),
    sum('other-operating-income', 'سایر درآمدهای عملیاتی', ['4112'], -1),
    sum('other-operating-expense', 'سایر هزینه‌های عملیاتی', []),
    formula('operating', 'سود (زیان) عملیاتی', [['gross', 1], ['sga-total', -1], ['other-operating-income', 1], ['other-operating-expense', -1]]),
    sum('asset-sales', 'سود (زیان) ناشی از فروش سایر دارایی‌ها', ['621102'], -1),
    sum('fx', 'سود (زیان) ناشی از تسعیر دارایی‌ها و بدهی‌های ارزی غیرمرتبط با عملیات اصلی', ['621101'], -1),
    sum('deposit-interest', 'سود سپرده‌های سرمایه‌گذاری', ['621108'], -1),
    sum('other-non-operating', 'سایر درآمدها و هزینه‌های غیرعملیاتی', ['6211'], -1),
    formula('non-operating', 'خالص سایر درآمدها و هزینه‌های غیرعملیاتی', [['asset-sales', 1], ['fx', 1], ['deposit-interest', 1], ['other-non-operating', 1]]),
    sum('finance-cost', 'هزینه‌های مالی', ['6210']),
    formula('pre-tax', 'سود (زیان) ویژه', [['operating', 1], ['non-operating', 1], ['finance-cost', -1]]),
    manual('tax', 'هزینه مالیات'),
    formula('after-tax', 'سود (زیان) بعد از کسر مالیات', [['pre-tax', 1], ['tax', -1]]),
  ],
};

/* Table 16: balance sheet, at the start and the end of the year (the year's result in the retained earnings) */
export const IR_T16: FormTable = {
  key: 't16', title: 'جدول ۱۶ - ترازنامه (صورت وضعیت مالی)', covers: ['1', '2', '3', '4', '5', '6'], measures: ['opening', 'closing'], lines: [
    heading('assets', 'دارایی‌ها'),
    sum('ppe', 'دارایی‌های ثابت مشهود (ارزش دفتری)', ['1210', '1211']),
    sum('intangibles', 'دارایی‌های نامشهود', ['1212']),
    sum('lt-receivables', 'دریافتنی‌های بلندمدت', ['1213']),
    sum('other-assets', 'سایر دارایی‌ها', ['1214']),
    formula('non-current-assets', 'جمع دارایی‌های غیرجاری', [['ppe', 1], ['intangibles', 1], ['lt-receivables', 1], ['other-assets', 1]]),
    sum('prepayments', 'پیش‌پرداخت‌ها', ['1115']),
    sum('inventory', 'موجودی مواد و کالا', ['1114']),
    sum('receivables', 'دریافتنی‌های تجاری و سایر دریافتنی‌ها', ['1112', '1113']),
    sum('st-investments', 'سرمایه‌گذاری‌های کوتاه‌مدت', ['1111']),
    sum('cash', 'موجودی نقد', ['1110']),
    formula('current-assets', 'جمع دارایی‌های جاری', [['prepayments', 1], ['inventory', 1], ['receivables', 1], ['st-investments', 1], ['cash', 1]]),
    formula('total-assets', 'جمع دارایی‌ها', [['non-current-assets', 1], ['current-assets', 1]]),
    heading('equity', 'حقوق مالکانه'),
    sum('capital', 'سرمایه', ['3110'], -1),
    sum('legal-reserve', 'اندوخته قانونی', ['3111'], -1),
    sum('other-reserves', 'سایر اندوخته‌ها', ['3112'], -1),
    sum('retained', 'سود (زیان) انباشته', ['3113', '3114', '3115', '4', '5', '6'], -1),
    formula('total-equity', 'جمع حقوق مالکانه', [['capital', 1], ['legal-reserve', 1], ['other-reserves', 1], ['retained', 1]]),
    heading('liabilities', 'بدهی‌ها'),
    sum('lt-payables', 'پرداختنی‌های بلندمدت', ['2210'], -1),
    sum('lt-loans', 'تسهیلات مالی بلندمدت', ['2211'], -1),
    sum('eos', 'ذخیره مزایای پایان خدمت کارکنان', ['2212'], -1),
    formula('non-current-liabilities', 'جمع بدهی‌های غیرجاری', [['lt-payables', 1], ['lt-loans', 1], ['eos', 1]]),
    sum('payables', 'پرداختنی‌های تجاری و سایر پرداختنی‌ها', ['2110', '2111'], -1),
    sum('tax-payable', 'مالیات پرداختنی', ['2113'], -1),
    sum('provisions', 'ذخایر', ['2114'], -1),
    sum('advances', 'پیش‌دریافت‌ها', ['2112'], -1),
    formula('current-liabilities', 'جمع بدهی‌های جاری', [['payables', 1], ['tax-payable', 1], ['provisions', 1], ['advances', 1]]),
    formula('total-liabilities', 'جمع بدهی‌ها', [['non-current-liabilities', 1], ['current-liabilities', 1]]),
    formula('total-equity-liabilities', 'جمع حقوق مالکانه و بدهی‌ها', [['total-equity', 1], ['total-liabilities', 1]]),
  ],
};

/* Table 15: the movement of the retained earnings (the year's result from Table 14, the rest by the accountant) */
export const IR_T15: FormTable = {
  key: 't15', title: 'جدول ۱۵ - گردش حساب سود و زیان', measures: ['movement'], lines: [
    ref('after-tax', 'سود (زیان) بعد از کسر مالیات', 't14.after-tax'),
    { key: 'opening', label: 'سود (زیان) انباشته ابتدای سال', kind: 'sum', prefixes: ['3113', '3114', '3115'], sign: -1, from: 'opening' },
    manual('corrections', 'اصلاح اشتباهات'),
    manual('policy-changes', 'تغییر در رویه‌های حسابداری'),
    formula('adjusted-opening', 'سود (زیان) انباشته ابتدای سال تعدیل شده', [['opening', 1], ['corrections', 1], ['policy-changes', 1]]),
    manual('from-reserves', 'انتقال از اندوخته‌ها'),
    formula('distributable', 'سود قابل تخصیص', [['after-tax', 1], ['adjusted-opening', 1], ['from-reserves', 1]]),
    manual('dividends', 'سود سهام مصوب'),
    manual('legal-reserve', 'اندوخته قانونی'),
    manual('capital-increase', 'افزایش سرمایه'),
    manual('other-reserves', 'سایر اندوخته‌ها'),
    formula('closing', 'سود (زیان) انباشته پایان سال', [['distributable', 1], ['dividends', -1], ['legal-reserve', -1], ['capital-increase', -1], ['other-reserves', -1]]),
  ],
};

/* Part B: the computation of the tax, a draft for the tax expert (Article 105: 25% unless the law sets another rate) */
export const IR_PART_B: FormTable = {
  key: 'b', title: 'بخش ب - محاسبه مالیات (پیش‌نویس)', measures: ['movement'], lines: [
    ref('pre-tax', 'سود/ (زیان) ویژه (نقل از جدول شماره ۱۴)', 't14.pre-tax'),
    manual('prior-adjustments', 'تعدیلات سود/ (زیان) سنواتی'),
    manual('non-deductible', 'اضافه می‌شود: هزینه‌های غیرقابل قبول مالیاتی'),
    manual('depreciation-difference', 'اضافه (کسر) می‌شود: اختلاف استهلاک مالیاتی و دفتری'),
    manual('exempt', 'کسر می‌شود: سود (زیان) درآمدهای معاف / نرخ صفر (نقل از جدول ۱۷)'),
    manual('fixed-rate', 'کسر می‌شود: درآمد مشمول مالیات با نرخ مقطوع'),
    manual('losses', 'کسر می‌شود: زیان‌های قابل کسر'),
    formula('taxable', 'درآمد مشمول مالیات', [['pre-tax', 1], ['prior-adjustments', 1], ['non-deductible', 1], ['depreciation-difference', 1], ['exempt', -1], ['fixed-rate', -1], ['losses', -1]]),
    manual('rate', 'نرخ مالیات (٪، ماده‌ی ۱۰۵ مگر نرخ دیگری مقرر باشد)', { default: '25', unit: 'percent' }),
    { key: 'tax', label: 'مالیات', kind: 'percent', base: 'taxable', rate: 'rate', total: true },
    manual('credits', 'کسر می‌شود: اعتبارات و بخشودگی‌های مالیاتی'),
    manual('prepaid', 'کسر می‌شود: پرداخت‌های علی‌الحساب'),
    formula('payable', 'مالیات قابل پرداخت', [['tax', 1], ['credits', -1], ['prepaid', -1]]),
  ],
};

export const IR_RETURN_TABLES: readonly FormTable[] = [IR_T9, IR_T12, IR_T14, IR_T15, IR_T16, IR_PART_B];
/* the advance account and income side read for Table 10 (contracting gross income per project) */
export const IR_T10_ADVANCES = '2112';
