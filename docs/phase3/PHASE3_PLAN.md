# Phase 3 — SaaS Platform Foundation: برنامه

- **وضعیت:** **تأییدشده؛ در حال اجرا** (ADR-023، ۱۴۰۵/۰۹/۰۶). نقطه‌ی بازیابی پایان Phase 2: برچسب Git `phase-2-complete`.
- **مبنا:** [ROADMAP](../phase1/ROADMAP.md) بخش Phase 3؛ [MODULE_DEVELOPMENT_STRATEGY](../strategy/MODULE_DEVELOPMENT_STRATEGY.md) (ADR-025)؛ ADR-009 تا ADR-012، ADR-017، ADR-019 تا ADR-023؛ [CONVENTIONS](../phase1/CONVENTIONS.md)، [DATA_MODEL](../phase1/DATA_MODEL.md)، [PERMISSION_MODEL](../phase1/PERMISSION_MODEL.md)، [WORKFLOW_ENGINE](../phase1/WORKFLOW_ENGINE.md)، [SUBSCRIPTION_MODEL](../phase1/SUBSCRIPTION_MODEL.md)، [API_STRATEGY](../phase1/API_STRATEGY.md)، [SECURITY_ARCHITECTURE](../phase1/SECURITY_ARCHITECTURE.md)، [TENANCY_MODEL](../phase1/TENANCY_MODEL.md)، [DESIGN.md](../../DESIGN.md)؛ [AI_READINESS_ASSESSMENT](../ai/AI_READINESS_ASSESSMENT.md)، [AI_MEMORY_ARCHITECTURE](../ai/AI_MEMORY_ARCHITECTURE.md)، [AI_ACTION_POLICY](../ai/AI_ACTION_POLICY.md)، [INFRASTRUCTURE_STRATEGY](../ops/INFRASTRUCTURE_STRATEGY.md)
- **قیدهای مالک:** هیچ تغییر Production، هزینه‌ی خارجی، API پولی، اشتراک تجاری یا سرویس خارجی، و هیچ تغییر اساسی در معماری تأییدشده بدون تأیید مالک. Push به مخزن به معنی انتشار Production نیست. فقط داده‌ی ساختگی.

## ۱. Scope

هسته‌ی واقعی و امن که هر ماژول روی آن سوار می‌شود (فهرست مالک، ADR-023):

| # | حوزه | بسته |
|---|---|---|
| 1 | Company Core | 3.4 |
| 2 | Multi-Tenant (جداسازی) | 3.1 |
| 3 | Authentication | 3.3 |
| 4 | Authorization و Permission Engine | 3.4 |
| 5 | Module Registry | 3.0، 3.2 |
| 6 | Subscription Entitlements | 3.2 |
| 7 | Workflow Infrastructure | 3.6 |
| 8 | Audit Infrastructure | 3.1، 3.5 |
| 9 | Secure Business API Foundations | 3.0، 3.5 |
| 10 | AI Readiness Foundations (فقط قلاب) | بخش ۴، داخل بسته‌ها |

به‌اضافه‌ی پوسته‌ی واقعی برنامه (`apps/web`) روی Design System و کیفیت و عملیات.

**خارج از Scope:** ماژول‌های تجاری (Phase 6)؛ سرویس `forms` و تعریف‌های گردش کار هر ماژول (6.2)؛ Owner Console (Phase 4)؛ Workspaceهای کامل (Phase 5)؛ پرداخت واقعی؛ داده‌ی واقعی مشتری؛ **هر تماس با ارائه‌دهنده‌ی AI، Embedding، Vector Store، Memory Engine، موتور سیاست AI و رابط AI واقعی**؛ هر تغییر Production؛ ادغام نمایش متحرک در صفحه‌ی اصلی (منتظر تأیید بصری مالک).

**هم‌راستاسازی با ROADMAP:** «Workflow Infrastructure» به درخواست مالک از 6.2 به Phase 3 آمد: فقط **هسته‌ی موتور** (بسته‌ی 3.6). سرویس `forms` و تعریف گردش کار ماژول‌ها در 6.2 می‌مانند.

## ۲. بسته‌های کاری (به ترتیب اجرا)

