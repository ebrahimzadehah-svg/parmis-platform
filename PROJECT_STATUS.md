# وضعیت پروژه

آخرین به‌روزرسانی: ۱۴۰۵/۰۹/۰۵ (2026-11-25)، جلسه‌ی ۱۵

| فاز | وضعیت |
|---|---|
| Phase 0 — Discovery & Reverse Engineering | ✅ کامل ([گزارش نهایی](docs/phase0/PHASE0_FINAL_REPORT.md)) |
| Phase 1 — Target SaaS Architecture | ✅ کامل ([برنامه](docs/phase1/PHASE1_PLAN.md)؛ تصمیم‌های بازبینی در ADR-012) |
| Phase 2 — Product Website & Design System | **در جریان** ([برنامه](docs/phase2/PHASE2_PLAN.md))؛ سه جهت بصری منتظر انتخاب مالک |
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
