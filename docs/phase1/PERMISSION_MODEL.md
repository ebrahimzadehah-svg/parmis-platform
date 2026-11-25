# مدل دسترسی هدف (Permission Model و Permission Matrix)

- **وضعیت:** **تأییدشده** با تصمیم‌های ADR-012 (۱۴۰۵/۰۹/۰۵)؛ جزئیات هر ماژول در طراحی تفصیلی همان ماژول کامل می‌شود
- **مبنا:** Master Prompt بندهای ۳، ۹، ۱۳ (کامل، از جمله ترتیب ده‌گانه‌ی کنترل در ۱۳-۶)، ۱۴، ۱۹ و ۲۸ (سناریوهای ۷، ۸، ۱۱)؛ [CONVENTIONS](CONVENTIONS.md) (شناسه‌ها، پیشوندها، قالب مجوز، Scopeها)؛ [TENANCY_MODEL](TENANCY_MODEL.md) (ADR-011)؛ [ARCHITECTURE_BLUEPRINT](ARCHITECTURE_BLUEPRINT.md)؛ ADR-005، ADR-006، ADR-008؛ [PERMISSION_MATRIX](../../PERMISSION_MATRIX.md) (As-Is)؛ [LEGACY_ACCESS_TEST](../phase0/LEGACY_ACCESS_TEST.md)؛ [DEVIATION_REGISTER](../target/DEVIATION_REGISTER.md) (D-30، D-69 تا D-80)؛ BUSINESS_LOGIC_REGISTER (BL-060 تا BL-062)؛ [workflow_and_forms](../phase0/analysis/workflow_and_forms.md)؛ [procurement_p2p](../phase0/analysis/procurement_p2p.md)
- **خارج از این سند (فقط رابط):** طراحی مسیر گردش کار و جدول‌های Approval Authority و جانشینی (WORKFLOW_ENGINE)، وضعیت اشتراک و Entitlement (SUBSCRIPTION_MODEL)، کدهای خطای API (API_STRATEGY)، احراز هویت، MFA و رمزنگاری (SECURITY_ARCHITECTURE)، جدول‌های نهایی (DATA_MODEL)

## ۱. خلاصه‌ی تصمیم‌ها

| # | تصمیم | دلیل |
|---|---|---|
| P-1 | **RBAC با انتساب Scope‌دار** + **شرط‌های ویژگی‌محور** (وضعیت رکورد، مالکیت، طرف قرارداد) + **کلاس داده‌ی حساس** در سطح فیلد + **Approval Authority جدا** | Master Prompt ۱۳ ترکیب RBAC، Scope، ABAC «در صورت نیاز»، Record-Level و Approval Authority را می‌خواهد؛ ABAC کامل (موتور سیاست عمومی) برای مدیر شرکت بدون دانش برنامه‌نویسی قابل فهم نیست (۱۳-۵) |
| P-2 | **فهرست مجوزها در کد** (Manifest هر ماژول)، **نقش‌ها داده‌ی Tenant** | مجوز بدون کدی که آن را بررسی کند بی‌معناست؛ نقش باید بدون تغییر کد قابل ساخت و ویرایش باشد (۱۳-۲) |
| P-3 | هر **انتساب نقش یک Scope دارد**؛ دسترسی مؤثر = **اجتماع جفت‌های (مجوز، Scope)**، نه اجتماع مجوزها با گسترده‌ترین Scope | رفع ایراد `umEff` قدیمی (بند ۴: «محدوده = گسترده‌ترین محدوده‌ی نقش‌ها») که با دو نقش، مجوز پروژه‌ای را به کل شرکت گسترش می‌دهد |
| P-4 | **منع صریح (Deny) فقط به‌صورت استثنای فردی**، Scope‌دار و با دلیل؛ نقش‌ها فقط افزایشی‌اند | حفظ BL-060 («منع مقدم است») که DEVIATION_REGISTER صریحاً حفظ کرده؛ Deny داخل نقش، ویرایشگر نقش و Effective Permission Viewer را غیرقابل فهم می‌کند |
| P-5 | **Deny by Default** در همه‌ی لایه‌ها؛ Endpoint بدون اعلام مجوز در CI رد می‌شود | Master Prompt ۱۳-۶؛ D-30 |
| P-6 | مجوزهای حساس (تأیید، رد، بازگشت، ارجاع، ثبت قطعی) هرگز از مشاهده یا ویرایش نتیجه نمی‌شوند | حفظ BL-061 |
| P-7 | داشتن مجوز تأیید ≠ عضویت در مرحله‌ی گردش کار ≠ سقف اختیار؛ هر سه در لحظه‌ی اقدام و در سرور سنجیده می‌شوند | Master Prompt ۱۴؛ D-69 |
| P-8 | قواعد **تفکیک وظایف (SoD)** در Manifest اعلام و در سرویس دامنه اجرا می‌شوند؛ هیچ نقشی (حتی مدیر شرکت) به‌طور ضمنی از آن‌ها مستثنا نیست؛ شل‌کردن فقط با سیاست صریح Tenant و Audit | D-70، D-76، D-80 |
| P-9 | کاربران پلتفرم جدا از کاربران Tenant؛ دسترسی به داده‌ی عملیاتی فقط با **Support Session** زمان‌دار | Master Prompt ۱۹؛ TENANCY_MODEL بخش ۵ |

## ۲. اجزای مدل

```
Principal (نشست)  ─►  Membership (عضویت در Tenant: کارمند | بیرونی)
                         │
        ┌────────────────┼─────────────────────────┐
  Role Assignment   Access Override          Delegation / Support Session
 (نقش + Scope +     (allow | deny، فردی،     (منبع موقت دسترسی؛ متعلق به
  اعتبار زمانی)      Scope‌دار، با دلیل)       workflow و platform)
        │
      Role  ──►  Role Permissions (کلید مجوز + شرط اختیاری)
                         │
                Permission Catalogue (Manifest ماژول‌ها، `plat_permissions`)
                         │
          Data Classes (فیلدهای حساس)   SoD Rules   Record Conditions
```

| مفهوم | تعریف | مالک |
|---|---|---|
| **Permission** | کلید `<module>.<resource>.<action>` (CONVENTIONS بند ۳)، مثل `site.daily-report.approve` | Manifest ماژول (کد) |
| **Action** | از فهرست Master Prompt ۱۳-۴ (`view`، `create`، `edit`، `delete`، `submit`، `review`، `approve`، `reject`، `return`، `export`، `import`، `download`، `upload`، `assign`، `configure`، `publish`، `archive`، `restore`، `manage`) + عملیات تخصصی ماژول (`post`، `reverse`، `close-period`، `reconcile`، `finalize`، `print`، `forward`) | Manifest |
| **Role** | مجموعه‌ی نام‌دار مجوزها، داده‌ی Tenant؛ از Role Template کپی یا از صفر ساخته می‌شود | `company-core` |
| **Role Assignment** | (عضویت، نقش، Scope، از تاریخ، تا تاریخ، دلیل، منبع) | `company-core` |
| **Scope** | `company` ← `legal-entity` ← `org-unit` (با یا بدون زیرشاخه) ← `project` ← `own` (CONVENTIONS بند ۴) | `company-core` |
| **Record Condition** | شرط اعلام‌شده‌ی ماژول روی ویژگی رکورد: وضعیت (`status-in`)، مالکیت (`own`)، طرف قرارداد (`partner-bound`) | Manifest |
| **Data Class** | دسته‌ی فیلد حساس با مجوز مشاهده‌ی جدا (بخش ۷) | Manifest + `plat_data_classes` |
| **Approval Authority** | سقف و شرایط اختیار تأیید (مبلغ، ارز، نوع سند، دسته، Scope) | `workflow` |
| **SoD Rule** | قاعده‌ی «این دو اقدام روی یک رکورد توسط یک نفر انجام نشود» | Manifest + سیاست Tenant |

### ۲-۱. Manifest (نمونه)

```ts
permissions: [
  { key: 'site.daily-report.view',    scopes: ['project','org-unit','own'] },
  { key: 'site.daily-report.edit',    scopes: ['project','own'], conditions: ['status-in:draft,returned'] },
  { key: 'site.daily-report.approve', scopes: ['project','org-unit'], sensitive: true },
  { key: 'site.daily-report.edit-others', scopes: ['project'], sensitive: true }, // جایگزین ویرایش مالک در مسیر نویسنده
],
dataClasses: [{ key: 'project-controls.budget', fields: ['pc_cost_items.budget_amount', '…'] }],
sod: [{ key: 'site.report-self-approve', a: 'site.daily-report.submit', b: 'site.daily-report.approve', same: 'record' }],
ownership: { 'site.daily-report': ['created_by'] },
```