| # | بسته | Deliverables | وابستگی |
|---|---|---|---|
| 3.0 | **زیرساخت مخزن و API** | جایگزینی Spike در `apps/api` با ساختار ماژول (`src/modules/<id>/{public-api.ts,manifest.ts,application,infra,http}`)؛ **Module Registry** (بارگذاری Manifestها با Zod، اعتبارسنجی وابستگی و چرخه، شناسه و پیشوند یکتا)؛ `RequestContext`؛ پایه‌ی Secure Business API (Zod در `packages/shared`، RFC 9457، Idempotency-Key، `@Public`/مجوز اجباری روی هر مسیر)؛ Lint مرز ماژول و Controller نازک؛ ارتقای Node به 24 (Mac، CI، Staging)؛ اسکریپت استقرار با `releases/<id>` و برگشت | — |
| 3.1 | **لایه‌ی داده و جداسازی** | Kysely با Scope اجباری `tenant_id` (Plugin که پرس‌وجوی بدون Scope را رد می‌کند)؛ Migrationهای پایه با پیشوند ماژول؛ کلید و FK ترکیبی؛ کاربر پایگاه داده‌ی `app` و `migrate` جدا؛ **پایگاه داده‌ی Audit جدا** (کاربر `app` فقط `INSERT`/`SELECT`)؛ قرارداد `DataClass` روی فیلدها | 3.0 |
| 3.2 | **`platform`** | Tenant، Plan، Subscription، **Entitlement** (Snapshot نسخه‌دار، کلید `<module>:<feature>`، Fail Closed)، Limitها و `plat_usage_counters`، Feature Flag؛ اتصال Registry به Entitlement (ماژول غیر Entitled = مسیرها ۴۰۴، ابزارها پنهان)؛ بدون پرداخت | 3.1 |
| 3.3 | **`identity`** | ورود با Argon2id (WASM)، TOTP و کدهای بازیابی، **Step-up MFA**، نشست سمت سرور در پایگاه داده (`__Host-pax_sid`)، CSRF، دعوت، بازیابی رمز، محدودیت تلاش و قفل | 3.1 |
| 3.4 | **`company-core` و Permission Engine** | پروفایل شرکت، Legal Entity، واحدها، کارکنان پایه، رجیستر پروژه (ADR-006)، طرف‌های تجاری، عضویت؛ نقش و مجوز با Scope؛ `authz.assert`، `authz.scopeFilter`، `authz.check`، `authz.explain`؛ Snapshot دسترسی مؤثر با `access_version`؛ تفکیک وظایف پایه؛ فهرست اقدام‌های حساس (P-6)؛ تنظیمات (گرد کردن D-12، تقویم D-13) | 3.2، 3.3 |
| 3.5 | **سرویس‌های مشترک پایه** | `audit` (زنجیره‌ی Hash، `channel`، `ai_interaction_id`)، `numbering` (D-74)، `jobs` (صف `sys_jobs` + Cron)، Outbox/Inbox، `localization` (C-01 تا C-09 + نرمال‌سازی فارسی)، `calendar` (C-10 تا C-15)، `documents` (پشت `FileStorage`)، `notification` (پایه + SSE)، سرویس HTTP خروجی واحد (Allowlist، Timeout، Streaming)، رابط‌های `Cache`، `SearchIndex` | 3.1، 3.4 |
| 3.6 | **Workflow Infrastructure** | هسته‌ی موتور WORKFLOW_ENGINE: تعریف نسخه‌دار، قواعد مسیر، Resolverهای شرکت‌کننده (فقط کاربر واقعی)، Approval Authority و `checkAuthority`، `startRequest` در همان تراکنش، `previewRoute`، اقدام‌های فقط‌افزودنی با زنجیره‌ی Hash، مهلت و Escalation با `jobs`، جانشینی، `origin_channel`؛ اصلاح‌های D-69 تا D-73؛ بدون `forms` و بدون تعریف ماژول‌ها (یک تعریف آزمایشی ساختگی برای تست) | 3.4، 3.5 |
| 3.7 | **`packages/domain/money`** | Decimal، تخصیص و گرد کردن (D-10، D-11) با تست | — (موازی) |
| 3.8 | **برنامه‌ی وب `apps/web`** | پوسته‌ی واقعی روی `@pax/ui` (گزینه‌ی A): ورود و MFA، انتخاب شرکت، داشبورد، تنظیمات شرکت، ساختار سازمانی و رجیستر پروژه، کاربران و نقش‌ها، کارتابل گردش کار، اعلان‌ها؛ فارسی، انگلیسی، فرانسوی؛ روشن و تیره؛ موبایل. **الگوهای مشترک تجربه‌ی کاربری برای همه‌ی ماژول‌ها (ADR-025):** جدول داده با فیلتر پیشرفته، نماهای ذخیره‌شده، اقدام گروهی، پنل جزئیات، میانبر صفحه‌کلید | 3.3، 3.4، 3.6 |
| 3.9 | **کیفیت و عملیات** | Structured Logging (D-33) با Redaction؛ تست‌های امنیتی بخش ۵؛ تمرین Restore روی Staging؛ CSP با Hash؛ `CHANGELOG.md`؛ پشتیبان رمزشده و کشیدن به Mac مالک | همه |

