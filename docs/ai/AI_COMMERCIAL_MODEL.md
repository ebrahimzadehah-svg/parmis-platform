# PAX Intelligence — مدل تجاری هوش مصنوعی (AI Commercial Model)

- **وضعیت:** پیشنهادی؛ **فقط ساختار**. همه‌ی قیمت‌ها و اعداد Placeholder‌اند و **تصمیم مالک** (مثل ADR-012 بند ۸: مبلغ قیمت‌ها در Phase 8)
- **تاریخ:** ۱۴۰۵/۰۹/۰۶
- **مبنا:** [SUBSCRIPTION_MODEL](../phase1/SUBSCRIPTION_MODEL.md) بخش ۰ تا ۴ و ۸؛ ADR-012 بندهای ۸ تا ۱۰؛ [AI_PROVIDER_STRATEGY](AI_PROVIDER_STRATEGY.md) بخش ۶، ۸، ۹؛ [AI_PERMISSION_MATRIX](AI_PERMISSION_MATRIX.md)
- **سندهای هم‌خانواده:** [AI_ARCHITECTURE](AI_ARCHITECTURE.md) · [AI_IMPLEMENTATION_ROADMAP](AI_IMPLEMENTATION_ROADMAP.md)

## ۱. جایگاه در کاتالوگ

AI یک **Add-on** در کاتالوگ است (SUBSCRIPTION_MODEL ۱-۱)، نه ماژول تجاری و نه سطح جدا. دلیل: ارزش AI به ماژول‌های فعال بستگی دارد (AI بدون finance درباره‌ی مالی چیزی نمی‌داند) و هزینه‌ی آن متغیر است. این یک **استثنا بر S-1** است: `ai` فنی یک سرویس مشترک است ولی Entitlement پولی دارد (اصلاحیه‌ی AM-05 در [AI_ARCHITECTURE](AI_ARCHITECTURE.md) بخش ۱۳).

قاعده‌ی ترکیب: ابزار AI یک ماژول فقط وقتی فعال است که **هم** Add-on AI در سطح لازم **و هم** خود ماژول Entitled باشد (SUBSCRIPTION_MODEL ۳-۱ قاعده‌ی ۴: «کلید Feature فقط اگر ماژولش Entitled باشد»).

## ۲. سطوح پیشنهادی

| | **AI Basic** | **AI Professional** | **AI Enterprise** |
|---|---|---|---|
| سطوح AI | L1 (Search & knowledge) | L1 + L2 (Analytics) + L3 (Copilot) | L1 تا L4؛ L5 و Voice وقتی عرضه شوند |
| Entitlement | `ai`، `ai:search` | + `ai:analytics`، `ai:copilot`، `ai:documents` | + `ai:agent`، `ai:automation`، `ai:voice`، `ai:byok`، `ai:private-deployment` (هر کدام قراردادی) |
| قابلیت‌ها | Ask PAX فقط‌خواندنی، NL Search، راهنمای محصول، تحلیل فایل محدود | + گزارش، تحلیل و مقایسه، خلاصه‌ی کارتابل، پیش‌نویس (R1)، تحلیل سند | + اقدام کنترل‌شده (R2، R3 با سیاست)، اتوماسیون پیشنهادی، BYOK، استقرار خصوصی، انتخاب منطقه و ارائه‌دهنده، نگهداری سفارشی |
| Credit ماهانه‌ی شامل | `[C1]` | `[C2]` | توافقی یا BYOK |
| سقف کاربر دارای AI | `[AU1]` یا همه‌ی کاربران `full` | `[AU2]` | توافقی |
| کاربر `light` | فقط L1 | L1 + پیش‌نویس گزارش روزانه | توافقی |
| قیمت | `[تصمیم مالک]` | `[تصمیم مالک]` | قرارداد |
| پیش‌نیاز سطح اشتراک | Starter به بالا | Business به بالا (پیشنهاد) | Enterprise |

