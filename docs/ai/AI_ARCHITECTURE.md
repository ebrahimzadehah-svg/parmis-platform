# PAX Intelligence — معماری هدف هوش مصنوعی (AI Architecture)

- **وضعیت:** تأییدشده توسط مالک در سطح اصول (ADR-019، ۱۴۰۵/۰۹/۰۶)، مشروط به ADR-020 (حافظه)، ADR-021 (سیاست اقدام) و ADR-022 (زیرساخت). متن ثبت‌شده در DECISION_LOG؛ بخش ۱۲ سابقه‌ی پیشنهاد است. **کلاس‌های ریسک بخش ۶ با هشت دسته‌ی قابل تنظیم [AI_ACTION_POLICY](AI_ACTION_POLICY.md) جایگزین شدند**؛ حافظه: [AI_MEMORY_ARCHITECTURE](AI_MEMORY_ARCHITECTURE.md).
- **تاریخ:** ۱۴۰۵/۰۹/۰۶
- **مبنا:** [AI_READINESS_ASSESSMENT](AI_READINESS_ASSESSMENT.md)؛ ADR-007، ADR-009 تا ADR-012؛ [ARCHITECTURE_BLUEPRINT](../phase1/ARCHITECTURE_BLUEPRINT.md)، [CONVENTIONS](../phase1/CONVENTIONS.md)، [API_STRATEGY](../phase1/API_STRATEGY.md) بخش ۴، [PERMISSION_MODEL](../phase1/PERMISSION_MODEL.md) بخش ۳ تا ۵، [WORKFLOW_ENGINE](../phase1/WORKFLOW_ENGINE.md)، [SUBSCRIPTION_MODEL](../phase1/SUBSCRIPTION_MODEL.md) بخش ۳ و ۴، [SECURITY_ARCHITECTURE](../phase1/SECURITY_ARCHITECTURE.md)
- **این سند تکرار نمی‌کند:** قرارداد ابزار ([AI_TOOL_REGISTRY](AI_TOOL_REGISTRY.md))، تهدیدها ([AI_SECURITY_MODEL](AI_SECURITY_MODEL.md))، مجوزها ([AI_PERMISSION_MATRIX](AI_PERMISSION_MATRIX.md))، داده ([AI_DATA_GOVERNANCE](AI_DATA_GOVERNANCE.md))، ارائه‌دهنده ([AI_PROVIDER_STRATEGY](AI_PROVIDER_STRATEGY.md))، تجاری ([AI_COMMERCIAL_MODEL](AI_COMMERCIAL_MODEL.md))، زمان‌بندی ([AI_IMPLEMENTATION_ROADMAP](AI_IMPLEMENTATION_ROADMAP.md))

## ۱. اصول غیرقابل مذاکره

| # | اصل | پیامد در طراحی |
|---|---|---|
| AI-1 | **AI منطق کسب‌وکار را جایگزین یا دور نمی‌زند.** هر عدد مالی، قراردادی، کنترل پروژه، حقوق یا HSE فقط از Calculation Engine (`packages/domain`) یا سرویس دامنه‌ی ماژول مالک می‌آید | مدل فقط **ابزار** صدا می‌زند و نتیجه را بیان می‌کند؛ اعتبارسنج «عدد بدون منبع» (AI_SECURITY_MODEL، کنترل C-09) |
| AI-2 | **AI هیچ‌وقت مستقیم در پایگاه داده نمی‌نویسد** و `ScopedDb` دریافت نمی‌کند | ماژول `ai` فقط جدول‌های `ai_` خودش را دارد؛ تغییر داده‌ی کسب‌وکار فقط از رابط عمومی ماژول مالک |
| AI-3 | **AI هرگز بیش از کاربر درخواست‌کننده دسترسی ندارد**؛ هویت سیستمی ندارد | تعامل AI با **Principal همان کاربر** و `channel = 'ai'` اجرا می‌شود؛ دسترسی مؤثر = اشتراک (Intersection) همه‌ی قیدها (AI_PERMISSION_MATRIX بخش ۲) |
| AI-4 | **Backend هر مجوز را مستقل از مدل می‌سنجد** | پیشنهاد مدل فقط «درخواست» است؛ همان ده کنترل PERMISSION_MODEL ۳ برای **هر** فراخوانی ابزار، در سرور |
| AI-5 | **AI جای انسان دارای اختیار تأیید تصمیم نمی‌گیرد** | اقدام‌های `approve`/`reject`/`post`/`finalize`/پرداخت در فهرست **ممنوع برای AI** (بخش ۶-۲) |
| AI-6 | **جداسازی Tenant به همه‌ی داده‌های AI می‌رسد**: گفتگو، نمایه، Embedding، Cache، فایل، گزارش، حافظه، لاگ | همه‌ی جدول‌های `ai_` جدول Tenant با قواعد CONVENTIONS ۲؛ کلید Cache `t:<tenant_id>:ai:` |
| AI-7 | **محتوای بازیابی‌شده داده است، نه دستور** | جداسازی ساختاری محتوای غیرقابل اعتماد در Prompt؛ ابزار نوشتنی هرگز به‌دلیل متن سند فعال نمی‌شود |
| AI-8 | **بدون اطلاعات کافی، ساختن ممنوع** | پاسخ «اطلاعات کافی نیست» + منابع موجود؛ ارجاع منبع برای هر ادعای سند |
| AI-9 | **مستقل از ارائه‌دهنده** | رابط `AiProvider` با Adapterها؛ هیچ ماژولی SDK ارائه‌دهنده را مستقیم وارد نمی‌کند |
| AI-10 | **قابل خاموش شدن** در سطح پلتفرم، Tenant، ماژول، کلاس داده و کاربر | Kill Switch سراسری + سیاست Tenant + Entitlement + مجوز |

