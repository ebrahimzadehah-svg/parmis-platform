# Target Architecture Blueprint

- **وضعیت:** سبک معماری (Modular Monolith) **تأییدشده** (ADR-009، ۱۴۰۵/۰۹/۰۵)؛ جزئیات ماژول‌ها پیش‌نویس و در طراحی تفصیلی هر ماژول کامل می‌شود. قراردادهای مشترک: [CONVENTIONS.md](CONVENTIONS.md)
- **مبنا:** Master Prompt بند ۵، ۱۰ تا ۱۷؛ ADR-005 تا ADR-008؛ [TARGET_STRUCTURE](../target/TARGET_STRUCTURE.md)

## ۱. سبک معماری: Modular Monolith

یک برنامه‌ی واحد که داخلش به ماژول‌های **مستقل با مرز سخت** تقسیم شده است. Microservices زودهنگام لازم نیست: یک تیم کوچک، یک پایگاه داده و هاست اشتراکی. ولی مرزها طوری کشیده می‌شوند که هر ماژول بعداً بتواند سرویس جدا شود.

**قواعد مرز ماژول (با ابزار بررسی خودکار در CI):**

1. هر ماژول جدول‌های خودش را دارد و **هیچ ماژولی جدول ماژول دیگر را مستقیم نمی‌خواند یا نمی‌نویسد**.
2. ارتباط فقط از دو راه: (الف) **رابط عمومی** ماژول (فراخوانی هم‌زمان برای خواندن)؛ (ب) **رویداد دامنه** (برای واکنش به تغییر).
3. رویدادها با الگوی **Outbox** در همان تراکنش ذخیره و سپس منتشر می‌شوند؛ مصرف‌کننده‌ها **Idempotent** هستند (D-58، D-76).
4. هر ماژول یک **Manifest** دارد: شناسه، نسخه، Scope، مجوزها، وابستگی‌های اجباری و اختیاری، رویدادهای منتشر و مصرف‌شده، Entitlement (Master Prompt بند ۱۵-۱).
5. منطق محاسباتی خالص در `packages/domain` (بدون پایگاه داده و I/O)، قابل اجرا در سرور و مرورگر، با تست‌های مرجع.

## ۲. لایه‌ها (Master Prompt بند ۵)

```
┌──────────────────────────────────────────────────────────────────────────┐
│ L1  وب‌سایت عمومی (Astro، ایستا)             www / pax-parmis.fr           │
├──────────────────────────────────────────────────────────────────────────┤
│ L3  Platform Owner Console (برنامه‌ی جدا)    admin.                        │
│ L4–L6  برنامه‌ی مشتری (React)                app.  /  demo. (Tenant دمو)   │
│        Company Workspace ← Module Workspaces ← Project Workspace          │
├──────────────────────────────────────────────────────────────────────────┤
│ API (NestJS) — احراز هویت، تعیین Tenant از نشست، Guardهای مجوز و Entitlement │
├──────────────┬─────────────────────────────────┬─────────────────────────┤
│ L2  Platform │ L7  Shared Business Services    │ Business Modules        │
│ Core         │ Workflow & Approval، Numbering،  │ Project Controls، Site،  │
│ Tenant،      │ Documents & Files، Notification، │ Engineering، Procurement،│
│ Subscription،│ Calendar، FX، Import/Export،     │ Contracts & Billing،     │
│ Entitlement، │ Reporting، Search، Audit،        │ Subcontracts، Finance،   │
│ Identity     │ Localization، Feature Flags، Jobs│ HR & Payroll، Equipment، │
│              │ + Company Core                   │ HSE & Quality، …         │
├──────────────┴─────────────────────────────────┴─────────────────────────┤
│ L8  Data & Integration — Scoped Data Access، Outbox و رویدادها، API بیرونی │
├──────────────────────────────────────────────────────────────────────────┤
│ L9  Infrastructure & Security — MariaDB، Redis، فایل، Cron، پشتیبان، پایش    │
└──────────────────────────────────────────────────────────────────────────┘
```

