# ممیزی وب‌سایت عمومی PAX (Step 1 اصلاحیه‌ی وب‌سایت)

- **تاریخ:** ۱۴۰۵/۰۹/۰۵ (2026-11-26)
- **دامنه:** وب‌سایت Astro در `apps/site` (روی Design System `packages/ui`) و نسخه‌ی زنده‌ی https://staging.pax-parmis.fr (noindex)
- **روش:** خواندن کد منبع (فقط‌خواندنی)؛ دریافت هر ۸۵ صفحه‌ی زنده با `curl` (اندازه‌ی خام و Brotli، عنوان، توضیح، تعداد h1، Headerها)؛ اندازه‌گیری در مرورگر داخلی (منابع بارشده، فونت‌های واقعاً دانلودشده، اندازه‌ی DOM، سرریز در موبایل ۳۷۵px)؛ محاسبه‌ی Contrast توکن‌ها با فرمول WCAG 2.2. **Lighthouse و axe اجرا نشدند** (بخش ۶).
- **مرجع ادعاها:** `docs/phase1/SECURITY_ARCHITECTURE.md`، `TENANCY_MODEL.md`، `SUBSCRIPTION_MODEL.md`، `ROADMAP.md`، `docs/phase2/SITEMAP.md`. هیچ کدی از محصول هنوز ساخته نشده و هیچ گواهی‌ای وجود ندارد.
- شماره‌ی خط‌ها مربوط به وضعیت مخزن در لحظه‌ی ممیزی است (commit `2beb5d8`)؛ عامل دیگری هم‌زمان روی `apps/site` کار می‌کند و ممکن است خط‌ها جابه‌جا شوند.

---

## ۱. جمع‌بندی (Verdict)

وب‌سایت فعلی از نظر **فنی تمیز و صادق** است (ایستا، بدون JS خارجی، معنایی، سه‌زبانه با RTL درست، برچسب‌های «در حال توسعه» و «پیش‌نمایش طراحی») ولی از نظر **بازاریابی، جایگاه‌یابی و کیفیت بصری** در سطح یک «اسکلت مستند» است، نه یک سایت محصول در سطح Attio/Linear/Stripe/Rippling:

1. **جایگاه‌یابی اشتباه:** نخستین جمله‌ی صفحه‌ی اصلی در هر سه زبان «مدیریت پروژه و سازمان برای شرکت‌های ساخت» است و با Descriptor برند («Unified Enterprise Management Platform») در تضاد است. صفحه‌ی صنایع فقط چهار نوع پروژه‌ی ساخت را نام می‌برد و بیشتر ادعاهای ماژول‌ها (مالی، منابع انسانی، تجهیزات) به «پروژه» و «کارگاه» گره خورده‌اند. مشتری غیرپروژه‌ای (تولیدی، خدماتی، مشاوره، SME) خودش را در سایت نمی‌بیند.
2. **ظاهر «ERP-مانند»:** پس‌زمینه‌ی سفید و خاکستری، شبکه‌ای از کارت‌های با حاشیه‌ی ۱px (Contrast حاشیه ۱٫۲۷:۱)، متن بدنه‌ی ۱۳px (مقیاس تایپوگرافی برنامه، نه سایت بازاریابی)، بدون تصویر، بدون Hero بصری، بدون عمق و حرکت. تنها تصویر محصول یک جدول «اسناد و پرداخت‌ها» با مبالغ میلیاردی ریال است که دقیقاً حس ERP را تقویت می‌کند.
3. **چند ادعای بیش‌ازحد (Over-claim):** امنیت، جداسازی Tenant، رمزنگاری، SSO، پایگاه داده‌ی اختصاصی، «دموی تعاملی روی محصول واقعی» و «آزمایش رایگان ۳۰ روزه» با زمان حال بیان شده‌اند در حالی که فقط طراحی وجود دارد. وضعیت «در حال توسعه» برای هر ۱۲ ماژول هم با ROADMAP نمی‌خواند (ساخت ماژول‌ها در Phase 6 است) و سیستم وضعیت فقط دو حالت دارد.
4. **ترجمه‌ی فرانسوی ناقص:** ۲۶ صفحه از ۲۸ صفحه‌ی فرانسوی متن انگلیسی دارند (با `lang="fr"`)، و ۲۶ Meta Description فرانسوی انگلیسی‌اند.
5. **SEO فقط برای Staging آماده است:** بدون sitemap.xml، بدون Open Graph/Twitter، بدون Structured Data، صفحه‌ی 404 پیش‌فرض Apache، چند صفحه‌ی تک‌جمله‌ای.

**نتیجه:** پایه‌ی فنی (Astro ایستا، i18n، Design System، Header امنیتی، Cache) حفظ شود؛ **محتوا، معماری اطلاعات، Hero، ارائه‌ی ماژول‌ها و زبان بصری** باید از نو طراحی شوند.

---

## ۲. نقاط قوت که باید حفظ شوند

| # | نقطه‌ی قوت | شاهد |
|---|---|---|
| S1 | سایت کاملاً ایستا، بدون فایل JS خارجی؛ فقط دو Script کوچک inline (Theme پیش از Paint، بستن منوها) | `apps/site/src/layouts/Base.astro:40-48, 57-82` |
| S2 | HTML فشرده با Brotli کوچک است (۷ تا ۱۳ KB)؛ فایل‌های `/_astro/` با `immutable` یک‌ساله Cache می‌شوند؛ HTML همیشه Revalidate می‌شود | Headerهای زنده؛ `apps/site/deploy/staging.htaccess:27-36` |
| S3 | صداقت در برچسب‌گذاری: نشان «پیش‌نمایش طراحی» روی تصویر محصول، Caption «محصول هنوز عرضه نشده است»، فرم‌های غیرفعال با توضیح، «قیمت هنگام عرضه» | `src/pages/[lang]/index.astro:87-93`؛ `src/components/LeadForm.astro:70-71` |
| S4 | تصویر محصول با **کامپوننت‌های واقعی** Design System ساخته شده، `inert` و `aria-hidden` است | `src/components/Preview.tsx`؛ `index.astro:89` |
| S5 | HTML معنایی: دقیقاً یک `h1` در هر ۸۵ صفحه (اندازه‌گیری شد)، Landmarkهای header/nav/main/footer، Skip link، Breadcrumb با `aria-current` | `Base.astro:51-56`؛ `Breadcrumbs.astro` |
| S6 | `lang` و `dir` درست روی `<html>` در هر سه زبان؛ CSS منطقی (`ms-`، `me-`، `start`، `end`) و برگرداندن آیکون‌های جهت‌دار با `.flip-rtl` | `Base.astro:28`؛ `packages/ui/src/styles.css:243` |
| S7 | Canonical خودارجاع و hreflang دوطرفه (fa/en/fr + x-default) در همه‌ی صفحه‌ها | HTML زنده |
| S8 | Dark mode کامل با احترام به `prefers-color-scheme`؛ پشتیبانی از `prefers-reduced-motion` | `Base.astro:40-48`؛ `styles.css:211-213`؛ `src/styles/global.css:10` |
| S9 | Contrast توکن‌های متن اصلی در هر دو Theme از ۴٫۵:۱ بالاترند (جدول بخش ۴-۱۰) | `packages/ui/src/styles.css` |
| S10 | Headerهای امنیتی: HSTS، nosniff، X-Frame-Options، Referrer-Policy، Permissions-Policy؛ noindex سه‌لایه (meta، X-Robots-Tag، robots.txt) | `staging.htaccess:16-25` |
| S11 | محتوای متمرکز در سه فایل (`i18n/ui.ts`، `content/pages.ts`، `content/modules.ts`) و یک پرچم فهرست‌شدن (`src/config.ts`): بازنویسی محتوا ساده است | — |
| S12 | کیفیت متن فارسی در کل خوب و طبیعی است (نیم‌فاصله درست، ارقام فارسی، تقویم شمسی در پیش‌نمایش) | `src/i18n/ui.ts:10-63` |
| S13 | هیچ ادعای GDPR، گواهی (ISO/SOC)، Uptime، مشتری، Testimonial یا لوگوی مشتری روی سایت نیست (با grep روی متن همه‌ی صفحه‌ها بررسی شد) | — |

