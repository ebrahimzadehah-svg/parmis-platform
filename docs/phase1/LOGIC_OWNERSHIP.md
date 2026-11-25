# مالکیت هدف منطق: محاسبات و اصلاح‌ها

- **وضعیت:** **تأییدشده** با تصمیم‌های ADR-012 (۱۴۰۵/۰۹/۰۵)؛ جزئیات هر ماژول در طراحی تفصیلی همان ماژول کامل می‌شود
- **مبنا:** معیار پذیرش Phase 1 («هر یک از ۱۰۸ محاسبه‌ی Calculation Register و هر ردیف Deviation Register یک مالک هدف دارد»، [PHASE1_PLAN](PHASE1_PLAN.md))؛ [CALCULATION_REGISTER](../../CALCULATION_REGISTER.md)؛ [DEVIATION_REGISTER](../target/DEVIATION_REGISTER.md)؛ [ARCHITECTURE_BLUEPRINT](ARCHITECTURE_BLUEPRINT.md) بخش ۳ و ۴ (ماژول‌ها و Data Ownership Matrix)؛ [CONVENTIONS](CONVENTIONS.md) بخش ۱ (شناسه‌ی ماژول‌ها)؛ `packages/domain/` و `tests/characterization/` در وضعیت Commit `04e1c8a`؛ روش انتقال و ترتیب فازها: [ROADMAP](ROADMAP.md)

## ۱. قواعد این سند

- **مالک هدف** = شناسه‌ی ماژول یا سرویس از CONVENTIONS بخش ۱. منطق خالص همیشه در `packages/domain/src/<area>/` است (Blueprint بخش ۱، قاعده‌ی ۵)؛ ذخیره، رویداد، مجوز و Snapshot در سرویس همان ماژول (`apps/api/src/modules/<module>`).
- **نام‌ها و پیوندها** از خود Registerها گرفته شده‌اند، نه حدس. هر جا Register اطلاعات کافی نداشت، در ستون یا بخش ۵ صریحاً گفته شده.
- **تست مرجع:** `NN_name` = تست هسته که **در Node و در `packages/domain/test/characterization.test.ts` اجرا می‌شود**؛ `browser/NN_name` = تست ثبت‌شده که **فعلاً فقط** در نسخه‌ی آزمایشی قدیمی (مرورگر) اجرا می‌شود و برای پیاده‌سازی جدید هنوز اجراکننده‌ی Node ندارد (ROADMAP بخش ۳، گام ۰).
- **وضعیت انتقال:** `ported-typed` = بازنویسی TypeScript که همان تست مرجع را می‌گذراند؛ `ported-verbatim` = عین کد قدیمی، تولیدشده با `tools/legacy/extract_domain_core.py`، با تست مرجع سبز؛ `pending` = هنوز چیزی منتقل نشده.
- **فاز اعمال اصلاح:** `P3` = Phase 3 (پایه)؛ `6.n` = گام n از Phase 6 طبق ROADMAP بخش ۲-۲ (6.1 project-controls، 6.2 workflow و forms، 6.3 site، 6.4 contracts، 6.5 finance، 6.6 subcontracts، 6.7 procurement، 6.8 hr). هیچ اصلاحی پیش از برابری کامل با تست مرجع اعمال نمی‌شود (ROADMAP بخش ۳).
- **تأیید مالک:** «بله (ADR-008 §5)» = اثر حقوقی، مالیاتی، حذف قابلیت یا تغییر اساسی منطق (Master Prompt بند ۳۱)؛ «بله (دروازه)» = عدد یا رفتاری که کاربر در سند یا گزارش می‌بیند تغییر می‌کند و مالک در دروازه‌ی برابری همان ماژول تأییدش می‌کند؛ «خیر (ADR-008 §4)» = اصلاح محاسبه، اعتبارسنجی، دقت، قابل تنظیم کردن ثابت یا استانداردسازی که با پیش‌فرض‌ها خروجی دیده‌شده را عوض نمی‌کند یا ایراد آشکار است؛ این‌ها بدون پرسش دوباره انجام و فقط در گزارش دروازه فهرست می‌شوند.

## ۲. محاسبات (Calculation Register)

**شمارش:** Register دقیقاً **۱۰۸ ردیف جدول** دارد (C-01 تا C-137، با شکاف‌هایی در شماره‌گذاری: C-16 تا C-19، C-38 تا C-39، C-45 تا C-49، C-54 تا C-59، C-67 تا C-69، C-97 تا C-99، C-109، C-117 تا C-119، C-128 تا C-129). مورد `C-29b` (`cpmImpact`، اثر فرضی) فقط در متن زیر جدول C-20 تا C-29 آمده و ردیف جدول نیست؛ اینجا زیر C-29 حساب شده و در شمارش ۱۰۸ جدا شمرده نمی‌شود.

### C-01 تا C-15: تاریخ، عدد، تقویم کاری

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-01 | شماره‌ی روز (`dn`) | localization | `packages/domain/src/dates` (امروز `src/legacy/dates.js`) | `01_dates_numbers` | ported-verbatim | — |
| C-02 | روز هفته | localization | `packages/domain/src/dates` | `01_dates_numbers` | ported-verbatim | — |
| C-03 | افزودن ماه | localization | `packages/domain/src/dates` | `01_dates_numbers` | ported-verbatim | — |
| C-04 | تبدیل شمسی ↔ میلادی | localization (Localization Pack ایران) | `packages/domain/src/dates` | `01_dates_numbers` | ported-verbatim | D-13 |
| C-05 | کلید ماه (همیشه شمسی) | localization + company-core (تقویم مالی شرکت) | `packages/domain/src/dates` | `01_dates_numbers` | ported-verbatim | D-13 |
| C-06 | قالب عدد | localization | `packages/domain/src/numbers` | `01_dates_numbers` | ported-verbatim | D-12، D-14 |
| C-07 | خواندن عدد (`12/5` = ۱۲٫۵) | localization | `packages/domain/src/numbers` | `01_dates_numbers` | ported-verbatim | D-14 |
| C-08 | درصد | localization | `packages/domain/src/numbers` | `01_dates_numbers` | ported-verbatim | — |
| C-09 | محدودسازی (`clamp`) | localization | `packages/domain/src/numbers` | `01_dates_numbers` | ported-verbatim | — |
| C-10 | حالت‌های تقویم (`all`، `fri`، `thufri`) | calendar | `packages/domain/src/calendar` (امروز `src/cpm.ts`) | `02_work_calendar` | ported-typed | D-04 |
| C-11 | `next` / `prev` | calendar | `packages/domain/src/calendar` | `02_work_calendar` | ported-typed | D-04 |
| C-12 | `shift(dn, n)` | calendar | `packages/domain/src/calendar` | `02_work_calendar` | ported-typed | — |
| C-13 | `calAdd(x, L)` | calendar | `packages/domain/src/calendar` | `02_work_calendar` | ported-typed | — |
| C-14 | `calSub(y, L)` | calendar | `packages/domain/src/calendar` | `02_work_calendar` | ported-typed | — |
| C-15 | `calDiff(a, b)` | calendar | `packages/domain/src/calendar` | `02_work_calendar` | ported-typed | — |

