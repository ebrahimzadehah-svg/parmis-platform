# ماتریس ردیابی — مالی، فرم‌ها، کارگاه، کنترل پروژه

**شرح ستون‌ها:**

- **واحد:** آزمون‌های واحد `packages/domain`
- **سرور:** بررسی خودکار سرور (`apps/api/src/selftest.ts`) روی Staging
- **مرورگر:** `tests/e2e-local`، که برای این چهار ماژول فعلاً فقط خزنده‌ی ممیزی است، آن هم روی صفحه‌هایی که در محیط ساختگی هستند.

نام هر آزمون همان عنوان واقعی آن در کد است (به انگلیسی). شمار کامل آزمون‌های هر ماژول در کنسول مالک › شواهد کیفیت دیده می‌شود.

## مالی (`finance`، گام F-1)

| نیاز | معیار پذیرش | واحد (`ledger.test.ts`) | سرور |
|---|---|---|---|
| F-01 سرفصل ایرانی نسخه‌ی قبلی | درخت معتبر؛ سطح، والد، ماهیت و نوع از روی کد حساب | «the Iranian chart of the earlier version is a valid tree»، «levels, parents, nature and kind by code» | «the books start from the Iranian chart…» |
| F-02 سال مالی شمسی | دوازده دوره برای ۱۴۰۵ | «twelve Persian periods for 1405» | همان |
| F-03 سند تراز | تراز دقیق؛ فقط حساب‌های قابل ثبت و فعال؛ تفصیلی‌های لازم | «balances exactly, on postable active accounts…» | «an unbalanced voucher, a parent account or a missing required detail is refused» |
| F-04 تفکیک وظایف | هیچ‌کس سند خودش را قطعی نمی‌کند؛ حسابدار قطعی نمی‌کند | «is posted by someone other than its author…» | «nobody posts their own voucher»، «an accountant does not post» |
| F-05 شماره‌ی بی‌فاصله | شماره‌ی دائمی و بی‌فاصله در سال مالی | — | «posting numbers the vouchers permanently and without gaps…» |
| F-06 برگشت به‌جای حذف | سند قطعی تغییر یا باطل نمی‌شود؛ برگشت سند تازه است | «…a posted voucher is reversed, never voided» | دو بررسی «reversed»، «the reversal is a new posted voucher…» |
| F-07 ارز خارجی | بدون نرخ پذیرفته نمی‌شود؛ مبلغ و نرخ تاریخ نگه داشته می‌شود | «a foreign-currency line keeps its amount and the rate of its date» | «a foreign-currency line without its rate is refused…» |
| F-08 تراز آزمایشی و صورت‌ها | بدهکار برابر بستانکار؛ ترازنامه با سود سال تراز | «trial balance: … debits equal credits»، «the balance sheet balances…» | «from posted vouchers only, the trial balance balances…» |
| F-09 بستن دوره | با سند منتظر قطعی بسته نمی‌شود؛ دوره‌ی بسته چیزی نمی‌پذیرد؛ بازگشایی فقط با دلیل | «the closing voucher brings every result account to zero…» | دو بررسی «a period does not close…»، «a closed period takes nothing…» |
| F-10 دسترسی | بی‌نقش مالی دفاتر را نمی‌بیند؛ حسابدار دفاتر را راه‌اندازی نمی‌کند | — | «someone without a finance role does not see the books»، «an accountant does not set up the books» |

## فرم‌ها (`forms`)

| نیاز | معیار پذیرش | واحد (`forms.test.ts`) | سرور |
|---|---|---|---|
| FO-01 ۲۰ فرم آماده | تعریف سالم، کلید و کد یکتا، سه زبان | «ships the 20 legacy forms with sound definitions…» | «the catalogue has the 20 ready-made forms» |
| FO-02 اعتبارسنجی داده | فیلد لازم، گزینه‌ی غلط، نوع غلط و کلید ناشناخته رد می‌شود | «refuses missing required fields, wrong options…» | «sending checks the required fields (400)»، «an unknown field is refused even in a draft» |
| FO-03 مسیر تأیید | تأییدکنندگان پیش از ارسال نام برده می‌شوند؛ زنجیره‌ی امضای قدیمی به نقش‌ها نگاشت می‌شود | «maps the legacy signature chains to company roles…» | «the route preview names the approvers before sending» |
| FO-04 محاسبه‌ها | روز مرخصی، اضافه‌کار پس از نیمه‌شب، جمع ستون‌ها | سه آزمون محاسبه | «sent for approval with a project number and the days counted» |
| FO-05 فرم‌ساز | فقط مدیر فرم‌ها؛ پیش‌نویس مشکل‌دار نگه داشته و مشکل‌ها نام برده می‌شوند؛ انتشار، نسخه‌ی ۱ | «checks definitions made in the form builder»، «refuses builder definitions whose references…» | هفت بررسی «builder: …» |
| FO-06 فیلد شرطی | فیلد پنهان لازم نیست و نگه داشته نمی‌شود | «hides conditional fields…» | — |