---

## ۳. اعداد اندازه‌گیری‌شده

### ۳-۱. وزن HTML (از سایت زنده، ۱۴۰۵/۰۹/۰۵)

| صفحه | خام | Brotli |
|---|---|---|
| `/` (انتخاب زبان) | 4.1 KB | 1.7 KB |
| `/en/` | 78.3 KB | 11.7 KB |
| `/fa/` | 81.1 KB | 12.8 KB |
| `/fr/` | 78.8 KB | 11.9 KB |
| `/{lang}/modules/` | 64.5–66.5 KB | 8.0–8.9 KB |
| صفحه‌ی ماژول (۳۶ صفحه) | 46.8–51.8 KB | 7.9–9.0 KB |
| صفحه‌های عمومی (۴۲ صفحه) | 39.6–46.3 KB | 6.8–8.4 KB |

- **سهم «قاب» تکراری:** کوچک‌ترین صفحه (`/en/help/` با یک جمله محتوا) ۳۹٫۶ KB است؛ یعنی حدود ۳۹ KB هر صفحه Header + Mega menu + منوی موبایل + Footer است. همه‌ی ۱۲ ماژول دو بار (Mega menu و منوی موبایل) در هر صفحه تکرار می‌شوند.
- در `/en/`: حدود **۳۰ KB** فقط ویژگی‌های `class` (Tailwind)، حدود **۱۸ KB** تگ‌های آغازین `<svg>` و **۷۷** SVG درون‌خطی (Lucide). پس از Brotli مشکل جدی نیست ولی DOM را سنگین می‌کند: **۹۴۴ عنصر** در صفحه‌ی اصلی.

### ۳-۲. انتقال کل صفحه‌ی اصلی `/en/` (بازدید اول)

| منبع | اندازه‌ی انتقال (Brotli/woff2) | Cache |
|---|---|---|
| HTML | 11.7 KB | `max-age=0` + Last-Modified |
| CSS (`/_astro/brand.*.css`، یک فایل، Render-blocking) | 10.8 KB (خام 39.1 KB) | `public, max-age=31536000, immutable` |
| Inter Variable latin | 48.3 KB | immutable |
| Vazirmatn Variable arabic | 46.3 KB | immutable |
| favicon.svg | 0.4 KB | بدون Cache-Control صریح |
| **جمع** | **≈ ۱۱۷٫۵ KB در ۵ درخواست**؛ JS خارجی: ۰ | — |

- **نکته:** صفحه‌ی انگلیسی و فرانسوی هم فونت Vazirmatn (46 KB) را دانلود می‌کنند، فقط به خاطر برچسب «فارسی» در انتخاب‌گر زبان (در مرورگر با `document.fonts` تأیید شد).
- **فونت‌ها:** ۱۰ `@font-face` با `font-display: swap` (خوب)، ولی **هیچ `<link rel="preload">`** وجود ندارد؛ فونت فقط پس از دانلود و Parse شدن CSS کشف می‌شود ← خطر FOUT و Layout Shift در Hero.
- DOMContentLoaded در مرورگر داخلی ≈ ۲۰۷ ms (با Cache گرم؛ معیار واقعی کاربر نیست).
- ارتفاع صفحه: ۲۸۷۴px در عرض ۱۳۶۶؛ **۵۶۵۱px** برای `/fa/` در موبایل ۳۷۵px.

### ۳-۳. سرور و مسیرها

| مورد | نتیجه |
|---|---|
| فشرده‌سازی | Brotli فعال (`content-encoding: br`) |
| http → https | 301 |
| بدون اسلش پایانی (`/en/pricing`) | 301 به `/en/pricing/` |
| `/sitemap.xml` | **404** |
| `/robots.txt` | `Disallow: /` (درست برای Staging) |
| صفحه‌ی ناموجود | **404 پیش‌فرض Apache** (`text/html; charset=iso-8859-1`، بدون برند و ناوبری) |
| CSP | وجود ندارد (طبق `staging.htaccess:24` به Phase 3 موکول شده) |
| HSTS | `max-age=31536000` بدون `includeSubDomains` |

### ۳-۴. Contrast توکن‌ها (WCAG 2.2، محاسبه از `packages/ui/src/styles.css`)

| جفت | Light | Dark |
|---|---|---|
| متن اصلی `fg` روی `surface` / `bg` | 17.72 / 16.97 | 19.06 (روی bg) |
| متن ثانویه `fg-2` روی `surface` / `bg` / `surface-2` | 5.28 / 5.06 / 4.81 | 7.36 / 7.76 |
| پیوند `accent-text` روی `surface` / `bg` / `accent-soft` | 5.22 / 5.00 / 4.59 | 7.69 / — / 6.49 |
| دکمه: `on-accent` روی `accent` / `accent-hover` | **4.52** / 5.22 | 6.56 |
| `warning` روی `warning-soft` (نشان پیش‌نمایش) | 4.71 | 9.69 |
| `fg-3` (فقط Chevron بردکرامب، تزئینی) | 2.56 | 3.17 |
| حاشیه‌ی Input `line-input` | 3.21 | 3.57 |
| حاشیه‌ی کارت `line` روی `surface` | 1.27 (تزئینی) | — |
| حلقه‌ی Focus روی سفید | 4.52 | 6.22 |
| رنگ آبی لوگو `#5daef4` روی سفید | 2.38 (فقط لوگو) | — |

