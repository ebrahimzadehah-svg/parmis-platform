# مدل اشتراک و Entitlement (Subscription & Entitlement Model)

- **وضعیت:** **تأییدشده** با تصمیم‌های ADR-012 (۱۴۰۵/۰۹/۰۵)؛ جزئیات هر ماژول در طراحی تفصیلی همان ماژول کامل می‌شود
- **مبنا:** Master Prompt بندهای ۴، ۷، ۸، ۱۳-۶، ۱۵، ۱۷، ۲۳ و ۲۸ (سناریوهای ۱ تا ۶)؛ ADR-001، ADR-003، ADR-005، ADR-006، ADR-007، ADR-011؛ [CONVENTIONS](CONVENTIONS.md)؛ [ARCHITECTURE_BLUEPRINT](ARCHITECTURE_BLUEPRINT.md) بخش ۳-۳؛ [TENANCY_MODEL](TENANCY_MODEL.md)؛ [TARGET_STRUCTURE](../target/TARGET_STRUCTURE.md)؛ [HOSTING_ASSESSMENT](../../HOSTING_ASSESSMENT.md)
- **ماژول مالک:** `platform` (پیشوند جدول `plat_`)
- **نسخه‌ی قدیمی:** در خروجی‌های Phase 0 هیچ سازوکار اشتراک، مجوز فروش یا محدودیت مصرف ثبت نشده است؛ این طراحی کاملاً تازه است و Golden Master ندارد.

## ۰. تصمیم‌های کلیدی (خلاصه)

| # | تصمیم | دلیل |
|---|---|---|
| S-1 | **Company Core و سرویس‌های مشترک همیشه در Entitlement هستند** و قابل حذف نیستند؛ فقط ماژول‌های تجاری فروخته می‌شوند | ADR-005، ADR-006 |
| S-2 | مدل قیمت: **سطح (Tier) × ماژول‌های انتخابی + بسته‌ها + Add-on**؛ کاربر و پروژه **محدودیت** سطح‌اند، نه محور اصلی قیمت | بخش ۱-۳ |
| S-3 | وضعیت Tenant و وضعیت اشتراک **دو چیز جدا**ند (گام ۱ و ۲ بند ۱۳-۶) | تعلیق امنیتی با بدهی فرق دارد |
| S-4 | Entitlement یک **Snapshot نسخه‌دار** است که از اقلام اشتراک + Override مالک + Feature Flag محاسبه و Cache می‌شود؛ Guard سمت سرور، پیش‌فرض رد | بند ۱۳-۶ |
| S-5 | غیرفعال شدن ماژول **هرگز داده را حذف نمی‌کند**: فقط‌خواندنی ← پنهان (قابل Export و بازگشت فوری) | بند ۸-۳، CONVENTIONS بند ۲ «حذف» |
| S-6 | صورتحساب در شروع **دستی** است (حواله‌ی بانکی، صدور فاکتور در Console)؛ درگاه پرداخت پشت رابط `PaymentProvider` و **فقط با تأیید مالک** فعال می‌شود | بند ۲۳، ADR-008 بند ۵ |
| S-7 | Demo یک **Deployment جدا** (پایگاه داده، فایل، هویت و رمزهای جدا) با همان نسخه‌ی برنامه و داده‌ی کاملاً ساختگی است | بند ۷، ADR-001، ADR-003 |
| S-8 | جدول‌های `plat_` در **Control Plane** (پایگاه داده‌ی مشترک) می‌مانند، حتی برای Tenant با پایگاه داده‌ی اختصاصی | ADR-011 |

## ۱. کاتالوگ

> **به‌روزرسانی ADR-029 (۱۴۰۵/۰۹/۰۶):** اجزای کاتالوگ و بسته‌ها اکنون طبق [PRODUCT_ARCHITECTURE](../strategy/PRODUCT_ARCHITECTURE.md) است: خانواده‌ی محصول، ماژول تکی، Suite، بسته‌ی صنعتی و سفارشی، Feature تکی (مثلاً فقط HAZOP)، Trial هر قلم. جدول بسته‌های ۱-۲ زیر فقط سابقه است؛ بسته‌ها داده‌اند و مالک در Console می‌سازد. وضعیت انتشار: `planned`، `coming-soon`، `beta`، `ga`، `retired`.

### ۱-۱. اجزای کاتالوگ

| جزء | تعریف | نمونه | Entitlement حاصل |
|---|---|---|---|
| **Module** | ماژول تجاری قابل فروش مستقل (Blueprint ۳-۳) | `finance`، `hse-quality` | کلید ماژول، مثل `finance` |
| **Plan (Tier)** | سطح خدمت: محدودیت‌ها، امکانات پیشرفته‌ی پلتفرم، سطح پشتیبانی، مدت | Starter، Business، Enterprise (نام‌ها از Console قابل تغییر، بند ۸-۳) | محدودیت‌ها + کلیدهایی مثل `platform:sso` |
| **Bundle (Suite)** | مجموعه‌ی ازپیش‌تعریف‌شده‌ی ماژول‌ها با قیمت جدا | پایین‌تر | همه‌ی ماژول‌های بسته |
| **Full Suite** | Bundle ویژه با همه‌ی ماژول‌ها و پرچم `includes_future_modules` | — | همه‌ی ماژول‌های GA (بند ۴: نرم‌افزار جدا نیست) |
| **Add-on** | افزایش محدودیت یا ویژگی جدا | +۱۰ کاربر، +۵ پروژه، +۵۰ GB، Legal Entity اضافه، `finance:multi-currency`، پایگاه داده‌ی اختصاصی | افزایش Limit یا کلید Feature |
| **Custom Plan** | قرارداد Enterprise با اقلام و قیمت توافقی | — | هر ترکیب |

ماژول‌های فعلی قابل فروش: `project-controls`، `site`، `engineering`، `procurement`، `contracts`، `subcontracts`، `finance`، `hr`، `equipment`، `hse-quality`، `correspondence`، `company-management`. Core (`company-core`) و سرویس‌های مشترک (`workflow`، `documents`، `numbering`، …) جزو کاتالوگ فروش نیستند ولی مصرف ذخیره‌سازی آن‌ها محدودیت دارد.

### ۱-۲. بسته‌های پیشنهادی (ترکیب‌ها و نام‌ها تصمیم مالک است)

| بسته | ماژول‌ها | منطق ترکیب (از Blueprint بخش ۵) |
|---|---|---|
| Project Delivery | `project-controls`، `site`، `engineering` | جریان `site.report.approved` ← پیشرفت |
| Commercial | `contracts`، `subcontracts`، `procurement` | قرارداد، پیمانکار جزء، خرید |
| Finance & Admin | `finance`، `hr`، `equipment` | سند خودکار حقوق و کارکرد ماشین |
| Field Safety & Quality | `hse-quality`، `site` | شاخص ایمنی و IR از کارگاه |
| Full Suite | همه + ماژول‌های آینده | — |

قاعده: بسته فقط **فهرست اقلام** است؛ هیچ کدی به نام بسته وابسته نیست. Entitlement همیشه به کلید ماژول محاسبه می‌شود.

### ۱-۳. محورهای قیمت و پیشنهاد

**نمونه‌های بین‌المللی (شاخص و از دانش عمومی؛ پیش از استفاده در صفحه‌ی Pricing باید از منبع رسمی بررسی شود):**

| محصول | الگوی رایج قیمت | درس برای پارمیس |
|---|---|---|
| Procore | بسته‌های محصول با قیمت بر پایه‌ی حجم سالانه‌ی ساخت (ACV)؛ **کاربر نامحدود**؛ قرارداد سالانه و فروش مشاوره‌ای | کاربر نامحدود یا ارزان برای کارگاه، پذیرش را بالا می‌برد |
| Autodesk Construction Cloud | اشتراک به‌ازای کاربر برای Docs و Build، با گزینه‌ی کاربر نامحدود در قرارداد بزرگ؛ محصول بالاتر محصول پایه را دربرمی‌گیرد | بسته‌ی بالاتر شامل پایه؛ Enterprise با قرارداد |
| Odoo | قیمت به‌ازای کاربر در ماه که همه‌ی اپ‌ها را دربرمی‌گیرد؛ دو سطح استاندارد و سفارشی | ساده برای فروش؛ ولی کاربران کم‌مصرف کارگاهی را گران می‌کند |
| Zoho | هر اپ با سطوح Standard/Professional/Enterprise به‌ازای کاربر؛ Zoho One همه‌ی اپ‌ها با تخفیف بزرگ | Tier × اپ + بسته‌ی کامل ارزان‌تر از جمع اجزا |

