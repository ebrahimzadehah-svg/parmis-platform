# Storyboard ویترین محصول، تور تعاملی و ویدئوی معرفی

- **مبنا:** اصلاحیه‌ی مالک (بخش A: Hero Animated Product Showcase)؛ ADR-018؛ [ARCHITECTURE_BLUEPRINT.md](../phase1/ARCHITECTURE_BLUEPRINT.md) §5 (تنها جریان‌های بین‌ماژولی مجاز) و §3-3؛ [MOTION_DESIGN_GUIDELINES.md](MOTION_DESIGN_GUIDELINES.md)؛ [BRAND_GUIDELINES.md](BRAND_GUIDELINES.md) §۶
- **وضعیت:** نمونه‌ی اولیه‌ی قابل مرور (Concept). وب‌سایت فعلی تغییری نکرده است.
- **مسیرها (فقط با `PAX_PREVIEW_CONCEPTS=1`):** `/preview/showcase/` (انگلیسی؛ Canonical → `/en/`)، `/preview/showcase/fa/`، `/preview/showcase/en/`، `/preview/showcase/fr/` — فایل `apps/site/src/pages/preview/showcase/[...lang].astro`. Build پیش‌فرض هیچ صفحه‌ای در این مسیر نمی‌سازد.
- **کد:** `apps/site/src/showcase/` — `script.ts` (فهرست صحنه‌ها، داده‌ی خالص)، `engine.ts` (موتور Timeline)، `ShowcaseApp.tsx` (صفحه‌ی برنامه)، `Showcase.astro` (قاب، کنترل‌ها، زیرنویس)، `Intelligence.astro` + `intelligence.ts` (نوار PAX Intelligence)، `i18n.ts` (همه‌ی متن‌ها در fa/en/fr)، `format.ts`، `boot.ts`، `showcase.css`؛ تست: `apps/site/test/showcase.test.ts`.

قاعده‌ی صداقت در هر سه بخش: برچسب «Concept preview — synthetic data» (پیش‌نمایش مفهومی — داده‌ی ساختگی / Aperçu conceptuel — données fictives) روی قاب، Caption صادقانه زیر آن، داده‌ی ساختگی (Demo Holding، EUR، نام‌ها و تأمین‌کننده‌های «Sample»)، فقط جریان‌های §5. «Risk Assessment → Corrective Action» در Blueprint نیست و نمایش داده نمی‌شود (حداکثر در اسناد با وضعیت Planned).

---

## الف) Hero Animated Product Showcase

### الف-۱. داستان و جریان Blueprint

**یک تأیید، همه‌جا به‌روز.** کاربر در PAX Procurement سفارش خرید PO-0412 (لپ‌تاپ برای کارکنان جدید، ۱۸٬۴۰۰ €) را باز می‌کند، توضیح می‌نویسد و تأیید می‌کند؛ PAX Finance تعهد را خودکار ثبت می‌کند؛ داشبورد مدیریت (PAX Management) همان عدد را فقط‌خواندنی نشان می‌دهد.

| حلقه | مبنا در Blueprint |
|---|---|
| تأیید مرحله‌ی آخر گردش کار ← وضعیت سفارش «Approved» | §5 `workflow.request.decided` → ماژول مالک سند: تغییر وضعیت |
| سفارش تأییدشده ← تعهد در مالی | §5 `procurement.po.approved` → finance: تعهد (نام رویداد روی صفحه نمایش داده می‌شود) |
| داشبورد مدیریت عدد تازه را می‌خواند | §3-3 `company-management`: «همه (فقط خواندن از Reporting)» — رویداد نیست و به همین شکل («Read-only · from Reporting») برچسب خورده است |

سناریوی دوم پیشنهادی (Site → Project Controls → Contracts → Finance) برای تور «Project delivery» نگه داشته شد؛ برای Hero، P2P کوتاه‌تر است، به پروژه وابسته نیست (جایگاه چندصنعتی ADR-018) و هر سه ماژول آن در منوی اصلی هستند.

### الف-۲. صحنه‌به‌صحنه (۲۲ ثانیه، بی‌صدا، حلقه‌ی بی‌درز)

بوم برنامه ۱۱۲۰×۶۴۰ پیکسل منطقی است. «Zoom» ضریب دوربین روی همان بوم است (۱ = کل صفحه). مختصات Cursor با `data-sc` هدف‌ها اندازه‌گیری می‌شود، بنابراین در fa خودبه‌خود آینه می‌شود (Sidebar راست، Sheet از چپ).

