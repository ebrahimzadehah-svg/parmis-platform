# ماتریس ردیابی — کتابخانه‌ی PAX (ADR-054، مرحله‌ی C-1: چک‌لیست)

**شرح ستون‌ها:**

- **واحد:** `packages/domain/test/library.test.ts`
- **سرور:** بررسی خودکار سرور (`apps/api/src/selftest.ts`، بررسی‌های «library: …») روی Staging
- **مرورگر:** `tests/e2e/library.spec.ts` روی Staging واقعی، و خزنده‌ی ممیزی (`/library`، `/library?view=mine`، کنسول `/library`)

| نیاز | معیار پذیرش | واحد | سرور | مرورگر |
|---|---|---|---|---|
| LB-01 سه نفر | نویسنده ارسال می‌کند، دیگری بازبینی می‌کند، مالکی که نه نوشته و نه بازبینی کرده منتشر می‌کند | «governance: written, reviewed by someone else, published by a third person» (۴ آزمون) | «only the author submits»، «the author does not review…»، «the reviewer does not publish; an operator does not publish…» | خزنده‌ی کنسول |
| LB-02 فقط داده | قرارداد سخت‌گیر؛ کلید ناشناخته (مثلاً اسکریپت) رد می‌شود؛ پیش‌نویس نامعتبر ارسال نمی‌شود | — | «content is data only…»، «a draft that does not pass its contract is not submitted» | — |
| LB-03 تغییرناپذیری و یکپارچگی | محتوای منتشرشده که دست‌کاری شود به هیچ شرکتی داده نمی‌شود | «the content hash input does not depend on the order of keys» | «a published version whose content was changed fails its integrity check…» | — |
| LB-04 انتشار ≠ تأیید | نسخه‌ی منتشرشده تا بازبینی متخصص «پیش‌نویس» است؛ بازبینی برای هر حوزه‌ی قضایی جداست | «validity: published is not confirmed…» (۲) | «publishing is not a specialist confirmation…»، «a recorded specialist review sets the validity…» | برچسب «Draft — not reviewed by a specialist» روی هر الگو |
| LB-05 دسته‌ی برنامه‌ریزی‌شده | دیده می‌شود ولی نوشته یا پذیرفته نمی‌شود | — | «a planned category (forms, until C-2)…» | «Coming» |
| LB-06 پذیرش | فقط مدیر کتابخانه؛ الگوی موتور با محتوای همان نسخه ساخته می‌شود؛ تکرار چیزی نمی‌سازد؛ دو پذیرش هم‌زمان یک الگو | — | پنج بررسی «library: … adopt …» (AUD-LIB-006) | پذیرش در مرورگر، پذیرش تکراری بی‌اثر، دیگران دکمه‌ی پذیرش ندارند و API پاسخ ۴۰۳ می‌دهد (آزمون جهش) |
| LB-07 جداسازی شرکت‌ها | شرکت دیگر چیزی از کتابخانه‌ی این شرکت نمی‌بیند | — | «another company sees nothing of this company's library» | — |
| LB-08 هیچ چیز خودبه‌خود عوض نمی‌شود | نسخه‌ی تازه پیشنهاد می‌شود؛ گرفتنش نسخه‌ی بعدی همان الگو را می‌سازد؛ چک‌لیست قبلی نسخه‌اش را نگه می‌دارد؛ تاریخچه فقط افزوده می‌شود | «updates: nothing changes by itself» | چهار بررسی «library: … newer PAX version … / taking it … / each adopted version keeps its own row…» (AUD-LIB-001) | «Up to date» در «In my company» |
| LB-09 سفارشی‌سازی | الگوی ویرایش‌شده سفارشی است؛ نسخه‌ی تازه این را می‌گوید؛ «نگه داشتن نسخه‌ی خودم» محتوای شرکت را نگه می‌دارد | — | «a template the company changed is customised…»، «keeping its own version…» | یادداشت «تغییرهای شما زیر پوشش اعتبار PAX نیستند» (AUD-LIB-002) |
| LB-10 وابستگی‌ها | ماژول یا الگوی پیش‌نیاز کم، پذیرش را متوقف می‌کند و نامش را می‌گوید | «dependencies: the plan of an installation…» (۲) | — | — |
| LB-11 حق استفاده | کتابخانه پایه‌ی همه‌ی شرکت‌هاست؛ ماژول‌های وابسته فعال می‌مانند | — | «every module of the build is in the catalogue… (DEF-024)» | — |

**پوشش‌نشده در مرورگر:** کار کنسول با سه نفر واقعی؛ روی Staging فقط یک نفر از کارکنان PAX هست، پس این بخش با بررسی خودکار سرور و خزنده‌ی کنسول پوشش داده می‌شود. گرفتن نسخه‌ی تازه در مرورگر هم پوشش‌نشده است؛ با بررسی خودکار سرور آزموده می‌شود.