هنگام استقرار، Manifestها با `plat_permissions` همگام می‌شوند. مجوز حذف‌شده از کد **Deprecated** می‌شود (نه حذف فیزیکی) تا انتساب‌های قدیمی قابل گزارش بمانند.

## ۳. ترتیب کنترل دسترسی و محل اجرا (Master Prompt ۱۳-۶)

پیش‌شرط همه: نشست احرازشده و MFA ورود (SECURITY_ARCHITECTURE)؛ Tenant فقط از نشست (TENANCY_MODEL لایه‌ی ۱).

| # | کنترل | محل اجرا | منبع داده | نتیجه‌ی رد (پیشنهاد برای API_STRATEGY) |
|---|---|---|---|---|
| 1 | Tenant فعال | `TenantContextMiddleware` (سراسری، قبل از هر Guard)؛ اجراکننده‌ی Job هم بررسی می‌کند | `plat_tenants.status` (Cache) | ۴۰۳ `tenant-suspended` |
| 2 | وضعیت اشتراک | `EntitlementGuard` | وضعیت اشتراک از SUBSCRIPTION_MODEL (`trialing`، `active`، `past_due`، `grace`، `suspended` = فقط خواندن، `cancelled` = فقط Export) با جدول توانایی‌های هر وضعیت در همان سند | ۴۰۳ `subscription-inactive` یا `subscription-read-only` |
| 3 | ماژول خریداری‌شده | `EntitlementGuard` با شناسه‌ی ماژول از متادیتای Route | Entitlement پلتفرم (`finance`، `finance:multi-currency`) | ۴۰۳ `module-not-entitled` |
| 4 | ماژول در محدوده‌ی موردنظر فعال است (مثلاً فقط برای یک Legal Entity یا چند پروژه) | `EntitlementGuard` برای زمینه‌ی Route؛ سرویس دامنه برای Scope رکورد | `core_module_activations` | ۴۰۳ `module-not-enabled-in-scope` |
| 5 | عضویت معتبر | `MembershipGuard` (سراسری) | `core_memberships`: `active`، تاریخ انقضای عضو بیرونی | ۴۰۱ و پایان نشست |
| 6 | نقش و مجوز | `PermissionGuard` با `@RequirePermission('…')`: «آیا این مجوز در **هیچ** Scopeی دارد؟» | Snapshot دسترسی مؤثر (بخش ۱۰) | ۴۰۳ `permission-denied` |
| 7 | Scope مجاز | **Data Access Layer**: فهرست‌ها با Predicate تزریقی فیلتر می‌شوند (هرگز ۴۰۳)؛ خواندن یا تغییر تک‌رکورد خارج از Scope؛ ارجاع به والد خارج از Scope هنگام ایجاد | همان Snapshot + ستون‌های Scope رکورد | **۴۰۴** (مثل رکورد Tenant دیگر؛ وجود رکورد فاش نمی‌شود) |
| 7-ب | فیلدهای حساس | لایه‌ی Projection و Serializer در Data Access (و Export، چاپ، جست‌وجو) | Data Class + مجوز `…view` آن | فیلد حذف یا Mask می‌شود؛ خطا نمی‌دهد |
| 8 | وضعیت رکورد و فرایند | **سرویس دامنه** (ماشین حالت): گزارش تأییدشده فقط‌خواندنی، دوره‌ی قفل، سند ثبت‌شده تغییرناپذیر | خود رکورد | ۴۰۹ `invalid-state` |
| 9 | Approval Authority | سرویس `workflow` هنگام اقدام روی مرحله؛ سرویس دامنه برای اقدام‌های خارج از گردش کار (مثل تأیید گروهی پرداخت، D-78) | `wf_authority_rules` | ۴۰۳ `approval-authority-exceeded` (یا ارجاع به مرحله‌ی بعد، طبق تعریف گردش کار) |
| 10 | سیاست‌های امنیتی | Guard سیاست (Step-up MFA، سن نشست، IP، Rate Limit خروجی) + سرویس دامنه (SoD) | `core_security_policies`، `core_sod_policies` | ۴۰۱ `step-up-required` / ۴۰۳ `sod-violation` |

قواعد:

- Frontend فقط خلاصه‌ی دسترسی (`GET /api/v1/company-core/me/access`) را برای پنهان‌کردن دکمه‌ها می‌گیرد؛ این کنترل امنیتی **نیست** (Master Prompt ۱۳-۶).
- ماژول‌ها فقط از `authz.assert(principal, key, record?)` و `authz.scopeFilter(principal, key)` استفاده می‌کنند؛ منطق دسترسی در ماژول تکرار نمی‌شود.
- رویدادها و کارهای پس‌زمینه با **هویت سیستمی همان Tenant** اجرا می‌شوند و کنترل‌های ۶ و ۷ را ندارند، ولی ۱ تا ۴ را دارند؛ اثر هر رویداد به هویت کاربر آغازگر در Audit نسبت داده می‌شود.
- هر شکست کنترل‌های ۶ تا ۱۰ در Audit امنیتی ثبت می‌شود (با Rate برای جلوگیری از سیل).

## ۴. Scope و حل دسترسی چند نقش

### ۴-۱. پوشش Scope

| Scope انتساب | رکوردهایی که پوشش می‌دهد |
|---|---|
| `company` | همه‌ی رکوردهای Tenant («دید کل شرکت»، ADR-005؛ TARGET_STRUCTURE بخش ۴ قاعده‌ی ۳) |
| `legal-entity` | رکوردهای با همان `legal_entity_id`، و رکوردهای پروژه‌هایی که واحد مسئولشان زیر آن Legal Entity است |
| `org-unit` (+ `include_descendants`) | رکوردهای با `org_unit_id` در آن واحد (یا زیرشاخه)، و رکوردهای پروژه‌هایی که «واحد مسئول» آن‌ها (رجیستر پروژه، ADR-006) در همان شاخه است |
| `project` | رکوردهای با همان `project_id` |
| `own` | رکوردهایی که ستون‌های مالکیت اعلام‌شده در Manifest (`created_by`، `assignee_id`، `person_id` برای خدمات خود کارمند) به همین عضو اشاره می‌کنند |

- **پیوند پویا (`binding = member-of`):** جایگزین `mine` قدیمی («واحدهای محل خدمت و مسئولیت خودش»). انتساب با Scope `project` و `member-of` یعنی «همه‌ی پروژه‌هایی که عضو تیمشان است» (`core_project_members`)؛ با عوض شدن تیم، دسترسی خودکار عوض می‌شود. `sel` قدیمی = چند انتساب ثابت.
- رکورد بدون پروژه و بدون واحد (مثلاً سند حسابداری سطح Legal Entity) فقط با Scope `legal-entity` یا `company` دیده می‌شود.
- ستون‌های Scope (`legal_entity_id`، `org_unit_id`، `project_id`، ستون‌های مالکیت) برای هر منبع در Manifest اعلام می‌شوند؛ **DATA_MODEL باید آن‌ها را روی جدول‌های تجاری داشته باشد** (در ماژول‌های Hybrid `project_id` اختیاری است).

### ۴-۲. الگوریتم دسترسی مؤثر

1. انتساب‌های معتبر عضو (فعال، `valid_from ≤ now < valid_to`، لغونشده) + Delegation و Support Session فعال.
2. برای هر انتساب: جفت‌های `(permission, scope, conditions)` از نقش، فقط برای ماژول‌هایی که کنترل ۳ و ۴ را می‌گذرانند. مجوز ماژول غیرفعال **بی‌اثر** است ولی انتساب پاک نمی‌شود (فعال‌سازی دوباره‌ی ماژول بدون تنظیم مجدد).
3. + استثنای `allow` فردی (معادل `xp`).
4. **اجتماع** همه‌ی جفت‌ها. شرط‌ها در اجتماع با OR جمع می‌شوند (جفت بدون شرط، شرط‌دار را می‌پوشاند).
5. − استثنای `deny` فردی (معادل `xd`): هر جفت مجاز که Scope آن با Scope منع **هم‌پوشانی** دارد، برای بخش هم‌پوشان حذف می‌شود. منع بر همه مقدم است (BL-060).
6. کلاس‌های داده‌ی مجاز = مجوزهای `…view` کلاس‌ها، با همان Scope (مثلاً «حقوق نفرات پروژه‌ی الف»).
7. هیچ عضوی خارج از این محاسبه نیست (برخلاف `S.me.owner` قدیمی).

