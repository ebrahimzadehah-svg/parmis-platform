# PAX Intelligence — ماتریس مجوزهای هوش مصنوعی (AI Permission Matrix)

- **وضعیت:** تأییدشده توسط مالک در سطح اصول (ADR-019، ۱۴۰۵/۰۹/۰۶)؛ دسته‌های اقدام طبق [AI_ACTION_POLICY](AI_ACTION_POLICY.md). افزوده بر [PERMISSION_MODEL](../phase1/PERMISSION_MODEL.md) (هیچ قاعده‌ی آن تغییر نمی‌کند؛ AI فقط قید افزوده است)
- **تاریخ:** ۱۴۰۵/۰۹/۰۶
- **مبنا:** PERMISSION_MODEL بخش ۲ تا ۸؛ [CONVENTIONS](../phase1/CONVENTIONS.md) بخش ۳ و ۴؛ [SUBSCRIPTION_MODEL](../phase1/SUBSCRIPTION_MODEL.md) بخش ۳؛ [AI_ARCHITECTURE](AI_ARCHITECTURE.md) بخش ۵ و ۶؛ [AI_TOOL_REGISTRY](AI_TOOL_REGISTRY.md)
- **سندهای هم‌خانواده:** [AI_DATA_GOVERNANCE](AI_DATA_GOVERNANCE.md) · [AI_COMMERCIAL_MODEL](AI_COMMERCIAL_MODEL.md)

## ۱. کاتالوگ مجوزهای AI (Manifest ماژول `ai`)

قالب `<module>.<resource>.<action>` (CONVENTIONS ۳). همه در Scope‌های عادی (PERMISSION_MODEL ۴) انتساب می‌شوند؛ Scope مجوز AI دامنه‌ی **زمینه**ی مجاز را محدود می‌کند (مثلاً `ai.assistant.use` فقط در پروژه‌ی A ← پنل AI فقط داخل پروژه‌ی A فعال است).

| کلید | سطح | حساس (P-6) | معنا |
|---|---|---|---|
| `ai.search.use` | L1 | — | جست‌وجوی زبان طبیعی (تبدیل به فیلتر قابل مشاهده) |
| `ai.assistant.use` | L1 | — | Ask PAX و پنل کناری: پرسش و پاسخ فقط‌خواندنی با ابزارهای R0 |
| `ai.document.analyze` | L1 | — | تحلیل فایل‌هایی که کاربر اجازه‌ی خواندنشان را دارد |
| `ai.analytics.use` | L2 | — | تحلیل، مقایسه، روند، خلاصه‌ی کارتابل |
| `ai.report.generate` | L2 | — | تولید گزارش به‌صورت کار پس‌زمینه |
| `ai.copilot.draft` | L3 | — | ساخت Proposal‌های R1 (پیش‌نویس) |
| `ai.agent.execute` | L4 | ✓ | ساخت و تأیید Proposal‌های R2 |
| `ai.agent.execute-high-risk` | L4 | ✓ | ساخت و تأیید Proposal‌های R3 (با Step-up MFA) |
| `ai.automation.manage` | L5 | ✓ | تعریف قاعده‌ی خودکار (رویداد ← تحلیل ← پیشنهاد)؛ هرگز اجرای بدون تأیید |
| `ai.voice.use` | L5 | — | ورودی و خروجی صوتی |
| `ai.policy.manage` | مدیریت | ✓ | سیاست AI شرکت (روشن/خاموش، ماژول‌ها، کلاس داده، نگهداری، سقف ریسک، بودجه‌ی داخلی) |
| `ai.usage.view` | مدیریت | — | مصرف و هزینه‌ی شرکت، به تفکیک ماژول و کاربر |
| `ai.credential.manage` | مدیریت | ✓ | BYOK (فقط Enterprise؛ Step-up MFA) |
| `ai.interaction.audit` | مدیریت | ✓ | دیدن متادیتای تعامل‌های دیگران برای Audit (نه متن گفتگو)؛ متن فقط اگر سیاست Tenant صریحاً روشن کرده و کاربران مطلع شده‌اند (AI_DATA_GOVERNANCE ۵) |

گفتگوی خود کاربر همیشه Scope `own` است و مجوز جدا ندارد. هیچ مجوزی «AI بدون محدودیت» یا «AI در همه‌ی ماژول‌ها» نمی‌دهد: دسترسی به داده همیشه از مجوزهای ماژول می‌آید.

## ۲. محاسبه‌ی دسترسی مؤثر AI