| زمان (s) | فصل / Caption | Cursor | دوربین | تغییر داده و رابط |
|---|---|---|---|---|
| ۰٫۰–۰٫۳ | ۱ «Procurement: سفارشی را که منتظر تأیید شماست باز کنید.» | در نقطه‌ی استراحت (پایین، سمت انتهای خط) | کل صفحه | فهرست سفارش‌ها؛ PO-0412 با نوار رنگی «In approval» |
| ۰٫۳–۱٫۴ | | حرکت به ردیف PO-0412 (۱٫۱s، inOut) | | |
| ۱٫۳–۱٫۷ | | Hover روی ردیف، کلیک در ۱٫۶۵ (فشردن + موج) | | ردیف Highlight |
| ۱٫۷–۲٫۹ | | | Zoom ×۱٫۲۲ روی کارت Sheet (۱٫۰s) | Sheet از سمت انتهای خط وارد می‌شود (۴۵۰ms، standard)؛ Scrim ملایم |
| ۳٫۰ | ۲ «با یک توضیح تأییدش کنید. PAX رویداد `procurement.po.approved` را منتشر می‌کند.» | حرکت به فیلد توضیح، کلیک ۳٫۱۵ | | فیلد Focus (حلقه‌ی Teal، Caret) |
| ۳٫۳۵–۵٫۰۵ | | | | تایپ «Within the IT budget. Approved for the January intake.» (۱٫۷s) |
| ۵٫۱۵–۶٫۱ | | حرکت به Approve، Hover، کلیک ۶٫۱ | | |
| ۶٫۲–۶٫۸ | | | | وضعیت «Approved»، مرحله‌ی ۳ از ۳ تیک سبز، شمارنده‌ی تأییدهای Sidebar ۶←۵، کارت رویداد `procurement.po.approved → finance` ظاهر می‌شود |
| ۷٫۳–۸٫۸ | | حرکت به «Finance» در Sidebar، Hover، کلیک ۸٫۸ | Zoom out به کل صفحه (۰٫۹s) | |
| ۸٫۸۵ | ۳ «مالی تعهد را خودکار ثبت می‌کند. هیچ داده‌ای دوبار وارد نمی‌شود.» | | | Crossfade به Finance › Commitments (۲۸۰ms) |
| ۹٫۳–۱۱٫۵ | | حرکت به ردیف تازه (۱۰٫۵) | Zoom ×۱٫۳ روی KPIها و فهرست | ردیف PO-0412 «Auto · Procurement» باز می‌شود (۶۵۰ms)؛ «Open commitments» ۶۱۲٬۴۰۰ € ← ۶۳۰٬۸۰۰ € (۱٫۳s، ease-out)؛ بودجه‌ی IT ۶۲٪ ← ۷۰٪؛ ستون آبان ۷۱ ← ۸۹٫۴ هزار € |
| ۱۱٫۳–۱۲٫۵ | | Hover روی ردیف | | Tooltip «Created automatically from PO-0412 · procurement.po.approved» |
| ۱۲٫۵–۱۳٫۸۵ | | حرکت به «Management»، کلیک | Zoom out | |
| ۱۳٫۹ | ۴ «داشبورد مدیریت همان اعداد را فقط‌خواندنی نشان می‌دهد.» | | | Crossfade به Executive dashboard (برچسب Read-only · from Reporting) |
| ۱۴٫۳–۱۶٫۵ | | حرکت به نقطه‌ی آبان نمودار | Zoom ×۱٫۳ روی KPIها و نمودارها | «Open commitments» ۶۱۲٫۴ ← ۶۳۰٫۸ هزار €، «Pending approvals» ۶ ← ۵، میله‌ی IT ۶۲ ← ۷۰٪، خط «Commitments, last 6 months» تا ۸۹٫۴ بالا می‌رود |
| ۱۶٫۵–۱۸٫۳ | | Hover روی نقطه | | Tooltip «Nov · €89.4k committed»؛ فهرست Activity با «PO-0412 approved · commitment … recorded in Finance» |
| ۱۸٫۳–۲۱٫۵ | | بازگشت به نقطه‌ی استراحت (۱٫۳s) | Zoom out (۱٫۱s) | مکث روی نتیجه |
| ۲۱٫۵–۲۲٫۰ | | | | Fade به رنگ زمینه، Reset بی‌انیمیشن به ۰، Fade-in (۴۲۰ms) |

