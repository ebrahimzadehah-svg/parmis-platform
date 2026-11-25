# ساختار هدف: Tenant، Company Core، ماژول‌ها و Scope

- **تاریخ:** ۱۴۰۵/۰۹/۰۴
- **مسیر:** Target SaaS Architecture
- **وضعیت:** پیش‌نویس برای Phase 1. مبنا: Master Prompt و اصلاحیه‌ی معماری (ADR-005). هیچ‌کدام از این‌ها هنوز پیاده‌سازی نشده است.

## ۱. مفاهیم اصلی و رابطه‌ی آن‌ها

```
SaaS Platform
├── Platform Owner Console          (مالک پلتفرم؛ جدا از داده‌ی عملیاتی مشتری)
└── Tenant  (یک مشتری)
    └── Company Workspace            (همیشه وجود دارد؛ نقطه‌ی ورود پس از Login)
        ├── Company Core             (رایگان و الزامی؛ مستقل از هر ماژول)
        ├── Business Modules         (فقط ماژول‌های فعال طبق Entitlement)
        │   ├── Company Context      (همه‌ی ماژول‌های Company و Hybrid)
        │   └── Project Workspace    (فقط برای ماژول‌های Project و Hybrid؛ اختیاری)
        └── Shared Services          (Workflow، Numbering، Audit، Files، Import، …)
Integration Layer                    (رویدادها و قراردادهای بین ماژول‌ها؛ API)
```

**قاعده‌ی پایه:** «دفتر مرکزی» در این ساختار هیچ جایگاه معماری ندارد. اگر شرکتی بخواهد، دفتر مرکزی یک **واحد سازمانی** (Org Unit) از نوع «دفتر» است، مثل هر شعبه یا سایت دیگر.

## ۲. Company Core در برابر Company Management

### اصل تعیین مرز

> **Company Core** = حداقل چیزی که هر Tenant برای ورود، مدیریت کاربران و کار با **هر یک** از ماژول‌ها لازم دارد. رایگان، الزامی، غیرقابل غیرفعال‌سازی.
>
> **Company Management** = قابلیت‌های **پیشرفته‌ی** مدیریت سازمان که روی همان داده‌های Core کار می‌کند و **جدول یا منبع داده‌ی موازی** نمی‌سازد. اختیاری و قابل فروش.

### Company Core (رایگان، الزامی)

| قابلیت | شامل | نمی‌شود |
|---|---|---|
| Company Profile | نام، نام حقوقی، شناسه‌ها، نشانی، لوگو، تماس؛ **Legal Entities** (یک یا چند) | — |
| Basic Organization Structure | جدول یکتای Org Unit با والد اختیاری (درخت)؛ نوع واحد (دفتر، شعبه، سایت، دپارتمان، …)؛ **Locations / Sites** | نمودار سازمانی پیشرفته، Governance |
| Basic Employee Directory | شخص، واحد، عنوان شغلی پایه، تماس، اتصال به حساب کاربری | حقوق، قرارداد کار، بیمه، پرونده (← HR) |
| Basic Project Registry (ADR-006) | نام، کد، وضعیت، تاریخ‌ها، واحد مسئول | برنامه، پیشرفت، هزینه (← Project Management) |
| Users & Invitations، Membership | دعوت، فعال و غیرفعال، عضویت در چند Tenant | — |
| Roles & Permissions | Role Templates، نقش سفارشی، Scope، Effective Access، دسترسی موقت | — |
| Security Settings | MFA، سیاست رمز، نشست‌ها، Field-Level Security | — |
| Company Settings | زبان، منطقه‌ی زمانی، تقویم، ارز پایه، قالب عدد و تاریخ، Localization Pack فعال | — |
| Module Entitlements، Subscription Information | فقط نمایش و درخواست تغییر (مدیریت اصلی در Owner Console) | — |
| Audit Logs | نمایش سوابق Tenant | — |
| My Tasks / My Approvals / Notifications | پوسته‌ی کارتابل Workflow | طراحی فرایند (← Workflow Admin، بخشی از Core Settings) |
| Business Partners (پایه) | رجیستر یکتای طرف حساب‌ها؛ نقش‌ها (مشتری، تأمین‌کننده، پیمانکار) | جزئیات خرید یا اعتبار مالی (← ماژول‌ها) |

