# Phase 3 — SaaS Platform Foundation: برنامه

- **وضعیت:** پیش‌نویس؛ **منتظر تأیید مالک برای شروع** (شروع Phase 3 یعنی نوشتن کد محصول)
- **مبنا:** [ROADMAP](../phase1/ROADMAP.md) بخش Phase 3؛ ADR-009 تا ADR-012، ADR-017؛ [CONVENTIONS](../phase1/CONVENTIONS.md)، [DATA_MODEL](../phase1/DATA_MODEL.md)، [PERMISSION_MODEL](../phase1/PERMISSION_MODEL.md)، [API_STRATEGY](../phase1/API_STRATEGY.md)، [SECURITY_ARCHITECTURE](../phase1/SECURITY_ARCHITECTURE.md)، [TENANCY_MODEL](../phase1/TENANCY_MODEL.md)، [DESIGN.md](../../DESIGN.md)

## Scope

هسته‌ای که هر ماژول روی آن سوار می‌شود: هویت و ورود، Tenant و اشتراک، Company Core، دسترسی با Scope، لایه‌ی دسترسی به داده با Scope اجباری، Audit و سرویس‌های مشترک پایه، به‌اضافه‌ی پوسته‌ی واقعی برنامه (`apps/web`) روی Design System. **خارج از Scope:** ماژول‌های تجاری (Phase 6)، Owner Console (Phase 4)، Workspaceهای کامل (Phase 5)، پرداخت واقعی، داده‌ی واقعی مشتری.

## بسته‌های کاری (به ترتیب اجرا)

| # | بسته | خروجی | پایه |
|---|---|---|---|
| 3.0 | زیرساخت مخزن | ساختار ماژول‌ها در `apps/api` (جایگزین برنامه‌ی آزمایشی Spike)؛ ارتقای Node به 24 روی سرور و CI؛ اسکریپت استقرار با پوشه‌ی نسخه‌دار و برگشت | TECH_STACK بخش ۷، ROADMAP بخش ۶ و ۷ |
| 3.1 | لایه‌ی داده و جداسازی | Kysely با Scope اجباری `tenant_id`؛ Migrationهای پایه؛ کلید ترکیبی؛ کاربر پایگاه داده‌ی app و migrate جدا؛ پایگاه داده‌ی Audit جدا | TENANCY_MODEL، DATA_MODEL، SECURITY_ARCHITECTURE ۴-۳ |
| 3.2 | `platform` | Tenant، Plan، Subscription، Entitlement، Feature Flag (بدون پرداخت) | SUBSCRIPTION_MODEL |
| 3.3 | `identity` | ورود با Argon2id، TOTP و کدهای بازیابی، نشست سمت سرور (`__Host-pax_sid`)، CSRF، دعوت، بازیابی رمز، محدودیت تلاش | SECURITY_ARCHITECTURE، API_STRATEGY |
| 3.4 | `company-core` | پروفایل شرکت، Legal Entity، واحدها، کارکنان پایه، رجیستر پروژه (اختیاری، ADR-006)، طرف‌های تجاری، عضویت، نقش و مجوز با Scope، تنظیمات (گرد کردن D-12، تقویم D-13) | PERMISSION_MODEL، DATA_MODEL |
| 3.5 | سرویس‌های مشترک پایه | `audit`، `numbering` (D-74)، `jobs` (صف + Cron)، `localization` (C-01 تا C-09)، `calendar` (C-10 تا C-15)، `documents` (پشت رابط ذخیره‌سازی)، `notification` (پایه + SSE)، Outbox | ARCHITECTURE_BLUEPRINT ۳-۲ |
| 3.6 | `packages/domain/money` | Decimal، تخصیص و گرد کردن (D-10، D-11) با تست | CALCULATION_REGISTER |
| 3.7 | برنامه‌ی وب `apps/web` | پوسته‌ی واقعی روی `@pax/ui` (گزینه‌ی A): ورود، انتخاب شرکت، داشبورد خالی، تنظیمات شرکت، کاربران و نقش‌ها؛ فارسی، انگلیسی، فرانسوی | DESIGN.md |
| 3.8 | کیفیت و عملیات | Structured Logging (D-33)، تست جداسازی Tenant برای هر Endpoint، تست مجوز Deny by Default، تمرین Restore روی Staging، CSP با Hash | TENANCY_MODEL ۶، SECURITY_ARCHITECTURE |

## Acceptance Criteria

- تست‌های جداسازی TENANCY_MODEL بخش ۶ برای **همه‌ی** Endpointها سبز (کاربر Tenant الف با شناسه‌ی رکورد Tenant ب پاسخ ۴۰۴).
- تست مجوز «Deny by Default» (D-30) و تفکیک وظایف پایه سبز.
- ورود، MFA، نشست، دعوت و بازیابی رمز روی Staging کار می‌کنند؛ رمز و Secret هیچ‌جا در مخزن نیست.
- اولین تمرین Restore روی Staging انجام و زمانش ثبت شده (سناریوی ۱۷).
- ۱۲ تست مرجع منطق قدیمی و همه‌ی تست‌های تازه در CI سبز.
- برنامه‌ی وب در سه زبان، روشن و تیره، و موبایل بدون خطا.

## تصمیم‌های لازم از مالک پیش از شروع

| # | تصمیم | پیشنهاد |
|---|---|---|
| 1 | شروع Phase 3 (کد محصول) | بله |
| 2 | سرویس ارسال ایمیل برای دعوت و بازیابی رمز (H-16) | صندوق SMTP خود o2switch روی `pax-parmis.fr` (بدون هزینه‌ی اضافه)؛ سرویس تخصصی فقط پیش از عرضه |
| 3 | برنامه‌ی آزمایشی Spike روی Staging | جایگزینی با API واقعی (همان مسیر `/api` و همان محدودیت IP) |
| 4 | فعال‌سازی Redis در cPanel | اختیاری؛ نشست در پایگاه داده است و Redis فقط Cache |
| 5 | پشتیبان بیرون از هاست | طبق ADR-012: کشیدن پشتیبان رمزشده به Mac مالک؛ کلید خصوصی در مدیر رمز مالک |

## Risks

| ریسک | کاهش |
|---|---|
| تغییر IP مالک و قطع SSH | افزودن IP تازه در cPanel؛ در ادامه استقرار از CI بررسی می‌شود |
| حجم کار برای یک نفر | ترتیب بسته‌ها؛ هر بسته با تست و Commit جدا |
| خطای جداسازی Tenant | سه لایه‌ی مستقل + تست خودکار برای هر Endpoint |

## Completion Status

منتظر تأیید مالک.