## ۳. Acceptance Criteria

| # | معیار |
|---|---|
| AC-01 | تست جداسازی TENANCY_MODEL بخش ۶ برای **همه‌ی** Endpointها و فراخوان‌های درون‌فرایندی سبز (کاربر Tenant الف با شناسه‌ی رکورد Tenant ب ← ۴۰۴) |
| AC-02 | هر مسیر مجوز یا `@Public` دارد (بررسی در Boot)؛ Deny by Default (D-30) و تفکیک وظایف پایه سبز |
| AC-03 | ورود، MFA، Step-up، نشست، دعوت و بازیابی رمز روی Staging کار می‌کنند؛ رمز و Secret هیچ‌جا در مخزن نیست |
| AC-04 | Module Registry: Manifest نامعتبر، وابستگی گم‌شده یا چرخه‌ی وابستگی ← شکست Boot با پیام روشن؛ ماژول غیر Entitled ← `403` با نوع `module-not-entitled` (SUBSCRIPTION_MODEL ۳-۳؛ اصلاح ۱۴۰۵/۰۹/۰۶: پیش‌تر به اشتباه ۴۰۴ نوشته شده بود) |
| AC-05 | Entitlement: تغییر اشتراک ← Snapshot تازه و اثر فوری؛ خطای خواندن Snapshot ← Fail Closed |
| AC-06 | لغو نقش یا Scope ← درخواست بعدی همان کاربر رد می‌شود، بدون انتظار برای Cache (`access_version`) |
| AC-07 | Workflow: درخواست ساختگی از ارسال تا تأیید و رد با مسیر، Authority، مهلت و جانشینی؛ زنجیره‌ی Hash دستکاری را کشف می‌کند؛ تأییدکننده‌ی غیرمجاز رد می‌شود |
| AC-08 | Audit: کاربر `app` نمی‌تواند Audit را `UPDATE`/`DELETE` کند؛ هر اقدام حساس با `channel` ثبت می‌شود |
| AC-09 | اولین تمرین Restore روی Staging انجام و زمانش ثبت شده (سناریوی ۱۷) |
| AC-10 | ۱۲ تست مرجع منطق قدیمی و همه‌ی تست‌های تازه در CI روی Node 24 سبز |
| AC-11 | برنامه‌ی وب در سه زبان، روشن و تیره، و موبایل بدون خطا؛ دسترس‌پذیری WCAG 2.2 AA در صفحه‌های ساخته‌شده |
| AC-12 | قلاب‌های AI بخش ۴ همه با Commit جدا و تست؛ **هیچ** وابستگی، کلید یا تماس با ارائه‌دهنده‌ی AI در کد |
| AC-13 | استقرار نسخه‌دار و برگشت روی Staging آزموده و در SERVER_CHANGELOG ثبت شده؛ Production دست‌نخورده |

## ۴. آماده‌سازی‌های AI در Phase 3

**برآورد اولیه: ۲۰ تا ۲۵ ساعت** (ADR-023). فقط قلاب‌های ساختاری که افزودنشان بعداً گران‌تر است؛ **بدون** ارائه‌دهنده، Embedding، Vector Store، Memory Engine، موتور سیاست یا رابط AI.

