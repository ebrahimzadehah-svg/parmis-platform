# Server Change Log — o2switch

هر تغییری که روی سرور انجام می‌شود اینجا ثبت می‌شود: تاریخ، چه چیزی، با تأیید چه کسی، و راه برگشت.

| تاریخ | تغییر | تأیید | راه برگشت |
|---|---|---|---|
| ۱۴۰۵/۰۹/۰۴ | (مالک) مجاز کردن دو IP برای SSH در ابزار Autorisation SSH؛ وارد و Authorize کردن کلید عمومی `parmis_claude` | مالک، خودش انجام داد | حذف ورودی‌های IP و حذف کلید از cPanel |
| ۱۴۰۵/۰۹/۰۴ | ساخت زیردامنه‌ی `staging.pax-parmis.fr` با ریشه‌ی وب `~/sites/staging/public` (با `uapi SubDomain addsubdomain`). رکورد DNS را خود o2switch ساخت | مالک («Yes, both») | حذف زیردامنه در cPanel ← Domains؛ حذف پوشه‌ی `~/sites/staging` |
| ۱۴۰۵/۰۹/۰۴ | صفحه‌ی موقت `index.html` و `.htaccess` در ریشه‌ی وب Staging (سرتیتر `X-Robots-Tag: noindex` و `Options -Indexes`) | همان | حذف دو فایل |

## وضعیت فعلی

- `http://staging.pax-parmis.fr/` پاسخ 200 با صفحه‌ی موقت و سرتیتر noindex می‌دهد (بررسی شد).
- **SSL هنوز نصب نشده.** ابزار Let's Encrypt این هاست فقط از صفحه‌ی وب cPanel کار می‌کند (ماژول خط فرمان ندارد و AutoSSL برای این حساب فعال نیست)؛ صدور گواهی را مالک در cPanel انجام می‌دهد.
- ساختار پوشه‌ها: کد هر محیط در `~/sites/<env>/` و فقط `public/` از وب در دسترس است. `public_html` (دامنه‌ی اصلی) دست‌نخورده و خالی است.
- Staging هنوز رمز ندارد؛ تا وقتی فقط صفحه‌ی موقت دارد مشکلی نیست. پیش از استقرار هر نسخه‌ی آزمایشی باید محافظت با رمز (Directory Privacy در cPanel، توسط مالک) یا محدودیت IP اضافه شود.