## ۲. جایگاه در لایه‌ها و مرز ماژول

`ai` یک **سرویس مشترک تازه در لایه‌ی L7** است (کنار `workflow`، `search`، `reporting`)، با پیشوند جدول `ai_`. از نظر تجاری Entitlement پولی دارد (استثنا بر S-1؛ اصلاحیه‌ی بخش ۱۳).

```
          ┌──────────── apps/web (پوسته) ─────────────┐
          │ Global Search · Command Palette · Ask PAX │
          │ AI Side Panel · Action Preview · Confirm  │
          └──────────────────┬────────────────────────┘
                             │ /api/v1/ai/*  (SSE برای جریان پاسخ)
┌────────────────────────────▼─────────────────────────────────────────┐
│ خط لوله‌ی NestJS (API_STRATEGY ۴): Authn → CSRF → Tenant → Status →    │
│ EntitlementGuard(ai, ai:<level>) → PermissionGuard(ai.*) → RateLimit  │
├──────────────────────────────────────────────────────────────────────┤
│ ماژول ai (L7)                                                         │
│  ┌ AI Gateway ┐  ┌ Orchestrator ┐  ┌ Context Builder ┐                │
│  ┌ Tool Registry (از Manifest ماژول‌ها) ┐  ┌ Policy Engine (AI) ┐       │
│  ┌ Retrieval Layer (SearchIndex / بعداً VectorIndex) ┐                  │
│  ┌ Action Execution Engine ┐  ┌ AI Audit ┐  ┌ Usage & Cost Meter ┐     │
│  ┌ Provider Abstraction (AiProvider) ┐ ── سرویس HTTP خروجی با Allowlist │
└───────┬──────────────────────┬─────────────────────────┬─────────────┘
        │ public-api.ts         │ workflow.startRequest    │ audit.record / sys_outbox
┌───────▼────────┐   ┌──────────▼─────────┐   ┌────────────▼───────────┐
│ ماژول‌های تجاری │   │ workflow + authority│   │ audit (پایگاه داده‌ی جدا) │
│ و company-core  │   │                     │   │                         │
└────────────────┘   └─────────────────────┘   └─────────────────────────┘
        ▲ Calculation Engines در packages/domain (تنها منبع عدد)
```

**قواعد مرز (همان BLUEPRINT ۱):** `ai` فقط `public-api.ts` و `events` ماژول‌ها را وارد می‌کند؛ هیچ ماژولی `ai` را وارد نمی‌کند جز از طریق رابط عمومی `ai` (مثلاً `AiPublicApi.isEnabledFor(ctx, module)` برای نمایش دکمه). ابزارها **در ماژول مالک تعریف و پیاده‌سازی** می‌شوند و `ai` فقط فهرست و فراخوانی‌شان می‌کند (Tool Registry = کاتالوگ، نه مالک منطق).

## ۳. اجزا

| جزء | مسئولیت | مالک داده | یادداشت |
|---|---|---|---|
| **AI Gateway** | Endpointهای `/api/v1/ai/*`، اعتبارسنجی Zod، SSE، `202` برای کار طولانی، Rate Limit و سقف هم‌زمانی AI | — | همان خط لوله‌ی API_STRATEGY ۴؛ Endpointها در بخش ۸ |
| **Orchestrator** | حلقه‌ی محدود مدل ↔ ابزار (حداکثر گام، حداکثر توکن، Timeout کل)؛ مدیریت حالت تعامل؛ تشخیص نیاز به Proposal | `ai_interactions`، `ai_messages` | حلقه در سرور ما اجرا می‌شود (نه Agent میزبانی‌شده‌ی ارائه‌دهنده)، چون مجوز باید در هر گام در سرور ما سنجیده شود |
| **Provider Abstraction** | رابط `AiProvider` (chat، tool calling، structured output، embeddings، streaming)؛ Router انتخاب مدل؛ Fallback | `ai_model_catalog` (سطح پلتفرم، `plat_ai_models`) | [AI_PROVIDER_STRATEGY](AI_PROVIDER_STRATEGY.md) |
| **Tool Registry** | جمع‌آوری ابزارها از Manifest در شروع برنامه؛ نسخه؛ فیلتر ابزارهای قابل ارائه به مدل برای **این** کاربر و **این** زمینه | کد (Manifest) + `plat_ai_tools` (همگام‌سازی، مثل `plat_permissions`) | [AI_TOOL_REGISTRY](AI_TOOL_REGISTRY.md) |
| **Context Builder** | ساخت زمینه‌ی حداقلی: Tenant، Company، Legal Entity، Org Unit، پروژه‌ی فعال، ماژول فعال، رکورد باز، زبان؛ **بدون** داده‌ی رکوردها مگر از ابزار | — | Data Minimization؛ زمینه از نشست و مسیر رابط، هرگز از متن کاربر |
| **Policy Engine (AI)** | سیاست AI Tenant (روشن/خاموش، ماژول‌ها، کلاس داده‌های مجاز برای ارسال، ارائه‌دهنده و محل پردازش مجاز، نگهداری)، بودجه، Egress Filter | `ai_tenant_policies`، `ai_module_policies` | [AI_DATA_GOVERNANCE](AI_DATA_GOVERNANCE.md) بخش ۳ |
| **Retrieval Layer** | رابط `SearchIndex` (واژگانی، L1) و بعداً `VectorIndex`؛ هر نتیجه با `sourceRef`، `tenant_id`، ستون‌های Scope و `data_class` | `srch_index_entries` (مالک `search`)؛ `ai_embeddings` (بعداً) | فیلتر Scope **پیش از** رتبه‌بندی، در همان پرس‌وجو (نه پس‌پالایش) |
| **Action Execution Engine** | تبدیل پیشنهاد مدل به `ActionProposal`، پیش‌نمایش، تأیید صریح، اجرای Idempotent از طریق سرویس ماژول، اتصال به Workflow | `ai_action_proposals` | بخش ۶ |
| **AI Audit** | ثبت هر تعامل، فراخوانی ابزار، تصمیم Validation، تأیید و اجرا در `aud_events` (با `channel = 'ai'`) + جزئیات فنی در `ai_tool_invocations` | `ai_tool_invocations` | بخش ۷ |
| **Usage & Cost Meter** | توکن ورودی و خروجی، Cache، هزینه‌ی برآوردی به ارز پایه، اعتبار (Credit)؛ رزرو بودجه پیش از تماس | `ai_usage_records`؛ شمارنده‌ها در `plat_usage_counters` | [AI_COMMERCIAL_MODEL](AI_COMMERCIAL_MODEL.md) |
| **AI Entitlements** | کلیدهای `ai`، `ai:<feature>` و Limitها در همان Snapshot Entitlement | `platform` | SUBSCRIPTION_MODEL ۳ |

