# Legacy-to-Target Mapping Matrix — قابلیت‌های «دفتر مرکزی»

- **تاریخ:** ۱۴۰۵/۰۹/۰۴
- **مسیر:** Target SaaS Architecture (پیشنهادی؛ نیازمند تأیید در پایان Phase 1)
- **مبنا:** ADR-005 (اصلاحیه‌ی معماری: حذف وابستگی به دفتر مرکزی)
- **شواهد نسخه‌ی قدیمی:** منوی اجرا در دفتر مرکزی آزمایشی (Legacy Baseline Testing، داده‌ی ساختگی)، قواعد `sc: 'o'` منو، ۱۴۲ بررسی `mgOffP()` و ۳۴ بررسی `tlIsOff()` در کد، و سرتیترهای بخش‌های کد. شماره‌ی خط‌ها مربوط به فایل‌های `baseline/src/` است.

## ۱. دفتر مرکزی در نسخه‌ی قدیمی واقعاً چیست؟

| جنبه | رفتار نسخه‌ی قدیمی | شاهد |
|---|---|---|
| مدل داده | یک **پروژه** با `info.kind = 'office'` و نام ثابت «دفتر مرکزی تهران»، کد `HQ` | `07-app.js:8894` (`ACT['tl.mkoff']`) |
| ظرف داده‌ی شرکت | حسابداری کل شرکت (`P.acc`)، دفتر قراردادها (`P.creg`)، برآورد و پیشنهاد قیمت، تضامین و … **داخل همین پروژه** ذخیره می‌شوند | اجرا: پروژه‌ی دفتر مرکزی ۴۷ کلید دارد، از جمله `acc` و `creg` |
| دروازه‌ی قابلیت‌ها | بیش از ۴۰ صفحه و زبانه فقط وقتی دفتر مرکزی باز است دیده می‌شوند؛ در پروژه پیام «فقط در دفتر مرکزی» | `sc: 'o'`، `mgOffP()` (۱۴۲ مورد) |
| مدیریت سیستم | کاربران، نقش‌ها، گردش کار، دسترسی‌ها، پشتیبان‌ها و خطاها فقط در دفتر مرکزی | اجرا؛ `rs.js` |
| مرجع تأیید | گردش ثابت «کارگاه گزارش و درخواست می‌دهد ← تهران تأیید می‌کند ← مالی پرداخت می‌کند» | `rs.js:11355`، `mg.js:10322` |
| مرز امنیتی | حقوق، نرخ‌ها، مبالغ قراردادها و فیش «فقط در دفتر مرکزی» | `hrsal.js`، `hrp.js`، `cfx.js` |
| رخداد جانبی | با ساخت دفتر مرکزی در محیط آزمایشی، وصله‌ی یک‌باره‌ی «پاک‌سازی کامل پرسنل و قراردادها» خودکار اجرا شد (روی داده‌ی خالی، بی‌اثر) | `hrc/v1.hrWipeDone = 'w20261110'` |

**نتیجه:** دفتر مرکزی در نسخه‌ی قدیمی سه نقش را هم‌زمان بازی می‌کند و هر سه باید از هم جدا شوند:

1. **ظرف داده‌ی سطح شرکت** ← در معماری جدید: داده‌ی سطح Tenant (و در صورت نیاز Legal Entity)، بدون هیچ پروژه‌ی ساختگی.
2. **محل نمایش قابلیت‌های سطح شرکت** ← در معماری جدید: «زمینه‌ی شرکت» (Company Context) در Company Workspace که همیشه وجود دارد.
3. **مرجع تأیید و مرز امنیتی** ← در معماری جدید: Workflow Engine + Approval Authority + Permission Scope + Field-Level Security. «دفتر مرکزی» فقط یکی از واحدهای سازمانی اختیاری است که می‌تواند شرط یک قاعده باشد.

## ۲. ماتریس نگاشت

**ستون‌ها:** مقصد = بخش مالک در معماری جدید · Scope = Company / Project / Hybrid · اقدام = Keep / Refactor / Migrate / Extend / Rebuild / Split (طبق Master Prompt بند ۳) · رفتار بدون پیش‌نیاز = آنچه وقتی ماژول‌های دیگر نیستند رخ می‌دهد.

### ۲-۱. داشبورد و تأییدها

