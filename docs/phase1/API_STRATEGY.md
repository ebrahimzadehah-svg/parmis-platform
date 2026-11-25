# API Strategy

- **وضعیت:** **تأییدشده** با تصمیم‌های ADR-012 (۱۴۰۵/۰۹/۰۵)؛ جزئیات هر ماژول در طراحی تفصیلی همان ماژول کامل می‌شود
- **مبنا:** [CONVENTIONS.md](CONVENTIONS.md) بخش ۳، ۵، ۶ و ۷ (الزامی؛ این سند آن‌ها را **تفصیل** می‌کند و نقض نمی‌کند)؛ Master Prompt بندهای ۵، ۹، ۱۳-۶، ۱۵، ۱۷، ۱۸، ۱۹، ۲۰، ۲۷؛ [ARCHITECTURE_BLUEPRINT](ARCHITECTURE_BLUEPRINT.md)؛ [TENANCY_MODEL](TENANCY_MODEL.md)؛ [TECH_STACK](TECH_STACK.md) بخش ۵ و ۷؛ [FEASIBILITY_SPIKE](FEASIBILITY_SPIKE.md)؛ [HOSTING_ASSESSMENT](../../HOSTING_ASSESSMENT.md)؛ ADR-007، ADR-009 تا ADR-011
- **سندهای هم‌زمان که باید با این سند هم‌راستا شوند:** SECURITY_ARCHITECTURE، DATA_MODEL، PERMISSION_MODEL، SUBSCRIPTION_MODEL، WORKFLOW_ENGINE

## ۱. خلاصه‌ی تصمیم‌ها

| موضوع | تصمیم | بخش |
|---|---|---|
| سبک | REST با JSON، یک قرارداد برای همه‌ی سطح‌ها؛ تفاوت سطح‌ها فقط در **احراز هویت و میزبان** است، نه در شکل منابع | ۲ |
| قرارداد | تعریف هر Endpoint یک‌بار به‌صورت شیء TypeScript با طرح‌های Zod در `packages/shared`؛ Controller، OpenAPI 3.1، کلاینت React و تست‌ها همه از همان ساخته می‌شوند | ۵ |
| اقدام‌ها (Actions) | زیرمسیر فعلی با `POST`: `POST /api/v1/finance/vouchers/{id}/post` (نه `:post`) | ۳-۲ |
| Tenant | فقط از نشست (یا از مالک کلید API)؛ هرگز از URL، Header یا بدنه | ۴ |
| نام فیلدها در JSON | `camelCase` (پایگاه داده `snake_case`؛ نگاشت در لایه‌ی Data Access) | ۳-۱ |
| هم‌زمانی | `ETag` قوی از ستون `version`؛ `If-Match` اجباری برای تغییر؛ ۴۱۲ / ۴۲۸ | ۶ |
| Idempotency | سرتیتر `Idempotency-Key`؛ جدول `sys_idempotency_keys` در **همان تراکنش** عملیات؛ TTL ۲۴ ساعت | ۶ |
| کار طولانی | `202 Accepted` + منبع `jobs/operations/{id}`؛ اجرا با Cron | ۳-۶ |
| زمان واقعی | **SSE** (روی Staging آزموده شد، بدون Buffer) با Polling ارزان `If-None-Match` به‌عنوان پشتیبان؛ WebSocket فقط در صورت نیاز به ارتباط دوطرفه | ۹ |

## ۲. سطح‌های API

### ۲-۱. فهرست سطح‌ها

| سطح | میزبان و مسیر | احراز هویت | مصرف‌کننده | یادداشت |
|---|---|---|---|---|
| (الف) App API | `app.<domain>/api/v1/<module>/<resource>` | نشست سرور، کوکی `__Host-parmis_sid` + `X-CSRF-Token` (CONVENTIONS بخش ۵) | برنامه‌ی React | هم‌مبدأ (Same-Origin)؛ CORS لازم نیست |
| (ب) Platform Console API | `admin.<domain>/api/v1/platform/...` | نشست جدای کارکنان پلتفرم (`plat_staff_users`)، کوکی جدا، MFA اجباری | Console مالک پلتفرم | **برنامه‌ی Passenger جدا** (فایل ورودی جدا `admin.js`) با فقط ماژول‌های مدیریتی؛ در فرایند App API هیچ مسیر Console ثبت نمی‌شود. دسترسی به داده‌ی عملیاتی فقط با Support Access (TENANCY_MODEL بخش ۵) |
| (پ) Public API | `app.<domain>/api/v1/platform/{signup-requests, demo-requests, contact-messages}` | بدون احراز؛ علامت `@Public()` روی Endpoint | وب‌سایت Astro (`www`) | CORS فقط برای همین مسیرها و فقط مبدأ `www`؛ بدون Credentials؛ ضد سوءاستفاده در بخش ۸-۲ |
| (ت) External / Integration API (بعدی) | همان مسیرهای (الف) | `Authorization: Bearer` با API Key یا توکن OAuth 2.0 Client Credentials؛ هر اعتبار متعلق به **یک Tenant** (CONVENTIONS بخش ۵) | سیستم‌های مشتری | همان قرارداد و همان خط لوله‌ی مجوز؛ Webhook خروجی امضاشده (۲-۲) |
| (ث) رابط داخلی ماژول‌ها | در فرایند (In-process)، **نه HTTP** | `RequestContext` صریح | ماژول دیگر | رابط عمومی TypeScript + رویداد Outbox (۲-۳) |

**چرا Public API در همان مسیر ماژول `platform`:** CONVENTIONS بخش ۳ قالب `/api/v1/<module>/<resource>` را الزامی کرده؛ ثبت‌نام و درخواست دمو بخشی از Onboarding ماژول `platform` است. جدا کردن سیاست‌ها (CORS، Rate Limit، Captcha) با فراداده‌ی Endpoint انجام می‌شود، نه با پیشوند مسیر.

**Demo:** محیط `demo.` یک **استقرار جدا** با پایگاه داده‌ی جدا است (Master Prompt بند ۷: «کاملاً جدا از اطلاعات مشتریان واقعی»)، با همان کد و همان API (سؤال باز ۳).

### ۲-۲. External API و Webhook (طراحی امروز، پیاده‌سازی بعدی)

