# مدل داده (ERD و Schema اولیه)

- **وضعیت:** **تأییدشده** با تصمیم‌های ADR-012 (۱۴۰۵/۰۹/۰۵)؛ جزئیات هر ماژول در طراحی تفصیلی همان ماژول کامل می‌شود
- **مبنا:** Master Prompt بندهای ۱۶، ۱۸ و ۲۰؛ [CONVENTIONS](CONVENTIONS.md) (الزام‌آور؛ این سند آن را تکرار نمی‌کند)؛ [ARCHITECTURE_BLUEPRINT](ARCHITECTURE_BLUEPRINT.md) بخش ۳ تا ۵؛ [TENANCY_MODEL](TENANCY_MODEL.md)؛ ADR-004، ADR-005، ADR-006، ADR-011؛ ساختار داده‌ی نسخه‌ی قدیمی از [RUNTIME_OBSERVATIONS](../phase0/RUNTIME_OBSERVATIONS.md) بخش ۴، [PHASE0_INITIAL_REPORT](../phase0/PHASE0_INITIAL_REPORT.md) بخش ۹ و بخش «Data model» سندهای [analysis/](../phase0/analysis/)؛ اصلاح‌ها از [DEVIATION_REGISTER](../target/DEVIATION_REGISTER.md)
- **ادغام‌شده از سندهای هم‌سطح:** [PERMISSION_MODEL](PERMISSION_MODEL.md) بخش ۱۱، [WORKFLOW_ENGINE](WORKFLOW_ENGINE.md) بخش ۱۰، [SUBSCRIPTION_MODEL](SUBSCRIPTION_MODEL.md) بخش ۹، [API_STRATEGY](API_STRATEGY.md) بخش ۱۴، [SECURITY_ARCHITECTURE](SECURITY_ARCHITECTURE.md) بخش‌های ۳، ۵، ۸ و ۱۵. ستون‌های کامل جدول‌های آن سندها همان‌جا می‌ماند؛ اینجا فقط کلیدها، روابط و تصمیم‌های هم‌ترازی آمده است.
- **ارجاع به کد قدیمی:** `07:N` = `baseline/src/07-app.js` خط N، `08:N` = `08-fix.js`، `10:N` = `10-parmis-pay.js`؛ `P.x` = کلید شیء پروژه، `x/…` = مجموعه‌ی پایگاه داده‌ی قدیمی.

## ۱. اصول

### ۱-۱. نمادهای این سند

برای کوتاه ماندن جدول‌ها، این نمادها جای ستون‌های تکراری را می‌گیرند. همه طبق CONVENTIONS بخش ۲.

| نماد | معنا |
|---|---|
| **T** | جدول Tenant: `tenant_id BINARY(16) NOT NULL` ستون اول، `id BINARY(16)` (UUIDv7)، کلید اصلی `(tenant_id, id)` |
| **STD** | `created_at DATETIME(3)`، `created_by BINARY(16)`، `updated_at`، `updated_by`، `version INT NOT NULL DEFAULT 1` |
| **SD** | `deleted_at DATETIME(3) NULL`، `deleted_by` (حذف نرم؛ فقط داده‌ی پایه، بخش ۱-۷) |
| **S** | ستون‌های Scope برای PERMISSION_MODEL بخش ۶: `legal_entity_id`، `org_unit_id`، `project_id` (هر کدام طبق Scope ماژول NULL یا NOT NULL؛ در ماژول Project، `project_id NOT NULL`) + ایندکس‌های `(tenant_id, project_id)` و `(tenant_id, org_unit_id)` |
| **MONEY** | `DECIMAL(24,4)`؛ هر ردیف یک `currency CHAR(3)`؛ اگر ردیف چند ارز دارد `<x>_currency` |
| **QTY** / **PCT** / **RATE** | `DECIMAL(24,6)` / کسر `DECIMAL(9,6)` بین ۰ و ۱ / `DECIMAL(24,10)` |
| **FX** | Snapshot نرخ روی سند (بخش ۱-۱۱): `currency`، `base_currency`، `fx_rate` RATE، `fx_rate_date DATE`، `fx_source VARCHAR(40)`، `amount_base` MONEY |
| **NUM** | `number VARCHAR(40)` + `number_series_id` (← `num_series`)؛ یکتا `(tenant_id, number_series_id, number)` (بخش ۱-۸) |
| **WF** | `workflow_request_id BINARY(16) NULL` (← `wf_requests`، درخواست جاری) و `status` که فقط با رویداد `workflow.request.decided` یا اقدام سرور تغییر می‌کند |
| **REV** | سند نسخه‌دار: `revision_no INT`، جدول `<entity>_revisions` (بخش ۱-۱۲) |
| **SNAP** | مقادیر محاسبه‌شده‌ی ذخیره‌شده در لحظه‌ی تأیید + `engine_version VARCHAR(20)` + `inputs_hash BINARY(32)` (بخش ۱-۱۳) |
| **ENC(x)** | ستون رمزشده: `x_enc VARBINARY(512)` + `x_key_id SMALLINT UNSIGNED`؛ **ENC+BI(x)** یعنی به‌علاوه‌ی `x_bidx BINARY(32)` (HMAC) با ایندکس `(tenant_id, x_bidx)` |
| **C** / **R** | طبقه‌ی Confidential / Restricted (SECURITY_ARCHITECTURE بخش ۵-۵) روی ستون؛ فیلتر ستون در Data Access با `plat_data_classes` |
| `→ t` | کلید خارجی ترکیبی `(tenant_id, x_id) → t(tenant_id, id)` |
| `⇢ t` | **ارجاع بدون FK** به جدول ماژول دیگر (ستون `<x>_ref BINARY(16)`)؛ حل از رابط عمومی ماژول مالک (بخش ۷) |
| `L:` | منبع قدیمی |

قاعده‌ی جدول‌های فرزند (ردیف‌های سند): `T` + `created_*`/`updated_*`؛ قفل خوش‌بینانه روی `version` سرآیند است، نه هر ردیف.

### ۱-۲. جدول‌های سطح پلتفرم (فهرست بسته)

طبق CONVENTIONS بند ۲ (اصلاح‌شده): کلید اصلی فقط `id`؛ اگر به Tenant مربوط‌اند ستون `tenant_id` کلید خارجی ساده به `plat_tenants.id` است؛ تشخیص با **پیشوند**. فهرست کامل و بسته در بخش ۱۲ (ردیف‌های «پلتفرم»). هر جدول تازه با پیشوند `plat_` یا `idn_` نیازمند افزودن به همین فهرست در بازبینی کد است (بررسی CI: نام جدول در Migration باید در فهرست Manifest پلتفرم باشد).

**استثنای صریح:** پایگاه داده‌ی Audit (بخش ۵-۹) جدا است و با لایه‌ی Scope‌دار خوانده نمی‌شود؛ `aud_events` جدول Tenant است و `aud_platform_events`، `aud_chain_seals` سطح پلتفرم ولی با پیشوند `aud_` (مالک: `audit`).

### ۱-۳. اعمال Scope در لایه‌ی دسترسی به داده

| لایه | سازوکار |
|---|---|
| Kysely | ماژول‌ها فقط `TenantDb` تزریق‌شده می‌گیرند: یک **Kysely Plugin** که در `transformQuery` به هر `SELECT`، `UPDATE`، `DELETE` روی جدول غیر `plat_`/`idn_` شرط `tenant_id = :ctx` می‌افزاید، در `INSERT` مقدار `tenant_id` را از زمینه می‌گذارد و اگر مقدار دیگری داده شده باشد خطا می‌دهد، و هر `JOIN` بدون برابری `tenant_id` دو طرف را رد می‌کند |
| Raw SQL | قالب `sql` در ماژول‌ها ممنوع (قاعده‌ی Lint)؛ فقط در Helperهای بازبینی‌شده‌ی `packages/db` با تست دو Tenant |
| Scope درون Tenant | Repository هر ماژول Predicate حاصل از Snapshot مجوز (PERMISSION_MODEL بخش ۱۰) را روی ستون‌های **S** و `created_by` اعمال می‌کند؛ رکورد خارج از Scope = ۴۰۴ (CONVENTIONS ۵) |
| ستون‌های محرمانه | Allowlist ستون به ازای کلاس داده؛ ستون **R** بدون مجوز اصلاً `SELECT` نمی‌شود |
| مسیر پلتفرم | `PlatformDb` جدا، فقط در ماژول `platform`، با Audit پلتفرم (SECURITY_ARCHITECTURE ۴-۲) |
| پایگاه داده | کلیدهای ترکیبی؛ کاربر `app` بدون DDL؛ `sql_mode` سخت‌گیر (مثل Spike در `apps/api/src/db.ts`) |

### ۱-۴. ریشه‌ی داده‌ی Tenant و ارجاع به کاربر

- **بدون FK به `plat_tenants`:** در Tenant با پایگاه داده‌ی اختصاصی، جدول‌های `plat_` و `idn_` در Control Plane می‌مانند (SUBSCRIPTION_MODEL S-8). ریشه‌ی هر Tenant ردیف `core_company_profiles` است (یکتا روی `tenant_id`) و جدول‌های بدون والد با `tenant_id → core_company_profiles(tenant_id)` به آن بسته می‌شوند.
- **ستون‌های بازیگر** (`created_by`، `updated_by`، `author_user_id`، `requester_id`، `actor_id`، …) شناسه‌ی `idn_users.id` هستند **بدون FK** (Control Plane جدا)؛ اعتبار در برنامه با `core_memberships (tenant_id, user_id)` سنجیده می‌شود. بازیگر سیستمی و کارکنان پشتیبانی با شناسه‌های رزروشده و ستون `support_session_id` در Audit.
- **نقش کسب‌وکاری یک شخص** (مسئول فعالیت، سرپرست اکیپ، کارمند) همیشه `person_id → core_persons` است، نه کاربر.

### ۱-۵. ستون‌های حساس

- رمزنگاری فیلد طبق SECURITY_ARCHITECTURE ۵-۲ (AES-256-GCM، AAD = `tenant_id ‖ جدول ‖ ستون ‖ id`) با نماد **ENC** و **ENC+BI**. فهرست ستون‌های رمزشده‌ی این سند: کد ملی، گذرنامه، شماره‌ی بیمه، اطلاعات فرزندان، حساب بانکی، IBAN و کارت، جزئیات آسیب HSE، Seed مربوط به TOTP، راز SSO و Integration.
- مبالغ (حقوق، نرخ پیمانکار، سند) رمز **نمی‌شوند**؛ کلاس **C** یا **R** با فیلتر ستون (SECURITY_ARCHITECTURE Q-08).
- نوشتن ستون ENC همیشه با کلید فعال؛ کار چرخش کلید ردیف‌ها را بر اساس `x_key_id` بازنویسی می‌کند.

### ۱-۶. Audit

STD روی همه‌ی جدول‌ها فقط «آخرین تغییر» را دارد. تاریخچه‌ی کامل (مقدار قبل و بعد فیلدهای کلیدی، بدون مقدار R) در `aud_events` در **همان تراکنش** نوشته می‌شود (بخش ۵-۹). جدول‌های فقط‌افزودنی (`wf_actions`، `fin_voucher_lines` پس از ثبت، `hr_clock_punches`، `aud_*`) ستون `updated_*` ندارند.

### ۱-۷. حذف نرم، ابطال و حذف فیزیکی

| نوع داده | قاعده |
|---|---|
| سند مالی و سند تأییدشده (سند حسابداری، صورت‌وضعیت، فاکتور، سفارش، کارکرد، حقوق، گزارش روزانه‌ی تأییدشده) | **هرگز حذف نمی‌شود** (CONVENTIONS)؛ `status = void` یا سند معکوس (D-56، D-63) |
| داده‌ی پایه با ارجاع (شخص، طرف حساب، ردیف فهرست بها، کار اجرایی، حساب) | `is_active = 0` یا **SD**؛ ردیفی که در سند ارسال‌شده به کار رفته حذف نمی‌شود (D-28) |
| پیش‌نویس بدون ارجاع | حذف فیزیکی با Audit |
| داده‌ی موقت (`doc_uploads`، `sys_idempotency_keys`، نشست، توکن) | پاک‌سازی Cron طبق TTL |

### ۱-۸. شماره‌گذاری

همه‌ی شماره‌های اسناد از `numbering` (`num_series`، `num_counters`) و **در همان تراکنش** سند گرفته می‌شوند (D-74، H-63). الگو قابل تنظیم است و الگوی قدیمی فرم‌ها `<سال>-<کد پروژه>-<کد شرکت>-<دیسیپلین>-<کد نوع>-<۴ رقم>` (08:7642) به‌عنوان قالب آماده می‌ماند. سند باطل شماره‌اش را نگه می‌دارد؛ شماره دوباره داده نمی‌شود.

### ۱-۹. پیوست‌ها

هیچ ماژولی فایل یا مسیر فایل ذخیره نمی‌کند. پیوست = ردیف `doc_links (file_id, owner_module, owner_type, owner_id, role)`؛ مجوز دانلود از ماژول مالک پرسیده می‌شود (API_STRATEGY ۳-۷). فیلدهای قدیمی `files[]`، `att`، `img`، `arc.files` همه به `doc_links` نگاشت می‌شوند.

### ۱-۱۰. نام‌های چندزبانه

| نوع نام | تصمیم |
|---|---|
| نام‌هایی که از الگو یا Localization Pack می‌آیند (حساب‌ها، نوع رویداد مالی، نقش، دیسیپلین، واحد اندازه‌گیری، نوع مرخصی، کاتالوگ اشتراک) | `name VARCHAR(200)` به زبان پیش‌فرض Tenant (برای جست‌وجو و مرتب‌سازی) + `name_i18n JSON NULL` برای زبان‌های دیگر `{"fa":…,"en":…,"fr":…}` |
| داده‌ی کسب‌وکاری واردشده توسط کاربر (نام فعالیت، موضوع نامه، شرح ردیف) | یک ستون متن ساده؛ ترجمه نمی‌شود |
| نام اشخاص و طرف‌های حساب | `name` + `name_latin VARCHAR(200) NULL` (برای اسناد بین‌المللی) |

### ۱-۱۱. ارز و Snapshot نرخ روی سند

نسخه‌ی قدیمی ردیف ارزی را در هر خواندن با نرخ امروز تبدیل می‌کند (accounting_and_currency §5، D-60). در مدل هدف هر سند پولی **FX** را در لحظه‌ی ثبت یا تأیید نگه می‌دارد و سند تأییدشده هرگز با نرخ تازه بازمحاسبه نمی‌شود؛ تسعیر فقط با سند جدا (D-60). چهار نقش ارز قدیمی جدا می‌مانند: ارز قرارداد (`con_contracts.currency`)، ارز پایه‌ی هزینه‌ی پروژه (`pc_project_settings.cost_currency`، `info.ccur`)، ارز حقوق (`hr_payroll_settings.payroll_currency`، `hcur`)، ارز نمایش کاربر (`idn_user_preferences`، `PREF.dcur`)؛ به‌علاوه‌ی ارز دفتر (`fin_ledger_settings.book_currency`). IRR↔IRT ضریب ثابت در جدول ارز پلتفرم است، نه نرخ.

### ۱-۱۲. ویرایش و نسخه‌ی اسناد تأییدشده

سند تأییدشده تغییر نمی‌کند؛ اصلاح = نسخه‌ی تازه (REV) با تأیید دوباره. نسخه‌ی قبلی فقط‌خواندنی می‌ماند و ردیف‌ها به `revision_id` بسته‌اند. موارد: صورت‌وضعیت کارفرما (نسخه‌ی ارسالی `s.sub`، تأییدی `s.apr2`، بایگانی `s.subOld`)، سفارش خرید (D-79)، قرارداد فروش و پیمانکار (اصلاحیه `amd[]`)، کاور صورت‌وضعیت پیمانکار (`cov`، `covH[]`)، نسخه‌ی گردش کار و فرم (WORKFLOW_ENGINE)، پارامترهای قانونی حقوق (D-41).

### ۱-۱۳. Snapshot در لحظه‌ی تأیید

هر محاسبه‌ای که مبنای پرداخت، سند مالی یا گزارش رسمی است، در لحظه‌ی تأیید با **SNAP** ذخیره می‌شود و گزارش‌ها از همان Snapshot می‌خوانند (D-29، D-65، D-68، C-79): جمع‌های صورت‌وضعیت کارفرما، کاور صورت‌وضعیت پیمانکار، کارکرد ماهانه، ردیف‌های حقوق، تصویر پیشرفت هر Cut-off (D-07). نتایج CPM (`pc_activity_schedule`) داده‌ی مشتق قابل بازسازی است، نه Snapshot رسمی؛ مبنای رسمی `pc_baselines` و `pc_progress_snapshots` است.

## ۲. تصمیم‌های هم‌ترازی

> **اعمال شد (۱۴۰۵/۰۹/۰۵):** تغییر نام‌های این جدول در سندهای هم‌سطح انجام شده است (PERMISSION_MODEL، SUBSCRIPTION_MODEL، API_STRATEGY، SECURITY_ARCHITECTURE) و پیشنهادهای مربوط به قراردادها به CONVENTIONS بند ۲ اضافه شد.

| # | موضوع | نام‌های متفاوت | انتخاب | سند نیازمند اصلاح |
|---|---|---|---|---|
| A-1 | ستون ماژول | `module_id` (PERMISSION) / `module_key` (SUBSCRIPTION) | **`module_key VARCHAR(40)`** (شناسه‌ی CONVENTIONS ۱ رشته است، نه UUID) | PERMISSION_MODEL بخش ۱۱ |
| A-2 | Tenant در جدول‌های Support | `target_tenant_id` | **`tenant_id`** (تصمیم ۱ هماهنگ‌کننده) | PERMISSION_MODEL (`plat_support_access_requests`، `plat_support_sessions`) |
| A-3 | فعال بودن ماژول در Scope | `core_module_scope_settings` (SUBSCRIPTION) / `core_module_activations` (PERMISSION) | **`core_module_activations`** | SUBSCRIPTION_MODEL بخش ۹ (یادداشت پایین جدول) |
| A-4 | ستون‌های `plat_tenants` | `legal_name`، `timezone`؛ بدون نام نمایشی و ارز | **`display_name`**، `legal_name`، **`default_timezone`**، **`default_currency`** اضافه | SUBSCRIPTION_MODEL بخش ۹ |
| A-5 | تصمیم‌گیرنده‌ی مشتری در Support Access | `decided_by_membership_id` | **`decided_by_user_id`** (+ همان `tenant_id`)؛ همه‌ی ستون‌های بازیگر شناسه‌ی کاربرند (بخش ۱-۴) | PERMISSION_MODEL |
| A-6 | جدول Audit | `aud_` (SECURITY، SUBSCRIPTION) / `aud_events` (PERMISSION) | **`aud_events`** (Tenant)، **`aud_platform_events`**، **`aud_chain_seals`** در پایگاه داده‌ی Audit | SECURITY_ARCHITECTURE (فقط نام) |
| A-7 | مصرف‌کننده‌ی رویداد | «`sys_inbox` یا معادل» | **`sys_inbox`** | — |
| A-8 | صف و زمان‌سنج | «جدول‌های `job_`» (WORKFLOW)، `job_operations` (API) | **`job_operations`** (عملیات طولانی قابل مشاهده برای کاربر) + **`job_tasks`** (صف داخلی و زمان‌سنج‌های مهلت گردش کار با `kind = 'workflow.timer'`)؛ جانشین `spike_jobs` | — |
| A-9 | شماره‌ی فاکتور پلتفرم | «با `numbering`» (SUBSCRIPTION) | **`plat_number_counters`** با همان الگوریتم اتمی (کتابخانه‌ی مشترک)؛ `num_` جدول Tenant است و Console به آن دسترسی ندارد | SUBSCRIPTION_MODEL بخش ۱۲ |
| A-10 | داده‌ی مرجع سراسری (ارز، کشور، Localization Pack، الگوی کدینگ حساب، الگوی گردش کار و فرم، پارامتر قانونی حقوق) | پیشوند `loc_` در CONVENTIONS | **`plat_ref_*` و `plat_seed_templates`** (سطح پلتفرم، فقط‌خواندنی برای Tenant از رابط `platform`)؛ هنگام Provisioning در جدول‌های Tenant کپی می‌شود. `loc_` در Phase 3 جدول ندارد | CONVENTIONS بند ۱ (یادداشت) |
| A-11 | نشست | «جدول نشست» | **`idn_sessions`** (مشتری) و **`plat_staff_sessions`** (Console)؛ فقط Hash شناسه | — |
| A-12 | Webhook و کلید API | API_STRATEGY پیشنهاد `ntf_` و `idn_` | **`ntf_webhook_endpoints`**، **`ntf_webhook_deliveries`** (Tenant)؛ **`idn_api_clients`**، **`idn_api_keys`** (سطح پلتفرم با `tenant_id` FK ساده، طبق تصمیم ۱) | API_STRATEGY بخش ۱۴ («استثنای فهرست بسته نیست» دیگر لازم نیست) |
| A-13 | کاربر در `wf_` | `user_id`، `requester_id`، `assignee_id`، `actor_id` | بدون تغییر؛ همه `idn_users.id` بدون FK (بخش ۱-۴) | — |
| A-14 | کلید طبیعی `num_counters` | — | کلید اصلی `(tenant_id, series_id, period_key)` بدون `id` (استثنای آگاهانه‌ی قاعده‌ی `(tenant_id, id)` برای شمارنده‌ی اتمی) | — |

