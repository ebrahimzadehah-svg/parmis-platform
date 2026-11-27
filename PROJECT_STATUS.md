# وضعیت پروژه

آخرین به‌روزرسانی: ۱۴۰۵/۰۹/۰۵ (2026-11-25)، جلسه‌ی ۱۵

| فاز | وضعیت |
|---|---|
| Phase 0 — Discovery & Reverse Engineering | ✅ کامل ([گزارش نهایی](docs/phase0/PHASE0_FINAL_REPORT.md)) |
| Phase 1 — Target SaaS Architecture | ✅ کامل ([برنامه](docs/phase1/PHASE1_PLAN.md)؛ تصمیم‌های بازبینی در ADR-012) |
| Phase 2 — Product Website & Design System | **در جریان** (رابط: گزینه‌ی A با زمردی، ADR-017) ([برنامه](docs/phase2/PHASE2_PLAN.md))؛ هویت بصری نهایی: [DESIGN.md](DESIGN.md) (ADR-015) |
| Phase 3 تا 10 | شروع نشده |

## Phase 0 — جزئیات

| گام | وضعیت | خروجی |
|---|---|---|
| 0.1 گذر ساختاری | ✅ انجام شد | `docs/phase0/PHASE0_INITIAL_REPORT.md`، `CODE_SECTIONS.md`، ثبت‌های اولیه |
| 0.2 نقشه‌ی توابع و بازتعریف‌ها | ✅ انجام شد | `baseline/src/` (۲۴ فایل)، `docs/phase0/FUNCTION_MAP.md`، `function_map.json` |
| 0.3 اجرای برنامه با داده‌ی ساختگی | 🔶 بخشی انجام شد: یک پروژه‌ی ساختگی، منوی اجرا، باز شدن ۶۲ صفحه | `docs/phase0/RUNTIME_OBSERVATIONS.md` |
| 0.4 مدل داده | 🔶 ساختار شیء پروژه (۵۳ کلید) ثبت شد | `RUNTIME_OBSERVATIONS.md` بخش ۴ |
| 0.5 منطق محاسباتی | ✅ ۱۰۸ محاسبه، ۱۲ تست مرجع | `CALCULATION_REGISTER.md`، `tests/characterization/` |
| 0.6 گردش‌های کار و قواعد | ✅ | `WORKFLOW_REGISTER.md`، `BUSINESS_LOGIC_REGISTER.md` |
| 0.7 تأیید ارتباطات | ⏳ | — |
| 0.8 مدل دسترسی کامل | 🔶 آزمون اجرایی با ۵ کاربر ساختگی انجام شد | `docs/phase0/LEGACY_ACCESS_TEST.md` |
| 0.9 کد سرور و هاست | 🔶 هاست جدید بررسی شد؛ کد نسخه‌ی سروری قدیمی هنوز در دسترس نیست | `HOSTING_ASSESSMENT.md` |
| 0.10 گزارش نهایی Phase 0 | ✅ | `docs/phase0/PHASE0_FINAL_REPORT.md` |

## خروجی‌های الزامی Phase 0 و وضعیتشان

| خروجی | وضعیت |
|---|---|
| Application Inventory | اولیه (در گزارش، بخش ۱ و ۷) |
| Module Inventory | اولیه ([MODULE_REGISTRY.md](MODULE_REGISTRY.md)) |
| Feature Inventory | اولیه ([FEATURE_PARITY_MATRIX.md](FEATURE_PARITY_MATRIX.md)) |
| Business Logic Register | شروع شد: ۳۰ قاعده ([BUSINESS_LOGIC_REGISTER.md](BUSINESS_LOGIC_REGISTER.md)) |
| Calculation Register | هسته‌ی زمان‌بندی و پیشرفت Verified با تست مشخصه ([CALCULATION_REGISTER.md](CALCULATION_REGISTER.md)) |
| Workflow Register | ✅ ([WORKFLOW_REGISTER.md](WORKFLOW_REGISTER.md)) |
| Data Model Inventory | سطح مجموعه‌ها + ساختار شیء پروژه |
| Integration Matrix | اولیه، از توضیحات کد ([INTEGRATION_MATRIX.md](INTEGRATION_MATRIX.md)) |
| Module Dependency Map | اولیه (در Integration Matrix) |
| Current Architecture Diagram | اولیه (گزارش، بخش ۷) |
| Current Permission Model | اولیه ([PERMISSION_MATRIX.md](PERMISSION_MATRIX.md)) |
| Technical Debt Register | اولیه ([TECHNICAL_DEBT.md](TECHNICAL_DEBT.md)) |
| Risk Register | اولیه ([RISK_REGISTER.md](RISK_REGISTER.md)) |
| Missing Information Register | اولیه ([MISSING_INFORMATION.md](MISSING_INFORMATION.md)) |

## Handover Summary — جلسه‌ی ۱ (۱۴۰۵/۰۹/۰۴)

- **انجام‌شده:** گذر ساختاری روی فایل نسخه‌ی آفلاین؛ شناسایی محیط اجرا (Claude Artifact + نسخه‌ی سروری PHP)، مدل ذخیره‌سازی سندی، ۱۲ ماژول منو، ۵۹ صفحه، ۲۰ نوع فرم، ۲۴۲ بخش کد، سه نسل سیستم دسترسی، حدود ۳۰۰ بازتعریف تابع.
- **فایل‌های ساخته‌شده:** همه‌ی فایل‌های این مخزن (نسخه‌ی اول).
- **تصمیم‌ها:** ADR-000 و ADR-001 در [DECISION_LOG.md](DECISION_LOG.md).
- **تست‌ها:** هیچ تستی اجرا نشده. برنامه هنوز اجرا نشده است.
- **مشکلات باقی‌مانده:** کد سرور در دسترس نیست؛ اطلاعات هاست در دسترس نیست؛ هیچ محاسبه‌ای خط‌به‌خط بررسی نشده.
- **ریسک‌ها:** [RISK_REGISTER.md](RISK_REGISTER.md)، مخصوصاً R-01 و R-02.
- **مرحله‌ی بعد:** گام 0.2 (نقشه‌ی توابع).
- **برای ادامه در گفت‌وگوی جدید:** این فایل و `docs/phase0/PHASE0_INITIAL_REPORT.md` را بخوانید. فایل مبنا خارج از مخزن است (هش در `baseline/BASELINE.md`). در تحلیل، خط ۶۲۰ فایل (داده‌ی واقعی) کنار گذاشته شد.

## Handover Summary — جلسه‌ی ۲ (۱۴۰۵/۰۹/۰۴)

- **انجام‌شده:**
  - ADR-001 تأیید شد.
  - فایل مبنا به ۲۴ فایل منبع جدا تقسیم شد (`baseline/src/`، بدون داده‌ی واقعی). ابزار: `tools/extract_baseline.py`.
  - نقشه‌ی توابع ساخته شد (`tools/function_map.py`): ۴۲۰۷ نام تابع؛ **۳۵۷ تابع بعد از تعریف تغییر کرده‌اند** (۳۰۲ بسته‌بندی، ۵۹۴ جایگزینی)؛ ۱۳۳ عملیات بیش از یک بار تعریف شده‌اند. پرتغییرترین‌ها: `roBlock` (۶۵)، `myPerm` (۲۲)، `tlKartabl` (۲۱)، `renderNow` (۱۸)، `ltEditor` (۱۵)، `commit` (۱۴)، **`hrCalc` محاسبه‌ی حقوق (۱۲)**.
  - نسخه‌ی قابل اجرا با پایگاه داده‌ی ساختگی (`tools/build_synthetic.py`) ساخته و محلی اجرا شد. یک پروژه‌ی کاملاً ساختگی با راهنمای خود برنامه ساخته شد.
  - هر ۶۲ صفحه بدون خطا باز شدند؛ منوی اجرا (۱۶ ماژول) ثبت شد؛ ساختار شیء پروژه (۵۳ کلید) و ۳۰ قاعده‌ی کسب‌وکار ثبت شد.