**Trial:** Trial ۳۰ روزه‌ی Full Suite (ADR-012 بند ۹) شامل AI Basic با Credit کوچک `[CT]` پیشنهاد می‌شود تا هزینه‌ی Trial محدود بماند؛ **Demo** (`demo.`) با AI فقط روی داده‌ی ساختگی و سقف سخت روزانه.

## ۳. اندازه‌گیری مصرف (Metering)

| مفهوم | تعریف |
|---|---|
| **Credit** | واحد نرمال‌شده‌ی مصرف، مستقل از ارائه‌دهنده و مدل: `credits = provider_cost × model_multiplier / credit_unit` (هر دو ضریب در `plat_ai_models` نسخه‌دار) |
| منبع | `ai_usage_records` (توکن ورودی، خروجی، Cache، هزینه‌ی برآوردی، مدل) برای هر تماس |
| شمارنده | `plat_usage_counters` با کلید `ai_credits_monthly` (Control Plane؛ SUBSCRIPTION_MODEL ۴) |
| رزرو | پیش از هر تماس، برآورد حداکثر Credit رزرو (`quotas.reserve`)؛ پس از پاسخ، تسویه با مقدار واقعی |
| سخت یا نرم | **سخت** به‌طور پیش‌فرض: پایان Credit ← ۴۲۹ `ai-budget-exceeded` با پیام راه افزایش؛ Overage فقط با انتخاب صریح مدیر شرکت |
| هشدار | ۵۰٪، ۸۰٪، ۱۰۰٪ به مدیر شرکت (notification) و در Console |
| بازشماری | شبانه از `ai_usage_records` (مثل بازشماری فعلی محدودیت‌ها) |
| اصل SUBSCRIPTION_MODEL | پایان Credit هرگز داده‌ای را حذف یا قفل نمی‌کند؛ فقط AI متوقف می‌شود و برنامه بدون AI کامل کار می‌کند |

Limitهای تازه (کلیدهای رزروشده در PR-08): `ai_credits_monthly`، `ai_requests_daily`، `ai_budget_monthly` (سقف پولی Overage)، `ai_concurrency`، `ai_users`.

### ۳-۱. برآورد هزینه‌ی تقریبی یک تعامل (برای تصمیم‌گیری، نه قیمت)

فرض: یک پرسش با ابزار = ۳ تماس مدل، مجموع ۱۵K توکن ورودی (۱۰K آن Prompt سیستمی و ابزارهای Cache‌شده) و ۱٫۵K توکن خروجی. قیمت‌ها از جدول AI_PROVIDER_STRATEGY ۸ (Cache‌شده‌ی ۲۰۲۶-۱۱؛ باید پیش از قیمت‌گذاری دوباره بررسی شود).

| ردیف مدل (نمونه‌ی Anthropic) | بدون Cache | با Cache (تقریبی) |
|---|---|---|
| کوچک (Haiku 5.5) | ≈ ۰٫۰۰۲ دلار | کمتر از ۰٫۰۰۲ دلار |
| میانی (Sonnet 5.5) | ≈ ۰٫۰۴۵ دلار | ≈ ۰٫۰۲۶ دلار |
| بزرگ (Opus 5.5) | ≈ ۰٫۰۹ دلار | ≈ ۰٫۰۵ دلار |

برداشت: با Router (بیشتر درخواست‌ها روی ردیف کوچک یا میانی) و Caching، هزینه‌ی ماهانه‌ی یک کاربر فعال با `[N]` تعامل در روز در حد چند دلار است؛ این عدد باید با Eval واقعی (AI_PROVIDER_STRATEGY ۴) جایگزین شود. هزینه‌ی تحلیل سند طولانی و گزارش ماهانه چند برابر یک پرسش است و باید Credit بیشتری بگیرد.

## ۴. بودجه‌ها

| سطح | چه کسی تعیین می‌کند | کنترل |
|---|---|---|
| پلتفرم (کل هزینه‌ی AI ماهانه‌ی PAX) | مالک پلتفرم | هشدار و Kill Switch در Console |
| Tenant | Plan + Add-on + Override مالک | سقف سخت Credit و سقف پولی Overage |
| ماژول یا واحد سازمانی | مدیر شرکت (تقسیم داخلی، اختیاری) | `ai_tenant_policies` |
| کاربر | مدیر شرکت؛ پیش‌فرض `[X]` Credit در روز | Rate Limit و سقف |
| تعامل | سیستم | سقف گام، توکن و زمان (C-18) |

