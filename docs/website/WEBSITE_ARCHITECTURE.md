# معماری وب‌سایت عمومی PAX

- **فناوری:** Astro 7 (خروجی ایستا، بدون Runtime سرور؛ ADR-010)، Tailwind CSS v4، `@pax/ui` (React فقط در زمان Build، بدون Hydration)، Lucide
- **مبنا:** ADR-018؛ [SITEMAP](../phase2/SITEMAP.md) (به‌روزشده با این سند)

## ۱. مسیرها (۹۵ صفحه در Build پیش‌فرض)

| مسیر | فایل | تعداد |
|---|---|---|
| `/` انتخاب زبان (x-default؛ تغییر مسیر با زبان مرورگر یا انتخاب ذخیره‌شده) | `pages/index.astro` | ۱ |
| `/404.html` سه‌زبانه | `pages/404.astro` | ۱ |
| `/{lang}/` خانه | `pages/[lang]/index.astro` | ۳ |
| `/{lang}/modules/` | `pages/[lang]/modules/index.astro` | ۳ |
| `/{lang}/modules/{slug}/` (۱۲ ماژول) | `pages/[lang]/modules/[slug].astro` | ۳۶ |
| `/{lang}/{page}/`: platform, solutions, industries, integrations, pricing, roadmap, security, demo, early-access, contact, about, help, docs, privacy, terms, legal | `pages/[lang]/[page].astro` | ۴۸ |
| `/{lang}/404/` | `pages/[lang]/404.astro` | ۳ |
| `/preview/…` (طرح‌های بایگانی‌شده A و B) | `pages/preview/[...path].astro` | ۰ (فقط با `PAX_PREVIEW_CONCEPTS=1`) |
| `/preview/showcase/`، `/preview/showcase/{lang}/` (ویترین متحرک Hero + نوار PAX Intelligence، Concept؛ [PRODUCT_TOUR_STORYBOARD.md](PRODUCT_TOUR_STORYBOARD.md)) | `pages/preview/showcase/[...lang].astro` → `showcase/` | ۰ (فقط با `PAX_PREVIEW_CONCEPTS=1`؛ ۴ صفحه) |

`{lang}` ∈ `fa`، `en`، `fr`؛ `trailingSlash: 'always'`. مسیر قدیمی `/{lang}/trial/` حذف شد و در `.htaccess` به `/early-access/` منتقل (301) می‌شود.

## ۲. کامپوننت‌ها

`layouts/Layout.astro` (Head کامل SEO، Header، Footer، یک اسکریپت) و کامپوننت‌های `components/` — فهرست و قرارداد هر کدام در [COMPONENT_LIBRARY.md](COMPONENT_LIBRARY.md). تنها اسکریپت سمت کاربر `scripts/client.ts` است (منوها، منوی موبایل، تب‌ها، اکوسیستم، پخش جریان‌ها، به خاطر سپردن زبان).

## ۳. مدل محتوا (`src/content/`)

| فایل | محتوا |
|---|---|
| `types.ts` | `Lang`، `T = { fa, en, fr }`، `Status` (پنج وضعیت)، `ModulePage`، `Block`، `GenericPage`، `Plan` |
| `catalog.ts` | ۱۲ ماژول (نام PAX، Descriptor، گروه، Scope، **وضعیت**، ادعا)، گروه‌های منو، توانایی‌های پلتفرم، ۲۳ ارتباط (`EDGES`: رویداد §5 یا وابستگی اختیاری §3-3)، رویدادهای §5، سه جریان، Presetها، صنایع |
| `module-pages/{slug}.ts` + `index.ts` | بدنه‌ی صفحه‌ی هر ماژول: Hero، who، standalone، values، challenges، features، workflows، reports، uses، security، faq |
| `site-pages.ts` | ۱۶ صفحه‌ی عمومی به شکل بلوک (`cards`، `rows`، `steps`، `table`، `faq`، `prose`، `note`، و بلوک‌های داده‌دار `ecosystem`، `flows`، `status`، `plans`، `industries`، `modules`، `form`، `cta`) و `PLANS` (بدون قیمت) |
| `i18n/ui.ts` | رشته‌های رابط سه زبان (ناوبری، Footer، صفحه‌ی اصلی، برچسب‌های صفحه‌ی ماژول، فرم‌ها، ۴۰۴) |

ادغام‌ها و ماژول‌های مرتبط هر صفحه از `EDGES` مشتق می‌شوند (تکرار نمی‌شوند). پیش‌نمایش هر ماژول: `components/preview/screens/{slug}.tsx` (۱۲ صفحه + overview + approvals)، قالب‌بندی عدد و تاریخ: `preview/fmt.ts`.

## ۴. ساختار صفحه‌ی ماژول

Hero (نام، وضعیت، CTA، کارت واقعیت‌ها: وضعیت، Scope، برای چه کسی، استفاده‌ی مستقل، گروه) ← چرا (۳) ← چالش ← پاسخ طراحی‌شده (۴) ← قابلیت‌ها (۶–۸) ← رابط کاربری (پیش‌نمایش ویژه‌ی همان ماژول) ← گردش‌های کار (۲) + گزارش‌ها ← یکپارچگی (از `EDGES`، با نام رویداد) ← کاربرد در صنایع (۳) ← امنیت و مجوزها ← پرسش‌ها (۳) + ماژول‌های مرتبط ← CTA.

## ۵. Build و پیکربندی

| تنظیم | اثر |
|---|---|
| پیش‌فرض (Staging) | Canonical/OG روی `https://staging.pax-parmis.fr`، `noindex`، `robots.txt` = Disallow، بدون `sitemap.xml` |
| `PAX_SITE_ENV=production` | Canonical/OG روی `https://pax-parmis.fr`، بدون noindex، `sitemap.xml` (با hreflang)، `robots.txt` باز، `dist/.htaccess` از الگو با Hash اسکریپت‌ها |
| `PAX_PREVIEW_CONCEPTS=1` | ساخت `/preview/` (طرح‌های A و B و ویترین متحرک) |

Integration `scripts/seo-integration.mjs` در پایان Build: حذف فایل‌های بی‌ارجاع `_astro/`، محاسبه‌ی Hash اسکریپت‌های درون‌خطی، و در Production نوشتن sitemap/robots/.htaccess. ابزارها: `scripts/og-images.mjs` (تصویر OG هر زبان با Chrome محلی)، `scripts/production-htaccess.mjs` (بازسازی `deploy/production.htaccess`).

## ۶. تست‌ها

`apps/site/test/content.test.ts`: ۱۲ ماژول واقعی، وضعیت صادقانه (هیچ Available)، فقط رویدادهای §5، ارجاع فقط به ماژول‌های موجود، صفحه برای هر ماژول، ۱۶ صفحه‌ی عمومی، Description ≥ ۷۰ نویسه، بدون قیمت، **ترجمه‌ی کامل هر رشته در سه زبان**، کلیدهای یکسان UI، بدون اصطلاح داخلی و ادعای ممنوع، پیش‌فرض Staging. `concepts.test.ts`: قواعد طرح‌های بایگانی‌شده. `showcase.test.ts`: ویترین متحرک (مدت ۱۵–۲۵s، ترتیب زمانی، هر هدف Cursor/دوربین در DOM هر سه زبان، کلیدهای یکسان fa/en/fr، برچسب Concept preview، فقط رویدادهای §5، بدون ادعای ممنوع).