- **فایل‌های تازه یا تغییرکرده:** `baseline/src/*`، `tools/*.py`، `docs/phase0/FUNCTION_MAP.md`، `docs/phase0/function_map.json`، `docs/phase0/RUNTIME_OBSERVATIONS.md`، `BUSINESS_LOGIC_REGISTER.md`، `DECISION_LOG.md`، `MISSING_INFORMATION.md`، `RISK_REGISTER.md`، `MODULE_REGISTRY.md`، `NEXT_STEPS.md`، این فایل، `.gitignore`.
- **تست‌ها:** فقط آزمون باز شدن صفحه‌ها (Smoke) روی پروژه‌ی ساختگی، با کاربر مالک. هیچ محاسبه‌ای هنوز با تست مشخصه پوشش داده نشده.
- **یافته‌ی تازه:** نمونه‌ی داخلی برنامه (`SAMPLE` در `data.js`، «نیروگاه ۳ مگاواتی») طبق متن خود برنامه از فایل WBS یک پروژه‌ی واقعی ساخته شده است (R-15).
- **مرحله‌ی بعد:** ساخت دفتر مرکزی ساختگی و چند کاربر با نقش‌های مختلف؛ سپس گام 0.5 (Calculation Register) با گزارش روزانه و پیشرفت، و ساخت اولین تست‌های مشخصه در Node.js.
- **برای ادامه:** اجرای محلی: `python3 -I tools/build_synthetic.py <export.html> work/synthetic` و سپس سرو کردن `work/synthetic` روی `127.0.0.1`. داده‌ی ساختگی فقط در IndexedDB مرورگر است و با پاک کردن داده‌ی مرورگر از بین می‌رود.

## Handover Summary — جلسه‌ی ۳ (۱۴۰۵/۰۹/۰۴)

- **تصمیم:** مالک تأیید کرد نمونه‌ی داخلی «نیروگاه ۳ مگاواتی» داده‌ی واقعی است ← ADR-003.
- **انجام‌شده:** نمونه‌ی ساختگی هم‌ساختار (`tools/synthetic_sample.py`) ساخته شد. `extract_baseline.py` و `build_synthetic.py` حالا نمونه‌ی واقعی را با آن جایگزین می‌کنند. منبع استخراج‌شده و نسخه‌ی آزمایشی دوباره ساخته شدند (شماره‌ی قرارداد واقعی در هیچ‌کدام نیست). «باز کردن نمونه» با نمونه‌ی ساختگی آزموده شد: بدون خطا.
- **یافته‌ی تازه:** دست‌کم ۱۰ وصله‌ی یک‌باره‌ی داده داخل کد (TD-18، R-16)، از جمله داده‌ی تجاری واقعی (برآورد کابل‌کشی، نرخ‌نامه، پیشنهاد قیمت) و یک پاک‌سازی کامل پرسنل و قراردادها. در پایگاه داده‌ی آزمایشی هیچ داده‌ی واقعی نوشته نشده بود.
- **مرحله‌ی بعد:** بدون تغییر (دفتر مرکزی و کاربران ساختگی، سپس گام 0.5)، با بررسی دوباره‌ی وصله‌های یک‌باره هنگام ساخت دفتر مرکزی آزمایشی.

## Handover Summary — جلسه‌ی ۴ (۱۴۰۵/۰۹/۰۴)

- **تصمیم:** ADR-004، اول ساختار و بدون داده. انتقال داده‌ی واقعی از دامنه خارج شد و بعداً در صورت نیاز به‌صورت Import انجام می‌شود.
- **انجام‌شده:**
  - `tools/sanitize.py` ساخته شد (۱۴ قاعده با لنگر متنی و assert): نمونه‌ی پروژه‌ی واقعی، **مشخصات شرکت (شناسه‌ی ملی، شماره‌ی ثبت، نام مدیرعامل، نشانی، تلفن)**، `CR_SEED`، `QTY_SEED`، `RES_SEED`، `DL_SEED`، پیشنهاد قیمت `es_auger1`، وصله‌های fix.js بندهای ۹، ۲۶، ۲۷ و ۵۸ و وصله‌ی نظر MTO (همه وابسته به یک پروژه‌ی واقعی)، و متن‌های راهنما.
  - `extract_baseline.py` و `build_synthetic.py` حالا قبل از هر کاری این پاک‌سازی را اجرا می‌کنند. منبع، نقشه‌ی توابع و نسخه‌ی آزمایشی دوباره ساخته شدند.
  - جست‌وجوی نشانه‌های داده‌ی واقعی در خروجی‌ها: فقط نام تجاری (`CO_NAME`) و فهرست عمومی شهرها باقی است.
  - همه‌ی پروژه‌ها و پایگاه داده‌ی آزمایشی پاک شد؛ آزمون ۶۲ صفحه روی نسخه‌ی پاک‌شده: بدون خطا.
  - کپی‌های موقت کد پاک‌نشده و یک خروجی ذخیره‌شده‌ی ابزار که خط ۶۲۰ را داشت حذف شدند.
- **دست‌نخورده:** نسخه‌ی عملیاتی فعلی و داده‌های آن؛ فایل مبنا در Downloads.
- **مرحله‌ی بعد:** دفتر مرکزی و کاربران ساختگی روی نسخه‌ی پاک‌شده؛ سپس Calculation Register و تست‌های مشخصه.

## Handover Summary — جلسه‌ی ۵ (۱۴۰۵/۰۹/۰۴)

- **اصلاحیه‌ی معماری از مالک:** حذف وابستگی به دفتر مرکزی ← ADR-005.
- **انجام‌شده:**
  - همه‌ی قابلیت‌های دفتر مرکزی شناسایی شد: از کد (`sc: 'o'`، ۱۴۲ بررسی `mgOffP`، ۳۴ بررسی `tlIsOff`، ۲۵ بخش کد مرتبط) و از اجرا (دفتر مرکزی ساختگی، **فقط Legacy Baseline Testing**).
  - [docs/target/LEGACY_TO_TARGET_HQ_MAPPING.md](docs/target/LEGACY_TO_TARGET_HQ_MAPPING.md): ۵۶ قابلیت با مقصد، Scope، اقدام و رفتار بدون پیش‌نیاز؛ هیچ قابلیتی حذف نشده.
  - [docs/target/TARGET_STRUCTURE.md](docs/target/TARGET_STRUCTURE.md): ساختار هدف، مرز Company Core و Company Management، Scope ۱۶ ماژول، ۸ قاعده‌ی ضدوابستگی، روش حفظ منطق.
  - [docs/TRACKS.md](docs/TRACKS.md): چهار مسیر جدا.
  - یافته: وصله‌ی «پاک‌سازی پرسنل» با ساخت دفتر مرکزی خودکار اجرا می‌شود (R-16).
  - پایگاه داده‌ی آزمایشی دوباره پاک شد و سرور محلی متوقف شد.
- **معماری جدید:** هیچ کدی نوشته نشده؛ پیشنهاد اولیه‌ی artifact که دفتر مرکزی را «فضای بالادست» می‌دانست، با ADR-005 جایگزین شد.
- **تأیید شد (بعد از جلسه):** رجیستر پایه‌ی پروژه در Core ← ADR-006.
- **مرحله‌ی بعد:** Legacy Baseline Testing با کاربران و نقش‌های ساختگی؛ سپس Calculation Register و تست‌های مشخصه.

## Handover Summary — جلسه‌ی ۶ (۱۴۰۵/۰۹/۰۴)