همه‌ی جفت‌های متنی از AA عبور می‌کنند؛ دکمه‌ی اصلی Light با ۴٫۵۲ روی مرز است.

---

## ۴. یافته‌ها بر اساس بُعد

شدت: **High** = پیش از انتشار عمومی باید اصلاح شود یا با هدف مالک مستقیماً در تضاد است؛ **Medium** = کیفیت یا تبدیل را محسوس پایین می‌آورد؛ **Low** = بهبود.

### ۴-۱. Visual Design

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| V1 | زبان بصری «ابزار داخلی»: همه‌چیز کارت سفید با حاشیه‌ی ۱px خاکستری روی پس‌زمینه‌ی تقریباً سفید؛ بدون عمق، Gradient، تصویر، تصویرسازی یا حرکت | `index.astro:22-107` (۵ بخش، همه کارت)؛ Contrast حاشیه ۱٫۲۷ | High | زبان بصری مجزای «Marketing» روی همان توکن‌ها: بخش‌های تمام‌عرض با پس‌زمینه‌ی متمایز (تیره یا رنگی)، Hero بصری بزرگ، سایه و لایه، ریزحرکت‌های محترم به reduced-motion |
| V2 | مقیاس تایپوگرافی برنامه (۱۳px) روی سایت بازاریابی: `text-sm`=13px و `text-base`=14px در Theme سراسری؛ متن کارت‌ها و توضیح‌ها ۱۳px، Lead Hero فقط ۱۶px (در مرورگر اندازه‌گیری شد) | `packages/ui/src/styles.css:175-178`؛ `global.css:11` | High | مقیاس تایپوگرافی جدا برای سایت (بدنه ۱۶–۱۸px، Lead ۲۰px، Display ۵۶–۷۲px) بدون تغییر مقیاس برنامه |
| V3 | Hero بدون عنصر بصری؛ ستون دوم Hero چهار کارت متنی کوچک است. عنوان `h1` نام محصول («PAX») است، نه پیام ارزش | `index.astro:23-49` | High | Hero با پیام ارزش به‌عنوان h1، زیرعنوان، دو CTA و یک تصویر محصول بزرگ (برچسب‌دار) یا Visual مفهومی |
| V4 | تنها تصویر محصول یک جدول «Vouchers & payments» با شماره‌سند و مبالغ میلیاردی IRR است؛ حس ERP و ایران‌محور را برای مخاطب EN/FR تقویت می‌کند؛ در بخش سوم صفحه قرار دارد | `ui.ts:111-118`؛ `Preview.tsx` | Medium | چند صحنه‌ی محصول (داشبورد مدیریتی، Approval inbox، HR، HSE) با داده‌ی ساختگی بومی هر زبان (EUR برای fr/en)؛ برچسب «Concept / Design preview» حفظ شود |
| V5 | رنگ Accent فقط روی دکمه‌ها و آیکون‌های کوچک دیده می‌شود؛ صفحه‌ها تقریباً تک‌رنگ‌اند | کل سایت | Medium | استفاده‌ی سنجیده از رنگ برند در بخش‌ها، Highlightها و تصویرسازی |
| V6 | صفحه‌ی ماژول جای تصویر خالی با آیکون `ImageOff` و متن «Product preview placeholder» دارد؛ در ۳۶ صفحه «ناتمام» به نظر می‌رسد | `modules/[slug].astro:71-77` | Medium | تصویر مفهومی برچسب‌دار برای هر ماژول، یا حذف بلوک تا تصویر واقعی آماده شود |
| V7 | آیکون‌های ماژول‌ها (`HardHat` برای HSE، `Forklift` برای تجهیزات) کارگاه‌محورند | `src/components/ModuleGlyph.tsx:7-11` | Low | آیکون‌های خنثی‌تر (ShieldCheck، Wrench/Cog) |

### ۴-۲. UI/UX

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| U1 | CTA اصلی «Book a demo» و ثانویه «Free trial» به فرم‌هایی می‌رسند که دکمه‌ی ارسالشان غیرفعال است: بن‌بست تبدیل | `LeadForm.astro:70`؛ `Cta.astro:16-17` | High | تا فعال شدن API: CTA صادقانه «Join early access / Get notified» با یک راه تماس واقعی (مثلاً ایمیل عمومی شرکت) یا فرم فعال روی Endpoint عمومی |
| U2 | «Log in» در همه‌ی صفحه‌ها به `#` اشاره می‌کند | `src/config.ts:7`؛ `Header.astro:81, 107` | Medium | تا وجود `app.` پنهان شود یا به صفحه‌ی «Coming soon» برود |
| U3 | صفحه‌های تک‌جمله‌ای: Help، Docs، Privacy، Terms، About (فقط یک بخش)، Contact؛ ۷ از ۲۸ صفحه در هر زبان | `content/pages.ts:69-103` | Medium | ادغام یا پنهان کردن تا محتوا آماده شود؛ About واقعی (مأموریت، تیم/شرکت، اصول) |
| U4 | Solutions فقط بر اساس اندازه‌ی شرکت (سه کارت)؛ «بر اساس نقش» که SITEMAP وعده داده پیاده نشده؛ «بر اساس نیاز» (مثلاً «فقط مالی و HR») وجود ندارد | `pages.ts:27-35`؛ `docs/phase2/SITEMAP.md` بخش ۲ | High | Solutions بر اساس نیاز/نقش (CFO، HR، HSE، Procurement، Operations، PMO) و اندازه |
| U5 | Hero سه سطح عنوان پیاپی دارد (Eyebrow، PAX، Descriptor، Slogan، Lead): پیام اصلی گم است | `index.astro:25-31` | Medium | یک پیام اصلی + یک Lead |
| U6 | در موبایل زیر ۶۴۰px دکمه‌ی «Book a demo» از Header حذف می‌شود | `Header.astro:82` (`hidden sm:inline-flex`) | Low | CTA فشرده در Header موبایل یا Sticky CTA |