## ۴. چرخه‌ی عمر درخواست

### ۴-۱. پرسش فقط‌خواندنی (L1/L2)

```mermaid
sequenceDiagram
  autonumber
  participant U as کاربر (apps/web)
  participant G as AI Gateway
  participant P as Policy Engine
  participant O as Orchestrator
  participant M as AiProvider (مدل)
  participant R as Tool Registry
  participant X as ماژول مالک (public-api)
  participant A as Audit / Usage
  U->>G: POST /api/v1/ai/interactions (SSE) + زمینه‌ی رابط
  G->>G: Guardهای API_STRATEGY ۴ (Tenant از نشست، ai Entitlement، ai.assistant.use)
  G->>P: سیاست Tenant، بودجه، Kill Switch، سقف هم‌زمانی
  P-->>G: مجاز + سقف توکن و مدل‌های مجاز
  G->>O: شروع تعامل (ctx: principal کاربر، channel=ai)
  O->>R: ابزارهای قابل ارائه برای این ctx (authz.check + Entitlement ماژول + ریسک)
  O->>M: Prompt سیستمی ثابت + زمینه‌ی حداقلی + پرسش + تعریف ابزارهای مجاز
  M-->>O: tool_use(toolId, input)
  O->>R: اعتبارسنجی Zod ورودی + کنترل‌های ۱ تا ۱۰ برای همین فراخوانی
  R->>X: فراخوانی رابط عمومی با همان ctx (Scope و Mask در Data Access)
  X-->>R: DTO (فیلدهای حساس Mask‌شده)
  R->>P: Egress Filter (کلاس داده × ارائه‌دهنده) + برچسب «داده‌ی غیرقابل اعتماد»
  O->>M: tool_result
  M-->>O: پاسخ نهایی با ارجاع منبع
  O->>O: اعتبارسنج خروجی (عدد بی‌منبع، ارجاع معتبر، HTML ممنوع)
  O-->>U: جریان SSE (متن + منابع + اقدام‌های پیشنهادی)
  O->>A: aud_events (ai.interaction.*، ai.tool.invoked) + ai_usage_records
```

### ۴-۲. اقدام نوشتنی (Draft / Controlled write / High-risk)

```mermaid
sequenceDiagram
  autonumber
  participant U as کاربر
  participant O as Orchestrator
  participant E as Action Execution Engine
  participant X as سرویس دامنه‌ی ماژول
  participant W as workflow
  participant A as Audit
  O->>E: پیشنهاد مدل: toolId + input
  E->>E: Zod + authz.check + قواعد کسب‌وکار (dry-run سرویس ماژول) + ریسک
  E-->>U: ActionProposal (id، hash ورودی، پیش‌نمایش Diff، اثر، مسیر گردش کار از previewRoute)
  Note over U: تأیید صریح در رابط (دکمه، نه متن چت)؛ Step-up MFA برای High-risk
  U->>E: POST /ai/action-proposals/{id}/confirm (CSRF، If-Match: proposal version)
  E->>E: دوباره: Tenant، Entitlement، مجوز، وضعیت رکورد، تاریخ انقضای Proposal، Hash
  E->>X: فراخوانی سرویس با Idempotency-Key = proposal id (همان تراکنش UnitOfWork)
  X->>W: startRequest (اگر نوع سند گردش کار دارد) — AI هرگز act/approve
  X-->>E: نتیجه + شناسه‌ی رکوردهای تغییرکرده
  E->>A: aud_events در همان تراکنش (channel=ai، proposal، نتیجه)
  E-->>U: نتیجه + پیوند رکورد
```

**قواعد چرخه:**