## ۳. پلتفرم و هویت (سطح پلتفرم)

```mermaid
erDiagram
  plat_data_locations ||--o{ plat_tenants : "data_location_id"
  plat_tenants ||--o{ plat_subscriptions : "tenant_id"
  plat_tenants ||--o{ plat_entitlement_snapshots : "tenant_id"
  plat_tenants ||--o{ plat_support_access_requests : "tenant_id"
  plat_support_access_requests ||--o| plat_support_sessions : "request_id"
  plat_staff_users ||--o{ plat_staff_sessions : "staff_user_id"
  plat_staff_users ||--o{ plat_support_access_requests : "staff_user_id"
  idn_users ||--o{ idn_sessions : "user_id"
  idn_users ||--o{ idn_mfa_methods : "user_id"
  idn_users ||--o{ idn_recovery_codes : "user_id"
  idn_users ||--o{ idn_one_time_tokens : "user_id"
  plat_tenants ||--o{ idn_sessions : "active_tenant_id"
  plat_tenants ||--o{ idn_invitations : "tenant_id"
  plat_tenants ||--o{ idn_api_clients : "tenant_id"
  idn_api_clients ||--o{ idn_api_keys : "api_client_id"
```

### ۳-۱. حداقل لازم برای FKها (تعریف این سند)

#### `plat_tenants` — Tenant Registry

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| `id` | BINARY(16) | خیر | PK |
| `slug` | VARCHAR(63) | خیر | یکتا؛ زیردامنه یا شناسه‌ی ورود |
| `display_name`، `legal_name` | VARCHAR(200) | خیر / بله | A-4 |
| `status` | ENUM(`provisioning`,`active`,`locked`,`offboarding`,`deleted`) | خیر | چرخه در SUBSCRIPTION_MODEL ۲-۱ (هم‌ترازی ۱۴۰۵/۰۹/۰۶ در پیاده‌سازی 3.2: وضعیت Tenant و وضعیت اشتراک جدا هستند، S-3؛ مقادیر `trial`، `grace`، `suspended`، `cancelled` متعلق به `plat_subscriptions.status`اند) |
| `kind` | ENUM(`customer`,`internal`,`demo`,`sandbox`) | خیر | |
| `data_location_id` | BINARY(16) | خیر | → `plat_data_locations` (ADR-011، Hybrid) |
| `country` | CHAR(2) | خیر | ISO 3166-1 |
| `default_locale` | VARCHAR(10) | خیر | BCP 47 (`fa-IR`، `en`، `fr-FR`) |
| `default_timezone` | VARCHAR(64) | خیر | IANA |
| `default_currency` | CHAR(3) | خیر | ISO 4217 |
| `created_via`، `activated_at` | | | SUBSCRIPTION_MODEL |
| `created_at`، `updated_at`، `version` | | | |

یکتا: `slug`. ایندکس: `(status)`، `(data_location_id)`.

#### `idn_users` — هویت سراسری (عضو چند Tenant)

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| `id` | BINARY(16) | خیر | PK |
| `email` | VARCHAR(254) | خیر | نمایش |
| `email_normalized` | VARCHAR(254) | خیر | یکتا؛ حروف کوچک، Unicode NFC |
| `email_verified_at` | DATETIME(3) | بله | |
| `display_name` | VARCHAR(200) | خیر | |
| `locale` | VARCHAR(10) | بله | پیش‌فرض از Tenant |
| `status` | ENUM(`invited`,`active`,`locked`,`disabled`) | خیر | |
| `password_hash` | VARCHAR(255) | بله | رشته‌ی PHC مربوط به Argon2id؛ NULL برای کاربر فقط SSO |
| `password_changed_at`، `last_login_at`، `locked_until` | DATETIME(3) | بله | SECURITY ۳-۵ |
| `created_at`، `updated_at`، `version` | | | |

### ۳-۲. جدول‌های هویت (از SECURITY_ARCHITECTURE ۳ و ۱۵؛ API_STRATEGY ۲-۲)

| جدول | ستون‌های کلیدی | FK / یکتا |
|---|---|---|
| `idn_sessions` | `id`، `session_hash BINARY(32)`، `user_id`، `active_tenant_id`، `aal` (سطح احراز)، `last_auth_at`، `last_seen_at`، `ip VARBINARY(16)`، `user_agent`، `expires_at`، `revoked_at`، `revoke_reason` | FK `user_id`، `active_tenant_id → plat_tenants`؛ یکتا `session_hash`؛ ایندکس `(user_id, revoked_at)` |
| `idn_mfa_methods` | `id`، `user_id`، `kind` (`totp`؛ بعداً `webauthn`)، ENC(`secret`)، `last_used_step BIGINT`، `confirmed_at`، `disabled_at` | FK `user_id` |
| `idn_recovery_codes` | `id`، `user_id`، `code_hash BINARY(32)`، `used_at`، `batch_no` | یکتا `(user_id, code_hash)` |
| `idn_one_time_tokens` | `id`، `user_id NULL`، `purpose` (`password_reset`، `email_verify`، `email_change`)، `token_hash`، `email`، `expires_at`، `used_at` | یکتا `token_hash` |
| `idn_invitations` | `id`، `tenant_id`، `email_normalized`، `token_hash`، `initial_role_keys JSON`، `invited_by`، `expires_at` (۷ روز)، `accepted_at`، `revoked_at` | FK `tenant_id`؛ نقش‌ها هنگام پذیرش از رابط `company-core` اعتبارسنجی می‌شوند |
| `idn_login_attempts` | `id`، `email_normalized`، `ip`، `succeeded`، `failure_reason`، `at` | ایندکس `(email_normalized, at)`، `(ip, at)`؛ جایگزین Redis برای شمارش‌گر (SECURITY ۳-۵)؛ نگهداری ۹۰ روز |
| `idn_user_preferences` | `user_id` (PK)، `display_currency`، `date_calendar`، `number_format`، `ui JSON` | جای `PREF.*` و `localStorage` قدیمی |
| `idn_api_clients` | `id`، `tenant_id`، `name`، `service_user_id` (کاربر فنی)، `status` | FK `tenant_id`، `service_user_id → idn_users` |
| `idn_api_keys` | `id`، `api_client_id`، `tenant_id`، `prefix`، `secret_hash`، `ip_allowlist JSON`، `expires_at`، `last_used_at`، `revoked_at` | یکتا `prefix` |
| `idn_sso_connections` (بعدی) | `id`، `tenant_id`، `protocol` (`oidc`/`saml`)، `issuer`، ENC(`client_secret`)، `metadata JSON`، `enforced` | SECURITY ۳-۷ |

### ۳-۳. «از SUBSCRIPTION_MODEL» (ادغام‌شده)

ستون‌ها در SUBSCRIPTION_MODEL بخش ۹؛ همه کلید `id`، `tenant_id` در صورت ارتباط با Tenant: `plat_tenant_status_history`، `plat_data_locations`، `plat_modules`، `plat_module_dependencies`، `plat_features`، `plat_limit_definitions`، `plat_catalog_items`، `plat_catalog_item_versions`، `plat_catalog_item_grants`، `plat_prices`، `plat_discounts`، `plat_billing_accounts`، `plat_subscriptions`، `plat_subscription_items`، `plat_subscription_changes`، `plat_subscription_status_history`، `plat_entitlement_overrides`، `plat_feature_flags`، `plat_feature_flag_rules`، `plat_entitlement_snapshots`، `plat_module_states`، `plat_usage_counters`، `plat_usage_snapshots`، `plat_invoices`، `plat_invoice_lines`، `plat_tax_rules`، `plat_payments`، `plat_payment_allocations`، `plat_dunning_policies`، `plat_dunning_events`، `plat_payment_provider_accounts`، `plat_provider_webhook_events`، `plat_signup_requests`، `plat_provisioning_runs`، `plat_offboarding_cases`، `plat_data_exports`، `plat_demo_templates`، `plat_demo_instances`.

افزوده‌ی این سند: `plat_number_counters` (`series_code`، `period_key`، `last_value`؛ یکتا `(series_code, period_key)`؛ A-9) و `plat_leads` (API_STRATEGY؛ فرم تماس و درخواست دمو: `email`، `company_name`، `country`، `message`، `source`، `consent_at`، `status`).

### ۳-۴. «از PERMISSION_MODEL و SECURITY_ARCHITECTURE» (سطح پلتفرم)

`plat_permissions` (PK `key`)، `plat_data_classes`، `plat_role_templates`، `plat_role_template_permissions`، `plat_sod_rules`، `plat_staff_users`، `plat_staff_role_assignments`، `plat_support_access_requests`، `plat_support_sessions` (ستون‌ها در PERMISSION_MODEL بخش ۱۱؛ اصلاح‌های A-1، A-2، A-5). افزوده‌ی این سند:

| جدول | ستون‌های کلیدی | منبع |
|---|---|---|
| `plat_staff_users` | `id`، `email_normalized` (یکتا)، `display_name`، `password_hash`، `status`، `mfa_required = 1` | CONVENTIONS ۵ |
| `plat_staff_sessions` | مثل `idn_sessions` با `staff_user_id`؛ مهلت ۱۵ دقیقه، عمر ۸ ساعت | SECURITY ۳-۴ |
| `plat_staff_mfa_methods`، `plat_staff_recovery_codes` | مثل `idn_` | SECURITY ۳-۳ |
| `plat_tenant_keys` (بعدی) | `id`، `tenant_id`، `key_version`، `wrapped_dek VARBINARY`، `kek_id`، `status` | SECURITY ۵-۳ (Envelope Encryption) |
| `plat_error_events` | `id`، `fingerprint`، `tenant_id NULL`، `request_id`، `message`، `count`، `first_at`، `last_at` | SECURITY ۸-۴، جای `__errs` (H-71) |
| `plat_ref_currencies` | `code CHAR(3)` (PK)، `decimals`، `name_i18n`، `fixed_ratio_to`، `fixed_ratio` (IRT = IRR × ۰٫۱) | D-10، `CUR` 07:582 |
| `plat_ref_countries`، `plat_ref_cities` | ISO 3166؛ فهرست شهرهای ایران (ADR-004 بند ۵) | |
| `plat_localization_packs` | `code` (مثلاً `IR`)، `version`، `content JSON` (تقویم، تعطیلات رسمی، قالب عدد، قواعد مالیات و حقوق) | Master Prompt ۲۰، D-13، D-21، D-47 |
| `plat_seed_templates` | `code`، `kind` (`coa`، `workflow`، `form`، `role`، `payroll_law`، `numbering`، `project`، `document`)، `country NULL`، `version`، `content JSON` | بخش ۱۰-۳ |

## ۴. company-core

```mermaid
erDiagram
  core_company_profiles ||--o{ core_legal_entities : "tenant_id"
  core_legal_entities ||--o{ core_org_units : "legal_entity_id"
  core_org_units ||--o{ core_org_units : "parent_id"
  core_locations ||--o{ core_org_units : "location_id"
  core_org_units ||--o{ core_persons : "org_unit_id"
  core_job_titles ||--o{ core_persons : "job_title_id"
  core_persons ||--o| core_memberships : "person_id"
  core_org_units ||--o{ core_projects : "responsible_org_unit_id"
  core_legal_entities ||--o{ core_projects : "legal_entity_id"
  core_projects ||--o{ core_project_parties : "project_id"
  core_business_partners ||--o{ core_project_parties : "partner_id"
  core_business_partners ||--o{ core_partner_roles : "partner_id"
  core_business_partners ||--o{ core_partner_contacts : "partner_id"
  core_business_partners ||--o{ core_partner_aliases : "partner_id"
  core_memberships ||--o{ core_role_assignments : "membership_id"
  core_roles ||--o{ core_role_assignments : "role_id"
  core_roles ||--o{ core_role_permissions : "role_id"
  core_projects ||--o{ core_project_members : "project_id"
  core_memberships ||--o{ core_project_members : "membership_id"
```

#### `core_company_profiles` — ریشه‌ی Tenant و پروفایل شرکت

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| T | | | یکتا `(tenant_id)`؛ ریشه‌ی FKها (بخش ۱-۴) |
| `display_name` | VARCHAR(200) | خیر | جای نام ثابت در کد (TD-17) |
| `country`، `default_locale`، `default_timezone`، `base_currency` | | خیر | کپی اولیه از `plat_tenants`، سپس تنظیم شرکت (H-66) |
| `fiscal_calendar` | ENUM(`gregorian`,`persian`) | خیر | D-13 |
| `fiscal_year_start_month`، `week_start` | TINYINT | خیر | |
| `rounding_mode` | ENUM(`half_up`,`half_even`) | خیر | پیش‌فرض `half_up` (D-12) |
| `localization_packs` | JSON | خیر | کدهای فعال |
| `number_format`، `date_format` | VARCHAR(20) | بله | پیش‌فرض از Locale (D-14) |
| STD | | | لوگو با `doc_links` |

#### `core_legal_entities` — اشخاص حقوقی (H-17)

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| T، STD | | | |
| `code` | VARCHAR(20) | خیر | یکتا `(tenant_id, code)` |
| `legal_name`، `name_latin` | VARCHAR(200) | خیر / بله | |
| `country` | CHAR(2) | خیر | |
| `tax_id`، `registration_no`، `company_national_id` | VARCHAR(40) | بله | شناسه‌های شرکت (نه شخص)؛ C |
| `representative_person_id` | BINARY(16) | بله | → `core_persons` (`crDefCfg`) |
| `address` | JSON | بله | |
| `book_currency` | CHAR(3) | خیر | پیش‌فرض ارز دفتر |
| `is_default`، `status` | | خیر | |

#### `core_org_units` — واحد سازمانی (دفتر مرکزی فقط یک نوع، H-73)

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| T، STD، SD | | | |
| `parent_id` | BINARY(16) | بله | → `core_org_units` |
| `path` | VARCHAR(1024) | خیر | مسیر مادی (`/<hex id>/…`) برای `include_descendants` در PERMISSION_MODEL؛ ایندکس `(tenant_id, path(255))` |
| `code`، `name`، `name_i18n` | | | یکتا `(tenant_id, code)` |
| `kind` | ENUM(`office`,`branch`,`site`,`department`,`business_unit`,`other`) | خیر | |
| `legal_entity_id` | BINARY(16) | بله | → `core_legal_entities` |
| `location_id` | BINARY(16) | بله | → `core_locations` |
| `manager_person_id` | BINARY(16) | بله | → `core_persons` |
| `valid_from`، `valid_to` | DATE | بله | تاریخچه‌ی ساختار در `cm_org_structure_versions` |

#### `core_locations` — مکان‌ها و سایت‌ها (H-46)

T، STD، SD؛ `code`، `name`، `kind` (`site`، `office`، `warehouse`، `yard`، `other`)، `country`، `city_code`، `address JSON`، `geo_lat`/`geo_lng DECIMAL(9,6)`، `timezone NULL`. یکتا `(tenant_id, code)`. L: محل‌های خدمت `hr:cfl/cfs`، `info.location`.

#### `core_job_titles` (H-47)

T، STD؛ `code`، `name`، `name_i18n`، `is_active`. یکتا `(tenant_id, code)`.

#### `core_persons` — فهرست پایه‌ی کارکنان، غیرمحرمانه (H-40)

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| T، STD، SD | | | |
| `person_no` | VARCHAR(30) | بله | یکتا `(tenant_id, person_no)` |
| `first_name`، `last_name`، `display_name`، `name_latin` | VARCHAR(100/200) | | |
| `kind` | ENUM(`employee`,`contractor_staff`,`external`) | خیر | |
| `org_unit_id`، `job_title_id`، `location_id` | BINARY(16) | بله | → core |
| `work_email`، `work_phone`، `mobile` | VARCHAR | بله | C |
| `user_id` | BINARY(16) | بله | `idn_users.id` بدون FK؛ یکتا `(tenant_id, user_id)` |
| `status` | ENUM(`active`,`inactive`) | خیر | |

کد ملی، حقوق، قرارداد و خانواده **اینجا نیست** (← `hr_employees`). L: `stf` (بخش غیرمحرمانه).

#### `core_projects` — رجیستر پایه‌ی پروژه (ADR-006)

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| T، STD | | | |
| `code` | VARCHAR(30) | خیر | یکتا `(tenant_id, code)` (`info.code`) |
| `name` | VARCHAR(300) | خیر | `info.name` |
| `status` | ENUM(`planned`,`active`,`on_hold`,`closed`,`archived`) | خیر | |
| `start_date`، `planned_finish_date`، `actual_finish_date` | DATE | بله | `info.start` |
| `responsible_org_unit_id` | BINARY(16) | بله | → `core_org_units` |
| `legal_entity_id` | BINARY(16) | بله | → `core_legal_entities` |
| `location_id` | BINARY(16) | بله | → `core_locations` (`info.location`) |
| `manager_person_id` | BINARY(16) | بله | → `core_persons` |
| `base_currency` | CHAR(3) | بله | پیش‌فرض ماژول‌های Hybrid |
| `description` | TEXT | بله | |

ایندکس: `(tenant_id, status)`، `(tenant_id, responsible_org_unit_id)`. حذف نمی‌شود؛ `archived`. برنامه‌ریزی و کنترل در `pc_project_settings` (گسترش همان ردیف، بدون پروژه‌ی دوم).

#### `core_project_parties` — طرف‌های پروژه

T، STD؛ `project_id → core_projects`، `partner_id → core_business_partners`، `role` (`client`، `contractor`، `consultant`، `other`). یکتا `(tenant_id, project_id, partner_id, role)`. L: `info.employer`، `info.contractor`، `info.consultant` (متن آزاد قدیمی ← طرف حساب، D-63).

#### `core_business_partners` — رجیستر یکتای طرف حساب (H-72، D-63)

| ستون | نوع | Null | یادداشت |
|---|---|---|---|
| T، STD، SD | | | |
| `code` | VARCHAR(30) | خیر | یکتا `(tenant_id, code)` |
| `kind` | ENUM(`organization`,`individual`) | خیر | |
| `name`، `legal_name`، `name_latin` | VARCHAR(300) | | `vnd.n` |
| `country`، `city_code` | | بله | `vnd.city`، `prov` |
| `tax_id`، `economic_code`، `registration_no`، `organization_national_id` | VARCHAR(40) | بله | `vnd.eco`، `reg`، `nid` |
| ENC+BI(`personal_id`) | | بله | فقط برای شخص حقیقی؛ R |
| `phone`، `mobile`، `fax`، `email`، `website`، `social JSON`، `address JSON`، `postal_code` | | بله | `tel`، `mob`، `fax`، `em`، `web`، `soc`، `ad`، `post` |
| `status` | ENUM(`active`,`blocked`,`inactive`) | خیر | `off` |
| `parent_partner_id` | BINARY(16) | بله | → خودش (گروه شرکت‌ها) |

جدول‌های فرزند: `core_partner_roles` (`partner_id`، `role` ∈ `customer`،`supplier`،`subcontractor`،`consultant`،`employer`،`bank`،`other`؛ یکتا)، `core_partner_contacts` (`cts[]`)، `core_partner_aliases` (`alias`، `source`؛ `al[]` و فهرست نام‌های مستعار 07:18658؛ ایندکس `(tenant_id, alias)` برای تطبیق هنگام Import). جزئیات خرید در `prc_supplier_profiles`، اطلاعات بانکی در `fin_partner_bank_accounts`.

#### جدول‌های مرجع Tenant

| جدول | ستون‌های کلیدی | یادداشت |
|---|---|---|
| `core_units` | T، `code`، `name`، `name_i18n`، `dimension`، `decimals TINYINT` | دقت مقدار برای هر واحد (D-26)؛ جای متن آزاد `u` |
| `core_disciplines` | T، `code`، `name`، `name_i18n`، `phase` (`O`،`G`،`E`،`P`،`C`)، `sort` | ده دیسیپلین و پنج فاز گزارش روزانه (07:4539-4541)؛ مالکیت در Core چون Site و Engineering بدون Project Controls هم لازمش دارند (پرسش باز ۲) |
| `core_settings` | T، `key`، `scope_type`، `scope_id`، `value JSON` | تنظیمات سطح شرکت بیرون از پروفایل؛ تنظیمات هر ماژول در خود ماژول |

#### «از PERMISSION_MODEL» (ادغام‌شده)

همه T، STD، ستون‌ها در PERMISSION_MODEL بخش ۱۱: `core_memberships` (`user_id`، `person_id → core_persons`، `member_type`، `business_partner_id → core_business_partners`، `status`، `valid_to`، `authz_version`؛ یکتا `(tenant_id, user_id)`)، `core_roles`، `core_role_permissions` (`role_id → core_roles`)، `core_role_assignments` (`membership_id → core_memberships`، `role_id → core_roles`، `scope_type`، `scope_id` بدون FK چون چندریختی است و در برنامه اعتبارسنجی می‌شود)، `core_access_overrides`، `core_project_members` (`project_id → core_projects`، `membership_id → core_memberships`)، `core_module_activations` (A-1، A-3)، `core_sod_policies`، `core_security_policies` (یکتا `(tenant_id)`).