- **تصمیم:** رجیستر پایه‌ی پروژه در Company Core تأیید شد ← ADR-006.
- **انجام‌شده (Legacy Baseline Testing):**
  - `build_synthetic.py` حالا ۶ کاربر ساختگی دارد که با `?as=<key>` انتخاب می‌شوند (owner، pm، fin، sup، emp، ext).
  - چیدمان با توابع خود برنامه: دو پروژه‌ی ساختگی، دفتر مرکزی آزمایشی، ۱۳ نقش پیشنهادی، ۵ کاربر. اسکریپت‌ها: `tools/legacy/`.
  - نتیجه: رابط کاربری RBAC و محدوده را درست اعمال می‌کند؛ ولی همه‌ی کاربران، حتی مشاور بیرونی، از همان نشست مرورگر همه‌ی داده‌ها و فهرست دسترسی‌ها را می‌خوانند (R-02 در اجرا تأیید شد). جزئیات: `docs/phase0/LEGACY_ACCESS_TEST.md`.
- **محدودیت:** شبیه‌ساز آفلاین قواعد سرور واقعی را ندارد؛ رفتار سرور آزموده نشده است.
- **داده‌ی آزمایشی:** در IndexedDB مرورگر داخلی باقی است (برای آزمون‌های بعدی)؛ با `tools/legacy/setup_access_fixture.js` قابل بازسازی است.
- **مرحله‌ی بعد:** گام 0.5، Calculation Register و تست‌های مشخصه، شروع با گزارش روزانه ← پیشرفت ← صورت‌وضعیت مقطوع؛ و آزمون گردش‌های تأیید با همین کاربران.

## Handover Summary — جلسه‌ی ۷ (۱۴۰۵/۰۹/۰۴)

- **انجام‌شده:** پروژه به پوشه‌ی دائمی `~/parmis-platform` منتقل شد و مخزن Git ساخته شد. مخزن خصوصی GitHub: `ebrahimzadehah-svg/parmis-platform` (ساخته‌شده با GitHub Desktop؛ بررسی شد که بدون ورود قابل خواندن نیست).
- **بررسی پیش از Commit:** همه‌ی فایل‌ها برای نشانه‌های داده‌ی واقعی اسکن شدند؛ فقط فهرست عمومی شهرها و یک شناسه‌ی لنگر در `tools/sanitize.py` باقی است. فایل HTML اصلی و پوشه‌ی `work/` در `.gitignore` هستند.
- **روش کار با GitHub:** ترمینال این Mac اعتبارنامه‌ی GitHub ندارد؛ Push از GitHub Desktop انجام می‌شود. برای Push مستقیم از ترمینال می‌توان بعداً یک Deploy key مخصوص همین مخزن اضافه کرد.
- **سرور:** هنوز هیچ اتصالی برقرار نشده؛ منتظر اطلاعات هاست و کلید SSH.
- **مرحله‌ی بعد:** Calculation Register و تست‌های مشخصه (گام 0.5).

## Handover Summary — جلسه‌ی ۸ (۱۴۰۵/۰۹/۰۴)

- **انجام‌شده:** اتصال SSH به هاست جدید o2switch با کلید اختصاصی برقرار شد (پس از مجاز شدن IP توسط مالک). بررسی فقط‌خواندنی هاست انجام و در `HOSTING_ASSESSMENT.md` ثبت شد. دامنه‌ی جدید: `pax-parmis.fr`.
- **نتیجه:** هاست برای Staging، Demo و شروع Production کافی است (۴۸ گیگابایت حافظه، ۴۰۰ فرایند، PHP تا 8.5، Node.js تا 24، MariaDB 11.4، Redis، Cron). محدودیت‌ها: بدون Worker دائمی مستقل، PostgreSQL احتمالاً قدیمی (کلاینت 9.6)، WebSocket تأییدنشده، SSH وابسته به IP مجاز (IP مالک ثابت نیست).
- **روی سرور هیچ تغییری داده نشد.**
- **منتظر تأیید مالک:** SSL برای دامنه، زیردامنه‌های Staging و بقیه، پایگاه داده‌ی آزمایشی برای تأیید نسخه‌ی PostgreSQL، Composer، Dynamic DNS.
- **مرحله‌ی بعد:** ادامه‌ی Phase 0 (Calculation Register و تست‌های مشخصه)؛ سپس Phase 1 با این بررسی به‌عنوان ورودی انتخاب Stack.

## Handover Summary — جلسه‌ی ۹ (۱۴۰۵/۰۹/۰۴)

- **تصمیم:** ADR-007، ساخت روی هاست فعلی (o2switch + MariaDB 11.4)؛ بازبینی امنیتی و زیرساختی پیش از تجاری‌سازی کامل. معماری مستقل از هاست می‌ماند.
- **انجام‌شده (Business Logic Preservation):**
  - هسته‌ی محاسباتی نسخه‌ی قدیمی (`core.js`) خط‌به‌خط خوانده شد: تاریخ و تقویم شمسی، تقویم کاری، موتور CPM (۵ نوع رابطه، ۹ نوع قید، ALAP، مهلت پروژه، تقویم اختصاصی)، وزن‌دهی، پیشرفت، برنامه‌ی جاری، ارزش برنامه‌ای و کسب‌شده.
  - [CALCULATION_REGISTER.md](CALCULATION_REGISTER.md): ۴۲ محاسبه با فرمول و محل (C-01 تا C-53) و ۶ پرسش باز (Q-01 تا Q-06).
  - ابزار تست مشخصه `tools/legacy/run_core.py`: کد دست‌نخورده‌ی قدیمی را در موتور JavaScript داخلی macOS اجرا می‌کند (بدون نصب چیزی).
  - ۴ سناریو و فایل مرجع در `tests/characterization/`؛ اجرای مقایسه‌ای: هر ۴ `OK`.
  - یافته: هیچ‌کدام از ۲۴ تابع این هسته در لایه‌های بعدی بازتعریف نشده‌اند.
- **مرحله‌ی بعد:** پیشرفت فیزیکی (`phys.js`)، صورت‌وضعیت مقطوع و کسورات، سپس حقوق؛ این‌ها به وضعیت برنامه وابسته‌اند و در مرورگر روی نسخه‌ی آزمایشی ثبت می‌شوند.

## Handover Summary — جلسه‌ی ۱۰ (۱۴۰۵/۰۹/۰۴)

- **دستور مالک:** ایرادها بر پایه‌ی تجربه و استانداردهای بین‌المللی اصلاح شوند ← ADR-008.
- **انجام‌شده:**
  - [docs/target/DEVIATION_REGISTER.md](docs/target/DEVIATION_REGISTER.md): ۲۳ اصلاح هدف با مرجع (زمان‌بندی D-01 تا D-08، پول و منطقه D-10 تا D-15، قرارداد D-20 تا D-23، امنیت D-30 تا D-34) و فهرست رفتارهایی که عمداً حفظ می‌شوند.
  - پیشرفت فیزیکی (`phys.js`) خوانده و ثبت شد: C-60 تا C-66.
  - موتور صورت‌وضعیت (`pyCalcAll`) خوانده، ثبت (C-70 تا C-79) و با تست مرورگری `05_statements` قفل شد؛ نتایج دستی هم بررسی شد.
  - نسخه‌ی قدیمی و فایل‌های مرجع دست نخوردند.
- **مرحله‌ی بعد:** فهرست بها در صورت‌وضعیت (`bq.js`)، رسیدگی کارفرما (`pb.js`)، صورت‌وضعیت و کسورات پیمانکار جزء (`scx3.js`)، سپس حقوق (`pay2.js`، `hrlaw.js`، `brk.js`).

## Handover Summary — جلسه‌ی ۱۱ (۱۴۰۵/۰۹/۰۴)