1. تأیید کاربر فقط از Endpoint جدای `confirm` با CSRF و Hash ورودی پذیرفته می‌شود؛ «بله» در متن چت تأیید نیست (ضد Injection و ضد ابهام).
2. Proposal زمان‌دار است (پیشنهاد: ۱۵ دقیقه) و به نسخه‌ی رکورد (`version`/ETag) گره می‌خورد؛ تغییر رکورد در این فاصله ← Proposal باطل (۴۱۲).
3. اجرای دوباره با همان Proposal ← همان پاسخ ذخیره‌شده (`Idempotency-Replayed: true`)؛ جدول `sys_idempotency_keys` موجود (API_STRATEGY ۶-۲).
4. **Rollback:** اجرا در یک تراکنش با Outbox؛ شکست = هیچ اثر. پس از Commit، «برگشت» فقط با اقدام جبرانی خود ماژول (ابطال، سند معکوس، `withdraw` پیش از اولین تأیید) و همیشه به‌صورت Proposal تازه؛ AI هرگز حذف فیزیکی نمی‌کند (CONVENTIONS ۲ «حذف»).

### ۴-۳. کار طولانی (گزارش، تحلیل فایل، نمایه‌سازی)

`POST /api/v1/ai/jobs` ← `202` + `jobs/operations/{id}` (API_STRATEGY ۳-۶)؛ اجرا در Cron با بودجه‌ی زمانی؛ هر کار `tenant_id` و `requested_by` دارد و **با Principal همان کاربر** (نه هویت سیستمی) اجرا می‌شود؛ پیش از هر گام، کنترل‌های ۱ تا ۵ دوباره (عضویت یا مجوز ممکن است در این فاصله لغو شده باشد).

## ۵. ترتیب کنترل دسترسی برای AI

ده کنترل PERMISSION_MODEL ۳ **بدون تغییر** برای هر فراخوانی ابزار اجرا می‌شوند. AI فقط **دروازه‌های افزوده** دارد که دسترسی را محدودتر می‌کنند، هرگز گسترده‌تر:

| مرحله | کنترل | محل | رد |
|---|---|---|---|
| A0 | Kill Switch سراسری `ai.enabled` و Feature Flag | Gateway | ۴۰۳ `ai-disabled` |
| 1–2 | Tenant فعال، وضعیت اشتراک (`read_only` ← فقط ابزار Read-only) | Guardهای موجود | طبق PERMISSION_MODEL |
| A1 | Entitlement `ai` و سطح (`ai:analytics`، `ai:copilot`، `ai:agent`، …) | `EntitlementGuard` | ۴۰۳ `module-not-entitled` |
| A2 | سیاست AI Tenant: AI روشن، ماژول هدف مجاز، کاربر مستثنا نیست | Policy Engine | ۴۰۳ `ai-not-enabled-in-scope` |
| A3 | مجوز ویژگی AI (`ai.assistant.use`، `ai.copilot.draft`، `ai.agent.execute`) | `PermissionGuard` | ۴۰۳ `forbidden` |
| A4 | بودجه و Rate Limit AI (Tenant، کاربر، ماژول) | Usage Meter | ۴۲۹ `ai-budget-exceeded` |
| 3–4 | ماژول ابزار Entitled و در Scope فعال | Tool Registry | ابزار اصلاً به مدل ارائه نمی‌شود |
| 5–7، 7-ب | عضویت، مجوز ابزار (`requiredPermissions`)، Scope رکورد، Mask فیلد | همان `authz` و Data Access | ۴۰۴ / ۴۰۳ به Orchestrator (به مدل فقط «در دسترس نیست») |
| A5 | کلاس ریسک ابزار ≤ سقف ریسک مجاز کاربر و Tenant | Action Engine | ابزار ارائه نمی‌شود |
| 8–9 | وضعیت رکورد؛ Approval Authority (فقط خواندن برای خلاصه؛ AI هرگز اقدام نمی‌کند) | سرویس دامنه / workflow | ۴۰۹ / — |
| 10 | سیاست امنیتی (Step-up MFA برای High-risk، SoD) | Guard سیاست + سرویس دامنه | ۴۰۱ `step-up-required` / ۴۰۳ `sod-violation` |
| A6 | Egress Filter: کلاس داده‌ی نتیجه × ارائه‌دهنده و محل پردازش مجاز | Policy Engine | فیلد حذف یا تجمیع؛ ابزار رد |

نکته‌ی مهم: **SoD برای AI از دید کاربر سنجیده می‌شود.** اگر کاربر درخواستی را با AI ساخته، همان کاربر «سازنده» است و نمی‌تواند تأییدکننده‌ی آن باشد (SOD قاعده‌ی موجود).

## ۶. اجرای اقدام و کلاس‌های ریسک

### ۶-۱. کلاس‌ها

| کلاس | تعریف | الزامات |
|---|---|---|
| **R0 Read-only** | فقط خواندن از رابط عمومی | مجوز `view` ماژول + Scope + Mask؛ Audit فراخوانی؛ بدون تأیید |
| **R1 Draft** | ساخت یا ویرایش **پیش‌نویس** که اثر بیرونی، مالی یا گردش کار ندارد (`status = draft`) | Proposal + پیش‌نمایش + تأیید یک‌کلیکی؛ مجوز `create`/`edit`؛ Idempotency؛ Audit |
| **R2 Controlled write** | ارسال به گردش کار (`submit`)، تغییر غیرمالی رکورد ثبت‌شده‌ی قابل برگشت، ساخت رکورد غیرپیش‌نویس کم‌اثر | همه‌ی R1 + اعتبارسنجی کامل قواعد کسب‌وکار در Dry-run + نمایش مسیر گردش کار (`previewRoute`) + تأیید صریح با خلاصه‌ی اثر |
| **R3 High-risk** | هر عمل با اثر مالی، قراردادی، حقوقی، پرسنلی یا ایمنی که هنوز **اجازه‌ی AI** دارد (مثلاً ارسال صورت‌وضعیت به گردش کار، ساخت درخواست پرداخت پیش‌نویس با مبلغ) | همه‌ی R2 + Step-up MFA + مجوز `ai.agent.execute-high-risk` + سیاست صریح Tenant + محدودیت مبلغ AI جدا از Authority + اعلان به مدیر + فقط در سطح L4 |