## کارگاه و گزارش روزانه (`site`)

| نیاز | معیار پذیرش | واحد (`site.test.ts`) | سرور |
|---|---|---|---|
| S-01 کار انجام‌شده | کار، مقدار مثبت و انجام‌دهنده لازم است؛ بیش از باقی‌مانده (با احتساب گزارش‌های منتظر تأیید) پذیرفته نمی‌شود | «asks for a work, a positive quantity…»، «refuses more than what is left…» | — |
| S-02 توقف و هوا | علت و ساعت برای هر توقف؛ دمای معقول | «needs a cause and hours for each stoppage…» | — |
| S-03 نفرات و نفرساعت | هر نفر یک بار شمرده می‌شود؛ روز استاندارد وقتی ساعت نیست | «counts each person once…» | «sending gives a number that never changes, and counts people and man-hours» |
| S-04 پیشرفت | وزن کارهای هر فعالیت؛ هرگز بیش از ۱۰۰٪ | «weights the works of an activity…»، «never goes past 100…» | — |
| S-05 مصالح | دریافت، مصرف × ضریب، موجودی و باقی‌مانده | «balances materials…» | — |
| S-06 دسترسی و جریان | فقط مدیر کارگاه واحدهای گزارش را تعریف می‌کند؛ گزارش برای روز نیامده نیست؛ گزارش ارسال‌شده قفل است | — | هفت بررسی «site: …» |

## کنترل پروژه (`project-controls`)

| نیاز | معیار پذیرش | واحد | سرور |
|---|---|---|---|
| P-01 زمان‌بندی (CPM) | نتیجه‌ی ذخیره‌شده برابر موتور است (تاریخ، شناوری، مسیر بحرانی)؛ چرخه‌ی وابستگی و مدت صفر بیرون از نقطه‌ی عطف رد می‌شود | `scheduling.test.ts` | «the stored result equals the engine…»، «a dependency cycle is refused…» |
| P-02 کیفیت برنامه (DCMA) | ۱۴ نکته‌ی DCMA | `dcma.test.ts` | — |
| P-03 ارزش کسب‌شده (EVM) | شاخص‌های EVM | `evm.test.ts` | — |
| P-04 خط مبنا | Rev.0 جاری می‌شود؛ بازنگری بدون جاری شدن؛ تأیید کارفرما | — | پنج بررسی «baseline: …» |
| P-05 پیشرفت | ثبت در تاریخ داده بدون دست زدن به برنامه؛ تاریخ واقعی پس از تاریخ داده رد می‌شود | — | پنج بررسی «progress: …» |
| P-06 دوره‌ی بسته | بی‌پیشرفت، بی‌تاریخ واقعی و بی‌هزینه در دوره‌ی بسته؛ بازگشایی با دلیل | — | هشت بررسی «period: …» |
| P-07 هزینه و تغییرات | تعهد و هزینه روی حساب؛ درخواست تغییر، دستور تغییر و اعمال یک‌باره | — | هفت بررسی «cost: …» و هفت بررسی «change: …» |
| P-08 منابع | قیمت‌ها از عضو پروژه پنهان؛ منبع در حال استفاده حذف نمی‌شود | — | هفت بررسی «resources: …» |
| P-09 ورود و خروج | xlsx، XER، MSP | `schedule-io.test.ts` | — |

**پوشش‌نشده در مرورگر:** هیچ‌کدام از این چهار ماژول هنوز سناریوی مرورگر ندارد. فقط خزنده‌ی ممیزی صفحه‌های مالی را می‌زند. سناریوهای مرورگر این ماژول‌ها، به همان شیوه‌ی حادثه، گام بعدی‌اند.