**پیشنهاد:** قیمت هر اشتراک = هزینه‌ی پایه‌ی سطح (می‌تواند صفر باشد) + جمع قیمت ماژول‌ها یا بسته‌ها **در همان سطح** + Add-onها − تخفیف.

| محور | کاربرد پیشنهادی | دلیل |
|---|---|---|
| Flat به‌ازای ماژول در هر سطح | محور اصلی | فروش مستقل ماژول (بند ۳ اصل ۷)؛ قابل پیش‌بینی |
| به‌ازای کاربر | فقط به‌صورت **سقف سطح + بسته‌ی کاربر اضافه**؛ گزینه‌ی دو نوع کاربر: `full` و `light` (کارگاهی یا فقط تأییدکننده) | قیمت محض به‌ازای کاربر، استفاده‌ی کارگاه را محدود می‌کند (درس Procore) |
| به‌ازای پروژه | فقط **سقف پروژه‌های فعال** | ماژول‌های Hybrid بدون پروژه کار می‌کنند (ADR-006)؛ قیمت پروژه‌ای برای آن‌ها ناعادلانه است |
| ذخیره‌سازی | سقف سطح + Add-on | هزینه‌ی واقعی زیرساخت |
| ACV یا قرارداد سفارشی | فقط Custom Plan در Enterprise | اندازه‌گیری‌اش قابل راستی‌آزمایی نیست |
| ماهانه یا سالانه | هر دو؛ سالانه با تخفیف | بند ۲۳ |

### ۱-۴. سطح‌ها و محدودیت‌ها (همه‌ی اعداد Placeholder)

| مورد | Starter | Business | Enterprise |
|---|---|---|---|
| کاربر `full` شامل | `[U1]` | `[U2]` | توافقی |
| کاربر `light` شامل | `[L1]` | `[L2]` | توافقی |
| پروژه‌ی فعال | `[P1]` | `[P2]` | توافقی یا نامحدود |
| ذخیره‌سازی | `[S1] GB` | `[S2] GB` | توافقی |
| Legal Entity | ۱ | `[E2]` | توافقی |
| سقف درخواست API در روز | — | `[A2]` | توافقی |
| امکانات پلتفرم | پایه | + `platform:api-access` | + `platform:sso`، `platform:dedicated-db`، نگهداری طولانی‌تر Audit |
| پشتیبانی | ایمیل | ایمیل + زمان پاسخ تعهدی | مدیر حساب |
| قیمت پایه و قیمت هر ماژول | `[تصمیم مالک]` | `[تصمیم مالک]` | قرارداد |

کلیدها طبق CONVENTIONS بند ۳ (`<module>` یا `<module>:<feature>`)؛ امکانات سطح پلتفرم با پیشوند `platform:`. کلیدهای محدودیت (Limit) فهرست جدا دارند: `users_full`، `users_light`، `active_projects`، `storage_bytes`، `max_file_bytes`، `legal_entities`، `api_requests_daily`.

### ۱-۵. نسخه‌داری کاتالوگ

هر Plan، Bundle، Module و Add-on **نسخه** دارد (`plat_catalog_item_versions`). تغییر قیمت یا محتوا = نسخه‌ی تازه؛ اشتراک‌های موجود روی نسخه‌ی قبلی می‌مانند (Grandfathering) تا تمدید یا مهاجرت صریح. قیمت هر قلم اشتراک هنگام خرید **Snapshot** می‌شود.

## ۲. چرخه‌ی عمر

### ۲-۱. وضعیت Tenant (گام ۱ بند ۱۳-۶)

| وضعیت | معنی | ورود |
|---|---|---|
| `provisioning` | در حال ساخت (بخش ۶) | ثبت‌نام یا Wizard |
| `active` | عادی | پایان Provisioning |
| `locked` | تعلیق توسط مالک به دلیل امنیتی، حقوقی یا سوءاستفاده؛ مستقل از پرداخت | فقط کاربر پلتفرم با دلیل؛ همه‌ی نشست‌ها باطل می‌شوند |
| `offboarding` | اشتراک پایان یافته؛ دوره‌ی نگهداری و Export | پایان `cancelled` |
| `deleted` | داده پاک شده؛ فقط ردیف Registry و Audit می‌ماند | پایان دوره‌ی نگهداری + تأیید |

### ۲-۲. وضعیت اشتراک (گام ۲) و توانایی کاربران

| وضعیت | ورود (Placeholder روزها) | Access Mode | ورود به سیستم | خواندن | نوشتن و تأیید | افزودن کاربر، ماژول، پروژه | Export | صفحه‌ی صورتحساب (مدیر شرکت) | کار زمان‌بندی‌شده |
|---|---|---|---|---|---|---|---|---|---|
| `trialing` | ساخت Tenant آزمایشی؛ `[T]` روز | `full` | ✔ | ✔ | ✔ | ✔ تا سقف آزمایشی | ✔ | ✔ + تبدیل به پولی | ✔ |
| `active` | پرداخت یا فعال‌سازی دستی | `full` | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `past_due` | فاکتور تا سررسید پرداخت نشده | `full` + هشدار به مدیر | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ |
| `grace` | `[G1]` روز پس از سررسید (پیشنهاد ۷) | `restricted` | ✔ با بنر برای همه | ✔ | ✔ | ✘ | ✔ | ✔ | ✔ |
| `suspended` | `[G2]` روز پس از سررسید (پیشنهاد ۲۱)، یا پایان آزمایش بدون تبدیل | `read_only` | ✔ | ✔ | ✘ | ✘ | ✔ | ✔ + پرداخت و فعال‌سازی مجدد | ✘ (جز Export) |
| `cancelled` | لغو در پایان دوره، عدم تمدید، یا `[G3]` روز در `suspended` | `export_only` | فقط مدیر شرکت | ✘ | ✘ | ✘ | ✔ | ✔ فعال‌سازی مجدد | ✘ |

پس از `cancelled`، Tenant به `offboarding` می‌رود: نگهداری داده به مدت `[R]` روز (پرسش باز) ← اطلاع‌رسانی `[R-14]` و `[R-3]` روز پیش از حذف ← حذف با تأیید کاربر پلتفرم ← گواهی حذف. یادآوری: پشتیبان‌ها تا پایان چرخه‌ی پشتیبان خود باقی‌اند و این باید در Terms ذکر شود.

**قواعد مشترک:**
- `locked` بر همه‌چیز مقدم است: Access Mode = `none`؛ فقط صفحه‌ی اطلاع‌رسانی.
- همیشه مجاز (جز `deleted`): پروفایل، رمز و MFA کاربر (`identity` سطح پلتفرم است)، صفحه‌ی صورتحساب برای مدیر شرکت، Export کامل برای مدیر شرکت (Master Prompt بند ۸-۱).
- در `read_only` رویدادهای Outbox که پیش از تعلیق ثبت شده‌اند **پردازش می‌شوند** (نتیجه‌ی نوشتن‌های قبلی‌اند)؛ ولی کارهای تجاری زمان‌بندی‌شده (مثل اسناد تکرارشونده، Escalation گردش کار) متوقف و مهلت‌های گردش کار منجمد می‌شوند.
- بازگشت از `grace`/`suspended`/`cancelled` به `active` با ثبت پرداخت یا فعال‌سازی دستی، **بدون** هیچ انتقال یا بازسازی داده.

### ۲-۳. تغییرات میان دوره

