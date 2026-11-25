# چهار مسیر کار جدا از هم

طبق اصلاحیه‌ی معماری (ADR-005)، کار این پروژه در چهار مسیر کاملاً جدا انجام می‌شود. هر سند و پوشه دقیقاً به یک مسیر تعلق دارد.

| مسیر | هدف | محل در مخزن | قاعده |
|---|---|---|---|
| **۱. Legacy Baseline Testing** | ثبت رفتار نسخه‌ی قدیمی با داده‌ی ساختگی | `baseline/`، `tools/` (از جمله `tools/legacy/`)، `docs/phase0/LEGACY_ACCESS_TEST.md`، `work/` (خارج از Git)، `docs/phase0/RUNTIME_OBSERVATIONS.md`، `docs/phase0/FUNCTION_MAP.md`، `docs/phase0/CODE_SECTIONS.md`، `MODULE_REGISTRY.md`، `PERMISSION_MATRIX.md` | ساختارهای آزمایشی این مسیر (پروژه‌ی ساختگی، **دفتر مرکزی ساختگی**، کاربران ساختگی) فقط برای شناخت نسخه‌ی قدیمی‌اند و **الگوی معماری جدید نیستند**. اصطلاحات این مسیر («دفتر مرکزی»، «واحد») اصطلاحات نسخه‌ی قدیمی‌اند |
| **۲. Business Logic Preservation** | نگه‌داشتن منطق، محاسبات و ارتباطات، مستقل از جای آن‌ها در منوی قدیمی | `BUSINESS_LOGIC_REGISTER.md`، `INTEGRATION_MATRIX.md`، `FEATURE_PARITY_MATRIX.md`، و در آینده `tests/characterization/` | هر قاعده با شاهد از مسیر ۱ ثبت می‌شود و به مالک هدف در مسیر ۳ نگاشت می‌شود |
| **۳. Target SaaS Architecture** | طراحی محصول جدید | `docs/target/` | هیچ وابستگی به ساختار سازمانی Parmis یا دفتر مرکزی ندارد |
| **۴. New SaaS Implementation** | کد محصول جدید | `apps/` (برنامه‌ها: `api`، بعداً `web`، `admin`، `site`) و `packages/` (`domain`: منطق مشترک؛ بعداً `shared`) | هیچ کدی از `baseline/` مستقیم import نمی‌شود؛ منطق فقط از طریق مسیر ۲ و با تست مشخصه منتقل می‌شود |

## وضعیت فعلی

- مسیر ۱: Phase 0 کامل؛ در Phase 6 برای هر ماژول دوباره فعال می‌شود (مقایسه با نسخه‌ی قدیمی).
- مسیر ۲: ۱۰۸ محاسبه، ۷۱ اصلاح، ۱۲ تست مرجع؛ مالک هدف هر محاسبه و اصلاح در [LOGIC_OWNERSHIP](phase1/LOGIC_OWNERSHIP.md).
- مسیر ۳: Phase 1 در `docs/phase1/` (معماری، داده، دسترسی، گردش کار، اشتراک، API، امنیت، نقشه‌ی راه)؛ پیش‌نویس‌های اولیه در `docs/target/`.
- مسیر ۴: فقط آزمایش امکان‌سنجی Phase 1 (`packages/domain` با CPM تایپ‌شده و `apps/api` آزمایشی؛ [FEASIBILITY_SPIKE](phase1/FEASIBILITY_SPIKE.md)). کد محصول از Phase 3 (ROADMAP).