```
EffectiveAI(user, tool, record) =
     EffectiveAccess(user)                   // PERMISSION_MODEL ۴-۲ (جفت‌های مجوز × Scope، منع فردی، Data Class)
   ∩ Tenant و Company/Legal Entity/Org Unit/Project در Scope همان جفت‌ها
   ∩ Entitlement(tenant): ماژول ابزار + سطح AI ابزار          // SUBSCRIPTION_MODEL ۳
   ∩ ModuleActivationScope (کنترل ۴)
   ∩ RecordConditions (وضعیت رکورد، own، partner-bound)
   ∩ AIFeaturePermission(user, tool.aiPermission, scope)
   ∩ TenantAIPolicy (ماژول مجاز، کاربر مستثنا نیست، سقف ریسک، کلاس داده‌ی Egress)
   ∩ ApprovalPolicy (فهرست ممنوع؛ R3 فقط با سیاست صریح؛ Authority فقط برای نمایش)
   ∩ PlatformAIControls (Kill Switch، مدل مجاز، Rate Limit، بودجه)
```

قواعد:

1. **اشتراک، نه اجتماع:** هر قید فقط می‌تواند کم کند. هیچ مجوز AI به داده‌ای که کاربر بدون AI نمی‌بیند راه نمی‌دهد.
2. **Deny by Default:** نبود هر جزء = رد. کاربری که فقط `ai.assistant.use` دارد ولی هیچ مجوز ماژولی ندارد، AI بی‌داده‌ای دارد که فقط راهنمای محصول را جواب می‌دهد.
3. **محاسبه در سرور در لحظه‌ی هر فراخوانی**؛ Snapshot دسترسی مؤثر (PERMISSION_MODEL ۱۰) و Snapshot Entitlement همان‌هایی‌اند که Endpointها استفاده می‌کنند.
4. **Delegation:** جانشین با AI فقط همان دسترسی جانشینی را دارد (همان Scope و نوع‌های درخواست)؛ اقدام‌های گردش کار در هر صورت ممنوع برای AI.
5. **Support Session کارکنان پلتفرم AI را باز نمی‌کند** (P-9؛ TH-AI-18).
6. **کاربر بیرونی** (`external-collaborator`، `subcontractor-portal`): پیش‌فرض بدون هیچ مجوز AI؛ اگر شرکت بدهد، فقط L1 و فقط داده‌ی `partner-bound` یا پروژه‌ی خودش.

## ۳. ماتریس سطح AI × کلاس ریسک

| سطح \ ریسک | R0 Read-only | R1 Draft | R2 Controlled write | R3 High-risk | ممنوع |
|---|---|---|---|---|---|
| L1 Search & knowledge | ✓ | — | — | — | ✗ |
| L2 Analytics | ✓ | — | — | — | ✗ |
| L3 Copilot | ✓ | ✓ (تأیید کاربر) | — | — | ✗ |
| L4 Controlled agent | ✓ | ✓ | ✓ (تأیید + پیش‌نمایش مسیر) | ✓ (تأیید + Step-up + سیاست Tenant) | ✗ |
| L5 Advanced automation | ✓ | ✓ (پیشنهاد خودکار، تأیید انسانی) | ✓ (پیشنهاد خودکار، تأیید انسانی) | فقط پیشنهاد؛ اجرا مثل L4 | ✗ |

در L5 «اتوماسیون» یعنی **آغاز خودکار تحلیل و ساخت Proposal** با رویداد یا زمان‌بندی؛ اجرای نوشتنی بدون تأیید انسان در هیچ سطحی وجود ندارد.

## ۴. ماتریس Role Template × سطح AI (پیش‌فرض پیشنهادی)

**پیش‌فرض همه‌ی Templateها: بدون هیچ مجوز AI** (Deny by Default)، حتی وقتی شرکت AI را خریده است. مدیر شرکت با یک کلید «Template پیشنهادی AI» مجوزهای ستون «پیشنهاد» را به نقش‌ها می‌دهد (ویرایش‌پذیر). سقف ستون «حداکثر» را سیاست AI شرکت تعیین می‌کند و Template پیشنهادی از آن فراتر نمی‌رود.