### C-20 تا C-53: زمان‌بندی، وزن، پیشرفت، برنامه‌ی جاری، ارزش کسب‌شده

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-20 | سلسله‌مراتب و کد WBS | project-controls | `packages/domain/src/scheduling` (امروز `src/cpm.ts`: `cpmNet`) | `03_cpm_plan` | ported-typed | — |
| C-21 | مدت (`max(1, d)`) | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed | D-02 |
| C-22 | روابط FS، SS، FF، SF، FSM | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed | D-05 |
| C-23 | عبور روبه‌جلو | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed | — |
| C-24 | نوع مایلستون | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed | — |
| C-25 | قیدها (۹ نوع) | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed | — |
| C-26 | عبور روبه‌عقب و مهلت پروژه (`mfb`) | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed | — |
| C-27 | شناوری کل و آزاد؛ بحرانی و نزدیک به بحرانی | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed (برچسب «نزدیک به بحرانی» با ثابت `CPM_NEAR`، خط‌های 384 و 445، هنوز عین کد در `legacy/progress.js`) | D-03 |
| C-28 | ALAP | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` | ported-typed | — |
| C-29 | حلقه (+ C-29b اثر فرضی `cpmImpact`) | project-controls | `packages/domain/src/scheduling` | `03_cpm_plan` (شامل `A_impact`) | ported-typed (پیام خطای حلقه، خط 389، و `cpmImpact` عین کد در `legacy/progress.js`) | D-01 |
| C-30 | بودجه‌ی هزینه‌ی ردیف قرارداد | project-controls (ردیف قرارداد مالِ contracts، فقط ارجاع) | `packages/domain/src/progress` (امروز `src/legacy/progress.js`) | `04_progress_money` | ported-verbatim | D-10 |
| C-31 | وزن ریالی فعالیت | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | D-06، D-11 |
| C-32 | پیشرفت واقعی برگ | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | — |
| C-33 | تجمیع به سرفصل | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | D-06 |
| C-34 | درصد برنامه‌ای برگ در تاریخ d | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | — |
| C-35 | مبنا (Baseline) | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | — |
| C-36 | وضعیت فعالیت | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | D-03 |
| C-37 | انحراف (`slip`) | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | — |
| C-40 | فعالیت تمام‌شده روی تاریخ واقعی | project-controls | `packages/domain/src/scheduling` | `04_progress_money` | ported-typed (عبور جلو با پیشرفت در `cpm.ts`؛ هماهنگ‌کننده‌ی `cpmNow` عین کد در `legacy/progress.js`) | — |
| C-41 | مدت باقی‌مانده | project-controls | `packages/domain/src/scheduling` | `04_progress_money` | ported-typed (همان) | — |
| C-42 | کار باقی‌مانده پس از تاریخ وضعیت | project-controls | `packages/domain/src/scheduling` | `04_progress_money` | ported-typed (همان) | — |
| C-43 | Retained Logic / Progress Override | project-controls | `packages/domain/src/scheduling` | `04_progress_money` | ported-typed (همان؛ خط 519 در `cpmNow`) | — |
| C-44 | تاریخ ازسرگیری (`res`) | project-controls | `packages/domain/src/scheduling` | `04_progress_money` | ported-typed (همان) | — |
| C-50 | ارزش برنامه‌ای | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | D-10 |
| C-51 | ارزش کسب‌شده | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | D-10 |
| C-52 | پیشرفت ردیف قرارداد (مبنای صورت‌وضعیت مقطوع) | project-controls (مصرف‌کننده: contracts) | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | — |
| C-53 | منحنی S | project-controls | `packages/domain/src/progress` | `04_progress_money` | ported-verbatim | — |

### C-60 تا C-66: پیشرفت فیزیکی طبق روش‌نامه

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-60 | وزن فاز (G، E، P، C) | project-controls | `packages/domain/src/physical-progress` | none yet (Register: Read) | pending | — |
| C-61 | وزن واحد در فاز | project-controls | `packages/domain/src/physical-progress` | none yet | pending | — |
| C-62 | وزن فعالیت در واحد (`dur`، `eq`، `cost`) | project-controls | `packages/domain/src/physical-progress` | none yet | pending | — |
| C-63 | وزن نهایی فعالیت | project-controls | `packages/domain/src/physical-progress` | none yet | pending | — |
| C-64 | روش چهارم `fin` | project-controls | `packages/domain/src/physical-progress` | none yet | pending | — |
| C-65 | پیشرفت برنامه‌ای و واقعی فیزیکی | project-controls | `packages/domain/src/physical-progress` | none yet | pending | D-06 (شمارنده‌ی `loose`؛ Register آن را در سطح بخش به D-06 پیوند داده) |
| C-66 | تاریخچه‌ی واقعی برای منحنی S | project-controls (ورودی از site) | `packages/domain/src/physical-progress` | none yet | pending | D-07 |

### C-70 تا C-79: موتور صورت‌وضعیت کارفرما

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-70 | مبنای پرداخت ردیف (`pct`، `boq`، `cl`، `ins`، `prc`) | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | — |
| C-71 | روش تجمعی | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | D-22 |
| C-72 | ردیف مقطوع | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | D-22 |
| C-73 | ردیف آیتمی | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | — |
| C-74 | اقساط (ماه شمسی) | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | D-13 |
| C-75 | کارکرد و مبنا | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | — |
| C-76 | اضافات و کسورات | contracts (نرخ مالیات از localization) | `packages/domain/src/billing` | `browser/05_statements` | pending | D-20، D-21 |
| C-77 | بازپرداخت پیش‌پرداخت | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | D-23 |
| C-78 | خالص و مانده | contracts | `packages/domain/src/billing` | `browser/05_statements` | pending | — |
| C-79 | عکس فوری صورت‌وضعیت ارسال‌شده | contracts (Snapshot در سرویس ماژول) | `packages/domain/src/billing` + `apps/api/src/modules/contracts` | `browser/05_statements` | pending | D-28، D-29 |

### C-80 تا C-89: حقوق و دستمزد

اصلاح‌های سطح زنجیره که به همه‌ی این ردیف‌ها مربوط‌اند: D-40 (خط لوله‌ی صریح)، D-42 (گرد کردن هر قلم)، D-44 (Fail Closed). قواعد ایران (C-82 تا C-89 طبق Register) در Localization Pack ایران: `packages/domain/src/localization/ir/payroll`.

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-80 | مدل دستمزد (ماهانه، روزانه، ساعتی) | hr | `packages/domain/src/payroll` | `browser/06_payroll_standard` (فقط مدل ماهانه در سناریو) | pending | D-40، D-42، D-44، D-45 |
| C-81 | حقوق پایه بر اساس طرح کاری | hr | `packages/domain/src/payroll` | `browser/06_payroll_standard` (فقط طرح «دفتری» در سناریو) | pending | D-46 |
| C-82 | مزایا (مسکن، خواربار، تأهل، اولاد) | hr + localization (ir) | `packages/domain/src/localization/ir/payroll` | `browser/06_payroll_standard` | pending | — |
| C-83 | فوق‌العاده‌ها | hr + localization (ir) | `packages/domain/src/payroll` (ضرایب در ir) | `browser/06_payroll_standard` | pending | — |
| C-84 | روش «لیست حقوق شرکت» (`xl`) | hr + localization (ir) | `packages/domain/src/localization/ir/payroll` | `browser/06_payroll_standard` (`xl: true`) | pending | D-47 |
| C-85 | بیمه (۷٪ و ۲۳٪ با سقف) | hr + localization (ir) | `packages/domain/src/localization/ir/payroll` | `browser/06_payroll_standard` | pending | — |
| C-86 | مالیات پلکانی ماهانه | hr + localization (ir) | `packages/domain/src/localization/ir/payroll` | `browser/06_payroll_standard` | pending | D-41، D-48 |
| C-87 | کسورات و خالص | hr | `packages/domain/src/payroll` | `browser/06_payroll_standard` | pending | D-43 |
| C-88 | ذخیره‌ی عیدی و سنوات و هزینه‌ی کل | hr + localization (ir) | `packages/domain/src/localization/ir/payroll` | `browser/06_payroll_standard` | pending | D-48 |
| C-89 | پارامترهای قانونی نسخه‌دار | hr (سازوکار) + localization (ir، مقادیر) | `packages/domain/src/payroll` + `localization/ir/payroll` | `browser/06_payroll_standard` (جدول ۱۴۰۵) | pending | D-41 |

### C-90 تا C-96: فهرست بها و رسیدگی کارفرما

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-90 | ضریب قیمت ردیف فهرست بها | contracts | `packages/domain/src/billing/boq` | `browser/07_boq_review` | pending | — (نبود ضرایب و تعدیل: تصمیم محصول، نه اصلاح) |
| C-91 | مقدار گزارش‌شده (از گزارش روزانه) | contracts (ورودی از site) | `packages/domain/src/billing/boq` | `browser/07_boq_review` | pending | D-26 |
| C-92 | مقدار مؤثر | contracts | `packages/domain/src/billing/boq` | `browser/07_boq_review` | pending | — |
| C-93 | ردیف در حالت فهرست بها | contracts | `packages/domain/src/billing/boq` | `browser/07_boq_review` | pending | D-24 |
| C-94 | نسخه‌ی ارسالی و تأییدی | contracts | `packages/domain/src/billing/boq` | `browser/07_boq_review` | pending | D-25 |
| C-95 | دفتر اختلافات | contracts | `packages/domain/src/billing/boq` | `browser/07_boq_review` | pending | D-25 |
| C-96 | اعمال تأیید | contracts | `packages/domain/src/billing/boq` | `browser/07_boq_review` | pending | D-25، D-27 |

### C-100 تا C-108: پیمانکار جزء

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-100 | مقدار تأییدی هر ردیف | subcontracts | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | D-51، D-54 |
| C-101 | حد کارگاه | subcontracts (ورودی از project-controls و site) | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | — |
| C-102 | ترتیب موتور کسورات | subcontracts | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | D-50، D-55 |
| C-103 | استهلاک پیش‌پرداخت | subcontracts | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | — |
| C-104 | نرخ‌ها (از قرارداد؛ پیش‌فرض حسن انجام کار ۵٪) | subcontracts | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | — |
| C-105 | رسیدگی و ثبت تعهدی | subcontracts (سند از finance با رویداد) | `packages/domain/src/subcontracts` + `apps/api/src/modules/subcontracts` | `browser/08_subcontractor` | pending | D-53، D-58 |
| C-106 | تطبیق فاکتور با برگه‌ی رسیدگی | subcontracts | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | — |
| C-107 | ۱۴ شاخص قرارداد | subcontracts (+ reporting) | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | D-52 |
| C-108 | تسویه‌ی نهایی | subcontracts | `packages/domain/src/subcontracts` | `browser/08_subcontractor` | pending | D-53 |

### C-110 تا C-116: حضور و غیاب و کارکرد ماهانه

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-110 | منابع حضور (و نقش ساعت‌زنی) | hr (ورودی از site و forms) | `packages/domain/src/attendance` | `browser/09_timesheet` | pending | D-67 |
| C-111 | ترتیب تعیین وضعیت روز | hr | `packages/domain/src/attendance` | `browser/09_timesheet` | pending | D-46 |
| C-112 | حضور از گزارش روزانه = روز کامل | hr (ورودی از site) | `packages/domain/src/attendance` | `browser/09_timesheet` | pending | D-64 |
| C-113 | چرخه‌ی اقماری | hr | `packages/domain/src/attendance` | `browser/09_timesheet` | pending | — |
| C-114 | جمع ماهانه | hr | `packages/domain/src/attendance` | `browser/09_timesheet` | pending | — |
| C-115 | گردش تأیید کارکرد | hr + workflow | `apps/api/src/modules/hr` روی سرویس workflow | `browser/09_timesheet` (طبق FEATURE_PARITY_MATRIX ردیف F-073؛ README تست‌ها این گردش را برای `09` نام نبرده، بخش ۵) | pending | D-65، D-66، D-68 |
| C-116 | مانده‌ی مرخصی (فقط هنگام نهایی شدن حقوق) | hr | `packages/domain/src/attendance` | none yet (سناریوی `09` حقوق را نهایی نمی‌کند: `fin: false`) | pending | — |

### C-120 تا C-127: حسابداری

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-120 | درختواره‌ی حساب‌ها (سرفصل‌های ایرانی) | finance (قالب در localization، ir) | `packages/domain/src/accounting` + `localization/ir/chart-of-accounts` | `browser/10_accounting` | pending | D-59 |
| C-121 | رویدادهای مالی کاربر (بیش از ۳۰ نوع، `akBuildL`) | finance | `packages/domain/src/accounting` | `browser/10_accounting` | pending | D-61، D-63 |
| C-122 | سندهای سیستمی از ماژول‌های دیگر | finance (منبع: رویداد ماژول مالک) | `packages/domain/src/accounting` (قواعد ثبت) + `apps/api/src/modules/finance` | `browser/10_accounting` | pending | D-56، D-58، D-61، D-62 |
| C-123 | سندهای سیستمی ذخیره نمی‌شوند | finance | جایگزین با دفتر ثبت‌شده در `apps/api/src/modules/finance` | `browser/10_accounting` | pending (رفتار عمداً عوض می‌شود) | D-56، D-57 |
| C-124 | انتخاب حساب با کلمات فارسی | finance | جایگزین با جدول نگاشت کد نوع در `packages/domain/src/accounting` | `browser/10_accounting` | pending (رفتار عمداً عوض می‌شود) | D-27، D-59 |
| C-125 | تراز، دفتر و گزارش‌ها؛ افتتاحیه و اختتامیه مجازی | finance (+ reporting) | `packages/domain/src/accounting` | `browser/10_accounting` | pending | D-56، D-62 |
| C-126 | تبدیل ارز در سند با نرخ امروز | finance + fx | `packages/domain/src/accounting` + سرویس `fx` | `browser/10_accounting` (سند ۳) | pending | D-60 |
| C-127 | واحد مبلغ (ریال / تومان) | finance (ورود) + localization | `packages/domain/src/money` + `localization/ir` | `browser/10_accounting` (کلید `build.unit`) | pending | D-10 |

### C-130 تا C-137: تأمین و خرید تا پرداخت

| C-id | محاسبه | ماژول هدف | محل هدف | تست مرجع | وضعیت | اصلاح‌های مرتبط |
|---|---|---|---|---|---|---|
| C-130 | دو زنجیره‌ی موازی خرید | procurement | `apps/api/src/modules/procurement` (فرایند) | `browser/12_procurement` | pending | D-75 |
| C-131 | قیمت هم‌تراز پیشنهاد | procurement | `packages/domain/src/procurement` | `browser/12_procurement` | pending | — |
| C-132 | امتیاز وزنی | procurement | `packages/domain/src/procurement` | `browser/12_procurement` | pending | — |
| C-133 | انتخاب قسمت‌به‌قسمت | procurement | `packages/domain/src/procurement` | `browser/12_procurement` | pending | — |
| C-134 | تعهد و مانده‌ی تعهد | finance (بخش ۵) | `packages/domain/src/accounting/commitments` | `browser/12_procurement` | pending | D-76 |
| C-135 | تطبیق سه‌طرفه | finance (بخش ۵؛ داده‌ی سفارش و رسید از رابط procurement) | `packages/domain/src/accounting/ap-match` | `browser/12_procurement` | pending | D-79 |
| C-136 | خط‌های پرداخت و دسته‌ی پرداخت | finance (بخش ۵) | `packages/domain/src/accounting/payments` + سرویس واحد ثبت پرداخت | `browser/12_procurement` | pending | D-53، D-76، D-77، D-78 |
| C-137 | پیش‌بینی نقدینگی | finance (بخش ۵) | `packages/domain/src/accounting/cash-forecast` | `browser/12_procurement` | pending | — |

## ۳. اصلاح‌ها (Deviation Register)

**شمارش:** Register دقیقاً **۷۱ ردیف** دارد: D-01 تا D-08، D-10 تا D-15، D-20 تا D-29، D-40 تا D-81 و D-30 تا D-34 (بدون D-09، D-16 تا D-19، D-35 تا D-39). ستون «مالک» ماژولی است که اصلاح را پیاده و تست می‌کند؛ مصرف‌کننده‌ها داخل پرانتز.

| D-id | عنوان کوتاه | مالک هدف | فاز | تأیید مالک |
|---|---|---|---|---|
| D-01 | رد رابطه‌ی حلقه‌ساز به‌جای محاسبه | project-controls | 6.1 | بله (دروازه): رفتار دیده‌شده عوض می‌شود؛ Import حلقه‌دار زمان‌بندی نمی‌شود؛ تست `03/E_cycle` تغییر مورد انتظار دارد |
| D-02 | مدت صفر فقط برای مایلستون | project-controls | 6.1 | بله (دروازه): تبدیل خودکار به مایلستون هنگام Import |
| D-03 | آستانه‌های قابل تنظیم؛ «تمام‌شده» با تاریخ پایان واقعی | project-controls (+ company-core برای تنظیم) | 6.1 | بله (دروازه): قاعده‌ی «تمام‌شده» عوض می‌شود (بقیه با پیش‌فرض بی‌اثر) |
| D-04 | تقویم کاری با روزهای هفته‌ی قابل انتخاب | calendar | P3 | خیر (ADR-008 §4): سه حالت قدیمی همان خروجی را می‌دهند |
| D-05 | FSM به‌عنوان Lag ماهانه؛ تبدیل در خروجی XER | project-controls (import-export) | 6.1 | خیر (ADR-008 §4): بدون اثر در محاسبه |
| D-06 | هشدار پوشش وزن‌دهی | project-controls | 6.1 | خیر (ADR-008 §4): اعداد بدون تغییر؛ کنترل تازه هنگام بستن دوره |
| D-07 | تصویر پیشرفت در هر بستن دوره | project-controls | 6.1 | بله (دروازه): منحنی S واقعی از تصویرها، با برچسب «برآوردی» برای قبل |
| D-08 | ثبت خودکار پیش‌بینی پایان در سرور | project-controls (+ jobs) | 6.1 | خیر (ADR-008 §4) |
| D-10 | نوع Decimal و کد ارز برای هر مبلغ | هسته‌ی مشترک `packages/domain/src/money` (بخش ۵) | P3 (ابزار)؛ هر ماژول در گام خودش | خیر (ADR-008 §4: دقت عددی)؛ اختلاف‌ها در گزارش دروازه‌ی هر ماژول |
| D-11 | تقسیم با بزرگ‌ترین باقی‌مانده | project-controls (روی `money`) | 6.1 | خیر (ADR-008 §4) |
| D-12 | یک سیاست گرد کردن در سطح شرکت | company-core (تنظیم) + `money` | P3 | بله (دروازه): تأیید پیش‌فرض Half-Up برای اسناد مالی |
| D-13 | تقویم مالی قابل انتخاب؛ تقویم شمسی در Localization Pack | localization + company-core (+ contracts برای اقساط C-74) | P3؛ اقساط در 6.4 | خیر (ADR-008 §4): برای شرکت شمسی بدون اثر |
| D-14 | خواندن و نمایش عدد بر پایه‌ی Locale | localization | P3 | خیر (ADR-008 §4) |
| D-15 | سرویس نرخ ارز قابل تعویض | fx | 6.4 | خیر برای منبع دستی؛ **بله** اگر منبع انتخابی هزینه‌دار باشد (بند ۳۱) |
| D-20 | سقف و برنامه‌ی آزادسازی حسن انجام کار | contracts | 6.4 | خیر (ADR-008 §4): پیش‌فرض بدون سقف = رفتار قدیمی |
| D-21 | موتور مالیات جدا از Localization Pack | localization (+ contracts) | 6.4 | بله (ADR-008 §5): اثر مالیاتی؛ برای ایران بدون تغییر |
| D-22 | گرد کردن و ذخیره‌ی مبلغ تجمعی هر ردیف | contracts | 6.4 | بله (دروازه): مبلغ صورت‌وضعیت تا یک واحد پول در هر ردیف عوض می‌شود |
| D-23 | فقط صورت‌وضعیت‌های تأییدشده در گزارش‌های رسمی | contracts | 6.4 | خیر (ADR-008 §4): محاسبه بدون تغییر |
| D-24 | کنترل عبور از مقدار قرارداد (Variation) | contracts | 6.4 | بله (دروازه): کنترل تازه‌ی مسدودکننده |
| D-25 | نرخ تأییدی و اقلام افزوده‌ی تجمعی | contracts | 6.4 | بله (دروازه): مبلغ صورت‌وضعیت‌های بعدی و دفتر اختلافات عوض می‌شود |
| D-26 | دقت مقدار برای هر واحد اندازه‌گیری | contracts (+ site) | 6.4 | خیر (ADR-008 §4) |
| D-27 | یک مسیر تأیید، یک منبع درآمد، نگاشت با کد | contracts (+ finance) | 6.4 و 6.5 | بله (دروازه): نتیجه‌ی حسابداری صورت‌وضعیت عوض می‌شود |
| D-28 | ردیف به‌کاررفته حذف نمی‌شود (Soft Delete) | contracts | 6.4 | خیر (ADR-008 §4) |
| D-29 | ثابت‌سازی صورت‌وضعیت در انتقال وضعیت سرور | contracts (+ workflow) | 6.4 | خیر (ADR-008 §4)؛ «در اجرا تأیید نشده»، تست با گزارش روزانه لازم |
| D-40 | خط لوله‌ی صریح حقوق با همان نتیجه | hr | 6.8 | خیر (ADR-008 §4): تست `06` بدون اثر |
| D-41 | همه‌ی پارامترها تاریخ‌مؤثر | hr + localization (ir) | 6.8 | خیر (ADR-008 §4): فقط محاسبه‌ی دوباره‌ی ماه‌های گذشته عوض می‌شود |
| D-42 | گرد کردن هر قلم حقوقی | hr | 6.8 | بله (دروازه): اعداد فیش و لیست عوض می‌شوند |
| D-43 | برنامه‌ی اقساط وام با اصلاح قسط آخر | hr | 6.8 | بله (دروازه): مبلغ قسط‌ها در فیش |
| D-44 | Fail Closed در نبود داده | hr | 6.8 | خیر (ADR-008 §4) |
| D-45 | قفل نرخ ارز هر دوره‌ی حقوق | hr (+ fx) | 6.8 | بله (دروازه): خالص دستمزد ارزی ماه نهایی‌نشده دیگر تغییر نمی‌کند |
| D-46 | سیاست غیبت و روز نامشخص؛ پیش‌فرض تازه | hr | 6.8 | بله (ADR-008 §5): پیش‌فرض بر پرداخت اثر دارد |
| D-47 | قاعده‌ی تناسب ماه در Localization Pack | hr + localization (ir) | 6.8 | بله (ADR-008 §5): حقوقی؛ نیازمند تأیید کارشناس |
| D-48 | سقف عیدی و مالیات مأموریت توافقی | hr + localization (ir) | 6.8 | بله (ADR-008 §5): نیازمند کارشناس حقوق و دستمزد؛ تا آن زمان رفتار فعلی |
| D-49 | محاسبه‌ی معکوس با ماه مرجع صریح | hr | 6.8 | خیر (ADR-008 §4) |
| D-50 | فقط یک موتور صورت‌وضعیت پیمانکار (`scxEngine`) | subcontracts | 6.6 | بله (ADR-008 §5): خروجی موتور قدیمی‌تر `rsSstCalc` حذف می‌شود |
| D-51 | تجمعی قبلی از مقدار تأییدشده | subcontracts | 6.6 | بله (دروازه): مبلغ قابل پرداخت از صورت‌وضعیت دوم به بعد |
| D-52 | اصلاح سه شاخص (`pct`، مبلغ داشبورد، `paid`) | subcontracts (+ reporting) | 6.6 | خیر (ADR-008 §4): ایراد آشکار |
| D-53 | یک سرویس ثبت پرداخت برای همه‌ی مسیرها | finance (+ subcontracts) | 6.5 | خیر (ADR-008 §4): کنترل داخلی؛ «بخشی در اجرا تأیید نشده» |
| D-54 | اعمال سقف‌ها و چرخه‌ی عمر ذخیره‌شده | subcontracts | 6.6 | بله (دروازه): کنترل تازه، یا حذف فیلد از فرم (حذف = ADR-008 §5) |
| D-55 | مبنای صریح ارزش افزوده | localization (+ subcontracts) | 6.6 | بله (ADR-008 §5): اثر مالیاتی؛ تست `08` خط `d:n1` |
| D-56 | دفتر ثبت‌شده و تغییرناپذیر | finance | 6.5 | بله (ADR-008 §5): تغییر اساسی منطق حسابداری |
| D-57 | قفل دوره روی همه‌ی اسناد | finance | 6.5 | خیر (ADR-008 §4) |
| D-58 | یک بار ثبت پرداخت پیمانکار | finance | 6.5 | خیر (ADR-008 §4): ایراد تأییدشده با تست `10` |
| D-59 | نگاشت حساب با کد نوع | finance | 6.5 | بله (دروازه): جدول نگاشت پیش‌فرض و قالب درختواره |
| D-60 | نرخ تاریخ معامله و تسعیر | finance (+ fx) | 6.5 | بله (ADR-008 §5): نتیجه‌ی حسابداری و اثر مالیاتی احتمالی |
| D-61 | ثبت تعهدی حقوق، تنخواه و خرید | finance (+ hr، procurement) | 6.5 | بله (ADR-008 §5): سیاست حسابداری |
| D-62 | تعادل دقیق همه‌ی اسناد | finance | 6.5 | خیر (ADR-008 §4) |
| D-63 | Audit Trail کامل و طرف حساب با شناسه | finance (+ audit، company-core) | 6.5 | خیر (ADR-008 §4) |
| D-64 | ساعت گزارش‌شده مبنای حضور | hr (+ site) | 6.8 | بله (ADR-008 §5): پیش‌فرض بر پرداخت اثر دارد |
| D-65 | تصویر تغییرناپذیر کارکرد تأییدشده | hr | 6.8 | خیر (ADR-008 §4) |
| D-66 | قفل کارکرد در سرور | hr (+ workflow) | 6.8 | خیر (ADR-008 §4) |
| D-67 | جفت‌کردن ورود و خروج بر اساس شیفت | hr | 6.8 | خیر (ADR-008 §4): فقط شیفت شب |
| D-68 | همه‌ی خروجی‌های حقوق از تصویر نهایی | hr | 6.8 | خیر (ADR-008 §4) |
| D-69 | موتور گردش کار و صلاحیت در سرور | workflow | 6.2 | خیر (ADR-008 §4): امنیت |
| D-70 | حذف حالت «فقط مالک»؛ قاعده‌ی چهار چشم | workflow | 6.2 | بله (ADR-008 §5): حذف یک رفتار موجود |
| D-71 | گروه موازی «همه» | workflow | 6.2 | خیر (ADR-008 §4) |
| D-72 | تاریخچه‌ی تغییرناپذیر اقدام‌ها | workflow | 6.2 | خیر (ADR-008 §4) |
| D-73 | مهلت، یادآوری و Escalation | workflow (+ notification، calendar) | 6.2 | خیر (ADR-008 §4): قابلیت تازه، پیش‌فرض خاموش |
| D-74 | شماره‌گذاری اتمیک در سرور | numbering | P3 | خیر (ADR-008 §4) |
| D-75 | یک زنجیره‌ی خرید | procurement | 6.7 | بله (دروازه): فرایند کاربر عوض می‌شود |
| D-76 | یک سرویس پرداخت؛ رد پرداخت بیش از مانده | finance (+ procurement) | 6.5 | خیر (ADR-008 §4): کنترل |
| D-77 | ارزیابی شرط‌های مسیر پرداخت | workflow (+ finance) | 6.2 (موتور)، 6.5 (مسیر پرداخت) | بله (دروازه): بعضی پرداخت‌ها دیگر همه‌ی ۶ مرحله را نمی‌روند |
| D-78 | سقف تأیید گروهی از مبلغ واقعی | finance (+ workflow) | 6.5 | خیر (ADR-008 §4) |
| D-79 | قفل سفارش تأییدشده، مالیات در تطبیق، اسناد برگشتی | procurement (+ finance) | 6.7 | خیر (ADR-008 §4): تلرانس پیش‌فرض صفر = رفتار قدیمی |
| D-80 | تفکیک وظایف؛ تأیید دوم تغییر اطلاعات بانکی | company-core (مدل مجوز) (+ procurement، finance) | P3 (مدل)، 6.5 و 6.7 (اعمال) | خیر (ADR-008 §4): امنیت |
| D-81 | خرید به روش تعهدی | finance (+ procurement) | 6.7 | بله (ADR-008 §5): سیاست حسابداری (همراه D-61) |
| D-30 | کنترل دسترسی در Backend؛ Deny by Default | platform (+ company-core، همه) | P3 | خیر (ADR-008 §4) |
| D-31 | UUID تولیدشده در سرور | platform | P3 | خیر (ADR-008 §4) |
| D-32 | Migration نسخه‌دار به‌جای وصله‌ی داده در کد | platform | P3 | خیر (ADR-008 §4) |
| D-33 | Structured Logging و Error Monitoring | platform | P3 | خیر (ADR-008 §4) |
| D-34 | Escaping خودکار و CSP | platform | P3 | خیر (ADR-008 §4) |

## ۴. جمع‌بندی شمارش‌ها

### ۴-۱. محاسبات بر اساس ماژول

| ماژول | تعداد | شناسه‌ها | ported-typed | ported-verbatim | pending |
|---|---:|---|---:|---:|---:|
| localization | 9 | C-01 تا C-09 | 0 | 9 | 0 |
| calendar | 6 | C-10 تا C-15 | 6 | 0 | 0 |
| project-controls | 34 | C-20 تا C-29، C-30 تا C-37، C-40 تا C-44، C-50 تا C-53، C-60 تا C-66 | 15 | 12 | 7 |
| contracts | 17 | C-70 تا C-79، C-90 تا C-96 | 0 | 0 | 17 |
| hr | 17 | C-80 تا C-89، C-110 تا C-116 | 0 | 0 | 17 |
| subcontracts | 9 | C-100 تا C-108 | 0 | 0 | 9 |
| finance | 12 | C-120 تا C-127، C-134 تا C-137 | 0 | 0 | 12 |
| procurement | 4 | C-130 تا C-133 | 0 | 0 | 4 |
| **جمع** | **108** | | **21** | **21** | **66** |

**پوشش تست مرجع:** ۱۰۰ محاسبه تست مرجع دارند (۴۲ با تست‌های Node `01` تا `04`؛ ۵۸ فقط با تست‌های مرورگری `05` تا `10` و `12`)؛ **۸ محاسبه هنوز تست ندارند:** C-60 تا C-66 و C-116. تست `browser/11_workflow` به هیچ C-id پیوند ندارد (Workflow Register) و مالکش `workflow` است.

### ۴-۲. اصلاح‌ها بر اساس مالک

| مالک | تعداد | شناسه‌ها | نیازمند تأیید مالک |
|---|---:|---|---:|
| project-controls | 8 | D-01، D-02، D-03، D-05، D-06، D-07، D-08، D-11 | 4 |
| calendar | 1 | D-04 | 0 |
| هسته‌ی `money` | 1 | D-10 | 0 |
| company-core | 2 | D-12، D-80 | 1 |
| localization | 4 | D-13، D-14، D-21، D-55 | 2 |
| fx | 1 | D-15 | 0 (مشروط، بخش ۳) |
| contracts | 9 | D-20، D-22 تا D-29 | 4 |
| hr | 15 | D-40 تا D-49، D-64 تا D-68 | 7 |
| subcontracts | 4 | D-50، D-51، D-52، D-54 | 3 |
| finance | 12 | D-53، D-56 تا D-63، D-76، D-78، D-81 | 5 |
| workflow | 6 | D-69 تا D-73، D-77 | 2 |
| numbering | 1 | D-74 | 0 |
| procurement | 2 | D-75، D-79 | 1 |
| platform | 5 | D-30 تا D-34 | 0 |
| **جمع** | **71** | | **29** |

از ۲۹ مورد «بله»: **۱۲ مورد «ADR-008 §5»** (D-21، D-46، D-47، D-48، D-50، D-55، D-56، D-60، D-61، D-64، D-70، D-81) و **۱۷ مورد «دروازه»** (D-01، D-02، D-03، D-07، D-12، D-22، D-24، D-25، D-27، D-42، D-43، D-45، D-51، D-54، D-59، D-75، D-77). D-15 مشروط است (فقط اگر منبع نرخ هزینه‌دار باشد) و در ۲۹ شمرده نشده؛ اگر در D-54 گزینه‌ی «حذف فیلد» انتخاب شود، آن ردیف به ADR-008 §5 می‌رود. ۴۱ مورد دیگر «خیر (ADR-008 §4)» هستند.

**اصلاح‌هایی که به هیچ C-id پیوند ندارند** (چون محاسبه‌ی مرتبطشان در Register ردیف ندارد): D-08 (`fcLog`، Q-06)، D-15، D-30 تا D-34، D-44، D-49 (`brkSolve`)، D-69 تا D-74 (گردش کار و شماره‌گذاری)، D-80.

## ۵. موارد با مالکیت نامشخص و پیشنهاد

| # | مورد | چرا نامشخص است | پیشنهاد |
|---|---|---|---|
| 1 | C-134 تا C-137 (تعهد، تطبیق سه‌طرفه، خط‌های پرداخت، پیش‌بینی نقدینگی) | Calculation Register آن‌ها را زیر «تأمین و خرید» گروه‌بندی کرده؛ ولی Data Ownership Matrix در Blueprint تعهد و فاکتور خرید را مال finance می‌داند و procurement «بدون finance فقط تا رسید» است؛ FEATURE_PARITY_MATRIX زنجیره‌ی پرداخت (F-065) را زیر «مالی» آورده | **finance**؛ procurement فقط رویداد `procurement.po.approved` و `procurement.goods.received` و رابط خواندن سفارش و رسید را می‌دهد. تأیید مالک |
| 2 | محل موتور مالیات (D-21، D-55) | Blueprint و CONVENTIONS ماژول یا سرویس «tax» ندارند | قواعد مالیات بخشی از سرویس **localization** (Localization Pack هر کشور)، منطق در `packages/domain/src/tax`؛ اگر بزرگ شد، سرویس مشترک جدا با ADR تازه |
| 3 | هسته‌ی مشترک `packages/domain/src/money` (D-10، C-127) | CONVENTIONS برای کتابخانه‌ی مشترک شناسه‌ی ماژول ندارد | کتابخانه است نه ماژول؛ مالک فنی همان بسته‌ی `@parmis/domain`؛ سیاست گرد کردن (D-12) در company-core |
| 4 | محل تعریف تقویم‌ها (C-10 تا C-15، D-04) | Blueprint سرویس `calendar` دارد ولی کد امروز در `cpm.ts` است و project-controls تقویم پروژه را مال خود می‌داند | تعریف تقویم‌ها (کتابخانه‌ی شرکت) در **calendar**؛ تخصیص تقویم به پروژه و فعالیت در project-controls؛ کد محاسبه از `cpm.ts` به `packages/domain/src/calendar` جدا می‌شود (بدون تغییر رفتار، همان تست `02`) |
| 5 | C-05 و D-13 (کلید ماه و تقویم مالی) | هم localization (تقویم شمسی) هم company-core (تنظیم شرکت) | منطق در localization؛ انتخاب تقویم مالی در تنظیمات company-core |
| 6 | C-115 (گردش تأیید کارکرد) | منطق وضعیت در `ts2.js` ولی موتور تأیید در workflow؛ پوشش تست: FEATURE_PARITY_MATRIX می‌گوید `09`، README تست‌ها این گردش را برای `09` ذکر نکرده و سناریو فقط وضعیت گزارش‌ها را می‌سازد | hr مالک وضعیت کارکرد، workflow مالک مسیر تأیید؛ پیش از 6.8 پوشش واقعی `09` برای C-115 بررسی و در صورت نیاز سناریوی تازه ثبت شود |
| 7 | D-80 (تفکیک وظایف) | قاعده در company-core (مدل مجوز) ولی اعمال در procurement و finance | مدل در company-core (PERMISSION_MODEL)؛ هر ماژول قاعده‌ی خودش را در Manifest اعلام و تست می‌کند |
| 8 | D-26 (دقت مقدار هر واحد اندازه‌گیری) | جدول واحدهای اندازه‌گیری در Data Ownership Matrix مالک ندارد | Master Data واحدها در company-core (یا localization)؛ تصمیم در DATA_MODEL |
| 9 | محاسبات بدون C-id: EVM کامل (`evm.js`)، CBS (`cbs.js`) که Register «Located» می‌داند؛ پیش‌بینی پایان هفتگی و مهاجرت مبنا (`fcLog`، `cpmMigrate`، Q-06) که عمداً از `legacy/progress.js` حذف شده‌اند | در Register ردیف ندارند، پس در ۱۰۸ نیستند | project-controls؛ پیش از 6.1 شناسه و تست مرجع بگیرند |
| 10 | فیش حقوق (`slHtml` ۱۰ لایه)، روش «روزمزد از خالص توافقی» (`nd`) و محاسبه‌ی معکوس (`brkSolve`) | Register «Read» بدون C-id؛ فقط `ndSolve` در تست `06` | hr؛ پیش از 6.8 شناسه بگیرند؛ D-49 به آن‌ها پیوند می‌خورد |
| 11 | ارز و تبدیل (`cur.js`، `fx2`) جز C-126 | Register «Read، جزئی» بدون C-id | سرویس fx؛ پیش از 6.4 شناسه بگیرند |
| 12 | قابلیت‌های Located بدون محاسبه‌ی ثبت‌شده: DCMA-14 و بستن دوره (F-013)، برآورد و بارگذاری منابع (F-010)، سنجش تأخیر (F-015)، لایحه (F-052)، تنخواه (F-061)، HSE و کیفیت، کنترل مدارک | PHASE0_FINAL_REPORT بخش ۶: «در Phase 6 کامل می‌شود» | مالک طبق Blueprint بخش ۳-۳ (project-controls، contracts، finance، hse-quality، engineering)؛ گام ۴ بند ۲۹ هر ماژول |
| 13 | `parseDate` | Register: «`parseDate` بعداً جایگزین شده و در این تست‌ها نیست»؛ `legacy/dates.js` نسخه‌ی **اولیه** را عین کد دارد، نه نسخه‌ی نهایی | localization (ورود تاریخ در UI، نه `packages/domain`). **نسخه‌ی نهایی پیدا شد:** `baseline/src/07-app.js` خط ۳۰۴۱۷ (`dpfix.js`) نسخه‌ی اولیه را می‌پیچد و دو قالب دستی اضافه می‌کند: هشت رقم پشت سر هم (`13650312`) و سال دورقمی با پنجره‌ی «تا ۲۰ سال بعد از امسال، وگرنه قرن قبل» (`65/3/12` = ۱۳۶۵؛ وابسته به تاریخ امروز و تقویم انتخابی). در هیچ محاسبه و تست مرجعی استفاده نمی‌شود؛ فقط ورود تاریخ در فرم. پیش از استفاده در فرم یا Import: هر دو لایه با تست مرجع (شامل وابستگی به «امروز») منتقل شوند. C-07 (`parseNum`) تحت تأثیر نیست |
| 14 | شاخه‌های پوشش‌نیافته در تست `06` | سناریو فقط مدل ماهانه و طرح «دفتری» را اجرا می‌کند (C-80، C-81)؛ سند تحلیل حقوق خودش موارد پوشش‌نیافته را فهرست کرده | hr؛ پیش از بازنویسی، سناریوهای روزمزد، ساعتی، اقماری و مقطوع به تست مرجع افزوده شوند (ROADMAP بخش ۳، گام ۱-ب) |
