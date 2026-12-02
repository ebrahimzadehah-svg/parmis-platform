# Parmis Platform (working name)

مخزن مستندات و کد پروژه‌ی تبدیل نرم‌افزار Parmis به یک **Modular Multi-Tenant Enterprise SaaS Platform**.

نام Parmis نام کاری است و نام تجاری نهایی باید قابل تغییر بماند.

## مخزن

- **GitHub (Private):** `ebrahimzadehah-svg/parmis-platform`
- **پوشه‌ی محلی:** `~/parmis-platform`
- Push و Pull فعلاً از طریق GitHub Desktop انجام می‌شود (ترمینال این Mac اعتبارنامه‌ی GitHub ندارد).

## وضعیت

همه‌چیز روی Staging است و هیچ چیز در Production نیست. هر ۹ دروازه‌ی کیفیت ADR-051 گذشته‌اند و توسعه دوباره باز است (ADR-053). کار جاری: کتابخانه‌ی PAX (ADR-054). جزئیات در [PROJECT_STATUS.md](PROJECT_STATUS.md)، قاعده‌های توسعه و ممیزی مستقل در [CLAUDE.md](CLAUDE.md)، و راهنمای کاربر در [docs/USER_MANUAL_FA.md](docs/USER_MANUAL_FA.md).

## چهار مسیر کار

اسناد این مخزن به چهار مسیر جدا تعلق دارند: Legacy Baseline Testing، Business Logic Preservation، Target SaaS Architecture و New SaaS Implementation. جزئیات: [docs/TRACKS.md](docs/TRACKS.md). اصطلاح «دفتر مرکزی» فقط در اسناد نسخه‌ی قدیمی به کار می‌رود.

## از کجا شروع کنیم

| سند | محتوا |
|---|---|
| [docs/phase1/](docs/phase1/PHASE1_PLAN.md) | **Phase 1:** برنامه، Stack، مدل Tenant، نقشه‌ی معماری |
| [docs/phase0/PHASE0_FINAL_REPORT.md](docs/phase0/PHASE0_FINAL_REPORT.md) | **گزارش نهایی Phase 0** |
| [docs/phase0/PHASE0_INITIAL_REPORT.md](docs/phase0/PHASE0_INITIAL_REPORT.md) | گزارش اولیه‌ی Phase 0 (۱۴ بند) |
| [WORKFLOW_REGISTER.md](WORKFLOW_REGISTER.md) | گردش‌های کار نسخه‌ی قدیمی |
| [docs/phase0/analysis/](docs/phase0/analysis/) | هشت تحلیل تفصیلی با ارجاع خط‌به‌خط |
| [PROJECT_STATUS.md](PROJECT_STATUS.md) | وضعیت فازها و آنچه بررسی شده یا نشده |
| [NEXT_STEPS.md](NEXT_STEPS.md) | کارهای بعدی و تصمیم‌های لازم |
| [MODULE_REGISTRY.md](MODULE_REGISTRY.md) | فهرست ماژول‌ها و صفحه‌های نسخه‌ی فعلی |
| [INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md) | ارتباطات بین ماژول‌ها |
| [PERMISSION_MATRIX.md](PERMISSION_MATRIX.md) | مدل دسترسی فعلی |
| [FEATURE_PARITY_MATRIX.md](FEATURE_PARITY_MATRIX.md) | وضعیت هر قابلیت در انتقال |
| [RISK_REGISTER.md](RISK_REGISTER.md) · [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md) | ریسک‌ها و بدهی فنی |
| [MISSING_INFORMATION.md](MISSING_INFORMATION.md) · [HOSTING_ASSESSMENT.md](HOSTING_ASSESSMENT.md) | اطلاعات لازم |
| [DECISION_LOG.md](DECISION_LOG.md) | تصمیم‌ها (ADR) |
| [docs/phase0/CODE_SECTIONS.md](docs/phase0/CODE_SECTIONS.md) | ۲۴۲ بخش کد فعلی با شماره‌ی خط |
| [docs/phase0/FUNCTION_MAP.md](docs/phase0/FUNCTION_MAP.md) | توابعی که چند بار بازتعریف شده‌اند و نسخه‌ی فعال هرکدام |
| [docs/phase0/RUNTIME_OBSERVATIONS.md](docs/phase0/RUNTIME_OBSERVATIONS.md) | رفتار برنامه در اجرا با داده‌ی ساختگی |
| [BUSINESS_LOGIC_REGISTER.md](BUSINESS_LOGIC_REGISTER.md) | قواعد کسب‌وکار شناسایی‌شده |
| [CALCULATION_REGISTER.md](CALCULATION_REGISTER.md) | فرمول محاسبات نسخه‌ی قدیمی و وضعیت تأیید هرکدام |
| [tests/characterization/](tests/characterization/README.md) | تست‌های مشخصه: خروجی ثبت‌شده‌ی کد قدیمی با ورودی ساختگی |
| [docs/phase0/LEGACY_ACCESS_TEST.md](docs/phase0/LEGACY_ACCESS_TEST.md) | آزمون دسترسی نسخه‌ی قدیمی با ۵ کاربر ساختگی |
| `tools/` | ابزارهای استخراج، نقشه‌ی توابع و ساخت نسخه‌ی ساختگی |
| [baseline/BASELINE.md](baseline/BASELINE.md) | مشخصات نسخه‌ی مبنا |
| [docs/target/TARGET_STRUCTURE.md](docs/target/TARGET_STRUCTURE.md) | ساختار هدف: Tenant، Company Core، Company Management، Scope ماژول‌ها |
| [docs/target/LEGACY_TO_TARGET_HQ_MAPPING.md](docs/target/LEGACY_TO_TARGET_HQ_MAPPING.md) | نگاشت ۵۶ قابلیت دفتر مرکزی به معماری جدید |
| [docs/target/DEVIATION_REGISTER.md](docs/target/DEVIATION_REGISTER.md) | اصلاح ایرادهای نسخه‌ی قدیمی بر پایه‌ی استانداردهای بین‌المللی |

## قواعد این مخزن

- مستندات قابل بررسی به فارسی؛ نام‌های فنی (کد، API، Schema) به انگلیسی.
- **هیچ داده‌ی واقعی** در این مخزن نیست (ADR-004). فایل HTML نسخه‌ی فعلی (که داده‌ی واقعی دارد) فقط با هش ثبت می‌شود و خودش commit نمی‌شود؛ همه‌ی ابزارها پیش از هر کاری آن را با `tools/sanitize.py` پاک می‌کنند.
- محصول جدید از صفر و بدون داده ساخته می‌شود؛ ورود داده‌ی قبلی، اگر خواسته شود، بعداً به‌صورت Import انجام می‌شود.
- وضعیت قابلیت‌ها در Feature Parity Matrix فقط با شاهد تغییر می‌کند.
- هیچ تغییری در محیط عملیاتی فعلی بدون تأیید صریح مالک پروژه انجام نمی‌شود.