### الف-۳. رفتار

| موضوع | پیاده‌سازی |
|---|---|
| شروع | فقط وقتی دست‌کم ۳۵٪ قاب در دید باشد (IntersectionObserver)؛ اندازه‌گیری و انیمیشن تا اولین دیده‌شدن انجام نمی‌شود (Lazy init) |
| توقف خودکار | خروج از دید، تب پنهان (`visibilitychange`)؛ با بازگشت ادامه می‌یابد مگر کاربر Pause زده باشد |
| کنترل‌ها | دکمه‌های واقعی با برچسب دیداری: Pause/Play، Replay، چهار دکمه‌ی فصل (پرش به آغاز فصل، با نوار پیشرفت)؛ Tab و Enter/Space |
| Reduced motion | پخش خودکار نمی‌شود؛ قاب ثابت (Poster) در `t = 11.8s` (Finance با ردیف تازه و Tooltip) + دکمه‌ی «Play the tour» + یادداشت؛ پخش به درخواست کاربر بدون Zoom و یک‌بار (بدون حلقه) |
| Poster و LCP | قاب اول HTML رندرشده در Build است (بدون تصویر، بدون JS)؛ نسبت ابعاد رزرو شده (`aspect-ratio`)؛ بدون Layout shift |
| Responsive | ≥ ۵۶۰px: کل صفحه با Zoom زمینه‌ای؛ < ۵۶۰px: قاب ۴:۵ با «دوربین دنبال‌کننده» (پنجره‌ی ۴۴۰×۵۵۰ پیکسل منطقی که همراه Cursor حرکت می‌کند) |
| دسترس‌پذیری | صفحه‌ی متحرک `inert` + `aria-hidden`؛ داستان کامل در خلاصه‌ی `sr-only` و Captionهای دیداری؛ بدون چشمک (WCAG 2.3.1)؛ Pause (WCAG 2.2.2) |
| حالت قاب ثابت (QA و تولید Poster) | `…/preview/showcase/en/#sc-t=11800` صفحه را متوقف در آن زمان باز می‌کند |

### الف-۴. چه چیزی شبیه‌سازی است

همه‌چیز: صفحه‌ها HTML ایستای ساخته‌شده از توکن‌ها و کامپوننت‌های `@pax/ui` (Badge، Code، PaxMonogram، Kbd) و الگوی همان پیش‌نمایش‌های `components/preview/` هستند، نه برنامه‌ی در حال اجرا. Cursor، تایپ، کلیک، شمارنده‌ها و نمودارها را `engine.ts` از روی `script.ts` می‌سازد. هیچ درخواست شبکه، هیچ داده‌ی واقعی و هیچ اتصال به Backend وجود ندارد.

---

## ب) Interactive Product Tour (طراحی؛ پیاده‌سازی بعدی)

### ب-۱. اصول

بدون ثبت‌نام، بدون Cookie ردیابی، فقط داده‌ی ساختگی، **هرگز متصل به Production یا هر Backend واقعی**؛ هر صفحه با برچسب Concept preview. سه زبان با RTL کامل. همان موتور و همان قالب صحنه‌ی Hero (یک منبع حقیقت؛ وقتی رابط واقعی عوض شد، فقط `ShowcaseApp`/صفحه‌ها و Selectorها به‌روز می‌شوند).

### ب-۲. اجزای رابط