| Template (PERMISSION_MODEL ۶-۲) | پیشنهاد | حداکثر معقول | یادداشت |
|---|---|---|---|
| `company-admin` | `ai.policy.manage`، `ai.usage.view` | + L1 | مدیر داده‌ی حساس را به‌طور پیش‌فرض نمی‌بیند (ADR-012 بند ۱۹)؛ AI هم نمی‌بیند |
| `executive` | L1، L2 | L3 | — |
| `org-unit-admin`، `department-manager` | L1، L2 | L3 | — |
| `<module>-manager` | L1، L2، L3 | L4 (R2) | R3 فقط با سیاست صریح |
| `project-manager` | L1، L2، L3 | L4 (R2) | — |
| `project-controls-specialist`، `contracts-specialist` | L1، L2، L3 | L4 (R2) | — |
| `finance-manager` | L1، L2 | L4 (R3 با Step-up) | مالی: پیش‌فرض بدون Draft تا شرکت تصمیم بگیرد |
| `accountant`، `site-finance` | L1، L2 | L3 | — |
| `hr-manager`، `hr-officer` | L1 | L2 (فقط تجمیعی) | HR: تحلیل فردی خاموش تا بازبینی حقوقی (AI_DATA_GOVERNANCE ۱۰) |
| `buyer`، `storekeeper` | L1، L3 | L4 (R2) | — |
| `site-supervisor`، `site-reporter` | L1، L3 (گزارش روزانه) | L3 | — |
| `employee` | L1 (راهنما و داده‌ی خود) | L1 | — |
| `external-collaborator`، `subcontractor-portal` | — | L1 | بخش ۲ قاعده‌ی ۶ |
| `auditor-readonly`، `read-only` | — | L1، L2 | بدون Draft |

## ۵. کنترل‌های مدیر شرکت (درون اشتراک)

| کنترل | محل | پیش‌فرض |
|---|---|---|
| روشن/خاموش AI برای کل شرکت | `ai_tenant_policies` | **خاموش** تا مدیر روشن کند (حتی پس از خرید) |
| ماژول‌های مجاز برای AI | `ai_module_policies` | هیچ؛ مدیر انتخاب می‌کند |
| کلاس‌های داده‌ی مجاز برای ارسال به ارائه‌دهنده | سیاست Egress | Public و Internal؛ Confidential با انتخاب صریح؛ Restricted خاموش (AI_DATA_GOVERNANCE ۳) |
| سقف ریسک شرکت (R0 تا R3) | سیاست | R1 |
| کاربران یا نقش‌های مستثنا | `ai_user_overrides` | — |
| بودجه‌ی داخلی (تقسیم سهمیه‌ی شرکت بین ماژول‌ها یا واحدها) | سیاست | بدون تقسیم؛ سقف کاربر `[X]` |
| نگهداری گفتگو | سیاست | ۳۰ روز |
| دیدن متن گفتگوی دیگران | سیاست + `ai.interaction.audit` | خاموش |
| انتخاب ارائه‌دهنده/منطقه از میان گزینه‌های مجاز پلتفرم | سیاست | پیش‌فرض پلتفرم (EU) |
| BYOK | `ai.credential.manage` | فقط با Entitlement `ai:byok` |

هر تغییر سیاست AI در `aud_events` ثبت و به مدیران دیگر اعلان می‌شود (مثل ADR-012 بند ۱۹).

## ۶. کنترل‌های مالک پلتفرم (Console)

| کنترل | سطح | یادداشت |
|---|---|---|
| فعال‌سازی AI برای هر Tenant (Entitlement + Override) | Tenant | SUBSCRIPTION_MODEL ۳-۱ (Override با دلیل و انقضا) |
| سطوح و ویژگی‌ها (`ai:*`) و Entitlement AI به تفکیک ماژول | Tenant | — |
| سقف ماهانه‌ی Credit، توکن، هزینه؛ Rate Limit | Tenant / Plan | AI_COMMERCIAL_MODEL ۳ |
| کاتالوگ مدل و Router (مدل مجاز برای هر کار، منطقه، Fallback) | پلتفرم / Tenant | AI_PROVIDER_STRATEGY ۳ |
| Kill Switch (سراسری، ارائه‌دهنده، مدل، ابزار) | پلتفرم | فوری |
| Analytics مصرف و هزینه | تجمیعی و بی‌نام | بدون متن گفتگو؛ بدون داده‌ی عملیاتی |

مجوزهای کارکنان پلتفرم (در `plat_staff_users`، جدا از Tenant): `platform.ai.manage-tenant`، `platform.ai.manage-models`، `platform.ai.kill-switch`، `platform.ai.view-analytics`. هیچ‌کدام دسترسی به محتوای تعامل‌های مشتری نمی‌دهد.

## ۷. تست‌ها

همان ST-04 (ماتریس نقش × Endpoint) برای ابزارها: **ماتریس نقش × ابزار × ریسک** به‌صورت داده در CI، با مقایسه‌ی «ابزار ارائه‌شده» و «فراخوانی پذیرفته‌شده» برای هر Template؛ به‌علاوه‌ی AST-02 و AST-03 ([AI_SECURITY_MODEL](AI_SECURITY_MODEL.md) بخش ۶).
