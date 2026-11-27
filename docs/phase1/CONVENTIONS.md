# قراردادهای مشترک معماری (Architecture Conventions)

- **وضعیت:** **تأییدشده** (ADR-012)؛ مبنای مشترک همه‌ی سندهای Phase 1 (هر سند به همین قراردادها ارجاع می‌دهد و آن‌ها را تکرار یا نقض نمی‌کند)
- **مبنا:** ADR-009 (Modular Monolith)، ADR-010 (TypeScript، NestJS، Kysely، MariaDB)، ADR-011 (پایگاه داده‌ی مشترک، جداسازی سه‌لایه)، TECH_STACK بخش ۷، Master Prompt بندهای ۹، ۱۳، ۱۵، ۱۸، ۱۹، ۲۰

تغییر هر بند این سند = ADR تازه.

## ۱. شناسه‌ی ماژول‌ها

شناسه‌ها همان ARCHITECTURE_BLUEPRINT بخش ۳ است و در کد، مجوز، رویداد، API و نام جدول یکسان به کار می‌رود.

| گروه | شناسه | پیشوند جدول |
|---|---|---|
| پلتفرم | `platform` | `plat_` |
| | `identity` | `idn_` |
| | `company-core` | `core_` |
| | `console` (ADR-028؛ فقط مسیرهای HTTP در ساخت Console، بدون جدول) | `cns_` |
| سرویس مشترک | `workflow`، `forms`، `numbering`، `documents`، `notification`، `calendar`، `fx`، `import-export`، `reporting`، `search`، `audit`، `localization`، `jobs` | `wf_`، `frm_`، `num_`، `doc_`، `ntf_`، `cal_`، `fx_`، `imx_`، `rpt_`، `srch_`، `aud_`، `loc_`، `job_` |
| ماژول تجاری | `project-controls`، `site`، `engineering`، `procurement`، `contracts`، `subcontracts`، `finance`، `hr`، `equipment`، `hse-quality`، `risk` (ADR-025)، `correspondence`، `company-management`؛ رزرو ADR-029 (برنامه‌ریزی‌شده، بدون کد): `inventory`، `manufacturing`، `sales`، `energy`، `analytics`؛ رزرو ADR-043: `portfolio`، `document-control`، `power-generation`، `trade`، `retail` | `pc_`، `site_`، `eng_`، `prc_`، `con_`، `sub_`، `fin_`، `hr_`، `eqp_`، `hse_`، `risk_`، `cor_`، `cm_`؛ `inv_`، `mfg_`، `sal_`، `enr_`، `anl_`؛ `pf_`، `dc_`، `pg_`، `trd_`، `rtl_` |
| زیرساخت داخلی | Outbox، Idempotency | `sys_` |

## ۲. پایگاه داده