## ۵. سرویس‌های مشترک

```mermaid
erDiagram
  num_series ||--o{ num_counters : "series_id"
  num_series ||--o{ num_issued_numbers : "series_id"
  doc_files ||--o{ doc_file_versions : "file_id"
  doc_files ||--o{ doc_links : "file_id"
  doc_files ||--o| doc_uploads : "file_id"
  doc_templates ||--o{ doc_template_versions : "template_id"
  cal_calendars ||--o{ cal_calendar_exceptions : "calendar_id"
  cal_calendars ||--o{ cal_calendar_shifts : "calendar_id"
  cal_calendars ||--o{ cal_calendars : "base_calendar_id"
  core_projects ||--o{ cal_calendars : "project_id"
  core_projects ||--o{ fx_rates : "project_id"
  job_operations ||--o{ job_tasks : "operation_id"
  ntf_webhook_endpoints ||--o{ ntf_webhook_deliveries : "endpoint_id"
  imx_import_batches ||--o{ imx_id_map : "batch_id"
  wf_definitions ||--o{ wf_definition_versions : "definition_id"
  wf_definition_versions ||--o{ wf_requests : "definition_version_id"
  wf_requests ||--o{ wf_request_stages : "request_id"
  wf_request_stages ||--o{ wf_stage_groups : "stage_id"
  wf_stage_groups ||--o{ wf_stage_group_members : "group_id"
  wf_requests ||--o{ wf_tasks : "request_id"
  wf_requests ||--o{ wf_actions : "request_id"
  frm_form_types ||--o{ frm_form_versions : "form_type_id"
  frm_form_versions ||--o{ frm_submissions : "form_version_id"
```

### ۵-۱. numbering

| جدول | ستون‌های کلیدی | FK / یکتا / ایندکس | منبع |
|---|---|---|---|
| `num_series` | T، STD؛ `document_type` (`<module>.<entity>`)، `scope_type` (`company`،`legal_entity`،`org_unit`،`project`)، `scope_id`، `pattern` (مثلاً `{FY}-{PRJ}-{TYPE}-{SEQ:4}`)، `reset` (`never`،`year`،`fiscal_year`،`month`)، `calendar` (`gregorian`،`persian`)، `assign_on` (`create`،`submit`،`approve`)، `status` | یکتا `(tenant_id, document_type, scope_type, scope_id)` | `ltrn` (۶۶ سند)، `creg:cfg` پیشوند `PTP` (H-16)، `fmNo` 08:7642 |
| `num_counters` | `tenant_id`، `series_id`، `period_key VARCHAR(10)`، `last_value BIGINT` | PK `(tenant_id, series_id, period_key)` (A-14)؛ گرفتن: `INSERT … ON DUPLICATE KEY UPDATE last_value = LAST_INSERT_ID(last_value + 1)` در تراکنش سند | D-74 |
| `num_issued_numbers` | T؛ `series_id`، `number`، `owner_module`، `owner_type`، `owner_id`، `issued_at`، `voided_at` | یکتا `(tenant_id, series_id, number)` | دفتر اندیکاتور و کشف فاصله‌ها |

### ۵-۲. documents

| جدول | ستون‌های کلیدی | FK / یکتا / ایندکس | منبع |
|---|---|---|---|
| `doc_files` | T، STD؛ `name`، `mime`، `size_bytes`، `sha256`، `storage_key` (`tenants/<tenant_id>/…`)، `status` (`pending`،`active`،`quarantined`،`deleted`)، `data_class`، `is_encrypted`، `current_version_id` | ایندکس `(tenant_id, sha256)` | `fbm`، IndexedDB `pc1-files`، `blob.js` |
| `doc_file_versions` | T؛ `file_id → doc_files`، `version_no`، `storage_key`، `size_bytes`، `sha256`، `note` | یکتا `(tenant_id, file_id, version_no)` | |
| `doc_uploads` | T؛ `file_id → doc_files`، `uploaded_by`، `expires_at` (۲۴ ساعت)، `attached_at` | Cron پاک‌سازی | API_STRATEGY ۳-۷ |
| `doc_links` | T، STD؛ `file_id → doc_files`، `owner_module`، `owner_type`، `owner_id` (⇢)، `role` (`attachment`،`photo`،`signed_copy`،`output`)، `sort` | ایندکس `(tenant_id, owner_module, owner_type, owner_id)` | `files[]`، `att`، `img`، `ltri` |
| `doc_share_links` | T؛ `file_id`، `token_hash`، `expires_at`، `created_by`، `revoked_at` | یکتا `(tenant_id, token_hash)` | PERMISSION_MODEL (لینک مهمان) |
| `doc_templates`، `doc_template_versions` | T، STD؛ `code`، `kind` (`contract`،`letter`،`print`)، `owner_module`؛ نسخه: `version_no`، `body`، `status` | یکتا `(tenant_id, code)` | قالب‌های قرارداد `creg:tpl` (H-15)، سربرگ |

### ۵-۳. notification

`ntf_notifications` (T؛ `recipient_user_id`، `type`، `params JSON`، `subject_module/type/id`، `read_at`؛ ایندکس `(tenant_id, recipient_user_id, read_at)`)، `ntf_preferences` (T؛ `user_id`، `type`، `channel`، `enabled`؛ یکتا)، `ntf_email_messages` (T؛ صف ایمیل: `to_email`، `template`، `locale`، `params`، `status`، `attempts`، `sent_at`)، `ntf_webhook_endpoints` (T، STD؛ `url`، ENC(`secret`)، `event_types JSON`، `status`، `failure_count`)، `ntf_webhook_deliveries` (T؛ `endpoint_id →`، `outbox_event_id`، `attempt`، `status_code`، `next_attempt_at`؛ API_STRATEGY ۲-۲).

### ۵-۴. calendar (تقویم کاری مورد استفاده‌ی CPM و حضور و غیاب)

| جدول | ستون‌های کلیدی | FK / یکتا | منبع |
|---|---|---|---|
| `cal_calendars` | T، STD؛ `code`، `name`، `scope` (`company`،`project`)، `project_id NULL → core_projects`، `base_calendar_id NULL → cal_calendars` (ارث تعطیلات، C-15)، `work_week CHAR(7)` (مثلاً `1111100`)، `hours_per_day QTY`، `legacy_mode` (`all`،`fri`،`thufri`؛ C-10) | یکتا `(tenant_id, code)` | `info.cal`، `P.cals`، `hrc.cals`، `calU`، `calD` (D-04، H-48) |
| `cal_calendar_exceptions` | T؛ `calendar_id →`، `date`، `kind` (`holiday`،`workday`)، `hours`، `name` | یکتا `(tenant_id, calendar_id, date)` | `info.holidays`، `hrc.hol` |
| `cal_calendar_shifts` | T؛ `calendar_id →`، `weekday`، `start_time`، `end_time`، `night_hours`، `cycle_day NULL` (تقویم چرخه‌ای) | | `hcShifts` (A:25393) |

### ۵-۵. fx

| جدول | ستون‌های کلیدی | FK / یکتا | منبع |
|---|---|---|---|
| `fx_rates` | T، STD؛ `from_currency`، `to_currency`، `rate` RATE، `rate_date DATE`، `source` (`manual`، کد منبع)، `project_id NULL → core_projects`، `scope_key` (ستون تولیدی: `project_id` یا صفر) | یکتا `(tenant_id, scope_key, from_currency, to_currency, rate_date, source)` | `P.fin.fxr`، `P.fin.fxh[]`، `localStorage.pax_fx`، `FX_DEF` (D-15) |
| `fx_rate_sources` | T، STD؛ `provider_code`، `enabled`، `priority`، `config JSON` | یکتا `(tenant_id, provider_code)` | `api/?a=fx` (tgju) فقط یک منبع اختیاری Pack ایران |

### ۵-۶. jobs

| جدول | ستون‌های کلیدی | ایندکس | یادداشت |
|---|---|---|---|
| `job_operations` | T؛ `kind`، `status` (`queued`،`running`،`succeeded`،`failed`،`cancelled`)، `progress` PCT، `requested_by`، `input JSON`، `result JSON`، `error JSON`، `created_at`، `started_at`، `finished_at` | `(tenant_id, requested_by, created_at)` | API_STRATEGY ۳-۶ |
| `job_tasks` | T؛ `kind`، `operation_id NULL → job_operations`، `run_at`، `status`، `attempts`، `max_attempts`، `locked_by`، `locked_until`، `payload JSON`، `last_error`، `dedup_key` | `(status, run_at)` (برداشت سراسری Cron، بدون `tenant_id` در ابتدا: استثنای ایندکس برای صف؛ پرس‌وجو از `PlatformDb`-مانند `JobRunner` با تنظیم زمینه‌ی Tenant برای هر کار)؛ یکتا `(tenant_id, dedup_key)` | جانشین `spike_jobs`؛ زمان‌سنج‌های مهلت گردش کار (A-8)؛ پرسش باز ۹ |

### ۵-۷. زیرساخت داخلی (`sys_`)

| جدول | ستون‌های کلیدی | یکتا / ایندکس | منبع |
|---|---|---|---|
| `sys_outbox` | T؛ `event_type`، `schema_version`، `aggregate_type`، `aggregate_id`، `payload JSON`، `occurred_at`، `published_at`، `attempts` | `(published_at, id)` برای انتشار | ARCHITECTURE_BLUEPRINT ۱، D-58 |
| `sys_inbox` | `tenant_id`، `consumer`، `event_id`، `processed_at` | PK `(tenant_id, consumer, event_id)` | مصرف Idempotent (A-7) |
| `sys_idempotency_keys` | T؛ ستون‌ها طبق API_STRATEGY ۶-۲ | یکتا `(tenant_id, principal_id, idem_key)`؛ TTL ۲۴ ساعت | |

### ۵-۸. import-export، reporting، search، localization

- `imx_import_batches` (T، STD؛ `kind` (`legacy_json`، `excel_wbs`، `staff`، `clock`، `xer`)، `status`، `source_file_id`، `source_hash`، `stats JSON`)، `imx_id_map` (T؛ `batch_id →`، `legacy_collection`، `legacy_key`، `target_table`، `target_id`؛ یکتا `(tenant_id, legacy_collection, legacy_key, target_table)`)، `imx_mapping_profiles` (T؛ نگاشت ستون‌های Excel و تنظیمات P6 `pax.p6.*`). بخش ۱۱.
- `reporting`، `search`، `localization`: در Phase 3 جدول ندارند (گزارش از رابط ماژول‌ها؛ Pack در `plat_localization_packs`). جدول‌های بعدی: `rpt_saved_reports`، `srch_index_entries`.

### ۵-۹. audit (پایگاه داده‌ی جدا)

پایگاه داده‌ی `<env>_audit`؛ کاربر `app` فقط `INSERT, SELECT`؛ کاربر `retention` فقط `SELECT, DELETE` (SECURITY ۴-۳ و ۸-۲). بدون FK به پایگاه داده‌ی اصلی؛ نوشتن در همان اتصال و تراکنش MariaDB.

| جدول | ستون‌های کلیدی | کلید / ایندکس |
|---|---|---|
| `aud_events` | `tenant_id`، `id`، `occurred_at`، `actor_kind` (`user`،`staff`،`system`)، `actor_id`، `support_session_id`، `action` (`<module>.<entity>.<verb>`)، `object_module`، `object_type`، `object_id`، `project_id`، `outcome`، `changes JSON` (قبل و بعد؛ R فقط «تغییر کرد»)، `ip`، `request_id`، `seq BIGINT` (ترتیب زنجیره در هر Tenant) | PK `(tenant_id, id)`؛ `(tenant_id, object_type, object_id, occurred_at)`، `(tenant_id, actor_id, occurred_at)`، `(tenant_id, seq)` |
| `aud_platform_events` | `id`، `occurred_at`، `staff_user_id`، `tenant_id NULL`، `action`، `object`، `outcome`، `ip`، `request_id`، `seq` | استثنای بخش ۱-۲ |
| `aud_chain_seals` | `id`، `chain` (`tenant:<id>` یا `platform`)، `from_seq`، `to_seq`، `prev_hash BINARY(32)`، `hash BINARY(32)`، `sealed_at` | یکتا `(chain, to_seq)` |

### ۵-۱۰. «از WORKFLOW_ENGINE» (ادغام‌شده)

همه T، STD (فقط‌افزودنی‌ها بدون `updated_*`)؛ ستون‌ها در WORKFLOW_ENGINE بخش ۱۰: `wf_definitions`، `wf_definition_versions`، `wf_approver_chains`، `wf_approver_chain_members`، `wf_requests`، `wf_request_stages`، `wf_stage_groups`، `wf_stage_group_members` (PK `(tenant_id, group_id, user_id)`)، `wf_tasks`، `wf_actions` (فقط‌افزودنی، `prev_hash`/`hash`)، `wf_delegations`، `wf_authority_rules`، `frm_form_types`، `frm_form_versions`، `frm_submissions`.

FKهای بیرونی آن‌ها: `wf_requests.project_id → core_projects`، `org_unit_id → core_org_units`، `legal_entity_id → core_legal_entities`؛ `frm_submissions.project_id`، `org_unit_id` همان؛ `wf_delegations.project_id`، `org_unit_id` همان. `subject_id` و `subject_module` ارجاع ⇢ به ماژول مالک است. پاسخ به پرسش WORKFLOW_ENGINE درباره‌ی `data`: در Phase 3 فیلدهای `frm_submissions.data` ستون نمی‌شوند؛ فیلد فرمی که برای گزارش لازم است با **ستون تولیدی** (`GENERATED ALWAYS AS (JSON_VALUE(data,'$.x')) STORED`) + ایندکس ارتقا می‌یابد؛ فیلدهای پرکاربرد فرم‌های ماژولی در جدول تایپ‌شده‌ی خود ماژول‌اند (مثلاً `hr_time_requests`).

## ۶. ماژول‌های تجاری

قاعده‌ی مشترک همه‌ی جدول‌های این بخش: T، STD و **S**؛ FK به `core_*` و سرویس‌های مشترک مجاز؛ به ماژول تجاری دیگر فقط ⇢. ستون‌های فهرست‌شده «کلیدی»اند، نه همه‌ی ستون‌ها؛ موجودیت‌هایی که در Phase 0 فقط «Located» شده‌اند با «(ستون‌ها در Phase 6)» مشخص‌اند.

### ۶-۱. project-controls (`pc_`)

```mermaid
erDiagram
  core_projects ||--|| pc_project_settings : "project_id"
  core_projects ||--o{ pc_activities : "project_id"
  pc_activities ||--o{ pc_activities : "parent_id"
  pc_activities ||--o{ pc_activity_relations : "predecessor_id"
  pc_activities ||--o{ pc_activity_relations : "successor_id"
  cal_calendars ||--o{ pc_activities : "calendar_id"
  pc_schedule_runs ||--o{ pc_activity_schedule : "run_id"
  pc_baselines ||--o{ pc_baseline_activities : "baseline_id"
  pc_progress_periods ||--o{ pc_progress_snapshots : "period_id"
  pc_cost_accounts ||--o{ pc_cost_entries : "cost_account_id"
  pc_claims ||--o{ pc_claim_lines : "claim_id"
  pc_delay_events ||--o{ pc_delay_event_activities : "delay_event_id"
  pc_activities }o..o| con_contract_items : "contract_item_ref"
```

| جدول | ستون‌های کلیدی | FK / یکتا / ایندکس | L: و اصلاح |
|---|---|---|---|
| `pc_project_settings` | `project_id`، `data_date`، `must_finish_by`، `out_of_sequence` (`retained_logic`،`progress_override`)، `default_calendar_id`، `critical_float_days` (۰)، `near_critical_days` (۱۰)، `done_threshold` PCT (۰٫۹۹۹۹)، `progress_method` (`dur`،`eq`،`cost`،`fin`)، `phase_weights JSON` (G ۰٫۰۵، E ۰٫۱۰، P ۰٫۵۰، C ۰٫۳۵)، `scope_phases SET('G','E','P','C')`، `cost_currency`، `evm JSON` (`bacSrc`، `bac`، `eac`، `etc`، `advIn`، `accr`)، `engine_version` | یکتا `(tenant_id, project_id)` | `info.mfb`، `info.oos` (C-43)، `info.scope`، `info.ccur`، `info.cpmV`، `pm` (C-60، C-62، C-64)، `evm`؛ D-03 |
| `pc_activities` | `project_id`، `parent_id`، `kind` (`wbs`،`task`،`milestone`)، `milestone_type` (`start`،`finish`)، `sort_key`، `wbs_code`، `code`، `name`، `duration_days INT`، `calendar_id`، `constraint_type` (۹ نوع C-25)، `constraint_date`، `is_alap`، `contract_item_ref` ⇢، `weight_factor`، `responsible_person_id`، `owner_person_id`، `discipline_id`، `phase`، `reference`، `note`، `progress` PCT، `actual_start`، `actual_finish`، `remaining_duration`، `resume_date`، `progress_source` (`manual`،`daily_report`،`import`) | → `core_projects`، `pc_activities`، `cal_calendars`، `core_persons`، `core_disciplines`؛ یکتا `(tenant_id, project_id, code)`؛ ایندکس `(tenant_id, project_id, parent_id, sort_key)` | `tasks[]` (`lvl`، `name`، `ms`، `d`، `it`، `resp`، `ref`، `note`، `owner`، `pct`، `as`، `af`، `dc`، `cal`، `rem`، `res`)؛ D-02 (مدت ≥ ۱ جز مایلستون)؛ WBS = ردیف‌های `kind = wbs` (C-20) |
| `pc_activity_relations` | `project_id`، `predecessor_id`، `successor_id`، `type` (`FS`،`SS`،`FF`،`SF`)، `lag_days INT`، `lag_months INT` | → `pc_activities` ×۲؛ یکتا `(tenant_id, predecessor_id, successor_id)` | `tasks[].pr[]` (`t`، `lag`)؛ FSM ← `lag_months` (D-05)؛ حلقه هنگام ذخیره رد (D-01) |
| `pc_schedule_runs` | `project_id`، `data_date`، `engine_version`، `inputs_hash`، `finish_date`، `forecast_finish`، `status` | ایندکس `(tenant_id, project_id, created_at)` | خروجی `cpmNow` (C-40..C-44) |
| `pc_activity_schedule` | `run_id`، `activity_id`، `es`، `ef`، `ls`، `lf`، `total_float`، `free_float`، `fc_start`، `fc_finish`، `fc_float`، `is_critical` | یکتا `(tenant_id, run_id, activity_id)` | مشتق قابل بازسازی (بخش ۱-۱۳) |
| `pc_baselines` / `pc_baseline_activities` | `project_id`، `baseline_no`، `name`، `is_current`، `approved_at`، `change_request_id` / `baseline_id`، `activity_id`، `start`، `finish`، `duration_days`، `weight_revenue` MONEY، `weight_cost` MONEY | یکتا `(tenant_id, project_id, baseline_no)` | `baseline` (C-35)؛ وزن‌ها با «بزرگ‌ترین باقی‌مانده» گرد و ذخیره (C-31، D-11) |
| `pc_progress_periods` / `pc_progress_snapshots` | `project_id`، `cut_off_date`، `status` (`open`،`closed`)، `forecast_finish`، SNAP (`planned_pct`، `actual_pct`) / `period_id`، `activity_id`، `progress`، `planned_pct`، `actual_start`، `actual_finish` | یکتا `(tenant_id, project_id, cut_off_date)` | `hist[]`، قطعه‌ی `prog`؛ D-07، D-08 |
| `pc_progress_weights` | `project_id`، `level` (`phase`،`unit`)، `key`، `weight` PCT | یکتا `(tenant_id, project_id, level, key)` | C-60، C-61 |
| `pc_mto_items` | `project_id`، `code`، `title`، `unit_id`، `quantity` QTY، `activity_id`، `discipline_id`، `waste_allowance` PCT (۰٫۰۳) | یکتا `(tenant_id, project_id, code)` | `qty[]` (MTO، `q.task`)؛ مقدار انجام‌شده مشتق از گزارش‌ها؛ `xWhBal` |
| `pc_cost_categories` | `project_id NULL`، `code`، `name`، `fin_cost_element_ref` ⇢ | یکتا `(tenant_id, project_id, code)` | `fin.cats[]` (۶ دسته) |
| `pc_cost_accounts` | `project_id`، `parent_id`، `code`، `name`، `category_id`، `budget` MONEY، `etc_manual` MONEY | یکتا `(tenant_id, project_id, code)` | `cbs[]`؛ EAC = واقعی + ETC (procurement §3.3) |
| `pc_cost_entries` | `project_id`، `cost_account_id`، `entry_date`، `description`، FX، `source_module`، `source_type`، `source_ref` ⇢، `commitment_ref` ⇢، `partner_id`، `is_manual` | یکتا `(tenant_id, source_module, source_type, source_ref)`؛ ایندکس `(tenant_id, project_id, entry_date)` | `costs[]` (`src`: `hr`، `sst`، `scadv`، دستی)؛ با Finance فعال، Projection رویدادهای `fin` (یک منبع، D-27)، بدون آن ورود دستی |
| `pc_resource_estimates`، `pc_overhead_items` | (ستون‌ها در Phase 6) | | `res[]`، `oh[]` (غذا، خوابگاه، سرویس، PPE) |
| `pc_project_targets` | `project_id`، `kind`، `value`، `note` (ستون‌ها در Phase 6) | | `targets[]`، صفحه‌ی «مبنا، اهداف و مفروضات» |
| `pc_change_requests` | NUM، WF، `project_id`، `title`، `kind`، `impact_days`، `impact_amount` MONEY، `baseline_id`، `contract_variation_ref` ⇢ (ستون‌های دیگر در Phase 6) | | `chg[]`؛ درخواست `mga` نوع `chg` (workflow §5) |
| `pc_risks` | (ستون‌ها در Phase 6) | | `risk` |
| `pc_delay_events` / `pc_delay_event_activities` | NUM، `project_id`، `title`، `start_date`، `end_date`، `days`، `cause`، `responsible_party`، `notice_date`، `letter_ref` ⇢ / `activity_id`، `added_days` | | `delays[]`؛ اثر فرضی C-29b |
| `pc_claims` / `pc_claim_lines` / `pc_claim_submissions` | `project_id`، `notice_days`، `payment_days`، `overhead_pct`، `profit_pct`، `finance_rate`، `productivity_pct` (PCT) / `claim_id`، `head_code`، `amount` / NUM، WF، `submitted_at`، SNAP | | `claim` (`notifDays`، `payDays`، `ohPct`، `profPct`، `finRate`، `prodPct`، `heads[10]`، `ded[]`)، `clmSubs[]`؛ درصدها کسر |
| `pc_lookahead_plans` | (ستون‌ها در Phase 6) | | `la`، `ppc` |
| `pc_org_positions` | `project_id`، `parent_id`، `title`، `person_id` | | `org` (چارت سازمانی پروژه) |

