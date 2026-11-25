# آزمایش امکان‌سنجی Stack روی Staging (Feasibility Spike)

- **تاریخ:** ۱۴۰۵/۰۹/۰۵ (2026-11-25)
- **تأیید اجرا:** مالک («Approve all»: ADR-009، ADR-010، ADR-011 و همین آزمایش)
- **هدف:** شرط ADR-010؛ آیا Stack گزینه‌ی A (TypeScript سراسری: Node 22، NestJS روی Fastify، Kysely + mysql2، MariaDB 11.4) روی هاست فعلی o2switch قابل اجراست؟ اگر نه، گزینه‌ی B (Laravel) جایگزین می‌شود.
- **داده:** فقط داده‌ی ساختگی. پروژه‌ی نمونه همان شبکه‌ی ساختگی `A_basic` تست‌های مرجع است.
- **نتیجه:** ✅ **موفق.** هر ۵ معیار بخش ۶ سند TECH_STACK برآورده شد. ADR-010 قطعی است.

## ۱. خلاصه‌ی نتایج

| # | معیار (TECH_STACK بخش ۶) | نتیجه | شاهد |
|---|---|---|---|
| ۱ | برنامه‌ی NestJS با Node 22 از طریق CloudLinux Selector | ✅ اجرا شد زیر Passenger در `https://staging.pax-parmis.fr/api` | `GET /api/health` ← `node v22.23.5` |
| ۲ | اتصال به MariaDB و اجرای Migration | ✅ Migration `0001_spike` اجرا شد. Session با `utf8mb4` و `sql_mode` سخت‌گیر | `health.db`: `11.4.14-MariaDB`، `utf8mb4`، `STRICT_ALL_TABLES,…` |
| ۳ | کار زمان‌بندی‌شده با Cron که از صف می‌خواند | ✅ (بخش ۵) | `GET /api/jobs` و `logs/cron.log` |
| ۴ | زمان راه‌اندازی سرد و پاسخ | ✅ قابل قبول (بخش ۴) | اندازه‌گیری از بیرون |
| ۵ | موتور CPM منتقل‌شده به TypeScript که تست‌های مرجع `02` و `03` را می‌گذراند | ✅ هر **۴** تست مرجع هسته (`01` تا `04`) با Node 22 روی سرور می‌گذرند (Mac این پروژه Node ندارد؛ تست‌های قدیمی روی Mac با JavaScriptCore اجرا می‌شوند). Type check سخت‌گیر (strict) بدون خطا | `npm test` در `packages/domain` |
| + | جداسازی Tenant در خود پایگاه داده (ADR-011 لایه‌ی ۳) | ✅ کلید خارجی ترکیبی `(tenant_id, parent_id)` ارجاع به رکورد Tenant دیگر را رد کرد | `GET /api/tenancy-check` ← `crossTenantReferenceRejected: true`، `ER_NO_REFERENCED_ROW_2` |

## ۲. آنچه ساخته شد (در مخزن)

| مسیر | محتوا |
|---|---|
| `package.json`، `tsconfig.base.json` | Monorepo با npm workspaces؛ TypeScript strict |
| `packages/domain/` | کتابخانه‌ی دامنه‌ی مشترک: `src/cpm.ts` (تقویم و CPM، **بازنویسی تایپ‌شده** از خطوط ۱۷۲–۳۷۷ نسخه‌ی قدیمی)؛ `src/legacy/dates.js` و `progress.js` (**عین کد قدیمی**، تولید خودکار با `tools/legacy/extract_domain_core.py`)؛ `test/characterization.test.ts` (اجرای همان سناریوها و فایل‌های golden در Vitest) |
| `apps/api/` | برنامه‌ی آزمایشی NestJS: `main.ts` (چهار مسیر)، `db.ts` (اتصال و Migration)، `cron.ts`، `migrate.ts`، `build.mjs` (esbuild) |

مسیرهای برنامه‌ی آزمایشی: `/health` (وضعیت، نسخه‌ها، زمان راه‌اندازی، حافظه)، `/cpm` (اجرای موتور روی پروژه‌ی ساختگی)، `/tenancy-check` (درج دو Tenant و تلاش برای ارجاع متقاطع؛ همه در یک تراکنش که برگشت داده می‌شود)، `/jobs` (۵ کار آخر صف).