**مثال (سناریوی ۸):** کاربر «مدیر پروژه» روی پروژه‌ی A و «مدیر مالی» در Scope `company`. نتیجه: `site.daily-report.approve` فقط در A؛ `finance.voucher.post` در کل شرکت. در نسخه‌ی قدیمی، بند ۴ `umEff` محدوده‌ی `all` را به مجوزهای مدیر پروژه هم می‌داد.

## ۵. تفکیک Permission، Workflow و Approval Authority (Master Prompt ۱۴)

| پرسش | پاسخ‌دهنده | نمونه |
|---|---|---|
| آیا این کاربر **نوع** این عمل را مجاز است انجام دهد؟ | Permission (این سند) | `procurement.purchase-order.approve` در Scope پروژه‌ی A |
| این سند از **چه مسیری** می‌گذرد و الان در کدام مرحله است و چه کسانی برای این مرحله انتخاب شده‌اند؟ | Workflow (WORKFLOW_ENGINE) | سفارش: مدیر پروژه ← مالی ← مدیرعامل (≥ آستانه) |
| آیا **این** کاربر، برای **این** مبلغ، دسته و پروژه، اختیار تصمیم دارد؟ | Approval Authority (`workflow`) | تا ۵۰۰ میلیون ریال در پروژه‌های واحد شمال، فقط دسته‌ی مصالح |

اقدام روی یک مرحله فقط وقتی پذیرفته می‌شود که **هر سه** برقرار باشند (به‌علاوه‌ی SoD). عضویت در گروه مرحله، مجوز را دور نمی‌زند و مجوز، سقف را دور نمی‌زند.

| رفتار نسخه‌ی قدیمی | مشکل | هدف |
|---|---|---|
| آستانه‌های `th.A` و `th.B` داخل الگوی گردش کار (مثلاً درخواست خرید: «مدیرعامل اگر ≥ B»، workflow_and_forms بخش ۵) | سقف اختیار با مسیر یکی است؛ تغییر سقف یک نفر = نسخه‌ی تازه‌ی الگو | شرط مسیر می‌تواند مبلغ باشد (Amount-Based Routing)، ولی سقف هر نقش یا نفر در جدول Authority جدا و تاریخ‌مؤثر است |
| `WF_OWN_ONLY = true` همه‌ی مراحل را به مالک برنامه می‌دهد و درخواست خود مالک را خودکار تأیید می‌کند (08:1862؛ procurement_p2p F-01) | هر سه مفهوم و SoD عملاً خاموش | حذف حالت سراسری (D-70)؛ بخش ۱۳ |
| یک مجوز `p2pEd()` (= ویرایش گزارش روزانه) سفارش، رسید، فاکتور، درخواست و ثبت پرداخت را می‌دهد (D-80) | Permission بی‌معنا | مجوز جدا برای هر عمل |
| تأیید گروهی آزادسازی، سقف را از فیلدی می‌خواند که هرگز نوشته نمی‌شود (D-78) | Authority بی‌اثر | سقف از مبلغ واقعی سند و جدول Authority |
| شرط‌های مسیر پرداخت پیمانکار هرگز ارزیابی نمی‌شوند (D-77) | Workflow | ارزیابی در سرور با تست |
| مسیر حل‌شده در سند خود درخواست‌کننده ذخیره و اقدام فقط با آن سنجیده می‌شود (gap 1، D-69) | جعل مسیر و خودتأییدی | حل مسیر و سنجش صلاحیت در سرور |
| تأییدکننده‌ی گزارش روزانه با فهرست دسترسی **فعلی** سنجیده می‌شود؛ حذف تأییدکننده تأیید قدیمی را باطل می‌کند (gap 12، D-72) | تاریخچه تغییر می‌کند | اعتبار اقدام در **لحظه‌ی انجام** سنجیده و ثبت می‌شود؛ تغییر بعدی دسترسی، گذشته را عوض نمی‌کند |

## ۶. Role Templateها و ماتریس

### ۶-۱. قواعد

- Template در کد (`plat_role_templates`) نسخه‌دار است؛ هنگام ساخت Tenant (Onboarding) در `core_roles` **کپی** می‌شود (`template_key`، `template_version`).
- نقش کپی‌شده‌ی ویرایش‌نشده (`is_customized = false`) با به‌روزرسانی Template خودکار به‌روز می‌شود؛ نقش ویرایش‌شده فقط اعلان «تغییرات پیشنهادی» با Diff می‌گیرد. مجوزهای ماژول تازه هرگز خودکار به نقش ویرایش‌شده اضافه نمی‌شود.
- فقط نقش `company-admin` قفل است (حذف‌ناپذیر، حداقل یک عضو فعال با MFA). بقیه‌ی Templateها مطابق ۱۳-۱ «غیرقابل تغییر» نیستند.
- هر نقش `max_scope` و `assignable_to_external` دارد (مثلاً `finance-manager` به عضو بیرونی قابل انتساب نیست).

### ۶-۲. نگاشت سطوح Master Prompt ۱۳-۱ و نقش‌های قدیمی

| Template هدف | سطح ۱۳-۱ | Scope معمول | از نسخه‌ی قدیمی (`umTpl` / `ACC_JOBS` / نسل ۱) |
|---|---|---|---|
| `company-admin` | Company Administrator | company | «مدیر سیستم»؛ `acl.admins`؛ بخشی از رفتار مالک (`ownerIds`) |
| `executive` | (مدیریت ارشد) | company | «مدیرعامل»؛ job `ceo`؛ مرجع `ceo` در گردش کار |
| `org-unit-admin` | Business Unit Administrator | org-unit | — (تازه؛ جایگزین «دفتر مرکزی» به‌عنوان مرز، ADR-005) |
| `department-manager` | Department Manager | org-unit | `{m:'mgr'}` مدیر مستقیم در گردش کار |
| `<module>-manager` (یک Template برای هر ماژول) | Module Manager | company / org-unit | «مدیر تأمین و خرید»، «مدیر مالی»، «مدیر منابع انسانی»، «مدیر فنی و مهندسی» |
| `project-manager` | Project Manager | project | «مدیر پروژه» (`pm`) |
| `project-admin` | Project Administrator | project | «اداری کارگاه» (ارسال کارکرد ماهانه، timesheet بخش ۸) |
| `project-controls-specialist` | Specialist | project | «کارشناس کنترل پروژه»، job کنترل پروژه |
| `contracts-specialist` | Specialist | project / company | job «کارشناس قرارداد» |
| `buyer`، `storekeeper` | Specialist | org-unit / project | «کارشناس خرید»، «مسئول انبار» |
| `accountant`، `site-finance` | Specialist | legal-entity / project | jobs «مالی و اداری دفتر مرکزی» (`hq`، `hqa`)، «مالی کارگاه» |
| `hr-officer` | Specialist | company / org-unit | «کارشناس اداری» (صف `hrq`، H-52) |
| `site-supervisor` | Supervisor | project | «سرپرست کارگاه» (`sup`) |
| `site-reporter` | Specialist | project / own | فرد فقط گزارش‌دهنده یا تأییدکننده (`acl.people.rp/.ap`) که «فقط صفحه‌ی گزارش» می‌بیند (workflow_and_forms بخش ۷) |
| `employee` | Employee | own | «کارمند» (`emp`)؛ خدمات خود کارمند (مرخصی، مأموریت، فیش خود) |
| `external-collaborator` | External Collaborator | project | «کارفرما یا مشاور بیرونی» (`ext`) |
| `subcontractor-portal` | External Collaborator | project + `partner-bound` | نوع فرد «پیمانکار» (`UM_TYP`)؛ تازه |
| `auditor-readonly` | Read-Only User | company / legal-entity | تازه (حسابرس بیرونی یا داخلی) |
| `read-only` | Read-Only User | هر | نسل ۱ `viewer` |
| (نقش سفارشی) | Custom Role | هر | `um.js` نقش‌های قابل تعریف |