### ۶-۲. site (`site_`)

```mermaid
erDiagram
  site_report_units ||--o{ site_daily_reports : "report_unit_id"
  site_report_units ||--o{ site_report_unit_members : "report_unit_id"
  site_daily_reports ||--o{ site_report_work_lines : "report_id"
  site_report_work_lines ||--o{ site_report_crew_members : "work_line_id"
  site_daily_reports ||--o{ site_report_attendance : "report_id"
  site_daily_reports ||--o{ site_report_equipment : "report_id"
  site_daily_reports ||--o{ site_report_deliveries : "report_id"
  site_daily_reports ||--o{ site_report_document_progress : "report_id"
  site_daily_reports ||--o{ site_report_completed_activities : "report_id"
  site_daily_reports ||--o{ site_report_procurement_progress : "report_id"
  site_daily_reports ||--o{ site_report_stoppages : "report_id"
  site_daily_reports ||--o{ site_report_addenda : "report_id"
  site_work_items ||--o{ site_report_work_lines : "work_item_id"
  core_persons ||--o{ site_report_attendance : "person_id"
  site_report_work_lines }o..o| pc_mto_items : "mto_item_ref"
  site_report_document_progress }o..o| eng_documents : "document_ref"
```

| جدول | ستون‌های کلیدی | FK / یکتا / ایندکس | L: و اصلاح |
|---|---|---|---|
| `site_settings` | `project_id NULL`، `org_unit_id NULL`، `lock_date` | یکتا روی Scope | `P.lock.date` (workflow §7) |
| `site_report_units` / `site_report_unit_members` | S، `phase`، `discipline_id`، `key` (`PH.DC`) / `report_unit_id`، `user_id`، `role` (`reporter`،`approver`) | یکتا `(tenant_id, project_id, key)` | `dr`، `drTag`؛ `acl.people[uid].rp/ap` (07:4766)؛ H-53: گزارش با زمینه‌ی واحد سازمانی هم مجاز |
| `site_daily_reports` | S، WF، `report_unit_id`، `report_date DATE`، `seq`، `author_user_id`، `status` (`draft`،`submitted`،`approved`،`returned`،`cancelled`)، `revision INT`، `submitted_at`، `approved_at`، `approved_revision` | یکتا `(tenant_id, report_unit_id, report_date, seq)`؛ ایندکس `(tenant_id, project_id, report_date)`، `(tenant_id, status, report_date)` | `u/<author>/rep/<pid_date_unit[_n]>` (`st`، `rev`، `sentAt`)؛ تأیید `u/<approver>/apr` ← `wf_actions`؛ تأییدشده فقط‌خواندنی |
| `site_report_work_lines` | `report_id`، `line_no`، `work_item_id` (همان ماژول) یا `mto_item_ref` ⇢، `activity_ref` ⇢، `quantity` QTY، `execution_kind` (`own`،`subcontract`)، `subcontract_ref` ⇢، `subcontract_line_ref` ⇢، `stage_index`، `man_days` QTY، `is_piece_work` | ایندکس `(tenant_id, report_id)`، `(tenant_id, work_item_id)` | `r.wk[]` (`w`، `q`، `v`، `ex`، `sb`، `sn`، `fm`، `hp[]`)، `r.scw[]` (`sb`، `ln`، `sg`، `v`، `n`)، `r.ktr[]` |
| `site_report_crew_members` | `work_line_id`، `person_id`، `role` (`foreman`،`helper`)، `hours` | → `core_persons` | `fm`، `hp[]` |
| `site_report_attendance` | `report_id`، `person_id`، `kind` (`crew`،`other`،`office`)، `status` (`P`،`A`،`L`،`M`)، `hours` QTY | یکتا `(tenant_id, report_id, person_id, kind)` | `r.ind[]`، `r.ofc[]` (`p`، `st`، `h`)؛ D-64 ساعت مبنا |
| `site_report_equipment` | `report_id`، `equipment_ref` ⇢، `work_hours`، `idle_hours` (ستون‌های دیگر در Phase 6) | | `r.eq` |
| `site_report_deliveries` | `report_id`، `mto_item_ref` ⇢، `quantity`، `po_ref` ⇢ | | `r.dv[]` (`q`، `v`) |
| `site_report_document_progress` | `report_id`، `document_ref` ⇢، `stage_key`، `revision`، `by_text` | | `r.dk[]` (`d`، `stg`، `rev`، `by`) |
| `site_report_completed_activities` | `report_id`، `activity_ref` ⇢ | یکتا `(tenant_id, report_id, activity_ref)` | `r.dn[]` |
| `site_report_procurement_progress` | `report_id`، `procurement_item_ref` ⇢، `stage_key` | | `r.pk[]` |
| `site_report_stoppages` | `report_id`، `category`، `hours` QTY، `activity_ref` ⇢، `note` | | `r.stp[]` (`cat`، `h`، `t`، `note`؛ علت و ساعت اجباری 07:5218) |
| `site_report_addenda` | `report_id`، `author_user_id`، `note`، `created_at`؛ عکس با `doc_links` | | `r.add`، `P.drx[author|key]` (حداکثر ۴ عکس) |
| `site_report_employer_changes` | (ستون‌ها در Phase 6) | | لایه‌ی `cl` گواهی کارفرما |
| `site_work_items` | `project_id`، `number`، `title`، `unit_id`، `quantity`، `activity_ref` ⇢، `discipline_id`، `weight`، `material`، `is_active` | یکتا `(tenant_id, project_id, number)` | `cw[]` (`id`، `no`، `ti`، `u`، `q`، `t`، `dc`، `w`، `mat`، 07:5704) |
| `site_store_movements` | S، NUM، `movement_date`، `kind` (`receipt`،`issue`،`return`،`waste`)، `mto_item_ref` ⇢، `quantity`، `recipient_text`، `source_ref` ⇢ (رسید خرید یا گزارش) | ایندکس `(tenant_id, project_id, mto_item_ref, movement_date)` | `wh[]` (`k`، `q`، `qty`، `to`، `ref`)؛ ورود از `dv` |
| `site_welfare_services` | (ستون‌ها در Phase 6) | | `svc` (H-54) |

### ۶-۳. engineering (`eng_`)

ستون‌های MDR در Phase 0 فقط از `drApply` دیده شده (`d.t` اتصال به فعالیت، مجموعه‌ی مراحل `est`/`cst`)؛ بقیه در Phase 6.

| جدول | ستون‌های کلیدی | FK / یکتا | L: |
|---|---|---|---|
| `eng_document_packages` | `project_id`، `code`، `title` | یکتا `(tenant_id, project_id, code)` | صفحه‌ی `pkg` |
| `eng_documents` | `project_id`، `doc_number`، `title`، `discipline_id`، `doc_type`، `package_id`، `stage_set_key`، `activity_ref` ⇢، `current_revision`، `current_stage_key`، `weight`، `planned_first_issue` | یکتا `(tenant_id, project_id, doc_number)` | `mdr[]`، `docs[]` |
| `eng_progress_stage_sets` / `eng_progress_stages` | `project_id`، `set_key`، `version_no`، `effective_date` / `set_id`، `stage_key`، `title`، `weight` PCT، `seq`، `replaces_stage_key` | یکتا `(tenant_id, project_id, set_key, version_no)` | `stvR(P).L` (نسخه‌های مراحل با `ch`، `map`؛ 07:4850) |
| `eng_document_revisions` | `document_id`، `revision`، `purpose`، `issued_at`، `transmittal_id`، `review_code`، `review_status`، `returned_at` | یکتا `(tenant_id, document_id, revision)` | `rdocs`، «ویرایش‌ها و CRS» |
| `eng_transmittals` / `eng_transmittal_items` | NUM، WF، `project_id`، `direction`، `partner_id`، `sent_date`، `due_date` / `transmittal_id`، `revision_id` | | فرم `tr` (مهلت ۷ روز)؛ ارسال ← «صادرشده برای بررسی» (08:740) |
| `eng_rfis` | NUM، WF، `project_id`، `subject`، `question`، `due_date`، `answer`، `status` | | فرم `rf` |
| `eng_submittals` | NUM، WF، `project_id`، `kind` (`material_approval`،`method_statement`،`schedule`)، `revision`، `due_date`، `status` | | فرم‌های `ma`، `mt`، `sp` |
| `eng_comments` | `revision_id`، `comment_no`، `text`، `originator_partner_id`، `response`، `status` | | CRS و نظرات کارفرما |

### ۶-۴. procurement (`prc_`)

```mermaid
erDiagram
  core_business_partners ||--o| prc_supplier_profiles : "partner_id"
  prc_items ||--o{ prc_item_lots : "procurement_item_id"
  prc_purchase_requests ||--o{ prc_purchase_request_lines : "purchase_request_id"
  prc_items ||--o{ prc_rfqs : "procurement_item_id"
  prc_rfqs ||--o{ prc_rfq_invitations : "rfq_id"
  prc_rfqs ||--o{ prc_quotations : "rfq_id"
  prc_quotations ||--o{ prc_quotation_lots : "quotation_id"
  prc_rfqs ||--o| prc_evaluations : "rfq_id"
  prc_evaluations ||--o{ prc_award_lines : "evaluation_id"
  prc_evaluations ||--o{ prc_purchase_orders : "evaluation_id"
  prc_purchase_orders ||--o{ prc_po_lines : "purchase_order_id"
  prc_purchase_orders ||--o{ prc_po_revisions : "purchase_order_id"
  prc_purchase_orders ||--o{ prc_po_milestones : "purchase_order_id"
  prc_purchase_orders ||--o{ prc_goods_receipts : "purchase_order_id"
  prc_goods_receipts ||--o{ prc_goods_receipt_lines : "goods_receipt_id"
  prc_purchase_orders }o..o| fin_commitments : "commitment_ref"
```

| جدول | ستون‌های کلیدی | FK / یکتا | L: و اصلاح |
|---|---|---|---|
| `prc_settings` | S، `min_quotations` (۳)، `validity_days` (۷)، `evaluation_days` (۱۰)، `process_end` (`sub`،`apr`،`po`،`dlv`) | | `prc.cfg` |
| `prc_supplier_profiles` | `partner_id`، `groups JSON`، `rating TINYINT` (۱–۵)، `approval_status` (`ok`،`pending`،`inactive`،`blacklisted`)، `categories JSON`، `goods JSON`، `brands JSON`، `source JSON` | → `core_business_partners`؛ یکتا `(tenant_id, partner_id)` | `vnd/<id>` (`grp`، `rate`، `st`، `role[]`، `cat[]`، `goods[]`، `brands[]`، `src`، `prj[]`)؛ `prc.vnd[]` ادغام |
| `prc_items` / `prc_item_lots` | `project_id`، `number`، `title`، `wbs_activity_ref` ⇢، `mto_item_ref` ⇢، `discipline_id`، `wbs_mapping JSON`، `is_excluded`، `spec_description`، `standard`، `quantity`، `unit_id`، `need_date`، `spec_approved` / `item_id`، `description`، `standard`، `quantity`، `unit_id` | یکتا `(tenant_id, project_id, number)` | `pit[]` (`no`، `ti`، `g`، `q`، `dc`، `m`)، `prc.r[pit].spec` (`d`، `std`، `qty`، `u`، `need`، `ok`، `L[]`)، `pitIgn[]` (پرسش باز ۵)؛ `log[]` ← Audit |
| `prc_purchase_requests` / `prc_purchase_request_lines` | S، NUM، WF، REV، `urgency`، `need_date`، `reason`، `cost_account_ref` ⇢، `procurement_item_id`، `currency`، `estimated_amount` MONEY / `item_text`، `spec`، `quantity`، `unit_id`، `unit_price`، `amount`، `note` | | فرم `pr` (`f{u, need, urg, why, cur, cbs, pit}`، `r.it[]`)؛ نوع گردش `pr` |
| `prc_rfqs` / `prc_rfq_invitations` | S، NUM، `procurement_item_id`، `issue_date`، `due_date`، `status` / `rfq_id`، `partner_id`، `letter_ref` ⇢، `sent_date`، `due_date`، `lot_ids JSON` | | `r.rfq[]` (`v`، `lt`، `dt`، `due`، `no`، `ln[]`) |
| `prc_quotations` / `prc_quotation_lots` | `rfq_id`، `partner_id`، `quote_no`، `quote_date`، `validity_days`، `technical_compliance` (`ok`،`dev`،`no`)، `currency`، `total_amount` MONEY، `discount`، `vat_mode` (`ex`،`in`،`na`)، `advance_pct`، `credit_terms JSON`، `retention_pct`، `retention_days`، `delivery`، `transport`، `warranty`، `vendor_score`، `nonconformities JSON`، `is_alternative`، `manual_scores JSON`، `all_or_none` / `lot_id`، `unit_price`، `compliance` | | `r.quo[]` (`tc`، `cur`، `amt`، `lp{}`، `lc{}`، `disc`، `vat`، `adv`، `cr`، `ret`، `dlv`، `tr`، `war`، `vr`، `nc[]`، `alt`، `ms{}`، `npen`، `aon`)؛ همسان‌سازی `prqQ` |
| `prc_evaluations` / `prc_award_lines` | WF، `rfq_id`، `weights JSON`، `fx_rates JSON` (نرخ دستی هر بسته)، SNAP (امتیازها)، `recommended_quotation_id`، `recommendation_reason`، `employer_submission_no`، `employer_decision` (`k`، `aw`، `dt`، `no`، `lt`) / `evaluation_id`، `lot_id`، `quotation_id`، `quantity` | | `r.ev`، `r.sub`، `r.dec`، `prcEval`؛ گردش `prq` (نتیجه‌ی استعلام) |
| `prc_purchase_orders` | S، NUM، WF، REV، `partner_id`، `purchase_request_id`، `procurement_item_id`، `evaluation_id`، `title`، `incoterms`، `origin`، `cost_account_ref` ⇢، FX، `total_amount`، `selection_reason`، `commitment_ref` ⇢، `status` (`draft`،`approved`،`issued`،`closed`،`cancelled`) | | `po[]` (`no`، `pr`، `pit`، `vid`، `amt`، `cur`، `fx`، `cbs`، `selWhy`، `inco`، `org`، `cmt`، `rel`)؛ D-75 (یک زنجیره)، D-79 (قفل پس از تأیید) |
| `prc_po_lines`، `prc_po_revisions`، `prc_po_milestones`، `prc_po_vendor_documents` | `item_text`، `spec`، `quantity`، `unit_id`، `unit_price` / `revision_no`، `snapshot JSON`، `reason` / `milestone_key` (`po`،`vdr`،`fat`،`ship`،`port`،`clr`،`site`)، `planned_date`، `actual_date` / `doc_no`، `title`، `revision`، `status`، `due_date` | یکتا `(tenant_id, purchase_order_id, milestone_key)` | `items[]`، `ms{}`، `vdr[]`؛ `quotes[]` روی سفارش ← `prc_quotations` (D-75) |
| `prc_goods_receipts` / `prc_goods_receipt_lines` | S، NUM، `purchase_order_id`، `kind` (`receipt`،`return`)، `receipt_date`، `bill_of_lading`، `note` / `po_line_id`، `quantity`، `accepted`، `rejected`، `note` | | `grn[]` (`GRN-nnn`، `bl`، `lines[]{i, qty, acc, rej}`)؛ برگشتی D-79؛ رویداد `procurement.goods.received` |

### ۶-۵. contracts (`con_`)

```mermaid
erDiagram
  con_contracts ||--o{ con_contract_amendments : "contract_id"
  con_contracts ||--o{ con_payment_sections : "contract_id"
  con_payment_sections ||--o{ con_contract_items : "section_id"
  con_contract_items ||--o{ con_item_milestones : "contract_item_id"
  con_contract_items ||--o| con_item_instalment_plans : "contract_item_id"
  con_contract_items ||--o{ con_boq_lines : "contract_item_id"
  con_boq_lines ||--o{ con_boq_work_links : "boq_line_id"
  con_contracts ||--o{ con_terms_lines : "contract_id"
  con_payment_sections ||--o{ con_statements : "section_id"
  con_statements ||--o{ con_statement_revisions : "statement_id"
  con_statement_revisions ||--o{ con_statement_lines : "revision_id"
  con_statement_revisions ||--o{ con_statement_deductions : "revision_id"
  con_contracts ||--o{ con_disputes : "contract_id"
  con_disputes ||--o{ con_dispute_resolutions : "dispute_id"
  con_contracts ||--o{ con_variations : "contract_id"
  con_boq_work_links }o..o| site_work_items : "work_item_ref"
  con_statements }o..o| fin_sales_invoices : "sales_invoice_ref"
```