| جزء | رفتار |
|---|---|
| انتخاب تور / ماژول | صفحه‌ی شروع با کارت تورها (Company overview، Procure-to-Pay، بعدها Project delivery) و فیلتر ماژول؛ هر کارت: مدت، ماژول‌ها، وضعیت ماژول‌ها (In development / Planned) |
| Hotspot | نقطه‌ی تپنده (فقط Opacity؛ در reduced-motion ثابت) روی عنصر هدف `data-sc`؛ دکمه‌ی واقعی با `aria-label` = عنوان گام |
| توضیح زمینه‌ای | Popover کنار Hotspot (جهت‌گیری منطقی، در RTL آینه): عنوان، ۱–۲ جمله، برچسب «Designed — in development» یا «Planned»، نام رویداد §5 اگر گام بین‌ماژولی است |
| ناوبری هدایت‌شده | Previous / Next، شماره‌ی گام «۳ از ۹»، نوار پیشرفت، کلیدهای ← → (در RTL معکوس)، Esc بستن Popover |
| Restart / Skip | «شروع دوباره» و «رد کردن تور» (رفتن به نمای آزاد همان صفحه با Hotspotهای خاموش) |
| تمام‌صفحه | Fullscreen API روی قاب؛ در نبود آن، Overlay تمام‌پنجره؛ Esc خروج |
| زبان | انتخاب زبان در نوار تور؛ تعویض زبان گام فعلی را حفظ می‌کند |
| پایان | خلاصه‌ی آنچه دیده شد + CTA «Request a Demo» / «Join Early Access» (بدون Free trial) |

### ب-۳. Storyboard تور ۱ — Company overview (حدود ۸ گام، بدون پروژه)

| # | صفحه | Hotspot / عمل | توضیح |
|---|---|---|---|
| ۱ | Home | کارت‌های KPI | «خانه‌ی شرکت: نقد، تأییدهای در انتظار، سفارش‌های باز» |
| ۲ | Home | صف «Waiting for your approval» | «همه‌ی تأییدها، از هر ماژول، در یک صف» |
| ۳ | Sidebar | انتخاب‌گر «No project · company-wide» | «PAX با یا بدون پروژه کار می‌کند» |
| ۴ | Management › Executive dashboard | جدول شخصیت‌های حقوقی | «چند شرکت در یک Tenant؛ دید گروه» |
| ۵ | Management | اهداف سال | «از راهبرد تا اجرا: اهداف و پیشرفت» |
| ۶ | Finance › Vouchers | ستون «Source · Auto» | «اسناد خودکار از رویدادهای ماژول‌ها (§5)» |
| ۷ | HR › Payroll | دکمه‌ی Finalize (شبیه‌سازی) | `hr.payroll.finalized` → سند تعهدی حقوق در Finance |
| ۸ | Settings (نمایشی) | زبان fa/en/fr | «چندزبانه از پایه» → پایان |

### ب-۴. Storyboard تور ۲ — Procure-to-Pay (حدود ۹ گام)

| # | صفحه | عمل کاربر | نتیجه‌ی نمایش‌داده‌شده | مبنا |
|---|---|---|---|---|
| ۱ | Procurement › Requests | «New request» و پرکردن قلم (تایپ شبیه‌سازی‌شده) | درخواست پیش‌نویس | §3-3 procurement |
| ۲ | همان | Submit | گردش کار تأیید با مراحل | Platform: Workflow |
| ۳ | Approvals | تأیید با توضیح | وضعیت سند عوض می‌شود | `workflow.request.decided` |
| ۴ | Procurement › Orders | باز کردن PO | سفارش «Approved» | — |
| ۵ | Finance › Commitments | Hotspot روی ردیف Auto | تعهد ثبت شد | `procurement.po.approved` |
| ۶ | Procurement › Receipts | «Receive goods» | رسید کالا | `procurement.goods.received` → Finance (هزینه‌ی تعهدی یا موجودی) و Site (ورود به انبار، اگر فعال است) |
| ۷ | Finance › Supplier invoices | تطبیق سه‌طرفه (نمایشی) | فاکتور خرید متعلق به Finance | §4 مالکیت داده |
| ۸ | Finance › Payments | «Post payment» | پرداخت ثبت شد | `finance.payment.posted` |
| ۹ | Procurement › Orders | Hotspot روی وضعیت پرداخت | «Paid» در Procurement | `finance.payment.posted` → procurement |

### ب-۵. رویکرد فنی

