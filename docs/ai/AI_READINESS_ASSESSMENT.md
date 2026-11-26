# PAX Intelligence — ارزیابی آمادگی معماری برای هوش مصنوعی (AI Readiness Assessment)

- **وضعیت:** تأییدشده توسط مالک در سطح اصول (ADR-019، ۱۴۰۵/۰۹/۰۶)؛ آماده‌سازی‌ها در [PHASE3_PLAN](../phase3/PHASE3_PLAN.md) بخش ۴ (Part B اصلاحیه‌ی «PAX Intelligence — AI-Ready Architecture»، شعار «Ask. Analyze. Act.»). هیچ کد، سرویس پولی یا داده‌ی واقعی در این مرحله به کار نرفته است.
- **تاریخ:** ۱۴۰۵/۰۹/۰۶
- **مبنا:** [ARCHITECTURE_BLUEPRINT](../phase1/ARCHITECTURE_BLUEPRINT.md)، [CONVENTIONS](../phase1/CONVENTIONS.md)، [TENANCY_MODEL](../phase1/TENANCY_MODEL.md)، [PERMISSION_MODEL](../phase1/PERMISSION_MODEL.md)، [WORKFLOW_ENGINE](../phase1/WORKFLOW_ENGINE.md)، [SUBSCRIPTION_MODEL](../phase1/SUBSCRIPTION_MODEL.md)، [API_STRATEGY](../phase1/API_STRATEGY.md)، [SECURITY_ARCHITECTURE](../phase1/SECURITY_ARCHITECTURE.md)، [DATA_MODEL](../phase1/DATA_MODEL.md)، [ROADMAP](../phase1/ROADMAP.md)، [PHASE3_PLAN](../phase3/PHASE3_PLAN.md)، [DESIGN.md](../../DESIGN.md)، [HOSTING_ASSESSMENT](../../HOSTING_ASSESSMENT.md)
- **سندهای هم‌خانواده:** [AI_ARCHITECTURE](AI_ARCHITECTURE.md) · [AI_TOOL_REGISTRY](AI_TOOL_REGISTRY.md) · [AI_SECURITY_MODEL](AI_SECURITY_MODEL.md) · [AI_PERMISSION_MATRIX](AI_PERMISSION_MATRIX.md) · [AI_DATA_GOVERNANCE](AI_DATA_GOVERNANCE.md) · [AI_PROVIDER_STRATEGY](AI_PROVIDER_STRATEGY.md) · [AI_COMMERCIAL_MODEL](AI_COMMERCIAL_MODEL.md) · [AI_IMPLEMENTATION_ROADMAP](AI_IMPLEMENTATION_ROADMAP.md)

## ۰. خلاصه برای تصمیم‌گیری

1. **طراحی Phase 1 برای AI به‌طور ساختاری مناسب است، ولی پیاده‌سازی هنوز وجود ندارد.** اصل‌هایی که AI امن به آن‌ها تکیه می‌کند از قبل تصمیم گرفته شده‌اند: Tenant فقط از نشست، Data Access با Scope اجباری، Deny by Default، ترتیب ده‌گانه‌ی کنترل در سرور، جدایی Permission / Workflow / Approval Authority، رابط عمومی ماژول با `RequestContext`، Outbox، Idempotency-Key، Audit فقط‌افزودنی، Data Classهای حساس با Mask در لایه‌ی داده. این‌ها دقیقاً همان چیزی است که AI باید **از آن عبور کند، نه دورش بزند**.
2. **هیچ ماژول تجاری هنوز ساخته نشده** (فقط موتور CPM در `packages/domain`). پس هر قابلیت AI که به داده‌ی ماژول نیاز دارد، تا ساخت همان ماژول در Phase 6 **مسدود** است. AI نباید ساخت ماژول‌ها را عقب بیندازد؛ پشت آن‌ها حرکت می‌کند.
3. **محدودیت‌های هاست اشتراکی واقعی‌اند ولی برای سطح L1 تا L3 مانع نیستند:** فراخوانی مدل I/O است نه CPU؛ SSE روی Staging آزموده شده؛ کار طولانی با `jobs` و Cron. **مانع واقعی برای Vector Store و Worker دائمی** است: MariaDB هاست نسخه‌ی **11.4.14** است و نوع `VECTOR` در MariaDB از **11.7** (و اولین LTS آن 11.8) آمده است — پس به احتمال زیاد در دسترس نیست (بخش ۳، «باید بررسی شود»).
4. **«آماده‌سازی الان» ارزان است:** حدود ۲۰ تا ۲۵ ساعت کار داخل بسته‌های فعلی Phase 3، بدون هیچ وابستگی، سرویس پولی یا زیرساخت تازه (بخش ۴). هر چیز سنگین‌تر (Embedding، Vector DB، Provider SDK، رابط AI) **عمداً به بعد** موکول می‌شود.