## ۳. چیدمان روی سرور

| مسیر | نقش |
|---|---|
| `~/build/parmis-platform/` | پوشه‌ی ساخت: کد + `node_modules`؛ تست و ساخت اینجا اجرا شد |
| `~/sites/staging/api/dist/` | خروجی ساخت: `main.js` (۴٫۷ MB)، `cron.js`، `migrate.js`؛ **بدون `node_modules`** |
| `~/sites/staging/api/tmp/restart.txt` | Passenger |
| `~/sites/staging/public/api/.htaccess` | تنظیم Passenger (ساخته‌ی CloudLinux) + محدودیت IP |
| `~/sites/staging/.env` | اطلاعات اتصال پایگاه داده‌ی آزمایشی، دسترسی `600`، **خارج از ریشه‌ی وب و خارج از مخزن** |
| `~/sites/staging/logs/` | `cron.log`، `api-error.log` |

## ۴. کارایی (اندازه‌گیری از بیرون، از Mac مالک)

| اندازه | مقدار |
|---|---|
| صفحه‌ی ایستا (مرجع شبکه: TLS + رفت‌وبرگشت) | ۰٫۱۷–۰٫۲۰ ثانیه |
| `/api/health` گرم | ۰٫۲۱–۰٫۲۶ ثانیه (یعنی سربار برنامه نزدیک صفر) |
| `/api/cpm` گرم | ۰٫۲۶ ثانیه؛ خود محاسبه‌ی CPM روی سرور **۶ میلی‌ثانیه** |
| `/api/tenancy-check` (دو درج، یک خطای کلید خارجی، Rollback) | ۰٫۲۰ ثانیه |
| **اولین درخواست پس از راه‌اندازی دوباره (سرد)** | ۱٫۵–۲٫۰ ثانیه؛ از این مقدار ۰٫۵–۰٫۸ ثانیه بالا آمدن خود برنامه است (`bootReadyMs`) |
| حافظه‌ی یک فرایند | حدود ۱۰۰ MB (RSS) |
| Threadهای یک فرایند برنامه | ۱۱ بدون قید ← **۷** با `UV_THREADPOOL_SIZE=2` و `--v8-pool-size=2` (تنظیم‌شده در متغیرهای محیطی برنامه با `cloudlinux-selector set --env-vars`) |

**ارزیابی:** پاسخ گرم در حد شبکه است. شروع سرد ۱٫۵ تا ۲ ثانیه فقط در اولین درخواست بعد از راه‌اندازی یا بیکاری طولانی رخ می‌دهد و برای برنامه‌ی کاری قابل قبول است؛ در Production با یک درخواست دوره‌ای سلامت (Cron یا پایش خارجی) گرم نگه داشته می‌شود. اندازه‌ی بسته (۴٫۷ MB) در Phase 3 با Minify و حذف وابستگی‌های اختیاری کوچک‌تر می‌شود.

## ۵. Cron و صف

خط Cron (هر دقیقه):

```
* * * * * cd $HOME/sites/staging/api && UV_THREADPOOL_SIZE=2 /opt/alt/alt-nodejs22/root/usr/bin/node --v8-pool-size=2 dist/cron.js >> $HOME/sites/staging/logs/cron.log 2>&1 # parmis-staging-spike
```

هر اجرا: یک کار `heartbeat` در جدول `spike_jobs` می‌گذارد، کارهای در انتظار را برمی‌دارد، موتور CPM را روی پروژه‌ی ساختگی اجرا می‌کند، نتیجه را ثبت می‌کند و کارهای قدیمی‌تر از ۲۴ ساعت را پاک می‌کند. به‌روزرسانی وضعیت با شرط `status = 'pending'` است تا دو اجرای هم‌زمان یک کار را دوبار انجام ندهند.

