# Server Change Log — o2switch

هر تغییری که روی سرور انجام می‌شود اینجا ثبت می‌شود: تاریخ، چه چیزی، با تأیید چه کسی، و راه برگشت.

| تاریخ | تغییر | تأیید | راه برگشت |
|---|---|---|---|
| ۱۴۰۵/۰۹/۰۴ | (مالک) مجاز کردن دو IP برای SSH در ابزار Autorisation SSH؛ وارد و Authorize کردن کلید عمومی `parmis_claude` | مالک، خودش انجام داد | حذف ورودی‌های IP و حذف کلید از cPanel |
| ۱۴۰۵/۰۹/۰۴ | ساخت زیردامنه‌ی `staging.pax-parmis.fr` با ریشه‌ی وب `~/sites/staging/public` (با `uapi SubDomain addsubdomain`). رکورد DNS را خود o2switch ساخت | مالک («Yes, both») | حذف زیردامنه در cPanel ← Domains؛ حذف پوشه‌ی `~/sites/staging` |
| ۱۴۰۵/۰۹/۰۴ | صفحه‌ی موقت `index.html` و `.htaccess` در ریشه‌ی وب Staging (سرتیتر `X-Robots-Tag: noindex` و `Options -Indexes`) | همان | حذف دو فایل |
| ۱۴۰۵/۰۹/۰۴ | (مالک) صدور و نصب گواهی Let's Encrypt برای `pax-parmis.fr` + `www` + `mail`، و برای `staging.pax-parmis.fr` + `www.staging`؛ روش http-01، کلید RSA 2048؛ تمدید خودکار با ابزار cPanel | مالک، خودش انجام داد | حذف گواهی در ابزار Let's Encrypt در cPanel |
| ۱۴۰۵/۰۹/۰۴ | ساخت موقت یک پایگاه داده و یک کاربر PostgreSQL (با رمز تصادفی که جایی ذخیره یا نمایش داده نشد) برای خواندن نسخه‌ی سرور؛ **هر دو بلافاصله حذف شدند** و فهرست پایگاه‌ها و کاربران PostgreSQL دوباره خالی است | مالک («yes») | — (چیزی باقی نمانده) |
| ۱۴۰۵/۰۹/۰۵ | **آزمایش امکان‌سنجی** ([FEASIBILITY_SPIKE.md](../phase1/FEASIBILITY_SPIKE.md)): پایگاه داده‌ی MariaDB `wiwa7789_stg` و کاربر `wiwa7789_stgapp` با دسترسی فقط به همین پایگاه داده؛ رمز تصادفی فقط در `~/sites/staging/.env` (دسترسی ۶۰۰، خارج از ریشه‌ی وب) | مالک («Approve all») | حذف پایگاه داده و کاربر در cPanel؛ حذف `.env` |
| ۱۴۰۵/۰۹/۰۵ | Migration `0001_spike` روی `wiwa7789_stg`: Collation پایگاه داده `utf8mb4_unicode_ci`؛ جدول‌های `spike_tenants`، `spike_items`، `spike_jobs` و جدول‌های داخلی Kysely | همان | حذف پایگاه داده |
| ۱۴۰۵/۰۹/۰۵ | پوشه‌ی ساخت `~/build/parmis-platform` (کد مخزن بدون داده + `node_modules`) | همان | حذف پوشه |
| ۱۴۰۵/۰۹/۰۵ | برنامه‌ی Node 22 با `cloudlinux-selector create` (ریشه `~/sites/staging/api`، نشانی `staging.pax-parmis.fr/api`، حالت production، فایل شروع `dist/main.js`). CloudLinux خودش `~/nodevenv/sites/staging/api/22` و `~/sites/staging/public/api/.htaccess` را ساخت | همان | `cloudlinux-selector destroy --json --interpreter nodejs --app-root sites/staging/api`؛ حذف `~/sites/staging/api` |
| ۱۴۰۵/۰۹/۰۵ | محدودیت IP برای `/api` در `~/sites/staging/public/api/.htaccess` (بلوک `PARMIS STAGING ACCESS`، فقط IP فعلی مالک)؛ نسخه‌ی قبلی فایل در `~/sites/staging/api-htaccess.bak` | همان (اصلاح امنیتی، ADR-008) | حذف بلوک |
| ۱۴۰۵/۰۹/۰۵ | Cron هر دقیقه: `dist/cron.js` با برچسب `# parmis-staging-spike` (Crontab پیش از این خالی بود). خروجی در `~/sites/staging/logs/cron.log` | همان | حذف همان خط با `crontab -e` |
| ۱۴۰۵/۰۹/۰۵ | آزمایش‌های تکمیلی Staging (ADR-012 بند ۱۵): استقرار موقت سه نقطه‌ی پایانی `/api/probe/*` برای Timeout، حجم بدنه و SSE؛ **پس از اندازه‌گیری حذف شدند** و برنامه دوباره راه‌اندازی شد (`/api/probe/sse` اکنون ۴۰۴) | مالک (ADR-012) | — (چیزی باقی نمانده) |
| ۱۴۰۵/۰۹/۰۶ | (مالک) افزودن IP تازه‌ی خود به Autorisation SSH (IP اینترنت مالک عوض شده بود) | مالک، خودش انجام داد | حذف ورودی در cPanel |
| ۱۴۰۵/۰۹/۰۶ | **انتشار وب‌سایت عمومی روی Staging:** پشتیبان صفحه‌ی موقت و تنظیمات در `~/sites/staging/backups/20261126-before-site/`؛ بارگذاری ۸۵ صفحه‌ی ایستای `apps/site/dist` در `~/sites/staging/public` (`api/`، `.well-known/` و `cgi-bin/` دست نخوردند)؛ دسترسی فایل‌ها ۶۴۴ و پوشه‌ها ۷۵۵، خود ریشه‌ی وب همان ۷۵۰ | مالک («بله، منتشر کن») | برگرداندن `index.html` و `.htaccess` از پوشه‌ی پشتیبان و حذف `_astro/`، `fa/`، `en/`، `fr/`، `favicon.svg`، `robots.txt` |
| ۱۴۰۵/۰۹/۰۶ | `.htaccess` ریشه‌ی وب Staging از مخزن (`apps/site/deploy/staging.htaccess`): انتقال http به https (به‌جز `.well-known`)، `noindex`، `nosniff`، `X-Frame-Options`، `Referrer-Policy`، `Permissions-Policy`، HSTS یک‌ساله، کش طولانی فقط برای `/_astro/` | همان | برگرداندن `.htaccess` پشتیبان |
| ۱۴۰۵/۰۹/۰۶ | محدودیت IP مسیر `/api`: IP قدیمی مالک با IP تازه جایگزین شد (فقط یک IP مجاز) | همان | پشتیبان `api.htaccess` در همان پوشه |
| ۱۴۰۵/۰۹/۰۶ | انتشار دو طرح مفهومی وب‌سایت در `~/sites/staging/public/preview/` (طرح A، طرح B، نسخه‌ی فارسی و صفحه‌ی نمونه‌ی PAX Finance)؛ **دسترسی فقط از IP مالک** با `preview/.htaccess` (الگو در `apps/site/deploy/preview.htaccess.template`)؛ از جای دیگر ۴۰۳ (بررسی شد). صفحه‌های فعلی سایت بدون تغییر | مالک (اصلاحیه‌ی وب‌سایت، گام ۴: «در مسیرهای Preview محافظت‌شده در Staging») | حذف پوشه‌ی `preview/` |
| ۱۴۰۵/۰۹/۰۶ | **انتشار طراحی نهایی وب‌سایت روی Staging (ADR-018):** پشتیبان کامل نسخه‌ی قبلی (`~/sites/staging/backups/20261126-before-final-site/site.tgz`)، حذف فایل‌های قدیمی سایت و پوشه‌ی طرح‌های مفهومی `preview/`، بارگذاری ۹۵ صفحه؛ `.htaccess` تازه از مخزن (۴۰۴ اختصاصی هر زبان، انتقال ۳۰۱ `/trial/` به `/early-access/`). `api/`، `.well-known/` و `cgi-bin/` دست نخوردند | مالک (اصلاحیه‌ی وب‌سایت، گام ۶) | باز کردن `site.tgz` در ریشه‌ی وب پس از حذف فایل‌های تازه |
## وضعیت فعلی