| موضوع | قرارداد |
|---|---|
| نام‌ها | `snake_case`؛ جدول = `<پیشوند>_<موجودیت جمع>` (مثلاً `fin_vouchers`)؛ ستون کلید خارجی `<موجودیت مفرد>_id` |
| شناسه | **UUIDv7** تولیدشده در برنامه، ذخیره `BINARY(16)`؛ در API رشته‌ی استاندارد UUID. دلیل: ترتیب زمانی برای ایندکس، بدون شمارنده‌ی قابل حدس (IDOR)، قابل ادغام بین پایگاه‌ها هنگام انتقال Tenant (ADR-011) |
| جدول‌های Tenant | ستون اول `tenant_id BINARY(16) NOT NULL`؛ کلید اصلی `(tenant_id, id)`؛ **همه‌ی** کلیدهای خارجی ترکیبی `(tenant_id, x_id)`؛ همه‌ی ایندکس‌ها با `tenant_id` شروع می‌شوند |
| جدول‌های سطح پلتفرم (Control Plane) | فقط در ماژول‌های `platform` و `identity` (پیشوند `plat_` و `idn_`)؛ فهرست بسته و صریح در DATA_MODEL. کلید اصلی فقط `id`. اگر به یک Tenant مربوط‌اند (مثل `plat_subscriptions`)، ستون **`tenant_id`** به‌عنوان کلید خارجی ساده به `plat_tenants.id` دارند. تشخیص «جدول Tenant» با **پیشوند** است نه با وجود ستون: لایه‌ی Scope‌دار فقط جدول‌های غیر `plat_`/`idn_` را می‌شناسد و ماژول‌های Tenant به جدول‌های `plat_`/`idn_` دسترسی ندارند (بررسی خودکار مرز در CI) |
| ستون‌های استاندارد هر جدول تجاری | `created_at`، `created_by`، `updated_at`، `updated_by`، `version INT` (قفل خوش‌بینانه)؛ در صورت نیاز `deleted_at` (حذف نرم) و `status` |
| زمان | لحظه‌ها `DATETIME(3)` به **UTC**؛ تاریخ‌های کسب‌وکار (تاریخ سند، تاریخ قرارداد) `DATE` بدون منطقه‌ی زمانی؛ نمایش شمسی یا میلادی فقط در لایه‌ی نمایش (D-13) |
| پول | `DECIMAL(24,4)` + ستون `currency CHAR(3)` (ISO 4217)؛ محاسبه با decimal.js؛ گرد کردن فقط در نقاط تعریف‌شده‌ی هر محاسبه (D-10 تا D-12)؛ نرخ ارز `DECIMAL(24,10)` با تاریخ و منبع |
| مقدار و درصد | مقدار `DECIMAL(24,6)`؛ درصد به‌صورت کسر `DECIMAL(9,6)` (۰ تا ۱)، نه عدد ۰ تا ۱۰۰ |
| متن | `utf8mb4_unicode_ci`؛ نام‌های چندزبانه در جدول ترجمه یا ستون JSON `{"fa":…,"en":…}` (تصمیم هر موجودیت در DATA_MODEL) |
| رمزگذاری ستون حساس | `VARBINARY` + ستون شناسه‌ی کلید + در صورت نیاز ستون Blind Index (HMAC) برای جست‌وجوی برابری (SECURITY_ARCHITECTURE) |
| Audit | در **پایگاه داده‌ی جدا** که کاربر برنامه فقط INSERT و SELECT دارد (SECURITY_ARCHITECTURE). استثنای پیشوند: `aud_platform_events` و `aud_chain_seals` سطح پلتفرم‌اند ولی پیشوند `aud_` دارند چون در همان پایگاه داده‌اند |
| ریشه‌ی داده‌ی Tenant | جدول‌های Tenant **هیچ کلید خارجی به `plat_tenants` ندارند** (جدول‌های پلتفرم ممکن است به پایگاه داده‌ی Control Plane جدا منتقل شوند؛ ADR-011). ریشه‌ی هر Tenant `core_company_profiles` است |
| داده‌ی مرجع سراسری | الگوها و داده‌ی مرجع مشترک همه‌ی Tenantها (کشورها، واحدها، الگوی کدینگ حساب) در `plat_ref_*` و `plat_seed_templates`؛ هنگام ساخت Tenant یا فعال‌سازی ماژول **کپی** می‌شوند |
| استثنای ایندکس و کلید | جدول‌های صف (`job_tasks`، `sys_outbox`) ایندکس سراسری `(status, available_at)` بدون `tenant_id` در ابتدا دارند (خواندن Cron برای همه‌ی Tenantها)؛ شمارنده‌ها (`num_counters`) کلید طبیعی `(tenant_id, series_id, period)` دارند |
| JSON | فقط برای داده‌ی بدون پرس‌وجو (تنظیمات، Snapshot)؛ داده‌ی قابل جست‌وجو یا دارای رابطه، ستون و جدول |
| حذف | سند مالی و سند تأییدشده **هرگز حذف نمی‌شود**؛ ابطال یا سند معکوس. حذف فیزیکی فقط برای پیش‌نویس و با Audit |
| Migration | Kysely Migrator، فقط رو به جلو در Production، هر Migration قابل اجرای دوباره نیست ولی برگشت با Migration تازه |

## ۳. نام‌گذاری در کد، مجوز و رویداد