### ۶-۲. فهرست ممنوع برای AI (پیشنهاد افزوده بر چهار کلاس مالک)

این اقدام‌ها **هیچ ابزار AI ندارند**، با هر سطح اشتراک و هر مجوز کاربر؛ AI فقط کاربر را به صفحه‌ی همان اقدام می‌برد و «خلاصه‌ی تصمیم» می‌سازد:

`approve`، `reject`، `return`، `override`، `reassign` در `workflow`؛ `post`، `reverse`، `close-period`، `reconcile` در `finance`؛ ثبت، تأیید یا اجرای پرداخت؛ تغییر اطلاعات بانکی (SOD-05)؛ `finalize` حقوق؛ تغییر نقش، مجوز، Approval Authority، جانشینی، سیاست امنیتی و سیاست AI؛ حذف فیزیکی؛ Export گروهی داده‌ی Restricted؛ ارسال پیام بیرونی (ایمیل، Webhook) به نام کاربر.

دلیل: Master Prompt ۱۴ و اصل AI-5؛ این‌ها همان اقدام‌های «حساس» PERMISSION_MODEL P-6 هستند. تغییر این فهرست = ADR تازه.

### ۶-۳. اتصال به Workflow و Approval Authority

- AI فقط از راه سرویس ماژول مالک (`submit`) درخواست می‌سازد؛ ماژول در همان تراکنش `workflow.startRequest` را صدا می‌زند (WORKFLOW_ENGINE ۴-۳). ستون پیشنهادی `origin_channel = 'ai'` روی `wf_requests` و رویداد `workflow.request.submitted`.
- AI **هرگز Participant، Assignee، جانشین یا Resolver** گردش کار نیست؛ Resolverها فقط کاربر واقعی برمی‌گردانند (قاعده‌ی پیشنهادی برای WORKFLOW_ENGINE ۲-۳).
- `checkAuthority` و `previewRoute` فقط برای **نمایش** در پیش‌نمایش خوانده می‌شوند («این درخواست به مدیر مالی می‌رود؛ سقف شما کافی نیست»).
- خلاصه‌ی تصمیم برای تأییدکننده (L2) برچسب «تولید AI — تصمیم با شماست» دارد و دکمه‌ی تأیید همان دکمه‌ی عادی کارتابل است، بیرون از پنل AI.

## ۷. Audit هوش مصنوعی

هر فراخوانی ابزار و هر اقدام یک رکورد `aud_events` با `channel = 'ai'` و `ai_interaction_id` (ستون‌های PR-06) دارد، **در همان تراکنش** تغییر کسب‌وکار (API_STRATEGY ۴ «Audit»). جزئیات فنی در `ai_tool_invocations`:

| فیلد خواسته‌شده‌ی مالک | محل |
|---|---|
| user، tenant، company/legal entity، module، project، timestamp | `aud_events` (`actor_id`، `tenant_id`، `object_module`، `project_id`، `occurred_at`) + `ai_tool_invocations.legal_entity_id` |
| requested action (خلاصه‌ی نیت، نه متن کامل) | `ai_tool_invocations.intent_summary` (حداکثر ۲۰۰ نویسه، بدون داده‌ی Restricted) |
| selected tool + نسخه | `tool_id`، `tool_version` |
| provider / model | `provider`، `model_id`، `inference_region` |
| validation result | `validation_outcome` (`passed` / `rejected:<code>`) |
| approval status | `ai_action_proposals.status` (`proposed`، `confirmed`، `expired`، `cancelled`، `executed`، `failed`) + `workflow_request_id` |
| execution result، modified records | `execution_outcome`، `affected_refs JSON` (`module/type/id`) |
| error | `error_type` (نوع RFC 9457، بدون Stack) |
| usage and cost | `ai_usage_records` (توکن‌ها، هزینه‌ی برآوردی، Credit) |

**آنچه ثبت نمی‌شود:** متن کامل Prompt و پاسخ در Audit و لاگ؛ مقدار فیلد Restricted؛ کلید API. متن گفتگو فقط در `ai_messages` (رمزنگاری فیلد، نگهداری محدود؛ AI_DATA_GOVERNANCE بخش ۵).

## ۸. API (پیشنهاد، طبق API_STRATEGY)