| جدول | ستون‌های کلیدی | FK / یکتا | L: و اصلاح |
|---|---|---|---|
| `con_contracts` | S (`project_id NULL`)، NUM، REV، `title`، `client_partner_id`، `consultant_partner_id`، `contract_type` (`lump_sum`،`unit_rate`،`mixed`،`milestone`)، `billing_structure`، `currency`، `currency_mode`، `contract_amount` MONEY، `signed_date`، `start_date`، `duration_months`، `defects_liability_months` (۱۲)، `advance_pct`، `retention_pct` (۰٫۰۵)، `retention_cap_pct`، `retention_release JSON`، `target_margin` PCT (۰٫۱۵)، `status` (`draft`،`signed`،`active`،`closed`،`void`) | → `core_business_partners` ×۲ | `info.contractNo`، `employer`، `consultant`، `currency`، `curMode`، `execDays`، `maintMonths`؛ `fin.margin`، `fin.advancePct`، `fin.ctype` (فقط برچسب)، `fin.ipc`؛ H-10؛ D-20 (سقف و برنامه‌ی آزادسازی سپرده) |
| `con_contract_amendments` | `contract_id`، `amendment_no`، `amount_change`، `days_change`، `effective_date`، WF | | |
| `con_payment_sections` | `contract_id`، `code`، `title`، `number_series_id` | یکتا `(tenant_id, contract_id, code)` | «بخش پرداخت» با شماره‌گذاری خود (C-70) |
| `con_contract_items` | `contract_id`، `section_id`، `code`، `title`، `reference`، FX (مبلغ)، `budget` MONEY، `share` PCT، `payment_basis` (`pct`،`boq`،`cl`،`ins`،`prc`)، `is_boq_derived`، `is_active` | یکتا `(tenant_id, contract_id, code)` | `items[]` (`code`، `title`، `ref`، `amount`، `cur`، `orig`، `rate`)؛ C-30، C-70؛ مجموع سهم = ۱ (الگوی EPC: PM ۰٫۰۵ …) |
| `con_item_milestones` | `contract_item_id`، `title`، `calc_mode` (`fixed`،`rate_of_base`)، `amount`، `rate` PCT، `base_amount`، `source_kind` (`manual`،`procurement_fee`)، `procurement_item_ref` ⇢، `closed_on DATE` | | C-73؛ حق‌الزحمه‌ی خرید `prcFeeLines` (08:2979) |
| `con_item_instalment_plans` | `contract_item_id`، `count`، `interval_months`، `start_basis` (`activity_finish`،`manual`)، `start_activity_ref` ⇢، `start_date` | | C-74 (ماه شمسی ← تقویم مالی شرکت، D-13) |
| `con_boq_lines` | `contract_id`، `contract_item_id NULL`، `code`، `title`، `unit_id`، `unit_text`، `quantity` QTY، `unit_rate` MONEY، `currency`، `fx_rate` RATE (ثابت)، `is_active` | یکتا `(tenant_id, contract_id, code)` | `boq[]` (`id = 'bq'+7` ← `imx_id_map`، `code`، `ti`، `u`، `q`، `r`، `cur`، `fx`، `it`)؛ D-28، D-26 |
| `con_boq_work_links` | `boq_line_id`، `work_item_ref` ⇢، `factor DECIMAL(24,10)` (> ۰) | یکتا `(tenant_id, boq_line_id, work_item_ref)` | `boq[].w[]` (`c`، `f`) |
| `con_terms_lines` | `contract_id`، `section_id NULL`، `kind_code` (`vat`،`adv`،`ins`،`ret`،`pen`،`oth`،`add`)، `calc_mode` (`pct`،`fixed`)، `value`، `cap` | | `fin.lines[]`؛ کد نوع صریح به‌جای عنوان فارسی (D-27، D-59)؛ ارزش افزوده از موتور مالیات (D-21) |
| `con_statements` | NUM، WF، `contract_id`، `section_id`، `period_from`، `period_to`، `status` (`draft`،`submitted`،`under_review`،`approved`،`paid`،`void`)، `is_auto`، `frozen_at`، `review_stage TINYINT`، `current_revision_id`، `approved_revision_id`، `letter_no`، `archive_no`، `form_no`، `form_date`، SNAP (`gross`، `adjustments`، `base`، `additions`، `deductions`، `advance_recovery`، `net` MONEY)، `sales_invoice_ref` ⇢ | یکتا `(tenant_id, section_id, number)`؛ ایندکس `(tenant_id, contract_id, period_to)` | `stmts[]` (`no`، `from`، `to`، `status`، `auto`، `frz`، `wf`)؛ C-71..C-79؛ ثابت‌سازی بخش انتقال وضعیت (D-29)؛ پرداخت‌ها از `fin_receipts` |
| `con_statement_revisions` | `statement_id`، `revision_no`، `kind` (`internal`،`submitted`،`approved`)، `status`، `doc_date`، `ref`، `form_no`، `form_date`، `form_net`، `form_note`، `pricing_mode` (`priced`،`net`)، SNAP (`total`، `gross`، `vat`، `deduction_total`، `net`، `mismatch`، `diff`)، `saved_at` | یکتا `(tenant_id, statement_id, revision_no)` | `s.sub` (`at`، `by`، `date`، `ref`، `rows`، `total`)، `s.apr2`، `s.subOld`، `s.pbLive` (پشتیبان اعمال) |
| `con_statement_lines` | `revision_id`، `line_key` (`bq:`،`it:`،`adj:`،`new:`)، `kind` (`boq`،`item`،`adjustment`،`new_item`)، `contract_item_id`، `boq_line_id`، `title`، `unit_text`، `contract_qty`، `rate`، `prev_cum_qty`، `cum_qty`، `cum_pct` PCT، `reported_cum_qty`، `approved_cum_qty`، `cum_amount` MONEY، `period_amount` MONEY، `submitted_rate`، `submitted_cum_qty`، `submitted_amount`، `is_manual`، `row_status` (`none`،`rej`،`rate`،`full`،`part`،`inc`)، `note` | یکتا `(tenant_id, revision_id, line_key)` | `s.pcts`، `s.bq`، `s.bqa`، `s.pm`، `s.cx`، `s.adj`، ردیف‌های `apr2` (`k`، `code`، `cq`، `sRate`، `sCum`، `sAmt`، `prevQ`، `cumQ`، `rate`، `st`)؛ تجمعی گردشده و ذخیره (D-22)؛ تجمعی قبلی = تأییدی (D-51)؛ نرخ تأییدی ماندگار (D-25) |
| `con_statement_deductions` | `revision_id`، `kind_code`، `title`، `calc_mode`، `value`، `amount` MONEY | | `lines` صورت‌وضعیت، `apr2.ded[]` (`adv`،`ins`،`ret`،`pen`،`oth`،`vat`) |
| `con_disputes` / `con_dispute_resolutions` | `contract_id`، `origin_statement_id`، `section_id`، `line_key`، `type` (`quantity`،`rate`،`deduction`)، `amount`، `quantity`، `reason`، `note`، `status` (`open`،`review`،`resubmitted`،`approved`،`done`،`closed`)، `written_off` MONEY، `is_auto` / `dispute_id`، `statement_id`، `amount`، `resolved_on` | ایندکس `(tenant_id, contract_id, line_key, type, status)` | `P.pbD` (`sid`، `sec`، `k`، `code`، `type`، `amt`، `q`، `st`، `res[]`، `woff`، `hist[]`)؛ `pbRec` |
| `con_variations` | NUM، WF، `contract_id`، `kind` (`variation`،`site_instruction`)، `title`، `amount_change`، `days_change`، `status`، `change_request_ref` ⇢ | | `ctr:vo/si`، فرم `si`؛ D-24 (عبور از مقدار قرارداد فقط با تغییر) |
| `con_handovers` | WF، `contract_id`، `kind` (`provisional`،`final`)، `requested_on`، `accepted_on`، `status` | | فرم `pa` |
| `con_estimates` / `con_estimate_lines` / `con_rate_library_items` | (ستون‌ها در Phase 6) | | `creg:est`، `est.js`، `E.lib` (H-12) |

### ۶-۶. subcontracts (`sub_`)

```mermaid
erDiagram
  sub_subcontracts ||--o{ sub_amendments : "subcontract_id"
  sub_subcontracts ||--o{ sub_lines : "subcontract_id"
  sub_lines ||--o{ sub_line_stages : "line_id"
  sub_subcontracts ||--o{ sub_work_item_rates : "subcontract_id"
  sub_subcontracts ||--o{ sub_advance_instalments : "subcontract_id"
  sub_subcontracts ||--o{ sub_deduction_rules : "subcontract_id"
  sub_lines ||--o{ sub_work_measurements : "line_id"
  sub_subcontracts ||--o{ sub_statements : "subcontract_id"
  sub_statements ||--o{ sub_statement_lines : "statement_id"
  sub_statements ||--o{ sub_statement_adjustments : "statement_id"
  sub_statements ||--o{ sub_statement_discrepancies : "statement_id"
  sub_statements ||--o{ sub_statement_revisions : "statement_id"
  sub_subcontracts ||--o{ sub_ledger_entries : "subcontract_id"
  sub_subcontracts ||--o| sub_settlements : "subcontract_id"
  sub_work_measurements }o..o| site_report_work_lines : "source_ref"
```

| جدول | ستون‌های کلیدی | FK / یکتا | L: و اصلاح |
|---|---|---|---|
| `sub_subcontracts` | S، NUM، REV، WF، `partner_id`، `discipline_id`، `scope`، `provides_food_lodging`، `is_active`، `contract_date`، `contract_type`، `currency`، `amount` MONEY، `duration_days`، `retention_pct` (۰٫۰۵)، `retention_cap_pct`، `insurance_pct`، `vat_applicable`، `tax_code_ref` ⇢، `advance_pct`، `advance_recovery_pct`، `advance_mode`، `advance_guarantee_ref` ⇢، `per_statement_cap` MONEY، `lifecycle`، `settlement_mode`، `is_internal_equipment`، `terms JSON`، `status` (`draft`،`signed`،`closed`،`void`) | → `core_business_partners` | `subs[]` (`n`، `no`، `dc`، `scope`، `oh`، `act`، `retP`، `cd`، `advPct`، `advRp`، `amt`، `cur`، `ie`) و `creg.list` نوع `SC` (`party`، `days`، `insP`، `vatOn`، `vatP`، `ctyp`، `cap`، `advMode`، `advG`، `life`، `settle`)؛ `pmN`، `ctrM`، `reqU` در `terms` تا تحلیل Phase 6؛ دو منبع یکی می‌شوند (D-27)؛ D-54 |
| `sub_amendments` | `subcontract_id`، `amendment_no`، `amount_change`، `days_change`، WF | | `amd[]`؛ مبلغ مؤثر `crEff` |
| `sub_lines` / `sub_line_stages` / `sub_line_activities` | `subcontract_id`، `title`، `kind` (`unit`،`lump_sum`)، `unit_id`، `quantity`، `rate` MONEY (**C**)، `quantity_factor` / `line_id`، `seq`، `name` / `line_id`، `activity_ref` ⇢ | | `ln[]` (`ti`، `ty`، `u`، `q`، `t[]`، `st[]`)، `creg.rows[]` (`rate`، `qf`)؛ نرخ از `hrw.d.sl` (دسته‌ی محرمانه به‌جای سند جدا) |
| `sub_work_item_rates` | `subcontract_id`، `work_item_ref` ⇢، `rate` MONEY (**C**) | یکتا `(tenant_id, subcontract_id, work_item_ref)` | `hrw.d.sr[subId][cwId]` |
| `sub_advance_instalments` | `subcontract_id`، `amount`، `due_date`، `condition`، `status` (`plan`،`requested`،`approved`،`paid`)، `payment_request_ref` ⇢ | | `advQ[]`؛ جمع = پیش‌پرداخت ± ۰٫۵ (07:28226) |
| `sub_deduction_rules` | `subcontract_id`، `name`، `group_code`، `calc_mode` (`pct`،`amount`)، `value`، `base` (`gross`،`gross_adds`،`net`)، `cap`، `release_rule` | | `ded[]` (`n`، `g`، `m`، `v`، `b`، `cap`، `rel`)، `dedH[]` ← نسخه |
| `sub_work_measurements` | `subcontract_id`، `line_id`، `stage_index`، `work_item_ref` ⇢، `measured_on`، `quantity`، `man_days`، `source` (`daily_report`،`manual`،`import`)، `source_ref` ⇢ | یکتا `(tenant_id, source, source_ref, line_id)` | `r.wk[]` با `ex = 'sub'`، `r.scw[]`؛ از رویداد `site.report.approved` |
| `sub_statements` | NUM، WF، `subcontract_id`، `period_from`، `period_to`، `claimed_man_days`، `status`، `contractor_statement_no`، `contractor_statement_date`، `received_at`، `claimed_gross`، `is_informal`، `contractor_confirmed_at`، `sent_at`، `retention_pct`، `advance_recovery_pct`، `advance_manual`، SNAP کاور (`gross`، `additions`، `penalties`، `contract_deductions`، `advance_recovered`، `retention`، `insurance`، `vat`، `payable`)، `payment_request_ref` ⇢، `purchase_invoice_ref` ⇢، `result_letter_ref` ⇢ | یکتا `(tenant_id, subcontract_id, number)` | `sst[]` (`no SC-nnn`، `from`، `to`، `md`، `st`، `ap{}`، `cno`، `cdate`، `rcv`، `claim`، `inf`، `cok`، `snd`، `retP`، `advP`، `advM`، `cov`، `prq`، `sinv`، `ltr`)؛ `sstVoid[]` ← `status = void`؛ یک موتور (D-50) |
| `sub_statement_lines` | `statement_id`، `line_id NULL`، `work_item_ref NULL`، `submitted_qty`، `approved_qty`، `rate` (ثابت در تأیید)، `amount`، `is_manual` | | `lr[]` (`ln`، `q`، `rate`، `m`، `rb`)، `rows[]` مدل قدیمی؛ تجمعی قبلی = تأییدی (D-51) |
| `sub_statement_adjustments` | `statement_id`، `kind` (`deduction`،`penalty`،`addition`)، `type_code`، `name`، `amount` | | `dl[]` (`SST_DED`)، `xl[]` (دفتر قراردادها) |
| `sub_statement_discrepancies` | `statement_id`، `line_key`، `ruling`، `reason`، `ref_no`، `ruled_on`، `quantity` | | `disc{}` (scx2) |
| `sub_statement_revisions` | `statement_id`، `revision_no`، `cover JSON` (SNAP)، `reason` | | `covH[]` |
| `sub_ledger_entries` | `subcontract_id`، `entry_date`، `kind` (`advance_paid`،`advance_recovered`،`retention_held`،`retention_released`،`insurance_held`،`insurance_released`،`deposit_held`،`deposit_released`،`on_account`،`payment`،`settlement`)، `amount` MONEY، `statement_id`، `source_ref` ⇢، `note` | ایندکس `(tenant_id, subcontract_id, entry_date)` | `rel[]`، `hqOnAcc[]`، `scAdvMap`، `scxLedger` (07:29072)؛ هزینه‌های `scadv_*`، `sst_*`، `setl_*` |
| `sub_settlements` | WF، `subcontract_id`، SNAP (۱۴ شاخص)، `settled_on`، `offset_voucher_ref` ⇢ | یکتا `(tenant_id, subcontract_id)` | `setl`، `setlH[]` |
| `sub_settings` | S، `contracts_office_step`، `flow JSON` | | `sstFlow` (`cp`، `cpBy`، `lgl`) |

### ۶-۷. finance (`fin_`)

```mermaid
erDiagram
  core_legal_entities ||--|| fin_ledger_settings : "legal_entity_id"
  core_legal_entities ||--o{ fin_fiscal_years : "legal_entity_id"
  fin_fiscal_years ||--o{ fin_periods : "fiscal_year_id"
  fin_accounts ||--o{ fin_accounts : "parent_id"
  fin_detail_groups ||--o{ fin_detail_accounts : "group_id"
  fin_accounts ||--o{ fin_account_detail_rules : "account_id"
  fin_event_types ||--o{ fin_operations : "event_type_id"
  fin_operations ||--o| fin_vouchers : "voucher_id"
  fin_vouchers ||--o{ fin_voucher_lines : "voucher_id"
  fin_accounts ||--o{ fin_voucher_lines : "account_id"
  fin_detail_accounts ||--o{ fin_voucher_lines : "detail1_id..detail4_id"
  fin_commitments ||--o{ fin_commitment_plan_lines : "commitment_id"
  fin_commitments ||--o{ fin_payment_requests : "commitment_id"
  fin_purchase_invoices ||--o{ fin_payment_requests : "purchase_invoice_id"
  fin_payment_requests ||--o{ fin_payment_request_lines : "payment_request_id"
  fin_payment_request_lines ||--o{ fin_payments : "request_line_id"
  fin_payment_batches ||--o{ fin_payments : "batch_id"
  fin_bank_accounts ||--o{ fin_payments : "bank_account_id"
  fin_sales_invoices ||--o{ fin_receipts : "sales_invoice_id"
  core_business_partners ||--o{ fin_partner_bank_accounts : "partner_id"
```

| جدول | ستون‌های کلیدی | FK / یکتا | L: و اصلاح |
|---|---|---|---|
| `fin_ledger_settings` | `legal_entity_id`، `book_currency`، `entry_unit_default` (`IRR`)، `default_cash_account_id`، `lock_date`، `auto_post_from`، `detail_levels JSON` | یکتا `(tenant_id, legal_entity_id)` | `acc.cfg` (`cur`، `unit`، `cash`، `lock`، `from`، `auto`)، `akLvCfg`؛ ظرف دفتر مرکزی حذف (H-20) |
| `fin_fiscal_years` / `fin_periods` | `legal_entity_id`، `code`، `start_date`، `end_date`، `status` / `period_no`، `start_date`، `end_date`، `status` (`open`،`locked`،`closed`) | یکتا `(tenant_id, legal_entity_id, code)` | سال ثابت ۱ فروردین (07:18750) ← تقویم شرکت؛ قفل همه‌ی اسناد (D-57) |
| `fin_accounts` | `legal_entity_id`، `code`، `name`، `name_i18n`، `level` (`group`،`ledger`،`subledger`)، `parent_id`، `nature` (`debit`،`credit`،`memo`)، `is_postable`، `is_temporary`، `is_active`، `template_code` | یکتا `(tenant_id, legal_entity_id, code)` | `acc.coa[]` (`c`، `n`، `off`)؛ ۲/۴/۶ رقم و ماهیت از رقم اول ← الگوی Pack ایران (`AK_COA_TXT`)؛ تغییر درخت پس از قفل ممنوع (D-57) |
| `fin_detail_groups` / `fin_detail_accounts` | `legal_entity_id`، `code`، `name`، `kind` / `group_id`، `code` (۶ رقم)، `name`، `partner_id`، `project_id`، `person_id`، `equipment_ref` ⇢، `cost_account_ref` ⇢، `is_auto`، `is_active` | → `core_business_partners`، `core_projects`، `core_persons`؛ یکتا `(tenant_id, legal_entity_id, code)` | `acc.dets[]` (`t`، `n`، `c`، `k`، `auto`، `off`، `g`، `al[]`)؛ گروه‌های `md6` (۱۰ کارفرما … ۸۰ CBS)؛ شناسه‌ی `n:<نام>` ← طرف حساب با شناسه (D-63) |
| `fin_account_detail_rules` | `account_id`، `level TINYINT` (۱–۴)، `rule` (`R`،`O`،`N`) | یکتا `(tenant_id, account_id, level)` | `akDReq`؛ گروه ۹۱ = `NNNN` |
| `fin_event_types` | `legal_entity_id`، `code`، `name`، `name_i18n`، `side`، `allowed_prefixes JSON`، `counter_rule` (`cash`،`fix`،`pick`،`same`،`payroll`،`man`،`ap`)، `counter_account_id`، `module` (`sale`،`inv`،`tr`،`fa`،`exp`،`pay`) | یکتا `(tenant_id, legal_entity_id, code)` | `acc.evt[]` (`AK_EVT_DEF`) |
| `fin_account_mappings` | `legal_entity_id`، `mapping_key`، `account_id`، `detail_rule JSON` | یکتا `(tenant_id, legal_entity_id, mapping_key)` | `cfg.map`، `cfg.scAcc` (`SCX_ACC0`)، `cfg.ceMap`؛ نگاشت با کد (D-59) |
| `fin_operations` | NUM، WF، `legal_entity_id`، `event_type_id`، `operation_date`، `input_amount`، `input_unit`، FX، `account_id`، `detail_ids JSON`، `counter JSON`، `reference`، `archive_no`، `description`، `status`، `voucher_id` | | `acc.ev[]` (`t`، `amt`، `inAmt`، `unit`، `a`، `d1..d4`، `cp`، `ref`، `arch`، `desc`)؛ akunit (واحد ورود ≠ ارز دفتر) |
| `fin_vouchers` | NUM، `legal_entity_id`، `fiscal_year_id`، `period_id`، `voucher_date`، `kind` (`standard`،`opening`،`closing`،`adjustment`،`reversal`)، `ledger` (`official`،`memo`)، `source_module`، `source_type`، `source_id`، `source_purpose`، `description`، `reference`، `archive_no`، `status` (`draft`،`posted`،`reversed`)، `posted_at`، `posted_by`، `reversal_of_id`، `currency` | یکتا `(tenant_id, legal_entity_id, fiscal_year_id, number)`؛ یکتا `(tenant_id, source_module, source_type, source_id, source_purpose)` (D-58) | سندهای سیستمی هرگز ذخیره نمی‌شدند (D-56: دفتر ثبت‌شده)؛ `mev[]` (گروه ۹۲)، `ctm` (گروه ۹۳)، `jvd[]` ← `draft` |
| `fin_voucher_lines` | `voucher_id`، `line_no`، `legal_entity_id`، `voucher_date` (تکرار برای ایندکس)، `account_id`، `detail1_id`..`detail4_id`، `project_id`، `cost_element_id`، `debit` MONEY، `credit` MONEY، `original_amount`، `original_currency`، `fx_rate`، `description` | → `fin_accounts`، `fin_detail_accounts` ×۴، `core_projects`، `fin_cost_elements`؛ ایندکس `(tenant_id, legal_entity_id, account_id, voucher_date)`، `(tenant_id, detail1_id, voucher_date)`، `(tenant_id, project_id, voucher_date)` | خط `{a, d1..d4, dr, cr, ds, ce}`؛ تعادل دقیق Decimal (D-62)؛ پس از `posted` فقط‌افزودنی |
| `fin_cost_elements` | `code`، `name`، `name_i18n`، `is_active` | یکتا `(tenant_id, code)` | `ce` (H-29) |
| `fin_tax_codes` | `code`، `name`، `kind` (`output`،`input`،`withholding`)، `rate` PCT، `base_rule`، `account_mapping_key`، `valid_from`، `valid_to`، `pack_code` | یکتا `(tenant_id, code, valid_from)` | ارزش افزوده‌ی ۱۰٪ ثابت ← موتور مالیات (D-21، D-55) |
| `fin_sales_invoices` / `fin_sales_invoice_lines` | S، NUM، `client_partner_id`، `invoice_date`، FX، `gross`، `vat`، `other`، `total`، `deduction_total`، `receivable`، `contract_ref` ⇢، `statement_ref` ⇢، `status` (`draft`،`issued`،`sent`،`void`) | یکتا `(tenant_id, statement_ref)` | `s.inv` (`no`، `date`، `gross`، `vat`، `other`، `total`، `dedT`، `st`)، `sinvAll`، `s.invVoid`؛ یک منبع درآمد (D-27) |
| `fin_purchase_invoices` / `fin_purchase_invoice_lines` | S، WF، `supplier_partner_id`، `vendor_invoice_no`، `invoice_date`، FX، `tax`، `total`، `po_ref` ⇢، `po_line_ref` ⇢، `sub_statement_ref` ⇢، `match_status` (`pending`،`matched`،`mismatch`،`exception_approved`)، `is_on_hold` / `quantity`، `unit_price` | یکتا `(tenant_id, supplier_partner_id, vendor_invoice_no)` | `inv[]` (`vno`، `cur`، `tax`، `lines[]{i, qty, up}`)، `sst.sinv` (`hold`، `exc`)؛ `invMatch` با مالیات و نسخه‌ی تأییدشده‌ی سفارش (D-79)؛ گردش `mex` |
| `fin_commitments` / `fin_commitment_plan_lines` | S، NUM، `kind` (`po`،`sc`،`svc`)، `partner_id`، `title`، `cost_account_ref` ⇢، `commit_date`، `due_date`، FX، `status` (`open`،`closed`،`cancelled`)، `source_module`، `source_ref` ⇢، `parent_id` / `planned_date`، `amount`، `note` | یکتا `(tenant_id, source_module, source_ref)` | `cmt[]` (`type`، `vendor`، `vid`، `cbs`، `amount`، `cur`، `orig`، `rate`، `st`، `po`، `src`، `ref`، `plan[]`)؛ زیرتعهد بیرون از جمع |
| `fin_payment_requests` / `fin_payment_request_lines` | S، NUM، WF، `payee_partner_id`، `payee_person_id`، `purchase_invoice_id`، `commitment_id`، `source_kind` (`invoice`،`sub_statement`،`sub_advance`،`sub_release`،`other`)، `source_ref` ⇢، FX، `due_date`، `status`، `payment_order_no` / `seq`، `amount`، `due_date`، `priority`، `hold_reason`، `hold_review_date`، `held_by`، `held_at` | | `prq[]` (`PAY-nnn`، `inv`، `cmt`، `po`، `payee`، `amt`، `sch[]`، `pono`)؛ نام `prq` در قدیم دو معنا داشت (workflow §5) |
| `fin_payments` | `payment_request_id`، `request_line_id`، `bank_account_id`، `payment_date`، `amount` MONEY، `bank_reference` (اجباری)، `batch_id`، `voucher_id`، `payment_voucher_no` | یکتا `(tenant_id, bank_account_id, bank_reference)` | `q.pays[]` (`line`، `amt`، `ref`، `bank`، `bat`، `pv`)؛ یک سرویس ثبت پرداخت (D-53، D-58، D-76)؛ **هیچ انتقال بانکی واقعی** (Master Prompt ۱۸) |
| `fin_payment_batches` / `fin_payment_batch_lines` | S، `batch_date`، `bank_account_id`، `reference`، `balance_snapshot` / `request_line_id`، `amount`، `excluded_reason` | | `pbat[]` (`lines[]`، `exc[]`) |
| `fin_receipts` | S، NUM، `payer_partner_id`، `receipt_date`، FX، `kind` (`statement`،`advance`،`other`)، `sales_invoice_id`، `contract_ref` ⇢، `bank_account_id`، `voucher_id` | | `pays[]` پروژه (`PAY_K`)، سند `r:` |
| `fin_petty_cash_funds` / `fin_petty_cash_transactions` | (ستون‌ها در Phase 6) | | فرم‌های `pc`، `pq`، `pk`، `pd`؛ H-28 |
| `fin_guarantees` | S، `kind` (`bank_guarantee`،`cheque`،`promissory_note`،`other`)، `direction` (`issued`،`received`)، `purpose` (`advance`،`performance`،`bid`،`retention`)، `partner_id`، `contract_ref` ⇢، `subcontract_ref` ⇢، FX، `issue_date`، `expiry_date`، `bank_name`، `status` (`active`،`extended`،`returned`،`called`) (بقیه در Phase 6) | | `grt.js`؛ حساب ۹۱؛ سند `g:`/`gb:` (H-19)؛ «مبلغ همیشه ریال» قدیمی حذف |
| `fin_bank_accounts` | `legal_entity_id`، `bank_name`، `branch`، ENC(`account_no`)، ENC+BI(`iban`)، `currency`، `account_id`، `detail_account_id`، `is_active` | | حساب بانکی شرکت؛ مانده از دفتر (10:415) |
| `fin_partner_bank_accounts` | `partner_id`، `bank_name`، `holder_name`، ENC(`account_no`)، ENC+BI(`iban`)، ENC(`card_no`)، `status` (`pending_verification`،`verified`،`revoked`)، `verified_by`، `verified_at` | → `core_business_partners` | `bnk`، `vnd.bank{bn, sh, ac}`؛ تغییر با تأیید دوم (D-80، H-30) |
| `fin_fx_revaluations` (بعدی) | — | | D-60 |