- **روش:** سه تحلیل موازی فقط‌خواندنی (حقوق، پیمانکار جزء، فهرست بها و رسیدگی کارفرما)؛ هر کدام یک سند تحلیلی انگلیسی در `docs/phase0/analysis/` نوشت. سپس سناریوی پیشنهادی هر تحلیل در برنامه‌ی قدیمی اجرا شد و **همه‌ی پیش‌بینی‌های دستی با خروجی واقعی یکی بود**.
- **اصلاح مهم در شناخت کد:** بیشتر «بازتعریف»ها در واقع بسته‌بندی‌اند (نسخه‌ی قبلی صدا زده می‌شود). `tools/function_map.py` اصلاح شد: ۷۸۸ بسته‌بندی، ۱۰۶ جایگزینی. `hrCalc` سیزده لایه‌ی فعال دارد.
- **ثبت‌شده:** C-80 تا C-108 در `CALCULATION_REGISTER.md` (جمعاً ۸۵ محاسبه)؛ ۲۲ اصلاح تازه در `DEVIATION_REGISTER.md` (D-24 تا D-29، D-40 تا D-49، D-50 تا D-55).
- **تست‌های مرجع:** `06_payroll_standard`، `07_boq_review`، `08_subcontractor` (به‌علاوه‌ی `05`)؛ اجراکننده‌ی یک‌مرحله‌ای `tools/legacy/stage_browser_tests.py`. آخرین اجرا: ۴ تست هسته و ۴ تست مرورگری همه `OK`.
- **نیازمند کارشناس (نه تصمیم فنی):** درستی حقوقی جدول‌های ۱۴۰۵ و دو قاعده‌ی D-48.
- **در اجرا تأیید نشده:** D-29 (ثابت‌سازی صورت‌وضعیت خودکار) و D-53 (پرداخت دسته‌ای)؛ هر دو به داده‌ی گزارش روزانه و گردش کامل نیاز دارند.
- **مرحله‌ی بعد:** حسابداری (`acc.js`)، ارز، کارکرد و حضور (`hrSheet`)، خرید تا پرداخت؛ سپس گزارش نهایی Phase 0.

## Handover Summary — جلسه‌ی ۱۲ (۱۴۰۵/۰۹/۰۵)

- **انجام‌شده:** چهار تحلیل موازی دیگر (حسابداری و ارز، کارکرد و حضور، خرید تا پرداخت، گردش کار و فرم‌ها) در `docs/phase0/analysis/`. سناریوی هر کدام در برنامه‌ی قدیمی اجرا شد و با محاسبه‌ی دستی یکی بود. چهار تست مرجع تازه (`09` تا `12`).
- **جمع Phase 0:** ۱۰۸ محاسبه، ۷۱ اصلاح، ۸ سند تحلیلی، ۱۲ تست مرجع (۴ هسته + ۸ مرورگری)، همه `OK`. `WORKFLOW_REGISTER.md` و `docs/phase0/PHASE0_FINAL_REPORT.md` نوشته شدند.
- **یافته‌های تأییدشده با تست:** ثبت دوباره‌ی پرداخت پیمانکار در حسابداری؛ از کار افتادن شرط‌های مسیر پرداخت.
- **منتظر مالک:** تأیید ورود به Phase 1.
- **برای ادامه:** گزارش نهایی Phase 0 بخش ۸ ورودی‌های Phase 1 را فهرست کرده است.

## Handover Summary — جلسه‌ی ۱۳ (۱۴۰۵/۰۹/۰۵)

- **مالک ورود به Phase 1 را تأیید کرد.**
- **انجام‌شده:** بررسی سرور (Node.js 22 و 24 و PHP 8.4 موجود؛ ساخت برنامه‌ی Node از خط فرمان ممکن). نوشته شد: `docs/phase1/PHASE1_PLAN.md`، `TECH_STACK.md`، `TENANCY_MODEL.md`، `ARCHITECTURE_BLUEPRINT.md` (لایه‌ها، ۱۵ ماژول و سرویس با Scope و وابستگی، Data Ownership Matrix، رویدادهای اصلی، نگاشت منوی قدیمی).
- **پیشنهادهای منتظر تأیید:** ADR-009 (Modular Monolith)، ADR-010 (TypeScript سراسری، مشروط به آزمایش امکان‌سنجی)، ADR-011 (پایگاه داده‌ی مشترک، آماده برای ترکیبی).
- **مرحله‌ی بعد:** پس از تأیید، آزمایش امکان‌سنجی روی Staging؛ هم‌زمان DATA_MODEL، PERMISSION_MODEL، WORKFLOW_ENGINE، SUBSCRIPTION_MODEL، API_STRATEGY، SECURITY_ARCHITECTURE، ROADMAP.

## Handover Summary — جلسه‌ی ۱۴ (۱۴۰۵/۰۹/۰۵)

- **مالک ADR-009، ADR-010، ADR-011 و آزمایش امکان‌سنجی را تأیید کرد** («Approve all»).
- **آزمایش امکان‌سنجی موفق بود** ([FEASIBILITY_SPIKE.md](docs/phase1/FEASIBILITY_SPIKE.md)) و ADR-010 قطعی شد:
  - کد: Monorepo با npm workspaces؛ `packages/domain` (CPM تایپ‌شده در `cpm.ts`، تاریخ و پیشرفت عین کد قدیمی با `tools/legacy/extract_domain_core.py`)؛ `apps/api` (برنامه‌ی آزمایشی NestJS + Fastify + Kysely).
  - هر ۴ تست مرجع هسته با Vitest روی Node 22 در سرور می‌گذرند (Mac فعلاً Node ندارد)؛ Type check strict بدون خطا.
  - روی `https://staging.pax-parmis.fr/api`: Migration، Cron هر دقیقه (هر کار زیر ۲۰ میلی‌ثانیه)، پاسخ گرم ۰٫۲۱–۰٫۲۶ ثانیه (در حد شبکه)، شروع سرد ۱٫۵–۲ ثانیه، CPM روی سرور ۶ میلی‌ثانیه، رد ارجاع بین دو Tenant در خود پایگاه داده.
- **یافته‌ها و قیدهای تازه** (TECH_STACK بخش ۷): سقف ۴۰۰ فرایند Threadها را هم می‌شمارد ← Thread و Worker کم؛ Passenger فقط یک `listen()` می‌پذیرد؛ لاگ Passenger خواندنی نیست ← لاگ خود برنامه.
- **تغییرهای سرور** همه در `docs/ops/SERVER_CHANGELOG.md` با راه برگشت. `/api` در Staging فقط از IP مالک باز است.
- **مرحله‌ی بعد:** DATA_MODEL، PERMISSION_MODEL، WORKFLOW_ENGINE، SUBSCRIPTION_MODEL، API_STRATEGY، SECURITY_ARCHITECTURE، ROADMAP.

## Handover Summary — جلسه‌ی ۱۵ (۱۴۰۵/۰۹/۰۵)

- **انجام‌شده:** همه‌ی خروجی‌های باقی‌مانده‌ی Phase 1 به‌صورت پیش‌نویس، با هفت کار موازی و سپس بازبینی هم‌ترازی:
  - [CONVENTIONS](docs/phase1/CONVENTIONS.md) (قراردادهای مشترک: شناسه UUIDv7، پیشوند جدول هر ماژول، نشست سمت سرور، ۴۰۴ برای خارج از Tenant یا Scope، camelCase در JSON)
  - [DATA_MODEL](docs/phase1/DATA_MODEL.md) (۳۳۹ جدول، ۱۱ نمودار ERD، نگاشت همه‌ی کلیدهای داده‌ی قدیمی)
  - [PERMISSION_MODEL](docs/phase1/PERMISSION_MODEL.md)، [WORKFLOW_ENGINE](docs/phase1/WORKFLOW_ENGINE.md)، [SUBSCRIPTION_MODEL](docs/phase1/SUBSCRIPTION_MODEL.md)، [API_STRATEGY](docs/phase1/API_STRATEGY.md)، [SECURITY_ARCHITECTURE](docs/phase1/SECURITY_ARCHITECTURE.md)، [ROADMAP](docs/phase1/ROADMAP.md)، [LOGIC_OWNERSHIP](docs/phase1/LOGIC_OWNERSHIP.md)
