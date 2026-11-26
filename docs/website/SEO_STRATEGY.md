# راهبرد SEO وب‌سایت PAX

- **پیاده‌سازی:** `src/config.ts`، `src/layouts/Layout.astro`، `scripts/seo-integration.mjs`؛ نتایج: [QA_REPORT.md](QA_REPORT.md)

## ۱. دو محیط، یک پرچم

| | Staging (پیش‌فرض) | Production (`PAX_SITE_ENV=production`) |
|---|---|---|
| Origin برای canonical، hreflang، OG، JSON-LD | `https://staging.pax-parmis.fr` | `https://pax-parmis.fr` |
| `<meta name="robots">` | `noindex, nofollow` در همه‌ی صفحه‌ها | فقط روی ۴۰۴ و جای‌نگهدارهای Help و Docs |
| `robots.txt` | `Disallow: /` (+ سرتیتر `X-Robots-Tag` در `.htaccess`) | `Allow: /`، `Disallow: /preview/`، `Sitemap:` |
| `sitemap.xml` | **ساخته نمی‌شود** | ساخته می‌شود (۸۴ نشانی، هر نشانی با hreflang fa/en/fr + x-default) |
| `.htaccess` | `deploy/staging.htaccess` | `dist/.htaccess` از `deploy/production.htaccess.template` |

noindex و robots ابزار امنیتی نیستند؛ محدودیت دسترسی Staging جداگانه است (DOMAIN_ARCHITECTURE §۳).

## ۲. هر صفحه

- **Title:** بومی، الگو «‹عنوان صفحه› · PAX»؛ صفحه‌ی اصلی «PAX — Unified Enterprise Management Platform» به زبان صفحه.
- **Description:** بومی و یکتا؛ ۱۲۰–۱۶۰ نویسه برای صفحه‌های عمومی (تست ≥ ۷۰)؛ صفحه‌ی ماژول = ادعای ماژول.
- **Canonical:** خود صفحه روی Origin محیط؛ **hreflang** برای سه زبان + `x-default` → `/` (صفحه‌ی انتخاب زبان با canonical و description خودش).
- **Open Graph / Twitter:** `og:type`، `og:site_name`، `og:title`، `og:description`، `og:url`، `og:image` (`/og/{lang}.png`، ۱۲۰۰×۶۳۰، با `og:image:alt`)، `og:locale` + `og:locale:alternate`، `twitter:card=summary_large_image`. تصویرها با `node scripts/og-images.mjs` از Chrome محلی ساخته و در `public/og/` نگه داشته می‌شوند.
- **JSON-LD:** `Organization` (نام، نشانی، لوگو، شعار) در همه‌ی صفحه‌ها؛ `SoftwareApplication` (BusinessApplication، Web، زبان‌ها، ناشر) در صفحه‌ی اصلی؛ **بدون `aggregateRating`، `review` یا `offers`** (قیمت و امتیاز وجود ندارد).
- **ساختار:** یک `h1` در هر صفحه، Breadcrumb با `aria-current`، لینک‌های داخلی میان ماژول‌ها از گراف معماری (ماژول‌های مرتبط، ادغام‌ها، صنایع).

## ۳. محتوا و کلیدواژه‌ها (جهت‌گیری)

دسته‌ی «Unified Enterprise Management Platform» و معادل‌های fa/fr؛ نام ماژول + کار («PAX Finance — Finance & Accounting»)؛ صنایع هدف و نقش‌ها در Solutions؛ صفحه‌های Platform و Security با اصطلاحات فنی (tenant isolation، approval authority). بدون ادعای ساختگی، مشتری یا عدد (اعتبار بلندمدت برند مهم‌تر از کلیدواژه است).

## ۴. پس از انتشار (با تأیید مالک)

1. Build با `PAX_SITE_ENV=production`؛ بررسی `sitemap.xml` و canonical.
2. ثبت دامنه در **Google Search Console** (تأیید با رکورد DNS TXT یا فایل HTML در ریشه — هر دو نیاز به اقدام مالک) و **Bing Webmaster Tools**؛ ارسال `https://pax-parmis.fr/sitemap.xml`.
3. بررسی گزارش Coverage و hreflang پس از ۱–۲ هفته؛ Core Web Vitals میدانی پس از ترافیک کافی.
4. مسیرهای قدیمی: `/{lang}/trial/` → ۳۰۱ به `/early-access/`؛ `/preview/` → ۴۱۰.
5. پیش از تبدیل Help و Docs به محتوای واقعی، `noindex` آن‌ها برداشته شود (`PLACEHOLDERS` در `pages/[lang]/[page].astro`).