Platform Owner Console برنامه‌ی جداست (نشانی، نشست و نقش‌های جدا) و فقط با رابط‌های مدیریتی پلتفرم کار می‌کند؛ به داده‌ی عملیاتی مشتری فقط با Support Access ثبت‌شده (TENANCY_MODEL بخش ۵).

## ۳. ماژول‌ها و مرزها

### ۳-۱. پلتفرم و هسته (رایگان، الزامی)

| ماژول | مسئولیت | Scope |
|---|---|---|
| `platform` | Tenant، طرح‌ها و بسته‌ها، اشتراک، Entitlement، Feature Flag، Onboarding، صورتحساب دستی اشتراک، Support Access | Platform |
| `identity` | کاربر، ورود، MFA، نشست، بازیابی رمز، دعوت | Platform (کاربر می‌تواند عضو چند Tenant باشد) |
| `company-core` | پروفایل شرکت و Legal Entities، واحدهای سازمانی و مکان‌ها، فهرست پایه‌ی کارکنان، رجیستر پایه‌ی پروژه (ADR-006)، Business Partners پایه، عضویت، نقش‌ها و مجوزها، تنظیمات، امنیت | Company |

### ۳-۲. سرویس‌های مشترک

| سرویس | مسئولیت | از کجای نسخه‌ی قدیمی |
|---|---|---|
| `workflow` | الگو، حل مسیر، اقدام، جانشینی، مهلت و Escalation، Approval Authority | `wf.js`، `fme.js` (WORKFLOW_REGISTER) |
| `forms` | تعریف فرم (۲۹ نوع قدیمی به‌عنوان الگوی آماده)، فرم‌های ماژول‌ها روی همین سرویس | `fm.js` |
| `numbering` | شماره‌گذاری اتمیک با الگوی قابل تنظیم | `dcx1.js`، `p1n.js` |
| `documents` | فایل، نسخه، قالب سند، پیوست | `blob.js`، قالب‌های قرارداد |
| `notification`، `calendar`، `fx`، `import-export`، `reporting`، `search`، `audit`، `localization`، `jobs` | طبق نام | — |

### ۳-۳. ماژول‌های تجاری (قابل فروش مستقل)

| ماژول | Scope | مالک داده‌ی | وابستگی اجباری | وابستگی اختیاری (با رفتار جایگزین) |
|---|---|---|---|---|
| `project-controls` | Project | WBS، فعالیت، روابط، تقویم پروژه، مبنا، پیشرفت فیزیکی، EVM، CBS، تغییرات، ریسک پروژه، تأخیر و لایحه | core | `site` (پیشرفت از گزارش؛ بدون آن: ورود دستی یا Import)، `contracts` (وزن ریالی)، `finance` (هزینه‌ی واقعی) |
| `site` (گزارش روزانه و عملیات کارگاه) | Hybrid | گزارش روزانه، کارهای اجرایی، اکیپ، مقادیر انجام‌شده، توقفات، انبار کارگاه، خدمات رفاهی | core | `project-controls` (نگاشت به فعالیت)، `hr` (حضور)، `equipment` |
| `engineering` (مهندسی و کنترل مدارک) | Project | MDR، ویرایش، ترانسمیتال، RFI، CRS، نظرات کارفرما | core | `project-controls` (پیشرفت مهندسی)، `correspondence` |
| `procurement` | Hybrid | درخواست خرید، استعلام، پیشنهاد، سفارش، رسید، تأمین‌کننده (جزئیات خرید) | core | `finance` (تعهد، فاکتور، پرداخت؛ بدون آن: فقط تا رسید)، `contracts` (حق‌الزحمه‌ی مشاوره‌ی خرید) |
| `contracts` (قرارداد فروش و صورت‌وضعیت کارفرما) | Hybrid | قرارداد، ردیف و فهرست بها، صورت‌وضعیت، رسیدگی و اختلاف، دستور کار، تحویل، برآورد و پیشنهاد قیمت، تضامین (ارجاع) | core | `project-controls` (درصد پیشرفت؛ بدون آن: ورود دستی)، `site` (مقادیر)، `finance` (فاکتور و دریافت) |
| `subcontracts` | Hybrid | قرارداد پیمانکار جزء، کارکرد، صورت‌وضعیت، کسورات، پیش‌پرداخت و سپرده (دفتر قراردادی) | core | `site`، `project-controls`، `finance` |
| `finance` | Hybrid | دفتر کل، سند، حساب‌ها، تفصیلی‌ها، فاکتور فروش و خرید، دریافت و پرداخت، تنخواه، تضامین، تعهدات، خزانه، گزارش مالی | core | همه‌ی ماژول‌ها از طریق رویداد (سند خودکار) |
| `hr` (منابع انسانی و حقوق) | Company (Hybrid در تخصیص) | پرونده‌ی استخدامی، قرارداد کار، حضور و کارکرد، حقوق، وام، مرخصی، فیش | core | `site` (حضور از گزارش)، `finance` (سند حقوق) |
| `equipment` | Hybrid | دارایی، تخصیص، قرارداد داخلی و نرخ، کارکرد ماشین | core | `site`، `finance` |
| `hse-quality` | Hybrid | رویداد، بازدید، شاخص ایمنی، IR، NCR، پانچ‌لیست، ITP | core | `site`، `project-controls` |
| `correspondence` | Hybrid | نامه، اندیکاتور، صورتجلسه و اقدامات، تنظیمات سربرگ و امضا | core | همه (ارجاع) |
| `company-management` | Company | سلسله‌مراتب پیشرفته، حاکمیت، سیاست‌ها، اهداف، داشبوردهای مدیریتی | core | همه (فقط خواندن از Reporting) |