- `https://staging.pax-parmis.fr/` **وب‌سایت عمومی PAX با طراحی نهایی** است (۹۵ صفحه، فارسی، انگلیسی، فرانسوی؛ ADR-018)، با noindex و `robots.txt` بسته؛ http خودکار به https می‌رود (بررسی شد، ۱۴۰۵/۰۹/۰۶).
- **SSL نصب است و از بیرون بررسی شد:** `https://pax-parmis.fr`، `https://www.pax-parmis.fr`، `https://staging.pax-parmis.fr` و `https://www.staging.pax-parmis.fr` همه با گواهی معتبر Let's Encrypt پاسخ 200 می‌دهند (اعتبار تا ۲۳ فوریه ۲۰۲۷). ابزار Let's Encrypt این هاست فقط از صفحه‌ی وب cPanel کار می‌کند؛ برای هر زیردامنه‌ی تازه، صدور گواهی را مالک در cPanel انجام می‌دهد.
- انتقال خودکار `http` به `https` و HSTS برای Staging فعال است (۱۴۰۵/۰۹/۰۶).
- ساختار پوشه‌ها: کد هر محیط در `~/sites/<env>/` و فقط `public/` از وب در دسترس است. `public_html` (دامنه‌ی اصلی) دست‌نخورده و خالی است.
- Staging رمز ندارد؛ صفحه‌ی اصلی فقط صفحه‌ی موقت است و مسیر `/api` (برنامه‌ی آزمایشی) **فقط از IP مالک** باز است (۴۰۳ از جای دیگر، بررسی شد). اگر IP مالک عوض شود، این خط باید به‌روز شود. پیش از استقرار نسخه‌ی آزمایشی کامل: محافظت با رمز (Directory Privacy در cPanel، توسط مالک) یا ورود برنامه.
- برنامه‌ی آزمایشی Node روی `https://staging.pax-parmis.fr/api` در حال اجراست و Cron هر دقیقه کار صف را انجام می‌دهد. پس از جمع‌بندی Phase 1 یا حفظ می‌شود (پایه‌ی Phase 3) یا با گام‌های بخش ۹ FEASIBILITY_SPIKE کامل حذف می‌شود.