| Endpoint | کار | مجوز |
|---|---|---|
| `POST /api/v1/ai/interactions` | شروع یا ادامه‌ی تعامل؛ پاسخ `text/event-stream` | `ai.assistant.use` |
| `GET /api/v1/ai/interactions` ، `/{id}` | تاریخچه‌ی خود کاربر | `ai.assistant.use` (فقط `own`) |
| `DELETE /api/v1/ai/interactions/{id}` | حذف گفتگوی خود (حذف نرم + پاک‌سازی Cron) | `ai.assistant.use` |
| `POST /api/v1/ai/action-proposals/{id}/confirm` ، `/cancel` | تأیید یا لغو صریح | مجوز ابزار + `ai.copilot.draft` / `ai.agent.execute` |
| `POST /api/v1/ai/jobs` | گزارش، تحلیل فایل (`202`) | `ai.report.generate` / `ai.document.analyze` |
| `GET /api/v1/ai/capabilities` | ابزارها و سطوح در دسترس این کاربر (برای رابط؛ کنترل امنیتی نیست) | نشست |
| `GET/PUT /api/v1/ai/policies` | سیاست AI شرکت | `ai.policy.manage` |
| `GET /api/v1/ai/usage` | مصرف و بودجه | `ai.usage.view` |
| `PUT /api/v1/ai/credentials` | BYOK (فقط نوشتن؛ هرگز بازگرداندن کلید) | `ai.credential.manage` + Step-up |
| Console: `/api/v1/platform/ai/...` روی `admin.` | فعال‌سازی، مدل، سقف، Analytics تجمیعی | نقش‌های پلتفرم (AI_PERMISSION_MATRIX بخش ۶) |

- Rate Limit پایه‌ی پیشنهادی: ۲۰ تعامل در دقیقه برای کاربر، سقف هم‌زمانی ۲ برای کاربر و `[N]` برای Tenant (پس از V-03 تنظیم).
- SSE: رویدادهای `delta`، `tool_status` (فقط نام کاربرپسند ابزار، بدون ورودی)، `sources`، `proposal`، `usage`، `done`، `error` و Heartbeat هر ۱۵ ثانیه؛ قطع اتصال = لغو تعامل در سرور (بدون هزینه‌ی بیشتر).

## ۹. مدل داده (پیش‌نویس؛ تجمیع نهایی در DATA_MODEL)

همه جدول Tenant: `tenant_id` اول، کلید `(tenant_id, id)`، UUIDv7، FK ترکیبی (CONVENTIONS ۲).

| جدول | ستون‌های کلیدی | نگهداری |
|---|---|---|
| `ai_interactions` | `user_id`، `channel_surface` (`ask`، `panel`، `palette`)، `context JSON` (ماژول، پروژه، رکورد)، `status`، `started_at`، `ended_at`، `model_route`، `deleted_at` | طبق سیاست Tenant (پیش‌فرض ۳۰ روز) |
| `ai_messages` | `interaction_id`، `seq`، `role`، ENC(`content`)، `sources JSON`، `contains_data_classes JSON` | همان |
| `ai_tool_invocations` | فیلدهای بخش ۷ | مدت Audit امنیتی (۲ سال) |
| `ai_action_proposals` | `interaction_id`، `tool_id`، `tool_version`، `input_hash`، `input JSON` (Mask)، `preview JSON`، `risk_class`، `target_ref`، `target_version`، `status`، `expires_at`، `confirmed_by/at`، `executed_at`، `result_ref`، `workflow_request_id` | مدت Audit کسب‌وکار برای اجراشده‌ها؛ ۹۰ روز برای بقیه |
| `ai_usage_records` | `interaction_id`، `user_id`، `module`، `provider`، `model_id`، `input_tokens`، `output_tokens`، `cache_read_tokens`، `cost_estimate DECIMAL(24,6)`، `currency`، `credits`، `billing_mode` (`platform`/`byok`) | ۲۴ ماه (Analytics و صورتحساب) |
| `ai_tenant_policies`، `ai_module_policies`، `ai_user_overrides` | روشن/خاموش، کلاس داده‌های مجاز Egress، ارائه‌دهنده و منطقه‌ی مجاز، نگهداری، سقف ریسک، بودجه | تا پایان Tenant |
| `ai_provider_credentials` (BYOK) | `provider`، ENC(`secret`) با AAD، `key_fingerprint`، `status`، `last_used_at` | تا لغو |
| `ai_embeddings` (بعداً، پس از ADR-007) | `source_module/type/id`، `chunk_no`، `data_class`، ستون‌های Scope، `embedding`، `model_id` | تا حذف منبع (رویداد) |

سطح پلتفرم (`plat_`): `plat_ai_models` (کاتالوگ مدل، قیمت هر MTok، منطقه، وضعیت ارزیابی)، `plat_ai_tools` (همگام با Manifest).

## ۱۰. رابط کاربری: سه مفهوم جدا

| | **Global Search** | **Command Palette** | **AI Assistant (Ask PAX)** |
|---|---|---|---|
| هدف | پیدا کردن **رکورد** (پروژه، سند، طرف حساب، فایل) | **رفتن** و **اجرای فرمان رابط** (Navigate، Create، تنظیمات) | **پرسیدن، تحلیل، پیش‌نویس و اقدام کنترل‌شده** به زبان طبیعی |
| موتور | `search` (واژگانی، قطعی، با Scope و Mask) | فهرست ثابت صفحه‌ها و فرمان‌ها + جست‌وجوی سبک | `ai` (مدل + ابزار) |
| خروجی | فهرست نتیجه با پیوند | پرش یا باز شدن دیالوگ | پاسخ با منبع، جدول، پیش‌نویس، Proposal |
| هزینه و تأخیر | ناچیز، < ۳۰۰ ms | ناچیز | پولی، ثانیه‌ها |
| نیاز به Entitlement AI | نه | نه | بله |
| قطعیت | قطعی | قطعی | احتمالی؛ همیشه با منبع و برچسب AI |