| # | قابلیت قدیمی (دفتر مرکزی) | شاهد | مقصد | Scope | اقدام | رفتار بدون پیش‌نیاز و یادداشت |
|---|---|---|---|---|---|---|
| H-01 | داشبورد مدیرعامل: وضعیت همه‌ی پروژه‌ها | `units`، `ceo.js:14136` | Company Management (Management Dashboards) با داده از Reporting Service | Company | Rebuild | هر کارت فقط از ماژول‌های فعال پر می‌شود؛ ماژول غیرفعال «Module Not Available» نشان می‌دهد، نه صفر |
| H-02 | چک‌لیست و هشدارهای پروژه‌ها | `gck` | Project Management (نمای سبد پروژه‌ها) | Company (روی داده‌ی Project) | Migrate | فقط با ماژول Project Management |
| H-03 | منتظر تأیید من، پیگیری درخواست‌ها | `frm:apv`، `wfk` | Shared Services: Workflow Engine؛ صندوق «My Tasks / My Approvals» در پوسته‌ی Company Workspace | Company | Refactor | همیشه موجود (بخشی از Core UI) |
| H-04 | گردش ثابت «کارگاه ← تهران ← مالی» و «تأیید مدیریت کارگاه پیش از ارسال به دفتر مرکزی» | `rs.js`، `mg.js`، `wfmga.js` | Workflow Engine + Approval Authority (مراحل قابل تعریف؛ شرط می‌تواند واحد سازمانی، نقش، مبلغ یا پروژه باشد) | Hybrid | Rebuild | الگوی پیش‌فرض «سایت ← واحد مرکزی ← مالی» به‌صورت **Template** قابل حذف و تغییر عرضه می‌شود |
| H-05 | تأیید مدیرعامل در صف پرداخت پیمانکار | `scx4.js` | Approval Authority (نقش + سقف مبلغ) | Hybrid | Refactor | بدون تعریف سقف، قاعده‌ی پیش‌فرض شرکت |

### ۲-۲. قرارداد و پیمان

| # | قابلیت قدیمی | شاهد | مقصد | Scope | اقدام | رفتار بدون پیش‌نیاز و یادداشت |
|---|---|---|---|---|---|---|
| H-10 | پیمان‌های کارفرما (خلاصه‌ی همه)، کارت پیمان | `ctr:sum`، `pcard`، `ctrhq.js` | Contract Management (رجیستر قراردادهای فروش) | Hybrid | Migrate | قرارداد بدون پروژه مجاز است؛ با Project Management به پروژه وصل می‌شود |
| H-11 | در انتظار تأیید مدیریت | `ctr:pend` | Workflow Engine | Hybrid | Refactor | — |
| H-12 | برآورد و پیشنهاد قیمت پیش از قرارداد | `creg:est`، `est.js:21137` | Contract Management (Estimating & Bidding) | Company | Migrate | کتابخانه‌ی نرخ (`E.lib`) ← Master Data مشترک (Rate Library) با مالکیت Contract Management |
| H-13 | تغییرات ارسالی، دستور کارها، لوایح (نمای همه‌ی پروژه‌ها) | `ctr:vo/si/cl` | Contract Management (رکوردها متعلق به قرارداد؛ پروژه اختیاری) | Hybrid | Migrate | نمای سطح شرکت = فیلتر با Permission Scope، نه صفحه‌ی جدا |
| H-14 | دفتر قراردادهای پیمانکاران | `creg:list`، `creg.js:17705` | Contract Management (رجیستر قراردادهای خرید و پیمانکاری) | Hybrid | Migrate | — |
| H-15 | قالب‌های قرارداد | `creg:tpl` | Shared Services: Document Templates (محتوا متعلق به Contract Management) | Company | Refactor | قالب‌ها داده‌ی هر Tenant؛ قالب‌های پیش‌فرض ساختگی |
| H-16 | شماره‌گذاری قراردادها (پیشوند `PTP`) | `creg:cfg` | Shared Services: Numbering Service | Company | Refactor | پیشوند از Company Profile |
| H-17 | مشخصات حقوقی شرکت در قراردادها (نام، شناسه‌ی ملی، شماره‌ی ثبت، نماینده، نشانی) | `crDefCfg` | **Company Core: Company Profile / Legal Entities** | Company | Rebuild | یک منبع برای همه‌ی ماژول‌ها (نامه، فاکتور، قرارداد، فیش) |
| H-18 | قرارداد داخلی تجهیزات (قفل نرخ، اصلاحیه، اثر در گزارش روزانه) | `creg:ie`، `ieq.js`، `ieq2`، `ieq3` | Equipment Management (تخصیص داخلی و نرخ) + Finance (تسهیم هزینه) | Hybrid | Migrate | بدون Daily Reporting: ساعت کار دستی یا Import |
| H-19 | تضامین و سپرده‌ها | `grt.js:18233` | Finance (Treasury: Guarantees & Retentions)، با ارجاع به Contract Management | Company | Migrate | بدون Contract Management: ارجاع متنی به قرارداد |