## ۱. مقیاس ارزیابی

| نماد | معنا |
|---|---|
| **آماده** | طراحی موجود بدون تغییر برای AI کافی است؛ فقط باید همان‌طور که طراحی شده ساخته شود |
| **نسبی** | طراحی درست است ولی یک یا چند «قلاب» کوچک برای AI کم دارد (فهرست در بخش ۴) |
| **نیست** | طراحی برای AI وجود ندارد یا قید زیرساخت مانع است |

ستون «پیاده‌سازی» وضعیت کد واقعی را نشان می‌دهد (طبق [PROJECT_STATUS](../../PROJECT_STATUS.md): Phase 3 شروع نشده).

## ۲. ارزیابی بر اساس حوزه

| # | حوزه | وضعیت فعلی (طراحی / پیاده‌سازی) | آمادگی | شکاف برای AI | آماده‌سازی در Phase 3 |
|---|---|---|---|---|---|
| R-01 | **APIها** (API_STRATEGY) | REST + Zod در `packages/shared`، OpenAPI 3.1، RFC 9457، Idempotency-Key، ETag، `202` برای کار طولانی؛ کد: Spike فقط | **نسبی** | (۱) ابزار AI باید همان قرارداد Zod را مصرف کند، نه قرارداد موازی؛ (۲) سقف سخت ۲۵ ثانیه‌ی Fastify و Timeout ناشناخته‌ی Proxy برای پاسخ طولانی مدل؛ (۳) نشانه‌ی کانال درخواست (`ui`/`ai`/`api`/`job`) در Context نیست | PR-01، PR-03، PR-15 |
| R-02 | **مرز ماژول و Manifest** (BLUEPRINT ۱، ADR-009) | Manifest با شناسه، Scope، مجوز، وابستگی، رویداد، Entitlement؛ `public-api.ts` با `RequestContext`؛ Lint مرز در CI | **نسبی** | Manifest بخشی برای اعلام ابزار AI ندارد؛ بدون آن Tool Registry یا متمرکز می‌شود (نقض مالکیت ماژول) یا پراکنده | PR-02 (رزرو بخش `ai` در طرح Manifest، خالی) |
| R-03 | **موتور مجوز** (PERMISSION_MODEL ۳ و ۴) | ترتیب ده‌گانه، `authz.assert` / `authz.scopeFilter`، Snapshot دسترسی مؤثر، Data Class با Mask در Data Access | **آماده** (اصل)؛ **نسبی** (رابط) | AI پیش از پیشنهاد ابزار باید بپرسد «آیا این کاربر اصلاً می‌تواند؟» بدون پرتاب خطا؛ رابط فعلی فقط `assert` دارد | PR-04 (`authz.check` غیرپرتابی + `explain`) |
| R-04 | **موتور گردش کار** (WORKFLOW_ENGINE) | موتور داخلی، `startRequest` در همان تراکنش، `previewRoute`، Action فقط‌افزودنی با زنجیره‌ی Hash | **آماده** | ثبت منشأ درخواست (ارسال از طریق AI) برای Audit و گزارش؛ قاعده‌ی صریح «AI هرگز Participant یا جانشین نیست» | PR-05 (ستون `origin_channel` در `wf_requests`/`wf_actions` هنگام ساخت) |
| R-05 | **Approval Authority** (WORKFLOW_ENGINE ۳) | جدول `wf_authority_rules`، سنجش در لحظه‌ی اقدام، `checkAuthority` | **آماده** | هیچ — AI هیچ‌گاه اقدام تأیید انجام نمی‌دهد (AI_ARCHITECTURE بخش ۶)؛ فقط `checkAuthority` برای «خلاصه‌ی تصمیم» خوانده می‌شود | — |
| R-06 | **Audit** (SECURITY ۸، DATA_MODEL ۵-۹) | پایگاه داده‌ی جدا، فقط `INSERT`/`SELECT`، مهر زنجیره‌ای؛ `aud_events` با `actor_kind`، `action`، `changes` | **نسبی** | فیلدهای لازم Audit هوش مصنوعی (کانال، شناسه‌ی تعامل AI، ابزار، مدل) در `aud_events` نیست؛ افزودن ستون به پایگاه داده‌ی Audit بعداً با Migration روی جدول بزرگ و تغییرناپذیر گران‌تر است | PR-06 (دو ستون Nullable: `channel`، `ai_interaction_id`) |
| R-07 | **Outbox و رویدادها** (BLUEPRINT ۱، API_STRATEGY ۲-۳) | `sys_outbox`، `sys_inbox`، مصرف Idempotent، طرح Zod با `schemaVersion` | **آماده** | به‌روزرسانی نمایه‌ی جست‌وجو/Embedding و حذف داده‌ی مشتق از رویدادها انجام می‌شود؛ رویدادهای حذف و ابطال باید برای همه‌ی موجودیت‌ها منتشر شوند | PR-07 (قاعده: هر موجودیت قابل نمایه رویداد `…deleted`/`…voided` دارد) |
| R-08 | **مدل داده و Tenancy** (TENANCY_MODEL، CONVENTIONS ۲) | `tenant_id` اول، کلید ترکیبی، FK ترکیبی، Cache با پیشوند `t:<tenant_id>:` | **آماده** | جدول‌های `ai_` باید همین قواعد را بگیرند (بدون استثنا)؛ Embedding و Cache هوش مصنوعی در جدول جداسازی بخش ۴ TENANCY_MODEL نیامده‌اند | پیشنهاد اصلاحیه (AI_ARCHITECTURE بخش ۹) |
| R-09 | **Documents و ذخیره‌سازی** (API_STRATEGY ۳-۷، DATA_MODEL ۵-۲) | رابط ذخیره‌سازی، `doc_files.data_class`، دانلود با `canRead` ماژول مالک | **نسبی** | متن استخراج‌شده از فایل (برای RAG) جایی ندارد؛ استخراج PDF و OCR روی هاست تک‌فرایندی سنگین است؛ ضدبدافزار واقعی تا ADR-007 نیست (ADR-012 بند ۱۳) | فقط حفظ `data_class` و `sha256` (موجود)؛ بقیه بعداً |
| R-10 | **Search** (BLUEPRINT ۳-۲) | سرویس `search` نام برده شده؛ در Phase 3 جدول ندارد (`srch_index_entries` بعداً)؛ فیلتر `tenant_id` اجباری | **نیست** (پیاده‌سازی)؛ **نسبی** (طراحی) | نه Global Search وجود دارد نه نرمال‌سازی متن فارسی (ی/ي، ک/ك، نیم‌فاصله، ارقام)؛ جست‌وجو باید Scope و Data Class را مثل API رعایت کند | PR-12 (تابع نرمال‌سازی در `localization`؛ رابط `SearchIndex`) |
| R-11 | **Jobs و Cron روی هاست اشتراکی** (FEASIBILITY_SPIKE ۵) | صف در پایگاه داده + Cron هر دقیقه با بودجه‌ی ~۵۰ ثانیه؛ `202` + `jobs/operations/{id}` | **نسبی** | تولید گزارش، تحلیل فایل و Embedding دسته‌ای از این مسیر می‌گذرند (کافی)؛ **اتوماسیون رویدادمحور L5 و Worker دائمی ممکن نیست** | — (همان طراحی؛ L5 پس از ADR-007) |
| R-12 | **Secrets** (SECURITY ۶ و ۵-۳) | `.env` با مجوز ۶۰۰، اعتبارسنجی Zod، رمزنگاری فیلد AES-256-GCM با AAD | **نسبی** | کلید ارائه‌دهنده‌ی پلتفرم در `.env` کافی است؛ **BYOK** (کلید مشتری) یک راز Tenant است که باید رمزنگاری فیلد بگیرد؛ KMS تا ADR-007 نیست | PR-11 (کلیدهای `AI_*` اختیاری در طرح `.env`: نبود = AI خاموش) |
| R-13 | **Observability** (SECURITY ۸-۳، ۸-۴) | pino با Redaction، `requestId`، پایش با Cron، بدون APM بیرونی | **نسبی** | متن Prompt و پاسخ مدل نباید وارد لاگ شود؛ اندازه‌گیری توکن، هزینه و تأخیر هر مدل لازم است (جدول مصرف، نه لاگ) | PR-13 (افزودن `prompt`، `completion`، `messages` به فهرست Redaction) |
| R-14 | **اشتراک و Entitlement** (SUBSCRIPTION_MODEL ۳ و ۴) | Snapshot نسخه‌دار، کلید `<module>:<feature>`، Limitها، `plat_usage_counters`، Fail Closed | **نسبی** | (۱) S-1 می‌گوید سرویس‌های مشترک همیشه Entitled‌اند، ولی AI فروشی است (اصلاحیه)؛ (۲) محدودیت‌های فعلی شمارشی‌اند، AI مصرف **پیوسته و پولی** (توکن، اعتبار) و بودجه می‌خواهد | PR-08 (رزرو کلیدهای `ai`، `ai:*` و Limitهای AI در کاتالوگ با `coming-soon`) |
| R-15 | **پوسته‌ی رابط** (DESIGN.md ۵) | Command Palette (cmdk)، Search در Sidebar، Side Panel غیرمودال، Top bar با زمینه‌ی پروژه؛ پیاده‌سازی در `packages/ui` (پیش‌نمایش) | **نسبی** | جای Ask PAX و پنل کناری AI و تفاوت سه مفهوم Search / Palette / Assistant تعریف نشده (AI_ARCHITECTURE بخش ۱۰) | فقط رزرو جای میانبر و شکاف پنل در طراحی؛ بدون ساخت |
| R-16 | **منطق محاسباتی** (LOGIC_OWNERSHIP، `packages/domain`) | تابع‌های خالص با تست مرجع؛ CPM منتقل شده | **آماده** | همین تابع‌ها «Calculation Engine»های مجاز AI هستند؛ AI هرگز عدد کسب‌وکاری را خودش محاسبه نمی‌کند | — |
| R-17 | **خروجی HTTP و SSRF** (SECURITY ۷-۶) | یک سرویس HTTP واحد با Allowlist میزبان، Timeout و سقف پاسخ | **نسبی** | تماس با ارائه‌دهنده‌ی مدل پاسخ جریانی (Streaming) و Timeout بلندتر می‌خواهد | PR-10 |
| R-18 | **تست‌های جداسازی و مجوز** (TENANCY ۶، SECURITY ۱۴) | تست دو Tenant برای هر Endpoint | **نسبی** | ورودی‌های غیر HTTP (فراخوانی ابزار AI) هم باید همان تست را بگیرند | PR-14 (ابزار تست قابل گسترش به فراخواننده‌ی غیر HTTP) |