## ۵. BYOK

| موضوع | پیشنهاد |
|---|---|
| در دسترس | فقط Enterprise (`ai:byok`)، پس از KMS (AI_PROVIDER_STRATEGY ۶) |
| قیمت | هزینه‌ی پلتفرم ثابت `[تصمیم مالک]` به‌جای Credit (مشتری توکن را مستقیم به ارائه‌دهنده می‌پردازد) |
| متر | همچنان ثبت مصرف برای Rate Limit، گزارش و پشتیبانی؛ بدون صورتحساب توکن |
| مسئولیت | قرارداد و DPA مشتری با ارائه‌دهنده؛ PAX همه‌ی کنترل‌ها را حفظ می‌کند |
| ارائه‌دهندگان | فقط آن‌هایی که Adapter ارزیابی‌شده دارند |

## ۶. استقرار خصوصی (Private AI Deployment)

| گزینه | شرح | پیش‌نیاز |
|---|---|---|
| P-A | مدل ارائه‌دهنده در حساب ابری مشتری (Endpoint اختصاصی) | قرارداد Enterprise؛ افزودن Endpoint به Allowlist |
| P-B | مدل خودمیزبان اختصاصی مشتری | زیرساخت پس از ADR-007؛ احتمالاً همراه `platform:dedicated-db` |
| P-C | استقرار کامل اختصاصی PAX + AI (Tenant Registry با محل داده‌ی جدا؛ ADR-011) | قرارداد سفارشی |

قیمت همه قراردادی (`Custom Plan`).

## ۷. یکپارچگی با SUBSCRIPTION_MODEL

| بند SUBSCRIPTION_MODEL | اثر AI |
|---|---|
| ۰ (S-1) | استثنا برای `ai` (Entitlement پولی) — اصلاحیه |
| ۱-۱ | Add-onهای AI Basic / Professional / Enterprise و Add-on «Credit اضافه» |
| ۱-۴ | Limitهای AI در جدول سطوح |
| ۱-۵ | نسخه‌داری ضرایب Credit و Add-onها؛ Grandfathering |
| ۲-۲ | `read_only` و `export_only` ← فقط ابزارهای R0 (یا AI خاموش در `export_only`)؛ `suspended` ← AI خاموش |
| ۳-۱ | کلیدهای `ai:*` در Snapshot؛ ابزار ماژول فقط با Entitlement همان ماژول |
| ۴ | `ai_credits_monthly` با رزرو اتمی؛ هشدار ۸۰٪ و ۱۰۰٪ |
| ۷ | صورتحساب دستی در شروع: Overage در فاکتور ماهانه |
| ۸ | Console: فعال‌سازی، سقف‌ها، مدل‌ها، Analytics مصرف و حاشیه‌ی سود |

## ۸. تصمیم‌های مالک

| # | تصمیم | پیشنهاد |
|---|---|---|
| CD-1 | AI به‌صورت Add-on (نه داخل قیمت سطح) | بله |
| CD-2 | نام و ترکیب سه سطح | طبق بخش ۲ |
| CD-3 | مدل Credit با سقف سخت پیش‌فرض | بله |
| CD-4 | Credit شامل هر سطح و قیمت Credit اضافه | Phase 8 پس از Eval و داده‌ی هزینه |
| CD-5 | AI در Trial و Demo | AI Basic با Credit کوچک |
| CD-6 | ارز و فهرست قیمت | همان قاعده‌ی ADR-012 بند ۹ (فهرست جدا برای هر ارز) |
| CD-7 | BYOK و استقرار خصوصی | فقط Enterprise، قراردادی |
| CD-8 | حاشیه‌ی سود هدف روی هزینه‌ی ارائه‌دهنده | تصمیم مالک |