### ۲-۳. مالی

| # | قابلیت قدیمی | شاهد | مقصد | Scope | اقدام | رفتار بدون پیش‌نیاز و یادداشت |
|---|---|---|---|---|---|---|
| H-20 | حسابداری: عملیات مالی، اسناد، مرور حساب‌ها، ترازنامه و سود و زیان، تنظیمات (ذخیره در `P.acc` پروژه‌ی دفتر مرکزی) | `ak:*`، `acc.js:18986`، `tbx.js` | Finance (General Ledger) | Company (به ازای Legal Entity) | Rebuild داده‌ای، Migrate منطقی | دفتر کل به Legal Entity تعلق دارد، نه به واحد سازمانی؛ سرفصل‌های ایرانی ← Localization Pack |
| H-21 | کدینگ تفصیلی چهارسطحی، Master Data | `mdm.js`، `dim4.js`، `dimopt.js`، `dim91.js` | Finance | Company | Migrate | پروژه، واحد سازمانی و طرف حساب به‌عنوان «بُعد» (Dimension) اختیاری |
| H-22 | سود و زیان مدیریتی پروژه | `ak:mpl` | Finance (Management Accounting) | Hybrid | Migrate | بدون Project Management: بُعد پروژه از رجیستر پایه‌ی پروژه در Core (ADR-006) |
| H-23 | صورتحساب فروش از صورت‌وضعیت تأییدشده | `sinv` | Finance (Receivables)، ورودی از Contract Management | Company | Migrate | بدون Contract Management: صدور دستی فاکتور |
| H-24 | تطبیق نقدینگی و گردش مالی پروژه‌ها؛ هزینه، دریافتی و نقدینگی پیمان‌ها؛ گزارش‌های مالی پیمان‌ها؛ گزارش‌گیری پیشرفته | `pcf`، `pfin`، `fir`، `fin5.js` | Finance (Reporting & Cash Management) | Hybrid | Migrate | Drill-Down تا سند منبع، در محدوده‌ی دسترسی |
| H-25 | تعهدات پروژه‌ها، برنامه‌ی پرداخت تعهدات، تعهد آینده | `fin:cmt`، `cmthq.js`، `cplan.js`، `cref.js` | Finance (Commitments & Payables)، ورودی از Procurement و Contract Management | Hybrid | Migrate | بدون Procurement: ثبت دستی تعهد |
| H-26 | زنجیره‌ی پرداخت: برنامه، آزادسازی، دسته‌ی پرداخت، اسناد | `parmis-pay.js` | Finance (Payments) + Workflow | Company | Migrate | **هیچ انتقال بانکی واقعی** بدون طراحی و تأیید جدا (Master Prompt بند ۱۸) |
| H-27 | پیش‌پرداخت پیمانکار جزء از مالی مرکزی | `scxadv.js` | Finance (Advances) ↔ Contract Management | Hybrid | Migrate | — |
| H-28 | سمت مرکزی چرخه‌ی تنخواه | `pc.js`، `pcc.js` | Finance (Petty Cash)؛ تنخواه‌دار در هر واحد سازمانی یا پروژه | Hybrid | Refactor | «کارگاه ↔ مرکز» ← «تنخواه‌دار ↔ واحد مالی» |
| H-29 | ترکیب هزینه (عناصر هزینه) یکسان | `ce.js:27843` | Finance (Cost Structure، Master Data) ؛ مصرف در Project Controls | Company | Migrate | — |
| H-30 | اطلاعات بانکی طرف‌های قرارداد (محافظت‌شده) | `bnk.js` | Shared Master Data: Business Partners (بانک = فیلد حساس) | Company | Refactor | Field-Level Security |

### ۲-۴. منابع انسانی و اداری