**جمع‌بندی شمارشی:** آماده ۵، نسبی ۱۲، نیست ۱ (Search، در پیاده‌سازی). هیچ حوزه‌ای نیاز به تغییر تصمیم تأییدشده ندارد؛ همه‌ی شکاف‌ها «افزودنی» هستند.

## ۳. قیدهای زیرساخت (o2switch، ADR-007)

| قید | اثر بر AI | نتیجه |
|---|---|---|
| **بدون Worker دائمی** (H-11) | حلقه‌ی Agent طولانی، اتوماسیون رویدادمحور فوری، Embedding پیوسته | L1 تا L3 با درخواست هم‌زمان + SSE یا `jobs`؛ L5 پس از ADR-007 |
| **بدون Vector DB** | بازیابی معنایی (Semantic Retrieval) | L1 با بازیابی **واژگانی + ساخت‌یافته** (FULLTEXT و رابط عمومی ماژول‌ها)؛ بازیابی برداری پس از ADR-007 |
| **MariaDB 11.4.14** (HOSTING_ASSESSMENT H-09) | نوع `VECTOR` و نمایه‌ی برداری MariaDB از 11.7 آمده و 11.8 اولین LTS آن است | **باید بررسی شود:** (۱) `SELECT VERSION()` روی سرور؛ (۲) آیا o2switch نسخه‌ی 11.8 را ارائه می‌کند و زمان ارتقا؛ (۳) در صورت وجود، کارایی آن روی سرور مشترک. تا آن زمان فرض: **در دسترس نیست** |
| **InnoDB FULLTEXT برای فارسی** | Tokenizer بر پایه‌ی فاصله و نشانه‌گذاری؛ نیم‌فاصله (U+200C)، حروف عربی/فارسی، `innodb_ft_min_token_size` (پیش‌فرض ۳، تنظیم سرور در کنترل ما نیست) | **باید بررسی شود** روی Staging با داده‌ی ساختگی؛ نرمال‌سازی در برنامه پیش از نمایه و پرس‌وجو (PR-12) |
| **سقف ۴۰۰ فرایند و Thread، `UV_THREADPOOL_SIZE=2`** (TECH_STACK ۷) | هر جریان SSE باز یک اتصال نگه می‌دارد؛ فراخوانی مدل I/O است | Semaphore برای تعداد تعامل هم‌زمان AI در هر Tenant و کل فرایند؛ **باید اندازه‌گیری شود** (سقف اتصال SSE هم‌زمان) |
| **سقف ۲۵ ثانیه‌ی Fastify، Timeout نامعلوم Apache/Passenger** (API_STRATEGY ۸-۳، سؤال باز ۱۰) | پاسخ مدل با چند گام ابزار ممکن است ۳۰ تا ۹۰ ثانیه طول بکشد | چت فقط با SSE (اولین بایت سریع، Heartbeat)؛ تعامل بلندتر ← `202` + Job؛ **باید اندازه‌گیری شود:** طول عمر اتصال SSE بدون قطع |
| **شروع سرد ۱٫۵–۲ ثانیه** | اولین درخواست کند | قابل قبول؛ همان Health Cron |
| **بدون KMS/HSM** (SECURITY ۵-۳) | کلید BYOK روی همان میزبان | رمزنگاری فیلد با AAD (کافی برای Staging و دمو)؛ KMS پیش از BYOK تجاری (دروازه‌ی ADR-007) |
| **بدون GPU** | مدل خودمیزبان | خودمیزبانی فقط روی زیرساخت دیگر (AI_PROVIDER_STRATEGY بخش ۷) |
| **فقط داده‌ی ساختگی تا Phase 10** (ADR-001، ADR-012 بند ۱۱) | ارزیابی کیفیت مدل روی داده‌ی واقعی ممکن نیست | مجموعه‌ی ارزیابی (Eval Set) ساختگی به سه زبان؛ هیچ داده‌ی واقعی به هیچ ارائه‌دهنده‌ای ارسال نمی‌شود |