### ۴-۳. Brand Identity

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| B1 | Eyebrow صفحه‌ی اصلی («…for construction companies») با Descriptor برند («Unified Enterprise Management Platform») در تضاد است | `ui.ts:25, 81, 137` در برابر `packages/ui/src/brand.ts:18` | High | حذف Eyebrow ساخت‌محور؛ پیام چندصنعتی |
| B2 | دو نظام رنگ بی‌ارتباط: لوگو Navy `#0f2533` + Sky `#5daef4`، رابط Emerald `#168575`؛ هیچ پلی بین این دو در سایت نیست | `packages/ui/src/Logo.tsx:14-17`؛ `styles.css:52-59` | Medium | تصمیم برند برای سایت: یا Navy/Sky در بخش‌های بازاریابی و Emerald در محصول، با قاعده‌ی مستند؛ یا هماهنگ‌سازی |
| B3 | معنای نام (Platform for Administration & eXecution) در هیچ جای سایت نیامده با اینکه `LOGO_TAGLINE` وجود دارد | `packages/ui/src/Logo.tsx:19`؛ `apps/site/src/components/Logo.tsx:8-9` بدون `tagline` | Low | استفاده در About یا Footer |
| B4 | ناهمخوانی نام: `aria-label="Pax"` و `title="Pax"` در Monogram و پیش‌فرض Wordmark؛ بقیه‌ی سایت «PAX» | `packages/ui/src/Logo.tsx:38, 60`؛ HTML زنده `<title>Pax</title>` | Low | یکسان کردن به PAX |
| B5 | Slogan «From Strategy to Execution» زیر h1 به‌عنوان جمله‌ی سوم آمده و با داده‌ی جدول (ERP) پشتیبانی نمی‌شود؛ هیچ بخشی «Strategy» را نشان نمی‌دهد | `index.astro:30` | Medium | داستان «از راهبرد تا اجرا» (اهداف → برنامه → اجرا → گزارش) به‌عنوان ستون روایت صفحه‌ی اصلی |

### ۴-۴. Information Architecture

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| I1 | گروه‌بندی ماژول‌ها پروژه‌محور است: «Planning & delivery» اول، و Finance/HR/Procurement زیر «Contracts & finance» و «Organisation & resources» کنار «Subcontracts» و «Equipment» | `ui.ts:16, 72, 128`؛ `modules.ts` | High | گروه‌بندی بر اساس حوزه‌ی سازمانی (Finance & Procurement، People/HR، HSE & Quality، Operations & Projects، Governance) و نمایش ماژول‌های افقی (Finance، HR، HSE، Procurement) پیش از ماژول‌های پروژه‌ای |
| I2 | Industries فقط چهار نوع پروژه‌ی ساخت (Buildings، Infrastructure، Energy plants، Industrial & EPC) | `pages.ts:36-45` | High | صنایع هدف مالک: Engineering، EPC، Construction، Manufacturing، Industrial، Energy & Renewables، Oil & Gas، Consulting & Services، Infrastructure؛ هر کدام با ماژول‌های مرتبط |
| I3 | صفحه‌ای برای وضعیت محصول/Roadmap، Early access یا «چرا PAX» وجود ندارد؛ وضعیت فقط در برچسب ماژول‌هاست | `SITEMAP.md` بخش ۲ | Medium | صفحه‌ی Roadmap صادقانه با وضعیت‌های Available / Early access / In development / Coming soon / Planned |
| I4 | Platform و Security همپوشانی دارند (جداسازی Tenant در هر دو)؛ Integrations یک ادعای داخلی و یک برنامه‌ی Phase 7 دارد | `pages.ts:17-26, 46-53, 86-95` | Low | Platform به‌عنوان صفحه‌ی اصلی معماری؛ Security به‌عنوان Trust center با وضعیت هر کنترل |

### ۴-۵. Marketing Content

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| M1 | پیام اصلی در سه زبان ساخت‌محور است (فهرست کامل در بخش ۵) | `ui.ts:25-26, 81-82, 137-138` | High | بازنویسی با جایگاه‌یابی چندصنعتی |
| M2 | اصطلاحات داخلی پروژه روی سایت عمومی: «Phase 3/7/8» در ۳۶ صفحه، «parity test against the current software»، «capabilities come from the analysed current software»، «real demo tenant» | `ui.ts:17-20, 35, 73-76, 91, 129-132, 147`؛ `pages.ts:51, 84` | High | حذف هر «Phase» و «parity»؛ جایگزینی با وضعیت‌های عمومی و تاریخ تقریبی یا «Planned» |
| M3 | ادعاهای بیش‌ازحد درباره‌ی امنیت، دمو، آزمایش و وضعیت ماژول‌ها | بخش ۴-۱۳ | High | زمان آینده/«By design»/برچسب وضعیت |
| M4 | متن‌ها «ویژگی‌محور» و کوتاه‌اند (فهرست قابلیت با ۲ تا ۵ بولت)؛ نتیجه‌ی کسب‌وکاری، سناریو، مقایسه یا FAQ ندارند | `modules.ts` | Medium | برای هر ماژول: مسئله → نتیجه → قابلیت‌ها → «فقط این ماژول هم کار می‌کند» → FAQ |
| M5 | ارزش «Modular» به‌درستی گفته شده («every module works without a project or a head office») ولی در لایه‌ی پایین کارت پنهان است | `ui.ts:31, 87, 143` | Medium | تبدیل به پیام اصلی: «از Finance یا HR شروع کنید؛ بدون نیاز به پروژه» |

### ۴-۶. Navigation

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| N1 | منوی موبایل Integrations، About، Contact، Trial را ندارد | `Header.astro:101` | Medium | هم‌ترازی منوی موبایل با Footer/Desktop |
| N2 | دکمه‌ی منوی موبایل همیشه `aria-label="Open menu"` است، حتی وقتی باز است (رشته‌ی `closeMenu` تعریف شده ولی استفاده نشده) | `Header.astro:85`؛ `ui.ts:21, 77, 133` | Low | تغییر برچسب با وضعیت، یا تکیه بر `aria-expanded` بومی `<summary>` بدون aria-label ثابت |
| N3 | منوی موبایل Focus را درون خود نگه نمی‌دارد و صفحه‌ی پشت آن Scroll می‌شود | `Header.astro:88` (`fixed … overflow-y-auto`) بدون Scroll lock | Low | قفل Scroll بدنه و Focus containment ساده |
| N4 | صفحه‌ی ریشه `/` هر بار با `navigator.language` Redirect می‌کند و انتخاب دستی زبان را به خاطر نمی‌سپارد | `src/pages/index.astro:27-31` | Low | ذخیره‌ی انتخاب کاربر (localStorage) و اولویت دادن به آن |
| N5 | در Mega menu، ماژول صفحه‌ی جاری `aria-current` ندارد و دکمه‌ی «Product» حالت فعال نمی‌گیرد | `Header.astro:28-56` | Low | افزودن `aria-current` و حالت فعال |