| # | آماده‌سازی | بسته | ساعت |
|---|---|---|---|
| PR-01 | `RequestContext.actor.channel` (`ui`\|`api`\|`ai`\|`job`\|`system`) و `aiInteractionId?` | 3.0 | ۱ |
| PR-02 + AP-01 | بخش `ai: { tools: [] }` در طرح Manifest با `actionClass` هشت‌گانه (خالی، بدون منطق) | 3.0 | ۱–۲ |
| PR-03 | Lint: Controller نازک، منطق فقط در Application Service | 3.0 | ۲ |
| PR-04 | `authz.check()` بدون پرتاب و `authz.explain()` | 3.4 | ۲–۳ |
| PR-05 | `origin_channel` در `wf_requests` و `wf_actions` (اکنون در خود Migration بسته‌ی 3.6) | 3.6 | ۰٫۵ |
| PR-06 | ستون‌های Nullable `channel` و `ai_interaction_id` در `aud_events` از Migration اول | 3.1/3.5 | ۱ |
| PR-07 + MP-03 | قاعده و تست: هر موجودیت قابل نمایه رویداد `…deleted`/`…voided` با `tenant_id` و `entity_ref` دارد | 3.5 | ۰٫۵ |
| PR-08 | رزرو کلیدهای `ai`، `ai:*` و Limitهای AI در کاتالوگ با وضعیت `coming-soon` | 3.2 | ۱ |
| PR-09 + MP-01 + AP-04 | رزرو فضای نام مجوز `ai.*` (از جمله `ai.memory.*`، `ai.policy.manage`، `ai.action.<class>`، `ai.agent.execute-high-risk`) و پیشوند `ai_` | 3.4 | ۰٫۵ |
| PR-10 | سرویس HTTP خروجی واحد با Streaming و Timeout جدا برای هر میزبان | 3.5 | ۲ |
| PR-11 | Kill Switch `ai.enabled` (پیش‌فرض خاموش، Fail Closed)؛ هیچ کلید `AI_*` تعریف نمی‌شود تا انتخاب ارائه‌دهنده | 3.2 | ۱ |
| PR-12 | نرمال‌سازی متن فارسی (ی/ي، ک/ك، نیم‌فاصله، ارقام) و رابط `SearchIndex` | 3.5 | ۳–۴ |
| PR-13 | افزودن `prompt`، `completion`، `messages` به فهرست Redaction لاگ | 3.9 | ۰٫۵ |
| PR-14 + MP-05 | ابزار تست جداسازی قابل گسترش به فراخوان درون‌فرایندی + تست لغو فوری دسترسی | 3.9 | ۲–۳ |
| PR-15 | آزمایش Staging: FULLTEXT فارسی با نرمال‌سازی و سقف اتصال SSE هم‌زمان (VECTOR: پاسخ معلوم است، MariaDB 11.4.14 ندارد) | 3.9 | ۲–۳ |
| | **جمع** | | **۲۰–۲۵** |

اقلامی که هسته‌ی عادی‌اند و جزو این برآورد **نیستند** (برای خود کاربران انسانی هم لازم‌اند): `access_version` (MP-02)، `DataClass` و `highestClass()` (MP-04)، فهرست اقدام‌های حساس (AP-02)، Step-up MFA (AP-03)، رابط‌های `Cache`، `FileStorage`، `JobQueue` (INFRASTRUCTURE_STRATEGY). اگر کار واقعی از ۲۵ ساعت بگذرد، پیش از ادامه گزارش می‌شود.

## ۵. Security Tests (اجباری برای بستن Phase)

| گروه | تست‌ها | محل اجرا |
|---|---|---|
| جداسازی و دسترسی | ST-01، ST-02، ST-03، ST-04، ST-05 + فراخوان درون‌فرایندی (PR-14) + لغو فوری (MP-05) | CI |
| نشست و هویت | ST-06، ST-07، ST-08، ST-09، ST-10 + Step-up MFA | CI |
| سرتیتر و CSP | ST-11 | CI و پس از استقرار Staging |
| رمزنگاری | ST-14 (اگر فیلد رمزشده در Phase 3 ساخته شود، مثلاً Secret TOTP) | CI |
| Audit | ST-15 | Staging |
| لاگ | ST-16 + PR-13 | CI |
| پشتیبان | ST-17 (تمرین اول) | Staging |
| زنجیره‌ی تأمین | ST-20 (وابستگی‌ها، Secret Scanning) | هر Push |
| Workflow | تست‌های WORKFLOW_ENGINE بخش ۱۲ (تأییدکننده‌ی غیرمجاز، دستکاری زنجیره، جانشینی بیش از Authority) | CI |
| Registry و Entitlement | Manifest نامعتبر، ماژول غیر Entitled، Fail Closed | CI |

ST-12 (بارگذاری)، ST-13 (XSS متن غنی)، ST-18 و ST-19 با ساخته شدن سطح مربوط (6.x و پیش از عرضه).

## ۶. نقاط نیازمند تأیید مالک