| تغییر | زمان اثر پیش‌فرض | اثر مالی | Entitlement |
|---|---|---|---|
| Upgrade سطح یا افزودن ماژول، بسته، Add-on | فوری | Proration تا پایان دوره‌ی جاری | فوری |
| Downgrade سطح یا حذف ماژول | پایان دوره (`cancel_at_period_end` برای قلم) | بدون استرداد، مگر Override مالک (یادداشت اعتباری) | تا پایان دوره کامل؛ سپس بخش ۳-۵ |
| کاهش محدودیت زیر مصرف فعلی | پایان دوره | — | وضعیت **Over-Limit**: ساخت مورد جدید ممنوع؛ هیچ داده‌ای حذف نمی‌شود |
| تغییر ماهانه به سالانه | فوری با اعتبار مانده | Proration | — |
| سالانه به ماهانه | پایان دوره | — | — |
| تمدید | `auto_renew` پیش‌فرض روشن؛ فاکتور تمدید `[30]` روز (سالانه) یا `[7]` روز (ماهانه) پیش از پایان | فاکتور دوره‌ی بعد | بدون تغییر |

**فرمول Proration:** `مبلغ = قیمت واحد Snapshot × تعداد × (روزهای باقی‌مانده ÷ روزهای کل دوره)` با decimal.js؛ گرد کردن فقط در سطح هر ردیف فاکتور به واحد خرد ارز (CONVENTIONS بند ۲، پول). در صورتحساب دستی، `proration_mode` حساب صورتحساب تعیین می‌کند که فاکتور الحاقی فوری صادر شود یا ردیف به فاکتور بعدی افزوده شود.

## ۳. Entitlement

### ۳-۱. محاسبه

```
ورودی‌ها                                       خروجی: Entitlement Snapshot (نسخه‌دار)
plat_tenants.status ──────────────┐            { tenant, version, computed_at,
plat_subscriptions.status ────────┤              access_mode: full|restricted|read_only|export_only|none,
plat_subscription_items (فعال) ───┼─► Resolver ─► modules: { finance: {state: enabled, source: bundle:…}, … },
  └ محتوای نسخه‌ی کاتالوگ         │              features: ['finance:multi-currency', 'platform:sso'],
plat_entitlement_overrides ───────┤              limits: { users_full: 25, storage_bytes: …, … },
plat_feature_flags (+قواعد) ──────┤              flags: ['site.offline-mode'] }
Manifest ماژول‌ها (وابستگی‌ها) ───┘
```

ترتیب Resolver:
1. پایه: `company-core` و سرویس‌های مشترک همیشه `enabled`.
2. اجتماع اقلام فعال اشتراک (Plan، Bundle، Module، Add-on) در لحظه‌ی محاسبه (`effective_from ≤ now < effective_to`).
3. اعمال Overrideهای معتبر مالک (`grant`، `revoke`، `set_limit`) با دلیل و تاریخ انقضا؛ Override همیشه بر اقلام مقدم است و در Audit ثبت می‌شود.
4. کلید Feature فقط اگر ماژولش Entitled باشد معتبر است؛ ماژول فقط اگر `availability` آن در کاتالوگ `retired` نباشد.
5. بررسی بسته بودن وابستگی‌های اجباری (بخش ۳-۴)؛ ماژولی که وابستگی اجباری‌اش نیست، `blocked_dependency` می‌شود و هشدار به Console می‌رود (نباید رخ دهد چون هنگام تغییر جلویش گرفته می‌شود).
6. حالت ماژول‌های حذف‌شده (`read_only` یا `hidden`) از سابقه‌ی اقلام.
7. `access_mode` از جدول ۲-۲.
8. **Feature Flag جدا از Entitlement است:** Entitlement = «خریده است»؛ Flag = «امکان منتشر شده است» (Rollout، Beta، Kill Switch). اثر نهایی = هر دو. Flag هرگز ماژول خریده‌نشده را باز نمی‌کند.

### ۳-۲. ذخیره و Cache

| لایه | سازوکار |
|---|---|
| منبع | `plat_entitlement_snapshots` (آخرین نسخه برای هر Tenant + تاریخچه) |
| Cache مشترک | Redis با کلید `t:<tenant_id>:ent` (پیشوند TENANCY_MODEL بخش ۴) و کلید کوچک نسخه `t:<tenant_id>:ent:v` |
| Cache درون‌فرایندی | حداکثر ۳۰ ثانیه، با مقایسه‌ی نسخه از Redis در هر درخواست |
| بازمحاسبه | در همان تراکنش هر تغییر اشتراک، Override، وضعیت یا Flag؛ و کار زمان‌بندی‌شده‌ی `platform.subscription-tick` (Cron سرویس `jobs`، هر ۵ دقیقه) برای مرزهای زمانی (پایان آزمایش، سررسید، پایان دوره، انقضای Override) |
| خطا | نبود Snapshot یا خطای Redis ← خواندن از پایگاه داده؛ نبود هر دو ← **رد** (Fail Closed، بند ۱۳-۶) |
| موارد فوری | `locked` علاوه بر Snapshot، نشست‌های Tenant را باطل می‌کند (SECURITY_ARCHITECTURE) |

### ۳-۳. بررسی در ترتیب کنترل دسترسی (گام‌های ۱ تا ۴ بند ۱۳-۶)

| گام | بررسی | منبع | پاسخ رد (RFC 9457) |
|---|---|---|---|
| ۱ | Tenant فعال | `access_mode ≠ none` | `403` نوع `tenant-suspended` |
| ۲ | اشتراک اجازه‌ی این نوع عمل را می‌دهد | `access_mode` × نوع عمل (`read`/`write`/`expand`/`export`) | `403` نوع `subscription-inactive` (`export_only`)، یا دو نوع دقیق‌تر پیشنهادی `subscription-read-only` و `subscription-restricted` |
| ۳ | ماژول خریداری‌شده و فعال | `modules[m].state` (`read_only` فقط عمل `read` و `export`) | `403` نوع `module-not-entitled` |
| ۴ | ماژول در Scope مورد نظر فعال است | تنظیم مدیر شرکت در `company-core` (فعال‌سازی ماژول خریداری‌شده برای Legal Entity، Org Unit یا پروژه‌ی مشخص) | `403` نوع `module-not-enabled-in-scope` |
| ۵ تا ۱۰ | عضویت، نقش، Scope، وضعیت رکورد، Approval Authority، سیاست امنیتی | PERMISSION_MODEL | — |

پیاده‌سازی: Guard سراسری NestJS پس از تعیین Tenant از نشست. هر Endpoint در شیء تعریف خود (API_STRATEGY، `@Endpoint(...)`) فیلد `entitlement` (`'finance'` یا `'finance:multi-currency'`) و نوع عمل `op` (پیش‌فرض: `GET` = `read`، بقیه = `write`؛ ساخت کاربر، پروژه یا Legal Entity = `expand`) دارد و `EntitlementGuard` همان را می‌خواند. **Route بدون متادیتا در CI شکست می‌خورد** (مثل Scope اجباری Data Access). همین بررسی در مصرف‌کننده‌ی رویداد و کار پس‌زمینه انجام می‌شود: مصرف‌کننده‌ی ماژولِ Entitled نشده رویداد را نادیده می‌گیرد و فقط شناسه‌اش را ثبت می‌کند. منو و Module Launcher از همان Snapshot ساخته می‌شوند ولی کنترل امنیتی نیستند.

### ۳-۴. حل وابستگی هنگام فعال یا غیرفعال کردن

Manifest هر ماژول (Blueprint ۱ بند ۴) بخش Entitlement دارد:

```ts
entitlement: {
  key: 'procurement',
  features: [],                                   // مثل 'finance:multi-currency' در finance
  requires: ['company-core'],                     // اجباری
  optional: [{ module: 'finance', fallback: 'فقط تا رسید؛ بدون تعهد، فاکتور و پرداخت' }],
  onEnable: 'procurement.entitlement.enable',     // تنظیمات پیش‌فرض، الگوی نقش، Backfill اختیاری
  limitsConsumed: ['storage_bytes'],
}
```

