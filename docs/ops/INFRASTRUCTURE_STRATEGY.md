# راهبرد زیرساخت: مستقل از هاست و آماده‌ی انتقال (Infrastructure Strategy)

- **وضعیت:** تأییدشده توسط مالک (ADR-022، ۱۴۰۵/۰۹/۰۶). **سرور تازه خریداری نمی‌شود**؛ همان هاست o2switch.
- **مبنا:** ADR-007 (هاست فعلی، مستقل از هاست)، ADR-012، ADR-019، ADR-022؛ [HOSTING_ASSESSMENT](../../HOSTING_ASSESSMENT.md)؛ [TECH_STACK](../phase1/TECH_STACK.md) بخش ۷؛ [ARCHITECTURE_BLUEPRINT](../phase1/ARCHITECTURE_BLUEPRINT.md)؛ [AI_READINESS_ASSESSMENT](../ai/AI_READINESS_ASSESSMENT.md) بخش ۳

## ۱. اصل

یک **Modular Monolith** روی یک برنامه‌ی Node (Passenger) با Cron برای کار پس‌زمینه. هر وابستگی زیرساختی پشت یک **رابط (Port)** با یک **Adapter** برای هاست فعلی است، تا هر جزء بعداً با نوشتن Adapter تازه و تغییر پیکربندی — **بدون بازنویسی منطق کسب‌وکار یا ماژول‌ها** — جدا و منتقل شود. Microservice، Kubernetes، Message Broker یا Vector DB جدا **پیش از نیاز اندازه‌گیری‌شده** ساخته نمی‌شود.

## ۲. محدودیت‌های واقعی هاست (اندازه‌گیری‌شده)

| مورد | مقدار واقعی | منبع | اثر بر طراحی |
|---|---|---|---|
| پایگاه داده | **MariaDB 11.4.14** (InnoDB، utf8mb4) | H-09 | نوع `VECTOR` (از 11.7) **در دسترس نیست** ← جست‌وجوی برداری پشت رابط، فعلاً پیاده نمی‌شود |
| PostgreSQL | 9.6.22 (بدون پشتیبانی از ۲۰۲۱) | H-09 | استفاده نمی‌شود |
| CPU (LVE) | 100 واحد CloudLinux (معادل حدود یک هسته‌ی کامل برای حساب)؛ سرور ۸۰ هسته گزارش می‌کند | H-02، TECH_STACK ۷ | محاسبه‌ی سنگین هم‌زمان نه؛ کار سنگین در Cron با Batch کوچک |
| حافظه (LVE) | ۴۸ GB | H-02 | محدودیت عملی نیست |
| تعداد فرایند | **۴۰۰، شامل Threadها** | H-02، TECH_STACK ۷ | `UV_THREADPOOL_SIZE=2`، `--v8-pool-size=2`؛ تست با یک Worker؛ Semaphore برای اتصال هم‌زمان SSE |
| I/O | IOPS 2048؛ ۴۲ MB/s | H-02 | پشتیبان و Export بزرگ در Cron شبانه |
| برنامه‌ی Node | Passenger از طریق CloudLinux Selector، Node 6 تا 24؛ شروع سرد ۱٫۵–۲ ثانیه؛ **فقط یک `listen()`** | H-05، TECH_STACK ۷ | Node 24 در WP 3.0؛ Passenger ممکن است فرایند را در بیکاری ببندد ← هیچ حالت درون‌حافظه‌ای که از دست رفتنش مشکل بسازد |
| کار پس‌زمینه | **Worker دائمی، Docker، Supervisor، pm2 وجود ندارد**؛ Cron فعال | H-10، H-11 | صف در پایگاه داده (`sys_jobs`) + Cron هر دقیقه؛ کار طولانی ← `202` + Job |
| Redis | ابزار o2switch هست ولی **روی حساب فعال نیست** (آزمایش Staging) | H-11، PROJECT_STATUS | نشست و Rate Limit در پایگاه داده؛ Cache پشت رابط با Adapter درون‌حافظه/پایگاه داده |
| SSE | بدون Buffer کار می‌کند؛ Timeout پروکسی تا ۲۸۰ ثانیه دیده نشد | آزمایش Staging (ADR-012 بند ۱۵) | SSE به‌جای Polling برای اعلان و پاسخ جریانی |
| WebSocket | تأیید نشده | H-11 | استفاده نمی‌شود |
| بدنه‌ی درخواست | تا ۱۶ MB آزموده شد | آزمایش Staging | بارگذاری بزرگ‌تر تکه‌تکه یا پس از انتقال |
| ماژول بومی (Native) | ساخت روی CloudLinux آزموده نشده | TECH_STACK ۷ | فقط JavaScript یا WebAssembly (مثلاً Argon2 در WASM) |
| لاگ Passenger | برای حساب خواندنی نیست | TECH_STACK ۷ | لاگ خود برنامه در `~/sites/<env>/logs/` |
| پشتیبان هاست | سیاست o2switch تأیید نشده | H-15 | پشتیبان رمزشده‌ی خودمان و کشیدن به Mac مالک (ADR-012) |
| ضدبدافزار و KMS | وجود ندارد | ADR-007 | اسکن فایل و KMS از ماشه‌های انتقال‌اند (بخش ۵) |
| دیسک و Inode | بدون سقف اعلام‌شده | H-01 | — |