| # | نقطه | زمان | پیشنهاد |
|---|---|---|---|
| OA-1 | **سرویس ایمیل** برای دعوت و بازیابی رمز (H-16) | **تصمیم گرفته شد: ADR-024** | صندوق `notifications@pax-parmis.fr` با SMTP احرازشده؛ در Staging فقط به فهرست مجاز؛ سرویس تخصصی اروپایی پیش از عرضه با تأیید هزینه |
| OA-2 | **کلید پشتیبان بیرون از هاست** (ADR-012) | 3.9 | جفت کلید؛ کلید خصوصی فقط در مدیر رمز مالک (هرگز در گفتگو) |
| OA-3 | **بازبینی بصری پوسته‌ی `apps/web`** | پس از اولین صفحه‌های 3.8 | پیش از ساخت بقیه‌ی صفحه‌ها |
| OA-4 | **بستن Phase 3** | پایان | گزارش Acceptance Criteria و تست‌ها |
| OA-5 | هر هزینه، سرویس پولی، تغییر DNS، Production یا تغییر اساسی معماری | هر زمان | پرسیده می‌شود؛ پیش‌فرض: انجام نمی‌شود |

**بدون نیاز به تأیید جدا (زیر مجوز Phase 3، هر کدام در SERVER_CHANGELOG با راه برگشت):** ارتقای برنامه‌ی Staging به Node 24؛ جایگزینی Spike با API واقعی روی همان مسیر `/api` و همان محدودیت IP؛ ساخت پایگاه داده‌ی Audit و کاربرهای `app`/`migrate` جدای **Staging**؛ خطوط Cron صف Staging؛ پوشه‌های `releases/` Staging. Redis فعال نمی‌شود (نشست و Rate Limit در پایگاه داده).

## ۷. Risks

| ریسک | کاهش |
|---|---|
| تغییر IP مالک و قطع SSH | افزودن IP تازه در cPanel؛ استقرار از CI بعداً بررسی می‌شود |
| حجم کار برای یک نفر | ترتیب بسته‌ها؛ هر بسته با تست و Commit جدا؛ Workflow پس از هسته |
| خطای جداسازی Tenant | سه لایه‌ی مستقل + تست خودکار برای هر Endpoint و فراخوان درون‌فرایندی |
| سقف ۴۰۰ فرایند/Thread | `UV_THREADPOOL_SIZE=2`، تست با یک Worker، Semaphore برای SSE |
| Passenger و پیوند نمادین | آزمون در 3.0؛ جایگزین: جابه‌جایی اتمیک پوشه‌ها |
| Overengineering | Modular Monolith؛ Port/Adapter فقط برای وابستگی‌های زیرساختی فهرست‌شده؛ هیچ Microservice |
| بزرگ شدن آماده‌سازی AI | سقف ۲۵ ساعت و گزارش پیش از عبور |

## ۸. Completion Status