**نتیجه:** از اولین دقیقه پس از ثبت، هر دقیقه یک کار ساخته و انجام شد (مثلاً کار ۱: ساخت ‎20:46:01.968، انجام ‎20:46:01.985؛ کار ۲: ‎20:47:02.286 ← ‎20:47:02.303). یعنی **کمتر از ۲۰ میلی‌ثانیه** از برداشتن تا ثبت نتیجه، و محاسبه‌ی CPM ۵٫۸ تا ۵٫۹ میلی‌ثانیه. `cron.log` خالی ماند (بدون خطا). محدودیت ذاتی این روش: تأخیر تا ۶۰ ثانیه برای شروع هر کار. برای کارهای فوری (مثل ارسال اعلان) در Phase 3 پردازش همان کار در پایان درخواست HTTP هم اضافه می‌شود و Cron فقط باقی‌مانده‌ها را برمی‌دارد.

## ۶. مشکلات پیدا شده و راه‌حل‌ها

| # | مشکل | علت | راه‌حل (اعمال شد) |
|---|---|---|---|
| ۱ | Node در اجرای تست‌ها با خطای `uv_thread_create` از کار افتاد | سقف ۴۰۰ «فرایند» حساب، **Threadها را هم می‌شمارد**؛ سرور ۸۰ هسته گزارش می‌کند و Node، V8 و Vitest به تعداد هسته Thread و Worker می‌سازند | `UV_THREADPOOL_SIZE=2`، `--v8-pool-size=2`، `vitest --pool=forks --maxWorkers=1`. به قیدهای TECH_STACK بخش ۷ اضافه شد |
| ۲ | Passenger برنامه را اجرا نکرد (HTTP 500، «Web application could not be started») ولی اجرای دستی سالم بود | Fastify با میزبان پیش‌فرض `localhost` برای IPv4 و IPv6 دو بار `listen()` می‌کند؛ Passenger فقط یک بار اجازه می‌دهد | در `main.ts`: زیر Passenger `server.listen('passenger')` پس از `fastify.ready()`؛ بیرون از Passenger میزبان صریح `127.0.0.1` |
| ۳ | لاگ Passenger قابل خواندن نیست | هاست اشتراکی | خطاهای راه‌اندازی در `~/sites/staging/logs/api-error.log` |
| ۴ | `rsync` با خطای «unexpected end of file» قطع شد | ناسازگاری openrsync در macOS با rsync سرور | انتقال با `tar` از طریق SSH |
| ۵ | فایل‌های `._*` macOS به سرور رفتند و Vitest آن‌ها را تست حساب کرد | فراداده‌ی AppleDouble در tar | `COPYFILE_DISABLE=1`؛ فیلتر فایل‌های نقطه‌دار در تست |
| ۶ | esbuild فراداده‌ی Decorator تولید نمی‌کند | محدودیت شناخته‌شده‌ی esbuild | تزریق وابستگی با `@Inject(TOKEN)` صریح؛ قاعده برای همه‌ی ماژول‌ها |
| ۷ | پیش‌فرض‌های MariaDB سرور: Character set `latin1` و `sql_mode` خالی | پیکربندی هاست | هر اتصال: `utf8mb4_unicode_ci`، `time_zone='+00:00'` و `sql_mode` سخت‌گیر؛ پایگاه داده با `utf8mb4_unicode_ci` |

## ۷. امنیت در این آزمایش

- هیچ داده‌ی واقعی، هیچ رمز در مخزن یا گفتگو. رمز پایگاه داده‌ی آزمایشی فقط در `~/sites/staging/.env` (دسترسی ۶۰۰).
- مسیر `/api` در Staging **فقط از IP فعلی مالک** باز است (`Require ip` در `public/api/.htaccess`)؛ از هر جای دیگر پاسخ ۴۰۳ (بررسی شد). اگر IP مالک عوض شود، باید این خط به‌روز شود (همان کاری که برای SSH لازم است).
- همه‌ی پاسخ‌ها سرتیتر `X-Robots-Tag: noindex` دارند. پاسخ ۴۰۴ فرمت JSON دارد.
- کاربر پایگاه داده‌ی آزمایشی در این مرحله دسترسی DDL دارد (برای Migration). در Production کاربر برنامه بدون DDL و کاربر جدا برای Migration (TENANCY_MODEL لایه‌ی ۳-د).
- مسیر `/health` نسخه‌ی Node و پایگاه داده را نشان می‌دهد. فقط برای آزمایش است؛ در Production فقط `ok` برمی‌گرداند و جزئیات پشت احراز هویت است.