## ۴. Data Ownership Matrix (موجودیت‌های اصلی)

قاعده: هر موجودیت **دقیقاً یک مالک** دارد؛ بقیه فقط با شناسه ارجاع می‌دهند (Master Prompt بند ۱۶، D-27).

| موجودیت | مالک | خوانندگان اصلی | منبع در نسخه‌ی قدیمی |
|---|---|---|---|
| Tenant، Subscription، Entitlement | platform | همه (فقط Entitlement) | — |
| کاربر و عضویت | identity / company-core | همه | `acl.people` |
| واحد سازمانی، مکان | company-core | hr، hse، equipment، finance | دفتر مرکزی، محل خدمت |
| شخص (پایه) | company-core | hr (گسترش)، site، workflow | `stf` (بخش غیرمحرمانه) |
| اطلاعات محرمانه‌ی کارمند | hr | — (فیلد حساس) | `stfp` |
| پروژه (پایه) | company-core | همه | پروژه‌ی قدیمی |
| برنامه و پیشرفت پروژه | project-controls | contracts، reporting | `P.tasks` |
| Business Partner (پایه) | company-core | procurement، contracts، subcontracts، finance | `vnd` و نام‌های آزاد |
| اطلاعات بانکی طرف حساب | finance | — (فیلد حساس با تأیید دوم) | `bnk` |
| گزارش روزانه و مقادیر | site | project-controls، contracts، hr، equipment | `u/*/rep` |
| ردیف قرارداد و فهرست بها | contracts | project-controls، finance | `P.items`، `P.boq` |
| صورت‌وضعیت کارفرما | contracts | finance | `P.stmts` |
| قرارداد و صورت‌وضعیت پیمانکار | subcontracts | finance، site | `P.subs`، `P.sst` |
| سفارش، رسید، فاکتور خرید | procurement (سفارش، رسید)؛ finance (فاکتور) | project-controls (هزینه) | `p2p.js` |
| تعهد | finance | procurement، project-controls | `cmt` |
| سند حسابداری | finance | reporting | `P.acc` (در دفتر مرکزی) |
| کارکرد ماهانه و حقوق | hr | finance | `hrw`، `hrm` |
| درخواست و اقدام گردش کار | workflow | ماژول مالک سند | `u/*/wfs`، `wfa` |
| شماره‌ی سند | numbering | همه | شمارنده‌ها |
| فایل | documents | همه | `blob.js`، `ltri` |
| Audit | audit | company-core، platform | پراکنده |

## ۵. جریان‌های اصلی بین ماژول‌ها (رویدادها)