| بسته | وضعیت |
|---|---|
| 3.0 | **عمدتاً انجام شد (۱۴۰۵/۰۹/۰۶):** `packages/shared` (کاتالوگ ماژول‌ها، طرح Manifest با بخش رزرو `ai.tools` و هشت دسته، `RequestContext` با `channel`، RFC 9457)؛ Module Registry با بررسی وابستگی، چرخه، مجوز و Migration؛ بررسی Boot «هر مسیر `@Public` یا `@RequirePermission`»؛ Guard عمومی Deny by Default؛ `ZodPipe`؛ تست‌های معماری (فقط `public-api` بین ماژول‌ها، Controller نازک، بدون `process.env`/`fs` در ماژول‌ها)؛ Spike حذف شد؛ Node 24 روی Mac، CI و Staging؛ استقرار نسخه‌دار با برگشت روی Staging آزموده شد (AC-13). قلاب‌های AI انجام‌شده: PR-01، PR-02 + AP-01، PR-03. **مانده و منتقل‌شده:** ذخیره‌ی Idempotency-Key (به 3.5، همراه جدول‌های `sys_`)، تولید OpenAPI از Zod (همراه اولین Endpointهای واقعی در 3.3) |
| 3.1 | **انجام شد (۱۴۰۵/۰۹/۰۶):** `packages/db` با `TenantScopePlugin` (افزودن خودکار `tenant_id` به هر SELECT، JOIN، UPDATE و DELETE و گذاشتن آن در INSERT؛ رد جدول‌های پلتفرم و ناشناخته، SQL خام، DDL و INSERT…SELECT؛ ۱۷ تست)، UUIDv7، دسته‌بندی جدول با پیشوند، Helperهای Migration (کلید و FK ترکیبی)؛ `Database.tenant(ctx)` تنها راه دسترسی ماژول‌ها؛ ماژول `audit` با `aud_events` (ستون‌های `channel` و `ai_interaction_id`، PR-06)، `aud_platform_events`، `aud_chain_seals` در پایگاه داده‌ی جدا؛ Migration با کاربر `migrate`؛ روی Staging کاربر `app` بدون DDL و روی Audit فقط `SELECT, INSERT`. **Selftest روی Staging: ۱۴ از ۱۴** (FK ترکیبی، جداسازی خواندن، نوشتن، حذف و Join، نبود DDL، ST-15). فیلتر ستون بر اساس Data Class به 3.4 و مسیر `PlatformDb` به 3.2 رفت |
| 3.2 | **انجام شد (۱۴۰۵/۰۹/۰۶):** محاسبه‌گر خالص Entitlement در `@pax/shared` (طبق SUBSCRIPTION_MODEL ۳-۱ و ۳-۳؛ وضعیت Tenant و اشتراک، Access Mode، ماژول‌ها و ویژگی‌ها، وابستگی‌ها، Override، فقط‌خواندنی و پنهان پس از پایان، محدودیت‌ها)؛ Migration `0004_platform_core` (جدول‌های `plat_` هسته، رزرو ویژگی‌ها و محدودیت‌های AI با وضعیت «به‌زودی»، PR-08؛ پرچم `ai.enabled` خاموش، PR-11؛ یک طرح داخلی غیرفروشی؛ همه‌ی ماژول‌های تجاری صادقانه «به‌زودی»)؛ `PlatformService` (ساخت و فعال‌سازی Tenant، اشتراک، Override، Snapshot نسخه‌دار با Cache سی‌ثانیه‌ای و شکست امن، رزرو سهمیه با `SELECT … FOR UPDATE`)؛ مسیر `PlatformDb` فقط برای `plat_`/`idn_`؛ گام‌های ۱ تا ۳ ترتیب دسترسی در Guard سراسری با نوع‌های خطای `403`. قیمت، صورتحساب، فاکتور و Demo طبق برنامه در Phase 4 و 8 |
| 3.3 | **انجام شد (۱۴۰۵/۰۹/۰۶):** Argon2id نسخه‌ی WebAssembly (m=19 MiB، t=2، p=1، حداکثر ۲ Hash هم‌زمان؛ **Benchmark روی Staging: میانه‌ی ۶۹ میلی‌ثانیه**، در بودجه‌ی ۵۰ تا ۱۵۰)؛ سیاست رمز NIST (۱۵ نویسه، بدون قاعده‌ی ترکیب، فهرست منع)؛ محدودیت تلاش در پایگاه داده (حساب ۵ و ۱۰ و ۱۰۰، IP ۳۰، پاسخ یکسان برای حساب ناموجود)؛ نشست سمت سرور با `__Host-pax_sid`، فقط SHA-256 شناسه، مهلت بیکاری ۶۰ دقیقه، عمر مطلق ۱۲ ساعت، تعویض شناسه؛ CSRF هم‌گام با نشست + بررسی Origin و `Sec-Fetch-Site`؛ TOTP با جلوگیری از استفاده‌ی دوباره، Seed رمزنگاری‌شده با AES-256-GCM و AAD، ۱۰ کد بازیابی؛ Step-up ده‌دقیقه‌ای؛ تغییر و بازیابی رمز بدون دور زدن MFA؛ دعوت (پذیرش با عضویت در 3.4). ایمیل فقط در لاگ (OA-1). **Selftest روی Staging: ۴۶ از ۴۶** |
| 3.4 | **انجام شد (۱۴۰۵/۰۹/۰۶):** موتور مجوز خالص (جفت مجوز و Scope برای هر انتساب بدون گسترش محدوده، منع فردی مقدم، دسترسی موقت در لحظه‌ی ارزیابی، شرط وضعیت و مالکیت، `member-of`، فیلتر فهرست؛ آزمون T-06 با ۵۰۰ حالت تصادفی)؛ `AuthzService` با `check`، `assert` (۴۰۳ یا ۴۰۴)، `explain`، `scopeFilter` (PR-04) و نسخه‌ی دسترسی برای لغو فوری (MP-02، MP-05)؛ گام‌های ۵ و ۶ در Guard؛ جدول‌های `core_` (پروفایل، Legal Entity، واحد، رجیستر پروژه، شخص، طرف تجاری، عضویت، نقش، انتساب، استثنا، تیم پروژه، فعال‌سازی ماژول، سیاست امنیتی)؛ راه‌اندازی شرکت از الگوهای نقش؛ انتخاب شرکت با تعویض نشست و MFA اجباری برای مدیر شرکت؛ رزرو مجوزهای `ai.*` (PR-09)؛ فهرست اقدام‌های حساس (AP-02). **Selftest روی Staging: ۶۵ از ۶۵.** مانده برای بسته‌های بعد: SoD (با گردش کار در 3.6)، فیلتر ستون کلاس داده (با اولین داده‌ی حساس)، رابط اشخاص و طرف‌های تجاری (3.8) |
| 3.5 | **انجام شد (۱۴۰۵/۰۹/۰۶):** `audit` (ثبت در همان تراکنش با شماره‌ی ترتیبی بدون شکاف برای هر Tenant؛ مهر زنجیره‌ای SHA-256 دسته‌ای با Cron؛ `verify` تغییر یا حذف ردیف را کشف می‌کند؛ کلیدهای شبیه Secret حذف می‌شوند)؛ `jobs` (صف با برداشت شرطی، تلاش دوباره و حذف تکرار؛ Outbox تراکنشی و Inbox برای مصرف یک‌باره؛ پاک‌سازی نگهداری)؛ Cron تازه که زمینه‌ی برنامه را بدون HTTP بالا می‌آورد و کارهای سررسیده را در بودجه‌ی ۵۰ ثانیه اجرا می‌کند (روی Staging ۵۵ میلی‌ثانیه)؛ `numbering` (D-74: سری برای هر Scope، سال شمسی یا میلادی، شمارنده زیر قفل ردیف در تراکنش سند)؛ `notification` (فقط اعضای همان Tenant، فهرست و خوانده‌شدن، جریان SSE با سقف هم‌زمانی)؛ Idempotency-Key (Replay، ۴۲۲ برای بدنه‌ی دیگر، ۴۰۹ هنگام اجرا)؛ HTTP خروجی واحد (PR-10)؛ رابط ذخیره‌ی فایل با کلید Tenant و نشانی امضاشده‌ی ۵ دقیقه‌ای؛ Cache با پیشوند Tenant؛ نرمال‌سازی فارسی و رابط `SearchIndex` (PR-12)؛ قاعده‌ی رویداد پایان (PR-07). **Selftest روی Staging: ۷۷ از ۷۷.** **انحراف ثبت‌شده:** کلید Idempotency در تراکنش کوتاه خودش رزرو می‌شود، نه در تراکنش کسب‌وکار؛ برای Endpointهای اجباری مالی (Phase 6) به تراکنش کسب‌وکار می‌پیوندد. **منتقل‌شده:** جدول‌ها و Endpointهای `documents` (بارگذاری با بررسی ST-12) با اولین ماژولی که پیوست دارد؛ تقویم کاری با جدول (`cal_`) با project-controls (6.1)؛ ارسال ایمیل اعلان‌ها پس از 3.8 |
| 3.6 | **انجام شد (۱۴۰۵/۰۹/۰۶):** هسته‌ی خالص در `packages/domain` (ارزیابی شرط، `resolveRoute`، `deriveState`، جانشینی، مهلت روزکاری) منتقل‌شده از موتور قدیمی؛ **Golden Master `11_workflow` سناریوهای A، B، C و G همان خروجی**؛ استثناهای ثبت‌شده D-70 (بدون تأیید خود بی‌سیاست صریح؛ R4a)، D-71 (یک تأیید برای همه‌ی گروه‌های همان شخص)، D-72 (لغو جانشینی فقط آینده) و حذف حالت «فقط مالک» (سناریوی D). سرویس `workflow`: تعریف نسخه‌دار با سنجاق نسخه، شروع در تراکنش ماژول مالک، یک درخواست باز برای هر سند، اقدام با قفل ردیف و کنترل وضعیت، دور، مرحله، شرکت‌کننده یا جانشین، مجوز روی سند، Approval Authority و SoD؛ اقدام‌های فقط‌افزودنی با زنجیره‌ی Hash و یک تصمیم برای هر نفر؛ کارتابل؛ مهلت و یادآوری با `jobs` (بدون تصمیم خودکار)؛ رویدادهای Outbox؛ AI هرگز اقدام نمی‌کند (F-1). **Selftest روی Staging: ۱۰۲ از ۱۰۲.** **ساده‌سازی ثبت‌شده:** مسیر حل‌شده به‌صورت Snapshot روی درخواست، به‌جای سه جدول مرحله و گروه. **محدودیت هاست:** منع `UPDATE`/`DELETE` روی `wf_actions` در سطح جدول ممکن نیست (Grant در cPanel برای هر پایگاه داده است)؛ جبران با زنجیره‌ی Hash و کد فقط‌افزودنی. **منتقل‌شده به 6.2:** `forms`، زنجیره‌ی تأیید واحد (`unit_chain`)، `reassign`، تأیید گروهی، طراح بصری، تبدیل ارز در Authority (با `fx`)، تست‌های پرداخت (`12`) |
| 3.7 | **انجام شد (۱۴۰۵/۰۹/۰۶):** `packages/domain/src/money.ts` با decimal.js (Stack تأییدشده): مبلغ همیشه با ارز، بدون عدد شناور (D-10)؛ رقم اعشار از ISO 4217 با امکان تغییر برای هر شرکت (مثلاً ریال بدون اعشار)؛ سیاست گرد کردن شرکت (پیش‌فرض Half-Up، D-12)؛ تقسیم به روش بزرگ‌ترین باقی‌مانده که جمع سهم‌ها همیشه برابر کل است (D-11)؛ درصد و تبدیل ارز با نرخ ذخیره‌شده؛ ۱۳ تست عددی مرجع، از جمله نمونه‌ی قدیمی ۹٬۰۰۰٬۰۰۰ ریال بر ۱۳ فعالیت و ۳۰۰ حالت تصادفی |
| 3.8 | **انجام شد (۱۴۰۵/۰۹/۰۵)، روی Staging در `/app/`:** برنامه‌ی وب `apps/web` (React روی `@pax/ui`، مسیریابی Hash زیر `/app/` هم‌مبدأ با `/api` تا Cookie و CSRF بدون CORS کار کنند): ورود، ورود دومرحله‌ای، فراموشی و تغییر گذرواژه، پذیرفتن دعوت، انتخاب و تعویض شرکت، پوسته با نوار کناری و موبایل، خانه، نمایه‌ی شرکت، ساختار حقوقی، رجیستر پروژه (جدول با فیلتر پیشرفته، نماهای آماده و ذخیره‌شده، گروه‌بندی، CSV، پنل جزئیات)، اعضا و نقش‌ها (دعوت، واگذاری و لغو نقش، تعلیق؛ Step-up)، کارتابل و درخواست‌های من، تصمیم روی درخواست، اعلان‌ها با SSE، حساب من (TOTP با QR، کدهای بازیابی، گذرواژه، نشست‌ها)؛ فارسی، انگلیسی، فرانسوی؛ روشن و تیره. در API: پیوند ایمیل‌ها به برنامه، نام اعضا، `GET company-core/people`، **درخواست تأیید عمومی** (`workflow.general`؛ اولین نوع درخواست قابل استفاده پیش از ماژول‌های کسب‌وکار)، الگوهای نقش نسخه‌ی ۲؛ ابزار شرکت نمونه (`demo seed|reset`). **Selftest روی Staging: ۱۰۹ از ۱۰۹.** آزمون مرورگر روی Staging: ورود، کارتابل و تأیید، فعال‌سازی MFA مدیر. سه طرح صفحه‌ی ورود برای انتخاب مالک ([AUTH_DESIGN](AUTH_DESIGN.md))؛ راهنمای آزمون: [STAGING_GUIDE_3.8](STAGING_GUIDE_3.8.md). **تکمیل (۱۴۰۵/۰۹/۰۵):** طرح ورود C انتخاب شد (ADR-026)؛ لوگو با سبزآبی وب‌سایت؛ دکمه‌ی «ورود» در سربرگ وب‌سایت؛ حساب مدیر مالک در شرکت نمونه؛ **ایمیل اعلان‌ها** (کار صف همراه اعلان، ارسال یک دقیقه بعد با Cron به زبان کاربر و با پیوند، نه اگر خوانده شده یا خاموش شده؛ کلید روشن و خاموش برای هر عضو؛ Migration `0012`)؛ زبان انتخابی کاربر روی حساب برای ایمیل‌ها؛ **نماها و ستون‌های جدول روی سرور** برای هر عضو و شرکت (Migration `0013`)؛ پیام روشن `project-required` برای عضو پروژه‌ای که پروژه انتخاب نکرده. **Selftest: ۱۱۸ از ۱۱۸.** **مانده:** بازبینی بصری پوسته توسط مالک (OA-3) |
| 3.9 | شروع نشده |
