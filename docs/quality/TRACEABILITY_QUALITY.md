# ماتریس ردیابی — کنترل و تضمین کیفیت (QA/QC)

**شرح ستون‌ها:**

- **واحد:** `packages/domain/src/quality.test.ts` و `quality-audit.test.ts`
- **سرور:** بررسی خودکار سرور (`apps/api/src/selftest.ts`) روی Staging
- **مرورگر:** `tests/e2e-local`، و `tests/e2e/ncr-lifecycle.spec.ts` روی Staging واقعی (چرخه‌ی کامل با دو نفر)
- «—» یعنی هنوز آزمونی نیست.

نام هر آزمون همان عنوان واقعی آن در کد است.

| نیاز | معیار پذیرش | واحد | سرور | مرورگر |
|---|---|---|---|---|
| Q-01 برنامه‌ی بازرسی و آزمون (ITP) | نقطه‌ها به ترتیب و با نوع؛ سرپرست کارگاه ITP نمی‌نویسد | — | «the points of the plan, in order…»، «a site supervisor does not write the inspection and test plan» | خزنده |
| Q-02 نقطه‌ی توقف | تا نقطه‌ی توقف آزاد نشده، درخواست نقطه‌ی بعدی ممکن نیست | «a hold point not released stops the later points…» | «a hold point not released stops the request of a later point» | — |
| Q-03 درخواست بازرسی | شماره می‌خورد؛ درخواست‌کننده نتیجه‌ی درخواست خودش را ثبت نمی‌کند؛ رد با توضیح | «the latest request of a point decides its state» | سه بررسی «quality: an inspection request…»، «the requester does not record…»، «a rejection gives its comments» | — |
| Q-04 بازرسی ردشده، عدم انطباق می‌سازد | نقطه‌ی توقف بسته می‌ماند و NCR ساخته می‌شود؛ قبولی دور بعد آن را آزاد می‌کند | «first-time pass counts the first round only» | دو بررسی «a rejected inspection keeps the hold point closed…» | — |
| Q-05 تصمیم NCR | تصمیم پیشنهاد و توسط شخص دیگری تأیید می‌شود؛ استفاده به همین شکل و تعمیر، تأیید کارفرما لازم دارند | «a disposition is proposed, then approved by someone else…» | «nonconformity: keeping a nonconforming work as it is needs the client» | بله: `ncr-lifecycle.spec.ts` (پیشنهاد، تأیید به دست شخص دیگر) |
| Q-06 بستن NCR | بدون علت بسته نمی‌شود؛ تا اقدام اصلاحی باز است بسته نمی‌شود | «is closed only when verified, with its cause, and its actions closed» | سه بررسی «nonconformity: …» | بله: بستن منتظر علت می‌ماند، بعد بسته می‌شود |
| Q-07 فهرست نواقص | کسی که کار را انجام داده، خودش آن را نمی‌بندد | «its owner does not close a punch item» | «punch: whoever did it does not close it» | — |
| Q-08 آمادگی تحویل | کار فقط وقتی آماده است که همه‌ی نقطه‌ها قبول، هیچ NCR باز و هیچ نقص A باز نباشد | «a work is ready only with every point passed…» | «dossier: the work is not ready while…» | — |
| Q-09 الگوی چک‌لیست | شناسه‌ها یکتا؛ شرط فقط به قلم قبلی؛ تغییر الگو یعنی نسخه‌ی تازه، و چک‌لیست پرشده نسخه‌ی خودش را نگه می‌دارد | «checks a template…» | «checklists: a condition on a later item is refused»، «a changed template is a new version…» | صفحه‌ی چک‌لیست: خزنده |
| Q-10 چک‌لیست | قلم ردشده بدون توضیح ارسال نمی‌شود؛ قلم ردشده چک‌لیست را رد و NCR را فوراً ایجاد می‌کند | «fails on a failed item, scores the items judged…» | دو بررسی «checklists: …» | — |
| Q-11 ممیزی کیفیت | ممیز کار خودش را ممیزی نمی‌کند؛ گزارش خلاصه دارد؛ تا اقدام‌ها باز یا ناقص است بسته نمی‌شود | «an auditor does not audit their own work»، «reports with its summary, closes with…» | پنج بررسی «audits: …» | صفحه‌ی ممیزی: خزنده و تور تصویری |
| Q-12 بازرسی کالای ورودی | بدون بررسی گواهی پذیرفته نمی‌شود؛ محموله‌ی ردشده عدم انطباق تأمین‌کننده می‌سازد؛ امتیاز تأمین‌کننده | «accepts with its certificate checked…»، «scores suppliers on decided lots» | دو بررسی «receiving: …» | — |
| Q-13 جداسازی دسترسی | کسی بیرون از پروژه سوابق کیفیت آن را نمی‌بیند | — | «quality: someone outside the project does not see its quality records» | — |
| Q-14 هزینه‌ی کیفیت پایین | جمع فقط به تفکیک ارز | «adds costs by currency only» | — | — |

**پوشش‌نشده در مرورگر:** ITP، درخواست بازرسی، چک‌لیست، ممیزی و بازرسی ورودی (فقط خزنده). چرخه‌ی کامل NCR هم روی محیط محلی و هم روی Staging واقعی در مرورگر آزموده می‌شود. روی Staging، سرپرست کارگاه گزارش و پیشنهاد می‌دهد، کنترل کیفیت تأیید، بررسی و بستن را انجام می‌دهد، و نویسنده‌ی NCR نمی‌تواند تأیید کند (403).
