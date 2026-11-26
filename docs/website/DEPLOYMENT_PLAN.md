# برنامه‌ی انتشار وب‌سایت روی دامنه‌ی اصلی (Step 8 — اجرا نشده)

- **مبنا:** [DOMAIN_ARCHITECTURE.md](DOMAIN_ARCHITECTURE.md) §۴، ADR-018، [SEO_STRATEGY.md](SEO_STRATEGY.md)، [QA_REPORT.md](QA_REPORT.md)
- **وضعیت:** فقط برنامه. **هیچ فایلی روی Production بارگذاری نشده و هیچ تغییری در DNS، cPanel، API یا برنامه داده نشده است.** هر گام اجرایی با تأیید صریح مالک.
- **فایل‌ها:** `apps/site/deploy/production.htaccess` (تولیدشده، با Hash CSP)، الگوی آن `production.htaccess.template`، `staging.htaccess`

## ۱. پیش‌شرط‌ها

1. تأیید مالک بر نسخه‌ی نهایی روی Staging و بر موارد موقت (نام ماژول‌ها، رنگ، نام طرح‌ها؛ DESIGN_DECISIONS).
2. **داده‌ی حقوقی مالک** در صفحه‌ی Legal notice / Mentions légales و Privacy جایگزین جای خالی‌ها شده باشد (برای سایت فرانسوی الزامی، LCEN).
3. QA سبز: `npm run typecheck && npm test && npm run build` در ریشه؛ گزارش QA به‌روز.
4. تصمیم مالک درباره‌ی ریشه‌ی وب (بخش ۲).

## ۲. تصمیم ریشه‌ی وب

| گزینه | شرح | پیشنهاد |
|---|---|---|
| **الف. ریشه‌ی جدا** `~/sites/production/public` | cPanel ← Domains ← `pax-parmis.fr` ← تغییر Document Root. دامنه‌ی فنی `wiwa7789.odns.fr` روی `~/public_html` می‌ماند و یک `.htaccess` تک‌قاعده‌ای آن را به `https://pax-parmis.fr` می‌برد | **پیشنهادی**: جداسازی تمیز، برگشت با تعویض پوشه |
| ب. همان `~/public_html` | فایل‌ها کنار `.well-known` و `cgi-bin`؛ قاعده‌ی Host در `production.htaccess` دامنه‌ی فنی را هم ۳۰۱ می‌کند | ساده‌تر، ولی محتوای سایت با دامنه‌ی فنی مشترک است |

`.htaccess` تک‌قاعده برای `~/public_html` در گزینه‌ی الف:

```apache
RewriteEngine On
RewriteCond %{REQUEST_URI} !^/\.well-known/
RewriteRule ^ https://pax-parmis.fr%{REQUEST_URI} [R=301,L]
```

## ۳. ساخت

```bash
export PATH=/usr/local/bin:$PATH
npm ci
PAX_SITE_ENV=production npm run build --workspace @pax/site   # canonical/OG = https://pax-parmis.fr، sitemap، robots، dist/.htaccess
node apps/site/scripts/production-htaccess.mjs                    # همسان‌سازی نسخه‌ی مخزن با Hashهای همین Build
```

بررسی محلی پیش از بارگذاری: `grep -c "<url>" apps/site/dist/sitemap.xml` (۸۴)، `cat apps/site/dist/robots.txt` (Allow + Sitemap)، نبودن `noindex` در `dist/en/index.html`، canonical روی `https://pax-parmis.fr`، `diff apps/site/dist/.htaccess apps/site/deploy/production.htaccess` (باید یکسان باشند).

## ۴. پشتیبان (پیش از هر تغییر)

```bash
ssh <owner-host>
cd ~ && tar -czf ~/backups/public_html-$(date +%Y%m%d-%H%M).tgz public_html   # شامل .htaccess و .well-known
# گزینه‌ی الف: اگر ~/sites/production/public از قبل وجود دارد، آن را هم بایگانی کنید
```

## ۵. بارگذاری

1. ساخت پوشه (گزینه‌ی الف): `mkdir -p ~/sites/production/public`.
2. بارگذاری محتوای `apps/site/dist/` (شامل `.htaccess` پنهان) با `rsync -av --delete apps/site/dist/ <host>:~/sites/production/public/` یا File Manager؛ `--delete` فقط روی پوشه‌ی تازه.
3. در گزینه‌ی الف: تغییر Document Root در cPanel، سپس قرار دادن `.htaccess` تک‌قاعده در `~/public_html`.
4. SSL: Let's Encrypt cPanel برای `pax-parmis.fr` و `www` معتبر است (تا ۲۰۲۷/۰۲/۲۳)؛ مسیر `/.well-known/` از Redirect مستثناست.

## ۶. محتوای `production.htaccess`