- **Master Prompt** در `docs/MASTER_PROMPT.md` ذخیره شد تا همه‌ی سندها به شماره‌ی بندهایش ارجاع دهند.
- **هم‌ترازی:** نام جدول‌ها و ستون‌های مشترک، کدهای خطای API و وضعیت‌های اشتراک بین سندها یکی شد؛ ناهمخوانی‌های قدیمی (pnpm، فهرست تصمیم‌های باز، TRACKS، تفاوت ماژول‌های TARGET_STRUCTURE) اصلاح شد.
- **یافته:** `parseDate` در `packages/domain` لایه‌ی اولیه است؛ نسخه‌ی نهایی در `dpfix.js` (خط ۳۰۴۱۷ فایل مبنا) دو قالب ورود دستی اضافه می‌کند. در محاسبات استفاده نمی‌شود؛ هشدار در README بسته و LOGIC_OWNERSHIP.
- **مرحله‌ی بعد:** بازبینی مالک و پاسخ به [NEXT_STEPS](NEXT_STEPS.md)؛ سپس Phase 2.

## Handover Summary — جلسه‌ی ۱۶ (۱۴۰۵/۰۹/۰۵)

- **مالک همه‌ی پیشنهادها را پذیرفت** («با نظر تو موافقم و کاری که فکر می‌کنی درست است انجام بده») ← **ADR-012** با ۲۶ تصمیم صریح؛ مرز تأیید: هزینه، پرداخت واقعی، DNS، Production و داده‌ی واقعی همچنان جدا پرسیده می‌شوند. Phase 1 بسته شد.
- **CI:** `.github/workflows/ci.yml` (نگهبان فایل‌های ممنوع، Typecheck، تست‌های مرجع، ساخت؛ بدون Secret).
- **آزمایش‌های Staging:** Timeout پروکسی تا ۲۸۰ ثانیه دیده نشد؛ بدنه‌ی ۱۶ MB؛ SSE بدون Buffer کار می‌کند (پس SSE به‌جای Polling)؛ Redis روی حساب فعال نیست. نقطه‌های آزمایشی حذف شدند.
- **Phase 2:** برنامه در `docs/phase2/PHASE2_PLAN.md` (Mantine، Vazirmatn و Inter روی سرور خودمان، Astro، صفحه‌ی نمونه به‌جای Storybook).
- **Mac:** مالک Node نصب کرد (نسخه‌ی 26)؛ `npm ci`، Typecheck، ۴ تست مرجع و ساخت روی Mac گذشتند. سرور و CI روی Node 22 مرجع می‌مانند.
- **منتظر مالک:** فعال‌سازی Redis در cPanel (اختیاری، پیش از Phase 3)؛ Push.

## Handover Summary — جلسه‌ی ۱۷ (۱۴۰۵/۰۹/۰۵)

- **Phase 2 شروع شد.** `packages/ui`: Design Tokens، پیکربندی نام تجاری، سازنده‌ی تم Mantine، محاسبه‌ی کنتراست WCAG؛ ۱۸ تست. `apps/ui-gallery`: صفحه‌ی نمونه با سه جهت بصری، روشن و تیره، فارسی (راست‌به‌چپ، تقویم شمسی) و انگلیسی؛ پیش‌نمایش با `.claude/launch.json` ← `ui-gallery`.
- **باگ پیدا و رفع شد:** کلید تهی `lineHeights` در تم انگلیسی صفحه را خالی می‌کرد؛ تست برگشت اضافه شد.
- **منتظر مالک:** انتخاب یکی از سه جهت ([VISUAL_IDENTITY](docs/phase2/VISUAL_IDENTITY.md)؛ پیشنهاد: فولاد و فیروزه‌ای).

## Handover Summary — جلسه‌ی ۱۸ (۱۴۰۵/۰۹/۰۵)

- **نام محصول Pax / پکس** (ADR-014). شناسه‌های داخلی هم عوض شد: `@pax/*`، `createPaxTheme`، کوکی‌های `__Host-pax_*`. Parmis فقط برای نرم‌افزار قدیمی در اسناد تحلیل می‌ماند. نام مخزن GitHub و پوشه‌ی محلی هنوز `parmis-platform` است (با تصمیم مالک).
- **مالک رنگ و قلم نسخه‌ی اول را نپسندید** و ظاهر مدرن‌تر خواست ← ADR-013 بازگشایی شد. اضافه شد: ۳ طرح لوگو (`packages/ui/src/Logo.tsx`)، ۴ جهت رنگی تازه (آبی برقی، بنفش، زمردی، نارنجی آتشین)، ۵ قلم فارسی آزاد، سبک مدرن، و صفحه‌ی «هویت» در گالری.
- **الگوی Launchpad** برای میز کار شرکت (درخواست مالک با تصویر نمونه) با نمودارهای سنجیده.
- **منتظر مالک:** انتخاب لوگو، رنگ و قلم (پیشنهاد: مهاربند + آبی برقی + Estedad + Geist).

## Handover Summary — جلسه‌ی ۱۹ (۱۴۰۵/۰۹/۰۵)

- **لوگو:** فایل اصلی مالک (`docs/phase2/assets/pax-logo-reference.png`) با همان مختصات به SVG تبدیل شد (هم‌پوشانی ۹۶٫۳٪ و ۹۸٫۹٪). زیرنویس: Platform for Administration & eXecution.
- **هویت بصری نهایی (ADR-015):** دستور طراحی مالک اجرا شد: پنج رنگ Carbon/Graphite/Snow/Steel/Emerald، Inter و Vazirmatn، بدون گرادیان و سایه‌ی غیرضروری، گوشه‌های ۶ و ۸. **`DESIGN.md`** در ریشه‌ی مخزن: اصول، برند، توکن‌ها، حروف‌نگاری، فاصله، اجزا، ناوبری پنج بخش، داده‌نمایی، واکنش‌گرایی، RTL/LTR، حالت تیره، دسترس‌پذیری. جهت‌های رنگی و قلم‌های آزمایشی قبلی از کد حذف شدند.
- **تست:** کنتراست همه‌ی توکن‌ها و استفاده‌ی دقیق پنج رنگ دستور در `packages/ui/test`.
- **سؤال‌های باز مالک (DESIGN.md بخش ۱۵):** رنگ تیر لوگو (آبی) در برابر رنگ تأکید (زمردی)؛ دامنه‌ی زبان فرانسوی؛ نام دامنه‌ی وب‌سایت.

## Handover Summary — جلسه‌ی ۲۰ (۱۴۰۵/۰۹/۰۶)

- **رنگ تأکید آبی لوگو (ADR-016)** و **نقشه‌ی سایت** (`docs/phase2/SITEMAP.md`)؛ اسکلت Astro در `apps/site` نیمه‌کاره و **متوقف** (اسکریپت‌ها تغییر نام دادند تا ساخت سراسری را خراب نکند).
- **مالک طراحی رابط نرم‌افزار را رد کرد** و بازطراحی اساسی خواست (دستور کامل با منابع الهام Plane، Attio، Linear، Mercury، Untitled UI). ساخته شد: **`apps/ui-preview`** با سه گزینه (A شبیه Attio، B شبیه Linear، C شبیه Plane)، هر کدام هفت صفحه، فارسی و انگلیسی، روشن و تیره، دو رنگ تأکید (زمردی دستور تازه / آبی لوگو). فناوری: Tailwind v4 + Radix (الگوی shadcn/ui) + lucide + TanStack Table روی همان React و Vite. توضیح: [`docs/phase2/UI_OPTIONS.md`](docs/phase2/UI_OPTIONS.md). ۱۰۹ تست (هم‌خوانی واژه‌نامه‌ها، کنتراست).
- **منتظر مالک:** انتخاب یکی از سه گزینه و رنگ تأکید (زمردی یا آبی؛ دستور تازه زمردی پیشنهاد کرده ولی ADR-016 آبی است). سپس Design System نهایی در DESIGN.md و اجرای سراسری.

