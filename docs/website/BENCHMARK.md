# بنچمارک وب‌سایت‌های مرجع برای وب‌سایت PAX (Step 2 اصلاحیه‌ی «Premium Website Redesign»)

- **تاریخ:** ۱۴۰۵/۰۹/۰۵ (2026-11-26)
- **خروجی مرتبط:** [DESIGN_CONCEPTS.md](DESIGN_CONCEPTS.md) (دو طرح مفهومی، Step 4)، [WEBSITE_AUDIT.md](WEBSITE_AUDIT.md) (ممیزی، Step 1)
- **وزن جهت‌دهنده (نه مکانیکی):** Attio ۳۵ · Linear ۲۵ · Rippling ۲۰ · Stripe ۱۰ · Ramp ۱۰ · Vercel (مرجع کمکی برای حالت تیره و Grid)

## ۰. روش و محدودیت دسترسی

| سایت | دسترسی مستقیم | آنچه واقعاً دیده شد |
|---|---|---|
| attio.com | **بله** (WebFetch، متن و Markup) | ساختار ناوبری و Mega menu (Platform: Context / Orchestration / Ecosystem / …)، Hero، ترتیب بخش‌ها، Mockupهای HTML به‌جای اسکرین‌شات، Footer |
| linear.app | **بله** (متن) | Hero، ترتیب بخش‌ها، برچسب‌های «Fig 0.x»، Mockupهای Issue/Board/Code |
| rippling.com | **بله** (متن) | Hero، داستان «Start with the apps you need, or run them all together»، سه ستون پلتفرم مشترک (داده، مجوز، گزارش) |
| stripe.com | **بله** (نسخه‌ی فرانسوی، متن) | Mega menu محصولات و راه‌حل‌ها (بر اساس مدل کسب‌وکار و صنعت)، Bento grid محصولات، بخش‌های Enterprise / Startups / Platforms / Developers |
| ramp.com | **بله** (متن) | Hero متن‌محور، «One platform for all of finance»، Mega menu (Products / Partners / Solutions / Platform)، المان‌های اعتماد |
| vercel.com | **جزئی**: سرور یک فهرست Markdown برگرداند، نه صفحه‌ی رندرشده | فقط ساختار محتوا و پیام‌ها |

**محدودیت مهم:** ابزار دسترسی فقط متن و Markup را برمی‌گرداند؛ **رنگ، حرکت، تیره/روشن بودن بخش‌ها و جزئیات Typography مستقیماً دیده نشد.** این موارد از دانش قبلی از این سایت‌ها (تا زمان آموزش مدل) نوشته شده‌اند و باید با نگاه مستقیم مالک تأیید شوند. در صفحه‌ی Linear متنی خطاب به عامل‌های هوش مصنوعی (درخواست اتصال به یک MCP server) وجود داشت که نادیده گرفته شد. هیچ تصویر، کد یا متنی از این سایت‌ها کپی نشده است.

---

## ۱. Attio (وزن ۳۵) — مرجع اصلی ساختار و «محصول به‌عنوان قهرمان»

| بُعد | اصل مناسب برای PAX |
|---|---|
| Layout | ستون مرکزی آرام، فضای سفید زیاد، جداسازی با Hairline (خط ۱px) به‌جای کارت‌های سایه‌دار؛ بخش‌ها با تغییر پس‌زمینه‌ی خیلی ملایم (سفید / خاکستری بسیار روشن) |
| Typography | تیترهای کوتاه، Sentence case و با نقطه («Agents dig. You close.»)؛ Display بزرگ با Tracking منفی؛ متن بدنه‌ی ۱۶–۱۸px |
| Hero | یک پیام، یک Lead، دو CTA، و بلافاصله **رابط محصول** |
| ارائه‌ی محصول | Mockupهای **HTML/CSS زنده** (جدول، Workflow node، Transcript) به‌جای اسکرین‌شات؛ تب‌های پنج‌گانه که هر کدام یک Mockup نشان می‌دهند |
| Mega menu | گروه‌بندی بر اساس **قابلیت** (Context / Orchestration / Ecosystem) نه بر اساس فهرست محصول؛ عنوان + توضیح یک‌خطی برای هر آیتم |
| Motion | ریز و کاربردی (تغییر تب، Hover)؛ بدون Parallax |
| Dark/Light | روشن با لحظه‌های تیره‌ی محدود |
| Conversion | CTA تکراری اما آرام؛ Changelog به‌عنوان نشانه‌ی پیشرفت واقعی |