| عمل | وابستگی اجباری | وابستگی اختیاری |
|---|---|---|
| فعال کردن X | اگر پیش‌نیاز Entitled نیست ← **مسدود** با فهرست کمبودها؛ Console پیشنهاد افزودن هم‌زمان می‌دهد | مجاز؛ X در حالت جایگزین کار می‌کند؛ رابط «با افزودن Y این ارتباط خودکار می‌شود» را نشان می‌دهد |
| غیرفعال کردن Y | اگر ماژول فعالی Y را اجباری لازم دارد ← **مسدود** (مگر هر دو با هم) | مجاز، پس از **پیش‌نمایش اثر**: فهرست ارتباط‌هایی که به حالت جایگزین می‌روند (از ستون fallback Manifest) |
| `company-core` | هرگز غیرفعال نمی‌شود | — |

طبق Blueprint ۳-۳ امروز همه‌ی ماژول‌های تجاری فقط به Core وابستگی اجباری دارند و بقیه اختیاری‌اند؛ سازوکار برای ماژول‌های آینده و برای وابستگی Feature به ماژول خودش لازم است. **تست Module Dependency** (TARGET_STRUCTURE بند ۴-۷) برای هر ماژول با Tenant «فقط همان ماژول، صفر پروژه، یک واحد سازمانی» اجرا می‌شود.

### ۳-۵. سرنوشت داده‌ی ماژول غیرفعال

| مرحله | مدت (Placeholder) | رفتار |
|---|---|---|
| `read_only` | از پایان Entitlement تا `[M1]` روز (پیشنهاد ۹۰) | صفحه‌ها با بنر «ماژول غیرفعال»؛ خواندن و Export طبق مجوز؛ هیچ نوشتن، تأیید یا رویداد تازه |
| `hidden` | پس از آن تا پایان عمر Tenant | ماژول در Launcher نیست؛ داده در پایگاه داده **کامل** می‌ماند؛ مدیر شرکت می‌تواند Export بگیرد |
| خرید مجدد | هر زمان | بازگشت فوری به `enabled` بدون هیچ انتقال (بند ۴) |
| حذف داده‌ی یک ماژول | فقط با درخواست صریح مدیر شرکت + تأیید کاربر پلتفرم، و هرگز برای اسناد مالی و تأییدشده (CONVENTIONS) | Audit |

ارجاع‌های ماژول‌های دیگر به داده‌ی ماژول غیرفعال (مثلاً سند مالی ساخته‌شده از صورت‌وضعیت) **نمی‌شکنند**: برچسب Snapshot‌شده نمایش داده می‌شود و پیوند عمیق به پیام «ماژول فعال نیست» می‌رسد. ماژول‌های وابسته‌ی اختیاری به حالت جایگزین می‌روند؛ داده‌ای که قبلاً خودکار وارد شده می‌ماند و از آن پس ورود دستی یا Import باز می‌شود.

### ۳-۶. پوشش سناریوهای ۱ تا ۶ بند ۲۸

| # | سناریو | رفتار طراحی‌شده |
|---|---|---|
| ۱ | فقط یک ماژول (مثلاً `hse-quality`) | Entitlement = Core + HSE. Launcher فقط HSE؛ Project Switcher فقط اگر پروژه‌ای در رجیستر Core باشد (ADR-006). API ماژول‌های دیگر `module-not-entitled`. ارتباط با `site` و `project-controls` در حالت جایگزین |
| ۲ | چند ماژول (مثلاً `procurement` + `finance` + `contracts`) | ارتباط‌های بین ماژول‌های Entitled فعال (`procurement.po.approved` ← تعهد در `finance`)؛ ارتباط با ماژول‌های خریده‌نشده (`project-controls`) جایگزین |
| ۳ | Full Suite | Bundle با `includes_future_modules`؛ همان کد و همان Tenant؛ ماژول تازه‌ی GA با بازمحاسبه‌ی خودکار اضافه می‌شود و رویداد `platform.entitlement.changed` منتشر می‌شود |
| ۴ | افزودن ماژول به اشتراک موجود | تغییر اشتراک ← ردیف Proration ← Snapshot تازه ← رویداد ← `onEnable` ماژول (تنظیمات پیش‌فرض، ثبت مجوزها؛ نقش مدیر شرکت مجوز مدیریت ماژول را خودکار می‌گیرد) ← **Backfill اختیاری** از رابط عمومی ماژول‌های موجود (مثلاً گزارش‌های روزانه‌ی تأییدشده‌ی قبلی به‌عنوان پیشنهاد پیشرفت)، بدون بازنویسی داده‌ی دستی قبلی (بند ۱۵-۳) |
| ۵ | غیرفعال شدن یک ماژول | بررسی وابستگی ← پیش‌نمایش اثر ← در پایان دوره (یا فوری با Override مالک) ← `read_only` ← `hidden`؛ داده محفوظ، Export، بازگشت فوری (بخش ۳-۵) |
| ۶ | پایان اشتراک | `past_due` ← `grace` ← `suspended` (فقط‌خواندنی) ← `cancelled` (فقط Export) ← `offboarding` ← حذف با تأیید؛ یا لغو داوطلبانه در پایان دوره؛ هر مرحله با اعلان به مدیر شرکت و تماس صورتحساب |

## ۴. محدودیت‌ها و اندازه‌گیری مصرف

| محدودیت | شمارش از | سخت یا نرم | نکته |
|---|---|---|---|
| `users_full`، `users_light` | عضویت فعال + دعوت در انتظار (`identity`، `company-core`) | سخت | کاربر غیرفعال شمرده نمی‌شود؛ نوع کاربر ویژگی عضویت است (PERMISSION_MODEL) |
| `active_projects` | پروژه‌های رجیستر Core با وضعیت فعال | سخت | بسته یا بایگانی شمرده نمی‌شود (پرسش باز) |
| `storage_bytes` | سرویس `documents` | نرم تا `[110٪]`، سپس سخت برای بارگذاری | خواندن و دانلود هرگز مسدود نمی‌شود |
| `legal_entities` | Core | سخت | — |
| `max_file_bytes` | اندازه‌ی هر فایل هنگام بارگذاری (`documents`) | سخت (`413`) | سقف هر سطح `[F1/F2/F3] MB`؛ نه بیشتر از سقف فنی API_STRATEGY |
| `api_requests_daily` | دروازه‌ی API | Rate Limit (`429`) | API_STRATEGY |

- **شمارنده:** `plat_usage_counters` با به‌روزرسانی از رویدادها (`identity.membership.activated`، `company-core.project.created`، `documents.file.stored`، …) و **بازشماری شبانه** از منبع حقیقت از طریق رابط عمومی هر ماژول (اختلاف در Console گزارش می‌شود).
- **اعمال محدودیت سخت بدون Race:** ماژول مالک در همان تراکنش ساخت، `quotas.reserve(ctx, 'users_full', 1, trx)` را صدا می‌زند که ردیف شمارنده را با `SELECT … FOR UPDATE` قفل می‌کند (یک پایگاه داده‌ی Control Plane؛ برای Tenant اختصاصی، شمارنده هم در Control Plane است و Reserve پیش از تراکنش ماژول با جبران در صورت شکست انجام می‌شود).
- **هشدار:** ۸۰٪ و ۱۰۰٪ به مدیر شرکت (سرویس `notification`) و در Console؛ پیام Problem نوع `quota-exceeded` (`403`) با کلید محدودیت و راه افزایش.
- **اصل:** محدودیت هرگز باعث حذف، پنهان شدن یا قفل شدن داده‌ی موجود نمی‌شود؛ فقط ساخت مورد تازه را می‌بندد.
- **تاریخچه:** `plat_usage_snapshots` روزانه برای Subscription Analytics و قیمت‌گذاری مبتنی بر مصرف در آینده.

## ۵. سیستم Demo (بند ۷)