نسل ۱ `editor` و `field` به Template تبدیل نمی‌شوند، بلکه در انتقال کاربر به ترکیب نقش‌های بالا نگاشت می‌شوند (بخش ۱۲).

### ۶-۳. ماتریس نقش × مجوزهای اصلی (پیش‌فرض Template، در Scope معمول نقش)

کدها: **V** مشاهده، **C** ایجاد، **E** ویرایش، **S** ارسال، **A** تأیید/رد/بازگشت (با Approval Authority)، **P** ثبت قطعی (Post/Finalize)، **X** خروجی و چاپ، **M** تنظیمات ماژول، **o** فقط رکوردهای خود (`own`)، **—** هیچ. ستاره (\*) = کلاس داده‌ی حساس آن ماژول هم داده می‌شود.

| نقش | project-controls | site | contracts | subcontracts | procurement | finance | hr |
|---|---|---|---|---|---|---|---|
| `company-admin` | V X M | V X M | V X M | V X M | V X M | V X M | V X M |
| `executive` | V X\* | V X | V A X\* | V A X\* | V A X | V A X\* | V A X |
| `project-manager` | V C E S A X M\* | V C E S A X | V X | V S A X\* | V C E S A X | V X (هزینه‌ی پروژه)\* | V C E S A (بدون حقوق) |
| `project-controls-specialist` | V C E S X\* | V X | V X | V X | V | — | — |
| `contracts-specialist` | V | V | V C E S X\* | V C E S X\* | V | V (فاکتور فروش) | — |
| `site-supervisor` | V X | V C E S A X | — | V C E S (رسیدگی)\* | V C E S | — | V C E S (حضور) |
| `site-reporter` | — | V C E S o (یا A برای تأییدکننده) | — | — | — | — | — |
| `procurement-manager` | V | V | V | V | V C E S A X M | V (تعهد) | — |
| `buyer` | — | — | — | — | V C E S | — | — |
| `storekeeper` | — | V (انبار کارگاه) | — | — | V C (رسید) | — | — |
| `finance-manager` | V X\* | V X | V X\* | V A X\* | V A X | V C E S A P X M\* | V X (سند حقوق)\* |
| `accountant` | — | — | V | V | V | V C E S X | — |
| `hr-manager` | — | V (حضور) | — | — | — | V (سند حقوق) | V C E S A P X M\* |
| `hr-officer` | — | V (حضور) | — | — | — | — | V C E S X |
| `employee` | — | — | — | — | V C S o (درخواست خرید) | — | V C S o (فرم‌ها، فیش خود) |
| `external-collaborator` | V (داشبورد و پیشرفت) | V (گزارش تأییدشده، اختیاری) | V (صورت‌وضعیت ارسالی به کارفرما) | — | — | — | — |
| `subcontractor-portal` | — | — | — | V S (`partner-bound`) | — | — | — |
| `auditor-readonly` | V X | V X | V X\* | V X\* | V X | V X\* | V X (بدون شناسه‌ی شخصی) |

یادداشت‌ها:

1. پیش‌فرض‌های `project-manager`، `finance-manager`، `site-supervisor`، `employee` و `external-collaborator` از مجوزهای مؤثر نقش‌های خود برنامه گرفته شده‌اند (LEGACY_ACCESS_TEST، جدول «مجوزهای مؤثر»؛ مثلاً مدیر پروژه فقط `vxp` در قرارداد و مالی و دسته‌های محرمانه‌ی b، s، f؛ مدیر مالی همه‌ی دسته‌ها). تفاوت‌ها: مدیر پروژه در hr مجوز مشاهده‌ی حقوق ندارد (BL-062)؛ `company-admin` به‌طور پیش‌فرض تأیید و کلاس حساس ندارد (پرسش باز ۲).
2. `company-admin` همیشه این‌ها را دارد: `company-core.user.*`، `company-core.role.manage`، `company-core.access.view-effective`، `company-core.project.create` (ADR-006 قاعده‌ی ۵)، `workflow.template.manage`، `company-core.security-policy.manage`.
3. A در هر خانه یعنی فقط «مجاز به نوع عمل»؛ سقف از Approval Authority می‌آید و پیش‌فرض Template **بدون سقف تعریف‌شده = بدون اختیار تأیید مالی** است تا شرکت سقف را صریح تعیین کند (پرسش باز ۶).
4. فهرست کامل کلیدها در Manifest هر ماژول در طراحی تفصیلی ماژول (Phase 6) نوشته می‌شود؛ این ماتریس، قرارداد پیش‌فرض است.

## ۷. داده‌های حساس

| Data Class | فیلدها (نمونه) | مجوز مشاهده | معادل قدیمی | حفاظت |
|---|---|---|---|---|
| `contracts.financials` | مبلغ قرارداد اصلی، صورت‌وضعیت کارفرما، سود | `contracts.financials.view` | `cf: c` | Mask |
| `project-controls.budget` | بودجه، هزینه‌ی واقعی، CBS | `project-controls.budget.view` | `b` | Mask |
| `project-controls.forecast` | بودجه‌ی مصوب، پیش‌بینی تمام‌شده | `project-controls.forecast.view` | `f` | Mask |
| `subcontracts.rates` | نرخ و مبلغ ردیف‌های پیمانکار (`S.hrw.d.sl/sr`، subcontractor بخش ۱) | `subcontracts.rates.view` | `s` | Mask |
| `finance.petty-cash` | تنخواه | `finance.petty-cash.view` | `t` | Mask |
| `hr.compensation` | حقوق، مزایا، وام، فیش دیگران | `hr.compensation.view` | `w`؛ `hrw` | Mask؛ هرگز در Endpointهای زمینه‌ی پروژه (BL-062)؛ هزینه‌ی نیروی انسانی پروژه فقط تجمیعی |
| `hr.personal-id` | کد ملی، شماره‌ی شناسنامه یا گذرنامه، تاریخ تولد | `hr.personal-id.view` | `stfp` (H-41) | رمزنگاری در سطح برنامه + Blind Index برای جست‌وجوی دقیق؛ Mask (`****1234`) |
| `hr.personal-contact` | نشانی، تلفن شخصی، وضعیت تأهل و افراد تحت تکفل | `hr.personal-data.view` | `stfp` | Mask؛ موضوع حقوق GDPR (دسترسی، اصلاح، حذف) |
| `finance.bank-account` | شماره‌ی حساب و IBAN طرف حساب | `finance.bank-account.view` | `vnd.bank`، `bnk` | رمزنگاری؛ Mask؛ تغییر با تأیید دوم |
| `hr.bank-account` | حساب بانکی کارمند | `hr.bank-account.view` | `stfp` | همان |

قواعد:

- Mask در لایه‌ی Data Access انجام می‌شود و به **همه‌ی** خروجی‌ها می‌رسد: API، Export، چاپ، نمایه‌ی جست‌وجو، اعلان، و Diff در Audit (Audit مقدار خام حساس را نگه نمی‌دارد؛ فقط «تغییر کرد» و اثر انگشت).
- پاسخ API برای فیلد Mask‌شده: مقدار `null` یا نسخه‌ی Mask‌شده + `"_masked": ["field"]` (قالب نهایی: API_STRATEGY).
- برخلاف نسخه‌ی قدیمی («نبود `cf` یعنی بدون محدودیت»)، نبود مجوز کلاس = عدم دسترسی.
- خروجی گروهی کلاس حساس (مثلاً لیست بانک حقوق) = مجوز `…export` جدا + Step-up MFA + Audit.
- **تغییر اطلاعات بانکی (طرف حساب یا کارمند):** درخواست تغییر با وضعیت `pending` ثبت می‌شود؛ حساب تازه تا تأیید در هیچ پرداختی به کار نمی‌رود؛ تأییدکننده ≠ درخواست‌کننده (SOD-05)؛ هر دو مجوز جدا (`finance.bank-account.change` و `finance.bank-account.approve-change`)؛ Step-up MFA؛ اعلان به مدیر مالی؛ ثبت در Audit. پیاده‌سازی به‌صورت نوع گردش کار با **حداقل یک مرحله‌ی حذف‌ناپذیر**. در نسخه‌ی قدیمی هر کاربر غیرفقط‌خواندنی اطلاعات بانکی تأمین‌کننده را بدون تأیید عوض می‌کند و فقط آخرین `at/by` می‌ماند (procurement_p2p F-17، D-80).