**ماشه‌ی تازه‌ی پیشنهادی برای بازبینی زیرساخت (افزودن به SECURITY_ARCHITECTURE ۱۳):** «نیاز تجاری تأییدشده به بازیابی برداری، اتوماسیون L5، Voice یا BYOK تجاری».

## ۴. فهرست «آماده‌سازی الان» (Phase 3)

همه **ساختاری و ارزان**‌اند؛ هیچ‌کدام سرویس پولی، Provider SDK، Embedding یا رابط AI نمی‌سازد. برآورد ساعت کار است و داخل بسته‌های موجود [PHASE3_PLAN](../phase3/PHASE3_PLAN.md) جا می‌گیرد. جزئیات و ترتیب در [AI_IMPLEMENTATION_ROADMAP](AI_IMPLEMENTATION_ROADMAP.md) بخش ۳.

| کد | کار | بسته‌ی Phase 3 | برآورد |
|---|---|---|---|
| PR-01 | `RequestContext.actor.channel` (`ui` \| `api` \| `ai` \| `job` \| `system`) و `aiInteractionId?` اختیاری | 3.0 / 3.1 | ۱ ساعت |
| PR-02 | رزرو بخش `ai: { tools: [] }` در طرح Zod مربوط به Manifest (خالی؛ بدون منطق) | 3.0 | ۱–۲ ساعت |
| PR-03 | قاعده‌ی Lint: منطق کسب‌وکار فقط در Application Service، Controller نازک (تا ابزار AI همان سرویس را صدا بزند) | 3.0 | ۲ ساعت |
| PR-04 | `authz.check()` (بدون پرتاب، خروجی `{allowed, reason}`) و `authz.explain()` در کنار `assert` | 3.4 | ۲–۳ ساعت |
| PR-05 | ستون `origin_channel` در جدول‌های درخواست و اقدام هنگام ساخت (`wf_` در 6.2؛ در Phase 3 فقط در قرارداد ثبت می‌شود) | قرارداد | ۰٫۵ ساعت |
| PR-06 | ستون‌های Nullable `channel` و `ai_interaction_id` در `aud_events` از Migration اول | 3.1 / 3.5 | ۱ ساعت |
| PR-07 | قاعده‌ی رویداد: هر موجودیت قابل جست‌وجو `…deleted`/`…voided` منتشر کند (در قالب رویداد ثبت شود) | 3.5 | ۰٫۵ ساعت |
| PR-08 | رزرو کلیدهای Entitlement `ai`، `ai:search`، `ai:analytics`، `ai:copilot`، `ai:agent`، `ai:automation`، `ai:voice`، `ai:byok`، `ai:private-deployment` و Limitهای `ai_credits_monthly`، `ai_requests_daily` با `availability: coming-soon` | 3.2 | ۱ ساعت |
| PR-09 | رزرو فضای نام مجوز `ai.*` در `plat_permissions` (بدون کلید فعال) | 3.4 | ۰٫۵ ساعت |
| PR-10 | سرویس HTTP خروجی واحد (SECURITY ۷-۶) با پشتیبانی Streaming و Timeout جدا برای هر میزبان | 3.5 | ۲ ساعت |
| PR-11 | کلیدهای `AI_*` اختیاری در طرح `.env`؛ نبود کلید = AI خاموش (Fail Closed) + Feature Flag سراسری `ai.enabled` (Kill Switch) | 3.2 / 3.8 | ۱ ساعت |
| PR-12 | تابع خالص نرمال‌سازی متن جست‌وجو (ی/ي، ک/ك، ة، نیم‌فاصله، ارقام فارسی و عربی، Diacritics) در `packages/domain` با تست؛ رابط `SearchIndex` (فقط Interface) | 3.5 / 3.6 | ۳–۴ ساعت |
| PR-13 | افزودن `prompt`، `completion`، `messages`، `toolInput`، `apiKey` به Redaction لاگ | 3.8 | ۰٫۵ ساعت |
| PR-14 | ابزار تست جداسازی Tenant و Deny by Default قابل اجرا روی فراخوان‌های درون‌فرایندی (`public-api.ts`)، نه فقط HTTP | 3.8 | ۲–۳ ساعت |
| PR-15 | آزمایش Staging: نسخه‌ی MariaDB و `VECTOR`، طول عمر اتصال SSE، تعداد SSE هم‌زمان، رفتار FULLTEXT روی متن فارسی ساختگی؛ ثبت در SERVER_CHANGELOG | 3.8 | ۲–۳ ساعت |