| موضوع | طراحی |
|---|---|
| استقرار | **Deployment جدا** با زیردامنه‌ی `demo.` (Blueprint بخش ۲)، پایگاه داده، فضای فایل، پیشوند Redis، هویت کاربران و رمزهای جدا؛ همان Build برنامه‌ی Production. هیچ اعتبارنامه‌ی Production در محیط دمو نیست. ساخت زیردامنه با تأیید مالک (HOSTING_ASSESSMENT) |
| داده | فقط ساختگی، از اسکریپت‌های Seed نسخه‌دار (`demo_seed_version`). نمونه‌ی «نیروگاه ۳ مگاواتی» داده‌ی واقعی است و **استفاده نمی‌شود** (ADR-001، ADR-003). تاریخ‌ها نسبت به لحظه‌ی Reset جابه‌جا می‌شوند تا داشبوردها تازه باشند |
| انواع | (الف) **دموی عمومی مشترک** با انتخاب نقش (مدیر پروژه، حسابدار، مسئول HSE) و Guided Tour؛ (ب) **Sandbox شخصی** برای هر متقاضی از روی الگو، با انقضای `[7]` روز؛ (ج) الگوی **ماژول‌محور** (فقط Entitlement همان ماژول) و **Full Suite** |
| Reset | عمومی: هر `[24]` ساعت و دستی از Console؛ Sandbox: حذف کامل در انقضا. روش: حذف همه‌ی ردیف‌های آن `tenant_id` و بارگذاری دوباره‌ی الگو با کار `jobs` |
| حفاظت | ایمیل و اعلان بیرونی خاموش (فقط به ایمیل تأییدشده‌ی متقاضی)؛ سقف بارگذاری فایل کوچک؛ Rate Limit؛ بدون API Key و Integration؛ سهمیه‌ی ذخیره‌سازی کوچک؛ ضدسوءاستفاده در فرم درخواست |
| Demo در برابر Trial | Demo = داده‌ی ساختگی، هرگز به مشتری واقعی تبدیل نمی‌شود. Trial = Tenant واقعی در Production با `trialing`، با داده‌ی خود مشتری؛ تبدیل به پولی بدون انتقال داده (بند ۴). دکمه‌ی «شروع Trial» در Demo به ثبت‌نام Production می‌رود |

## ۶. Onboarding مشتری (بند ۸-۴)

| گام | انجام | جدول‌ها | خودکار (وب‌سایت) | دستی (Console) |
|---|---|---|---|---|
| ۱. اطلاعات شرکت | نام، نام حقوقی، کشور ثبت، شناسه‌ی مالیاتی (اختیاری در Trial) | `plat_signup_requests` ← `plat_tenants`، `plat_billing_accounts` | فرم + تأیید ایمیل | Wizard |
| ۲. کشور، زبان، منطقه‌ی زمانی | پیش‌فرض‌های Localization | `plat_tenants` | ✔ | ✔ |
| ۳. انتخاب بسته | Plan و دوره | `plat_subscriptions` | Trial از Plan پیش‌فرض | هر Plan، قیمت سفارشی، شرایط پرداخت |
| ۴. انتخاب ماژول‌ها | با حل وابستگی (۳-۴) | `plat_subscription_items` | ✔ | ✔ |
| ۵. محدودیت کاربر و پروژه | از Plan؛ Add-on یا Override | `plat_subscription_items`، `plat_entitlement_overrides` | از Plan | ✔ |
| ۶. مدیر شرکت | ایمیل مدیر | `idn_users` (یا موجود) | خود ثبت‌نام‌کننده | ایمیل واردشده |
| ۷. ایجاد Tenant | ردیف Registry + محل داده | `plat_tenants`، `plat_data_locations` | مشترک | مشترک یا اختصاصی |
| ۸. Company Workspace | فراخوانی رابط `company-core` (پروفایل، Legal Entity اول، تنظیمات) | جدول‌های `core_` | ✔ | ✔ |
| ۹. تنظیمات اولیه | الگوی نقش‌ها، شماره‌گذاری، Workflowهای پیش‌فرض، `onEnable` ماژول‌ها | جدول‌های ماژول‌ها | ✔ | ✔ + Localization Pack |
| ۱۰. دعوت‌نامه | دعوت مدیر | `idn_` | ✔ | ✔ |
| ۱۱. فعال‌سازی | `provisioning` ← `active`؛ Snapshot اول؛ `platform.tenant.activated` | `plat_tenants`، `plat_entitlement_snapshots` | ✔ | ✔ |

- **اجرا به‌شکل Saga با گام‌های Idempotent** (`plat_provisioning_runs`)؛ شکست هر گام قابل تکرار است و Tenant نیمه‌ساخته هرگز `active` نمی‌شود. بدون تغییر کد یا ساخت دستی ساختار پایگاه داده (بند ۸-۴).
- **Enterprise با پایگاه داده‌ی اختصاصی:** `plat_tenants.data_location_id` به یک `plat_data_locations` از نوع `dedicated` اشاره می‌کند (ADR-011). Provisioning روی آن محل Migrationها را اجرا می‌کند؛ جدول‌های `plat_` در Control Plane می‌مانند. ساخت زیرساخت اختصاصی هزینه‌دار است و فقط با تأیید مالک (ADR-008 بند ۵). انتقال بعدی یک Tenant مشترک به اختصاصی با کار Export/Import و تغییر همین اشاره‌گر انجام می‌شود (UUIDv7 قابل ادغام، CONVENTIONS).

## ۷. صورتحساب و پرداخت (بند ۲۳)

| موضوع | طراحی |
|---|---|
| فروشنده | ردیف(های) نهاد صادرکننده‌ی فاکتور (شرکت مالک پلتفرم) در تنظیمات؛ ممکن است بیش از یک نهاد لازم شود (پرسش باز ۴) |
| فاکتور | `plat_invoices` (نوع `invoice` یا `credit_note`) + `plat_invoice_lines`؛ وضعیت: `draft` ← `issued` ← `partially_paid` / `paid`؛ یا `void` فقط برای پیش‌نویس. فاکتور صادرشده **هرگز ویرایش یا حذف نمی‌شود**؛ اصلاح با Credit Note (CONVENTIONS بند ۲). Snapshot مشخصات خریدار و فروشنده روی فاکتور. PDF در `documents` |
| شماره‌گذاری | دنباله‌ی جدا برای هر نهاد فروشنده و سال، بدون شکاف؛ در جدول سطح پلتفرم `plat_number_counters` (سرویس `numbering` مال Tenantهاست؛ DATA_MODEL) |
| ارز | هر حساب صورتحساب یک ارز (ISO 4217)؛ **فهرست قیمت جدا برای هر ارز** در `plat_prices` به‌جای تبدیل لحظه‌ای؛ سرویس `fx` فقط برای گزارش. ریال با کد `IRR` ذخیره می‌شود؛ تومان فقط نمایش |
| مالیات و VAT | `plat_tax_rules` با کلید (کشور فروشنده، کشور خریدار، نوع خریدار B2B/B2C، وجود شناسه‌ی مالیاتی) ← نرخ، نام مالیات، `reverse_charge`، دوره‌ی اعتبار. همه‌ی نرخ‌ها Placeholder و پس از نظر مشاور مالیاتی وارد می‌شوند؛ این سند نتیجه‌ی حقوقی یا مالیاتی نمی‌گیرد |
| پرداخت دستی | کاربر پلتفرم حواله را ثبت می‌کند: مبلغ، ارز، تاریخ، مرجع بانکی، مدرک (فایل) ← `plat_payments` ← تخصیص به فاکتورها (`plat_payment_allocations`) ← بازمحاسبه‌ی وضعیت اشتراک. شماره‌ی حساب بانکی مشتری ذخیره نمی‌شود. تأیید دوم برای مبالغ بالای `[آستانه]` (اختیاری) |
| Dunning | `plat_dunning_policies`: یادآوری `−7`، روز سررسید، `+3`، `+7` (← `grace`)، `+14`، `+21` (← `suspended`) روز (Placeholder)؛ هر اقدام در `plat_dunning_events`؛ ارسال با `notification` به تماس صورتحساب و مدیر شرکت |
| تخفیف و کوپن | `plat_discounts` (درصد کسری یا مبلغ، مدت، شرط) روی اشتراک یا قلم |
| Audit | هر عمل Console (قیمت، Override، ثبت پرداخت، تعلیق، حذف) با کاربر، دلیل، مقدار قبل و بعد در Audit سطح پلتفرم |