## ۸. کاربران بیرونی، مهمان، جانشینی، دسترسی موقت و تفکیک وظایف

### ۸-۱. کاربران بیرونی (کارفرما، مشاور، پیمانکار جزء، تأمین‌کننده، حسابرس)

| قاعده | توضیح |
|---|---|
| نوع عضویت `external` + `business_partner_id` (از Business Partners در Core) | معادل `UM_TYP` (پیمانکار، مشاور، کارفرما، سایر) |
| فقط نقش‌های `assignable_to_external` | Scope حداکثر `project` (حسابرس: `legal-entity` با تأیید صریح مدیر شرکت) |
| `partner-bound` | پیمانکار فقط رکوردهایی را می‌بیند که `business_partner_id` آن‌ها همان شرکت خودش است (قرارداد، صورت‌وضعیت، پرداخت خودش) |
| تاریخ انقضای اجباری | پیش‌فرض ۱۲ ماه، قابل تمدید؛ یادآوری پیش از انقضا (پرسش باز ۵) |
| بدون دسترسی به فهرست کارکنان، فهرست کاربران و نقش‌ها | در نسخه‌ی قدیمی مشاور بیرونی محدود به یک پروژه سند کامل دسترسی‌ها و حسابداری را می‌خواند (LEGACY_ACCESS_TEST) |
| هیچ Data Class حساس به‌طور پیش‌فرض | — |
| MFA قابل اجباری‌کردن جدا برای بیرونی‌ها | `core_security_policies` |

### ۸-۲. دسترسی مهمان (بدون عضویت)

فقط **پیوند اشتراک** برای یک فایل یا یک سند مشخص در سرویس `documents`: فقط‌خواندنی، زمان‌دار (پیش‌فرض ۷ روز)، رمز اختیاری، قابل لغو، هر بار باز شدن در Audit. مجوز ساخت: `documents.file.share-external`؛ Tenant می‌تواند کلاً خاموشش کند. پیوند هیچ Data Class حساسی را آشکار نمی‌کند.

### ۸-۳. جانشینی (Delegation)

جانشینی متعلق به `workflow` است (جدول `wf_delegations`)؛ این سند قواعد دسترسی آن را تعیین می‌کند:

| قاعده | نسخه‌ی قدیمی (workflow_and_forms بخش ۴) | هدف |
|---|---|---|
| محدوده | نوع درخواست و بازه‌ی تاریخ | + Scope (پروژه یا واحد) و سقف مبلغ ≤ سقف اصیل |
| دسترسی جانشین | — | فقط برای **همان کارهای واگذارشده**، با Authority اصیل؛ مجوز کلی تازه نمی‌گیرد |
| خودتأییدی | جانشین درخواست خودش را تأیید نمی‌کند | حفظ |
| جانشینی زنجیره‌ای | ندارد | ندارد |
| زمان | ساعت دستگاه کاربر (gap 5) | ساعت سرور |
| لغو | تأییدهای **گذشته‌ی** جانشین را هم باطل می‌کند | فقط آینده؛ اقدام‌های گذشته معتبر می‌ماند (D-72) |
| نمایش | «به جای» اصیل | حفظ؛ Audit هر دو نام |
| جانشین | — | فقط عضو داخلی فعال |
| دامنه | فقط موتور گردش کار، نه زنجیره‌ی فرم‌های قدیمی و گزارش روزانه | همه‌ی تأییدها، چون همه روی یک موتورند |

### ۸-۴. دسترسی موقت (Master Prompt ۱۳-۲)

هر انتساب نقش و هر استثنا `valid_from` و `valid_to` دارد. انقضا در **لحظه‌ی ارزیابی** اعمال می‌شود (به Cron وابسته نیست، ADR-007)؛ Job روزانه فقط پاک‌سازی و اعلان «رو به انقضا» می‌فرستد. لغو فوری با `revoked_at` و ابطال Cache (بخش ۱۰).

### ۸-۵. تفکیک وظایف (SoD)

| کد | قاعده | نسخه‌ی قدیمی | پیش‌فرض هدف |
|---|---|---|---|
| SOD-01 | هیچ‌کس درخواست خودش را تأیید نمی‌کند | خودتأییدی غیرمالی وقتی کسی دیگر نیست (07:32231)؛ تأیید خودکار درخواست مالک در حالت «فقط مالک» (08:1883-1897) | اجباری؛ استثنا فقط با سیاست `single-actor` (پایین) |
| SOD-02 | سازنده‌ی سند حسابداری دستی ≠ ثبت‌کننده‌ی قطعی (Maker-Checker) | سند دستی تأیید ندارد؛ فقط `akCan` (نقش `ceo`/`hq`) و فقط در مرورگر؛ ویرایش و حذف بی‌ردپا (accounting بخش ۴) | سیاست قابل تنظیم، پیش‌فرض روشن برای سند دستی؛ سند سیستمی از رویداد تأییدشده مستثناست (پرسش باز ۷) |
| SOD-03 | پرداخت‌کننده ≠ درخواست‌کننده‌ی پرداخت | در مسیر تکی هست ولی مدیر مستثناست (07:24098)؛ مسیر دسته‌ای کنترل ندارد (D-76) | اجباری در همه‌ی مسیرها؛ بدون استثنای مدیر |
| SOD-04 | خریدار ≠ تحویل‌گیرنده‌ی رسید ≠ تأییدکننده‌ی پرداخت | یک مجوز همه را می‌دهد (D-80) | اجباری؛ هشدار برای شرکت‌های کوچک با `single-actor` |
| SOD-05 | تغییردهنده‌ی اطلاعات بانکی ≠ تأییدکننده‌ی آن | تأیید ندارد (F-17) | اجباری، غیرقابل شل‌کردن |
| SOD-06 | نویسنده‌ی گزارش روزانه ≠ تأییدکننده | «گزارش خود را نمی‌شود تأیید کرد مگر مدیر» (07:5339-5345) | اجباری؛ مدیر مستثنا نیست مگر با `single-actor` |
| SOD-07 | ردکردن مرحله (Skip) توسط مدیر روی درخواست مالی خودش ممنوع | حفظ (07:23549) | حفظ |
| SOD-08 | مدیر شرکت به خودش نقش یا کلاس حساس نمی‌دهد مگر با تأیید مدیر دوم | — (مالک از همه‌چیز مستثنا) | سیاست؛ پیش‌فرض: مجاز با Audit و اعلان به همه‌ی مدیران (پرسش باز ۲) |
| SOD-09 | محاسبه‌کننده‌ی حقوق ≠ نهایی‌کننده | شاهدی در اسناد نیست | سیاست اختیاری، پیش‌فرض خاموش |

**سیاست `single-actor`:** برای شرکت‌های یک یا دو نفره که نفر دومی ندارند. مدیر شرکت با دلیل فعالش می‌کند، Scope و مدت دارد، هر اقدام مشمول با برچسب «خودتأییدی تحت سیاست» در Audit و گزارش ماهانه می‌آید. SOD-05 مشمول آن نیست. این همان «مگر با سیاست صریح و ثبت‌شده» در D-70 است و قابلیت قدیمی را حذف نمی‌کند.

## ۹. کاربران پلتفرم و دسترسی پشتیبانی

| | کاربر Tenant | کاربر پلتفرم |
|---|---|---|
| جدول | `idn_users` + `core_memberships` | `plat_staff_users` (CONVENTIONS بند ۵) |
| نشانی و نشست | `app.` | `admin.`، کوکی جدا، MFA اجباری |
| نقش‌ها | `core_roles` (داده‌ی Tenant) | `platform-owner`، `platform-admin`، `platform-support`، `platform-billing` (فقط اطلاعات تجاری اشتراک)، `platform-ops-readonly` |
| مجوزها | `<module>.…` | `platform.<resource>.<action>`، مثل `platform.tenant.suspend`، `platform.support-session.request` |
| داده‌ی عملیاتی مشتری | طبق نقش | **هیچ**، مگر با Support Session |

**جریان Support Access** (TENANCY_MODEL بخش ۵؛ Master Prompt ۱۹):