**جمع:** حدود **۲۰ تا ۲۵ ساعت** (کمتر از ۲ جلسه‌ی کاری)، پخش در بسته‌های 3.0 تا 3.8.

**عمداً الان انجام نمی‌شود:** هیچ Provider SDK یا کلید API؛ هیچ Embedding یا Vector Store؛ هیچ جدول `ai_` (جز رزرو پیشوند در CONVENTIONS)؛ هیچ رابط AI؛ هیچ ذخیره‌ی Prompt؛ هیچ Eval با داده‌ی واقعی.

## ۵. مسدودکننده‌های اصلی (ترتیب اثر)

| # | مسدودکننده | چه چیزی را می‌بندد | رفع در |
|---|---|---|---|
| B-1 | نبود ماژول‌های تجاری | تقریباً همه‌ی دستورهای زبان طبیعی ([AI_TOOL_REGISTRY](AI_TOOL_REGISTRY.md) بخش ۱۲) | Phase 6 (ماژول به ماژول) |
| B-2 | نبود Phase 3 (هویت، مجوز، Audit، Entitlement) | هر قابلیت AI | Phase 3 |
| B-3 | تصمیم ارائه‌دهنده و بررسی DPA، محل پردازش و نگهداری داده («باید بررسی شود») | هر تماس با مدل بیرونی، حتی با داده‌ی ساختگی روی Staging (هزینه‌دار ← تأیید مالک، Master Prompt ۳۱) | پیش از L1 |
| B-4 | بازبینی حقوقی GDPR و EU AI Act (مشاور) | عرضه‌ی تجاری AI؛ به‌ویژه HR | پیش از Phase 10 |
| B-5 | زیرساخت (Vector، Worker، KMS) | بازیابی معنایی، L5، Voice، BYOK تجاری | دروازه‌ی ADR-007 |
| B-6 | نبود Search سراسری | NL Search و L1 روی رکوردها | Phase 5 (پیشنهاد؛ AI_IMPLEMENTATION_ROADMAP) |