### ۴-۷. Module Presentation

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| P1 | ادعای ماژول‌های افقی به پروژه/کارگاه گره خورده: Finance «from real project operations»، HR «connected to the site»، Equipment «on every project»، Company Management «projects, resources» | `modules.ts:139, 141-142, 155, 171, 195` | High | ادعای مستقل از پروژه؛ ارتباط با پروژه به‌عنوان قابلیت اختیاری |
| P2 | هر ۱۲ ماژول «In development»؛ طبق ROADMAP ساخت ماژول‌ها در Phase 6 است و اکنون Phase 2/3 در جریان است. سیستم وضعیت فقط `in-development \| available` دارد | `modules.ts:17, 22-193`؛ `StatusBadge.tsx:5-8`؛ `docs/phase1/ROADMAP.md` (Phase 6) | High | پنج وضعیت مالک (Available، Early access، In development، Coming soon، Planned) و نسبت دادن صادقانه |
| P3 | واژگان ماژول‌ها تخصصی پیمانکاری است بدون توضیح: BoQ، «statement»، «client review»، IR/NCR/ITP، MDR/CRS، «Subcontracts»، «Site & Daily Reports» | `modules.ts:68-69, 85, 92-101, 107-117` | Medium | نام و توضیح قابل‌فهم برای همه‌ی صنایع؛ اصطلاحات تخصصی در صفحه‌ی ماژول با توضیح |
| P4 | قالب صفحه‌ی ماژول یکسان و کم‌عمق (دو کارت فهرست، «Works with»، «Built for» یک‌جمله‌ای، جای تصویر خالی)؛ هیچ Visual، Use case یا ارتباط با Plan ندارد | `modules/[slug].astro` | Medium | قالب غنی: Hero ماژول، Screens، Use cases بر اساس صنعت، Integrations، وضعیت و FAQ |
| P5 | `who` (Built for) در بسیاری از ماژول‌ها «Project managers» است (Subcontracts، Procurement، Equipment) | `modules.ts:119, 134, 178` | Medium | نقش‌های سازمانی عمومی |

### ۴-۸. Responsive Design

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| R1 | جدول پیش‌نمایش در موبایل از ظرفش بیرون می‌زند و بریده می‌شود: جدول ۳۶۸px در ظرف ۲۸۹px (`overflow-hidden`) در ۳۷۵px | اندازه‌گیری در مرورگر؛ `Preview.tsx:18, 32` | Medium | نسخه‌ی موبایل پیش‌نمایش (کارت به‌جای جدول) یا تصویر جدا برای موبایل |
| R2 | صفحه‌ی اصلی موبایل ۵۶۵۱px بلند است؛ بیشتر آن کارت‌های تک‌ستونی پشت‌سرهم (۴ ارزش + ۱۲ ماژول + ۵ ستون) | اندازه‌گیری `/fa/` در ۳۷۵px | Medium | فشرده‌سازی بخش ماژول‌ها در موبایل (Tabs/Carousel یا فقط گروه‌ها) |
| R3 | سرریز افقی صفحه در موبایل وجود ندارد (scrollWidth = clientWidth = 375) | اندازه‌گیری | — | حفظ شود |
| R4 | فقط ۳۷۵px و ۱۳۶۶px نمونه‌برداری شد؛ تبلت و Landscape بررسی نشد | — | — | بخش ۶ |

### ۴-۹. Performance

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| F1 | فونت‌ها Preload نمی‌شوند؛ کشف فونت پس از CSS ← تأخیر رندر متن Hero و احتمال CLS با `swap` | HTML زنده (فقط یک `<link rel=stylesheet>`) | Medium | `preload` برای Inter latin (و Vazirmatn arabic فقط در `/fa/`)؛ `size-adjust`/fallback metrics |
| F2 | صفحه‌های en/fr فونت Vazirmatn (46 KB) را فقط برای واژه‌ی «فارسی» در انتخاب‌گر زبان دانلود می‌کنند | `document.fonts` در `/en/` | Low | نوشتن «Persian/Persan» یا Subset بسیار کوچک فقط برای این واژه |
| F3 | ≈ ۳۹ KB قاب تکراری در هر صفحه، ۷۷ SVG درون‌خطی، ۹۴۴ عنصر DOM در صفحه‌ی اصلی؛ ماژول‌ها دو بار در هر صفحه | بخش ۳-۱ | Low | یک فهرست ماژول برای هر دو منو، Sprite برای آیکون‌های تکراری |
| F4 | CSS یکپارچه‌ی ۳۹ KB شامل همه‌ی کلاس‌های `packages/ui/src` (به دلیل `@source`) | `global.css:5` | Low | محدود کردن `@source` به کامپوننت‌های مصرفی سایت |
| F5 | favicon بدون Cache-Control صریح | Header زنده | Low | Cache کوتاه‌مدت |

### ۴-۱۰. Accessibility

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| A1 | صفحه‌های فرانسوی محتوای انگلیسی دارند ولی آن بلوک‌ها `lang="en"` ندارند (WCAG 3.1.2): صفحه‌خوان متن انگلیسی را با تلفظ فرانسوی می‌خواند | ۲۶ صفحه‌ی `/fr/`؛ `pick()` در `ui.ts:174-176` | Medium | ترجمه‌ی کامل؛ تا آن زمان `lang="en"` روی متن Fallback |
| A2 | Summary انتخاب زبان `aria-label="Language"` دارد ولی متن قابل‌مشاهده «English» است (WCAG 2.5.3 Label in Name) | `Header.astro:70` | Low | `aria-label` شامل متن دیده‌شده («Language: English») |
| A3 | متن بدنه ۱۳px در سایت بازاریابی (خوانایی، به‌ویژه فارسی) | V2 | Medium | بدنه ≥ ۱۶px |
| A4 | Footer nav با `class="contents"` (display: contents) که در برخی مرورگرها نقش Landmark را حذف می‌کند | `Footer.astro:28` | Low | Grid روی عنصر داخلی به‌جای `contents` روی `<nav>` |
| A5 | کلید: منوها `<details>/<summary>` بومی‌اند (Enter/Space)، Esc می‌بندد و Focus را به Summary برمی‌گرداند، کلیک بیرون می‌بندد، فقط یک منو باز می‌ماند. کلیدهای جهت‌نما پشتیبانی نمی‌شوند (برای Disclosure لازم نیست) | `Base.astro:57-82` | — | حفظ شود |
| A6 | Theme toggle وضعیت را اعلام نمی‌کند (`aria-pressed` ندارد) | `Header.astro:78`؛ `Footer.astro:45` | Low | `aria-pressed` یا برچسب پویا |
| A7 | فرم‌ها: همه‌ی Inputها `<label for>` دارند؛ گروه ماژول‌ها در `fieldset/legend`؛ `required` و `autocomplete` درست؛ ستاره `aria-hidden` با توضیح متنی | `LeadForm.astro` | — | حفظ شود |
| A8 | تصویر `<img>` در سایت وجود ندارد (Alt موضوعیت ندارد)؛ هر ۷۷ آیکون Lucide `aria-hidden="true"` دارند؛ لوگو `role="img"` + `aria-label` | HTML زنده | — | حفظ شود؛ برای تصاویر آینده Alt الزامی |
| A9 | Contrast همه‌ی جفت‌های متنی AA (بخش ۳-۴)؛ دکمه‌ی اصلی Light ۴٫۵۲ مرزی | `styles.css:53-55` | Low | `accent` کمی تیره‌تر برای دکمه‌های بزرگ سایت |
| A10 | Reduced motion: انیمیشن و Transition سراسری به ۱ms و `scroll-behavior: auto` | `styles.css:211-213`؛ `global.css:10` | — | حفظ شود؛ برای حرکت‌های جدید سایت هم رعایت شود |
| A11 | Skip link، `main tabindex=-1`، Focus ring سراسری ۲px | `Base.astro:51-53`؛ `styles.css:231` | — | حفظ شود |