**اتصال‌ها:** در Palette (⌘K) آخرین گزینه «Ask PAX: <متن تایپ‌شده>» فقط اگر کاربر Entitlement و مجوز دارد؛ Global Search ممکن است «پرسش از PAX» را پیشنهاد کند ولی هرگز خودکار مدل را صدا نمی‌زند (هزینه و حریم خصوصی).

**مفاهیم رابط** (ساخت جدا، طراحی در اصلاحیه‌ی DESIGN.md):

| مفهوم | شرح کوتاه |
|---|---|
| Global AI command bar / Ask PAX | میانبر پیشنهادی `⌘J`؛ پرسش در زمینه‌ی فعلی (شرکت، ماژول، پروژه، رکورد) با نشان زمینه که کاربر می‌تواند بردارد |
| Contextual assistant / AI side panel | پنل کناری جمع‌شونده در inline-end (کنار Side Panel رکورد، نه روی آن)؛ RTL-aware |
| NL search | «صورت‌وضعیت‌های تأییدنشده‌ی پروژه‌ی A بالای ۱ میلیارد» ← تبدیل به فیلتر **قابل مشاهده و ویرایش** در جدول (Filter Builder موجود)، نه پاسخ متنی |
| Suggested actions | دکمه‌های پیشنهادی زیر پاسخ؛ هر کدام Proposal می‌سازند، نه اجرا |
| History | فهرست گفتگوهای خود کاربر با جست‌وجو و حذف |
| Action preview + Confirmation dialog | Diff فیلد به فیلد، مسیر گردش کار، کلاس ریسک، هشدار SoD؛ دکمه‌ی تأیید با برچسب اقدام واقعی («ارسال برای تأیید»)، نه «بله» |
| Source references | چیپ منبع روی هر ادعا (رکورد، صفحه‌ی PDF)؛ کلیک = باز کردن منبع با کنترل دسترسی عادی |
| Report generation / File analysis | کار پس‌زمینه با پیشرفت؛ خروجی در `documents` با `data_class` |
| Module / project / company context | چیپ‌های زمینه در بالای پنل؛ تغییر شرکت = گفتگوی تازه (نشست تازه) |

قاعده‌ی شفافیت: هر خروجی AI برچسب «تولیدشده با AI» دارد (AI_DATA_GOVERNANCE بخش ۹).

## ۱۱. اتصال به NestJS و سندهای موجود

| سند | نقطه‌ی اتصال | تغییر لازم |
|---|---|---|
| API_STRATEGY ۴ | همه‌ی Guardها بدون تغییر؛ AI Gateway یک ماژول NestJS عادی است با `@Endpoint({entitlement: 'ai', permission: 'ai.assistant.use'})` | Rate Limit و سقف هم‌زمانی AI (بخش ۸) |
| API_STRATEGY ۲-۳ | ابزار = متد `public-api.ts` یا Application Service ماژول با `RequestContext` | `actor.channel` (PR-01) |
| PERMISSION_MODEL ۳ | ده کنترل برای هر فراخوانی ابزار | دروازه‌های A0 تا A6 (بخش ۵) |
| PERMISSION_MODEL ۳، قاعده‌ی «هویت سیستمی» | کارهای AI هرگز با هویت سیستمی اجرا نمی‌شوند | قاعده‌ی صریح افزوده |
| WORKFLOW_ENGINE ۴-۳ و ۱۱ | `submit` از سرویس ماژول؛ `previewRoute`، `checkAuthority` برای نمایش | `origin_channel`؛ منع AI به‌عنوان Participant |
| SUBSCRIPTION_MODEL ۳-۱ و ۴ | کلیدهای `ai:*` در Snapshot؛ `quotas.reserve` برای Credit | استثنای S-1؛ Limitهای پیوسته (بخش ۱۳) |
| SECURITY_ARCHITECTURE ۷-۶ | تماس با ارائه‌دهنده فقط از سرویس HTTP واحد با Allowlist | Streaming (PR-10) |
| TENANCY_MODEL ۴ | ردیف‌های تازه: گفتگو، Embedding، Cache AI، فایل تحلیل، ارسال به ارائه‌دهنده | اصلاحیه |

## ۱۲. ADR-019 (متن پیشنهادی؛ تأییدشده در سطح اصول، متن نهایی در DECISION_LOG)

