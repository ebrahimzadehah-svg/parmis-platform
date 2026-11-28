# سناریوهای اعتبارسنجی ایمنی (HSE Validation Scenarios)

- **وضعیت:** نسخه‌ی ۲ (ADR-046، فاز C، ۱۴۰۵/۰۹/۰۶). هر سناریو یا با آزمون خودکار سرور (Selftest روی Staging) بررسی می‌شود یا برای گام بعد باز است.

| سناریو | بررسی | وضعیت |
|---|---|---|
| A — شرکت کوچک کم‌خطر | پروفایل Essentials: گزارش سریع، بررسی پایه، اقدام؛ مسئول ایمنی اقدام خودش را تأیید می‌کند | Selftest «profiles: Essentials lets a safety officer verify his own action» |
| B — پیمانکار EPC | چند پروژه، پیمانکاران، نفرساعت تجمیعی | نفرساعت هر پروژه از گزارش روزانه یا دستی: ساخته شد؛ تجمیع چندپروژه‌ای: فاز D |
| C — گروه صنعتی چندسایته | نظارت مرکزی با محدودیت هر سایت | فاز D (ایمنی بی پروژه و تجمیع) |
| D — شبه‌حادثه‌ی پرخطر در پالایشگاه | بی آسیب، پتانسیل مرگبار، بررسی، بازبینی مدیریت به دست کسی جز رئیس تیم | Selftest «case: a fatal-potential near miss goes through investigation and management review…» و «the investigation leader cannot approve…» |
| E — رویداد ایمنی فرایند | نشت با آسیب منجر به غیبت ← پیشنهاد Tier 1، تأیید، شمارش؛ پایین آوردن رده با دلیل | Selftest «case: a loss of containment with a lost-time injury is suggested Tier 1…» |
| F — آسیب شغلی | گزارش، پیامد تأییدشده، اطلاعات پزشکی محدود، روز غیبت | Selftest «case: an amputation is category 1…» و «medical details … (scenario K)» |
| G — گزارش به مراجع | لزوم اعلان، مهلت، شواهد، عقب‌افتادگی | Selftest «case: a reportable incident past its deadline… overdue»؛ قواعد هر کشور: فاز E |
| H — بازگشایی اقدام | اقدام انجام‌شده بعداً بی‌اثر؛ سابقه می‌ماند، پرونده بسته نمی‌شود | Selftest «case: a reopened incident with an action found not effective… (scenario H)» |
| I — ارتقای پروفایل | از Essentials به Enterprise بدون از دست رفتن یا تکرار داده | پروفایل فقط کنترل‌ها را تغییر می‌دهد، داده را نه (معماری)؛ آزمون جدا: فاز D |
| J — درستی KPI | چند مصدوم در یک حادثه، شخص ثالث، بی شمارش دوباره، نفرساعت دستی جایگزین | آزمون دامنه «an incident with two injured workers counts two recordable cases but one incident» و Selftest «case: one case per person… (scenario J)» |
| K — حریم خصوصی | بیننده‌ی رکوردها، آمار و فهرست‌ها نام و اطلاعات پزشکی را نمی‌بینند | Selftest «medical details… (scenario K)» و «the statistics carry no name or medical detail (scenario K)» |
| L — کنترل ایمنی اجباری | Essentials بررسی لازم را حذف نمی‌کند | Selftest «profiles: switching to Essentials cannot close an incident without its investigation (scenario L)» |
| M — علت فرضی | بررسی با علت ریشه‌ای که هنوز فرضیه است کامل نمی‌شود؛ عضو تیم کار می‌کند ولی تأیید نمی‌کند | Selftest «investigation: a root cause still a hypothesis…» و «a team member works on it but cannot validate a cause» |
| N — مصاحبه‌ی محرمانه | بیننده‌ی سوابق فقط وجودش را می‌بیند و با ذخیره از بین نمی‌برد | Selftest «investigation: a confidential interview is hidden…» |
| O — تمدید اقدام بحرانی | درخواست‌کننده تأیید نمی‌کند؛ مسئول ایمنی دیگر؛ مهلت اولیه می‌ماند | Selftest «capa: more time on a critical action…» و «once approved the due date moves…» |
| P — شواهد اجرا | اقدام با اولویت بالا در پروفایل حرفه‌ای بی شواهد انجام‌شده نمی‌شود | Selftest «capa: a high-priority action is marked done with its evidence» |
| ADR-047 H — شرکت کوچک بی پروژه | حادثه در کارخانه بی پروژه، شماره با کد کارخانه، رویه‌ی پروفایل، بستن فقط پس از مرحله‌های لازم | Selftest «an incident at a factory without a project… (scenario H)» و «a near miss with nothing to correct cannot close before…» |
| ADR-047 E — بررسی دیرهنگام | گزارش ۳۰ ساعت پس از وقوع: مهلت گذشته از همان ابتدا، یادآوری، گذشتن مهلت، تشدید، تمدید با حفظ مهلت اولیه | Selftest «procedure: …breached at once», «at the deadline the breach is recorded…», «once approved, the date in force moves…» |
| ADR-047 G — الزام قانونی | مهلت قانونی جدا، از آگاهی کارفرما، تمدیدناپذیر | Selftest «a notification the law requires becomes a statutory deadline…» و «cannot extend a statutory deadline» |
| Q — هشدار ایمنی | انتشار به دست کسی جز نویسنده، تأیید ناشناس‌سازی، گیرندگان فقط اهل همان محل، تأیید خواندن نفر به نفر، یادآوری یک‌باره، خبر به منتشرکننده | Selftest «lessons: …» (۱۲ مورد، ADR-047 فاز ۵ب) |
| R — اقدام عقب‌افتاده | یادآوری پیش از مهلت (یک بار)، اعلان «گذشته»، ارجاع به تعیین‌کننده از یک هفته، نه پیش از ساعت ۷ صبح | Selftest «capa: its owner is reminded…»، «late, its owner hears it…»، «before 07:00…» |
| S — مدیریت تغییر | اقدامی که تجهیزات را تغییر می‌دهد بی شماره‌ی سابقه‌ی MOC «انجام شد» نمی‌شود | Selftest «moc: …» |
| ADR-047 فاز ۶ — اعتبارسنجی | هیچ قاعده‌ای پیش از بازبینی متخصص «تأییدشده» نیست؛ بازبینی نسخه‌دار، تغییرناپذیر و فقط به دست انسان | Selftest «validation: …» (۶ مورد)؛ پذیرش واقعی هر سناریو با مدیر ایمنی شرکت ([SPECIALIST_VALIDATION_PLAN](SPECIALIST_VALIDATION_PLAN.md)) |