### ۴-۱۱. SEO

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| E1 | `sitemap.xml` وجود ندارد (404) | بخش ۳-۳ | Medium (پیش از Production: High) | `@astrojs/sitemap` با hreflang، فعال فقط وقتی `indexable=true` |
| E2 | هیچ Open Graph / Twitter Card (`og:title`، `og:image`، `twitter:card`) | HTML زنده (۰ مورد) | High (برای اشتراک‌گذاری در LinkedIn) | OG کامل per-language با تصویر OG برندشده |
| E3 | هیچ Structured Data (`Organization`، `SoftwareApplication`، `BreadcrumbList`، `WebSite`) | HTML زنده | Medium | JSON-LD؛ بدون `aggregateRating` یا `offers` ساختگی |
| E4 | ۲۶ Meta Description فرانسوی به انگلیسی‌اند | جدول صفحه‌ها (مثلاً `/fr/modules/finance/`: «Accounting entries generated from real project operations.») | High | ترجمه |
| E5 | توضیح صفحه‌ی اصلی و `/modules/` یکسان و عمومی است (Descriptor + Slogan)؛ توضیح Privacy/Terms «The final text is prepared with legal counsel before launch.» | `Base.astro:24`؛ `modules/index.astro:19` | Medium | توضیح اختصاصی ۱۴۰–۱۶۰ نویسه برای هر صفحه |
| E6 | hreflang درست و دوطرفه است، ولی `hreflang="fr"` به صفحه‌هایی با بدنه‌ی انگلیسی اشاره می‌کند ← محتوای تقریباً تکراری | ۲۶ صفحه‌ی fr | Medium | تا ترجمه، صفحه‌های fr ترجمه‌نشده از hreflang و sitemap حذف یا `noindex` شوند |
| E7 | `x-default` به `/` اشاره می‌کند که با JS Redirect می‌کند و خودش Canonical و Description ندارد | `src/pages/index.astro:11-20` | Low | قابل قبول؛ افزودن Description و Canonical به ریشه |
| E8 | محتوای کم (Thin) در ۷ صفحه در هر زبان | U3 | Medium | `noindex` تا آماده شدن |
| E9 | Canonical و hreflang با دامنه‌ی Staging مطلق ساخته می‌شوند (`site` در `astro.config.mjs:8`) | — | Low (یادآوری) | تغییر به دامنه‌ی Production هنگام انتشار؛ همراه `indexable` |
| E10 | صفحه‌ی 404 برندشده وجود ندارد | `staging.htaccess:38` | Medium | `404.html` سه‌زبانه با `ErrorDocument` |
| E11 | Slugها در هر سه زبان انگلیسی‌اند (`/fr/pricing/`، `/fa/modules/finance/`) | — | Low | برای fa قابل قبول؛ برای fr اختیاری (`/fr/tarifs/`) |

### ۴-۱۲. Localization (fa/en/fr، RTL)

| # | یافته | شاهد | شدت | پیشنهاد |
|---|---|---|---|---|
| L1 | فرانسوی: فقط ناوبری و صفحه‌ی اصلی ترجمه شده‌اند؛ ادعای ۱۲ ماژول در صفحه‌ی اصلی فرانسوی هم انگلیسی است **بدون** نوار «Traduction à venir» (Notice فقط در صفحه‌های عمومی و ماژول است) | `/fr/` زنده؛ `components/Notice.astro`؛ `index.astro:71` | High | ترجمه‌ی کامل fr (۲۶ صفحه) |
| L2 | داده‌ی پیش‌نمایش در fr نام‌های انگلیسی («Sample Formwork Co.»، «Sample Office Tower») و ارز IRR دارد | `ui.ts:164-166` | Medium | داده‌ی ساختگی بومی (نام فرانسوی، EUR) |
| L3 | کیفیت ترجمه‌ی فرانسوی (نمونه): «Isolation des clients» برای Tenant isolation مبهم است (client = مشتری)؛ «Persan de droite à gauche» نامأنوس؛ «tenant de démonstration» Anglicism؛ «plafonds d’autorité» قابل فهم ولی «seuils d’approbation / délégations de pouvoir» رایج‌تر است | `ui.ts:129, 145, 153, 155` | Low | بازبینی توسط ویراستار بومی |
| L4 | RTL: در Hero فارسی، «PAX» با `dir="ltr"` و `display:block` **چپ‌چین** می‌شود در حالی که بقیه‌ی Hero راست‌چین است (در اسکرین‌شات موبایل دیده شد) | `index.astro:27` | Medium | `dir="ltr"` روی `<bdi>`/inline یا `text-align: start` نسبت به والد |
| L5 | RTL: نام Planها در Pricing با `dir="ltr" class="text-start"` در صفحه‌ی فارسی چپ‌چین می‌شوند | `[page].astro:45` | Low | همان اصلاح L4 |
| L6 | پیش‌نمایش فارسی ارقام لاتین «4»، «6»، «48» را کنار ارقام فارسی نشان می‌دهد | `Preview.tsx:23-24, 31` (رشته‌های ثابت) | Low | قالب‌بندی عدد بر اساس زبان |
| L7 | فارسی: متن طبیعی و حرفه‌ای است؛ ولی «Company Core»، «Phase 3/7/8»، «Webhook»، «Starter/Business/Enterprise» لاتین مانده‌اند و «آزمون برابری» و «یک منبع حقیقت» (گرته‌برداری از Single source of truth) برای مخاطب عمومی گنگ‌اند | `ui.ts:20, 30, 35, 40`؛ `pages.ts:51, 84, 107-112` | Low | «مرجع واحد داده»، «هسته‌ی شرکت (Company Core)»؛ حذف Phase |
| L8 | «Bilingual by design» در انگلیسی؛ معادل فارسی «فارسی و چندزبانه» و فرانسوی «Multilingue par conception» از قبل چندزبانه‌اند | `ui.ts:89` (en)؛ `ui.ts:33` (fa)؛ `ui.ts:145` (fr) | High | **«Multilingual by Design»** در en؛ fa: «چندزبانه از پایه»؛ fr: «Multilingue dès la conception» |
| L9 | Metadata محلی: Title در هر سه زبان ترجمه شده؛ Description فرانسوی در ۲۶ صفحه انگلیسی (E4)؛ URLها محلی نیستند (E11) | — | — | — |
| L10 | آیکون‌های جهت‌دار (ArrowRight، ChevronRight) با `.flip-rtl` درست برعکس می‌شوند؛ Chevron منوها (پایین) نیازی ندارند | `Header.astro`، `Breadcrumbs.astro:13` | — | حفظ شود |
| L11 | زبان‌های سایت ثابت‌اند (`LANGS = ['fa','en','fr']`) و Fallback فقط fr→en است؛ افزودن زبان (مثلاً عربی یا آلمانی) نیازمند تغییر نوع‌ها در چند فایل است | `ui.ts:3-6, 174-176`؛ `pages.ts:3`؛ `modules.ts:5` | Low | مدل محتوا با کلید زبان دلخواه و Fallback زنجیره‌ای، هم‌راستا با «Multilingual by Design» |