**نباید گرفت:** ادعاهای عددی مقیاس («X API requests»)، لوگوی مشتری و Testimonial (PAX مشتری ندارد)، تمرکز AI-agent (PAX چنین قابلیتی ندارد)، لحن «Revenue/CRM».

**نگاشت:** پایه‌ی **گزینه‌ی A** (Hairline، Hero مرکزی + پیش‌نمایش بزرگ، تب‌های محصول «One consistent workspace»)؛ Mega menu هر دو گزینه با عنوان + Descriptor؛ پیش‌نمایش‌ها از کامپوننت‌های واقعی `@pax/ui` ساخته شده‌اند، نه تصویر.

## ۲. Linear (وزن ۲۵) — دقت، حالت تیره و هویت فنی

| بُعد | اصل مناسب برای PAX |
|---|---|
| Layout | Hero چپ‌چین با عنوان خیلی بزرگ؛ بخش‌های شماره‌دار («Fig 0.1») که ساختار را مثل یک سند فنی نشان می‌دهند |
| Typography | Display فشرده با وزن متوسط؛ Monospace برای کد و شناسه‌ها |
| Hero | تیره، Mockup محصول که از Hero به بخش بعد «سرریز» می‌کند |
| ارائه‌ی محصول | Mockup واقعی Issue / Board / Diff؛ جزئیات ریز (شناسه‌ها، وضعیت‌ها) |
| Motion | دقیق، کوتاه، Hover و Reveal ملایم |
| Dark/Light | **تیره‌ی کامل** با Gradientهای بسیار ملایم و خطوط Hairline روشن |
| Conversion | دو CTA ثابت (Get started / Contact sales)، Changelog تاریخ‌دار |

**نباید گرفت:** تیره‌ی کامل سراسری (مخاطب PAX شامل CFO و HR است و رابط PAX روشن است)، Testimonial و «50,000 teams»، لحن «AI era».

**نگاشت:** **گزینه‌ی B**: Hero تیره، پیش‌نمایش که از مرز تیره/روشن عبور می‌کند، شماره‌گذاری Mono (`01 / 02 / 03`)، نام رویدادها در Monospace (`site.report.approved`).

## ۳. Rippling (وزن ۲۰) — داستان «پلتفرم مشترک + ماژول‌های مستقل»

| بُعد | اصل مناسب برای PAX |
|---|---|
| پیام | «Start with the apps you need, or run them all together» و «Every product is built on a unified platform» دقیقاً همان مدل PAX است (Company Core + ماژول‌ها) |
| ساختار پلتفرم | سه ستون مشترک: **داده‌ی مشترک، مجوزهای مشترک، گزارش‌گیری مشترک**؛ متمایز از «All-in-one bundles» |
| Mega menu | گروه‌بندی محصول بر اساس حوزه‌ی سازمانی (HR / IT / Finance / …) |
| Conversion | «Take a product tour»، دموی زنده یا ضبط‌شده |

**نباید گرفت:** اعداد مشتری («5× faster»، «80% automated»)، نشان‌های Capterra/G2، «powered by AI»، لحن Workforce-only.

**نگاشت:** بخش «اکوسیستم» هر دو گزینه (PAX Core در مرکز، «با یکی شروع کنید / اضافه کنید / ارتقا دهید / بدون نیاز به پروژه»)، حالت **Build your setup**، بخش «Platform» با چهار توانایی مشترک (Core، Workflow، Security، Multilingual)، گروه **Enterprise Management** اول در Mega menu.

## ۴. Stripe (وزن ۱۰) — Mega menu و ریتم تیره/روشن