## ۳. نقشه‌ی جداسازی آینده

| جزء | امروز (o2switch) | رابط در کد | مسیر انتقال (بدون بازنویسی منطق) |
|---|---|---|---|
| **سرویس‌های برنامه** | یک برنامه‌ی Passenger: `apps/api` + فایل‌های ایستای `apps/web` | ماژول‌ها فقط از `public-api.ts` و `RequestContext` | همان Build در Container یا VPS؛ `app.` و `admin.` به برنامه‌های جدا (همان کد، Entry جدا) |
| **AI Gateway** | ماژول `ai` درون همان فرایند (Phase AI) | `AiGateway`، `ModelProvider` | استقرار همان ماژول به‌صورت فرایند جدا پشت همان رابط HTTP داخلی |
| **پردازش AI** | تماس HTTP خروجی به ارائه‌دهنده (هنوز هیچ) | `ModelProvider` + سرویس HTTP خروجی (PR-10) | سرور GPU خصوصی یا ارائه‌دهنده‌ی دیگر = Adapter تازه |
| **پایگاه داده‌ی کسب‌وکار** | MariaDB 11.4 محلی، کاربرهای app/migrate جدا | Kysely با Scope اجباری؛ SQL استاندارد، بدون Stored Procedure | MariaDB/MySQL مدیریت‌شده یا PostgreSQL (Kysely Dialect)؛ Dump و Restore آزموده |
| **پایگاه داده‌ی برداری** | **ندارد** | `VectorIndex` (`upsert`، `delete`، `query` با `tenant_id` اجباری) | MariaDB 11.8+، pgvector یا سرویس جدا؛ تا آن زمان FULLTEXT + نرمال‌سازی فارسی (PR-12) |
| **Worker پس‌زمینه** | Cron هر دقیقه ← `jobs.runDue()` با قفل و سقف زمان | `JobQueue` (`enqueue`، `runDue`)؛ کارها Idempotent | فرایند Worker دائمی با همان Handlerها |
| **صف** | جدول `sys_jobs` و `sys_outbox` | همان `JobQueue` و Outbox | Redis/BullMQ یا Broker؛ Outbox همان می‌ماند |
| **Object Storage** | فایل‌سیستم خارج از ریشه‌ی وب | `FileStorage` (`put`، `get`، `delete`، نشانی امضاشده) | S3-سازگار با Adapter تازه |
| **Cache** | درون‌حافظه + پایگاه داده | `Cache` با کلید `t:<tenant_id>:…` و `access_version` | Redis |
| **پایش** | لاگ ساخت‌یافته‌ی pino در فایل + بررسی Cron + پایش بیرونی رایگان در دسترس بودن | `Logger`، `Metrics` | Collector مدیریت‌شده (با تأیید هزینه) |
| **Secret** | `.env` با مجوز ۶۰۰، اعتبارسنجی Zod | `Config` | KMS / Secret Manager |

## ۴. قواعد طراحی برای حفظ انتقال‌پذیری (در Phase 3 اجرا می‌شود)

1. هیچ ماژول مستقیماً `fs`، `process.env`، کلاینت HTTP، Cron یا اتصال پایگاه داده را صدا نمی‌زند؛ فقط از سرویس‌های مشترک.
2. هیچ حالت درون‌حافظه‌ای منبع حقیقت نیست (Passenger فرایند را می‌بندد؛ بعداً چند نمونه هم‌زمان اجرا می‌شوند).
3. هر کار پس‌زمینه Idempotent و قابل تکرار است و از ۵۰ ثانیه کمتر در هر اجرای Cron؛ کار بزرگ‌تر تکه‌تکه.
4. SQL قابل حمل: بدون Trigger، Stored Procedure یا ویژگی ویژه‌ی MariaDB جز آنچه Kysely پوشش می‌دهد؛ Migrationها فقط از ابزار Migration.
5. پیکربندی هر محیط فقط از `.env` همان محیط؛ Build یکسان برای Staging و Production.
6. استقرار با پوشه‌ی نسخه‌دار و پیوند نمادین (`releases/<id>` ← `current`) و برگشت با یک دستور (WP 3.0).

## ۵. ماشه‌های بازبینی زیرساخت (بدون عمل تا تأیید مالک)

| ماشه | سنجه |
|---|---|
| ایمیل تراکنشی (ADR-024) | نرخ تحویل پایین یا Spam، حجم نزدیک سقف هاست، نیاز به گزارش Bounce، الزام قراردادی مشتری |
| مشتری واقعی در Production | پیش از Phase 10 (ADR-007): ضدبدافزار، پشتیبان مستقل، KMS، SLA |
| کار پس‌زمینه عقب می‌افتد | تأخیر صف > ۵ دقیقه به‌طور مداوم |
| سقف فرایند | خطای `uv_thread_create` یا رد اتصال SSE در بار واقعی |
| AI سطح L3 به بالا یا جست‌وجوی برداری | نیاز به `VECTOR` یا Worker دائمی |
| قرارداد Enterprise | الزام محل داده، استقرار خصوصی یا SLA |

هر ماشه ← سند برآورد هزینه و گزینه‌ها ← تصمیم مالک. **هیچ خرید یا سرویس پولی بدون تأیید.**