### ۴-۱۳. صداقت و ادعاها (Honesty / Over-claims)

مبنای مقایسه: محصول هنوز ساخته نشده؛ طراحی امنیت در `docs/phase1/SECURITY_ARCHITECTURE.md` است؛ هیچ گواهی‌ای وجود ندارد.

| # | ادعا روی سایت | شاهد | واقعیت | شدت | پیشنهاد |
|---|---|---|---|---|---|
| H1 | «Tenant isolation: Each company’s data is separated in three independent layers» و «Complete tenant isolation» (زمان حال، «Complete» مطلق) | `ui.ts:43, 99, 155`؛ `pages.ts:24` | فقط طراحی (`TENANCY_MODEL` بخش ۳)؛ پیاده‌سازی و آزمون دو Tenant هنوز وجود ندارد | High | «Designed with three-layer tenant isolation» + وضعیت «In development»؛ حذف «Complete» |
| H2 | «Security: Multi-factor sign-in, field-level encryption of sensitive data and a full audit trail» | `ui.ts:44, 100, 156` | طراحی‌شده (SECURITY_ARCHITECTURE §3-3، §5، Audit)؛ ساخته نشده | High | زمان آینده یا «Security by design» با وضعیت |
| H3 | صفحه‌ی Security: «Argon2id password hashing, multi-factor authentication, server-side sessions»؛ «another company’s record cannot be reached even with its id»؛ «National IDs and bank accounts are encrypted at field level»؛ «Every significant action, including support access, is recorded and visible to the company» | `pages.ts:90-93` | همه در زمان حال؛ سند خودش می‌گوید اگر Benchmark شکست بخورد Argon2id با `scrypt` جایگزین می‌شود (`SECURITY_ARCHITECTURE.md:144`) | High | «Our security design includes…» با برچسب وضعیت؛ ذکر نکردن الگوریتم مشخص تا پیاده‌سازی |
| H4 | «Approval routes, authority limits and separation of duties are enforced on the server» | `ui.ts:32, 88, 144` | طراحی (`WORKFLOW_ENGINE.md`)؛ ساخته نشده | Medium | «are designed to be enforced…» |
| H5 | Enterprise: «dedicated database when required, single sign-on» و Plan Enterprise «SSO and dedicated database»، «External API» | `pages.ts:33, 112` | SSO در SECURITY_ARCHITECTURE §3-7 «بعدی» است؛ پایگاه داده‌ی اختصاصی Add-on با تأیید مالک (`SUBSCRIPTION_MODEL.md:272`)؛ API در Phase 7 | High | برچسب «Planned» کنار هر مورد |
| H6 | Demo: «An interactive demo on the real product with synthetic data» | `pages.ts:61` | Demo tenant وجود ندارد (`DOMAIN_ARCHITECTURE.md`: `demo.` ساخته نشده) | High | «When available: an interactive demo…» یا «Request a walkthrough» |
| H7 | Trial: «30 days, every module. Your request is reviewed and activated.» | `pages.ts:66` | محصولی برای فعال کردن نیست | High | تبدیل به «Early access waitlist» |
| H8 | هر ۱۲ ماژول «In development» و «Every module is being built» | `modules.ts:22-193`؛ `ui.ts:35, 91, 147` | ساخت ماژول‌ها Phase 6 است (`ROADMAP.md`)؛ اکنون Phase 2/3 | High | وضعیت واقعی هر ماژول (احتمالاً «Planned» یا «Coming soon») با تأیید مالک |
| H9 | «Built from real construction project experience» و «PAX grew out of years of real construction project management» | `pages.ts:38, 71` | ادعای سابقه بدون شاهد روی سایت؛ و محدودکننده | Medium | اگر مالک تأیید کند به شکل «Informed by years of operating experience in project-based industries»، در About |
| H10 | «Data is entered once and every module reads the same record; no parallel spreadsheets» | `ui.ts:30, 86, 142` | اصل طراحی است، نه ویژگی موجود | Low | «Designed so that data is entered once…» |
| H11 | تصویر محصول برچسب «Design preview» و Caption صادقانه دارد | `index.astro:88, 92` | درست | — | حفظ؛ هر تصویر مفهومی آینده هم «Concept» برچسب بخورد |
| H12 | ادعای GDPR، گواهی، Uptime، مشتری یا Testimonial وجود ندارد | grep همه‌ی صفحه‌ها | درست | — | حفظ شود |
| H13 | عنوان صفحه «Security & Data Protection» ولی هیچ محتوای حفاظت داده (نقش Processor/Controller، محل میزبانی داده، حقوق افراد) ندارد؛ Privacy و Terms تک‌جمله‌ای‌اند؛ **صفحه‌ی Mentions légales** (الزامی برای سایت فرانسوی طبق LCEN) وجود ندارد | `pages.ts:86-103` | — | High (پیش از Production) | صفحه‌ی Legal notice، Privacy واقعی (با مشاور حقوقی)، و بدون ادعای «GDPR compliant» تا ارزیابی |

---

## ۵. عبارت‌هایی که باید بازنویسی شوند

### ۵-۱. ساخت‌محور یا محدودکننده