## Handover Summary — جلسه‌ی ۲۱ (۱۴۰۵/۰۹/۰۶)

- **مالک گزینه‌ی A با رنگ زمردی را انتخاب کرد (ADR-017).** لوگو با تیر آبی می‌ماند؛ ADR-016 برای رابط جایگزین شد.
- **Design System نهایی در `packages/ui` (`@pax/ui`)**: `styles.css` (توکن‌های روشن و تیره + تم Tailwind v4)، `components` (الگوی shadcn/ui روی Radix)، `charts`، `shell` (پوسته‌ی گزینه‌ی A، وابسته به Props)، `blocks`، `tokens.ts`، `brand.ts`، `Logo.tsx`، `contrast.ts`. **Mantine و `apps/ui-gallery` حذف شدند.** `apps/ui-preview` از `@pax/ui` استفاده می‌کند؛ B و C بایگانی.
- **`DESIGN.md` بازنویسی شد** مطابق کد. TECH_STACK: Tailwind + Radix + Lucide + TanStack Table.
- **تست‌ها:** ۸۳ در `packages/ui`، ۴ Preview، ۴ دامنه؛ هر ۲۱ صفحه بدون خطا بررسی شد.
- **مانده:** انتقال جدول داده به `packages/ui`؛ طراحی موبایل؛ ادامه‌ی وب‌سایت (`apps/site` متوقف) با همین Design System.

## Handover Summary — جلسه‌ی ۲۲ (۱۴۰۵/۰۹/۰۶)

- **وب‌سایت عمومی ساخته شد** (`apps/site`، Astro ایستا روی `@pax/ui`): ۸۵ صفحه = انتخاب زبان + ۲۸ صفحه × فارسی، انگلیسی، فرانسوی (خانه، فهرست ماژول‌ها، ۱۲ صفحه‌ی ماژول، ۱۴ صفحه‌ی عمومی). منوی بزرگ محصول، منوی موبایل، حالت روشن و تیره، `hreflang`، همه noindex و `robots.txt` بسته. فرم‌ها بدون Backend و غیرفعال؛ ماژول‌ها «در حال توسعه»؛ پیش‌نمایش محصول با برچسب «پیش‌نمایش طراحی». فرانسوی: ناوبری و خانه؛ بقیه انگلیسی با برچسب «Traduction à venir».
- **بررسی:** فارسی، منوی بزرگ راست‌به‌چپ، موبایل ۳۶۰ پیکسل و حالت تیره در مرورگر؛ ۷ تست سایت؛ ساخت و بررسی نوع بدون خطا.
- **نکته:** اولین ساخت Astro پیش از خاموش کردن Telemetry انجام شد (ممکن است آمار بی‌نام ابزار ارسال شده باشد)؛ اکنون `ASTRO_TELEMETRY_DISABLED=1` در همه‌ی اسکریپت‌ها.
- **مانده:** استقرار وب‌سایت روی Staging (تغییر سرور؛ جدا پرسیده می‌شود)، محتوای نهایی (Phase 8)، طراحی موبایل برنامه، انتقال جدول داده به `@pax/ui`.

## Handover Summary — جلسه‌ی ۲۳ (۱۴۰۵/۰۹/۰۶)

- **وب‌سایت روی Staging منتشر شد** (تأیید مالک): `https://staging.pax-parmis.fr/` (۸۵ صفحه). پشتیبان قبلی در `~/sites/staging/backups/20261126-before-site/`. `.htaccess` از مخزن (`apps/site/deploy/staging.htaccess`): https اجباری، سرتیترهای امنیتی، noindex، کش `/_astro/`. همه‌ی صفحه‌ها ۲۰۰، بدون درخواست بیرونی، قلم‌ها از سرور خودمان.
- **IP مالک عوض شده بود:** مالک IP تازه را به SSH اضافه کرد؛ محدودیت `/api` به IP تازه منتقل شد (از جای دیگر ۴۰۳، بررسی شد). هر بار IP عوض شود همین دو جا باید به‌روز شوند.
- **مانده:** CSP با Hash برای اسکریپت‌های درون‌خطی (Phase 3)، صفحه‌ی ۴۰۴ اختصاصی و محتوای نهایی (Phase 8)، طراحی موبایل برنامه، انتقال جدول داده به `@pax/ui`.

## Handover Summary — جلسه‌ی ۲۴ (۱۴۰۵/۰۹/۰۶)

- **اصلاحیه‌ی Master Prompt برای وب‌سایت و دامنه‌ها** دریافت شد (Premium Website Redesign & Domain Architecture). گام‌های ۱ تا ۵ انجام شد:
  - گام ۱: [`docs/website/WEBSITE_AUDIT.md`](docs/website/WEBSITE_AUDIT.md) (مهم: ادعاهای زمان حال درباره‌ی امنیت، دمو و Trial؛ جایگاه فقط ساختمانی؛ نبود SEO پایه؛ فرانسوی ناقص).
  - گام ۲: [`docs/website/BENCHMARK.md`](docs/website/BENCHMARK.md) (متن شش سایت مرجع خوانده شد؛ رنگ و حرکت از دانش قبلی).
  - گام ۳: [`docs/website/DOMAIN_ARCHITECTURE.md`](docs/website/DOMAIN_ARCHITECTURE.md) (دامنه‌ی اصلی Addon با ریشه‌ی `public_html` مشترک؛ SSL تا ۲۰۲۷/۰۲/۲۳؛ app/admin/demo/docs وجود ندارند؛ انتشار وب‌سایت مستقل از Backend ممکن است). هیچ تغییری در DNS یا Production.
  - گام ۴: دو طرح واقعی در `apps/site/src/concepts` با مسیرهای `/preview/design-a|b/` (+ `/fa/` و `/finance/`)؛ [`docs/website/DESIGN_CONCEPTS.md`](docs/website/DESIGN_CONCEPTS.md). منتشر روی Staging فقط برای IP مالک.
- **منتظر مالک (گام ۵):** انتخاب طرح A، B یا ترکیب؛ نام‌گذاری پیشنهادی ماژول‌ها (PAX Finance و…)؛ رنگ Teal سایت در برابر Emerald برنامه.

## Handover Summary — جلسه‌ی ۲۵ (۱۴۰۵/۰۹/۰۶)

- **مالک طرح A با اکوسیستم تیره‌ی B را انتخاب کرد (ADR-018).** گام‌های ۶ تا ۸ اصلاحیه‌ی وب‌سایت انجام شد:
  - گام ۶: طراحی نهایی روی **همه‌ی ۹۵ صفحه**، سه زبان کامل (تست برای کامل بودن ترجمه)، ۱۲ صفحه‌ی ماژول هر کدام با پیش‌نمایش مخصوص، صفحه‌های تازه (نقشه‌ی راه، اطلاعات حقوقی، دسترسی زودهنگام، ۴۰۴)، SEO پایه (Open Graph، JSON-LD، hreflang با x-default؛ sitemap فقط با پرچم فهرست‌شدن). همه‌ی یافته‌های بررسی جز چند مورد مستند اصلاح شد.
  - گام ۷: [`docs/website/QA_REPORT.md`](docs/website/QA_REPORT.md): Lighthouse موبایل ۸۷–۹۹، دسکتاپ ۱۰۰، دسترس‌پذیری ۱۰۰، CLS صفر، ۰ پیوند شکسته در ۱۰٬۵۵۰ پیوند.
  - گام ۸: [`docs/website/DEPLOYMENT_PLAN.md`](docs/website/DEPLOYMENT_PLAN.md) و `apps/site/deploy/production.htaccess` (منتشر نشده).
  - سندهای بند ۲۴ در `docs/website/`.