### ۶-۸. hr (`hr_`)

```mermaid
erDiagram
  core_persons ||--o| hr_employees : "person_id"
  hr_employees ||--o{ hr_employee_children : "employee_id"
  hr_employees ||--o{ hr_employment_contracts : "employee_id"
  hr_employment_contracts ||--o{ hr_contract_pay_items : "contract_id"
  hr_employees ||--o{ hr_assignments : "employee_id"
  hr_rotation_patterns ||--o{ hr_assignments : "rotation_pattern_id"
  hr_pay_schemes ||--o{ hr_employee_pay_terms : "pay_scheme_id"
  hr_employees ||--o{ hr_employee_pay_terms : "employee_id"
  hr_employees ||--o{ hr_attendance_days : "employee_id"
  hr_clock_imports ||--o{ hr_clock_punches : "import_id"
  hr_timesheet_periods ||--o{ hr_timesheet_lines : "period_id"
  hr_payroll_runs ||--o{ hr_payroll_lines : "run_id"
  hr_payroll_lines ||--o{ hr_payroll_line_items : "payroll_line_id"
  hr_legal_parameter_versions ||--o{ hr_payroll_runs : "legal_parameter_version_id"
  hr_employees ||--o{ hr_loans : "employee_id"
  hr_loans ||--o{ hr_loan_instalments : "loan_id"
  hr_employees ||--o{ hr_leave_ledger : "employee_id"
```

| جدول | ستون‌های کلیدی | FK / یکتا | L: و اصلاح |
|---|---|---|---|
| `hr_employees` | `person_id`، `employee_no`، ENC+BI(`national_id`)، ENC(`passport_no`)، ENC+BI(`insurance_no`)، `birth_date` (R)، `gender`، `marital_status`، `insured_720_days`، `no_insurance`، `eidi_sanavat_monthly`، `wage_type` (`monthly`،`daily`،`hourly`)، `clock_device_code`، `female_child_approval`، `hire_date`، `termination_date`، `termination_status`، `status` | → `core_persons`؛ یکتا `(tenant_id, person_id)`، `(tenant_id, employee_no)`، `(tenant_id, clock_device_code)` | `stfp` (H-41)؛ `p.wt`، `mar`، `i720`، `noIns`، `mes`، `mesX`، `cid`، `cmo`، `jst`؛ `stf` بخش محرمانه |
| `hr_employee_children` | `employee_id`، `birth_date`، `gender`، `student_until`، `is_disabled`، `is_married`، `is_employed`، `approved`، `is_legacy`، `removed_on` (همه R) | | `kd[]` (`bd`، `sx`، `stu`، `dis`، `mar`، `job`، `ok`، `lg`، `del`)؛ `hlKids` |
| `hr_employment_contracts` / `hr_contract_pay_items` | NUM، WF، `employee_id`، `signed_date`، `start_date`، `end_date`، `pay_method`، `agreed_net_daily` MONEY (R) / `item_code`، `amount` (R) | | `ctrs[]` (`no`، `dt`، `to`، `end`، `pym`، `ndA`، `items[{k, amt}]`، `oth`)؛ فرم `ec` |
| `hr_assignments` | S، `employee_id`، `location_id`، `valid_from`، `valid_to`، `role_title`، `rotation_pattern_id`، `pay_scheme_id` | ایندکس `(tenant_id, employee_id, valid_from)` | `asg[]`، `p.gw`، `S.P.hr.people`؛ `hr.wipe` حذف (D-32) |
| `hr_rotation_patterns` / `hr_rotation_adjustments` | `work_days`، `rest_days`، `start_date` / `assignment_id`، `date`، `kind` (`on`،`off`) | | `p.rot{w, r, s, adj[]}` |
| `hr_pay_schemes` | `legal_entity_id`، `code`، `name`، `basis` (`rot`،`office`،`fixed`،`daily`،`hourly`)، `calendar_id`، `leave_entitlement_days`، `overtime_max_hours`، `options JSON` | → `cal_calendars` | `sch[]` (کلیدهای 07:6543، 07:25446، 08:1061)؛ کلیدهای پرکاربرد ستون، بقیه `options` تا Phase 6 |
| `hr_payroll_settings` | `legal_entity_id`، `effective_from`، `payroll_currency`، `month_divisor_rule`، `options JSON` | یکتا `(tenant_id, legal_entity_id, effective_from)` | `hrc.pay`، `pset.nd`، `pset.insI`، `pset.ul`؛ همه تاریخ‌مؤثر (D-41)؛ D-47 |
| `hr_legal_parameter_versions` | `legal_entity_id`، `pack_code`، `effective_month DATE`، `values JSON`، `sources JSON`، `note` | یکتا `(tenant_id, legal_entity_id, effective_month)` | `law.vs[]` (`mk`، `v{}`، `src{}`)؛ کاتالوگ `HL_P` در `plat_seed_templates` (نیازمند تأیید کارشناس، D-48) |
| `hr_tax_brackets` | `legal_entity_id`، `effective_month`، `lower_bound`، `upper_bound`، `rate` PCT | | `pay.br`، `BRK_TAX1405` (تأییدنشده) |
| `hr_employee_pay_terms` | `employee_id`، `assignment_id`، `effective_from`، `wage` MONEY (R)، `pay_scheme_id`، `extras JSON` (R) | ایندکس `(tenant_id, employee_id, effective_from)` | `hrw.d.w`، `wc`، `ps`، `px` (`sy`، `netA`، `sanM`، `eidiY`، `brE*`، `nr`، `misT`، `misV`) |
| `hr_attendance_days` | `employee_id`، `work_date`، `assignment_id`، `status` (۹ کد: `P`،`A`،`L`،`U`،`M`،`R`،`?`،`X`، خالی)، `hours` QTY، `source` (`daily_report`،`form`،`manual`،`clock`)، `source_ref` ⇢، `note` | یکتا `(tenant_id, employee_id, work_date)` | `att`، `ath`، `atn`؛ `hrDay` (timesheet §3)؛ D-64، D-66 |
| `hr_clock_imports` / `hr_clock_punches` / `hr_clock_unmatched` | `file_id`، `period_start`، `period_end`، `covered_ranges JSON` / `import_id`، `employee_id`، `punched_at DATETIME`، `kind` / `import_id`، `device_code`، `punched_at` | ایندکس `(tenant_id, employee_id, punched_at)` | `clk/<pid>/m/k<mk>` (`d`، `un`، `cov`، `files`)؛ هر ثبت خام نگه داشته می‌شود (D-67) |
| `hr_timesheet_periods` | S، WF، `period_start`، `period_end`، `status` (`draft`،`submitted`،`pm_approved`،`approved`،`returned`،`finalized`)، `approved_at` | یکتا `(tenant_id, org_unit_id, project_id, period_start)` | `hrw/<pid>/pay/m<mk>` (`wf`، `fin`)؛ `frs/tsw~…` ← کارتابل Workflow |
| `hr_timesheet_lines` | `period_id`، `employee_id`، SNAP: `days`، `paid_leave`، `unpaid_leave`، `absence`، `mission`، `unknown`، `overtime_h`، `night_h`، `holiday_h`، `total_h`، `shortfall_h`، `rest_days_worked`، `out_days`، `friday_h`، `penalty`، `bonus`، `other_add`، `advance`، `other_ded` (MONEY)، `overrides JSON` | یکتا `(tenant_id, period_id, employee_id)` | `hrSheet` (timesheet §4.1)، `rows[id]`؛ تصویر تغییرناپذیر در تأیید (D-65) |
| `hr_payroll_runs` | S، WF، `period_start`، `period_end`، `status` (`draft`،`calculated`،`finalized`،`reopened`)، `legal_parameter_version_id`، `fx_rate_snapshot JSON` (D-45)، `engine_version`، `finalized_at`، `voucher_ref` ⇢ | | `hr.fin`، `hr.unfin`؛ رویداد `hr.payroll.finalized` (D-61) |
| `hr_payroll_lines` / `hr_payroll_line_items` | `run_id`، `employee_id`، `timesheet_line_id`، `inputs JSON` (SNAP، R)، `gross`، `insurable_base`، `taxable_base`، `tax`، `employee_insurance`، `employer_insurance`، `net` (MONEY، R) / `item_code`، `category` (`earning`،`deduction`،`employer`)، `quantity`، `rate`، `amount` | یکتا `(tenant_id, run_id, employee_id)` | `snap[] {id, n, c, x}`؛ خط لوله‌ی صریح (D-40)؛ گرد هر قلم (D-42)؛ همه‌ی خروجی‌ها از Snapshot (D-68) |
| `hr_payslips` | `payroll_line_id`، `issued_at`، `viewed_at`؛ فایل با `doc_links` | | `slip` |
| `hr_leave_ledger` / `hr_leave_balances` | `employee_id`، `entry_date`، `kind` (`accrual`،`use`،`carry_cap`،`adjustment`،`reversal`)، `days`، `payroll_run_id` / `employee_id`، `as_of`، `balance_days` | | `lb`، `lbm`، `lb0`، `lbd`، `lvx` (timesheet §6)؛ D-46 |
| `hr_loans` / `hr_loan_instalments` | `employee_id`، `loan_type`، `principal` MONEY، `instalment_count`، `start_period` / `seq`، `due_period`، `amount`، `paid_amount`، `payroll_line_id` | | `loans[] {p, start, n, amt}`؛ گرد با اصلاح قسط آخر (D-43) |
| `hr_time_requests` | NUM، WF، `employee_id`، `kind` (`leave`،`mission`،`overtime`،`shortfall`،`manual_movement`،`shift_swap`)، `leave_type` (`earned`،`sick`،`unpaid`،`emergency`)، `starts_at`، `ends_at`، `hours`، `form_submission_id` | → `frm_submissions` (اختیاری) | فرم‌های `lv`، `ms`، `ot`، `ks`، `trd`، `sw` |
| `hr_money_requests` | NUM، WF، `employee_id`، `kind` (`advance`،`penalty`،`mission_expense`)، FX، `approved_at` | | فرم‌های `ad`، `pn`، `mr` |
| `hr_settlements`، `hr_hiring_requests`، `hr_salary_structure_proposals` | NUM، WF، `employee_id`/`person_id`؛ دستمزد پیشنهادی R | | فرم‌های `st`، `hi`؛ گردش `pbrk` (`brkApply`) |

### ۶-۹. equipment، hse-quality، correspondence، company-management

جزئیات این چهار ماژول در Phase 0 فقط «Located» است؛ موجودیت‌ها و کلیدها اینجا، ستون‌ها در Phase 6.

```mermaid
erDiagram
  eqp_assets ||--o{ eqp_allocations : "asset_id"
  eqp_assets ||--o{ eqp_rate_agreements : "asset_id"
  eqp_rate_agreements ||--o{ eqp_rate_agreement_revisions : "agreement_id"
  eqp_assets ||--o{ eqp_usage_records : "asset_id"
  hse_inspections ||--o{ hse_inspection_findings : "inspection_id"
  hse_itp_plans ||--o{ hse_itp_items : "plan_id"
  cor_letters ||--o{ cor_letter_parties : "letter_id"
  cor_letters ||--o{ cor_letter_links : "letter_id"
  cor_meetings ||--o{ cor_meeting_attendees : "meeting_id"
  cor_meetings ||--o{ cor_meeting_actions : "meeting_id"
  cm_objectives ||--o{ cm_kpi_targets : "objective_id"
  cm_kpi_definitions ||--o{ cm_kpi_targets : "kpi_id"
```

| جدول | ستون‌های کلیدی | L: |
|---|---|---|
| `eqp_assets` | S، `code`، `name`، `kind`، `plate_no`، `ownership` (`owned`،`rented`)، `owner_partner_id`، `status`؛ یکتا `(tenant_id, code)` | `eqb` (H-55) |
| `eqp_allocations` | `asset_id`، S، `location_id`، `valid_from`، `valid_to` | تخصیص به پروژه، سایت یا واحد |
| `eqp_rate_agreements` / `eqp_rate_agreement_revisions` | NUM، WF، REV، `asset_id`، `project_id`، `rate` MONEY، `rate_unit`، `locked_from` | `creg:ie`، `ieq.js` (قفل نرخ، اصلاحیه؛ H-18)؛ حساب‌های 511111/511112 ← `fin_account_mappings` |
| `eqp_usage_records` | `asset_id`، S، `usage_date`، `work_hours`، `idle_hours`، `source` (`daily_report`،`manual`)، `source_ref` ⇢ | `r.eq` |
| `hse_incidents` | S، NUM، WF، `occurred_at`، `kind`، `severity`، `description`، ENC(`injury_details`) (R، GDPR ماده‌ی ۹)، `injured_person_id` | `qhse` صفحه‌ی `hse` |
| `hse_inspections` / `hse_inspection_findings` | S، NUM، `inspection_date`، `kind` / `finding`، `severity`، `due_date`، `closed_at` | |
| `hse_safety_statistics` | S، `period_start`، `man_hours`، `lti_count`، … | شاخص‌های ایمنی (`dash:hse`) |
| `hse_inspection_requests`، `hse_ncrs`، `hse_punch_items` | S، NUM، WF، `activity_ref` ⇢، `due_date`، `status` | فرم‌های `ir` (مهلت ۲)، `nc` (۷)، `pl` (۷) |
| `hse_itp_plans` / `hse_itp_items` | `project_id`، `code`، `title` / `activity_ref` ⇢، `inspection_point`، `hold_point` | `itp` |
| `cor_letters` | S، NUM، `direction` (`incoming`،`outgoing`،`internal`)، `letter_date`، `subject`، `category`، `status`، `registered_at`، `reply_due_date`، `subject_module`، `subject_ref` ⇢ | `ltr` (۳۶)، دفتر اندیکاتور؛ ثبت خودکار فرم‌ها (`lfm<formId>`، 08:6791) |
| `cor_letter_parties` / `cor_letter_links` | `letter_id`، `role` (`from`،`to`،`cc`)، `partner_id`/`org_unit_id`/`person_id`، `name_text` / `letter_id`، `related_letter_id`، `kind` (`reply_to`،`reference`) | |
| `cor_letter_settings` | S، `letterhead_template_id` (→ `doc_templates`)، `signature_mode`؛ تصویر امضا و مهر با `doc_links` (R) | `ltrc`، H-61 |
| `cor_meetings` / `cor_meeting_attendees` / `cor_meeting_actions` | S، NUM، `meeting_date`، `title` / `person_id`، `name_text` / `description`، `owner_person_id`، `due_date`، `status` | فرم `mn` (حاضران اجباری)، `frm:act` (H-62) |
| `cm_objectives`، `cm_kpi_definitions`، `cm_kpi_targets`، `cm_policies`، `cm_org_structure_versions` | T، STD؛ مقدار KPI از `reporting`؛ متن سیاست در `doc_files`؛ نسخه‌ی ساختار = Snapshot از `core_org_units` | TARGET_STRUCTURE بخش ۲ (بدون جدول موازی با Core) |

## ۷. ارجاع‌های بین ماژولی

**قاعده:** FK بین ماژولی فقط به موجودیت‌های `company-core` (پروژه، شخص، طرف حساب، واحد سازمانی، Legal Entity، مکان، دیسیپلین، واحد اندازه‌گیری) و سرویس‌های مشترک مجاز است. هر ارتباط دیگر ستون `<x>_ref` بدون FK است و از رابط عمومی ماژول مالک حل می‌شود (ARCHITECTURE_BLUEPRINT ۱). یکپارچگی ارجاع‌ها با رویداد حفظ می‌شود: مالک رکورد ارجاع‌شده را حذف نمی‌کند (بخش ۱-۷) و تغییر وضعیت را منتشر می‌کند.

### ۷-۱. کلیدهای خارجی مجاز (از ماژول به Core و سرویس مشترک)