| فایل:خط | عبارت فعلی | مشکل |
|---|---|---|
| `src/i18n/ui.ts:25` | «نرم‌افزار مدیریت پروژه و سازمان برای شرکت‌های ساخت» | فقط ساخت |
| `src/i18n/ui.ts:81` | «Project and enterprise management for construction companies» | فقط ساخت |
| `src/i18n/ui.ts:137` | «Gestion de projets et d’entreprise pour les sociétés de construction» | فقط ساخت |
| `src/i18n/ui.ts:26, 82, 138` | «Project controls, site, contracts, finance, HR and more…» / «کنترل پروژه، کارگاه، قرارداد…» / «Contrôle de projet, chantier…» | پروژه و کارگاه اول؛ Finance/HR/HSE/Procurement در حاشیه |
| `src/i18n/ui.ts:16, 72, 128` | گروه‌ها «Planning & delivery / Contracts & finance / Organisation & resources» | پروژه‌محور |
| `src/i18n/ui.ts:56-60, 112-117, 162-167` | داده‌ی پیش‌نمایش: «Sample Formwork Co.»، «Sample Roads Authority»، «Sample Office Tower»، IRR | تصویر صنعت ساخت و ایران |
| `src/content/pages.ts:38` | «Built from real construction project experience.» / «ساخته‌شده از تجربه‌ی واقعی پروژه‌های ساخت.» | فقط ساخت + ادعای بی‌شاهد |
| `src/content/pages.ts:40-43` | Industries: Buildings، Infrastructure، Energy (plants & lines)، Industrial & EPC | فقط انواع پروژه‌ی ساخت |
| `src/content/pages.ts:71` | «PAX grew out of years of real construction project management.» | فقط ساخت |
| `src/content/pages.ts:32` | «Several concurrent projects, several legal entities…» (Mid-size) | تعریف شرکت متوسط با پروژه |
| `src/content/pages.ts:50` | مثال Integrations: daily report و statement | مثال فقط کارگاهی |
| `src/content/modules.ts:139` | «Accounting entries generated from real project operations.» | Finance وابسته به پروژه |
| `src/content/modules.ts:141-142` | «Statements and payments re-entered…»، «Actual project cost is known too late» | Finance پروژه‌محور |
| `src/content/modules.ts:155` | «Timesheets, payroll and employee records, connected to the site.» | HR وابسته به کارگاه |
| `src/content/modules.ts:171` | «Hours and cost of every machine on every project.» | تجهیزات پروژه‌محور |
| `src/content/modules.ts:195` | «The whole company at a glance: projects, resources and results.» | پروژه اول |
| `src/content/modules.ts:119, 134, 178` | Built for: «Project managers…» | نقش پروژه‌ای برای ماژول‌های افقی |
| `src/content/modules.ts:42, 92, 108` | نام‌ها: «Site & Daily Reports»، «Contracts & Billing» (BoQ/statement)، «Subcontracts» | واژگان پیمانکاری (برای ماژول‌های تخصصی قابل قبول، ولی نباید چهره‌ی محصول باشند) |
| `src/components/ModuleGlyph.tsx:8-9` | `HardHat` (HSE)، `Forklift` (Equipment) | نماد کارگاهی |

### ۵-۲. اصطلاحات داخلی که نباید روی سایت عمومی باشند

| فایل:خط | عبارت |
|---|---|
| `src/i18n/ui.ts:17, 73, 129` | «…after Phase 8» / «پس از Phase 8» / «après la phase 8» (در ۳۶ صفحه‌ی ماژول) |
| `src/i18n/ui.ts:18, 74, 130` | «(Phase 3)» در یادداشت فرم |
| `src/i18n/ui.ts:20, 76, 132` | «capabilities come from the analysed current software… parity test» |
| `src/i18n/ui.ts:35, 91, 147` | «…passing its parity test against the current software» |
| `src/content/pages.ts:51, 84` | «planned for Phase 7» / «published with Phase 7» |

### ۵-۳. «Bilingual by Design»

| فایل:خط | فعلی | جایگزین |
|---|---|---|
| `src/i18n/ui.ts:89` | «Bilingual by design» | **«Multilingual by Design»** (متن: «Right-to-left Persian with the Solar Hijri calendar, English and French today; built to add more languages.») |
| `src/i18n/ui.ts:33` | «فارسی و چندزبانه» | «چندزبانه از پایه» |
| `src/i18n/ui.ts:145` | «Multilingue par conception» | «Multilingue dès la conception» (اختیاری) |

### ۵-۴. ادعاهای بیش‌ازحد
همه‌ی موارد H1 تا H10 در بخش ۴-۱۳.

---

## ۶. آنچه اندازه‌گیری نشد

- **Lighthouse، PageSpeed Insights و axe-core اجرا نشدند.** امتیاز Performance/Accessibility/SEO و Core Web Vitals (LCP، CLS، INP) در دست نیست. داده‌ی میدانی (CrUX) هم به دلیل noindex و ترافیک کم وجود ندارد.
- **Build محلی انجام نشد** (طبق دستور، چون `apps/site/dist` هم‌زمان توسط عامل دیگری نوشته می‌شود)؛ همه‌ی اعداد از نسخه‌ی زنده‌ی Staging است که ممکن است با آخرین کد مخزن متفاوت باشد.
- زمان‌های بارگذاری روی شبکه‌ی کند/موبایل واقعی، و Throttling اندازه‌گیری نشد؛ عدد DOMContentLoaded با Cache گرم است.
- آزمون با صفحه‌خوان واقعی (VoiceOver، NVDA) و پیمایش کامل با صفحه‌کلید در مرورگر انجام نشد؛ رفتار صفحه‌کلید از روی کد Script ارزیابی شد.
- فقط Chromium (مرورگر داخلی) آزموده شد؛ Safari و Firefox و دستگاه‌های واقعی نه.
- Responsive فقط در ۳۷۵px (fa) و ۱۳۶۶px (en) نمونه‌برداری شد؛ تبلت، Landscape و بزرگ‌نمایی ۲۰۰٪ بررسی نشد.
- Contrast فقط برای جفت‌توکن‌ها محاسبه شد، نه برای هر عنصر رندرشده (مثلاً متن روی Hover یا Opacity).
- کیفیت ترجمه‌ی فارسی و فرانسوی نمونه‌برداری شد (صفحه‌ی اصلی، ناوبری، Security، چند ماژول)، نه خط‌به‌خط همه‌ی صفحه‌ها؛ بازبینی ویراستار بومی توصیه می‌شود.
- مقایسه‌ی بصری با Attio/Linear/Rippling/Stripe/Ramp/Vercel کیفی است و از روی اسکرین‌شات‌های سایت PAX انجام شد، نه با اندازه‌گیری.