1. کارمند پشتیبانی درخواست می‌دهد: Tenant، دلیل، شماره‌ی تیکت، ماژول‌ها، حالت (`read` پیش‌فرض یا `write`)، مدت (پیش‌فرض ۴ ساعت، حداکثر ۷۲).
2. مدیر شرکت مشتری در Company Workspace تأیید یا رد می‌کند (اگر سیاست Tenant «تأیید لازم است» باشد؛ پیش‌فرض روشن). حالت `write` و هر Data Class حساس همیشه تأیید صریح می‌خواهد.
3. پس از تأیید، یک Principal مصنوعی با نقش `support-readonly` (همه‌ی `view`ها جز Data Classهای حساس) در Scope تأییدشده ساخته می‌شود؛ عضویت واقعی نیست، در فهرست کاربران مشتری شمرده نمی‌شود، نمی‌تواند نقش یا سیاست را تغییر دهد.
4. همه‌ی اقدام‌ها در Audit همان Tenant با `actor_type = platform_staff` و شناسه‌ی جلسه، قابل مشاهده برای مشتری.
5. لغو در هر لحظه توسط مشتری یا پایان مدت؛ انقضا در لحظه‌ی ارزیابی.
6. «مشاهده به‌جای کاربر» (Impersonation) فقط فقط‌خواندنی و داخل همان جلسه، با نام کاربر در Audit.
7. دسترسی اضطراری بدون تأیید مشتری (Break-Glass): فقط اگر مالک تأیید کند (پرسش باز ۴)؛ در آن صورت با دو نفر از پلتفرم، اعلان فوری به مدیر شرکت و بازبینی پسینی.

`platform-billing` اطلاعات تجاری اشتراک را مدیریت می‌کند و هیچ داده‌ی عملیاتی نمی‌بیند (تفکیک الزامی ۱۹).

## ۱۰. Cache و کارایی

| کلید Redis | محتوا | ابطال |
|---|---|---|
| `t:<tenant_id>:authz:gen` | شمارنده‌ی نسل دسترسی Tenant | با هر تغییر نقش، مجوز نقش، Template، فعال‌سازی ماژول، سیاست SoD یا Entitlement، +۱ |
| `t:<tenant_id>:authz:m:<membership_id>:<gen>:<mver>` | Snapshot کامپایل‌شده: `permission → [scopes, conditions]`، منع‌ها، کلاس‌های داده، `valid_until` (نزدیک‌ترین انقضا) | با تغییر نسل یا نسخه‌ی عضو، کلید تازه ساخته می‌شود؛ TTL ایمنی ۱۵ دقیقه |
| `t:<tenant_id>:authz:mver:<membership_id>` | نسخه‌ی عضو | با تغییر انتساب، استثنا، عضویت تیم پروژه، Delegation یا Support Session، +۱ |
| `t:<tenant_id>:org-tree:<gen>` | درخت واحدها و نگاشت پروژه ← واحد مسئول ← Legal Entity | با تغییر درخت یا واحد مسئول پروژه |
| `t:<tenant_id>:ent` | وضعیت Tenant، اشتراک و Entitlement | رویداد پلتفرم (SUBSCRIPTION_MODEL) |

- افزایش شمارنده در **همان تراکنش** تغییر و از طریق Outbox (`company-core.access.changed`) انجام می‌شود؛ مصرف‌کننده Idempotent است.
- هر درخواست: یک `MGET` برای نسل و نسخه، سپس Snapshot؛ نتیجه برای مدت همان درخواست در حافظه نگه داشته می‌شود. اگر `now ≥ valid_until`، Snapshot دوباره ساخته می‌شود (انقضای دسترسی موقت بدون Cron).
- Redis در دسترس نیست ← محاسبه از پایگاه داده (کندتر، ولی درست). **هرگز Fail Open.**
- فهرست‌ها: Snapshot به Predicate SQL ترجمه می‌شود (`project_id IN (…) OR org_unit_id IN (…) OR created_by = ?`)؛ ایندکس‌های `(tenant_id, project_id)` و `(tenant_id, org_unit_id)` لازم است (DATA_MODEL).
- هدف: ارزیابی تک‌مجوز از Snapshot زیر ۱ میلی‌ثانیه؛ ساخت Snapshot زیر ۵۰ میلی‌ثانیه برای عضوی با ۲۰ انتساب. اثر تغییر دسترسی: **از درخواست بعدی**.
- نشست فقط شناسه‌ی عضویت را دارد، نه مجوزها؛ پس لغو دسترسی نیازی به خروج کاربر ندارد.

## ۱۱. جدول‌های مورد نیاز

جدول‌های منطقی؛ DATA_MODEL آن‌ها را نهایی می‌کند. همه‌ی جدول‌های `core_` طبق CONVENTIONS بند ۲: `tenant_id` اول، کلید `(tenant_id, id)`، کلید خارجی ترکیبی، ستون‌های استاندارد.

### سطح پلتفرم (بدون `tenant_id`)

| جدول | ستون‌های کلیدی | هدف |
|---|---|---|
| `plat_permissions` | `key` (PK)، `module_key`، `resource`، `action`، `is_sensitive`، `allowed_scopes`، `conditions`، `assignable_to_external`، `data_class_key`، `introduced_in`، `deprecated_at` | فهرست مجوزها، همگام با Manifest |
| `plat_data_classes` | `key`، `module_key`، `view_permission_key`، `mask_rule`، `encrypted` | کلاس‌های داده‌ی حساس |
| `plat_role_templates` | `key`، `module_key` (null برای نقش شرکت)، `version`، `name` (JSON)، `default_scope`، `assignable_to_external` | Templateها |
| `plat_role_template_permissions` | `template_key`، `template_version`، `permission_key`، `conditions` | محتوای Template |
| `plat_sod_rules` | `key`، `module_key`، `action_a`، `action_b`، `same` (record / document chain)، `default_mode`، `loosenable` | قواعد SoD |
| `plat_staff_users` | (CONVENTIONS) | کاربران پلتفرم |
| `plat_staff_role_assignments` | `staff_user_id`، `role_key`، `valid_to` | نقش‌های پلتفرم |
| `plat_support_access_requests` | `id`، `tenant_id`، `staff_user_id`، `reason`، `ticket_ref`، `mode`، `modules`، `data_classes`، `requested_minutes`، `status`، `decided_by_user_id`، `decided_at` | درخواست و تصمیم |
| `plat_support_sessions` | `id`، `request_id`، `tenant_id`، `starts_at`، `expires_at`، `revoked_at`، `revoked_by` | جلسه‌ی فعال |

### سطح Tenant (`core_`)

| جدول | ستون‌های کلیدی | هدف |
|---|---|---|
| `core_memberships` | `user_id`، `person_id`، `member_type` (employee / external)، `business_partner_id`، `status`، `valid_to`، `authz_version` | عضویت (مالک: company-core؛ ستون‌های دسترسی اینجا تعریف می‌شوند) |
| `core_roles` | `key`، `name` (JSON)، `template_key`، `template_version`، `is_customized`، `is_locked`، `max_scope`، `assignable_to_external`، `status` | نقش‌های Tenant |
| `core_role_permissions` | `role_id`، `permission_key`، `conditions` (JSON، فقط کلیدهای اعلام‌شده در Manifest) | محتوای نقش |
| `core_role_assignments` | `membership_id`، `role_id`، `scope_type`، `scope_id`، `include_descendants`، `binding` (fixed / member-of)، `valid_from`، `valid_to`، `reason`، `source` (manual / migration / template)، `granted_by`، `revoked_at`، `revoked_by` | انتساب Scope‌دار |
| `core_access_overrides` | `membership_id`، `permission_key`، `effect` (allow / deny)، `scope_type`، `scope_id`، `valid_from`، `valid_to`، `reason` (اجباری)، `granted_by` | استثنای فردی (`xp` / `xd` / `xcf`) |
| `core_project_members` | `project_id`، `membership_id`، `title`، `valid_from`، `valid_to` | تیم پروژه برای `binding = member-of` |
| `core_module_activations` | `module_key`، `scope_type`، `scope_id`، `enabled` | کنترل ۴ (هماهنگ با SUBSCRIPTION_MODEL) |
| `core_sod_policies` | `rule_key`، `mode` (enforce / warn / single-actor)، `scope_type`، `scope_id`، `valid_to`، `reason`، `set_by` | سیاست SoD Tenant |
| `core_security_policies` | `mfa_required_for` (نقش‌ها یا همه)، `external_max_days`، `guest_links_enabled`، `support_approval_required`، `step_up_actions`، `session_max_age`، `ip_allowlist` | کنترل ۱۰ (هماهنگ با SECURITY_ARCHITECTURE) |

