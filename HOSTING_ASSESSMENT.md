# Hosting Assessment

**وضعیت:** منتظر اطلاعات. هیچ اطلاعاتی از هاست تأیید نشده و هیچ اتصالی به هاست برقرار نشده است.

اطلاعات اولیه از شما: o2switch (فرانسه)، cPanel، سرور `granit.o2switch.net`، MySQL، FTP، دامنه، ایمیل.

## وضعیت اتصال (۱۴۰۵/۰۹/۰۴)

- شرکت هاست: o2switch؛ سرور: `granit.o2switch.net`؛ cPanel روی پورت 2083 در دسترس است. نام کاربری cPanel در مخزن ثبت نمی‌شود (در `~/.ssh/config` روی Mac مالک، زیر نام `parmis-o2switch`).
- یک کلید SSH مخصوص همین سرور روی Mac مالک ساخته شد (`~/.ssh/parmis_o2switch_ed25519`، اثر انگشت `SHA256:dMoxHswHnfDRwGwdNxVuvb7FKvk8I9sDEJ84iKBM3EQ`). کلید خصوصی هرگز از Mac خارج نمی‌شود و در مخزن نیست.
- **پورت SSH (22) از این Mac بسته است.** در o2switch معمولاً باید IP در ابزار «Autorisation SSH» در cPanel مجاز شود.
- منتظر مالک: (۱) مجاز کردن IP، (۲) وارد و Authorize کردن کلید عمومی در cPanel.
- پس از اتصال: فقط بررسی خواندنی (ردیف‌های H-01 تا H-16). هیچ نصب یا تغییری بدون تأیید.

## چه چیزی و از کجای cPanel

**فقط تصویر صفحه یا متن مقادیر. رمز، کلید یا توکن نفرستید.** هر جا نام کاربری یا مسیر شخصی دیده می‌شود، می‌توانید آن را بپوشانید.

| # | مورد | محل در cPanel | چه چیزی بفرستید |
|---|---|---|---|
| H-01 | نام بسته و سهمیه‌ها | ستون سمت راست صفحه‌ی اصلی (General Information / Statistics) | تصویر |
| H-02 | CPU، RAM، I/O، Entry Processes، تعداد فرایند، Inodes | **Resource Usage** (یا CloudLinux LVE Manager) | تصویر صفحه‌ی Current Usage و Limits |
| H-03 | فضای دیسک و Inode | **Disk Usage** | تصویر |
| H-04 | نسخه‌های PHP و افزونه‌ها | **Select PHP Version** (یا MultiPHP Manager) | تصویر فهرست نسخه‌ها و Extensions |
| H-05 | Node.js | **Setup Node.js App** | آیا وجود دارد؟ نسخه‌های قابل انتخاب |
| H-06 | Python | **Setup Python App** | آیا وجود دارد؟ نسخه‌ها |
| H-07 | دسترسی خط فرمان | **Terminal** یا **SSH Access** | فقط بگویید فعال است یا نه |
| H-08 | Git | **Git Version Control** | آیا وجود دارد؟ |
| H-09 | پایگاه داده | **MySQL Databases** و **phpMyAdmin** (صفحه‌ی اول phpMyAdmin نسخه‌ی سرور را نشان می‌دهد) | نسخه‌ی MySQL/MariaDB؛ آیا **PostgreSQL Databases** هم در منو هست؟ |
| H-10 | زمان‌بندی کارها | **Cron Jobs** | آیا وجود دارد؟ کمترین فاصله‌ی مجاز |
| H-11 | فرایند دائمی، Redis، WebSocket | معمولاً در cPanel نیست؛ در مستندات o2switch بررسی می‌شود | اگر چیزی دیدید (مثلاً Redis در منو)، تصویر |
| H-12 | SSL | **SSL/TLS Status** یا **Let's Encrypt** | آیا SSL خودکار هست؟ |
| H-13 | زیر دامنه و DNS | **Domains** / **Subdomains** و **Zone Editor** | آیا می‌توان زیردامنه ساخت؟ (فعلاً هیچ تغییری ندهید) |
| H-14 | محدودیت آپلود | **Select PHP Version → Options** (`upload_max_filesize`، `post_max_size`، `memory_limit`، `max_execution_time`) | تصویر |
| H-15 | پشتیبان | **Backup** یا **JetBackup** | تصویر: چند روز نگهداری می‌شود؟ |
| H-16 | ایمیل خروجی | **Email Deliverability** | وضعیت SPF و DKIM دامنه |

## ارزیابی اولیه (بدون تأیید)

بسته‌های اشتراکی cPanel معمولاً برای **PHP + MySQL** مناسب‌اند و برای فرایندهای دائمی، صف کار، WebSocket و Redis محدودیت دارند. اگر این محدودیت‌ها تأیید شوند، دو مسیر هست:

1. **شروع روی o2switch** با معماری‌ای که به worker دائمی وابسته نیست (کارهای پس‌زمینه با Cron)، برای Staging و چند مشتری اول.
2. **VPS یا Cloud** برای Production وقتی تعداد مشتری‌ها بالا رفت.

انتخاب نهایی در Phase 1 و پس از دریافت اطلاعات بالا، با تأیید شما انجام می‌شود. معماری نرم‌افزار به هاست وابسته طراحی نمی‌شود.
