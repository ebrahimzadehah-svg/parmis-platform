# دفتر تصمیم‌های وب‌سایت

تصمیم‌های سطح پروژه در `DECISION_LOG.md` ثبت می‌شوند (ADR)؛ این دفتر تصمیم‌های اجرایی وب‌سایت را نگه می‌دارد. «موقت» = تا نظر صریح مالک.

| # | تصمیم | وضعیت | دلیل / مبنا |
|---|---|---|---|
| ADR-018 | **وب‌سایت = طرح A (Premium Light Enterprise) + بخش اکوسیستم تیره‌ی طرح B**؛ جایگاه چندصنعتی؛ تیتر «Your Business, Working as One.»؛ شعار «From Strategy to Execution.»؛ وضعیت‌های صادقانه | تأییدشده (مالک، ۱۴۰۵/۰۹/۰۶) | DECISION_LOG؛ [DESIGN_CONCEPTS.md](DESIGN_CONCEPTS.md) |
| D-01 | نام‌های تجاری ماژول‌ها «PAX ‹نام›» (Finance، HR، Management، Projects، Site، Engineering، Procurement، Contracts، Subcontracts، Equipment، HSEQ، Correspondence) + PAX Core | **موقت** (ADR-018 بند ۴) | DESIGN_CONCEPTS §۷ |
| D-02 | رنگ تأکید وب‌سایت Teal (پیشنهاد مالک)؛ Teal-700 `#0F766E` برای متن و دکمه روی روشن، Teal `#14B8A6` روی تیره؛ هم‌خانواده با Emerald برنامه | **موقت** (ADR-018 بند ۴) | Contrast: DESIGN_SYSTEM §۲ |
| D-03 | وضعیت‌ها: PAX Projects و پایه‌ی پلتفرم «In development»؛ ۱۱ ماژول «Planned»؛ هیچ «Available» | اجرا شد | دستور هماهنگ‌کننده بر اساس ROADMAP؛ ممیزی P2/H8؛ تست خودکار |
| D-04 | گروه‌های منو: Enterprise Management (اول) · Project & Engineering · Operations & Commercial · Governance, Safety & Risk + ستون Platform؛ ریسک فقط اشاره به PAX Projects | اجرا شد | ممیزی I1؛ Blueprint §3-3 |
| D-05 | فقط جریان‌های Blueprint §5 و وابستگی‌های §3-3 نمایش داده می‌شوند، همه با «Designed — in development» | اجرا شد | تست خودکار رویدادها |
| D-06 | بدون حالت تیره‌ی کلی در وب‌سایت؛ دو بخش تیره‌ی ثابت (اکوسیستم، CTA روی Navy لوگو) | اجرا شد | ADR-018؛ دکمه‌ی Theme قبلی (ممیزی A6) حذف شد |
| D-07 | Inter با Optical size برای Display (بدون فونت تازه)؛ Vazirmatn فقط در fa بارگذاری می‌شود | اجرا شد | DESIGN_CONCEPTS §۴؛ ممیزی F1/F2 |
| D-08 | بدون کتابخانه‌ی حرکت؛ CSS + SVG + یک IntersectionObserver؛ احترام به reduced-motion | اجرا شد | Lighthouse TBT ۰ |
| D-09 | فرم‌ها غیرفعال با یادداشت صادقانه تا وجود Endpoint عمومی API؛ «Log in» حذف و «Early access» جایگزین؛ بدون Free Trial (`/trial/` → ۳۰۱ به `/early-access/`) | اجرا شد | ممیزی U1/U2/H7 |
| D-10 | طرح‌های A و B در `src/concepts/` بایگانی شدند و فقط با `PAX_PREVIEW_CONCEPTS=1` ساخته می‌شوند (پیش‌فرض خاموش؛ `/preview/` در Production ۴۱۰) | اجرا شد | دستور Step 6 |
| D-11 | محیط با یک پرچم Build (`PAX_SITE_ENV`)؛ sitemap فقط در Production؛ Staging noindex | اجرا شد | SEO_STRATEGY |
| D-12 | تصویر OG ایستا برای هر زبان (Chrome محلی، بدون سرویس بیرونی) | اجرا شد | `scripts/og-images.mjs` |
| D-13 | CSP بدون `unsafe-inline` برای اسکریپت (Hash تنها اسکریپت درون‌خطی صفحه‌ی ریشه، تولید در Build)؛ `unsafe-inline` فقط برای `style` (متغیرهای CSS درون‌خطی پیش‌نمایش‌ها) | الگو آماده؛ منتشر نشده | DEPLOYMENT_PLAN |
| D-14 | صفحه‌های Help و Docs جای‌نگهدار صادق و `noindex` تا محتوای واقعی | اجرا شد | ممیزی U3/E8 |
| D-15 | نام طرح‌های قیمت: Starter / Business / Enterprise (fr: Entreprise؛ fa: شروع / کسب‌وکار / سازمانی)؛ بدون قیمت | **موقت** | SUBSCRIPTION_MODEL؛ مالک ممکن است یک مجموعه‌ی نام واحد بخواهد |
| D-16 | فونت سیستم برای نام «فارسی» در صفحه‌های غیرفارسی | اجرا شد | ممیزی F2 |
| D-17 | ویترین متحرک Hero (Concept): داستان P2P (`procurement.po.approved` → تعهد Finance → داشبورد مدیریت از Reporting)؛ انیمیشن کدی با موتور Timeline خودمان (CSS + WAAPI + SVG، بدون کتابخانه، ۴ KB gz)؛ ویدئوی معرفی بعداً با Playwright + Remotion + FFmpeg | **Concept** تا نظر مالک؛ فقط در `/preview/showcase/` | [MOTION_DESIGN_GUIDELINES.md](MOTION_DESIGN_GUIDELINES.md) §۱۰؛ [PRODUCT_TOUR_STORYBOARD.md](PRODUCT_TOUR_STORYBOARD.md) |

**ورودی‌های لازم از مالک:** اطلاعات ناشر برای Legal notice / Mentions légales (نام شرکت، شکل حقوقی، نشانی، RCS/SIREN، شماره‌ی VAT، مدیر انتشار، تماس)، هویت و تماس کنترل‌کننده‌ی داده برای Privacy، یک راه تماس عمومی (ایمیل)، تأیید جزئیات میزبان (o2switch)، تأیید نام ماژول‌ها و طرح‌ها و رنگ، تصمیم ریشه‌ی وب جدا برای Production، و تأیید صریح انتشار.