| رویداد | منتشرکننده | مصرف‌کننده و اثر | جایگزین وقتی مصرف‌کننده نیست |
|---|---|---|---|
| `site.report.approved` | site | project-controls: پیشرفت؛ hr: حضور؛ equipment: کارکرد؛ contracts: مقادیر فهرست بها | پیشرفت، حضور و مقادیر دستی |
| `contracts.statement.approved` | contracts | finance: فاکتور فروش و سند | ثبت دستی در حسابداری بیرونی |
| `subcontracts.statement.approved` | subcontracts | finance: سند تعهدی و درخواست پرداخت | — |
| `procurement.po.approved` | procurement | finance: تعهد | — |
| `procurement.goods.received` | procurement | finance: موجودی یا هزینه‌ی تعهدی (D-81)؛ site: ورود به انبار | — |
| `finance.payment.posted` | finance | procurement، subcontracts، contracts: وضعیت پرداخت | — |
| `hr.payroll.finalized` | hr | finance: سند تعهدی حقوق (D-61) | — |
| `workflow.request.decided` | workflow | ماژول مالک سند: تغییر وضعیت | — |

همه‌ی جریان‌های Integration Matrix (۲۸ ردیف) در طراحی تفصیلی هر ماژول به همین جدول نگاشت می‌شوند.

## ۶. Workspaceها و ناوبری

- **ورود** ← انتخاب Company (اگر عضو چند شرکت) ← **Company Workspace** (همیشه؛ داشبورد شرکت، کارتابل من، ماژول‌های فعال).
- **Module Launcher:** فقط ماژول‌هایی که هم Entitlement شرکت دارند و هم مجوز کاربر.
- **Project Switcher:** فقط وقتی دست‌کم یک پروژه وجود دارد و یک ماژول Project یا Hybrid فعال است (ADR-006). داخل پروژه، Project Workspace با همان ماژول‌ها در زمینه‌ی پروژه.
- **«دید کل شرکت»** یک Scope مجوز است، نه یک مکان (ADR-005).

## ۷. نگاشت ماژول‌های قدیمی

| منوی قدیمی | ماژول هدف |
|---|---|
| داشبورد | company-management (داشبورد شرکت)، project-controls (داشبورد پروژه)، reporting |
| تأییدها و پیگیری | workflow (کارتابل در پوسته‌ی Workspace) |
| برنامه‌ریزی و کنترل پروژه | project-controls |
| اجرا و کارگاه | site |
| مهندسی و کنترل مدارک | engineering |
| تأمین و خرید | procurement |
| پیمان و صورت‌وضعیت، قراردادها و پیمان | contracts، subcontracts |
| مالی | finance |
| منابع انسانی و اداری | hr؛ بخش پایه در company-core |
| کیفیت و HSE | hse-quality |
| دبیرخانه و مکاتبات | correspondence |
| فرم‌ها | forms + workflow (سرویس مشترک) |
| کاربران، دسترسی و گردش کار | company-core، workflow |
| تنظیمات | company-core (شرکت)، تنظیمات هر ماژول در خود ماژول |

قابلیت‌های دفتر مرکزی: طبق [LEGACY_TO_TARGET_HQ_MAPPING](../target/LEGACY_TO_TARGET_HQ_MAPPING.md).

**تفاوت با پیش‌نویس [TARGET_STRUCTURE](../target/TARGET_STRUCTURE.md):** آن سند «ریسک»، «تأخیر و لایحه» و «HSE» و «کیفیت» را ماژول‌های جدا فرض کرده بود. این سند (مبنای فعلی) ریسک پروژه و تأخیر و لایحه را داخل `project-controls` و HSE و کیفیت را یک ماژول `hse-quality` می‌گیرد تا ماژول‌های فروشی کمتر و وابستگی‌ها ساده‌تر باشند. اگر بازار به فروش جداگانه‌ی آن‌ها نیاز داشت، با Entitlement ویژگی (`project-controls:claims`) فروخته می‌شوند، نه ماژول تازه. تعهدات (C-134) مال `finance` است (بخش ۴)، با وجود گروه‌بندی آن زیر خرید در CALCULATION_REGISTER.