| # | قابلیت قدیمی | شاهد | مقصد | Scope | اقدام | رفتار بدون پیش‌نیاز و یادداشت |
|---|---|---|---|---|---|---|
| H-40 | بانک نفرات شرکت | `stf`، `stf.js:14219` | **تقسیم:** Company Core (Basic Employee Directory: نام، واحد، سمت، تماس، اتصال به کاربر) + HR (پرونده‌ی کامل) | Company | Split | هر مشتری، حتی بدون HR، فهرست پایه‌ی کارکنان دارد |
| H-41 | اطلاعات محرمانه‌ی کارکنان (حقوق، حساب، کد ملی) جدا از پرونده | `stfp`، `p0b.js` | HR (Sensitive Personal Data) با Field-Level Security و رمزنگاری در حالت سکون | Company | Rebuild | — |
| H-42 | ورود نفرات موجود | `sti`، `parmis-sti.js` | Shared Services: Import Service (مقصد: Core Directory یا HR) | Company | Refactor | — |
| H-43 | استخدام، قرارداد کار | `frm` (استخدام)، `hct` | HR (Recruitment، Employment Contracts) + Workflow | Company | Migrate | — |
| H-44 | اطلاعات ماهیانه، صف لیست حقوق، فیش حقوق، محاسبه‌ی حقوق، شکست حقوق | `hr:mon/pay/slp`، `tsq.js`، `slip.js`، `pay2.js`، `brk.js` | HR (Payroll) | Company | Migrate (با تست مشخصه) | قوانین ایران ← **Localization Pack (IR)**؛ ثبت هزینه در Finance از طریق Integration |
| H-45 | تنظیمات حقوق: انواع وام، کسور مستمر، عوامل، پارامترها، روش روزمزد، شعب بیمه و مالیات، جداول مالیاتی | `hr:lnt/cfd/cfi/cfa/cfn/cfb/cft` | HR (Payroll Configuration)؛ جداول قانونی در Localization Pack نسخه‌دار | Company | Refactor | — |
| H-46 | محل‌های خدمت، اطلاعات استقرار | `hr:cfl/cfs` | **Company Core (Locations / Sites)**؛ HR فقط ارجاع می‌دهد | Company | Split | جلوگیری از تکرار فهرست مکان‌ها بین HR، HSE، Equipment |
| H-47 | مشاغل و سمت‌های شرکت، نقش «اداری دفتر مرکزی» | `hr:roles`، `org.js:15059` | Company Core (Job Titles پایه) + HR (Job Architecture)؛ نقش «اداری دفتر مرکزی» ← Role Template در RBAC | Company | Split | — |
| H-48 | تقویم‌های کاری و ساعات کار | `hr:cal`، `hrcal.js` | Shared Services: Calendar Service (مصرف در HR و Project Scheduling) | Company | Refactor | — |
| H-49 | انتخاب «واحد» در صفحه‌های HR؛ نفرات همه‌ی پروژه‌ها از دفتر مرکزی | `hrunit.js`، `hrall.js` | HR با فیلتر واحد سازمانی / پروژه، کنترل‌شده با Permission Scope | Hybrid | Refactor | «دید کل شرکت» = Scope، نه مکان |
| H-50 | حقوق هرگز در پروژه دیده نمی‌شود؛ نرخ‌ها فقط در مرکز | `hrsal.js`، `hrp.js`، `cfx.js` | Company Core RBAC: Sensitive Data Field Permission | — | Rebuild | قاعده‌ی امنیتی در Backend |
| H-51 | مرخصی، مأموریت، تردد، اضافه‌کار، کسر کار، مساعده | `frm` (فرم‌های `int`) | HR (Time & Leave) روی Workflow Engine | Company | Migrate | — |
| H-52 | رسیدگی اداری دفتر مرکزی | `hrq` | HR (صف کار نقش «کارشناس اداری») = کارتابل Workflow | Company | Refactor | — |
| H-53 | گزارش روزانه‌ی دفتر مرکزی | `hqd` | Daily Reporting با زمینه‌ی واحد سازمانی (نه فقط پروژه) | Hybrid | Extend | شرکت غیرپروژه‌ای هم می‌تواند گزارش کار روزانه داشته باشد |
| H-54 | غذا، سرویس و خوابگاه | `svc`، `svc.js:12960` | Site Operations (در Daily Reporting / Project Operations) + Contract Management (قرارداد خدمات) | Hybrid | Migrate | — |
| H-55 | ماشین‌آلات و تجهیزات شرکت | `eqb` | Equipment Management (رجیستر دارایی سطح شرکت، تخصیص به پروژه یا سایت) | Hybrid | Migrate | بدون Project Management: تخصیص به سایت یا واحد |

### ۲-۵. مکاتبات، سیستم و تنظیمات