| ستون | مقصد | جدول‌های مبدأ |
|---|---|---|
| `project_id` | `core_projects` | همه‌ی جدول‌های **S** در `pc_`، `site_`، `eng_`، `prc_`، `con_`، `sub_`، `fin_`، `hr_`، `eqp_`، `hse_`، `cor_`؛ `wf_requests`، `wf_delegations`، `frm_submissions`، `cal_calendars`، `fx_rates` |
| `org_unit_id` | `core_org_units` | همه‌ی جدول‌های **S**؛ `wf_requests`، `wf_delegations`، `frm_submissions` |
| `legal_entity_id` | `core_legal_entities` | `fin_*` (دفتر، سند، فاکتور، پرداخت)، `hr_pay_schemes`، `hr_payroll_*`، `con_contracts`، `sub_subcontracts`، `prc_purchase_orders`، `wf_requests` |
| `person_id` و `*_person_id` | `core_persons` | `pc_activities` (مسئول، مالک)، `pc_org_positions`، `site_report_crew_members`، `site_report_attendance`، `hr_employees`، `fin_detail_accounts`، `fin_payment_requests` (`payee_person_id`)، `hse_incidents`، `cor_*`، `core_memberships` |
| `partner_id` و `*_partner_id` | `core_business_partners` | `prc_supplier_profiles`، `prc_rfq_invitations`، `prc_quotations`، `prc_purchase_orders`، `con_contracts`، `sub_subcontracts`، `fin_*` (فاکتور، تعهد، پرداخت، دریافت، تضمین، تفصیلی، حساب بانکی طرف حساب)، `eng_transmittals`، `eng_comments`، `eqp_assets`، `cor_letter_parties`، `pc_cost_entries` |
| `location_id` | `core_locations` | `hr_assignments`، `eqp_allocations`، `core_org_units`، `core_projects` |
| `discipline_id` | `core_disciplines` | `pc_activities`، `pc_mto_items`، `site_report_units`، `site_work_items`، `eng_documents`، `prc_items`، `sub_subcontracts` |
| `unit_id` | `core_units` | جدول‌های دارای مقدار |
| `calendar_id` | `cal_calendars` | `pc_project_settings`، `pc_activities`، `hr_pay_schemes` |
| `number_series_id` | `num_series` | همه‌ی جدول‌های NUM |
| `workflow_request_id` | `wf_requests` | همه‌ی جدول‌های WF |
| `form_submission_id` | `frm_submissions` | `hr_time_requests` و فرم‌های ماژولی |
| `letterhead_template_id` | `doc_templates` | `cor_letter_settings` |

### ۷-۲. ارجاع‌های بدون FK (⇢)

| ستون مبدأ | ماژول مقصد | رابط حل |
|---|---|---|
| `pc_activities.contract_item_ref` | contracts | `contracts.items.get` (وزن ریالی C-31) |
| `pc_cost_entries.source_ref`، `commitment_ref`؛ `pc_cost_categories.fin_cost_element_ref` | finance، hr، subcontracts | رویدادهای ثبت هزینه |
| `pc_change_requests.contract_variation_ref`؛ `con_variations.change_request_ref` | contracts ↔ project-controls | |
| `pc_delay_events.letter_ref` | correspondence | |
| `site_report_work_lines.mto_item_ref`، `activity_ref`؛ `site_report_completed_activities.activity_ref`؛ `site_report_stoppages.activity_ref`؛ `site_work_items.activity_ref`؛ `site_store_movements.mto_item_ref` | project-controls | `site.report.approved` ← پیشرفت (`drApply`) |
| `site_report_work_lines.subcontract_ref`، `subcontract_line_ref` | subcontracts | |
| `site_report_document_progress.document_ref` | engineering | |
| `site_report_procurement_progress.procurement_item_ref`؛ `site_report_deliveries.po_ref` | procurement | |
| `site_report_equipment.equipment_ref` | equipment | |
| `eng_documents.activity_ref` | project-controls | |
| `prc_items.wbs_activity_ref`، `mto_item_ref`؛ `prc_purchase_requests.cost_account_ref`؛ `prc_purchase_orders.cost_account_ref` | project-controls | |
| `prc_purchase_orders.commitment_ref` | finance | `procurement.po.approved` |
| `prc_rfq_invitations.letter_ref` | correspondence | |
| `con_boq_work_links.work_item_ref` | site | مقدار گزارش‌شده (`bqRep`) |
| `con_item_milestones.procurement_item_ref`؛ `con_item_instalment_plans.start_activity_ref` | procurement، project-controls | C-70، C-74 |
| `con_statements.sales_invoice_ref` | finance | `contracts.statement.approved` |
| `sub_*.work_item_ref`، `sub_line_activities.activity_ref`، `sub_work_measurements.source_ref` | site، project-controls | |
| `sub_statements.payment_request_ref`، `purchase_invoice_ref`؛ `sub_advance_instalments.payment_request_ref`؛ `sub_ledger_entries.source_ref`؛ `sub_settlements.offset_voucher_ref`؛ `sub_subcontracts.advance_guarantee_ref`، `tax_code_ref` | finance | `subcontracts.statement.approved`، `finance.payment.posted` |
| `sub_statements.result_letter_ref` | correspondence | |
| `fin_detail_accounts.equipment_ref`، `cost_account_ref` | equipment، project-controls | |
| `fin_sales_invoices.contract_ref`، `statement_ref`؛ `fin_receipts.contract_ref`؛ `fin_guarantees.contract_ref`، `subcontract_ref` | contracts، subcontracts | |
| `fin_purchase_invoices.po_ref`، `po_line_ref`، `sub_statement_ref`؛ `fin_commitments.source_ref`، `cost_account_ref`؛ `fin_payment_requests.source_ref` | procurement، subcontracts، project-controls | |
| `hr_attendance_days.source_ref`؛ `hr_payroll_runs.voucher_ref` | site، finance | `hr.payroll.finalized` |
| `eqp_usage_records.source_ref` | site | |
| `hse_*.activity_ref` | project-controls | |
| `cor_letters.subject_ref` | هر ماژول | |
| `wf_requests.subject_id`؛ `doc_links.owner_id`؛ `num_issued_numbers.owner_id`؛ `aud_events.object_id` | ماژول مالک | رابط `canRead` و `onDecided` |

## ۸. نگاشت Legacy → Target

قاعده: هیچ داده‌ای بی‌صدا حذف نمی‌شود. «حذف (UI)» یعنی فقط حالت رابط یا سازوکار ذخیره‌سازی است؛ «تصمیم مالک» یعنی ساختار یا معنا در Phase 0 روشن نشده و باید پیش از Phase 6 تأیید شود (بخش ۱۳).

### ۸-۱. کلیدهای شیء پروژه (`S.P`، ۵۳ کلید؛ RUNTIME_OBSERVATIONS بخش ۴)

| کلید | مقصد |
|---|---|
| `v`، `created`، `updated` | STD (`version`، `created_at`، `updated_at`) |
| `id` | `core_projects.id` از طریق `imx_id_map` |
| `info.name`، `code`، `start`، `location` | `core_projects` |
| `info.employer`، `contractor`، `consultant` | `core_project_parties` + `con_contracts.client_partner_id`، `consultant_partner_id` |
| `info.contractNo`، `currency`، `curMode`، `execDays`، `maintMonths` | `con_contracts` |
| `info.cal`، `holidays[]` | `cal_calendars`، `cal_calendar_exceptions` |
| `info.scope{G,E,P,C}`، `cpmV`، `mfb`، `oos`، `ccur` | `pc_project_settings` |
| `info.kind = 'office'` | حذف مفهوم (ADR-005، H-73)؛ در صورت نیاز `core_org_units.kind = office` |
| `fin.margin`، `advancePct`، `ctype`، `ipc` | `con_contracts` |
| `fin.lines[]` | `con_terms_lines` |
| `fin.cats[]` | `pc_cost_categories` |
| `fin.fxr`، `fin.fxh[]` | `fx_rates` (با `project_id`) |
| `items[]` | `con_contract_items` (+ `con_item_milestones`، `con_item_instalment_plans`) |
| `boq[]` | `con_boq_lines`، `con_boq_work_links` |
| `stmts[]` | `con_statements`، `con_statement_revisions`، `con_statement_lines`، `con_statement_deductions`؛ `s.inv` ← `fin_sales_invoices` |
| `pays[]` | `fin_receipts` |
| `costs[]` | `pc_cost_entries` (و با Finance، سند در `fin_vouchers`) |
| `cbs[]` | `pc_cost_accounts` |
| `evm` | `pc_project_settings.evm` |
| `targets[]` | `pc_project_targets` |
| `tasks[]` | `pc_activities`، `pc_activity_relations` |
| `baseline` | `pc_baselines`، `pc_baseline_activities` |
| `cals` | `cal_calendars` (`scope = project`) |
| `pm` | `pc_project_settings.progress_method`، `pc_progress_weights` |
| `hist[]` | `pc_progress_periods`، `pc_progress_snapshots` |
| `dr` | `site_report_units`، `core_disciplines` |
| `drTag` | **تصمیم مالک** (معنا تحلیل نشده؛ احتمالاً برچسب واحد گزارش) |
| `cw[]` | `site_work_items` |
| `qty[]` | `pc_mto_items` |
| `res[]` | `pc_resource_estimates` |
| `oh[]` | `pc_overhead_items` |
| `svc` | `site_welfare_services` |
| `wh` | `site_store_movements` |
| `delays[]` | `pc_delay_events`، `pc_delay_event_activities` |
| `ppc` | `pc_lookahead_plans` (ساختار در Phase 6) |
| `mdr[]` | `eng_documents` |
| `docs[]`، `rdocs` | `eng_documents`، `eng_document_revisions` — **تصمیم مالک**: تفاوت `docs` با `mdr` تأیید نشده |
| `pit[]` | `prc_items`، `prc_item_lots` |
| `pitIgn[]` | `prc_items.is_excluded` — **تصمیم مالک** (معنا تأیید نشده) |
| `po` | `prc_purchase_orders` (+ ردیف، نسخه، نقطه‌ی عطف، مدارک فروشنده) |
| `prc` (`cfg`، `r`، `vnd`) | `prc_settings`؛ `prc_items`، `prc_rfqs`، `prc_quotations`، `prc_evaluations`؛ `core_business_partners` + `prc_supplier_profiles` |
| `prq[]` | `fin_payment_requests`، `fin_payment_request_lines`، `fin_payments` |
| `claim` | `pc_claims`، `pc_claim_lines` |
| `clmSubs[]` | `pc_claim_submissions` |
| `chg[]` | `pc_change_requests` |
| `subs[]` | `sub_subcontracts`، `sub_lines`، `sub_line_stages`، `sub_line_activities`، `sub_deduction_rules`، `sub_advance_instalments`، `sub_ledger_entries` (`rel[]`)، `sub_settlements` (`setl`) |
| `sst` | `sub_statements` و جدول‌های فرزند |
| `sstVoid` | `sub_statements.status = void` |
| `sstFlow` | `sub_settings` |
| `hr` (`people[]`، `wipe`) | `hr_assignments`؛ `wipe` حذف (وصله‌ی یک‌باره، D-32) |
| `fm` | `wf_approver_chains` (`chain[tp]`، `mgCfg.tp`) و `frm_form_types` |
| `risk` | `pc_risks` |
| `itp` | `hse_itp_plans`، `hse_itp_items` |
| `org` | `pc_org_positions` |
| `audit[]` | `aud_events` (اختیاری در Import) |
| `notes[]` | **تصمیم مالک** (محتوا تحلیل نشده) |
| `views[]` | حذف (UI؛ نماهای ذخیره‌شده‌ی کاربر در صورت نیاز `idn_user_preferences.ui`) |
| `rlOh[]` | **تصمیم مالک** (تحلیل نشده) |

کلیدهای دیگر شیء پروژه که در تحلیل‌ها دیده شد ولی در فهرست ۵۳ کلیدی پروژه‌ی ساختگی نبود: `pbD` ← `con_disputes`؛ `cmt[]` ← `fin_commitments`؛ `grn[]` ← `prc_goods_receipts`؛ `inv[]` ← `fin_purchase_invoices`؛ `pbat[]` ← `fin_payment_batches`؛ `hqOnAcc[]` ← `sub_ledger_entries` (`on_account`)؛ `lock` ← `site_settings.lock_date`؛ `drx` ← `site_report_addenda`.

### ۸-۲. پروژه‌ی دفتر مرکزی (`kind: 'office'`، ۴۷ کلید)

| کلید | مقصد |
|---|---|
| `acc.cfg` | `fin_ledger_settings`، `fin_account_mappings` |
| `acc.coa[]` | `fin_accounts` |
| `acc.dets[]` | `fin_detail_groups`، `fin_detail_accounts`، `core_partner_aliases` (`al[]`) |
| `acc.evt[]`، `evtV` | `fin_event_types` |
| `acc.ev[]` | `fin_operations` + `fin_vouchers` |
| `acc.mev[]`، `acc.jvd[]` | `fin_vouchers` (`ledger = memo` / `status = draft`) |
| سندهای سیستمی (هرگز ذخیره نمی‌شدند) | در Import یک بار ساخته و ثبت می‌شوند (بخش ۱۱، D-56) |
| `acc.mir[]`، `acc.advMir[]`، `acc.apV`، `acc._cv` | حذف (Cache، آینه و پرچم Migration؛ با رویداد جایگزین) |
| `creg.list[]` | `sub_subcontracts` (نوع `SC`)؛ قراردادهای فروش ← `con_contracts` |
| `creg:tpl`، `creg:cfg` | `doc_templates`؛ `num_series` |
| `creg:est`، `E.lib` | `con_estimates`، `con_rate_library_items` |
| `creg:ie` | `eqp_rate_agreements` |
| `grt` | `fin_guarantees` |
| سایر کلیدهای ۴۷گانه | همان کلیدهای پروژه (بخش ۸-۱) |

### ۸-۳. مجموعه‌های پایگاه داده و ذخیره‌ی سمت کاربر (PHASE0_INITIAL_REPORT بخش ۹)

| مجموعه | مقصد |
|---|---|
| `projects/ix` | `core_projects` |
| `projects/<pid>-ptr`، قطعه‌های `-meta/-tasks/-prog/-costs/-stmts/-pays/-hist-v1-N` | حذف سازوکار (اشاره‌گر نسخه‌دار و قطعه‌ها، `p0.js`)؛ محتوا طبق ۸-۱؛ ادغام سه‌طرفه ← `version` و `If-Match` |
| `acl/v1` | `core_memberships`، `core_roles`، `core_role_assignments`، `core_access_overrides`؛ `wfr` ← `core_role_assignments` یا `wf_approver_chains`؛ `people[uid].rp/ap` ← `site_report_unit_members` |
| `wfd/<type>` | `wf_definitions`، `wf_definition_versions` |
| `u/<uid>` (پروفایل) | `idn_users`، `core_persons`، `idn_user_preferences` |
| `u/*/rep` | `site_daily_reports` و جدول‌های فرزند |
| `u/*/apr`، `u/*/wfa`، `u/*/fap` | `wf_actions` (درخواست‌های بسته‌ی وارداتی) |
| `u/*/wfs` | `wf_requests` |
| `u/*/wfg` | `wf_delegations` |
| `u/*/frm` | `frm_submissions` + جدول تایپ‌شده‌ی ماژول (`prc_purchase_requests`، `hr_time_requests`، `eng_transmittals`، …) |
| `u/*/frs` | حذف (سندهای وضعیت برای کارتابل؛ مشتق از `wf_tasks`)؛ **به‌جز** پاسخ‌های کارفرما و دفترهای جانبی ← `eng_*`، `cor_letters` (**تصمیم مالک**: فهرست دفترها کامل نیست) |
| `vnd/<id>` | `core_business_partners`، `core_partner_roles`، `core_partner_contacts`، `core_partner_aliases`، `prc_supplier_profiles`؛ `bank` ← `fin_partner_bank_accounts` |
| `bnk` | `fin_partner_bank_accounts` |
| `creg` | بخش ۸-۲ |
| `fbm`، IndexedDB `pc1-files` | `doc_files`، `doc_file_versions`، `doc_links` |
| `ltr` | `cor_letters`، `cor_letter_parties`، `cor_letter_links` |
| `ltrn` | `num_series`، `num_counters`، `num_issued_numbers` |
| `ltri` | `doc_files` + `doc_links` |
| `ltrc` | `cor_letter_settings`، `doc_templates` |
| `ltrs` (۱۳ سند) | **تصمیم مالک** (محتوا مشخص نشده؛ احتمالاً تنظیمات یا وضعیت دبیرخانه) |
| `stf` | `core_persons` (پایه) + `hr_employees`، `hr_assignments` |
| `stfp` | `hr_employees` (ستون‌های ENC)، `hr_employee_children` |
| `stfx` (۰ سند) | **تصمیم مالک** (ساختار دیده نشده) |
| `hrw/<pid>` | `hr_employee_pay_terms`، `hr_leave_balances`، `hr_loans`؛ `sl`، `sr` ← `sub_lines.rate`، `sub_work_item_rates` |
| `hrw/<pid>/pay/m<mk>` | `hr_timesheet_periods`، `hr_timesheet_lines`، `hr_attendance_days`، `hr_payroll_runs`، `hr_payroll_lines`، `hr_leave_ledger`، `hr_payslips` |
| `hrc/v1` | `hr_payroll_settings`، `hr_pay_schemes`، `hr_legal_parameter_versions`، `hr_tax_brackets`، `cal_calendars` (`cals`، `calU`، `calD`، `hol`)؛ `hrWipeDone` حذف (D-32) |
| `clk/<pid>/m/k<mk>` | `hr_clock_imports`، `hr_clock_punches`، `hr_clock_unmatched` |
| `bk` (پشتیبان ۳۰ نسخه) | حذف از مدل داده؛ پشتیبان سمت سرور (H-70، SECURITY بخش ۹) |
| `localStorage` `pc1.r.*`، `pc1.b.*` | حذف (نسخه‌ی پایه برای ادغام؛ جایگزین `version`) |
| `localStorage` `pax_fx` | `fx_rates` (`source` = منبع خودکار) |
| `localStorage` `pax.p6.*` | `imx_mapping_profiles` |
| `PREF.*` (مثل `dcur`) | `idn_user_preferences` |
| `__errs`، `errs` | `plat_error_events` |

## ۹. حجم داده و ایندکس

برآوردها فرض‌اند (هر Tenant متوسط: ۲۰ پروژه‌ی فعال، ۲۰۰ کاربر، ۵۰۰ کارمند)؛ پس از آزمون بار بازبینی می‌شوند.

| جدول | رشد برآوردی برای هر Tenant | ایندکس‌های اصلی | ملاحظه |
|---|---|---|---|
| `pc_activities` + `pc_activity_relations` | ۵۰۰ تا ۵٬۰۰۰ برای هر پروژه (نمونه‌ی واقعی قدیمی ۴۶۱ ردیف، ADR-003)؛ ~۱۰۰ هزار | `(tenant_id, project_id, parent_id, sort_key)`، `(tenant_id, project_id, code)` | CPM کل پروژه را در حافظه می‌خواند؛ پرس‌وجو همیشه با `project_id`؛ `pc_activity_schedule` و `pc_progress_snapshots` ضرب در تعداد اجرا/دوره ← فقط آخرین اجرا نگه داشته می‌شود، Snapshotها ماهانه |
| `site_report_*` (به‌ویژه `work_lines`، `attendance`) | ~۳۰ ردیف × ۱۰ واحد × ۳۰۰ روز ≈ ۹۰ هزار در سال برای هر پروژه؛ ~۲ میلیون در سال | `(tenant_id, report_id)`، `(tenant_id, work_item_id)`؛ برای `drApply`: `site_daily_reports (tenant_id, project_id, status, report_date)` | بازسازی پیشرفت **افزایشی** از رویداد تأیید، نه بازخوانی همه‌ی گزارش‌ها (رفتار قدیمی) |
| `fin_voucher_lines` | ۲۰۰ هزار تا ۱ میلیون در سال | `(tenant_id, legal_entity_id, account_id, voucher_date)`، `(tenant_id, detail1_id, voucher_date)`، `(tenant_id, project_id, voucher_date)` | مانده‌ی تجمعی دوره‌های بسته در `fin_period_balances` (جدول مشتق، با Migration بعدی اگر گزارش کند شد) |
| `hr_attendance_days` | ۵۰۰ × ۳۶۵ ≈ ۱۸۰ هزار در سال | یکتا `(tenant_id, employee_id, work_date)` | |
| `aud_events` | بزرگ‌ترین؛ چند میلیون در سال | `(tenant_id, object_type, object_id, occurred_at)`، `(tenant_id, actor_id, occurred_at)` | پایگاه داده‌ی جدا؛ حذف فقط با `retention` |
| `sys_outbox`، `job_tasks`، `sys_idempotency_keys` | گذرا | `(published_at, id)`، `(status, run_at)`، `expires_at` | پاک‌سازی Cron روزانه (ردیف منتشرشده پس از ۷ روز) |