### متعلق به ماژول‌های دیگر (این مدل به آن‌ها وابسته است)

| جدول | مالک | استفاده |
|---|---|---|
| `wf_authority_rules` (`subject_type` role / membership، `document_type`، `scope_type`، `scope_id`، `max_amount`، `currency`، `conditions`، `valid_from`، `valid_to`) | workflow | کنترل ۹ |
| `wf_delegations` | workflow | بخش ۸-۳ |
| `doc_share_links` | documents | بخش ۸-۲ |
| `aud_events` (`actor_type`، `actor_id`، `on_behalf_of`، `support_session_id`) | audit | ثبت همه‌ی تغییرات دسترسی و ردها |

## ۱۲. تست‌های خودکار اجباری

| # | تست | شرط پذیرش |
|---|---|---|
| T-01 | **سناریوی ۷** (کاربر محدود به یک پروژه): ۱۰ پروژه، انتساب فقط روی A | فهرست‌ها، جست‌وجو، گزارش، Export و اعلان فقط A؛ خواندن، ویرایش و حذف رکورد B با شناسه‌ی مستقیم ← ۴۰۴؛ ایجاد رکورد با `project_id = B` ← ۴۰۴؛ مالی بدون مجوز ← ۴۰۳؛ با مجوز ولی بدون کلاس ← Mask |
| T-02 | **سناریوی ۸** (چند نقش): مدیر پروژه روی A + مدیر مالی در `company` | مجوزهای مدیر پروژه به B گسترش نمی‌یابد (تست رگرسیون `umEff` بند ۴)؛ اجتماع درست؛ منع فردی در A بر نقش `company` مقدم است؛ خروجی Effective Permission Viewer = خروجی موتور |
| T-03 | **سناریوی ۱۱** (شرکت دیگر) | برای **هر** Endpoint، طبق TENANCY_MODEL بخش ۶: ۴۰۴؛ کلیدهای Cache دو Tenant جدا؛ Snapshot یک Tenant در دیگری بی‌اثر |
| T-04 | **بازپخش LEGACY_ACCESS_TEST**: همان پنج کاربر ساختگی (`pm`، `fin`، `sup`، `emp`، `ext`) با Templateهای معادل، واحدهای A، B و یک Org Unit به‌جای دفتر مرکزی | از راه API: `pm` و `sup` و `emp` و `ext` نه B را می‌خوانند، نه حسابداری، نه فهرست نقش‌ها و انتساب‌ها؛ هیچ‌کدام سند دسترسی را نمی‌نویسند؛ `ext` فقط داشبورد و پیشرفت A؛ `fin` حسابداری را می‌بیند |
| T-05 | پوشش Endpoint | هر Route یا `@RequirePermission` دارد یا `@Public` صریح؛ هر کلید در `plat_permissions` هست؛ هر Template فقط کلید موجود دارد (CI) |
| T-06 | مرجع مستقل | تست Property-Based: انتساب‌ها و استثناهای تصادفی؛ موتور اصلی = پیاده‌سازی مرجع ساده |
| T-07 | وضعیت رکورد | ویرایش گزارش تأییدشده، سند ثبت‌شده و دوره‌ی قفل ← ۴۰۹ حتی برای مدیر شرکت |
| T-08 | Approval Authority | تأیید بالای سقف رد یا ارجاع می‌شود؛ تغییر سقف روی اقدام‌های گذشته اثر ندارد (سناریوی ۱۰) |
| T-09 | SoD | هر قاعده‌ی SOD-01 تا SOD-09 یک تست؛ مدیر شرکت مستثنا نیست؛ `single-actor` فقط با دلیل و Audit؛ SOD-05 تحت `single-actor` هم رد می‌شود |
| T-10 | جانشینی | خارج از بازه (زمان سرور) رد؛ جانشین درخواست خودش را تأیید نمی‌کند؛ لغو، اقدام گذشته را باطل نمی‌کند (D-72)؛ بالای سقف اصیل رد |
| T-11 | دسترسی موقت | پس از `valid_to` بدون اجرای Job، درخواست بعدی رد می‌شود |
| T-12 | داده‌ی حساس | Mask در API، Export، چاپ، جست‌وجو، اعلان و Diff Audit؛ Endpoint پروژه هرگز حقوق فرد را برنمی‌گرداند (BL-062)؛ حساب بانکی `pending` در پرداخت قابل انتخاب نیست |
| T-13 | بیرونی و مهمان | انتساب Scope `company` به عضو بیرونی رد؛ `partner-bound` رکورد پیمانکار دیگر را ۴۰۴ می‌دهد؛ پیوند مهمان پس از انقضا یا لغو ۴۰۴ |
| T-14 | Support Access | بدون جلسه هیچ داده‌ای؛ جلسه‌ی فقط‌خواندنی نمی‌نویسد؛ پس از انقضا یا لغو رد؛ همه‌ی اقدام‌ها در Audit مشتری |
| T-15 | Entitlement | ماژول غیرفعال: مجوزها بی‌اثر، انتساب‌ها باقی؛ فعال‌سازی دوباره بدون تنظیم؛ اشتراک `suspended` فقط خواندن (سناریوهای ۵ و ۶) |
| T-16 | Cache | تغییر نقش از درخواست بعدی اثر دارد؛ Redis قطع ← نتیجه‌ی درست از پایگاه داده، نه Fail Open |

## ۱۳. نگاشت رفتار نسخه‌ی قدیمی به هدف

اقدام‌ها طبق Master Prompt ۳: Keep / Refactor / Migrate / Extend / Rebuild.