**رابط درگاه پرداخت (برای بعد):**

```ts
interface PaymentProvider {
  key: 'manual' | string;                      // امروز فقط 'manual' پیاده‌سازی می‌شود
  createPaymentIntent(invoice: InvoiceRef): Promise<{ redirectUrl?: string; reference: string }>;
  verifyWebhook(headers: Headers, rawBody: Buffer): Promise<ProviderEvent>;   // امضا + Idempotency
  fetchStatus(reference: string): Promise<PaymentStatus>;
  refund(paymentRef: string, amount: Money): Promise<RefundResult>;
}
```

- گزینه‌ها برای ارزیابی (نه انتخاب): یک ارائه‌دهنده‌ی بین‌المللی مانند Stripe و/یا یک درگاه ایرانی متصل به شبکه‌ی پرداخت داخلی. هر کدام فقط پس از تأیید مالک و با حالت `test` ابتدا (`plat_payment_provider_accounts.mode`).
- صفحه‌ی پرداخت میزبانی‌شده‌ی ارائه‌دهنده (Hosted Checkout) تا داده‌ی کارت هرگز از سرور ما نگذرد. رمزها در محیط (ADR-007)، نه در پایگاه داده؛ پایگاه داده فقط ارجاع.
- Webhookها در `plat_provider_webhook_events` با کلید یکتای رویداد ارائه‌دهنده (Idempotent).

## ۸. کارکردهای Platform Owner Console برای اشتراک (بند ۸)

| بخش | کارکرد |
|---|---|
| شرکت‌ها | فهرست و جست‌وجو؛ وضعیت Tenant و اشتراک؛ قفل و رفع قفل با دلیل؛ تمدید یا تغییر Trial؛ تاریخ شروع و پایان؛ مصرف (کاربر، پروژه، ذخیره‌سازی) با روند؛ محل داده |
| کاتالوگ | ثبت و همگام‌سازی ماژول‌ها از Manifest (نسخه، وابستگی، Availability: `beta`/`ga`/`deprecated`/`retired`)؛ تعریف Plan، Bundle، Add-on با نسخه و قیمت هر ارز؛ پیش‌نمایش Pricing Page |
| اشتراک | ساخت، Upgrade، Downgrade، افزودن و حذف قلم با **پیش‌نمایش اثر وابستگی و مبلغ Proration**؛ تعلیق، فعال‌سازی مجدد؛ قرارداد Enterprise با پیوست |
| Entitlement | مشاهده‌ی Snapshot مؤثر و منبع هر کلید؛ Override با دلیل و انقضا؛ Feature Flag با قواعد هدف (همه، Tenant، نوع Tenant، درصد) |
| صورتحساب | صدور فاکتور و Credit Note، ثبت پرداخت دستی، سابقه، بدهی معوق، سیاست Dunning، قواعد مالیات |
| خروج مشتری | پرونده‌ی Offboarding: Export کامل، تاریخ نگهداری، تأیید حذف، گواهی حذف |
| Demo | الگوها، Reset دستی، Sandboxها و انقضا (در Console همان Deployment دمو) |
| Analytics | MRR/ARR، Churn، تبدیل Trial، مصرف تجمیعی و بی‌نام (TENANCY_MODEL بخش ۴) |

Console به داده‌ی عملیاتی مشتری دسترسی ندارد؛ فقط جدول‌های `plat_` و رابط‌های مدیریتی (TENANCY_MODEL بخش ۵).

## ۹. جدول‌های مورد نیاز

همه سطح پلتفرم (Control Plane، CONVENTIONS بند ۲): کلید اصلی `id`؛ ارجاع به Tenant با ستون `tenant_id` (کلید خارجی ساده به `plat_tenants.id`). لایه‌ی Scope‌دار این جدول‌ها را از روی پیشوند `plat_` نمی‌شناسد و ماژول‌های Tenant به آن‌ها دسترسی ندارند. شناسه‌ها UUIDv7، پول `DECIMAL(24,4)` + `currency`، درصد کسر `DECIMAL(9,6)`، ستون‌های استاندارد حذف شده‌اند.

| جدول | ستون‌های کلیدی | هدف |
|---|---|---|
| `plat_tenants` | `id`، `slug`، `legal_name`، `display_name`، `country`، `default_locale`، `default_timezone`، `default_currency`، `kind` (`customer`/`internal`/`demo`/`sandbox`)، `status`، `data_location_id`، `created_via` (`self_service`/`console`)، `activated_at` | Tenant Registry |
| `plat_tenant_status_history` | `tenant_id`، `from_status`، `to_status`، `reason`، `actor` | سابقه‌ی وضعیت |
| `plat_data_locations` | `id`، `code`، `kind` (`shared`/`dedicated`)، `region`، `connection_ref` (ارجاع به رمز در محیط)، `status` | محل داده (ADR-011) |
| `plat_modules` | `id`، `module_key`، `version`، `kind`، `scope`، `availability`، `sellable` | آینه‌ی Manifestها |
| `plat_module_dependencies` | `module_key`، `depends_on_key`، `type` (`mandatory`/`optional`)، `fallback` | Dependency Registry (بند ۱۵-۲) |
| `plat_features` | `feature_key`، `module_key`، `description` | کلیدهای `x:y` |
| `plat_limit_definitions` | `limit_key`، `unit`، `enforcement` (`hard`/`soft`)، `soft_tolerance` | تعریف محدودیت‌ها |
| `plat_catalog_items` | `id`، `kind` (`plan`/`bundle`/`module`/`addon`)، `code`، `name` (JSON چندزبانه) | اقلام فروش |
| `plat_catalog_item_versions` | `catalog_item_id`، `version`، `status` (`draft`/`published`/`retired`)، `effective_from`، `includes_future_modules` | نسخه‌داری |
| `plat_catalog_item_grants` | `catalog_item_version_id`، `grant_type` (`module`/`feature`/`limit`)، `key`، `amount` | محتوای هر قلم |
| `plat_prices` | `catalog_item_version_id`، `currency`، `interval` (`month`/`year`)، `model` (`flat`/`per_unit`/`tiered`)، `unit_amount`، `tiers` | فهرست قیمت هر ارز |
| `plat_discounts` | `code`، `type`، `value`، `duration`، `valid_until`، `max_redemptions` | تخفیف و کوپن |
| `plat_billing_accounts` | `tenant_id`، `legal_name`، `country`، `tax_id`، `customer_type`، `currency`، `payment_terms_days`، `proration_mode`، `billing_emails` | طرف صورتحساب |
| `plat_subscriptions` | `tenant_id`، `billing_account_id`، `status`، `interval`، `current_period_start`، `current_period_end`، `trial_end`، `auto_renew`، `cancel_at_period_end`، `contract_ref` | اشتراک (یک اشتراک فعال برای هر Tenant) |
| `plat_subscription_items` | `subscription_id`، `catalog_item_version_id`، `quantity`، `unit_price`، `currency`، `discount_id`، `effective_from`، `effective_to` | اقلام با قیمت Snapshot |
| `plat_subscription_changes` | `subscription_id`، `change_type`، `payload`، `effective_at`، `proration_amount`، `status` (`scheduled`/`applied`/`cancelled`)، `requested_by` | تغییرات زمان‌بندی‌شده و سابقه |
| `plat_subscription_status_history` | `subscription_id`، `from_status`، `to_status`، `reason` | سابقه |
| `plat_entitlement_overrides` | `tenant_id`، `target_type`، `key`، `action` (`grant`/`revoke`/`set_limit`)، `value`، `reason`، `expires_at`، `created_by` | استثنای مالک |
| `plat_feature_flags` | `flag_key`، `module_key`، `default_value`، `status` | Feature Flag (`<module>.<flag>`) |
| `plat_feature_flag_rules` | `flag_id`، `target_type` (`all`/`tenant`/`tenant_kind`/`percentage`)، `target_value`، `value` | هدف‌گیری |
| `plat_entitlement_snapshots` | `tenant_id`، `version`، `computed_at`، `payload` (JSON)، `hash`، `cause` | خروجی Resolver |
| `plat_module_states` | `tenant_id`، `module_key`، `state` (`enabled`/`read_only`/`hidden`)، `since`، `read_only_until` | چرخه‌ی ماژول حذف‌شده (۳-۵) |
| `plat_usage_counters` | `tenant_id`، `limit_key`، `current_value`، `reserved`، `last_reconciled_at`، `last_alert_level` | شمارنده‌ی سهمیه |
| `plat_usage_snapshots` | `tenant_id`، `limit_key`، `snapshot_date`، `value` | تاریخچه‌ی روزانه |
| `plat_invoices` | `number`، `type`، `billing_account_id`، `subscription_id`، `status`، `issue_date`، `due_date`، `currency`، `subtotal`، `tax_total`، `total`، `amount_paid`، `credited_invoice_id`، `seller_snapshot`، `buyer_snapshot`، `document_id` | فاکتور و Credit Note |
| `plat_invoice_lines` | `invoice_id`، `subscription_item_id`، `description`، `period_start`، `period_end`، `quantity`، `unit_price`، `amount`، `is_proration`، `tax_rule_id`، `tax_rate`، `tax_amount` | ردیف‌ها |
| `plat_tax_rules` | `seller_country`، `buyer_country`، `customer_type`، `tax_name`، `rate`، `reverse_charge`، `valid_from`، `valid_to` | قواعد مالیات قابل تنظیم |
| `plat_payments` | `billing_account_id`، `method`، `provider_key`، `provider_reference`، `amount`، `currency`، `received_at`، `status`، `proof_document_id`، `recorded_by` | پرداخت دستی یا درگاه |
| `plat_payment_allocations` | `payment_id`، `invoice_id`، `amount` | تخصیص |
| `plat_dunning_policies` | `code`، `steps` (JSON)، `is_default` | سیاست پیگیری |
| `plat_dunning_events` | `invoice_id`، `step`، `action`، `executed_at` | اجرای پیگیری |
| `plat_payment_provider_accounts` | `provider_key`، `mode` (`test`/`live`)، `status` (پیش‌فرض `disabled`)، `config_ref`، `approved_by` | پیکربندی درگاه |
| `plat_provider_webhook_events` | `provider_key`، `external_event_id` (یکتا)، `payload_hash`، `processed_at` | Idempotency Webhook |
| `plat_signup_requests` | `email`، `company_name`، `country`، `requested_modules`، `verification_status`، `tenant_id`، `source` (`website`/`demo`) | ثبت‌نام خودکار |
| `plat_provisioning_runs` | `tenant_id`، `step`، `status`، `attempts`، `last_error` | Saga ساخت Tenant |
| `plat_offboarding_cases` | `tenant_id`، `reason`، `cancelled_at`، `retention_until`، `export_delivered_at`، `deletion_approved_by`، `deleted_at` | خروج مشتری |
| `plat_data_exports` | `tenant_id`، `scope` (`full`/`module`)، `module_key`، `status`، `file_ref`، `expires_at`، `requested_by` | Export (اجرا با `import-export`) |
| `plat_demo_templates` | `code`، `modules`، `seed_version`، `reset_schedule` | فقط در Deployment دمو |
| `plat_demo_instances` | `tenant_id`، `template_id`، `kind` (`public`/`sandbox`)، `prospect_email`، `expires_at`، `last_reset_at` | فقط در Deployment دمو |