- **منتشر روی Staging** (پشتیبان قبلی روی سرور). صفحه‌ی اصلی ۳۵–۴۰ کیلوبایت با Brotli.
- **منتظر مالک:** اطلاعات صفحه‌ی حقوقی و حریم خصوصی (ناشر، مسئول داده، ایمیل عمومی)، تأیید نام ماژول‌ها و طرح‌ها و رنگ Teal، انتخاب پوشه‌ی Production، **تأیید صریح انتشار روی pax-parmis.fr**، بازبینی متن فارسی و فرانسوی توسط ویراستار.

## Handover Summary — جلسه‌ی ۲۶ (۱۴۰۵/۰۹/۰۶)

- **تکمیل Phase 2:** جدول داده‌ی عمومی در `@pax/ui/table` (۳۱ تست)؛ رفتار موبایل و تبلت نرم‌افزار در پوسته و گزینه‌ی A (۱۴۰ ترکیب بدون بیرون‌زدگی یا خطا)؛ `docs/phase3/PHASE3_PLAN.md` (منتظر تأیید شروع).
- **اصلاحیه‌ی PAX Intelligence و نمایش متحرک** دریافت شد. انجام‌شده:
  - ارزیابی و معماری پیشنهادی هوش مصنوعی در `docs/ai/` (۹ سند؛ ADR-019 پیشنهادی در AI_ARCHITECTURE بخش ۱۲؛ ۱۱ دستور نمونه‌ی مالک در AI_TOOL_REGISTRY بخش ۱۲). هیچ API یا سرویس پولی فعال نشده.
  - رابط مفهومی PAX Intelligence در `@pax/ui/ai` (پنل کناری، Ask PAX با ⌘J، جست‌وجوی سراسری با /، فهرست فرمان با ⌘K، پیش‌نمایش و تأیید اقدام، اقدام‌های ممنوع، منابع، تحلیل فایل؛ ۴۰ تست).
  - نمونه‌ی نمایش متحرک محصول (۲۲ ثانیه، بدون کتابخانه، ۴ کیلوبایت) + `PRODUCT_TOUR_STORYBOARD.md` و `MOTION_DESIGN_GUIDELINES.md` در `docs/website/`.
  - منتشر روی Staging فقط برای IP مالک: `/preview/showcase/` و `/preview/app/`.
- **منتظر مالک:** تأیید ADR-019 و معماری AI؛ تصمیم‌های باز docs/ai؛ نظر درباره‌ی نمایش متحرک (قرار گرفتن در صفحه‌ی اصلی)؛ تأیید شروع Phase 3 (که شامل آماده‌سازی‌های PR-01 تا PR-15 هوش مصنوعی است).

## Handover Summary — جلسه‌ی ۲۷ (۱۴۰۵/۰۹/۰۶)