> ## ADR-019 — PAX Intelligence: هوش مصنوعی به‌عنوان سرویس مشترک `ai`، تابع همان کنترل‌های Backend
>
> - **وضعیت:** پیشنهادی (منتظر تأیید مالک)
> - **زمینه:** اصلاحیه‌ی مالک «PAX Intelligence — AI-Ready Architecture» (Ask. Analyze. Act.). محصول در Phase 2؛ Phase 3 شروع نشده؛ هیچ ماژول تجاری ساخته نشده؛ هاست اشتراکی بدون Worker دائمی و Vector DB (ADR-007).
> - **تصمیم:**
>   1. یک سرویس مشترک تازه `ai` (پیشوند `ai_`) در لایه‌ی L7 با اجزای AI Gateway، Orchestrator، Provider Abstraction، Tool Registry، Context Builder، Retrieval Layer، Action Execution Engine، AI Audit، Usage & Cost Meter و AI Entitlements.
>   2. AI با Principal همان کاربر (`channel = 'ai'`) اجرا می‌شود؛ دسترسی مؤثر AI = اشتراک مجوز کاربر، Tenant، Scopeها، Entitlement ماژول، مجوز رکورد، مجوز ویژگی AI، سیاست AI شرکت و سیاست تأیید؛ هیچ هویت سیستمی برای AI.
>   3. ابزارها در Manifest ماژول مالک اعلام و پیاده‌سازی می‌شوند و فقط رابط عمومی یا Application Service همان ماژول را صدا می‌زنند؛ هیچ دسترسی مستقیم به پایگاه داده؛ محاسبات فقط از Calculation Engineها.
>   4. چهار کلاس ریسک (Read-only، Draft، Controlled write، High-risk) با Proposal، پیش‌نمایش، تأیید صریح خارج از متن چت، اعتبارسنجی قواعد، Idempotency و Audit؛ به‌علاوه‌ی فهرست **ممنوع برای AI** (تأیید، ثبت قطعی، پرداخت، بانک، حقوق، مجوزها، حذف).
>   5. مستقل از ارائه‌دهنده، با کلیدها فقط در Backend؛ BYOK و استقرار خصوصی به‌عنوان گزینه‌ی Enterprise.
>   6. سطوح L1 تا L5 (و Voice) هر کدام با دروازه‌ی آمادگی ماژول، امنیت و زیرساخت؛ هیچ قابلیت AI ساخت ماژول‌های اصلی را عقب نمی‌اندازد.
>   7. در Phase 3 فقط قلاب‌های ساختاری (AI_READINESS_ASSESSMENT بخش ۴)؛ بدون Provider، Embedding، Vector Store یا هزینه.
> - **پیامدها:** اصلاحیه‌های بخش ۱۳ در سندهای Phase 1؛ هر تماس با ارائه‌دهنده‌ی پولی، حتی آزمایشی، تأیید جدای مالک می‌خواهد (Master Prompt ۳۱)؛ عرضه‌ی تجاری AI پس از بازبینی حقوقی و امنیتی Phase 10.
> - **جزئیات:** `docs/ai/` (۹ سند).

## ۱۳. اصلاحیه‌های پیشنهادی به سندهای موجود (پس از تأیید ADR-019)

| # | سند | بند | تغییر پیشنهادی | دلیل |
|---|---|---|---|---|
| AM-01 | ARCHITECTURE_BLUEPRINT | ۲ (نمودار) و ۳-۲ | افزودن `ai` به سرویس‌های مشترک؛ ردیف Data Ownership: «گفتگو، Proposal، مصرف AI ← `ai`» | ماژول تازه |
| AM-02 | CONVENTIONS | ۱ | شناسه‌ی `ai`، پیشوند `ai_` | قاعده‌ی پیشوند |
| AM-03 | CONVENTIONS | ۳ و ۵ | قالب شناسه‌ی ابزار `<module>.<resource>.<verb>@<major>`؛ `RequestContext.actor.channel` | یکسانی نام‌ها |
| AM-04 | PERMISSION_MODEL | ۳ و بخش تازه | دروازه‌های AI (A0 تا A6)؛ «AI هرگز هویت سیستمی ندارد»؛ مجوزهای `ai.*`؛ پیش‌فرض Template: هیچ مجوز AI جز `company-admin` ← `ai.policy.manage` | AI-3 |
| AM-05 | SUBSCRIPTION_MODEL | ۰ (S-1)، ۱-۱، ۱-۴، ۴ | `ai` سرویس مشترک **با** Entitlement پولی (Add-on)؛ کلیدهای `ai:*`؛ Limitهای `ai_credits_monthly`، `ai_requests_daily`، `ai_budget_monthly`؛ مصرف پیوسته و بودجه | فروش AI |
| AM-06 | API_STRATEGY | ۸ و ۹ و ۱۳ | Endpointهای `/api/v1/ai/*`؛ SSE برای جریان پاسخ؛ Rate Limit و سقف هم‌زمانی AI | — |
| AM-07 | SECURITY_ARCHITECTURE | ۱-۳، ۲-۳، ۸-۵، ۱۳، ۱۴ | تهدیدهای AI (AI_SECURITY_MODEL)؛ ارائه‌دهندگان AI در فهرست پردازشگران فرعی؛ نگهداری داده‌ی AI؛ ماشه‌ی زیرساخت تازه؛ تست‌های AST | — |
| AM-08 | TENANCY_MODEL | ۴ | ردیف‌های گفتگو، Embedding، Cache AI، فایل تحلیل، Prompt Cache ارائه‌دهنده | AI-6 |
| AM-09 | WORKFLOW_ENGINE | ۲-۳، ۹، ۱۰ | `origin_channel`؛ منع AI به‌عنوان Participant/Resolver/جانشین | AI-5 |
| AM-10 | DATA_MODEL | ۵ و ۱۲ | جدول‌های `ai_`، ستون‌های `aud_events.channel` و `ai_interaction_id` | — |
| AM-11 | ROADMAP | ۱ و ۸ | نگاشت مراحل AI روی Phaseها (AI_IMPLEMENTATION_ROADMAP)؛ معیار زیرساخت AI در دروازه‌ی بخش ۸ | — |
| AM-12 | PHASE3_PLAN | بسته‌ها | افزودن PR-01 تا PR-15 به بسته‌های مربوط | آماده‌سازی ارزان |
| AM-13 | DESIGN.md | ۵ | Ask PAX، پنل AI، میانبر `⌘J`، تفاوت سه مفهوم (بخش ۱۰) | رابط |

Master Prompt دست نمی‌خورد؛ اصلاحیه‌ی مالک با ADR-019 ثبت می‌شود.