## ۸. آزمایش‌های تکمیلی (ADR-012 بند ۱۵، ۱۴۰۵/۰۹/۰۵)

با سه نقطه‌ی پایانی موقت (`/probe/sleep`، `/probe/body`، `/probe/sse`) که پس از اندازه‌گیری حذف شدند:

| آزمایش | نتیجه | پیامد |
|---|---|---|
| Timeout پروکسی Apache و Passenger | درخواست‌های ۳۰، ۶۵، ۱۲۵، ۱۹۰ و **۲۸۰ ثانیه** همه کامل شدند (پنج درخواست هم‌زمان در یک فرایند) | محدودیتی که به آن برسیم وجود ندارد. با این حال قاعده‌ی API_STRATEGY پابرجاست: کار بیش از چند ثانیه = کار پس‌زمینه (۲۰۲ + Job) |
| سقف حجم بدنه‌ی درخواست | ۱، ۸ و **۱۶ MB** پذیرفته شد. ۳۲ و ۶۰ MB به سقف ۱۲۰ ثانیه‌ی خود آزمایش رسیدند چون سرعت ارسال اینترنت مالک حدود ۰٫۲ MB/s است، نه به خاطر سرور | سقف سرور دست‌کم ۱۶ MB. فایل‌های بزرگ با بارگذاری تکه‌ای و قابل ادامه (API_STRATEGY) |
| SSE (رویدادهای جاری از سرور) | هر رویداد حدود **۰٫۲ ثانیه** پس از ارسال رسید؛ بدون Buffer شدن در پروکسی | SSE روی این هاست کار می‌کند: کارتابل و اعلان لحظه‌ای با SSE از Phase 3 (به‌جای Polling) |
| Redis | روی حساب **فعال نیست** (ابزار Redis در بخش o2switch در cPanel؛ فعال‌سازی با مالک) | Redis در طراحی اختیاری است (نشست در پایگاه داده)؛ پیش از Phase 3 فعال‌سازی و آزمایش اتصال |

## ۹. محدودیت‌ها و آنچه آزموده نشد

| موضوع | وضعیت | کی |
|---|---|---|
| WebSocket زیر Passenger | آزموده نشد؛ لازم هم نیست چون SSE کار می‌کند | فقط اگر ارتباط دوطرفه‌ی لحظه‌ای لازم شد |
| رفتار Passenger پس از بیکاری طولانی (خاموش کردن فرایند) | فقط شروع سرد پس از Restart اندازه گرفته شد | پایش در Staging طی Phase 3 |
| بدنه‌ی بزرگ‌تر از ۱۶ MB | به‌دلیل سرعت ارسال مالک قابل اندازه‌گیری نبود | آزمایش از CI یا سرور دیگر در Phase 3 |
| Redis از Node | Redis روی حساب فعال نیست | فعال‌سازی توسط مالک در cPanel، سپس آزمایش (Phase 3) |
| بار هم‌زمان (چند ده کاربر) | آزموده نشد | آزمون بار پیش از عرضه‌ی تجاری (ADR-007: بازبینی زیرساخت) |
| ساخت روی GitHub Actions به‌جای سرور | فعلاً ساخت در `~/build` روی سرور | Phase 3 (CI) |

## ۱۰. برگشت کامل (حذف همه‌ی آثار آزمایش)

1. `crontab -e` و حذف خط دارای `# parmis-staging-spike`.
2. `cloudlinux-selector destroy --json --interpreter nodejs --app-root sites/staging/api`.
3. حذف `~/sites/staging/api`، `~/sites/staging/public/api`، `~/sites/staging/logs`، `~/sites/staging/.env`، `~/sites/staging/api-htaccess.bak`، `~/build/parmis-platform`.
4. حذف پایگاه داده و کاربر آزمایشی در cPanel ← MariaDB/MySQL Databases.

همه در SERVER_CHANGELOG ثبت شده است.