- **همان موتور:** `script.ts` با دو نوع گام تازه گسترش می‌یابد: `hotspot` (هدف، عنوان، متن، برچسب وضعیت) و `await` (Timeline تا عمل کاربر یا Next متوقف می‌ماند). هر گام تور = بازه‌ای از Timeline؛ Previous/Next = `seek` به آغاز گام (همان `frame(t)` قطعی). بنابراین Hero، تور و Poster هر سه یک فهرست صحنه‌اند.
- **صفحه‌ها:** کامپوننت‌های صفحه از `components/preview/screens/` با Hookهای `data-sc` (در نسخه‌ی تور، جدا از نسخه‌ی ایستای وب‌سایت تا صفحه‌های فعلی تغییر نکنند).
- **مسیر پیشنهادی:** `/{lang}/tour/` و `/{lang}/tour/{slug}/`، ایستا، `noindex` تا انتشار؛ حالت گام در Hash (`#step-4`) برای اشتراک و بازگشت.
- **اندازه:** موتور فعلی + تور، هدف ≤ ۱۰ KB gzip؛ صفحه‌ها HTML ایستا.
- **تست:** همان قواعد `showcase.test.ts` (فقط رویدادهای §5، کلیدهای یکسان سه زبان، هر هدف در DOM هر زبان) + تست کلید و Focus در مرورگر.

---

## ج) ویدئوی معرفی محصول «PAX — From Strategy to Execution.» (۶۰–۹۰ ثانیه؛ بعداً)

**زمان تولید:** وقتی رابط واقعی برنامه پایدار شد (پس از Pilot)، نه پیش از آن؛ تا آن زمان Hero کدی جای آن را می‌گیرد.

### ج-۱. طرح کلی

| زمان | صحنه | پیام (Caption سه‌زبانه) |
|---|---|---|
| ۰–۵ | لوگو روی Midnight، شعار | From Strategy to Execution. |
| ۵–۱۵ | Home شرکت، KPIها، صف تأیید | یک خانه برای کل کسب‌وکار |
| ۱۵–۳۰ | P2P کوتاه (مانند Hero): تأیید سفارش ← تعهد در مالی | یک تأیید، همه‌جا به‌روز |
| ۳۰–۴۵ | Site: تأیید گزارش روزانه ← پیشرفت و S-curve در Project Controls ← مقادیر صورت‌وضعیت در Contracts | `site.report.approved`؛ «Enter Once. Use Everywhere.» |
| ۴۵–۵۵ | `contracts.statement.approved` ← فاکتور فروش و سند در Finance | از اجرا تا گزارش مالی |
| ۵۵–۶۸ | داشبورد مدیریت، اهداف، چند شرکت | دید گروه، با یا بدون پروژه |
| ۶۸–۸۰ | تعویض زبان fa/en/fr و RTL؛ مجوزها و Audit | Multilingual by Design؛ Your Data. Always Yours. |
| ۸۰–۹۰ | اکوسیستم ماژول‌ها، وضعیت صادقانه، CTA | Request a Demo · Join Early Access |

### ج-۲. مسیر تولید پیشنهادی

**Playwright (ضبط رابط واقعی) → Remotion (ترکیب) → FFmpeg (کدگذاری).**

1. **داده:** Tenant نمایشی با Seed ساختگی روی محیط Staging جدا؛ هرگز داده‌ی Production.
2. **ضبط:** Playwright برنامه‌ی واقعی را با Script قطعی (`page.clock` برای زمان ثابت، Viewport ۱۹۲۰×۱۰۸۰، `deviceScaleFactor: 2`) می‌راند و از هر صحنه فریم یا `recordVideo` می‌گیرد؛ Selectorها همان `data-*` تست‌های E2E.
3. **ترکیب:** Remotion (React) Zoom، Cursor نرم، Captionها و عنوان‌ها را از یک فایل صحنه (هم‌شکل `script.ts`) و دیکشنری‌های سه‌زبانه می‌سازد؛ سه نسخه‌ی زبانی از یک منبع.
4. **کدگذاری:** FFmpeg → MP4 (H.264، ≤ ۸ Mbps برای 1080p)، WebM (VP9/AV1)، Poster JPEG/AVIF، زیرنویس WebVTT در fa/en/fr؛ میزبانی روی همان دامنه (بدون پخش‌کننده‌ی بیرونی و Cookie).

**چرا:** تصویر از رابط واقعی است (صادق)، با هر تغییر رابط دوباره قابل تولید است (همان خواسته‌ی مالک برای Hero)، قطعی و بدون ضبط دستی است، و Captionها و زبان‌ها از کد می‌آیند. Remotion برای استفاده‌ی تجاری در شرکت‌های بیش از سه نفر مجوز Company License لازم دارد؛ اگر مجوز نخواهیم، جایگزین: ضبط Playwright + Zoom/Caption با فیلترهای FFmpeg (`zoompan`, `drawtext`/`subtitles`) — ساده‌تر ولی با کنترل کمتر روی Easing.