| بُعد | اصل مناسب برای PAX |
|---|---|
| Mega menu | ستون‌های محصول + ستون «Solutions» (بر اساس مدل کسب‌وکار و صنعت)؛ پایین منو یک لینک «View all» |
| Layout | Bento grid با Mockupهای کوچک محصول؛ بخش‌های متوالی برای بخش‌های مختلف مخاطب (Enterprise / Startups / Platforms / Developers) |
| ریتم | تناوب بخش‌های روشن و تیره (از تجربه‌ی قبلی؛ مستقیماً دیده نشد) |
| Developer | سه مسیر یکپارچگی (No-code / Partner / Custom) |

**نباید گرفت:** Gradientهای رنگی پرحجم (موج‌ها)، اعداد حجم پرداخت و Uptime، Marquee لوگو، Bento grid تکراری.

**نگاشت:** Mega menu با ستون Platform جدا و نوار پایین («Start with one module…» + وضعیت + «View all modules»)؛ ریتم تیره/روشن **گزینه‌ی B**؛ صنایع با «نقطه‌ی شروع معمول».

## ۵. Ramp (وزن ۱۰) — مالی بدون شلوغی، Conversion

| بُعد | اصل مناسب برای PAX |
|---|---|
| Hero | متن‌محور و کوتاه («Time is money. Save both.»)؛ تیتر دوم «One platform for all of finance» |
| محصول | Tileهای محصول + یک اسکرین‌شات Workflow (تأیید صورتحساب) |
| مالی | زبان روشن مالی، اعداد جدولی، رنگ محدود |
| Conversion | CTA تکرارشونده، Quiz توصیه که Lead جمع می‌کند |

**نباید گرفت:** «$1M+ saved»، «85,000 teams»، Quiz با جمع‌آوری داده (فرم‌های PAX غیرفعال‌اند)، ادعاهای سرعت.

**نگاشت:** صفحه‌ی **PAX Finance** (سند متوازن Debit/Credit به‌عنوان Visual اصلی، «Commitments before invoices»، Workflow تأیید سند)؛ پیش‌نمایش «Approvals» در تب‌های محصول گزینه‌ی A.

## ۶. Vercel (مرجع کمکی) — Grid و Hairline روی تیره

| بُعد | اصل مناسب |
|---|---|
| Grid | Grid خطی ۱px روی زمینه‌ی تیره با Mask شعاعی؛ Hairline روشن بین بخش‌ها |
| Typography | Sans دقیق + Mono برای اصطلاحات فنی |
| پیام | ساختار «How it works» سه‌مرحله‌ای |

**نباید گرفت:** Terminal و دستورهای CLI، لحن «agentic».

**نگاشت:** `cb-grid` و `cb-hairline` در **گزینه‌ی B**؛ سه ستون «Core / Modules / Flows».

---

## ۷. جمع‌بندی: چه از مجموع برمی‌داریم

| اصل | منشأ | در کدام گزینه |
|---|---|---|
| محصول = قهرمان، با Mockup ساخته‌شده از کامپوننت واقعی و برچسب «Concept preview» | Attio، Linear | هر دو |
| Hairline به‌جای سایه و کارت‌های تکراری | Attio، Vercel | هر دو (A غالب) |
| یک پیام Hero + Lead + دو CTA + Visual بزرگ | Attio، Ramp | هر دو |
| داستان «پلتفرم مشترک + ماژول مستقل» | Rippling | هر دو (اکوسیستم) |
| Mega menu گروه‌بندی‌شده + ستون Platform + نوار پایین | Stripe، Attio | هر دو |
| Hero تیره، عبور پیش‌نمایش از مرز، Mono برای رویدادها | Linear، Vercel | B |
| تناوب تیره/روشن | Stripe، Linear | B |
| زبان مالی روشن و اعداد جدولی | Ramp | صفحه‌ی Finance |
| **هیچ** لوگوی مشتری، Testimonial، عدد صرفه‌جویی، گواهی یا Free trial | قاعده‌ی صداقت PAX | هر دو |
