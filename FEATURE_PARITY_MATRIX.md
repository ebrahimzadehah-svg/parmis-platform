# Feature Parity Matrix

وضعیت‌ها: Identified · Analyzed · Planned · In Development · Implemented · Tested · Validated · Deferred · Blocked

**قاعده:** وضعیت فقط با شاهد تغییر می‌کند. «Identified» یعنی قابلیت در کد پیدا شده؛ هنوز تحلیل نشده است. هیچ قابلیتی بدون تأیید مالک پروژه Deferred یا حذف نمی‌شود.

تصمیم انتقال (ستون آخر) در Phase 1 پر می‌شود: Keep (بدون تغییر) · Refactor · Migrate · Extend · Rebuild.

| ID | ماژول فعلی | قابلیت | محل در کد | وضعیت | تصمیم انتقال |
|---|---|---|---|---|---|
| F-001 | کنترل پروژه | WBS و ویرایش فعالیت | `views2.js` خط ۲۴۳۲ | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-002 | کنترل پروژه | گانت | `views2.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-003 | کنترل پروژه | موتور زمان‌بندی CPM و تقویم‌ها | خط ۹۳۶، `hrcal.js` | **Analyzed** (هسته: کد خوانده شد، تست مشخصه `02` و `03`؛ ویرایشگر تقویم `hrcal.js` هنوز نه) | — |
| F-004 | کنترل پروژه | نقاط عطف (هم‌گام با WBS) | `views3.js`، `msed.js`، خط ۴۷۸۴۴ | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-005 | کنترل پروژه | برنامه‌ی مبنا و بازنگری‌ها | خط ۴۸۳۹۲ | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-006 | کنترل پروژه | پیشرفت فیزیکی طبق روش‌نامه، مراحل و درصدهای نسخه‌دار | `phys.js`، خط ۴۸۹۶۴ | **Analyzed** (مدل وزن‌ها خوانده شد، C-60 تا C-66؛ تست مشخصه هنوز نه) | — |
| F-007 | کنترل پروژه | EVM | `evm.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-008 | کنترل پروژه | CBS، تعهدات، پیش‌بینی تمام‌شده | `cbs.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-009 | کنترل پروژه | پیش‌بینی نقدینگی | `cbs.js`، `cplan.js`، `pcf.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-010 | کنترل پروژه | برآورد منابع، هزینه و سود؛ بارگذاری منابع؛ هیستوگرام | `views7.js`، `rl2.js`، `rx.js`، `p6.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-011 | کنترل پروژه | مدیریت تغییرات | `chg.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-012 | کنترل پروژه | مدیریت ریسک | `risk.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-013 | کنترل پروژه | MPR، DCMA-14، بستن دوره | `final.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-014 | کنترل پروژه | ورود و خروج P6 (XER)، MS Project XML، Excel | `p6.js`، خط ۴۷۹۵۷، `xlsimp.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-015 | کنترل پروژه | سنجش تأخیر نسبت به مبنا | `dl2.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-016 | کنترل پروژه | دامنه‌ی پیمان (G/E/P/C) | `sc.js` | **Analyzed** ([فهرست کامل](docs/modules/LEGACY_PROJECT_CONTROLS_INVENTORY.md)) | — |
| F-020 | کارگاه | گزارش روزانه با گردش تأیید، متناسب با ماهیت هر واحد | `dr.js`، `drnat.js`، `dr3.js` | Identified | — |
| F-021 | کارگاه | الحاقیه و گواهی کارفرما روی گزارش روزانه | خط‌های ۴۵۲۳۲ تا ۴۶۰۳۷ | Identified | — |
| F-022 | کارگاه | دفتر مغایرت‌های گزارش روزانه | خط ۴۶۰۳۸ | Identified | — |
| F-023 | کارگاه | اکیپ‌ها و بهره‌وری | `dr.js` | Identified | — |
| F-024 | کارگاه | احجام، MTO، بالانس متریال | `views6.js`، `mtoc`، `mtod` | Identified | — |
| F-025 | کارگاه | انبار کارگاه | `X_WH` | Identified | — |
| F-026 | کارگاه | دفتر توقفات و موانع | `stp.js` | Identified | — |
| F-027 | کارگاه | خدمات رفاهی (غذا، سرویس، خوابگاه) | `svc.js` | Identified | — |
| F-028 | کارگاه | گزارش پیشرفت به کارفرما با عکس | خط‌های ۴۶۷۲۹، ۴۷۴۶۴ | Identified | — |
| F-030 | مدارک | MDR، Revision، وضعیت بررسی، ترانسمیتال، پاسخ کارفرما | `dcx3.js` | Identified | — |
| F-031 | مدارک | دفتر نظرات کارفرما و مشاور | `ecm` | Identified | — |
| F-040 | خرید | فرایند خرید: مشخصات، استعلام، پیشنهادها، مقایسه، ارسال به کارفرما | `prc.js`، `rfq.js` | **Analyzed** (C-130 تا C-133، تست `12`) | — |
| F-041 | خرید | خرید تا پرداخت با تطبیق سه‌طرفه | `p2p.js` | **Analyzed** (C-134 تا C-137، تست `12`) | — |
| F-042 | خرید | تأمین‌کنندگان | `vnd` | Identified | — |
| F-043 | خرید | پیگیری مراحل ساخت (PO، VDR، FAT، حمل، …) | `X_MS` | Identified | — |
| F-050 | قرارداد | ردیف‌ها و فهرست بها | `views4.js`، `bq.js` | **Analyzed** (C-90 تا C-93، تست `07`) | — |
| F-051 | قرارداد | صورت‌وضعیت کارفرما: ارسالی، تأییدی، کسورات، اختلافات | `pay.js`، `pb.js` | **Analyzed** (موتور محاسبه: C-70 تا C-79 با تست `05`؛ رسیدگی کارفرما: C-94 تا C-96 با تست `07`) | — |
| F-052 | قرارداد | لایحه‌ی تأخیرات و ضرر و زیان | `claim.js` | Identified | — |
| F-053 | قرارداد | دفتر قراردادها با شماره‌گذاری یکتا و قالب‌ها | `creg.js`، `crpa.js` | Identified | — |
| F-054 | قرارداد | تضامین و سپرده‌ها | `grt.js` | Identified | — |
| F-055 | قرارداد | پیش‌پرداخت و استهلاک | `adv.js` | Identified | — |
| F-056 | قرارداد | برآورد قیمت قبل از قرارداد | `est.js` | Identified | — |
| F-057 | قرارداد | قرارداد داخلی تجهیزات | `ieq.js`، `ieq2`، `ieq3` | Identified | — |
| F-058 | قرارداد | پرونده‌ی کامل پیمانکار جزء (قرارداد، کارکرد، صورت‌وضعیت، کسورات، فاکتور، پرداخت، تسویه) | `sub.js`، `scw.js`، `scx1`–`scx5`، `sst2`–`sst8` | **Analyzed** (C-100 تا C-108، تست `08`؛ مسیر پرداخت دسته‌ای در اجرا بررسی نشده) | — |
| F-059 | قرارداد | حساب‌های کنترلی (یادداشتی) قراردادها | `ctm.js` | Identified | — |
| F-060 | مالی | هزینه‌ها و مدرک هزینه | `views4.js`، `lk.js` | Identified | — |
| F-061 | مالی | تنخواه چندگانه و چرخه‌ی کامل | `pc.js`، `pcc.js` | Identified | — |
| F-062 | مالی | حسابداری رویدادمحور، سند دوطرفه خودکار | `acc.js` | **Analyzed** (C-120 تا C-127، تست `10`) | — |
| F-063 | مالی | کدینگ تفصیلی چهارسطحی، Master Data | `mdm.js`، `dim4.js`، `dimopt.js`، `dim91.js` | Identified | — |
| F-064 | مالی | مرور حساب‌ها با Drill-Down | `tbx.js` | **Analyzed** (تراز دوره در تست `10`) | — |
| F-065 | مالی | زنجیره‌ی پرداخت: برنامه، آزادسازی، دسته، اسناد | خط ۴۴۲۵۲ | **Analyzed** (C-136، C-137، تست `12`) | — |
| F-066 | مالی | صورتحساب فروش | `sinv` | Identified | — |
| F-067 | مالی | گزارش‌گیری مالی پیشرفته، سود و زیان مدیریتی | `fin5.js`، `fir.js` | Identified | — |
| F-068 | مالی | چند ارز و نمایش مبالغ | `cur.js`، `fx2`، `dispall.js` | Identified | — |
| F-069 | مالی | مرکز هزینه و کارت پیمان | `cc.js` | Identified | — |
| F-070 | منابع انسانی | بانک نفرات، پرونده‌ی پرسنلی، کد پرسنلی و مدارک | `stf.js`، `pdoc.js`، `parmis-sti` | Identified | — |
| F-071 | منابع انسانی | چرخه‌ی کار اقماری | `hr.js` | Identified | — |
| F-072 | منابع انسانی | حضور و غیاب، ساعت‌زنی، تقویم حضور | `clk.js`، `ts3.js` | **Analyzed** (C-110 تا C-114، تست `09`) | — |
| F-073 | منابع انسانی | کارکرد ماهانه با گردش تأیید | `ts2.js` | **Analyzed** (C-115، تست `09`) | — |
| F-074 | منابع انسانی | حقوق مطابق قانون کار ایران، پارامترهای قانونی نسخه‌دار، حق اولاد | `pay2.js`، `hrlaw.js` | **Analyzed** (C-80 تا C-89، تست `06`؛ درستی حقوقی اعداد ۱۴۰۵ تأیید نشده) | — |
| F-075 | منابع انسانی | شکست حقوق از خالص توافقی (محاسبه‌ی معکوس) | `brk.js` | **Analyzed** (الگوریتم خوانده شد؛ فقط `ndSolve` تست دارد) | — |
| F-076 | منابع انسانی | فیش حقوق (PDF و Excel) | `slip.js` | Identified | — |
| F-077 | منابع انسانی | وام و مساعده | `hr.js` | Identified | — |
| F-078 | منابع انسانی | چارت سازمانی پروژه | `orgc.js` | Identified | — |
| F-080 | HSE و کیفیت | ثبت HSE، شاخص‌ها، Toolbox، بازدید | `X_HL` | Identified | — |
| F-081 | HSE و کیفیت | IR، NCR، پانچ‌لیست، ITP | `FM_T`، `X_ITP` | Identified | — |
| F-090 | فرم‌ها | ۲۹ نوع فرم روی موتور مرکزی گردش کار (۳ نوع هنوز بیرون از موتور) | `fm.js`، `fme.js` | **Analyzed** (Workflow Register) | — |
| F-091 | گردش کار | موتور گردش کار با الگوی نسخه‌دار، جانشینی، کارتابل | `wf.js`، `wf2.js` | **Analyzed** (Workflow Register، تست `11`) | — |
| F-092 | گردش کار | طراح نموداری فرایندها | `wfx.js` | Identified | — |
| F-100 | دبیرخانه | نامه با شماره‌گذاری اتمیک، بایگانی، ابطال، اصلاحیه | `ltr.js`، `dcx1.js`، `dcx2.js` | Identified | — |
| F-101 | دبیرخانه | قالب چاپ و ویرایش مستقیم نامه، امضا و مهر | `ltlay.js`، `ltdrag.js`، `ltfmt.js`، خط ۴۴۰۴۲ | Identified | — |
| F-102 | دبیرخانه | صورتجلسه و اقدامات | `fm.js`، `fmreg.js` | Identified | — |
| F-110 | داشبورد | داشبورد پروژه، مدیریتی، مدیرعامل | `views1.js`، `views8.js`، `ceo.js` | Identified | — |
| F-111 | گزارش | گزارش‌های پیشرفت، ماهانه، مالی، برنامه، هفتگی | `views5.js`، `wk.js` | Identified | — |
| F-120 | سراسری | کاربران، نقش‌ها، دسترسی مؤثر، سوابق تغییر | `um.js` | Identified | — |
| F-121 | سراسری | اطلاعات محرمانه بر پایه‌ی نیاز به دانستن | `cf.js`، `cfx.js` | Identified | — |
| F-122 | سراسری | Audit Trail | `wk.js` | Identified | — |
| F-123 | سراسری | پشتیبان روزانه و بازگردانی | `p1b.js` | Identified | — |
| F-124 | سراسری | فایل‌های پیوست در پایگاه داده | `blob.js` | Identified | — |
| F-125 | سراسری | خروجی‌ها (Excel، Word، PDF، چاپ) | `exp.js`، `prt.js`، `prt2` | Identified | — |
| F-126 | سراسری | انتقال کامل به حساب دیگر | `mig.js` | Identified | — |
| F-127 | سراسری | خروجی آفلاین | `fix.js` | Identified | — |
| F-128 | سراسری | ذخیره‌ی امن با ادغام سه‌طرفه | `p0.js` | Identified | — |
| F-129 | سراسری | ثبت خطاها | `errlog.js` | Identified | — |

این فهرست اولیه است (۸۰ ردیف). در گام‌های 0.2 تا 0.6 ردیف‌ها شکسته و کامل می‌شوند.

**یادداشت ADR-004:** محتوای «فهرست نمونه» در سه قابلیت از کد پاک شد چون از یک پروژه‌ی واقعی گرفته شده بود: احجام (`QTY_SEED`، F-024)، برآورد منابع (`RES_SEED`، F-010) و رویدادهای نمونه‌ی تأخیر (`DL_SEED`، F-052)؛ همچنین قالب پیش‌فرض قرارداد فنس‌کشی (`CR_SEED`، F-053). خود قابلیت‌ها سالم‌اند (آزموده شد: دکمه‌ها بدون خطا کار می‌کنند و چیزی اضافه نمی‌کنند). در محصول جدید نمونه‌های ساختگی جایگزین می‌شوند.