| بخش | قاعده |
|---|---|
| خطا | `ErrorDocument 404` برای هر زبان (`/fa/404/`، `/en/404/`، `/fr/404/`) و `/404.html` سه‌زبانه در ریشه |
| HTTPS و میزبان اصلی | یک پرش ۳۰۱: `http://`، `www.` و هر میزبان دیگر (از جمله دامنه‌ی فنی) → `https://pax-parmis.fr` |
| مسیرهای بازنشسته | `/{lang}/trial/` → ۳۰۱ `/early-access/`؛ `/preview/` → ۴۱۰ |
| امنیت | HSTS (یک سال، includeSubDomains، بدون preload)، `nosniff`، `X-Frame-Options: DENY`، Referrer-Policy، Permissions-Policy، COOP، **CSP**: `default-src 'self'`؛ `script-src 'self' 'sha256-…'` (Hash تنها اسکریپت درون‌خطی، صفحه‌ی ریشه)؛ `style-src 'self' 'unsafe-inline'`؛ `img-src 'self' data:`؛ `frame-ancestors 'none'`؛ `form-action 'self'`؛ `upgrade-insecure-requests` |
| Cache | `/_astro/*` یک سال `immutable`؛ HTML `no-cache`؛ SVG یک روز؛ PNG هفت روز؛ XML/TXT یک ساعت |
| فشرده‌سازی | `mod_deflate` برای HTML، CSS، JS، SVG، XML، JSON-LD |

`includeSubDomains` در HSTS روی `staging.`، `app.`، `admin.` و `demo.` هم اثر دارد؛ همه SSL دارند یا هنگام ساخت می‌گیرند. اگر زیردامنه‌ای بدون SSL لازم شد، این بند حذف شود.

## ۷. فهرست بررسی پس از انتشار

```bash
curl -sI http://pax-parmis.fr/en/            # 301 → https://pax-parmis.fr/en/
curl -sI https://www.pax-parmis.fr/fa/       # 301 → https://pax-parmis.fr/fa/
curl -sI https://wiwa7789.odns.fr/           # 301 → https://pax-parmis.fr/
curl -sI https://pax-parmis.fr/fr/ | grep -iE "strict-transport|content-security|x-frame|cache-control"
curl -sI https://pax-parmis.fr/en/trial/     # 301 → /en/early-access/
curl -s  https://pax-parmis.fr/robots.txt    # Allow + Sitemap
curl -s  https://pax-parmis.fr/sitemap.xml | grep -c "<url>"   # 84
curl -s -o /dev/null -w "%{http_code}\n" https://pax-parmis.fr/fa/does-not-exist/   # 404 (صفحه‌ی فارسی)
```

- مرورگر: صفحه‌ی اصلی، یک صفحه‌ی ماژول و Pricing در fa/en/fr؛ کنسول بدون خطای CSP؛ Mega menu و منوی موبایل؛ اکوسیستم و جریان‌ها.
- canonical و hreflang روی `https://pax-parmis.fr`؛ `og:image` قابل دریافت؛ بررسی پیش‌نمایش اشتراک‌گذاری (LinkedIn Post Inspector) با تأیید مالک.
- Lighthouse روی Production (موبایل و دسکتاپ) و مقایسه با QA_REPORT.

## ۸. Search Console و Bing (با تأیید و حساب مالک)

1. Google Search Console ← Domain property `pax-parmis.fr` ← تأیید با رکورد TXT در DNS (cPanel Zone Editor؛ مالک انجام می‌دهد) ← ارسال `sitemap.xml`.
2. Bing Webmaster Tools ← Import از Search Console یا تأیید جدا ← ارسال sitemap.
3. پس از ۱–۲ هفته: Coverage، hreflang، Core Web Vitals.

## ۹. برگشت (Rollback)

- **گزینه‌ی الف:** برگرداندن Document Root به `~/public_html` در cPanel (کمتر از یک دقیقه)؛ پوشه‌ی جدید دست‌نخورده می‌ماند.
- **گزینه‌ی ب:** `tar -xzf ~/backups/public_html-<stamp>.tgz -C ~` (پس از جابه‌جا کردن نسخه‌ی معیوب).
- DNS تغییر نمی‌کند، پس برگشت فوری است. اگر CSP چیزی را شکست، موقتاً خط CSP را به `Content-Security-Policy-Report-Only` تغییر دهید و علت را رفع کنید.

## ۱۰. پس از انتشار

پایش در دسترس بودن، بررسی Search Console، DMARC از `p=none` به `quarantine` پس از بررسی گزارش‌ها (DOMAIN_ARCHITECTURE §۴)، ثبت در `docs/ops/SERVER_CHANGELOG.md`. Staging با `noindex` و robots بسته باقی می‌ماند.