| چیز | قالب | مثال |
|---|---|---|
| مجوز (Permission) | `<module>.<resource>.<action>` | `finance.voucher.post`، `site.daily-report.approve` |
| رویداد دامنه | `<module>.<entity>.<فعل گذشته>` | `site.report.approved` |
| Endpoint | `/api/v1/<module>/<resource>` | `/api/v1/finance/vouchers` |
| Entitlement | شناسه‌ی ماژول + در صورت نیاز ویژگی | `finance`، `finance:multi-currency` |
| Feature Flag | `<module>.<flag>` | `site.offline-mode` |

## ۴. Scopeها (Master Prompt بند ۱۳)

ترتیب از گسترده به محدود: `platform` ← `company` (Tenant) ← `legal-entity` ← `org-unit` ← `project` ← `own` (رکوردهای ساخته‌شده یا واگذارشده به خود کاربر). هر انتساب نقش یک Scope دارد. «دید کل شرکت» یعنی Scope `company`، نه یک مکان یا واحد (ADR-005).

## ۵. نشست، هویت و جداسازی (مبنای مشترک API_STRATEGY و SECURITY_ARCHITECTURE)

| موضوع | تصمیم |
|---|---|
| نشست مرورگر | **نشست سمت سرور** با شناسه‌ی تصادفی در کوکی `__Host-pax_sid` (`HttpOnly`، `Secure`، `SameSite=Lax`، `Path=/`)؛ نه JWT در مرورگر |
| Tenant فعال | در خود نشست؛ تغییر Company = صدور نشست تازه (Session Rotation) |
| CSRF | توکن هم‌گام با نشست در سرتیتر `X-CSRF-Token` برای همه‌ی درخواست‌های تغییردهنده + بررسی `Origin` |
| کاربران پلتفرم | **جدا** از کاربران مشتری (`plat_staff_users`)، نشانی جدا (`admin.`)، کوکی جدا، MFA اجباری |
| رمز عبور | Argon2id (پیاده‌سازی WebAssembly، بدون ماژول بومی)؛ قواعد NIST SP 800-63B |
| MFA | TOTP + کدهای بازیابی در شروع؛ WebAuthn بعداً؛ اجباری برای مدیر شرکت و کاربران پلتفرم، قابل اجباری کردن برای همه توسط شرکت |
| دسترسی ماشین به ماشین (بعدی) | API Key یا OAuth 2.0 Client Credentials با Scope، هر کلید متعلق به یک Tenant |
| پاسخ به رکورد Tenant دیگر **یا رکورد خارج از Scope کاربر در همان Tenant** | **۴۰۴**، نه ۴۰۳ (TENANCY_MODEL بخش ۶؛ PERMISSION_MODEL). ۴۰۳ فقط وقتی کاربر رکورد را می‌بیند ولی اجازه‌ی آن عمل را ندارد |
| ذخیره‌ی نشست | **پایگاه داده منبع حقیقت** (فقط Hash شناسه ذخیره می‌شود)؛ Redis فقط Cache اختیاری (SECURITY_ARCHITECTURE) |
| کوکی Console | `__Host-pax_admin_sid`، برنامه‌ی Passenger جدا روی `admin.` (API_STRATEGY) |

## ۶. API

REST با JSON؛ نام فیلدها در JSON **camelCase** (ستون‌های پایگاه داده snake_case؛ تبدیل در لایه‌ی Kysely)؛ نسخه در مسیر (`/v1`)؛ عمل روی منبع `POST /<resource>/{id}/<action>`؛ قرارداد OpenAPI تولیدشده از طرح‌های Zod؛ خطا با قالب RFC 9457 (`application/problem+json`)؛ صفحه‌بندی Cursor؛ `Idempotency-Key` برای ایجاد عملیات مالی و ارسال درخواست‌ها؛ `ETag` / `If-Match` بر پایه‌ی ستون `version` برای ویرایش هم‌زمان.

## ۷. مرزهای ماژول

طبق ARCHITECTURE_BLUEPRINT بخش ۱: بدون دسترسی مستقیم به جدول ماژول دیگر؛ فقط رابط عمومی یا رویداد با Outbox (`sys_outbox`)؛ مصرف‌کننده‌ی Idempotent.