| موضوع | تصمیم |
|---|---|
| هویت ماشین | «کاربر فنی» (Service Principal) در Tenant با نقش‌های عادی؛ پس همان بررسی Entitlement، Permission و Scope اعمال می‌شود |
| API Key | قالب `pk_<env>_<prefix>_<secret ۳۲ بایت تصادفی>`؛ فقط یک‌بار نمایش؛ ذخیره‌ی Hash (SHA-256 کافی است چون آنتروپی بالاست) + پیشوند برای شناسایی؛ تاریخ انقضا، آخرین استفاده، محدودیت IP اختیاری؛ ابطال فوری |
| OAuth 2.0 Client Credentials | `POST /api/v1/identity/oauth/token` (RFC 6749 بخش ۴-۴)؛ توکن مات (Opaque) ۶۰ دقیقه‌ای در Redis؛ `scope` = زیرمجموعه‌ای از Permissionهای کاربر فنی |
| ترکیب نشست و Bearer | درخواستی که هم کوکی نشست و هم `Authorization` دارد رد می‌شود (۴۰۰)؛ برای Bearer بررسی CSRF لازم نیست چون کوکی در کار نیست |
| Entitlement | دسترسی External API خودش یک Entitlement است (مثلاً `platform:api-access`؛ تعریف در SUBSCRIPTION_MODEL) |
| Webhook | رویدادهای عمومی (زیرمجموعه‌ی رویدادهای دامنه، فهرست صریح) از `sys_outbox` با Cron ارسال می‌شوند (تأخیر تا ۶۰ ثانیه)؛ بدنه‌ی **نازک**: `{id, type, occurredAt, data: {id, …کلیدهای لازم}}`؛ مصرف‌کننده جزئیات را با API می‌خواند (تا داده‌ی حساس از کنترل مجوز عبور کند) |
| امضای Webhook | طبق مشخصات [Standard Webhooks](https://www.standardwebhooks.com/): سرتیترهای `webhook-id`، `webhook-timestamp`، `webhook-signature: v1,<base64 HMAC-SHA256>`؛ راز جدا برای هر Endpoint؛ چرخش راز با دو امضای هم‌زمان؛ گیرنده درخواست قدیمی‌تر از ۵ دقیقه را رد می‌کند |
| تحویل | تلاش دوباره با فاصله‌ی نمایی تا ۲۴ ساعت؛ غیرفعال شدن خودکار پس از شکست‌های پیاپی با اعلان به مدیر شرکت؛ گزارش تحویل قابل مشاهده |
| SSRF | فقط `https`؛ نشانی مقصد پس از DNS نباید IP خصوصی، Loopback یا Link-local باشد؛ بدون دنبال کردن Redirect؛ زمان پایان ۱۰ ثانیه (OWASP API7:2023) |

### ۲-۳. رابط‌های داخلی ماژول‌ها (CONVENTIONS بخش ۷؛ Master Prompt بند ۱۵)

- هر ماژول یک فایل `public-api.ts` صادر می‌کند: یک Interface + یک توکن تزریق (`@Inject(TOKEN)` صریح، چون esbuild فراداده‌ی Decorator نمی‌سازد؛ TECH_STACK بخش ۷). مثال: `CompanyCoreProjects.get(ctx, projectId)`، `CompanyCoreProjects.listIdsInScope(ctx, permission)`.
- ورودی اول همیشه `RequestContext` است (`tenantId`، `actor`، `requestId`، `locale`)؛ کارهای Cron همان Context را از رکورد کار می‌سازند (TENANCY_MODEL بخش ۴: «هر کار `tenant_id` دارد»).
- خروجی DTO فقط‌خواندنی (نوع Zod)، **هرگز** ردیف Kysely یا جدول ماژول دیگر.
- وابستگی اختیاری (BLUEPRINT بخش ۳-۳): وقتی ماژول مقصد Entitlement ندارد، توکن به یک پیاده‌سازی «غایب» وصل می‌شود که `null` یا فهرست خالی برمی‌گرداند و فراخواننده رفتار جایگزین (ورود دستی یا Import) را اجرا می‌کند.
- **رویدادها:** نوشتن در `sys_outbox` در همان تراکنش؛ نام `<module>.<entity>.<فعل گذشته>` (CONVENTIONS بخش ۳)؛ هر رویداد `schemaVersion` و طرح Zod در `packages/shared/events` دارد؛ تغییر ناسازگار = نام نسخه‌ی تازه، نه تغییر طرح قبلی. مصرف‌کننده Idempotent با ثبت `(consumer, event_id)` (DATA_MODEL جدول را تعریف می‌کند). ارسال: پایان درخواست HTTP (فوری) + Cron (باقی‌مانده‌ها)، طبق FEASIBILITY_SPIKE بخش ۵.
- ابزار بررسی مرز (lint وابستگی‌ها در CI) وارد کردن هر فایل ماژول دیگر جز `public-api.ts` و `events` را رد می‌کند.

## ۳. قواعد طراحی منابع

### ۳-۱. پایه

| قاعده | تصمیم |
|---|---|
| مسیر | `/api/v1/<module>/<resource>[/{id}[/<sub-resource or action>]]`؛ منابع اسم جمع با `kebab-case` (`daily-reports`)؛ شناسه UUID رشته‌ای (CONVENTIONS بخش ۲) |
| عمق تودرتو | حداکثر **یک** سطح. منابع وابسته به پروژه: **فهرست و ایجاد** زیر پروژه، **عملیات روی یک رکورد** مستقیم با شناسه: `GET/POST /api/v1/project-controls/projects/{projectId}/activities` و `GET/PATCH /api/v1/project-controls/activities/{id}`. مزیت: Scope پروژه پیش از Handler از مسیر بررسی می‌شود؛ هر رکورد یک نشانی دارد |
| مرز ماژول در URL | تودرتو فقط داخل همان ماژول؛ `projects/{projectId}` در مسیر یک ماژول یعنی «همین ماژول در زمینه‌ی پروژه» و پروژه از رابط عمومی `company-core` اعتبارسنجی می‌شود |
| متدها | `GET` خواندن؛ `POST` ایجاد (۲۰۱ + `Location`) یا اقدام؛ `PATCH` تغییر جزئی با معنای JSON Merge Patch (RFC 7396): فیلد غایب = بدون تغییر، `null` = پاک کردن، آرایه‌ها (مثل ردیف‌های سند) **کامل** جایگزین می‌شوند؛ `DELETE` فقط برای پیش‌نویس (CONVENTIONS بخش ۲: سند مالی و تأییدشده حذف نمی‌شود)؛ `PUT` فقط برای ایجاد یا جایگزینی با شناسه‌ی سمت کاربر (بخش ۱۰) |
| شکل پاسخ | یک رکورد = خود شیء (با فیلد `version` و سرتیتر `ETag`)؛ فهرست = `{ "data": [...], "page": {...} }` |
| فیلدهای ورودی ناشناخته | **رد** با ۴۲۲ (طرح Zod `strict`)؛ جلوی Mass Assignment (OWASP API3:2023) |
| فیلدهای خروجی | فقط آنچه طرح پاسخ اجازه می‌دهد؛ Fastify با همان طرح Serialize می‌کند و فیلد اضافه حذف می‌شود (جلوی نشت فیلد حساس) |
| فیلدهای حساس | (اطلاعات بانکی، اطلاعات محرمانه‌ی کارمند؛ BLUEPRINT بخش ۴) در پاسخ عادی نیستند؛ Endpoint جدا با Permission جدا و Audit خواندن |
| مقادیر شمارشی (Enum) | رشته‌ی `kebab-case`؛ کلاینت باید مقدار ناشناخته را تحمل کند (افزودن مقدار = تغییر افزایشی) |

### ۳-۲. اقدام‌ها (Actions): `POST /{resource}/{id}/{verb}`

انتخاب: **`POST /api/v1/finance/vouchers/{id}/post`**، نه `POST /vouchers/{id}:post` (سبک Google AIP-136).

| معیار | `/{id}/post` | `/{id}:post` |
|---|---|---|
| مسیریاب Fastify (find-my-way) و NestJS | عادی | `:` نشانه‌ی پارامتر است و باید `::` نوشته شود؛ خطاپذیر |
| Apache / Passenger / WAF هاست اشتراکی | بی‌مشکل | رفتار آزموده‌نشده با `:` در مسیر |
| تفکیک از زیرمنبع | فعل در برابر اسم جمع (`/post` در برابر `/lines`)؛ با lint روی Registry کنترل می‌شود | ذاتی |

قواعد: فعل `kebab-case` از فهرست ثابت هر منبع (`submit`، `approve`، `reject`، `return`، `post`، `reverse`، `cancel`، `finalize`، `close`)؛ هر اقدام یک Permission هم‌نام (`finance.voucher.post`؛ CONVENTIONS بخش ۳)؛ همیشه `If-Match` و برای اقدام‌های مالی و ارسال `Idempotency-Key`؛ پاسخ ۲۰۰ با وضعیت تازه‌ی منبع، یا ۲۰۲ اگر طولانی است. اقدام‌های گردش کار روی خود درخواست گردش کار‌اند (`POST /api/v1/workflow/requests/{id}/approve`) و ماژول مالک از رویداد `workflow.request.decided` وضعیت را تغییر می‌دهد (BLUEPRINT بخش ۵).

### ۳-۳. فیلتر، مرتب‌سازی، فیلدهای انتخابی

```http
GET /api/v1/finance/vouchers?filter[status][in]=draft,posted&filter[documentDate][gte]=2026-03-21
    &filter[projectId]=0193…&q=اجاره&sort=-documentDate,number&fields=id,number,status,total&limit=50
```

| پارامتر | قالب | قاعده |
|---|---|---|
| `filter[<field>][<op>]` | عملگرها: `eq` (پیش‌فرض)، `ne`، `in`، `gte`، `gt`، `lte`، `lt`، `contains`، `null` | فیلدها و عملگرهای مجاز برای هر Endpoint در طرح Zod فهرست می‌شوند و فقط فیلدهای دارای ایندکس؛ بقیه ۴۲۲ |
| `q` | جست‌وجوی متنی ساده روی فیلدهای تعیین‌شده | جست‌وجوی سراسری در `search` |
| `sort` | فهرست با `,`؛ `-` برای نزولی | همیشه `id` به‌عنوان کلید آخر برای ترتیب پایدار اضافه می‌شود |
| `fields` | Sparse Fieldset | فقط کاهش؛ `id` و `version` همیشه هست؛ پاسخ ناقص `ETag` ندارد (بخش ۶) |
| `include` | گسترش ارجاع‌های مجاز (مثلاً `include=partner`) | حداکثر یک سطح؛ هر گسترش با مجوز خواندن منبع مقصد |

### ۳-۴. صفحه‌بندی Cursor

- `limit` پیش‌فرض ۵۰، حداکثر ۲۰۰. `cursor` مات: base64url از `{مقادیر کلید مرتب‌سازی آخرین ردیف، id، hash فیلتر}` با امضای HMAC (دستکاری ← ۴۰۰؛ cursor با فیلتر دیگر ← ۴۰۰).
- پاسخ: `"page": { "nextCursor": "…", "hasMore": true }`. شمارش کل فقط با `count=true` و فقط در Endpointهایی که اجازه دارند (برای جدول‌های رابط کاربری با سقف، مثلاً «بیش از ۱۰٬۰۰۰»).
- چرا Cursor: پایدار در برابر درج هم‌زمان و بدون `OFFSET` کند؛ ترتیب زمانی UUIDv7 کمک می‌کند.

### ۳-۵. عملیات دسته‌ای (Bulk)

`POST /api/v1/<module>/<resource>/batch` با بدنه‌ی `{ "atomic": true, "operations": [{ "op": "create|update|delete", "id"?, "ifMatch"?, "data"? }] }`؛ حداکثر ۱۰۰ عملیات و ۵ MB. `atomic: true` ← یک تراکنش و در صورت خطا ۴۲۲ با خطای هر ردیف (`/operations/3/data/amount`)؛ `atomic: false` ← پاسخ ۲۰۰ با نتیجه‌ی هر ردیف (وضعیت + منبع یا problem). از ۲۰۷ استفاده نمی‌شود. بیش از ۱۰۰ ردیف ← Import در `import-export` (کار پس‌زمینه).

### ۳-۶. عملیات طولانی (Long-Running Operations)

```http
POST /api/v1/import-export/exports            → 202 Accepted
Location: /api/v1/jobs/operations/0193a2…
Retry-After: 5
{ "id": "0193a2…", "status": "queued", "href": "/api/v1/jobs/operations/0193a2…" }

GET /api/v1/jobs/operations/0193a2…           → 200
{ "id": "…", "kind": "import-export.export", "status": "succeeded", "progress": 1,
  "result": { "fileId": "…" }, "error": null, "createdAt": "…", "finishedAt": "…" }
```

- وضعیت‌ها: `queued`، `running`، `succeeded`، `failed` (با problem+json در `error`)، `cancelled` (`POST …/{id}/cancel`).
- اجرا: Cron هر دقیقه (TECH_STACK بخش ۵) با بودجه‌ی زمانی هر اجرا (مثلاً ۵۰ ثانیه) و برداشتن کار با `FOR UPDATE SKIP LOCKED` یا شرط `status='queued'` (FEASIBILITY_SPIKE بخش ۵)؛ کار کوتاه بلافاصله پس از پاسخ HTTP هم برداشته می‌شود. کاربر فقط عملیات خود را می‌بیند (یا با Permission مدیریتی، عملیات Tenant).
- **قاعده:** هر عملیاتی که در بدترین حالت بیش از ~۵ ثانیه طول بکشد (Export، Import، PDF گروهی، محاسبه‌ی دوباره‌ی کل پروژه، بستن دوره‌ی مالی، اجرای حقوق) ۲۰۲ است.

### ۳-۷. فایل (از طریق `documents`)

| گام | Endpoint | قاعده |
|---|---|---|
| بارگذاری | `POST /api/v1/documents/uploads` (`multipart/form-data`، Stream مستقیم به ذخیره‌ساز) | سقف پیش‌فرض ۵۰ MB برای هر فایل (قابل تنظیم با طرح اشتراک)؛ نوع فایل با Magic Bytes، نه فقط پسوند؛ فهرست مجاز نوع‌ها؛ نام فایل پاک‌سازی؛ مسیر `tenants/<tenant_id>/…` (TENANCY_MODEL بخش ۴)؛ خروجی `fileId` با وضعیت `pending` |
| پیوست | ماژول مالک با `fileId` در بدنه‌ی منبع خودش (مثلاً `attachments: [fileId]`) | `documents` بررسی می‌کند فایل متعلق به همین Tenant و همین کاربر است و هنوز پیوست نشده؛ فایل پیوست‌نشده پس از ۲۴ ساعت با Cron پاک می‌شود |
| دانلود | `GET /api/v1/documents/files/{id}/content` | مجوز از ماژول مالک پرسیده می‌شود (رابط `canRead(ctx, ownerRef)`) ← `302` به نشانی امضاشده‌ی کوتاه‌مدت `GET /api/v1/documents/blobs/{token}` (HMAC، ۵ دقیقه، وابسته به نشست) |
| پاسخ فایل | — | `Content-Disposition: attachment` (جز تصویرهای امن برای پیش‌نمایش)، `X-Content-Type-Options: nosniff`، `Content-Security-Policy: sandbox`؛ پشتیبانی `Range` برای فایل بزرگ |

نشانی امضاشده امروز به خود API برمی‌گردد (دیسک محلی) و فردا بدون تغییر قرارداد به نشانی Presigned یک Object Storage تبدیل می‌شود (ADR-007، رابط ذخیره‌سازی). پیشنهاد به SECURITY_ARCHITECTURE: سرو محتوای کاربر از یک مبدأ جدا (مثلاً `files.`) در برابر XSS ذخیره‌شده.

## ۴. خط لوله‌ی درخواست در NestJS

ترتیب اجرای NestJS: Hookهای Fastify ← Guardها ← Interceptorها (پیش) ← Pipeها ← Handler ← Interceptorها (پس) ← Exception Filter. نگاشت به Master Prompt بند ۱۳-۶:

| # | جزء | نوع | کار | پاسخ شکست | بند ۱۳-۶ |
|---|---|---|---|---|---|
| ۰ | `requestContext` | Hook `onRequest` | ساخت `requestId` (UUIDv7)، `AsyncLocalStorage`، زمان شروع، سرتیترهای امنیتی پایه | — | — |
| ۱ | `RateLimitGuard` (مرحله‌ی IP) | Guard | سقف IP پیش از هر کار پرهزینه | ۴۲۹ | ۱۰ |
| ۲ | `AuthnGuard` | Guard | خواندن نشست از پایگاه داده (Redis فقط Cache؛ SECURITY_ARCHITECTURE) یا Bearer؛ نشست منقضی و MFA ناقص رد؛ برای `@Public()` رد می‌شود | ۴۰۱ | — |
| ۳ | `CsrfGuard` | Guard | برای متدهای تغییردهنده با کوکی: `X-CSRF-Token` + `Origin` برابر میزبان (CONVENTIONS بخش ۵) | ۴۰۳ `csrf-failed` | ۱۰ |
| ۴ | `TenantGuard` | Guard | Tenant از نشست؛ **عضویت فعال** کاربر در آن Tenant (Cache کوتاه در Redis، کلید `t:<tenant_id>:`) | ۴۰۱ (نشست باطل می‌شود) | ۵ |
| ۵ | `TenantStatusGuard` | Guard | Tenant فعال؛ وضعیت اشتراک (فعال، مهلت، فقط‌خواندنی، معلق؛ تعریف در SUBSCRIPTION_MODEL) | ۴۰۳ `tenant-suspended` / `subscription-inactive` | ۱، ۲ |
| ۶ | `EntitlementGuard` | Guard | Entitlement ماژول Endpoint (از Manifest) و در صورت نیاز ویژگی (`finance:multi-currency`) | ۴۰۳ `module-not-entitled` | ۳، ۴ |
| ۷ | `PermissionGuard` | Guard | Permission اعلام‌شده‌ی Endpoint در هر Scope؛ **Deny by default**: Endpoint بدون Permission یا `@Public()` در راه‌اندازی برنامه خطا می‌دهد | ۴۰۳ `forbidden` | ۶ |
| ۸ | `ScopeGuard` | Guard | اگر مسیر `projects/{projectId}` دارد: پروژه در Tenant و در Scope کاربر برای همان Permission | ۴۰۴ | ۷ |
| ۹ | `RateLimitGuard` (کاربر و Tenant) | Guard | سقف کاربر، Tenant، کلید API | ۴۲۹ | ۱۰ |
| ۱۰ | `UnitOfWorkInterceptor` | Interceptor | برای متدهای تغییردهنده: تراکنش Kysely، ثبت `Idempotency-Key`، Outbox و Audit در همان تراکنش؛ برای `GET`: اتصال فقط‌خواندنی | — | — |
| ۱۱ | `ZodValidationPipe` | Pipe | params، query، body با طرح قرارداد؛ `If-Match` برای Endpointهای نسخه‌دار | ۴۰۰ / ۴۲۲ / ۴۲۸ | — |
| ۱۲ | Handler ← Service دامنه | — | Scope در سطح رکورد (Kysely Scope‌دار: `tenant_id` همیشه + شرط Scope برای فهرست‌ها)؛ وضعیت رکورد و فرایند؛ Approval Authority | ۴۰۴، ۴۰۹ `invalid-state`، ۴۰۳ `approval-authority-exceeded`، ۴۱۲ | ۷، ۸، ۹ |
| ۱۳ | `ResponseInterceptor` | Interceptor (پس) | `ETag`، Serialize با طرح پاسخ، `Cache-Control: no-store`، `Deprecation`/`Sunset` | — | — |
| ۱۴ | `ProblemFilter` | Exception Filter | نگاشت همه‌ی خطاها به RFC 9457 (بخش ۷)؛ خطای ناشناخته ← ۵۰۰ بدون جزئیات داخلی | — | — |
| ۱۵ | `accessLog` | Hook `onResponse` | لاگ ساخت‌یافته؛ رویداد امنیتی (۴۰۱، ۴۰۳، ۴۰۴ تکراری، ۴۲۹) به `audit` | — | — |

**تزریق Scope Tenant:** هیچ Service‌ای `Kysely` خام دریافت نمی‌کند؛ فقط `ScopedDb` که از `RequestContext` در `AsyncLocalStorage` ساخته می‌شود و `tenant_id` را به همه‌ی پرس‌وجوها می‌افزاید (TENANCY_MODEL لایه‌ی ۲). نبود Context = خطا، نه پرس‌وجوی بدون Scope. Console پلتفرم مسیر کد و اتصال جدا دارد.

**Audit:** تغییرهای کسب‌وکاری داخل تراکنش با `audit.record()` ثبت می‌شوند (نه در Interceptor پس از Commit، تا هیچ تغییری بی‌ثبت نماند)؛ Interceptor فقط رویدادهای دسترسی و تلاش‌های ردشده را ثبت می‌کند.

**لاگ ساخت‌یافته:** pino (Logger داخلی Fastify) با JSON در `~/sites/<env>/logs/api.log`، **بدون Transport در Worker Thread** (سقف Thread؛ TECH_STACK بخش ۷)؛ فیلدها: `requestId`، `tenantId`، `userId`، `route` (الگو، نه نشانی واقعی)، `status`، `ms`؛ حذف خودکار کوکی، `Authorization`، `X-CSRF-Token`، رمز و فیلدهای حساس. `requestId` در سرتیتر `X-Request-Id` و در problem+json برمی‌گردد. چرخش لاگ با Cron.

## ۵. نسخه‌بندی، OpenAPI، کلاینت

### ۵-۱. قرارداد واحد

```ts
// packages/shared/contracts/finance/vouchers.ts
export const postVoucher = defineEndpoint({
  method: 'POST', path: '/v1/finance/vouchers/:id/post',
  module: 'finance', permission: 'finance.voucher.post', entitlement: 'finance',
  ifMatch: true, idempotency: 'required',
  params: z.object({ id: zUuid }),
  responses: { 200: Voucher, 202: OperationRef },
  errors: ['finance.voucher.unbalanced', 'finance.period.closed'],
});
```

- Controller با `@Endpoint(postVoucher)` ثبت می‌شود؛ Guardها Permission، Entitlement و سیاست‌ها را از همین شیء می‌خوانند (بدون `emitDecoratorMetadata` و بدون `@nestjs/swagger` که به آن وابسته است).
- **OpenAPI 3.1** در زمان ساخت از Registry تولید می‌شود (تبدیل Zod به JSON Schema؛ کتابخانه در Phase 3 انتخاب می‌شود؛ ts-rest هم نامزد است). `servers: [{ url: "/api" }]`.
- **کلاینت React:** از همان اشیای قرارداد، تایپ‌شده و بدون مرحله‌ی تولید کد (TanStack Query روی آن)؛ مدیریت خودکار `X-CSRF-Token`، `If-Match` از `version` آخرین خواندن، `Idempotency-Key` برای هر «قصد کاربر» (نه هر تلاش دوباره). برای مشتریان External، فایل OpenAPI منتشر می‌شود.
- در CI: مقایسه‌ی OpenAPI با نسخه‌ی قبل (ابزاری مثل oasdiff)؛ تغییر ناسازگار در `v1` = شکست CI.

### ۵-۲. نسخه‌بندی و منسوخ‌سازی

| قاعده | تصمیم |
|---|---|
| نسخه | در مسیر (`/v1`، CONVENTIONS بخش ۶)؛ پس از `rewriteUrl` (پیشوند `/api` حذف می‌شود؛ `apps/api/src/main.ts`) مسیر داخلی `/v1/...` است |
| تغییر سازگار (بدون نسخه‌ی تازه) | Endpoint، فیلد خروجی، پارامتر اختیاری، مقدار Enum تازه |
| تغییر ناسازگار | حذف یا تغییر نام فیلد، تغییر نوع یا معنی، اجباری شدن ورودی، تغییر کد خطا ← Endpoint در `/v2` **فقط برای همان منبع**، هم‌زیستی با `v1` |
| اعلام | سرتیتر `Deprecation` (RFC 9745) و `Sunset` (RFC 8594) + `Link: <…>; rel="deprecation"`؛ ثبت در Change Log |
| حداقل پشتیبانی | App API: کلاینت React با API یک‌جا منتشر می‌شود؛ تب‌های قدیمی باز با سرتیتر `X-Client-Version` شناسایی و به بارگذاری دوباره دعوت می‌شوند. External API: **دست‌کم ۱۲ ماه** پس از اعلام Deprecation؛ پس از Sunset پاسخ ۴۱۰ |

## ۶. هم‌زمانی، Idempotency و قالب داده‌ها

### ۶-۱. ETag و If-Match

- `ETag: "<version>"` (قوی؛ RFC 9110 بخش ۱۳-۱-۱: `If-Match` فقط مقایسه‌ی قوی دارد) روی `GET` رکورد کامل و پاسخ `PATCH` و اقدام‌ها. پاسخ با `fields` سرتیتر `ETag` ندارد ولی فیلد `version` دارد.
- `PATCH`، `DELETE` و اقدام‌ها روی منابع نسخه‌دار **بدون `If-Match`** ← ۴۲۸ Precondition Required (RFC 6585).
- پیاده‌سازی: `UPDATE … SET …, version = version + 1 WHERE tenant_id = ? AND id = ? AND version = ?`؛ صفر ردیف ← رکورد نیست یا در Scope نیست: ۴۰۴؛ هست ولی نسخه فرق دارد: ۴۱۲ با `currentVersion` در problem (کلاینت ادغام یا بارگذاری دوباره پیشنهاد می‌کند، مثل «ذخیره‌ی امن با ادغام سه‌طرفه»ی نسخه‌ی قدیمی، F-128).
- `If-None-Match` روی `GET` برای ۳۰۴ (Polling ارزان؛ بخش ۹).

### ۶-۲. Idempotency-Key

| موضوع | تصمیم |
|---|---|
| اجباری | ایجاد سند مالی، اقدام‌های `post`/`approve`/`submit`/`finalize`، دریافت و پرداخت، Import، Batch (CONVENTIONS بخش ۶)؛ برای بقیه‌ی `POST` اختیاری |
| قالب | UUID تولید کلاینت؛ مبنا: پیش‌نویس IETF `draft-ietf-httpapi-idempotency-key-header` |
| جدول `sys_idempotency_keys` | `tenant_id`، `principal_id`، `idem_key`، `method`، `route` (الگو)، `request_hash` (SHA-256 بدنه‌ی نرمال‌شده)، `response_status`، `response_body` (JSON، سقف اندازه)، `resource_id`، `created_at`، `expires_at`؛ کلید یکتا `(tenant_id, principal_id, idem_key)` |
| اتمی بودن | ردیف در **همان تراکنش** عملیات درج می‌شود؛ درخواست تکراری هم‌زمان روی ایندکس یکتا منتظر می‌ماند و پس از Commit اولی، پاسخ ذخیره‌شده را برمی‌گرداند. Rollback عملیات = ردیف هم نمی‌ماند |
| تکرار با همان بدنه | همان پاسخ + `Idempotency-Replayed: true` |
| همان کلید، بدنه‌ی دیگر | ۴۲۲ `idempotency-key-reused` |
| در حال اجرا (Timeout قفل) | ۴۰۹ `idempotency-in-progress` + `Retry-After` |
| TTL | ۲۴ ساعت؛ پاک‌سازی با Cron |

### ۶-۳. قالب مقادیر در JSON

| نوع | قالب | مثال |
|---|---|---|
| پول | شیء با مبلغ **رشته‌ی اعشاری** و کد ISO 4217؛ بدون نماد علمی، جداکننده‌ی `.`، بدون جداکننده‌ی هزارگان؛ ورودی با بیش از ۴ رقم اعشار رد می‌شود (گرد کردن پنهان نداریم؛ D-10 تا D-12) | `{"amount":"1250000.50","currency":"IRR"}` |
| مقدار | رشته‌ی اعشاری تا ۶ رقم | `"12.375"` |
| درصد | رشته‌ی کسر ۰ تا ۱ (CONVENTIONS بخش ۲) | `"0.125"` |
| نرخ ارز | رشته تا ۱۰ رقم + تاریخ + منبع | `{"rate":"0.0000236000","date":"2026-11-25","source":"manual"}` |
| لحظه | ISO 8601 با UTC و `Z`، میلی‌ثانیه | `"2026-11-25T14:03:11.123Z"` |
| تاریخ کسب‌وکار | `YYYY-MM-DD` بدون منطقه‌ی زمانی | `"2026-03-21"` |
| تقویم شمسی | **هرگز در API**؛ تبدیل فقط در رابط کاربری (D-13) | — |
| متن چندزبانه | شیء زبان‌ها برای ویرایش؛ در پاسخ فهرست، مقدار زبان جاری (طبق DATA_MODEL برای هر موجودیت) | `{"fa":"…","en":"…"}` |

`decimal.js` در سرور و کلاینت؛ `number` جاوااسکریپت برای پول و مقدار در قرارداد ممنوع است (lint روی طرح‌های Zod).

### ۶-۴. زبان و جهت

- زبان پاسخ: زبان کاربر در نشست، سپس `Accept-Language`، سپس زبان پیش‌فرض Tenant، سپس `en`؛ سرتیتر `Content-Language` و `Vary: Accept-Language`.
- داده‌ی کسب‌وکاری ترجمه نمی‌شود؛ فقط `title` و `detail` خطاها و برچسب‌های سیستمی. هر خطا علاوه بر متن، `messageKey` و `params` دارد تا کلاینت خودش با ICU MessageFormat نمایش دهد.
- RTL/LTR در API بی‌معناست: API فقط داده می‌دهد؛ جهت، قالب عدد و تقویم کار رابط کاربری است (Master Prompt بند ۲۰).
- «امروز» و مرز دوره‌ها در سرور با منطقه‌ی زمانی Tenant محاسبه می‌شود (تنظیم `company-core`).

## ۷. مدل خطا (RFC 9457)

```json
HTTP/1.1 422 Unprocessable Content
Content-Type: application/problem+json
{
  "type": "https://pax-parmis.fr/problems/validation",
  "title": "اطلاعات ارسالی معتبر نیست",
  "status": 422,
  "code": "validation",
  "requestId": "0193a2c4-…",
  "errors": [
    { "pointer": "/lines/2/amount/amount", "code": "too_small",
      "messageKey": "validation.too_small", "params": { "min": "0" } },
    { "pointer": "/projectId", "code": "reference_not_found", "messageKey": "validation.reference_not_found" }
  ]
}
```

پایه‌ی `type` از تنظیمات محیط خوانده می‌شود (نام تجاری قابل تغییر؛ Master Prompt بند ۶) و هر نشانی یک صفحه‌ی مستند دارد. `pointer` طبق JSON Pointer (RFC 6901).

| وضعیت | `code` (نوع) | کاربرد |
|---|---|---|
| ۴۰۰ | `malformed-request`، `invalid-cursor`، `ambiguous-credentials` | JSON خراب، cursor دستکاری‌شده، کوکی + Bearer |
| ۴۰۱ | `unauthenticated`، `mfa-required`، `session-expired`، `step-up-required` (اقدام حساس: ورود دوباره یا MFA در ۱۰ دقیقه‌ی اخیر؛ SECURITY_ARCHITECTURE) | نشست نیست یا ناقص است |
| ۴۰۳ | `permission-denied`، `csrf-failed`، `module-not-entitled`، `module-not-enabled-in-scope`، `tenant-suspended`، `subscription-inactive`، `subscription-read-only`، `subscription-restricted`، `quota-exceeded`، `approval-authority-exceeded`، `sod-violation` (هم‌تراز با PERMISSION_MODEL و SUBSCRIPTION_MODEL) | رکورد دیده می‌شود یا Endpoint در دسترس است، ولی اقدام مجاز نیست |
| ۴۰۴ | `not-found` | نبود رکورد، رکورد **Tenant دیگر** (TENANCY_MODEL بخش ۶)، و رکورد خارج از Scope کاربر؛ هر سه یک پاسخ یکسان (**تصمیم‌شده**، CONVENTIONS بند ۵) |
| ۴۰۹ | `invalid-state`، `duplicate`، `idempotency-in-progress` | اقدام با وضعیت رکورد سازگار نیست (مثلاً ثبت دوباره‌ی سند ثبت‌شده)؛ یکتایی |
| ۴۱۰ | `gone` | Endpoint پس از Sunset |
| ۴۱۲ | `precondition-failed` (+ `currentVersion`) | `If-Match` قدیمی |
| ۴۱۳ / ۴۱۵ | `payload-too-large`، `unsupported-media-type` | اندازه و نوع محتوا |
| ۴۲۲ | `validation`، `idempotency-key-reused`، `business-rule` (با `code` اختصاصی ماژول مثل `finance.voucher.unbalanced`) | خطای معنایی؛ ارجاع به رکورد ناموجود یا Tenant دیگر = `reference_not_found` (بدون افشای وجود) |
| ۴۲۸ | `precondition-required` | `If-Match` یا `Idempotency-Key` لازم و غایب |
| ۴۲۹ | `rate-limited` | با `Retry-After` (ثانیه) و `RateLimit`/`RateLimit-Policy` (پیش‌نویس IETF `ratelimit-headers`) |
| ۵۰۰ | `internal` | فقط `requestId`؛ Stack Trace فقط در لاگ |
| ۵۰۳ | `maintenance`، `dependency-unavailable` | استقرار یا قطعی پایگاه داده؛ با `Retry-After` |

## ۸. Rate Limit، سهمیه و سقف‌ها

### ۸-۱. سقف‌های پایه (مقادیر اولیه؛ پس از آزمون بار تنظیم می‌شوند)

| کلید | سقف پیشنهادی | یادداشت |
|---|---|---|
| IP، بدون احراز | ۶۰ درخواست در دقیقه | همه‌ی مسیرهای `@Public()` |
| ورود: IP + شناسه‌ی حساب | ۱۰ در دقیقه؛ قفل تدریجی پس از شکست‌های پیاپی | سیاست قفل در SECURITY_ARCHITECTURE |
| فرم‌های عمومی (ثبت‌نام، دمو، تماس) | ۵ در ساعت برای هر IP | + بخش ۸-۲ |
| کاربر | ۳۰۰ خواندن و ۶۰ نوشتن در دقیقه | انفجار کوتاه مجاز (Token Bucket) |
| عملیات سنگین (Export، گزارش، Import) | ۱۰ در دقیقه برای هر کاربر؛ حداکثر عملیات هم‌زمان برای هر Tenant | |
| Tenant (مجموع) و کلید API | **وابسته به طرح اشتراک** | مقادیر در SUBSCRIPTION_MODEL |

- پیاده‌سازی: Redis با اسکریپت Lua اتمی (GCRA یا Token Bucket)، کلید `rl:<scope>:<id>`، با کتابخانه‌ی خالص JavaScript (مثلاً ioredis). Redis از Node هنوز آزموده نشده (FEASIBILITY_SPIKE بخش ۸).
- قطعی Redis: برای ورود و فرم‌های عمومی **محدودکننده‌ی حافظه‌ای در همان فرایند** (هاست تک‌فرایند است، پس تقریباً دقیق)؛ برای بقیه عبور با لاگ هشدار.

### ۸-۲. ضد سوءاستفاده در Public API

فیلد تله (Honeypot)؛ حداقل زمان پر کردن فرم (توکن زمان‌دار امضاشده از صفحه)؛ Captcha حفظ‌کننده‌ی حریم خصوصی بدون سرویس شخص ثالث (مثلاً Proof-of-Work از نوع ALTCHA؛ سازگار با GDPR؛ سؤال باز ۷)؛ تأیید ایمیل پیش از ساخت Tenant؛ پاسخ یکسان برای ایمیل تکراری و تازه (جلوگیری از شمارش حساب‌ها)؛ صف بازبینی دستی برای درخواست‌های مشکوک در Console.

### ۸-۳. اندازه و زمان

| مورد | سقف |
|---|---|
| بدنه‌ی JSON | ۱ MB (پیش‌فرض Fastify)؛ Batch و Import مستقیم ۵ MB |
| فایل | ۵۰ MB پیش‌فرض برای هر فایل؛ سهمیه‌ی ذخیره‌سازی Tenant در SUBSCRIPTION_MODEL |
| عمق و طول آرایه‌ها | در طرح Zod هر Endpoint (مثلاً حداکثر ۱٬۰۰۰ ردیف سند) |
| زمان درخواست | هدف p95 زیر ۵۰۰ میلی‌ثانیه؛ سقف سخت ۲۵ ثانیه در Fastify؛ `max_statement_time` در نشست MariaDB (مثلاً ۱۰ ثانیه)؛ بیش از ~۵ ثانیه ← ۲۰۲ (بخش ۳-۶) |
| زمان پایان Proxy آپاچی/Passenger و سقف بدنه‌ی Apache | **نامعلوم**؛ در Staging اندازه‌گیری شود (سؤال باز ۱۰) |

## ۹. نیازهای زمان واقعی

| نیاز | منبع | راه امروز |
|---|---|---|
| شمارنده‌ی کارتابل (Inbox) و اعلان‌های نخوانده | workflow، notification | `GET /api/v1/notification/summary` هر ۳۰–۶۰ ثانیه فقط وقتی تب دیده می‌شود (Page Visibility)، با `If-None-Match` ← ۳۰۴ بدون بدنه؛ مقدار از Cache Redis کاربر |
| پیشرفت عملیات طولانی | jobs | Polling `jobs/operations/{id}` با `Retry-After` |
| حضور کاربران روی یک سند (نسخه‌ی قدیمی `parmis-presence.js` داشته؛ کد در دسترس نیست) | — | اختیاری؛ فعلاً فقط هشدار ۴۱۲ هنگام ذخیره |

ترتیب (به‌روز شد پس از آزمایش Staging، FEASIBILITY_SPIKE بخش ۸: SSE کار می‌کند): **(۱) Polling** فقط به‌عنوان پشتیبان؛ **(۲) SSE** از Phase 3 (`GET /api/v1/notification/stream`، `text/event-stream`) پس از آزمایش روی Staging: بافر کردن پاسخ در Apache/Passenger، نگه داشتن اتصال باز و اثر آن بر سقف فرایند و Thread ناشناخته است؛ **(۳) WebSocket** فقط پس از تغییر زیرساخت (ADR-007: «اعلان‌های زنده بدون وابستگی به WebSocket»). کلاینت پشت یک رابط «منبع رویداد» نوشته می‌شود تا جابه‌جایی بین این سه بدون تغییر صفحه‌ها باشد.

## ۱۰. آفلاین و همگام‌سازی گزارش روزانه

**واقعیت نسخه‌ی قدیمی:** حالت کار آفلاین در کارگاه **دیده نشده است**. «نسخه‌ی آفلاین» (F-127) یک خروجی HTML از کل کد و پایگاه داده با شبیه‌ساز IndexedDB است، نه همگام‌سازی میدانی؛ ذخیره‌ی پروژه ادغام سه‌طرفه دارد (F-128، `p0.js`). کد نسخه‌ی سروری در دسترس نیست (MISSING_INFORMATION M-01)، پس **نیاز واقعی کاربران به کار بدون اینترنت در کارگاه نامعلوم است** (سؤال باز ۴). Feature Flag `site.offline-mode` در CONVENTIONS رزرو شده است.

طراحی که امروز در API رعایت می‌شود تا بعداً بدون شکستن قرارداد اضافه شود:

| موضوع | قاعده |
|---|---|
| شناسه | برای منابع دارای حالت آفلاین (فقط پیش‌نویس گزارش روزانه و پیوست‌هایش) کلاینت UUIDv7 می‌سازد؛ `PUT /api/v1/site/daily-reports/{id}` = ایجاد یا جایگزینی؛ سرور قالب، بازه‌ی زمانی شناسه و یکتایی در Tenant را می‌سنجد |
| منبع حقیقت | سرور؛ IndexedDB فقط Cache و صف ارسال (Master Prompt بند ۱۸: LocalStorage منبع نهایی نیست) |
| ارسال | هر تغییر با `Idempotency-Key` و `If-Match` نسخه‌ی پایه؛ پیوست‌ها جدا از طریق `documents/uploads` |
| تعارض | ۴۱۲ با نسخه‌ی فعلی سرور؛ ادغام سه‌طرفه‌ی فیلد به فیلد در کلاینت (پایه، محلی، سرور)؛ در تعارض واقعی کاربر انتخاب می‌کند. **Last-write-wins ممنوع** |
| پس از ارسال یا تأیید | گزارش ارسال‌شده و تأییدشده تغییرناپذیر است؛ فقط الحاقیه (Addendum)، همان رفتار قدیمی |
| مجوز | در لحظه‌ی همگام‌سازی دوباره سنجیده می‌شود؛ تغییر نقش در حالت آفلاین ← رد با ۴۰۳ و نگه داشتن پیش‌نویس محلی |

## ۱۱. قیدهای هاست (o2switch، Passenger)

| قید | اثر بر API |
|---|---|
| Base URI `/api` | Passenger برنامه را زیر `/api` سوار می‌کند؛ `rewriteUrl` در `apps/api/src/main.ts` پیشوند را حذف می‌کند تا مسیرها در همه‌ی محیط‌ها یکی باشند؛ OpenAPI و کلاینت با پایه‌ی `/api` |
| یک `listen()` | زیر Passenger `server.listen('passenger')` (TECH_STACK بخش ۷) |
| شروع سرد ۱٫۵–۲ ثانیه | Cron هر ۵ دقیقه `GET /api/health` (FEASIBILITY_SPIKE بخش ۴)؛ کلاینت در اولین درخواست تحمل تأخیر دارد |
| تک‌فرایند، Thread کم (`UV_THREADPOOL_SIZE=2`) | هیچ کار CPU سنگین در درخواست؛ CPM معمولی (۶ میلی‌ثانیه) مجاز، تولید PDF و Export ← کار پس‌زمینه. **هشدار به SECURITY_ARCHITECTURE:** Argon2id در WebAssembly روی Thread اصلی اجرا می‌شود و هر Hash کل فرایند را چند ده میلی‌ثانیه نگه می‌دارد؛ هم‌زمانی ورود باید محدود شود |
| بدون Worker دائمی | کار طولانی، Outbox و Webhook با Cron (تأخیر تا ۶۰ ثانیه) |
| CORS | App و Console هم‌مبدأ با API خودشان ← بدون CORS؛ فقط Public API برای مبدأ `www`، متد `POST`، سرتیتر `Content-Type`، بدون Credentials |
| Health | عمومی: `GET /api/health` ← فقط `{"status":"ok"}` (بدون نسخه و جزئیات؛ FEASIBILITY_SPIKE بخش ۷) و بدون پرس‌وجوی سنگین. جزئیات (پایگاه داده، Redis، Migrationها، آخرین اجرای Cron، عقب‌ماندگی Outbox و صف) فقط در `GET /api/v1/platform/health/details` روی میزبان `admin.` با نشست کارکنان |
| سرتیترهای عمومی پاسخ | `Cache-Control: no-store`، `X-Content-Type-Options: nosniff`، `X-Robots-Tag: noindex`؛ جزئیات در SECURITY_ARCHITECTURE |

## ۱۲. تست

| تست | روش | شرط پذیرش |
|---|---|---|
| قرارداد | در تست یکپارچه هر پاسخ با طرح Zod قرارداد اعتبارسنجی می‌شود (در Production فقط Serialize)؛ مقایسه‌ی OpenAPI با نسخه‌ی قبل در CI | هیچ پاسخ خارج از قرارداد؛ هیچ تغییر ناسازگار در `v1` |
| Tenant Isolation (TENANCY_MODEL بخش ۶) | **تولید خودکار از Registry:** برای هر Endpoint دارای `{id}` یا `{projectId}`، داده‌ی دو Tenant و درخواست کاربر Tenant الف با شناسه‌ی Tenant ب | ۴۰۴ برای هر متد؛ CI اگر Endpoint بدون پوشش این تست باشد شکست می‌خورد |
| IDOR (OWASP API1:2023) | دستکاری شناسه در مسیر، Query، بدنه (کلید خارجی مثل `projectId`، `partnerId`، `fileId`)، `include`، cursor | مسیر ← ۴۰۴؛ ارجاع در بدنه ← ۴۲۲ `reference_not_found` با پیام یکسان برای ناموجود و Tenant دیگر |
| Scope | کاربر محدود به پروژه‌ی الف (سناریوی LEGACY_ACCESS_TEST) | پروژه‌ی ب، حسابداری و فهرست دسترسی‌ها ← ۴۰۴/۴۰۳ |
| ماتریس مجوز | برای هر Endpoint: نقش بدون Permission، Entitlement غیرفعال، اشتراک معلق | پاسخ طبق جدول بخش ۴ |
| Fuzzing اعتبارسنجی | Property-based (fast-check با تولید داده از طرح Zod) در Vitest؛ Schemathesis روی OpenAPI علیه Staging از CI (نه روی هاست) | هیچ ۵۰۰؛ ورودی نامعتبر ← ۴۰۰/۴۲۲ |
| هم‌زمانی و Idempotency | دو درخواست موازی با یک `Idempotency-Key`؛ دو `PATCH` با یک نسخه | یک اثر؛ یکی ۴۱۲ |
| Rate Limit و سقف‌ها | فراتر رفتن از سقف، بدنه‌ی بزرگ، آرایه‌ی طولانی (OWASP API4:2023) | ۴۲۹ با `Retry-After`؛ ۴۱۳؛ ۴۲۲ |

## ۱۳. فهرست اولیه‌ی Endpointها (منابع اصلی، از BLUEPRINT بخش ۴)

پیشوند همه `/api/v1/<module>/`. `P/` یعنی فهرست و ایجاد زیر `projects/{projectId}/` و عملیات تک‌رکورد مستقیم. اقدام‌ها داخل پرانتز.

| ماژول | منابع اصلی |
|---|---|
| `identity` | `sessions` (ورود)، `sessions/current` (من، توکن CSRF، Tenant فعال، خلاصه‌ی مجوز برای رابط کاربری)، `sessions/current/switch-tenant` (اقدام؛ Session Rotation)، `password-resets`، `mfa/totp`، `invitations/{token}/accept`، `oauth/token` (بعدی) |
| `platform` (App) | `subscription` (فقط‌خواندنی برای مدیر شرکت)، `entitlements`؛ عمومی: `signup-requests`، `demo-requests`، `contact-messages` |
| `platform` (Console، `admin.`) | `tenants` (`suspend`، `activate`)، `plans`، `subscriptions`، `feature-flags`، `support-access-grants` (`revoke`)، `staff-users`، `leads`، `health/details` |
| `company-core` | `profile`، `legal-entities`، `org-units`، `locations`، `people`، `projects` (`close`)، `projects/{id}/members`، `business-partners`، `memberships`، `roles`، `role-assignments`، `effective-permissions`، `settings`، `support-access-requests` (`approve`، `revoke`)، `api-clients` (بعدی) |
| `workflow` | `templates` (`publish`)، `requests` (`approve`، `reject`، `return`، `withdraw`)، `inbox`، `delegations` |
| `forms` | `definitions` (`publish`)، `submissions` (`submit`) |
| `numbering` | `sequences` |
| `documents` | `uploads`، `files`، `files/{id}/versions`، `files/{id}/content`، `blobs/{token}`، `templates` |
| `notification` | `notifications` (`mark-read`)، `summary`، `preferences`، `stream` (بعدی)، `webhook-endpoints` و `webhook-deliveries` (بعدی) |
| `calendar`، `fx` | `calendars`، `holidays`؛ `rates` |
| `import-export`، `reporting`، `search` | `imports`، `exports`؛ `reports`، `report-runs`؛ `results` |
| `audit`، `localization`، `jobs` | `entries`؛ `settings`؛ `operations` (`cancel`) |
| `project-controls` | P/`wbs-nodes`، P/`activities`، P/`relations`، P/`baselines` (`set-current`)، P/`progress-entries`، P/`evm-snapshots`، P/`cbs-items`، P/`change-requests`، P/`risks`، P/`delay-claims`، `projects/{projectId}/schedule/calculate` |
| `site` | P/`daily-reports` (`submit`)، `daily-reports/{id}/addenda`، P/`crews`، P/`work-items`، P/`stoppages`، P/`stock-movements`، P/`welfare-services` |
| `engineering` | P/`deliverables` (MDR)، `deliverables/{id}/revisions`، P/`transmittals` (`issue`)، P/`rfis` (`answer`)، P/`comment-sheets` |
| `procurement` | `purchase-requests` (`submit`)، `rfqs`، `quotations`، `purchase-orders` (`approve`، `cancel`)، `goods-receipts`، `supplier-profiles` |
| `contracts` | `contracts`، `contracts/{id}/items` (ردیف و فهرست بها)، `statements` (`submit`، `approve`)، `statements/{id}/reviews`، `work-orders`، `handovers`، `estimates` |
| `subcontracts` | `subcontracts`، `work-records`، `statements` (`approve`)، `deductions`، `advances` |
| `finance` | `accounts`، `detail-accounts`، `vouchers` (`post`، `reverse`)، `sales-invoices`، `purchase-invoices`، `receipts`، `payments` (`post`)، `petty-cash-claims`، `guarantees`، `commitments`، `fiscal-periods` (`close`)، `reports/{reportId}` (مثلاً `trial-balance`) |
| `hr` | `employees`، `employment-contracts`، `attendance-records`، `timesheets` (`approve`)، `payroll-runs` (`finalize`)، `loans`، `leave-requests`، `payslips` |
| `equipment` | `assets`، `allocations`، `rate-agreements`، `usage-logs` |
| `hse-quality` | P/`incidents`، P/`inspections`، P/`ncrs` (`close`)، P/`punch-items`، P/`itps` |
| `correspondence` | `letters` (`register`، `send`)، `registers`، `minutes`، `action-items`، `letterhead-settings` |
| `company-management` | `dashboards`، `policies`، `objectives` (فقط خواندن از `reporting` برای داده‌ی ماژول‌ها) |

فهرست کامل هر ماژول در طراحی تفصیلی آن (Phase 6) و همه‌ی جریان‌های Integration Matrix (۲۸ ردیف) به رویداد یا رابط عمومی نگاشت می‌شوند، نه به فراخوانی HTTP داخلی.

## ۱۴. هم‌راستایی با سندهای هم‌زمان

| سند | آنچه این سند فرض می‌کند یا لازم دارد |
|---|---|
| SECURITY_ARCHITECTURE | ذخیره‌ی نشست در Redis، چرخه‌ی عمر توکن CSRF و CSRF صفحه‌ی ورود، سیاست قفل حساب، محدود کردن هم‌زمانی Argon2، سرتیترهای امنیتی، مبدأ جدا برای فایل کاربر، اسکن ویروس، Hash کلیدهای API، SSRF در Webhook |
| DATA_MODEL | جدول‌های `sys_idempotency_keys`، جدول مصرف‌کننده‌ی رویداد (`sys_inbox` یا معادل)، `job_operations`، `doc_files` و `doc_uploads`، `plat_leads` و `plat_signup_requests`، `idn_api_clients` و `idn_api_keys` (سطح پلتفرم با ستون `tenant_id`، CONVENTIONS بند ۲)، `ntf_webhook_endpoints` و `ntf_webhook_deliveries`؛ نگاشت `snake_case` ↔ `camelCase`؛ ایندکس برای هر فیلد قابل فیلتر و مرتب‌سازی |
| PERMISSION_MODEL | یک Permission برای هر اقدام؛ رابط «فهرست شناسه‌های در Scope» برای فیلتر فهرست‌ها؛ ۴۰۴ برای خارج از Scope؛ Service Principal برای External API |
| SUBSCRIPTION_MODEL | رفتار هر وضعیت اشتراک (فقط‌خواندنی در مهلت؟)؛ سقف‌های Rate Limit هر طرح؛ سهمیه‌ی فایل و اندازه‌ی فایل؛ Entitlement `platform:api-access` |
| WORKFLOW_ENGINE | اقدام‌ها روی `workflow/requests` و رویداد `workflow.request.decided` برای تغییر وضعیت سند در ماژول مالک |

## ۱۵. سؤال‌های باز برای مالک

> **تصمیم (ADR-012، ۱۴۰۵/۰۹/۰۵):** مالک پیشنهادهای این بخش را پذیرفت. هر جا پیش‌فرض پیشنهادی آمده، همان اجرا می‌شود؛ تصمیم صریح موارد بدون پیش‌فرض و مواردی که هنوز با مالک یا کارشناس است در [DECISION_LOG](../../DECISION_LOG.md) ADR-012.

1. ~~نام فیلدهای JSON~~ **تصمیم‌شده:** `camelCase` (CONVENTIONS بند ۶).
2. ~~Console پلتفرم~~ **تصمیم‌شده:** برنامه‌ی Passenger جدا روی `admin.` (CONVENTIONS بند ۵؛ هزینه حدود ۱۰۰ MB حافظه و ۷ Thread بیشتر، در برابر جداسازی کامل نشست و سطح حمله).
3. **Demo:** استقرار و پایگاه داده‌ی جدا (پیشنهاد) یا یک Tenant دمو در Production؟
4. **کار آفلاین در کارگاه:** کاربران فعلی واقعاً در کارگاه بدون اینترنت گزارش می‌نویسند؟ اگر بله، در کدام فاز؟
5. **محل Webhook و External API:** در `notification` و `identity` (پیشنهاد، بدون تغییر CONVENTIONS) یا سرویس مشترک تازه‌ی `integration` (Master Prompt بند ۱۷؛ نیازمند ADR و تغییر CONVENTIONS بخش ۱)؟
6. **External API:** جزو کدام طرح اشتراک و از کدام فاز؟
7. **Captcha فرم‌های عمومی:** Proof-of-Work خودمیزبان (پیشنهاد، بدون شخص ثالث) یا هیچ (فقط Honeypot و Rate Limit)؟
8. ~~۴۰۴ یا ۴۰۳ برای رکورد خارج از Scope~~ **تصمیم‌شده:** ۴۰۴ (CONVENTIONS بند ۵).
9. **اسکن ویروس فایل‌ها:** ClamAV روی هاست اشتراکی در دسترس نیست؛ تا تغییر زیرساخت بدون اسکن با فهرست مجاز نوع فایل، یا سرویس بیرونی (هزینه‌دار و ارسال داده به شخص ثالث)؟
10. ~~اجازه‌ی آزمایش در Staging~~ **انجام شد** (FEASIBILITY_SPIKE بخش ۸): Timeout پروکسی تا ۲۸۰ ثانیه دیده نشد؛ بدنه‌ی ۱۶ MB پذیرفته شد؛ **SSE بدون Buffer کار می‌کند** (پس SSE از Phase 3 به‌جای Polling)؛ Redis روی حساب فعال نیست.