### Company Management Module (اختیاری)

| قابلیت | روی کدام داده‌ی Core کار می‌کند | مرز با ماژول‌های دیگر |
|---|---|---|
| Advanced Organization Management، Business Units، Branches، Offices، Sites، Organizational Hierarchy | همان جدول Org Unit؛ انواع، ویژگی‌ها، نسخه‌های تاریخی ساختار، نمودار | **HR** صاحب «چه کسی در کدام پست است» (Employment)؛ **Finance** صاحب «مرکز هزینه»، که فقط به Org Unit ارجاع می‌دهد |
| Management Dashboards | Reporting Service روی همه‌ی ماژول‌های فعال | داشبورد اختصاصی هر ماژول در خود ماژول می‌ماند |
| Corporate Governance، Corporate Policies | اسناد در Document Management؛ تأیید در Workflow | نسخه‌داری اسناد ← Document Management |
| Strategic Objectives، Corporate Performance Management | KPI ها از Reporting Service | KPI های پروژه ← Project Management |

**قاعده‌ی ضدتکرار:** هر موجودیت دقیقاً یک مالک دارد. Org Unit مال Core است؛ Company Management، HR، Finance، HSE و Equipment فقط به آن **ارجاع** می‌دهند.

### پاسخ به یک ابهام: آیا Core «Employee Directory» با HR تکرار نمی‌شود؟

نه، چون یک موجودیت است با دو لایه: Core رکورد «شخص» و اطلاعات پایه را نگه می‌دارد؛ HR همان رکورد را با داده‌ی استخدامی، حقوق و بیمه **گسترش** می‌دهد (جدول‌های HR با کلید همان شخص). خرید HR داده‌ی Core را تکرار نمی‌کند و حذف HR داده‌ی Core را از بین نمی‌برد.

## ۳. Scope هر ماژول

| ماژول (پیشنهادی) | Scope | بدون پروژه کار می‌کند؟ | توضیح |
|---|---|---|---|
| Company Core | Company | ✔ | الزامی |
| Company Management | Company | ✔ | — |
| Finance | Hybrid | ✔ | دفتر کل به Legal Entity تعلق دارد؛ پروژه یک بُعد اختیاری است |
| Human Resources & Payroll | Company (Hybrid در تخصیص) | ✔ | تخصیص نفر به پروژه یا سایت یک ویژگی است، نه پیش‌نیاز |
| Contract Management | Hybrid | ✔ | قرارداد می‌تواند بدون پروژه باشد |
| Procurement | Hybrid | ✔ | خرید برای واحد سازمانی، انبار یا پروژه |
| Equipment Management | Hybrid | ✔ | تخصیص به سایت، واحد یا پروژه |
| Document Management & Correspondence | Hybrid | ✔ | — |
| HSE | Hybrid | ✔ | سایت‌های عملیاتی و دفاتر هم HSE دارند، نه فقط پروژه |
| Quality (IR، NCR، ITP) | Hybrid | ✔ | — |
| Risk Management | Hybrid | ✔ | ریسک سازمانی و ریسک پروژه |
| Daily Reporting & Site Operations | Hybrid | ✔ (با زمینه‌ی واحد سازمانی) | بر اساس `hqd` قدیمی، گزارش روزانه‌ی واحد غیرپروژه‌ای هم ممکن است |
| Project Planning & Controls (WBS، CPM، EVM، Baseline، P6) | Project | ✘ | تنها ماژول‌هایی که ذاتاً پروژه می‌خواهند |
| Engineering & Document Control (MDR، Transmittal، RFI) | Project | ✘ | — |
| Claims & Delay Analysis | Project | ✘ | — |
| Management Dashboards / Reporting | Company | ✔ | — |