| رفتار قدیمی (منبع) | اقدام | هدف | حذف قابلیت؟ |
|---|---|---|---|
| همه‌ی کنترل‌ها فقط در مرورگر (PERMISSION_MATRIX؛ D-30؛ R-02) | Rebuild | بخش ۳ | خیر |
| نسل ۱ `editor` / `field` / `viewer`؛ «بی‌نقش‌ها با نوع دسترسی قدیمی» | Migrate | ترکیب Templateها در انتقال؛ دو مدل موازی در محصول جدید نیست | خیر |
| نسل ۲ `ACC_JOBS` (سمت + صفحه‌ها + دسته‌های محرمانه) | Refactor | Template با کلاس‌های داده؛ «سمت» عنوان شغلی در Core/HR، جدا از دسترسی (H-47) | خیر |
| نسل ۳ `um.js`: نقش سفارشی، عملیات هر ماژول، محدوده، اجازه و منع اختصاصی | Keep (مفهوم) + Rebuild (اجرا) | بخش ۲ و ۴ | خیر |
| ۱۱ عملیات `v c e d s a r b f x p` | Keep + Extend | `view create edit delete submit approve reject return forward export print` + عملیات ۱۳-۴ | خیر |
| هر مجوز `v` را هم می‌دهد | Keep | `edit` و بالاتر `view` همان منبع و Scope را ضمنی دارد | خیر |
| مجوزهای حساس از مشاهده یا ویرایش نتیجه نمی‌شوند (BL-061) | Keep | P-6 | خیر |
| محدوده‌ی `all` / `mine` / `sel`؛ «واحد» = پروژه یا دفتر مرکزی | Refactor | `company` / `binding = member-of` / انتساب‌های ثابت؛ دفتر مرکزی = Org Unit (ADR-005) | خیر |
| محدوده = گسترده‌ترین محدوده‌ی نقش‌ها (`umEff` بند ۴) | Rebuild | Scope هر انتساب (P-3)؛ در انتقال، هر نقش با همان محدوده‌ی مؤثر قدیمی منتقل می‌شود تا دسترسی کسی کم نشود؛ پیشنهاد ثبت ردیف تازه در DEVIATION_REGISTER | خیر |
| دسته‌های محرمانه `c b s t w f` و `xcf` | Keep + Extend | Data Classهای بخش ۷ + شناسه‌ی شخصی و حساب بانکی | خیر |
| نبود `cf` = بدون محدودیت | Rebuild | Deny by Default؛ کاربر منتقل‌شده‌ی بدون `cf` همه‌ی کلاس‌ها را صریح می‌گیرد | خیر (تغییر پیش‌فرض) |
| مالک (`S.me.owner`) از همه‌ی کنترل‌ها مستثناست | Rebuild | `company-admin` با همه‌ی مجوزهای مدیریتی، ولی مشمول SoD و کلاس حساس صریح | **نیازمند تأیید مالک** (حذف معافیت از SoD) |
| `WF_OWN_ONLY`: همه‌ی مراحل به مالک، تأیید خودکار درخواست مالک | Rebuild (D-70) | الگوی گردش کار «همه‌ی مراحل ← مدیر شرکت» قابل تعریف است، ولی تأیید خودکار درخواست خود فقط با `single-actor` | **نیازمند تأیید مالک** (تأیید خودکار بدون سیاست) |
| معافیت مدیر از «پرداخت‌کننده ≠ درخواست‌کننده» (07:24098) و از تأیید گزارش خود (07:5339) | Rebuild | SOD-03 و SOD-06 بدون معافیت؛ جایگزین: `single-actor` | **نیازمند تأیید مالک** |
| خودتأییدی غیرمالی وقتی تأییدکننده‌ی دیگری نیست (07:32231) | Refactor | فقط با `single-actor` | **نیازمند تأیید مالک** (پیش‌فرض خاموش) |
| مالک گزارش ارسالی را در مسیر نویسنده ویرایش می‌کند (07:26947-26957) | Refactor | مجوز `site.daily-report.edit-others` با نسخه‌ی تازه و Audit | خیر |
| فرد فقط گزارش‌دهنده / تأییدکننده (`rp`، `ap`) فقط صفحه‌ی گزارش را می‌بیند | Keep | Template `site-reporter` | خیر |
| نقش‌های گردش کار در `acl.wfr` برای هر پروژه یا کل شرکت (`_c`) | Migrate | انتساب نقش با Scope پروژه یا `company`؛ گروه مرحله در WORKFLOW_ENGINE | خیر |
| مرجع `pm`/`sup` فقط اگر همان پروژه باز باشد (workflow_and_forms بخش ۲) | Rebuild | حل در سرور با Scope رکورد | خیر (رفع ایراد) |
| آستانه‌های `th.A` / `th.B` در الگو | Refactor | Approval Authority جدا (بخش ۵) | خیر |
| جانشینی (`wfg`) | Keep + Extend | بخش ۸-۳ | خیر |
| `p2pEd()` یک مجوز برای کل زنجیره‌ی خرید و پرداخت | Rebuild | مجوزهای جدا + SOD-04 | خیر (نقش‌های منتقل‌شده همه را می‌گیرند تا کار کسی متوقف نشود) |
| تغییر آزاد اطلاعات بانکی تأمین‌کننده | Rebuild | تأیید دوم (بخش ۷) | خیر |
| `akCan` برای ثبت حسابداری (نقش `ceo`/`hq` یا همه‌ی مجوزها) | Refactor | `finance.voucher.post` + SOD-02 | خیر |
| `stfp`، `hrw`، `bk` فقط برای ویرایشگران (قاعده‌ی پایگاه داده) | Rebuild | کلاس‌های `hr.*` با رمزنگاری | خیر |
| نوشتن «هر کس فقط مسیر خودش» (`u/<uid>/…`) | Refactor | Scope `own` و ستون‌های مالکیت | خیر |
| سند کامل دسترسی (`acl/v1`) برای همه خواندنی و در شبیه‌ساز قابل نوشتن (LEGACY_ACCESS_TEST) | Rebuild | فقط `company-core.role.view` / `.manage`؛ هر کاربر فقط دسترسی خودش را می‌بیند | خیر (رفع ایراد امنیتی) |
| `acl.log` سوابق تغییر | Migrate | `aud_events` | خیر |
| ۱۳ نقش پیشنهادی (`umTpl`) و نوع افراد (`UM_TYP`) | Keep + Extend | بخش ۶-۲ و ۸-۱ | خیر |
| دسترسی تنخواه «دفتر مرکزی» فقط از مالک و jobهای `hq`، `hqa`، `ceo` (workflow_and_forms بخش ۸) | Refactor | مجوز `finance.petty-cash.*` در Scope مناسب؛ «دفتر مرکزی» شرط Org Unit (H-04) | خیر |

## ۱۴. هماهنگی لازم با سندهای هم‌زمان

| سند | آنچه باید با این مدل یکی باشد |
|---|---|
| WORKFLOW_ENGINE | اقدام = گروه مرحله + مجوز `…approve` در Scope + Authority + SoD؛ مالکیت `wf_authority_rules` و `wf_delegations`؛ قواعد جانشینی بخش ۸-۳؛ حداقل مرحله‌ی حذف‌ناپذیر برای تغییر اطلاعات بانکی؛ اعتبار اقدام در لحظه‌ی انجام |
| SUBSCRIPTION_MODEL | وضعیت‌های اشتراک طبق SUBSCRIPTION_MODEL (`suspended` = فقط خواندن)؛ `core_module_activations`؛ رویداد تغییر Entitlement برای افزایش `authz:gen`؛ آیا عضو بیرونی و Support Principal در سقف کاربر شمرده می‌شوند |
| API_STRATEGY | ۴۰۴ برای خارج از Scope (همانند Tenant دیگر)؛ ۴۰۳ با انواع `permission-denied`، `module-not-entitled`، `approval-authority-exceeded`، `sod-violation`؛ ۴۰۹ `invalid-state`؛ ۴۰۱ `step-up-required`؛ قالب فیلد Mask‌شده؛ `GET /api/v1/company-core/me/access` |
| SECURITY_ARCHITECTURE | Step-up MFA برای اقدام‌های فهرست‌شده؛ رمزنگاری سطح برنامه و Blind Index برای `hr.personal-id` و حساب‌های بانکی؛ `core_security_policies` |
| DATA_MODEL | جدول‌های بخش ۱۱؛ ستون‌های Scope و مالکیت روی هر جدول تجاری؛ ایندکس‌های `(tenant_id, project_id)` و `(tenant_id, org_unit_id)` |

## ۱۵. پرسش‌های باز برای مالک

> **تصمیم (ADR-012، ۱۴۰۵/۰۹/۰۵):** مالک پیشنهادهای این بخش را پذیرفت. هر جا پیش‌فرض پیشنهادی آمده، همان اجرا می‌شود؛ تصمیم صریح موارد بدون پیش‌فرض و مواردی که هنوز با مالک یا کارشناس است در [DECISION_LOG](../../DECISION_LOG.md) ADR-012.

1. **منع صریح:** فقط به‌صورت استثنای فردی (پیشنهاد) یا داخل نقش هم؟
2. **مدیر شرکت و داده‌ی حساس:** آیا `company-admin` به‌طور پیش‌فرض حقوق، کد ملی و حساب بانکی را ببیند؟ پیشنهاد: نه؛ می‌تواند به خودش بدهد، با Audit و اعلان به مدیران دیگر (SOD-08). آیا «تأیید مدیر دوم» اجباری شود؟
3. **شرکت‌های کوچک:** حذف معافیت مالک و مدیر از SoD و تأیید خودکار حالت «فقط مالک» را تأیید می‌کنید، با جایگزین سیاست `single-actor`؟ (ردیف‌های «نیازمند تأیید مالک» بخش ۱۳)
4. **Break-Glass:** دسترسی اضطراری پلتفرم بدون تأیید مشتری (مثلاً در حادثه‌ی امنیتی) مجاز باشد؟
5. **کاربران بیرونی:** حداکثر اعتبار پیش‌فرض (پیشنهاد ۱۲ ماه)؟ در سقف کاربران اشتراک شمرده شوند؟
6. **Approval Authority پیش‌فرض:** Template بدون سقف = بدون اختیار تأیید مالی (پیشنهاد)، یا سقف‌های نمونه در Onboarding؟
7. **Maker-Checker سند حسابداری دستی (SOD-02):** پیش‌فرض روشن باشد؟ نسخه‌ی قدیمی چنین تأییدی ندارد.
8. **مدیر مالی و حقوق:** نقش قدیمی مدیر مالی دسته‌ی `w` (حقوق) را دارد. در Template هدف حفظ شود (پیشنهاد فعلی ماتریس) یا فقط سند تجمیعی حقوق را ببیند؟
9. **به‌روزرسانی Template:** نقش ویرایش‌نشده خودکار به‌روز شود (پیشنهاد) یا همیشه با تأیید مدیر شرکت؟
10. **پیوند مهمان:** پیش‌فرض روشن یا خاموش؟