- **تأیید Phase 2 و مجوز Phase 3 از مالک** دریافت شد. ثبت‌شده: ADR-019 (معماری AI، تأیید در سطح اصول)، ADR-020 (حافظه‌ی AI)، ADR-021 (سیاست قابل تنظیم اقدام AI)، ADR-022 (زیرساخت مستقل و آماده‌ی انتقال)، ADR-023 (بستن Phase 2، شروع Phase 3).
- **سندهای تازه:** [`docs/ai/AI_MEMORY_ARCHITECTURE.md`](docs/ai/AI_MEMORY_ARCHITECTURE.md)، [`docs/ai/AI_ACTION_POLICY.md`](docs/ai/AI_ACTION_POLICY.md)، [`docs/ops/INFRASTRUCTURE_STRATEGY.md`](docs/ops/INFRASTRUCTURE_STRATEGY.md) (محدودیت‌های واقعی هاست). وضعیت سندهای `docs/ai/` به‌روز شد.
- **برنامه‌ی Phase 3 هم‌راستا شد** ([`docs/phase3/PHASE3_PLAN.md`](docs/phase3/PHASE3_PLAN.md)): ده بسته (3.0 تا 3.9، Workflow Infrastructure بسته‌ی 3.6)، ۱۳ معیار پذیرش، تست‌های امنیتی، پنج نقطه‌ی تأیید مالک، آماده‌سازی AI با برآورد ۲۰ تا ۲۵ ساعت و فهرست دقیق.
- **بستن Phase 2 در Git:** شاخه‌ی `main`، remote `origin` (GitHub، `ebrahimzadehah-svg/parmis-platform`)؛ Commit `d6bb60e` روی origin؛ برچسب `phase-2-complete` روی همان Commit (محلی؛ با Push بعدی در GitHub Desktop می‌رود). وضعیت در لحظه‌ی برچسب: Typecheck بدون خطا؛ تست‌ها domain ۴، ui ۱۵۴، site ۲۷، ui-preview ۴ سبز؛ ساخت site (۹۵ صفحه)، ui-preview و api موفق. بررسی Secret: هیچ کلید، رمز، توکن یا IP مالک در مخزن نیست. CI فقط ساخت و تست است و **هیچ استقرار خودکاری ندارد**؛ Push چیزی منتشر نمی‌کند. تنها مورد جست‌وجوی داده‌ی واقعی (`baseline/src/07-app.js`، متن «فهرست پیش‌فرض یک نیروگاه ۳ مگاواتی») متن رابط کاربری کد قدیمی پاک‌سازی‌شده است، نه داده‌ی مشتری (ADR-003، `tools/sanitize.py`).
- **Phase 3 شروع شد — بسته‌ی 3.0 عمدتاً انجام شد:** هسته‌ی API (Module Registry، RequestContext، Deny by Default، خطای RFC 9457، تست‌های معماری)، `packages/shared`، Node 24 روی Mac، CI و Staging، اسکریپت استقرار نسخه‌دار `tools/deploy/api-staging.sh` (deploy، rollback، switch، status) با برگشت آزموده‌شده. Spike حذف شد؛ سلامت در `/api/v1/platform/health`. تست‌ها: domain ۴، shared ۱۳، api ۲۲، ui ۱۵۴، site ۲۷، ui-preview ۴؛ Typecheck بدون خطا.
- **رخداد کوچک Staging:** نصب Crontab از stdin آن را خالی کرد؛ کمتر از یک دقیقه بعد از پشتیبان بازگردانده شد (SERVER_CHANGELOG).
- **بسته‌ی 3.1 انجام شد:** لایه‌ی داده با Scope اجباری Tenant (`packages/db`)، پایگاه داده‌ی Audit جدا، کاربر Migration جدا، کاربر برنامه بدون DDL؛ Selftest روی Staging ۱۴ از ۱۴ سبز (`tools/deploy/api-staging.sh selftest`).
- **بسته‌ی 3.2 انجام شد:** Tenant، اشتراک، Snapshot نسخه‌دار Entitlement، Feature Flag، سهمیه‌ها؛ گام‌های اشتراک و ماژول در Guard سراسری؛ رزرو کلیدهای AI و Kill Switch خاموش. Selftest روی Staging (۲۵ بررسی). ماژول‌های تجاری تا ساخته شدن «به‌زودی» می‌مانند.
- **Push:** مالک اجازه داد Push origin را در GitHub Desktop خودم بزنم؛ همه‌ی Commitها تا پایان 3.1 و برچسب `phase-2-complete` روی GitHub هستند.
- **بسته‌ی 3.3 انجام شد:** هویت، ورود، MFA، نشست، CSRF، Step-up، تغییر و بازیابی رمز، دعوت (پذیرش در 3.4). Selftest روی Staging ۴۶ از ۴۶؛ Argon2id میانه‌ی ۶۹ میلی‌ثانیه روی سرور.
- **OA-1 تصمیم گرفته شد (ADR-024):** صندوق `notifications@pax-parmis.fr` با SMTP احرازشده؛ از Staging فقط به فهرست مجاز (فعلاً خالی) ارسال می‌شود.
- **بسته‌ی 3.4 انجام شد:** Company Core و موتور مجوز؛ Selftest روی Staging ۶۵ از ۶۵ (دو شرکت ساختگی، محدوده‌ی پروژه، ۴۰۴ بیرون از محدوده، جداسازی شرکت‌ها، لغو فوری، حفاظت از آخرین مدیر، عضو معلق).
- **IP مالک عوض شد (۱۴۰۵/۰۹/۰۶):** مالک IP تازه را در cPanel افزود؛ قاعده‌ی IP مسیرهای `/api` و `/preview` به‌روز شد.
- **بسته‌ی 3.5 انجام شد:** Audit با مهر زنجیره‌ای، صف کار، Outbox، Cron تازه، شماره‌گذاری، اعلان با SSE، Idempotency-Key، HTTP خروجی امن، ذخیره‌ی فایل، Cache، نرمال‌سازی فارسی. Selftest روی Staging ۷۷ از ۷۷.
- **ایمیل (ADR-024، تصمیم مالک):** فعلاً از امکانات هاست o2switch؛ سرویس جدا فقط اگر نیاز واقعی دیده شود.
- **بسته‌ی 3.6 انجام شد:** هسته‌ی موتور گردش کار؛ Golden Master قدیمی برای حل مسیر و وضعیت عیناً برابر؛ Selftest روی Staging ۱۰۲ از ۱۰۲ (جانشینی، سقف اختیار، مرحله‌ی «همه‌ی گروه‌ها»، برگشت و دور تازه، قواعد بازپس‌گیری، هم‌زمانی، زنجیره‌ی Hash، سنجاق نسخه، یادآوری مهلت، جداسازی).
- **اصلاحیه‌ی مالک: توسعه‌ی مستقل ماژول‌ها و مقایسه‌ی بین‌المللی (ADR-025)** ثبت شد: [MODULE_DEVELOPMENT_STRATEGY](docs/strategy/MODULE_DEVELOPMENT_STRATEGY.md)؛ ماژول تازه‌ی `risk`؛ HSE و Risk با اولویت بالا پس از گزارش روزانه‌ی کارگاه.
- **بسته‌ی 3.7 انجام شد:** پول و تقسیم دقیق (`packages/domain/money`).
- **بسته‌ی 3.8، بخش اول:** برنامه‌ی وب روی Staging در `https://staging.pax-parmis.fr/app/` با شرکت نمونه ([راهنما](docs/phase3/STAGING_GUIDE_3.8.md))؛ سه طرح صفحه‌ی ورود منتظر انتخاب مالک ([AUTH_DESIGN](docs/phase3/AUTH_DESIGN.md)).
- **بسته‌های 3.8 و 3.9 انجام شد** (۱۴۰۵/۰۹/۰۵): برنامه‌ی وب کامل روی Staging، ایمیل اعلان‌ها، لاگ ساخت‌یافته، CSP، پیمایش جداسازی، تمرین بازگردانی، پشتیبان رمزشده (منتظر کلید عمومی مالک، [BACKUP](docs/ops/BACKUP.md))؛ [CHANGELOG](CHANGELOG.md).
- **Phase 3 بسته شد** (ADR-027، برچسب `phase-3-complete`)؛ پشتیبان رمزشده فعال و هر روز ساعت ۰۹:۰۰ به Mac مالک منتقل می‌شود ([BACKUP](docs/ops/BACKUP.md)).
- **Phase 4-الف شروع شد:** [PHASE4_PLAN](docs/phase4/PHASE4_PLAN.md)؛ زیردامنه‌ی `admin.staging` ساخته شد (OA-4.1)؛ OA-4.2 با ADR-029 لازم نیست.
- **بسته‌های 4.1 و 4.2 انجام شد** (۱۴۰۵/۰۹/۰۶): هویت کارکنان با ورود دومرحله‌ای اجباری، برنامه‌ی Console جدا روی `admin.staging.pax-parmis.fr/api`، شرکت‌ها و Saga ساخت شرکت؛ Selftest ۱۴۳ از ۱۴۳.
- **بسته‌ی 4.3 انجام شد** (۱۴۰۵/۰۹/۰۶، ADR-029): معماری محصول ماژولار و اشتراک انعطاف‌پذیر ([PRODUCT_ARCHITECTURE](docs/strategy/PRODUCT_ARCHITECTURE.md))؛ کاتالوگ پویا و اشتراک هر شرکت در API کنسول؛ Selftest ۱۵۶ از ۱۵۶. 
- **بسته‌ی 4.4 انجام شد** (۱۴۰۵/۰۹/۰۶): رابط Console روی `https://admin.staging.pax-parmis.fr/` ([راهنمای ساده](docs/phase4/CONSOLE_GUIDE.md))؛ حساب مالک کنسول ساخته شد. 
- **Phase 4-الف بسته شد** (۱۴۰۵/۰۹/۰۶، ADR-030، برچسب `phase-4a-complete`): Selftest ۱۶۰ از ۱۶۰؛ مالک با حساب کنسول خود وارد شد. بعدی: **Phase 5** (فضای کاری شرکت و پروژه).
- **Phase 5 در جریان** (۱۴۰۵/۰۹/۰۶، [PHASE5_PLAN](docs/phase5/PHASE5_PLAN.md)): دسترسی مؤثر و استثنای فردی، فهرست ماژول‌ها، انتخاب پروژه و فضای کاری پروژه انجام شد؛ Selftest ۱۷۴ از ۱۷۴؛ [راهنمای کاربر به زبان ساده](docs/USER_MANUAL_FA.md) تحویل شد. منتظر مالک: OA-5.1 (آزمون پذیرش ناوبری) و OA-5.2 (آزمون مرورگر خودکار و محافظت هاست).
- **Phase 6 در جریان** (۱۴۰۵/۰۹/۰۶، [PHASE6_PLAN](docs/phase6/PHASE6_PLAN.md)): طراحی [project-controls](docs/modules/project-controls.md)؛ هسته‌ی زمان‌بندی با اصلاح D-01 و D-02 (برابر با Golden Master)؛ **به‌روزرسانی نقش‌ها با قالب** (ADR-031)؛ **ماژول کنترل پروژه، گام اول روی Staging**: جدول‌ها، API با محاسبه در سرور و زبانه‌ی «برنامه‌ی زمانی» در فضای کاری پروژه؛ Selftest ۱۹۷ از ۱۹۷. ماژول برای فروش منتشر نشده (OA-6.3، تصمیم مالک در کنسول). گام بعد: پیشرفت و تاریخ وضعیت، مبنا، دوره‌ها، تقویم، Import/Export.
- **بازطراحی سراسری رابط (ADR-033، ADR-032):** دو گزینه‌ی اجراپذیر A و B روی ۱۲ صفحه در `/preview/app-design/` (فقط IP مالک) منتشر شد؛ **گزینه‌ی B انتخاب و روی برنامه‌ی مشتری و کنسول اعمال شد** (پوسته‌ی تازه، «امروز من»، داشبورد پروژه، فضای کامل برنامه‌ی زمانی روی API واقعی). محک بین‌المللی و اسناد طراحی در `docs/design`.
- **بدهی به مالک:** راهنمای کاربر به زبان ساده (مالک سواد نرم‌افزاری کمی دارد): ورود و کار با برنامه، حساب‌ها، اعلان و ایمیل، پشتیبان و کلید در Passwords، حذف زمان‌بندی Mac، Push در GitHub Desktop.