این جدول از نقشه‌ی منوی نسخه‌ی قدیمی و ماتریس نگاشت دفتر مرکزی استخراج شده و در Phase 1 با مرز داده‌ی هر ماژول نهایی می‌شود.

## ۴. جلوگیری از وابستگی به دفتر مرکزی و پروژه

قواعد معماری (در Phase 1 به‌صورت تست خودکار پیاده می‌شوند):

1. **کلید داده:** هر رکورد تجاری `tenant_id` دارد (الزامی). `legal_entity_id`، `org_unit_id` و `project_id` فقط وقتی الزامی‌اند که ماهیت موجودیت آن را بخواهد؛ در ماژول‌های Hybrid، `project_id` **nullable** است.
2. **هیچ مفهوم «office» در کد ماژول‌ها نیست.** زمینه‌ی کار فقط دو نوع است: Company Context و Project Context.
3. **دید سطح شرکت یک Scope است، نه یک مکان.** «دیدن همه‌ی پروژه‌ها» = مجوز با Scope = Company.
4. **مرجع تأیید یک قاعده است، نه یک واحد.** Approval Authority با نقش، مبلغ، واحد سازمانی و نوع سند تعریف می‌شود. «واحد مرکزی تأیید می‌کند» فقط یک Template است.
5. **رجیستر پایه‌ی پروژه در Core (تأییدشده، ADR-006):** ماژول‌های Hybrid می‌توانند بدون خرید Project Management به پروژه برچسب بزنند. Project Management همان رکورد پروژه را با برنامه‌ریزی و کنترل گسترش می‌دهد؛ پروژه‌ی دوم ساخته نمی‌شود.
6. **Manifest هر ماژول** Scope خود را اعلام می‌کند؛ پوسته‌ی Workspace زمینه‌ی پروژه را فقط وقتی نشان می‌دهد که دست‌کم یک ماژول Project یا Hybrid فعال باشد.
7. **تست استقلال (Module Dependency Test):** برای هر ماژول، یک Tenant آزمایشی با **فقط همان ماژول**، **صفر پروژه** و **یک واحد سازمانی** ساخته می‌شود؛ همه‌ی صفحه‌ها و عملیات اصلی باید کار کنند.
8. **داده‌ی سطح شرکت هرگز داخل یک پروژه ذخیره نمی‌شود** (برخلاف `P.acc` و `P.creg` نسخه‌ی قدیمی).

## ۵. حفظ منطق محاسباتی و ارتباطات

1. **نسخه‌ی قدیمی، شامل دفتر مرکزی آزمایشی، فقط برای Legacy Baseline Testing** اجرا می‌شود: ثبت رفتار و خروجی محاسبات با داده‌ی ساختگی.
2. **منطق، مستقل از جای آن در منو** در Business Logic Register و Calculation Register ثبت می‌شود. مثلاً «محاسبه‌ی حقوق» یک قاعده‌ی HR است، هرچند در نسخه‌ی قدیمی فقط در دفتر مرکزی اجرا می‌شد.
3. **تست مشخصه (Golden Master):** خروجی توابع قدیمی با ورودی ساختگی ذخیره و همان ورودی به پیاده‌سازی جدید داده می‌شود. تفاوت فقط با تأیید شما پذیرفته می‌شود.
4. **ارتباطات بین ماژول‌ها** در Integration Matrix حفظ و به رویداد یا API بین ماژول‌ها تبدیل می‌شوند. وقتی ماژول مقابل فعال نیست، رفتار جایگزین (ورود دستی یا Import) تعریف می‌شود (ستون «رفتار بدون پیش‌نیاز» در ماتریس نگاشت).
5. **Feature Parity Matrix** ستون «مالک هدف» می‌گیرد و هر قابلیت فقط با شاهد تست به وضعیت Validated می‌رسد.