| # | قابلیت قدیمی | شاهد | مقصد | Scope | اقدام | رفتار بدون پیش‌نیاز و یادداشت |
|---|---|---|---|---|---|---|
| H-60 | دبیرخانه: کارتابل، دفتر اندیکاتور، بایگانی | `ltr`، `ltr.js:13711`، `dcx1/2` | Document Management / Correspondence | Hybrid | Migrate | — |
| H-61 | تنظیمات دبیرخانه: سربرگ، امضا، مهر | `ltr:cfg` | تقسیم: لوگو و مشخصات ← Company Core Profile؛ قالب و امضا و مهر ← Correspondence Settings | Company | Split | — |
| H-62 | صورتجلسه‌های دفتر مرکزی و اقدامات | `frm:mn`، `frm:act` | Correspondence (Meetings & Actions) با زمینه‌ی واحد سازمانی یا پروژه | Hybrid | Refactor | — |
| H-63 | شماره‌گذاری اتمیک اسناد | `dcx1.js`، `p1n.js` | Shared Services: Numbering Service | Company | Rebuild (سمت سرور) | — |
| H-64 | کاربران، نقش‌ها و مجوزها، بررسی دسترسی، سوابق تغییر | `um` | **Company Core** (Users, Membership, Roles & Permissions, Effective Access, Audit) | Company | Rebuild (Backend) | همیشه موجود، رایگان |
| H-65 | طراحی فرایندها، نقش‌های گردش کار، جانشینی، پایش | `wfd` | Shared Services: Workflow Engine؛ رابط مدیریتی در Company Core Settings | Company | Migrate | — |
| H-66 | مشخصات، ارز و نرخ تبدیل | `set:info/cur` | Company Core Settings (ارز پایه، منطقه‌ی زمانی، تقویم) + Shared FX Rate Service | Company | Refactor | منبع نرخ ارز قابل تعویض برای هر کشور |
| H-67 | دیسیپلین‌ها، فازها و روش اندازه‌گیری | `set:base,pm` | Project Management Configuration | Project (پیش‌فرض‌های سطح شرکت) | Migrate | — |
| H-68 | فرم‌ها و شماره‌گذاری | `set:frm` | Workflow (Form Definitions) + Numbering Service | Company | Refactor | — |
| H-69 | سابقه‌ی تغییرات | `audit` | Shared Services: Audit Service؛ نمایش در Company Core | Company | Rebuild | — |
| H-70 | پشتیبان‌ها | `bkv`، `p1b.js` | Infrastructure (پشتیبان سمت سرور) + Data Export برای مشتری | Platform | Rebuild | از رابط مشتری حذف می‌شود |
| H-71 | خطاهای داخلی | `errs` | Platform Owner Console (Error Monitoring) | Platform | Rebuild | از رابط مشتری حذف می‌شود |
| H-72 | بانک تأمین‌کنندگان (عنوان: دفتر مرکزی) | `vnd` | Shared Master Data: Business Partners (نقش «تأمین‌کننده» با جزئیات Procurement) | Company | Refactor | یک رجیستر طرف حساب برای Procurement، Finance و Contracts |
| H-73 | ساخت واحد «دفتر مرکزی تهران» با نام ثابت | `tl.mkoff` | **حذف مفهوم.** «دفتر مرکزی» اگر لازم باشد یک Org Unit از نوع Office در Company Core است | — | Remove (فقط مفهوم؛ منطق‌ها طبق ردیف‌های بالا منتقل شده‌اند) | تأیید مالک لازم: ADR-005 |

## ۳. خلاصه‌ی توزیع

| مقصد | تعداد ردیف |
|---|---:|
| Company Core | ۸ (از جمله ۴ تقسیم) |
| Company Management | ۱ |
| Finance | ۱۱ |
| HR | ۹ |
| Contract Management | ۷ |
| Equipment Management | ۲ |
| Document Management / Correspondence | ۳ |
| Project Management و عملیات پروژه | ۴ |
| Shared Services (Workflow، Numbering، Templates، Import، Calendar، Audit، FX، Master Data) | ۱۳ |
| Platform Owner Console / Infrastructure | ۲ |

(برخی ردیف‌ها به دو مقصد تقسیم شده‌اند، پس جمع با تعداد ردیف‌ها برابر نیست.)

**هیچ قابلیتی حذف نشده است.** تنها چیزی که حذف می‌شود مفهوم «دفتر مرکزی به‌عنوان پروژه‌ی والد و ظرف داده» است (H-73)، و حذف آن نیازمند تأیید شماست.

## ۴. آنچه هنوز باید تأیید شود

- هر ردیف این ماتریس از **منو، سرتیتر و دروازه‌های کد** استخراج شده است. منطق داخلی هر قابلیت در Calculation Register و Workflow Register (گام‌های 0.5 و 0.6) خط‌به‌خط بررسی می‌شود و ممکن است مقصد برخی ردیف‌ها دقیق‌تر شود.
- مرز نهایی ماژول‌های تجاری (مثلاً اینکه Estimating بخشی از Contract Management باشد یا ماژول جدا) در Phase 1 و با تأیید شما نهایی می‌شود.