جدول Tenant مرتبط (مالک `company-core`، نه این سند): تنظیم فعال بودن ماژول در Scope (گام ۴)، مثلاً `core_module_activations` با `tenant_id`، `module_key`، `scope_type`، `scope_id`، `enabled`.

## ۱۰. رویدادها و رابط عمومی

**منتشرشده (Outbox، قالب CONVENTIONS بند ۳):**

| رویداد | Payload اصلی | مصرف‌کننده |
|---|---|---|
| `platform.tenant.created`، `platform.tenant.activated` | `tenant_id`، `kind` | `company-core`، `notification` |
| `platform.tenant.locked`، `platform.tenant.unlocked` | دلیل | `identity` (ابطال نشست)، `notification` |
| `platform.subscription.changed` | اقلام قبل و بعد، `effective_at` | Analytics، `notification` |
| `platform.subscription.status-changed` | `from`، `to`، `access_mode` | همه‌ی ماژول‌ها (توقف کارهای زمان‌بندی‌شده) |
| `platform.entitlement.changed` | `version`، ماژول‌ها و Featureهای افزوده و حذف‌شده، تغییر Limit | همه‌ی ماژول‌ها (`onEnable`، حالت جایگزین)، پوسته‌ی رابط |
| `platform.quota.warned`، `platform.quota.exceeded` | `limit_key`، مقدار، سقف | `notification` |
| `platform.invoice.issued`، `platform.payment.recorded` | مبلغ، ارز | `notification` |
| `platform.tenant.offboarded`، `platform.tenant.deleted` | تاریخ‌ها | `documents`، `search`، `jobs` (پاک‌سازی) |

**مصرف‌شده:** `identity.membership.activated`/`deactivated`، `company-core.project.created`/`closed`، `company-core.legal-entity.created`، `documents.file.stored`/`deleted` (برای شمارنده‌ها).

**رابط عمومی (`packages` ماژول `platform`):**

```ts
interface Entitlements {
  has(ctx: TenantContext, key: EntitlementKey): Promise<boolean>;     // 'finance' | 'finance:multi-currency'
  moduleState(ctx: TenantContext, m: ModuleId): Promise<'enabled' | 'read_only' | 'hidden' | 'none'>;
  accessMode(ctx: TenantContext): Promise<'full' | 'restricted' | 'read_only' | 'export_only' | 'none'>;
  assert(ctx: TenantContext, key: EntitlementKey, op: 'read' | 'write' | 'expand' | 'export'): Promise<void>; // Problem
  snapshot(ctx: TenantContext): Promise<EntitlementSnapshot>;
}
interface Quotas {
  check(ctx: TenantContext, limit: LimitKey, delta: number): Promise<{ allowed: boolean; used: number; max: number }>;
  reserve(ctx: TenantContext, limit: LimitKey, delta: number, trx: Transaction): Promise<void>; // quota-exceeded
  release(ctx: TenantContext, limit: LimitKey, delta: number, trx: Transaction): Promise<void>;
}
```

`TenantContext` فقط از نشست ساخته می‌شود (TENANCY_MODEL لایه‌ی ۱)؛ هیچ امضایی `tenant_id` خام از ورودی کاربر نمی‌پذیرد. Endpointهای مشتری: `GET /api/v1/platform/entitlements` (Snapshot برای رابط)، `GET /api/v1/platform/subscription`، `GET /api/v1/platform/invoices`، `POST /api/v1/platform/subscription/change-requests` (درخواست تغییر؛ در صورتحساب دستی توسط مالک تأیید می‌شود، TARGET_STRUCTURE بخش ۲). Endpointهای Console زیر `admin.` با نشست کاربر پلتفرم.

## ۱۱. تست‌های اجباری

