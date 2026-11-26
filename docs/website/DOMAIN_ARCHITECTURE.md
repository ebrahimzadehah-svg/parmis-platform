# معماری دامنه‌ها و بررسی هاست (Step 3)

- **وضعیت:** بررسی انجام شد (۱۴۰۵/۰۹/۰۶، فقط‌خواندنی از طریق SSH و UAPI)؛ **هیچ تغییری در DNS، دامنه‌ها یا Production انجام نشد.** پیشنهادها منتظر تصمیم مالک.
- **مبنا:** اصلاحیه‌ی Master Prompt (Premium Website Redesign & Domain Architecture) بندهای ۱۷ تا ۲۰؛ ADR-007، ADR-011، ADR-012؛ SECURITY_ARCHITECTURE؛ API_STRATEGY.

## ۱. وضعیت واقعی (اندازه‌گیری‌شده)

| مورد | وضعیت |
|---|---|
| دامنه‌ی اصلی حساب هاست | `wiwa7789.odns.fr` (دامنه‌ی فنی o2switch)، ریشه‌ی وب `~/public_html` |
| `pax-parmis.fr` | **Addon Domain** با ریشه‌ی وب **همان `~/public_html`** (مشترک با دامنه‌ی فنی). پوشه خالی است (فقط `.well-known` و `cgi-bin`) |
| `www.pax-parmis.fr` | CNAME به `pax-parmis.fr`؛ همان محتوا |
| `staging.pax-parmis.fr` | Subdomain با ریشه‌ی `~/sites/staging/public`: وب‌سایت فعلی + برنامه‌ی آزمایشی `/api` (Passenger، فقط IP مالک) |
| `app.`، `admin.`، `demo.`، `docs.` | **وجود ندارند** (نه رکورد DNS، نه Subdomain، نه SSL) |
| DNS | سرورهای نام o2switch (`ns1/ns2.o2switch.net`)؛ رکورد A همه به `109.234.167.238`؛ MX به `mail.pax-parmis.fr`؛ SPF، DKIM و DMARC (`p=none`) وجود دارند |
| SSL (Let's Encrypt، تمدید خودکار cPanel) | `pax-parmis.fr` + `www` + `mail` و `staging` + `www.staging`: معتبر تا **۲۰۲۷/۰۲/۲۳** |
| پایگاه داده | فقط `wiwa7789_stg` (Staging) |
| برنامه‌ی Node | فقط Staging API (`~/sites/staging/api`) |
| Cron | ۱ خط (صف Staging) |
| ایمیل | ۱ صندوق |

## ۲. پاسخ به هشت سؤال (بند ۱۸)

| # | سؤال | پاسخ |
|---|---|---|
| ۱ | کدام دامنه‌ها واقعاً ایجاد شده‌اند؟ | `pax-parmis.fr`، `www.pax-parmis.fr`، `staging.pax-parmis.fr` (+ `www.staging`)، `mail.pax-parmis.fr` و رکوردهای سرویس cPanel. `app`، `admin`، `demo`، `docs` نه |
| ۲ | ریشه‌ی وب هر محیط؟ | دامنه‌ی اصلی: `~/public_html` (مشترک با دامنه‌ی فنی)؛ Staging: `~/sites/staging/public` |
| ۳ | کدام SSL معتبر دارند؟ | دامنه‌ی اصلی، www، mail، staging و www.staging؛ تا ۲۰۲۷/۰۲/۲۳ با تمدید خودکار |
| ۴ | پایگاه داده‌ی Staging از Production جداست؟ | بله، فقط `wiwa7789_stg` وجود دارد. Production پایگاه داده و کاربرهای خودش را می‌گیرد (app، migrate، backup جدا؛ SECURITY_ARCHITECTURE) |
| ۵ | Authentication و Cookie برای جداسازی مناسب است؟ | طراحی بله: کوکی‌های `__Host-` بدون ویژگی Domain فقط به همان میزبان تعلق دارند، پس `app.`، `admin.` و `staging.` خودبه‌خود جدا می‌مانند؛ Secretها برای هر محیط جدا (`.env` هر محیط). هنوز سیستم ورود پیاده نشده است (Phase 3) |
| ۶ | انتقال وب‌سایت به دامنه‌ی اصلی نیاز به تغییر API یا Backend دارد؟ | **خیر.** وب‌سایت ایستاست و به API وصل نیست (فرم‌ها غیرفعال‌اند). وقتی فرم‌های دمو و Early Access فعال شوند، به یک نقطه‌ی پایانی عمومی API نیاز است (`/api/v1/platform/...` با CORS فقط برای دامنه‌ی وب‌سایت؛ API_STRATEGY) |
| ۷ | انتشار وب‌سایت مستقل از نرم‌افزار ممکن است؟ | **بله، کاملاً.** فایل‌های ایستا در ریشه‌ی وب دامنه‌ی اصلی؛ هیچ وابستگی به برنامه |
| ۸ | هاست فعلی برای این ساختار مناسب است؟ | برای وب‌سایت ایستا، Staging و حتی Demo: بله. برای Production نرم‌افزار با مشتری واقعی: طبق ADR-007 دروازه‌ی بازبینی زیرساخت پیش از Phase 10 (Passenger بدون Worker دائمی، منابع مشترک، نبود ضدبدافزار) |

اطلاعات بیشتری از cPanel لازم نیست. فقط برای فعال‌سازی فرم‌ها در آینده باید تصمیم گرفته شود ایمیل‌ها از کدام صندوق یا سرویس ارسال شوند.

## ۳. ساختار پیشنهادی نهایی

| نشانی | نقش | پیشنهاد اجرا | زمان |
|---|---|---|---|
| `https://pax-parmis.fr` | وب‌سایت رسمی (Canonical) | فایل ایستا؛ **پیشنهاد: ریشه‌ی وب جدا `~/sites/production/public`** به‌جای `public_html` مشترک (یک تغییر در cPanel ← Domains، با تأیید مالک) | پس از تأیید طرح نهایی وب‌سایت |
| `https://www.pax-parmis.fr` | تغییر مسیر ۳۰۱ به نشانی اصلی | قاعده‌ی `.htaccess` (CNAME موجود است) | همراه وب‌سایت |
| `wiwa7789.odns.fr` | دامنه‌ی فنی | ۳۰۱ به `pax-parmis.fr` (تا محتوای تکراری فهرست نشود) | همراه وب‌سایت |
| `https://app.pax-parmis.fr` | نرم‌افزار عملیاتی | برنامه‌ی Passenger جدا + پایگاه داده‌ی Production | Phase 9/10 |
| `https://admin.pax-parmis.fr` | Platform Owner Console | برنامه‌ی Passenger جدا، کوکی و نشست جدا، MFA اجباری؛ زیردامنه‌ی جدا به‌تنهایی امنیت نیست (SECURITY_ARCHITECTURE) | Phase 4 روی Staging، Production در Phase 10 |
| `https://demo.pax-parmis.fr` | دموی عمومی با داده‌ی ساختگی | استقرار و پایگاه داده‌ی جدا، بازنشانی دوره‌ای (ADR-012 بند ۲۴) | Phase 8 |
| `https://docs.pax-parmis.fr` | مستندات و راهنما | **پیشنهاد: ابتدا مسیر `/docs/` روی همان وب‌سایت** (یک استقرار، یک طراحی، بدون SSL و DNS اضافه)؛ وقتی حجم مستندات زیاد شد زیردامنه‌ی جدا | Phase 7–8 |
| `https://staging.pax-parmis.fr` | آزمایش پیش از انتشار | **حفظ می‌شود**؛ کنترل دسترسی واقعی برای بخش‌های محرمانه (محدودیت IP یا Directory Privacy با رمز که مالک در cPanel تنظیم می‌کند؛ noindex و robots.txt ابزار امنیتی نیستند) | اکنون: مسیرهای `/preview/` فقط IP مالک |

همه‌ی زیردامنه‌ها روی همین هاست یک حساب‌اند؛ «هفت سرور» لازم نیست. برنامه‌ها: یک Backend برای `app.` (با API)، یک برنامه‌ی جدا برای `admin.`، یک نسخه‌ی جدا برای `demo.`؛ وب‌سایت و مستندات ایستا.

## ۴. برنامه‌ی پیشنهادی انتشار وب‌سایت روی دامنه‌ی اصلی (برای Step 8؛ اکنون اجرا نمی‌شود)

برنامه‌ی تفصیلی: [DEPLOYMENT_PLAN.md](DEPLOYMENT_PLAN.md).

1. **پیش‌شرط:** تأیید طرح نهایی؛ نسخه‌ی Production ساخت با پرچم `indexable` (canonical روی `https://pax-parmis.fr`، `sitemap.xml`، `robots.txt` باز، Open Graph)، آزمون کامل QA (Step 7).
2. **تصمیم مالک:** ریشه‌ی وب جدا (`~/sites/production/public`، تغییر در cPanel) یا همان `public_html`.
3. **پشتیبان:** نسخه‌ی کامل ریشه‌ی وب فعلی و `.htaccess`.
4. **بارگذاری** فایل‌های ایستا؛ `.htaccess` Production: https اجباری، www و دامنه‌ی فنی به نشانی اصلی، سرتیترهای امنیتی، CSP با Hash اسکریپت‌های درون‌خطی، کش.
5. **بررسی از بیرون:** همه‌ی صفحه‌ها در سه زبان، SSL، تغییر مسیرها، سرتیترها، canonical و hreflang، Core Web Vitals.
6. **برگشت:** برگرداندن پوشه‌ی پشتیبان (کمتر از یک دقیقه)؛ DNS تغییر نمی‌کند، پس برگشت فوری است.
7. **پس از انتشار:** ثبت در Google Search Console و Bing (با تأیید مالک)، پایش در دسترس بودن، `DMARC` از `p=none` به `quarantine` پس از بررسی گزارش‌ها.

**DNS:** برای خود وب‌سایت هیچ تغییر DNS لازم نیست (رکوردهای A و www موجودند). ساخت `app.`، `admin.`، `demo.` در cPanel رکوردهای DNS را خودکار می‌سازد و هر کدام SSL جدا می‌گیرد؛ هر کدام جدا از مالک پرسیده می‌شود.

## ۵. جداسازی محیط‌ها (بند ۲۰)

| محیط | داده | Secret | پایگاه داده | دسترسی |
|---|---|---|---|---|
| Development (Mac) | ساختگی | محلی | محلی یا Staging | مالک |
| Staging | ساختگی | `.env` جدا | `wiwa7789_stg` | `/api` و `/preview/` فقط IP مالک؛ کل Staging قابل بستن با Directory Privacy |
| Demo | ساختگی، بازنشانی دوره‌ای | جدا | جدا | عمومی با محدودیت مصرف |
| Production | واقعی | جدا | جدا | ورود امن، MFA |
| Admin | پلتفرم | جدا | Control Plane | MFA اجباری، نشست جدا |