## ۶. موارد «باید بررسی شود»

| # | مورد | روش |
|---|---|---|
| V-01 | نسخه‌ی دقیق MariaDB سرور و امکان ارتقا به 11.8 LTS (نوع `VECTOR`) | `SELECT VERSION()`؛ پرسش از پشتیبانی o2switch |
| V-02 | رفتار InnoDB FULLTEXT با متن فارسی و مقدار `innodb_ft_min_token_size` | آزمایش Staging با متن ساختگی |
| V-03 | Timeout پروکسی Apache/Passenger برای SSE طولانی (۶۰ تا ۱۲۰ ثانیه) و سقف اتصال هم‌زمان | آزمایش Staging (ادامه‌ی FEASIBILITY_SPIKE ۸) |
| V-04 | شرایط DPA، نگهداری داده، استفاده برای آموزش، محل پردازش و پردازشگران فرعی هر ارائه‌دهنده | قرارداد و مستندات رسمی هر ارائه‌دهنده ([AI_PROVIDER_STRATEGY](AI_PROVIDER_STRATEGY.md) بخش ۸) |
| V-05 | طبقه‌بندی ریسک EU AI Act برای قابلیت‌های HR و تعهدات Provider/Deployer | مشاور حقوقی ([AI_DATA_GOVERNANCE](AI_DATA_GOVERNANCE.md) بخش ۹) |
| V-06 | کیفیت مدل‌ها در فارسی (پرسش، خلاصه، استخراج از PDF فارسی) | Eval ساختگی پیش از انتخاب ([AI_PROVIDER_STRATEGY](AI_PROVIDER_STRATEGY.md) بخش ۴) |