| # | تست | شرط پذیرش |
|---|---|---|
| SUB-T01 | سناریو ۱: فقط یک ماژول | برای هر ماژول: Tenant «فقط همان ماژول + Core، صفر پروژه، یک واحد»؛ همه‌ی صفحه‌ها و عملیات اصلی کار می‌کنند؛ همه‌ی Endpointهای ماژول‌های دیگر `module-not-entitled` |
| SUB-T02 | سناریو ۲: چند ماژول | جریان‌های Blueprint بخش ۵ بین ماژول‌های Entitled اجرا؛ برای ماژول‌های خریده‌نشده رفتار جایگزین فعال و بدون خطا |
| SUB-T03 | سناریو ۳: Full Suite | همه‌ی ماژول‌ها فعال؛ ثبت ماژول GA تازه بدون تغییر اشتراک به Entitlement اضافه می‌شود |
| SUB-T04 | سناریو ۴: افزودن ماژول | Entitlement حداکثر پس از ۳۰ ثانیه (برای خریدار فوری)؛ `onEnable` یک بار (Idempotent)؛ داده‌ی دستی قبلی دست‌نخورده؛ Proration درست |
| SUB-T05 | سناریو ۵: غیرفعال شدن ماژول | نوشتن رد، خواندن و Export مجاز در `read_only`؛ پس از `hidden` داده کامل در پایگاه داده؛ خرید مجدد همه‌ی داده را بازمی‌گرداند؛ ارجاع ماژول‌های دیگر نمی‌شکند |
| SUB-T06 | سناریو ۶: پایان اشتراک | هر گذار جدول ۲-۲ در زمان درست (با ساعت جعلی)؛ توانایی‌های هر وضعیت دقیقاً طبق جدول؛ Export در `cancelled`؛ حذف فقط پس از تأیید |
| SUB-T07 | Read-Only سراسری | برای **هر** Endpoint تغییردهنده: در `suspended` پاسخ `subscription-read-only` (تولید خودکار از فهرست Routeها، مثل تست Tenant Isolation) |
| SUB-T08 | Route بدون متادیتای Entitlement | CI شکست می‌خورد |
| SUB-T09 | وابستگی اجباری | فعال کردن بدون پیش‌نیاز و غیرفعال کردن پیش‌نیاز ماژول فعال، رد می‌شود |
| SUB-T10 | وابستگی اختیاری | غیرفعال کردن، پیش‌نمایش اثر درست می‌دهد و ماژول وابسته از کار نمی‌افتد (بند ۱۵-۳) |
| SUB-T11 | محدودیت سخت هم‌زمان | N+1 درخواست موازی برای آخرین جای خالی: دقیقاً یکی موفق |
| SUB-T12 | Downgrade زیر مصرف | هیچ داده‌ای حذف یا پنهان نمی‌شود؛ ساخت تازه رد؛ هشدار ۸۰٪ و ۱۰۰٪ یک بار |
| SUB-T13 | بازشماری شبانه | شمارنده‌ی دستکاری‌شده اصلاح و گزارش می‌شود |
| SUB-T14 | Cache و Fail Closed | خطای Redis و پایگاه داده ← رد؛ تغییر Entitlement با افزایش نسخه در همه‌ی فرایندها اعمال |
| SUB-T15 | مصرف‌کننده‌ی رویداد | ماژول Entitled نشده رویداد را اعمال نمی‌کند |
| SUB-T16 | محاسبات صورتحساب | Proration، مالیات، تخفیف، گرد کردن با مقادیر مرجع (Financial Calculation Tests)؛ Credit Note به‌جای ویرایش |
| SUB-T17 | پرداخت و Webhook | ثبت تکراری پرداخت یا Webhook اثر دوم ندارد |
| SUB-T18 | Feature Flag | Flag روشن ماژول خریده‌نشده را باز نمی‌کند |
| SUB-T19 | جداسازی Demo | محیط دمو هیچ اعتبارنامه یا اتصال به Production ندارد؛ کاربر دمو هیچ داده‌ی Production نمی‌بیند؛ Reset فقط داده‌ی همان Tenant را عوض می‌کند |
| SUB-T20 | Onboarding | شکست در هر گام Saga و تکرار، Tenant یکتا و کامل می‌سازد |

## ۱۲. نقاط هم‌ترازی با سندهای هم‌زمان

| سند | نکته |
|---|---|
| PERMISSION_MODEL | گام‌های ۱ تا ۴ این سند پیش از گام ۵؛ نوع کاربر `full`/`light` ویژگی عضویت؛ نقش مدیر شرکت مجوزهای ماژول تازه را خودکار می‌گیرد؛ فعال‌سازی ماژول در Scope (گام ۴) در `company-core` |
| API_STRATEGY | انواع Problem موجود `tenant-suspended`، `subscription-inactive`، `module-not-entitled` + افزودن `subscription-read-only`، `subscription-restricted`، `module-not-enabled-in-scope`، `quota-exceeded` (همه `403`)؛ Rate Limit با `429` و سقف هر سطح از `api_requests_daily`؛ فیلدهای `entitlement` و `op` در تعریف Endpoint؛ پاسخ به پرسش «فقط‌خواندنی در مهلت؟»: خیر، `grace` نوشتن را باز نگه می‌دارد و فقط افزایش ظرفیت را می‌بندد؛ `read_only` از `suspended` شروع می‌شود |
| SECURITY_ARCHITECTURE | `locked` ← ابطال نشست‌ها؛ رمز درگاه در محیط؛ Hosted Checkout؛ Audit سطح پلتفرم؛ جداسازی Deployment دمو |
| DATA_MODEL | نام ستون `tenant_id` در جدول‌های سطح پلتفرم؛ جای Audit رویدادهای سطح پلتفرم (جدول `aud_` با `tenant_id` است)؛ شماره‌گذاری فاکتور پلتفرم در `plat_number_counters` (حل شد)؛ Audit سطح پلتفرم در `aud_platform_events` (حل شد)؛ ادغام فهرست جدول‌های بخش ۹ |

## ۱۳. پرسش‌های باز برای مالک

> **تصمیم (ADR-012، ۱۴۰۵/۰۹/۰۵):** مالک پیشنهادهای این بخش را پذیرفت. هر جا پیش‌فرض پیشنهادی آمده، همان اجرا می‌شود؛ تصمیم صریح موارد بدون پیش‌فرض و مواردی که هنوز با مالک یا کارشناس است در [DECISION_LOG](../../DECISION_LOG.md) ADR-012.

| # | پرسش | پیش‌فرض پیشنهادی |
|---|---|---|
| ۱ | قیمت هر ماژول، هر سطح، بسته‌ها و Add-onها؛ نسبت تخفیف سالانه | Placeholder تا تصمیم |
| ۲ | آیا نوع کاربر `light` (کارگاهی و تأییدکننده) با قیمت کمتر یا رایگان وجود داشته باشد؟ | بله |
| ۳ | ارزهای فروش (EUR، USD، IRR، …) و اینکه فهرست قیمت هر ارز جدا باشد | جدا برای هر ارز |
| ۴ | **بازار بین‌المللی در برابر ایران:** محدودیت‌های تحریم، امکان دریافت از مشتری ایرانی با ارائه‌دهنده‌ی بین‌المللی، الزام ثبت پذیرنده‌ی داخلی برای درگاه ایرانی و تسویه به ریال، و نیاز احتمالی به دو نهاد فروشنده. این سند نتیجه‌ی حقوقی نمی‌گیرد؛ نیازمند مشاور حقوقی و مالیاتی | تا پاسخ: فقط صورتحساب دستی |
| ۵ | کدام درگاه پرداخت و چه زمانی ارزیابی شود؟ | پس از اولین مشتریان پولی |
| ۶ | کشور نهاد صادرکننده‌ی فاکتور و قواعد VAT | نظر مشاور مالیاتی |
| ۷ | طول Trial و ماژول‌های در دسترس در Trial | `[14 یا 30]` روز، Full Suite |
| ۸ | روزهای `grace` و `suspended` و `cancelled` | ۷ / ۲۱ / ۳۰ |
| ۹ | مدت نگهداری داده پس از پایان اشتراک (`[R]`) و مدت `read_only` ماژول حذف‌شده (`[M1]`) | ۹۰ / ۹۰ روز |
| ۱۰ | آیا پروژه‌های بسته یا بایگانی در سقف `active_projects` شمرده شوند؟ | خیر |
| ۱۱ | Downgrade میان دوره استرداد دارد؟ | خیر، مگر Override |
| ۱۲ | ثبت‌نام خودکار از روز اول یا فقط درخواست Trial با تأیید مالک؟ | درخواست با تأیید تا پایان بازبینی امنیتی Phase 10 (ADR-007) |
| ۱۳ | Sandbox شخصی دمو با چه مدت و سقفی؟ | ۷ روز، سهمیه‌ی کوچک |
