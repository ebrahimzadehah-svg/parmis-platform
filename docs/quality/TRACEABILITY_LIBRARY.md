# ماتریس ردیابی — کتابخانه‌ی PAX (ADR-054، مرحله‌ی C-1: چک‌لیست، و C-2: فرم)

**شرح ستون‌ها:**

- **واحد:** `packages/domain/test/library.test.ts`
- **سرور:** بررسی خودکار سرور (`apps/api/src/selftest.ts`، بررسی‌های «library: …») روی Staging
- **مرورگر:** `tests/e2e/library.spec.ts` روی Staging واقعی، و خزنده‌ی ممیزی (`/library`، `/library?view=mine`، کنسول `/library`)

| نیاز | معیار پذیرش | واحد | سرور | مرورگر |
|---|---|---|---|---|
| LB-01 سه نفر | نویسنده ارسال می‌کند، دیگری بازبینی می‌کند، مالکی که نه نوشته و نه بازبینی کرده منتشر می‌کند | «governance: written, reviewed by someone else, published by a third person» (۴ آزمون) | «only the author submits»، «the author does not review…»، «the reviewer does not publish; an operator does not publish…» | خزنده‌ی کنسول |
| LB-02 فقط داده | قرارداد سخت‌گیر؛ کلید ناشناخته (مثلاً اسکریپت) رد می‌شود؛ پیش‌نویس نامعتبر ارسال نمی‌شود | — | «content is data only…»، «a draft that does not pass its contract is not submitted» | — |
| LB-03 تغییرناپذیری و یکپارچگی | محتوای منتشرشده که دست‌کاری شود به هیچ شرکتی داده نمی‌شود | «the content hash input does not depend on the order of keys» | «a published version whose content was changed fails its integrity check…» | — |
| LB-04 انتشار ≠ تأیید؛ اولویت حوزه‌ی قضایی | نسخه‌ی منتشرشده تا بازبینی متخصص «پیش‌نویس» است. بازبینی کشور خود شرکت تصمیم می‌گیرد. بازبینی بین‌المللی فقط جایی که کشور بازبینی ندارد و با برچسب «بین‌المللی». بازبینی کشور دیگر هرگز. در یک روز، ثبت دیرتر. اعتبار پایه هرگز بازنویسی نمی‌شود (AUD-LIB-009) | «validity: … the jurisdiction's own review decides…» و دو آزمون دیگر (۵) | «publishing is not a specialist confirmation…»، «another country's specialist review does not apply…»، «an international review applies only where…»، «the company's own country decides even against a newer international review…» | برچسب «Draft — not reviewed by a specialist»، و «international — not a local approval» |
| LB-05 دسته‌ی برنامه‌ریزی‌شده | دیده می‌شود ولی نوشته یا پذیرفته نمی‌شود | — | «a planned category (procedures, until C-3)…» | «Coming» |
| LB-06 پذیرش | فقط مدیر کتابخانه؛ الگوی موتور با محتوای همان نسخه؛ تکرار چیزی نمی‌سازد؛ دو پذیرش هم‌زمان یک الگو؛ مدیر کتابخانه حق ویرایش در موتور نمی‌گیرد؛ درخواست پذیرش دامنه نمی‌پذیرد (AUD-LIB-003) | — | پنج بررسی «library: … adopt …» (AUD-LIB-006)، «the Library Manager installs but cannot edit…»، «the adoption request takes no scope…» | روی شرکت آزمونی که پیش از هر اجرا از نو ساخته می‌شود (AUD-LIB-010): نخستین پذیرش، رد برای عضو دیگر در صفحه و API (۴۰۳)، پذیرش تکراری بی‌اثر، و **پر کردن و ارسال کامل یک چک‌لیست** از الگوی پذیرفته‌شده روی پروژه (نتیجه «Passed»، نسخه‌ی ۱) |
| LB-07 جداسازی شرکت‌ها | شرکت دیگر چیزی از کتابخانه‌ی این شرکت نمی‌بیند | — | «another company sees nothing of this company's library» | — |
| LB-08 هیچ چیز خودبه‌خود عوض نمی‌شود | نسخه‌ی تازه پیشنهاد می‌شود؛ گرفتنش نسخه‌ی بعدی همان الگو را می‌سازد؛ چک‌لیست قبلی نسخه‌اش را نگه می‌دارد؛ تاریخچه فقط افزوده می‌شود | «updates: nothing changes by itself» | چهار بررسی «library: … newer PAX version … / taking it … / each adopted version keeps its own row…» (AUD-LIB-001) | «Up to date» در «In my company» |
| LB-09 سفارشی‌سازی | الگوی ویرایش‌شده سفارشی است؛ نسخه‌ی تازه این را می‌گوید؛ «نگه داشتن نسخه‌ی خودم» محتوای شرکت را نگه می‌دارد | — | «a template the company changed is customised…»، «keeping its own version…» | یادداشت «تغییرهای شما زیر پوشش اعتبار PAX نیستند» (AUD-LIB-002) |
| LB-10 وابستگی‌ها | ماژول یا الگوی پیش‌نیاز کم، پذیرش را متوقف می‌کند و نامش را می‌گوید | «dependencies: the plan of an installation…» (۲) | «adoption is refused while a required module or template version is missing…»، «with its requirements met the template is adopted» (AUD-LIB-011) | — |
| LB-11 حق استفاده | کتابخانه پایه‌ی همه‌ی شرکت‌هاست؛ ماژول‌های وابسته فعال می‌مانند | — | «every module of the build is in the catalogue… (DEF-024)» | — |
| LB-12 فرم‌ها در کتابخانه (C-2) | ۲۰ فرم آماده با مهاجرت ۰۰۶۵ یک بار وارد کتابخانه می‌شوند. هر فرم کتابخانه باید از قاعده‌های سازنده‌ی فرم بگذرد. نخستین استفاده‌ی هر فرم، نسخه‌ی جاری کتابخانه را می‌پذیرد و ثبت می‌کند. هیچ نسخه‌ای خودبه‌خود افزوده نمی‌شود. تعریف‌های پیش از کتابخانه فقط با مدرک (محتوای یکسان) به نسخه‌ی ۱ پیوند می‌خورند. نسخه‌ی تازه پیشنهاد می‌شود و با تصمیم مدیر کتابخانه نسخه‌ی بعدی فرم می‌شود. فرم‌های پرشده نسخه‌ی خود را نگه می‌دارند | «library forms (C-2): …» (۲) | هفت بررسی «forms: … (C-2)». آزمون جهش روی Staging: بدون پذیرش در نخستین استفاده، بررسی مربوط شکست خورد | `tests/e2e-local/library-forms.spec.ts`: پیش‌نمایش فیلدهای فرم، به انگلیسی و فارسی |

**پوشش‌نشده در مرورگر:** کار کنسول با سه نفر واقعی؛ روی Staging فقط یک نفر از کارکنان PAX هست، پس این بخش با بررسی خودکار سرور و خزنده‌ی کنسول پوشش داده می‌شود. گرفتن نسخه‌ی تازه در مرورگر هم پوشش‌نشده است؛ با بررسی خودکار سرور آزموده می‌شود.