- **UUIDv7** درج ترتیبی در B-Tree می‌دهد؛ چون PK با `tenant_id` شروع می‌شود، درج‌ها در هر Tenant ترتیبی‌اند.
- **Partitioning لازم نیست** و فعلاً ممکن هم نیست: InnoDB روی جدول پارتیشن‌شده کلید خارجی را پشتیبانی نمی‌کند، و کلید ترکیبی لایه‌ی ۳ جداسازی است (TENANCY_MODEL). اگر روزی لازم شد، فقط برای `aud_events` (بدون FK) و با `PARTITION BY RANGE (occurred_at)`.
- **ایندکس هر فیلد قابل فیلتر و مرتب‌سازی API** با `tenant_id` در ابتدا (API_STRATEGY ۱۴)؛ هر Endpoint فهرستی در تست، `EXPLAIN` بدون `filesort` روی جدول بزرگ را می‌سنجد.
- **بایگانی:** پروژه‌ی `archived` و سال مالی `closed` در همان جدول‌ها می‌مانند (فقط‌خواندنی)؛ انتقال به Cold Storage فقط پس از ADR-007 و با Export هر Tenant.

## ۱۰. راهبرد Migration (Schema)

### ۱۰-۱. سازمان و نام‌گذاری

- هر ماژول پوشه‌ی `apps/api/src/modules/<module>/migrations/`؛ یک Provider سراسری Kysely همه را جمع می‌کند و بر اساس **نام** مرتب می‌کند.
- نام: `<YYYYMMDDHHmm>_<module>_<توضیح>` (مثلاً `202612011030_finance_create_vouchers`). زمان در نام ترتیب سراسری را تعیین می‌کند چون ماژول‌ها به `core_` FK دارند. `allowUnorderedMigrations = false`.
- **سه مجموعه‌ی جدا:** Control Plane (`plat_`، `idn_`)، داده‌ی Tenant (بقیه)، Audit (`aud_`). در Tenant با پایگاه داده‌ی اختصاصی فقط مجموعه‌ی دوم و سوم روی همان محل اجرا می‌شود (SUBSCRIPTION_MODEL S-8)؛ `plat_data_locations` نسخه‌ی Schema هر محل را نگه می‌دارد.
- اجرا فقط با کاربر `migrate` در گام استقرار (SECURITY ۴-۳)؛ جدول `kysely_migration` و `kysely_migration_lock` در هر پایگاه داده.

### ۱۰-۲. قواعد بدون توقف (Expand / Contract)

1. فقط رو به جلو؛ `down` در Production اجرا نمی‌شود، برگشت = Migration تازه (CONVENTIONS).
2. افزودن ستون: `NULL` یا با پیش‌فرض و `ALGORITHM=INSTANT`؛ پرکردن داده با کار `job_tasks` در دسته‌های کوچک؛ قید `NOT NULL` در انتشار بعدی.
3. تغییر نام یا نوع: ستون تازه ← نوشتن دوگانه ← پرکردن ← خواندن از تازه ← حذف قدیمی در انتشار بعدی. هیچ `DROP` در همان انتشاری که کد را عوض می‌کند.
4. ایندکس روی جدول بزرگ با `ALGORITHM=INPLACE, LOCK=NONE`.
5. هر Migration تراکنش جدا دارد (DDL در MariaDB Commit ضمنی دارد، پس هر فایل یک تغییر DDL).
6. Migration داده‌ی کسب‌وکار (اصلاح ردیف‌ها) با ثبت در `aud_events` (`actor_kind = system`) و تست روی کپی Staging (D-32: پایان وصله‌های یک‌باره داخل کد).
7. تست CI: اجرای همه‌ی Migrationها روی پایگاه داده‌ی خالی MariaDB 11.4 + تست Tenant Isolation (TENANCY_MODEL ۶) + مقایسه‌ی Schema با تعریف نوع Kysely.

### ۱۰-۳. Seed: الگو در برابر داده‌ی Tenant

| نوع | محل | زمان |
|---|---|---|
| داده‌ی مرجع سراسری (ارز با دقت ISO 4217، کشور، شهرهای ایران، Localization Pack) | `plat_ref_*`، `plat_localization_packs` | Migration مجموعه‌ی Control Plane |
| الگوها: کدینگ حساب برای هر کشور (ایران: الگوی ۲/۴/۶ رقمی برگرفته از ساختار `AK_COA_TXT`، بدون نام شرکت؛ عمومی: الگوی IFRS)، ۲۹ نوع فرم قدیمی، الگوهای گردش کار (`WF_DEF0`)، Role Templates، پارامترهای قانونی حقوق ایران (منتظر تأیید کارشناس)، الگوی EPC پروژه (RUNTIME §2) | `plat_seed_templates` (نسخه‌دار) | Migration یا انتشار محتوا |
| داده‌ی اولیه‌ی هر Tenant | جدول‌های Tenant (`fin_accounts`، `fin_event_types`، `num_series`، `cal_calendars`، `wf_definitions` با `origin = template`، `core_roles`) | گام Provisioning (`plat_provisioning_runs`)، Idempotent؛ کپی، نه ارجاع: تغییر الگو Tenant موجود را عوض نمی‌کند |
| Tenant دمو | **فقط Seed ساختگی** (`tools/synthetic_sample.py`: ۲۴ فعالیت، ۵ ردیف، ۳ نقطه‌ی عطف؛ ADR-001، ADR-003)؛ هرگز داده‌ی واقعی یا نمونه‌ی «نیروگاه» واقعی | `plat_demo_templates.seed_version` |

## ۱۱. ورود داده از نسخه‌ی قدیمی (فقط قلاب‌ها)

ADR-004: انتقال داده اختیاری و بعدی است و ابزار آن در این سند نیست. مدل داده این قلاب‌ها را از روز اول دارد تا Import بعداً بدون تغییر Schema ممکن باشد:

| قلاب | طراحی |
|---|---|
| ورودی | فایل خروجی `mig.js` (JSON همه‌ی مجموعه‌ها) به‌عنوان `doc_files` + `imx_import_batches (kind = legacy_json, source_hash)` |
| نگاشت شناسه | `imx_id_map`: هر کلید قدیمی (شناسه‌ی پروژه، `'bq'+7`، `uid`، `n:<نام>`، `p:<pid>`، `q:<id>`، `sid`، شناسه‌ی سند `e:`/`c:`/`s:`) ← شناسه‌ی UUIDv7 تازه؛ اجرای دوباره Idempotent |
| طرف حساب از نام آزاد | تطبیق با `core_partner_aliases` و `vnd.al[]`؛ موارد مبهم در گزارش Import برای تصمیم کاربر (D-63) |
| تبدیل مقدار | `Number` ← `DECIMAL` با قاعده‌ی گرد کردن ثبت‌شده؛ درصد ۰–۱۰۰ ← کسر (مثل `retP = 5` ← ۰٫۰۵)؛ IRT ← IRR؛ کلید ماه شمسی `mk = jy×12 + (jm−1)` ← `DATE` نخستین روز ماه |
| سند تأییدشده | وارد با همان وضعیت و **SNAP** از مقادیر ذخیره‌شده‌ی قدیمی (`s.cx`، `cov`، `snap[]`)، نه بازمحاسبه؛ اختلاف با موتور تازه در گزارش Import (ADR-002) |
| دفتر حسابداری | سندهای سیستمی قدیمی یک بار با `akLedger` ساخته و به‌صورت `posted` ثبت می‌شوند، با Snapshot نرخ همان لحظه و هشدار درباره‌ی D-58 و D-60 |
| گردش کار | درخواست‌های بسته ← `wf_requests` با `outcome` و `wf_actions` با `source = migration`؛ درخواست باز ← بسته با یادداشت و ارسال دوباره در سامانه‌ی تازه |
| فایل‌ها | `fbm`، `ltri`، IndexedDB ← `doc_files` + `doc_links` با `sha256` برای حذف تکرار |
| ممنوع | `bk`، `localStorage` و وصله‌های یک‌باره وارد نمی‌شوند |

## ۱۲. فهرست تجمیعی جدول‌ها

| ماژول | سطح | جدول‌ها | تعداد |
|---|---|---|---:|
| `platform` | پلتفرم | `plat_tenants`، `plat_tenant_status_history`، `plat_data_locations`، `plat_modules`، `plat_module_dependencies`، `plat_features`، `plat_limit_definitions`، `plat_catalog_items`، `plat_catalog_item_versions`، `plat_catalog_item_grants`، `plat_prices`، `plat_discounts`، `plat_billing_accounts`، `plat_subscriptions`، `plat_subscription_items`، `plat_subscription_changes`، `plat_subscription_status_history`، `plat_entitlement_overrides`، `plat_feature_flags`، `plat_feature_flag_rules`، `plat_entitlement_snapshots`، `plat_module_states`، `plat_usage_counters`، `plat_usage_snapshots`، `plat_invoices`، `plat_invoice_lines`، `plat_tax_rules`، `plat_payments`، `plat_payment_allocations`، `plat_dunning_policies`، `plat_dunning_events`، `plat_payment_provider_accounts`، `plat_provider_webhook_events`، `plat_signup_requests`، `plat_provisioning_runs`، `plat_offboarding_cases`، `plat_data_exports`، `plat_demo_templates`، `plat_demo_instances`، `plat_number_counters`، `plat_leads`، `plat_permissions`، `plat_data_classes`، `plat_role_templates`، `plat_role_template_permissions`، `plat_sod_rules`، `plat_staff_users`، `plat_staff_role_assignments`، `plat_staff_sessions`، `plat_staff_mfa_methods`، `plat_staff_recovery_codes`، `plat_support_access_requests`، `plat_support_sessions`، `plat_tenant_keys`، `plat_error_events`، `plat_ref_currencies`، `plat_ref_countries`، `plat_ref_cities`، `plat_localization_packs`، `plat_seed_templates` | ۶۰ |
| `identity` | پلتفرم | `idn_users`، `idn_sessions`، `idn_mfa_methods`، `idn_recovery_codes`، `idn_one_time_tokens`، `idn_invitations`، `idn_login_attempts`، `idn_user_preferences`، `idn_api_clients`، `idn_api_keys`، `idn_sso_connections` | ۱۱ |
| `company-core` | Tenant | `core_company_profiles`، `core_legal_entities`، `core_org_units`، `core_locations`، `core_job_titles`، `core_persons`، `core_projects`، `core_project_parties`، `core_business_partners`، `core_partner_roles`، `core_partner_contacts`، `core_partner_aliases`، `core_units`، `core_disciplines`، `core_settings`، `core_memberships`، `core_roles`، `core_role_permissions`، `core_role_assignments`، `core_access_overrides`، `core_project_members`، `core_module_activations`، `core_sod_policies`، `core_security_policies` | ۲۴ |
| `workflow`، `forms` | Tenant | `wf_definitions`، `wf_definition_versions`، `wf_approver_chains`، `wf_approver_chain_members`، `wf_requests`، `wf_request_stages`، `wf_stage_groups`، `wf_stage_group_members`، `wf_tasks`، `wf_actions`، `wf_delegations`، `wf_authority_rules`؛ `frm_form_types`، `frm_form_versions`، `frm_submissions` | ۱۵ |
| `numbering` | Tenant | `num_series`، `num_counters`، `num_issued_numbers` | ۳ |
| `documents` | Tenant | `doc_files`، `doc_file_versions`، `doc_uploads`، `doc_links`، `doc_share_links`، `doc_templates`، `doc_template_versions` | ۷ |
| `notification` | Tenant | `ntf_notifications`، `ntf_preferences`، `ntf_email_messages`، `ntf_webhook_endpoints`، `ntf_webhook_deliveries` | ۵ |
| `calendar` | Tenant | `cal_calendars`، `cal_calendar_exceptions`، `cal_calendar_shifts` | ۳ |
| `fx` | Tenant | `fx_rates`، `fx_rate_sources` | ۲ |
| `jobs` | Tenant | `job_operations`، `job_tasks` | ۲ |
| `import-export` | Tenant | `imx_import_batches`، `imx_id_map`، `imx_mapping_profiles` | ۳ |
| زیرساخت داخلی | Tenant | `sys_outbox`، `sys_inbox`، `sys_idempotency_keys` | ۳ |
| `audit` | پایگاه داده‌ی جدا | `aud_events` (Tenant)، `aud_platform_events`، `aud_chain_seals` (پلتفرم) | ۳ |
| `project-controls` | Tenant | `pc_project_settings`، `pc_activities`، `pc_activity_relations`، `pc_schedule_runs`، `pc_activity_schedule`، `pc_baselines`، `pc_baseline_activities`، `pc_progress_periods`، `pc_progress_snapshots`، `pc_progress_weights`، `pc_mto_items`، `pc_cost_categories`، `pc_cost_accounts`، `pc_cost_entries`، `pc_resource_estimates`، `pc_overhead_items`، `pc_project_targets`، `pc_change_requests`، `pc_risks`، `pc_delay_events`، `pc_delay_event_activities`، `pc_claims`، `pc_claim_lines`، `pc_claim_submissions`، `pc_lookahead_plans`، `pc_org_positions` | ۲۶ |
| `site` | Tenant | `site_settings`، `site_report_units`، `site_report_unit_members`، `site_daily_reports`، `site_report_work_lines`، `site_report_crew_members`، `site_report_attendance`، `site_report_equipment`، `site_report_deliveries`، `site_report_document_progress`، `site_report_completed_activities`، `site_report_procurement_progress`، `site_report_stoppages`، `site_report_addenda`، `site_report_employer_changes`، `site_work_items`، `site_store_movements`، `site_welfare_services` | ۱۸ |
| `engineering` | Tenant | `eng_document_packages`، `eng_documents`، `eng_progress_stage_sets`، `eng_progress_stages`، `eng_document_revisions`، `eng_transmittals`، `eng_transmittal_items`، `eng_rfis`، `eng_submittals`، `eng_comments` | ۱۰ |
| `procurement` | Tenant | `prc_settings`، `prc_supplier_profiles`، `prc_items`، `prc_item_lots`، `prc_purchase_requests`، `prc_purchase_request_lines`، `prc_rfqs`، `prc_rfq_invitations`، `prc_quotations`، `prc_quotation_lots`، `prc_evaluations`، `prc_award_lines`، `prc_purchase_orders`، `prc_po_lines`، `prc_po_revisions`، `prc_po_milestones`، `prc_po_vendor_documents`، `prc_goods_receipts`، `prc_goods_receipt_lines` | ۱۹ |
| `contracts` | Tenant | `con_contracts`، `con_contract_amendments`، `con_payment_sections`، `con_contract_items`، `con_item_milestones`، `con_item_instalment_plans`، `con_boq_lines`، `con_boq_work_links`، `con_terms_lines`، `con_statements`، `con_statement_revisions`، `con_statement_lines`، `con_statement_deductions`، `con_disputes`، `con_dispute_resolutions`، `con_variations`، `con_handovers`، `con_estimates`، `con_estimate_lines`، `con_rate_library_items` | ۲۰ |
| `subcontracts` | Tenant | `sub_subcontracts`، `sub_amendments`، `sub_lines`، `sub_line_stages`، `sub_line_activities`، `sub_work_item_rates`، `sub_advance_instalments`، `sub_deduction_rules`، `sub_work_measurements`، `sub_statements`، `sub_statement_lines`، `sub_statement_adjustments`، `sub_statement_discrepancies`، `sub_statement_revisions`، `sub_ledger_entries`، `sub_settlements`، `sub_settings` | ۱۷ |
| `finance` | Tenant | `fin_ledger_settings`، `fin_fiscal_years`، `fin_periods`، `fin_accounts`، `fin_detail_groups`، `fin_detail_accounts`، `fin_account_detail_rules`، `fin_event_types`، `fin_account_mappings`، `fin_operations`، `fin_vouchers`، `fin_voucher_lines`، `fin_cost_elements`، `fin_tax_codes`، `fin_sales_invoices`، `fin_sales_invoice_lines`، `fin_purchase_invoices`، `fin_purchase_invoice_lines`، `fin_commitments`، `fin_commitment_plan_lines`، `fin_payment_requests`، `fin_payment_request_lines`، `fin_payments`، `fin_payment_batches`، `fin_payment_batch_lines`، `fin_receipts`، `fin_petty_cash_funds`، `fin_petty_cash_transactions`، `fin_guarantees`، `fin_bank_accounts`، `fin_partner_bank_accounts` | ۳۱ |
| `hr` | Tenant | `hr_employees`، `hr_employee_children`، `hr_employment_contracts`، `hr_contract_pay_items`، `hr_assignments`، `hr_rotation_patterns`، `hr_rotation_adjustments`، `hr_pay_schemes`، `hr_payroll_settings`، `hr_legal_parameter_versions`، `hr_tax_brackets`، `hr_employee_pay_terms`، `hr_attendance_days`، `hr_clock_imports`، `hr_clock_punches`، `hr_clock_unmatched`، `hr_timesheet_periods`، `hr_timesheet_lines`، `hr_payroll_runs`، `hr_payroll_lines`، `hr_payroll_line_items`، `hr_payslips`، `hr_leave_ledger`، `hr_leave_balances`، `hr_loans`، `hr_loan_instalments`، `hr_time_requests`، `hr_money_requests`، `hr_settlements`، `hr_hiring_requests`، `hr_salary_structure_proposals` | ۳۱ |
| `equipment` | Tenant | `eqp_assets`، `eqp_allocations`، `eqp_rate_agreements`، `eqp_rate_agreement_revisions`، `eqp_usage_records` | ۵ |
| `hse-quality` | Tenant | `hse_incidents`، `hse_inspections`، `hse_inspection_findings`، `hse_safety_statistics`، `hse_inspection_requests`، `hse_ncrs`، `hse_punch_items`، `hse_itp_plans`، `hse_itp_items` | ۹ |
| `correspondence` | Tenant | `cor_letters`، `cor_letter_parties`، `cor_letter_links`، `cor_letter_settings`، `cor_meetings`، `cor_meeting_attendees`، `cor_meeting_actions` | ۷ |
| `company-management` | Tenant | `cm_objectives`، `cm_kpi_definitions`، `cm_kpi_targets`، `cm_policies`، `cm_org_structure_versions` | ۵ |
| **جمع** | | | **۳۳۹** |

بعدی (بیرون از جمع): `fin_fx_revaluations`، `fin_period_balances`، `rpt_saved_reports`، `srch_index_entries`.

## ۱۳. پرسش‌های باز برای مالک

> **تصمیم (ADR-012، ۱۴۰۵/۰۹/۰۵):** مالک پیشنهادهای این بخش را پذیرفت. هر جا پیش‌فرض پیشنهادی آمده، همان اجرا می‌شود؛ تصمیم صریح موارد بدون پیش‌فرض و مواردی که هنوز با مالک یا کارشناس است در [DECISION_LOG](../../DECISION_LOG.md) ADR-012.

| # | پرسش | پیش‌فرض پیشنهادی |
|---|---|---|
| ۱ | کدینگ حساب **برای هر Legal Entity** جدا باشد یا یکی برای کل Tenant؟ | جدا (هر دفتر مالی کدینگ خودش) با امکان کپی |
| ۲ | دیسیپلین‌ها و فازها در Core بمانند (چون Site و Engineering بدون Project Controls هم لازمشان دارند) یا در Project Controls با رفتار جایگزین؟ | Core |
| ۳ | طرف‌های پروژه (کارفرما، مشاور) در رجیستر پایه‌ی پروژه (`core_project_parties`) هم ثبت شوند؟ ADR-006 فقط نام، کد، وضعیت، تاریخ و واحد را نام برده | بله، اختیاری |
| ۴ | معنای کلیدهای تحلیل‌نشده: `drTag`، `notes[]`، `rlOh[]`، `docs[]` در برابر `mdr[]`، `pitIgn[]`، مجموعه‌های `ltrs` و `stfx`، دفترهای جانبی `u/*/frs` | بررسی در Phase 6 هنگام انتقال هر ماژول؛ تا آن زمان در Import «نگه‌داشته در `imx` بدون مقصد» |
| ۵ | `pitIgn[]` همان «اقلام MTO خارج از خرید» است؟ | پرچم `is_excluded` |
| ۶ | هزینه‌ی واقعی پروژه وقتی Finance فعال است فقط Projection رویدادهای مالی باشد (یک منبع، D-27) و ورود دستی هزینه در Project Controls بسته شود؟ | بله |
| ۷ | نرخ‌های پیمانکار جزء (قدیمی در سند محرمانه‌ی جدا `hrw`) در کلاس **C** با فیلتر ستون کافی است، یا باید **R** و رمزشده باشد؟ | C (برای جمع و گزارش لازم است؛ SECURITY Q-08) |
| ۸ | پایگاه داده‌ی Audit جدا روی هاست با مجوز جدا قابل ساخت است؟ (SECURITY Q-07) | اگر نه: همان پایگاه داده با Trigger مانع `UPDATE`/`DELETE`، تا ADR-007 |
| ۹ | صف `job_tasks` یک ایندکس سراسری بدون `tenant_id` در ابتدا دارد (برای برداشت کار). این استثنای قاعده‌ی ایندکس پذیرفته است؟ | بله، فقط برای جدول‌های صف (`job_tasks`، `sys_outbox`) و با دسترسی `JobRunner` |
| ۱۰ | حداکثر عمق نگهداری `pc_schedule_runs` و `pc_activity_schedule` (هر اجرای CPM) | فقط آخرین اجرا + اجرای هر Cut-off |
| ۱۱ | Import داده‌ی قدیمی (ADR-004) Audit قدیمی `P.audit[]` را هم وارد کند؟ | بله، با `actor_kind = system` و برچسب `legacy` |
